import asyncio
import contextlib
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from pydantic import ValidationError

from alembic import command
from app.backup import (
    compute_next_backup_delay_seconds,
    create_sqlite_backup,
    daily_backup_loop,
)
from app.config import BACKEND_DIR, REPO_ROOT, Settings
from app.main import create_app


def test_settings_separates_database_paths_by_app_env(tmp_path: Path) -> None:
    """Production and development resolve to distinct DB files unless explicitly overridden."""
    prod = Settings(_env_file=None, app_env="production")
    dev = Settings(_env_file=None, app_env="development")
    custom = Settings(_env_file=None, app_env="production", database_url="sqlite:///:memory:")

    assert prod.database_url == f"sqlite:///{REPO_ROOT / 'data' / 'familytime.db'}"
    assert dev.database_url == f"sqlite:///{REPO_ROOT / 'data' / 'familytime_dev.db'}"
    assert custom.database_url == "sqlite:///:memory:"

    assert prod.backup_schedule_time == "04:00"
    assert prod.backup_max_count == 30

    ext_backup = tmp_path / "external_backups"
    with_backup = Settings(_env_file=None, backup_dir=ext_backup)
    assert with_backup.backup_dir == ext_backup

    with pytest.raises(ValidationError):
        Settings(_env_file=None, backup_schedule_time="25:00")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, backup_max_count=0)


def test_wal_backup_preserves_data_and_prunes_oldest(tmp_path: Path) -> None:
    """WAL-safe .backup() captures uncommitted-checkpoint WAL data and prunes beyond max_count."""
    db_file = tmp_path / "source.db"
    backup_dir = tmp_path / "external_dir" / "backups"

    # Keep a WAL connection open so committed rows reside in the WAL file
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA wal_autocheckpoint=0")
        conn.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL)")
        conn.execute("INSERT INTO notes (body) VALUES ('wal-committed-row')")
        conn.commit()

        created: list[Path] = []
        for idx in range(4):
            conn.execute("INSERT INTO notes (body) VALUES (?)", (f"row-{idx}",))
            conn.commit()
            backup_path = create_sqlite_backup(
                source_db_path=db_file,
                backup_dir=backup_dir,
                max_count=2,
            )
            created.append(backup_path)
    finally:
        conn.close()

    remaining = sorted(backup_dir.glob("*.db"))
    assert len(remaining) == 2
    assert set(remaining) == {created[-2], created[-1]}

    # Verify latest backup is a standalone readable SQLite DB containing all WAL-committed rows
    verify_conn = sqlite3.connect(created[-1])
    try:
        rows = verify_conn.execute("SELECT body FROM notes ORDER BY id").fetchall()
        assert [r[0] for r in rows] == [
            "wal-committed-row",
            "row-0",
            "row-1",
            "row-2",
            "row-3",
        ]
    finally:
        verify_conn.close()


def test_startup_detects_pending_migration_creates_wal_backup_then_upgrades(
    tmp_path: Path,
) -> None:
    """App startup backs up WAL DB before upgrading pending Alembic migrations, and skips if at head."""
    db_file = tmp_path / "familytime.db"
    db_url = f"sqlite:///{db_file}"
    backup_dir = tmp_path / "external_backups"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    head_rev = ScriptDirectory.from_config(alembic_cfg).get_current_head()
    assert head_rev is not None
    assert head_rev != "0002_auth_tables"

    command.upgrade(alembic_cfg, "0002_auth_tables")

    # Insert data in WAL mode without checkpointing to verify WAL-safe pre-migration backup
    wal_conn = sqlite3.connect(db_file)
    try:
        wal_conn.execute("PRAGMA journal_mode=WAL")
        wal_conn.execute("PRAGMA wal_autocheckpoint=0")
        wal_conn.execute(
            "INSERT INTO members "
            "(email, display_name, is_active, is_system_admin, is_initial_admin, created_at, updated_at) "
            "VALUES ('parent@family.org', 'Parent', 1, 1, 1, '2026-12-17T00:00:00+00:00', '2026-12-17T00:00:00+00:00')"
        )
        wal_conn.commit()
    finally:
        wal_conn.close()

    settings = Settings(
        _env_file=None,
        app_env="production",
        database_url=db_url,
        backup_dir=backup_dir,
        frontend_dist_dir=tmp_path / "dist-not-built",
    )
    with TestClient(create_app(settings=settings)):
        pass

    backups = list(backup_dir.glob("*.db"))
    assert len(backups) == 1

    # Pre-migration backup must still be at 0002_auth_tables with the inserted member
    bak_conn = sqlite3.connect(backups[0])
    try:
        bak_rev = bak_conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
        bak_email = bak_conn.execute("SELECT email FROM members").fetchone()[0]
        assert bak_rev == "0002_auth_tables"
        assert bak_email == "parent@family.org"
    finally:
        bak_conn.close()

    # Live DB must now be at head with the member preserved
    live_conn = sqlite3.connect(db_file)
    try:
        live_rev = live_conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
        live_email = live_conn.execute("SELECT email FROM members").fetchone()[0]
        assert live_rev == head_rev
        assert live_email == "parent@family.org"
    finally:
        live_conn.close()

    # Second startup with no pending migrations must NOT create another pre-migration backup
    second_backup_dir = tmp_path / "second_backups"
    settings_no_pending = Settings(
        _env_file=None,
        app_env="production",
        database_url=db_url,
        backup_dir=second_backup_dir,
        frontend_dist_dir=tmp_path / "dist-not-built",
    )
    with TestClient(create_app(settings=settings_no_pending)):
        pass

    assert not second_backup_dir.exists() or list(second_backup_dir.glob("*.db")) == []


def test_compute_next_backup_delay_seconds() -> None:
    """Next backup delay targets the next occurrence of HH:MM."""
    before = datetime(2026, 12, 17, 3, 30, 0, tzinfo=UTC)
    at_time = datetime(2026, 12, 17, 4, 0, 0, tzinfo=UTC)
    after = datetime(2026, 12, 17, 5, 0, 0, tzinfo=UTC)

    assert compute_next_backup_delay_seconds("04:00", now=before) == 1800.0
    assert compute_next_backup_delay_seconds("04:00", now=at_time) == 86400.0
    assert compute_next_backup_delay_seconds("04:00", now=after) == 82800.0


def _init_wal_items_db(db_file: Path) -> None:
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("CREATE TABLE items (id INTEGER PRIMARY KEY)")
        conn.execute("INSERT INTO items (id) VALUES (1)")
        conn.commit()
    finally:
        conn.close()


def test_daily_backup_loop_runs_and_prunes_until_cancelled(tmp_path: Path) -> None:
    """Daily backup loop creates backups in BACKUP_DIR and enforces BACKUP_MAX_COUNT."""
    db_file = tmp_path / "live.db"
    backup_dir = tmp_path / "scheduled_backups"
    _init_wal_items_db(db_file)

    async def _run() -> None:
        task = asyncio.create_task(
            daily_backup_loop(
                source_db_path=db_file,
                backup_dir=backup_dir,
                schedule_time="04:00",
                max_count=2,
                delay_fn=lambda _schedule_time: 0.01,
            )
        )
        # Wait until at least 3 cycles have run so pruning is exercised
        for _ in range(50):
            if len(list(backup_dir.glob("*.db"))) >= 2:
                await asyncio.sleep(0.05)
                break
            await asyncio.sleep(0.01)
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task

    asyncio.run(_run())
    remaining = list(backup_dir.glob("*.db"))
    assert 1 <= len(remaining) <= 2


def test_daily_backup_loop_waits_past_early_wakeup_without_duplicate(tmp_path: Path) -> None:
    """Early sleep wakeup before HH:MM re-sleeps until target instead of running twice."""
    db_file = tmp_path / "live.db"
    backup_dir = tmp_path / "early_wakeup_backups"
    _init_wal_items_db(db_file)

    # Start at 03:59:00, first sleep wakes 0.6s early at 03:59:59.400,
    # second sleep wakes past target at 04:00:00.020, third sleep cancels on next day.
    current_time = datetime(2026, 12, 18, 3, 59, 0, tzinfo=UTC)
    sleep_calls: list[float] = []

    def now_fn() -> datetime:
        return current_time

    async def fake_sleep(seconds: float) -> None:
        nonlocal current_time
        sleep_calls.append(seconds)
        if len(sleep_calls) == 1:
            current_time = datetime(2026, 12, 18, 3, 59, 59, 400_000, tzinfo=UTC)
        elif len(sleep_calls) == 2:
            current_time = datetime(2026, 12, 18, 4, 0, 0, 20_000, tzinfo=UTC)
        else:
            raise asyncio.CancelledError

    async def _run() -> None:
        with contextlib.suppress(asyncio.CancelledError):
            await daily_backup_loop(
                source_db_path=db_file,
                backup_dir=backup_dir,
                schedule_time="04:00",
                max_count=30,
                now_fn=now_fn,
                sleep_fn=fake_sleep,
            )

    asyncio.run(_run())

    backups = list(backup_dir.glob("*.db"))
    assert len(backups) == 1
    assert len(sleep_calls) == 3
    assert sleep_calls[0] == pytest.approx(60.0)
    assert sleep_calls[1] == pytest.approx(0.6)
    assert sleep_calls[2] == pytest.approx(86400.0 - 0.02)


def test_daily_backup_loop_does_not_rerun_if_clock_steps_backward_during_backup(
    tmp_path: Path,
) -> None:
    """Backward wall-clock step during backup still advances target to the next day."""
    db_file = tmp_path / "live.db"
    backup_dir = tmp_path / "clock_step_backups"
    _init_wal_items_db(db_file)

    # Initial check: 03:59:50 -> sleep 10s -> wake at 04:00:00.010 -> run backup ->
    # NTP steps clock backward to 03:59:58.500 -> next target must be next day's 04:00:00.
    current_time = datetime(2026, 12, 18, 3, 59, 50, tzinfo=UTC)
    sleep_calls: list[float] = []
    now_calls = 0

    def now_fn() -> datetime:
        nonlocal now_calls
        now_calls += 1
        # Call 1: initial target calculation (03:59:50)
        # Call 2: first remaining check (03:59:50)
        # Call 3: after first sleep (04:00:00.010)
        # Call 4: after backup completes (NTP stepped back to 03:59:58.500)
        # Call 5: remaining check for next day's target
        if now_calls >= 4:
            return datetime(2026, 12, 18, 3, 59, 58, 500_000, tzinfo=UTC)
        return current_time

    async def fake_sleep(seconds: float) -> None:
        nonlocal current_time
        sleep_calls.append(seconds)
        if len(sleep_calls) == 1:
            current_time = datetime(2026, 12, 18, 4, 0, 0, 10_000, tzinfo=UTC)
        else:
            raise asyncio.CancelledError

    async def _run() -> None:
        with contextlib.suppress(asyncio.CancelledError):
            await daily_backup_loop(
                source_db_path=db_file,
                backup_dir=backup_dir,
                schedule_time="04:00",
                max_count=30,
                now_fn=now_fn,
                sleep_fn=fake_sleep,
            )

    asyncio.run(_run())

    backups = list(backup_dir.glob("*.db"))
    assert len(backups) == 1
    assert len(sleep_calls) == 2
    assert sleep_calls[0] == pytest.approx(10.0)
    expected_next_delay = (
        datetime(2026, 12, 19, 4, 0, 0, tzinfo=UTC)
        - datetime(2026, 12, 18, 3, 59, 58, 500_000, tzinfo=UTC)
    ).total_seconds()
    assert sleep_calls[1] == pytest.approx(expected_next_delay)


def test_migration_0014_normalizes_non_timer_entries_on_startup(tmp_path: Path) -> None:
    """Startup migration 0014 backs up WAL DB, normalizes non-timer entries once, and is idempotent."""
    db_file = tmp_path / "familytime.db"
    db_url = f"sqlite:///{db_file}"
    backup_dir = tmp_path / "migration_backups"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "0011_tracker_activity_color_overrides")

    ts = "2026-12-17T06:30:00+00:00"
    end_bad = "2026-12-17T09:30:00+00:00"
    end_sleep = "2026-12-17T08:00:00+00:00"
    deleted_ts = "2026-12-17T10:00:00+00:00"

    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(
            "INSERT INTO subjects (id, name, created_at, updated_at) VALUES (1, '장현', ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO trackers (id, subject_id, category, name, created_at, updated_at) "
            "VALUES (1, 1, 'babycare', '장현 육아', ?, ?)",
            (ts, ts),
        )
        formula_type_id = conn.execute(
            "SELECT id FROM activity_types WHERE code = 'formula' AND supports_timer = 0"
        ).fetchone()[0]
        sleep_type_id = conn.execute(
            "SELECT id FROM activity_types WHERE code = 'sleep' AND supports_timer = 1"
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO activity_types "
            "(id, tracker_id, category, code, name, source_type, supports_timer, display_order, is_active, created_at, updated_at) "
            "VALUES (99, 1, 'babycare', 'custom_temp', '체온', 'custom', 0, 99, 1, ?, ?)",
            (ts, ts),
        )

        # 1: built-in non-timer with ended_at != started_at
        # 2: custom non-timer with ended_at IS NULL
        # 3: soft-deleted non-timer with ended_at != started_at
        # 4: timer completed (must stay untouched)
        # 5: timer active (ended_at IS NULL, must stay untouched)
        rows = [
            (1, 1, formula_type_id, ts, end_bad, None, '{"amount_ml": 160}', None, ts, ts),
            (2, 1, 99, ts, None, None, "{}", None, ts, ts),
            (3, 1, formula_type_id, ts, end_bad, None, '{"amount_ml": 120}', deleted_ts, ts, ts),
            (4, 1, sleep_type_id, ts, end_sleep, None, '{"sleep_type": "낮잠"}', None, ts, ts),
            (5, 1, sleep_type_id, ts, None, None, '{"sleep_type": "밤잠"}', None, ts, ts),
        ]
        conn.executemany(
            "INSERT INTO entries "
            "(id, tracker_id, activity_type_id, started_at, ended_at, memo, details, deleted_at, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            rows,
        )
        conn.commit()
    finally:
        conn.close()

    settings = Settings(
        _env_file=None,
        app_env="production",
        database_url=db_url,
        backup_dir=backup_dir,
        frontend_dist_dir=tmp_path / "dist-not-built",
    )
    with TestClient(create_app(settings=settings)):
        pass

    backups = list(backup_dir.glob("familytime_pre_migration_*.db"))
    assert len(backups) == 1

    bak_conn = sqlite3.connect(backups[0])
    try:
        assert (
            bak_conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
            == "0011_tracker_activity_color_overrides"
        )
        assert bak_conn.execute("SELECT ended_at FROM entries WHERE id = 1").fetchone()[0] == end_bad
    finally:
        bak_conn.close()

    live_conn = sqlite3.connect(db_file)
    try:
        rev = live_conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
        assert rev == ScriptDirectory.from_config(alembic_cfg).get_current_head()
        result = dict(live_conn.execute("SELECT id, ended_at FROM entries ORDER BY id").fetchall())
        assert result[1] == ts
        assert result[2] == ts
        assert result[3] == ts
        assert result[4] == end_sleep
        assert result[5] is None
    finally:
        live_conn.close()

    # Second startup must skip backup and migration idempotently
    second_backup_dir = tmp_path / "second_backups"
    settings_again = Settings(
        _env_file=None,
        app_env="production",
        database_url=db_url,
        backup_dir=second_backup_dir,
        frontend_dist_dir=tmp_path / "dist-not-built",
    )
    with TestClient(create_app(settings=settings_again)):
        pass
    assert not second_backup_dir.exists() or list(second_backup_dir.glob("*.db")) == []

    # Downgrade is a no-op
    command.downgrade(alembic_cfg, "0013_tracker_night_sleep_window")
    down_conn = sqlite3.connect(db_file)
    try:
        assert (
            down_conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
            == "0013_tracker_night_sleep_window"
        )
        assert down_conn.execute("SELECT ended_at FROM entries WHERE id = 1").fetchone()[0] == ts
    finally:
        down_conn.close()


