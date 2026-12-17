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


def test_daily_backup_loop_runs_and_prunes_until_cancelled(tmp_path: Path) -> None:
    """Daily backup loop creates backups in BACKUP_DIR and enforces BACKUP_MAX_COUNT."""
    db_file = tmp_path / "live.db"
    backup_dir = tmp_path / "scheduled_backups"
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("CREATE TABLE items (id INTEGER PRIMARY KEY)")
        conn.execute("INSERT INTO items (id) VALUES (1)")
        conn.commit()
    finally:
        conn.close()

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

