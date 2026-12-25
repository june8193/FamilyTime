import sqlite3
from pathlib import Path

from alembic.config import Config
from sqlalchemy import inspect, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from alembic import command
from app.config import BACKEND_DIR
from app.models import ActivityType


def test_domain_hierarchy_tables_exist_after_migration(db_engine: Engine) -> None:
    inspector = inspect(db_engine)
    table_names = set(inspector.get_table_names())

    assert "subjects" not in table_names
    assert "trackers" in table_names
    assert "tracker_memberships" in table_names
    assert "activity_types" in table_names

    tracker_cols = {col["name"] for col in inspector.get_columns("trackers")}
    assert "birth_date" in tracker_cols
    assert "subject_id" not in tracker_cols


def test_builtin_nine_babycare_activity_types_are_seeded(db_session: Session) -> None:
    types = list(
        db_session.scalars(
            select(ActivityType)
            .where(ActivityType.category == "babycare", ActivityType.source_type == "built-in")
            .order_by(ActivityType.display_order.asc())
        )
    )

    assert len(types) == 9
    assert [t.name for t in types] == [
        "수면",
        "모유수유",
        "분유",
        "이유식",
        "기저귀",
        "투약",
        "병원",
        "목욕",
        "메모",
    ]
    assert [t.code for t in types] == [
        "sleep",
        "breastfeeding",
        "formula",
        "baby_food",
        "diaper",
        "medication",
        "hospital",
        "bath",
        "memo",
    ]
    timer_supported = {t.code for t in types if t.supports_timer}
    assert timer_supported == {"sleep", "breastfeeding"}
    assert all(t.tracker_id is None for t in types)


def test_migration_0015_migrates_subject_birth_date_and_preserves_child_rows(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "migrate_0015.db"
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(alembic_cfg, "0014_normalize_non_timer_entries_ended_at")

    ts = "2026-12-18T00:00:00+00:00"
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute(
            "INSERT INTO members (id, email, display_name, is_active, is_system_admin, is_initial_admin, created_at, updated_at) "
            "VALUES (1, 'dad@family.org', '아빠', 1, 0, 0, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO subjects (id, name, birth_date, created_by, created_at, updated_at) "
            "VALUES (10, '장현', '2026-06-15', 1, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO subjects (id, name, birth_date, created_by, created_at, updated_at) "
            "VALUES (20, '장준', NULL, 1, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO trackers (id, subject_id, category, name, created_at, updated_at) "
            "VALUES (100, 10, 'babycare', '장현 육아', ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO trackers (id, subject_id, category, name, created_at, updated_at) "
            "VALUES (101, 10, 'workout', '장현 운동', ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO trackers (id, subject_id, category, name, created_at, updated_at) "
            "VALUES (102, 20, 'babycare', '장준 육아', ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO tracker_memberships (tracker_id, member_id, role, created_at, updated_at) "
            "VALUES (100, 1, 'Owner', ?, ?)",
            (ts, ts),
        )
        sleep_type_id = conn.execute(
            "SELECT id FROM activity_types WHERE code = 'sleep' AND tracker_id IS NULL"
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO entries (tracker_id, activity_type_id, started_at, ended_at, details, created_by, created_at, updated_at) "
            "VALUES (100, ?, ?, ?, '{}', 1, ?, ?)",
            (sleep_type_id, ts, ts, ts, ts),
        )
        conn.commit()
    finally:
        conn.close()

    command.upgrade(alembic_cfg, "head")

    verify = sqlite3.connect(db_file)
    try:
        tables = {
            row[0]
            for row in verify.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        assert "subjects" not in tables

        cols = {row[1] for row in verify.execute("PRAGMA table_info(trackers)").fetchall()}
        assert "birth_date" in cols
        assert "subject_id" not in cols

        trackers = {
            row[0]: (row[1], row[2], row[3])
            for row in verify.execute(
                "SELECT id, category, name, birth_date FROM trackers ORDER BY id"
            ).fetchall()
        }
        assert trackers == {
            100: ("babycare", "장현 육아", "2026-06-15"),
            101: ("workout", "장현 운동", None),
            102: ("babycare", "장준 육아", None),
        }
        assert verify.execute("SELECT COUNT(*) FROM tracker_memberships").fetchone()[0] == 1
        assert verify.execute("SELECT COUNT(*) FROM entries").fetchone()[0] == 1
    finally:
        verify.close()


def test_migration_0030_relaxes_routine_item_activity_type_and_adds_muscle_group_id(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "migrate_0030.db"
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(alembic_cfg, "0029_workout_muscle_groups")

    ts = "2026-12-23T00:00:00+00:00"
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute(
            "INSERT INTO trackers (id, category, name, created_at, updated_at) "
            "VALUES (1, 'workout', '내 운동', ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO activity_types (id, tracker_id, category, code, name, source_type, supports_timer, is_active, display_order, created_at, updated_at) "
            "VALUES (10, 1, 'workout', 'pushup', '푸시업', 'custom', 0, 1, 0, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO workout_muscle_groups (id, tracker_id, name, color, display_order, created_at, updated_at) "
            "VALUES (20, 1, '가슴', 'rose', 0, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO workout_routines (id, tracker_id, name, routine_type, display_order, created_at, updated_at) "
            "VALUES (30, 1, '기존 루틴', 'regular', 0, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO workout_routine_items (id, routine_id, activity_type_id, goal_type, goal_value, display_order, created_at, updated_at) "
            "VALUES (40, 30, 10, 'reps', 50, 0, ?, ?)",
            (ts, ts),
        )
        conn.commit()
    finally:
        conn.close()

    command.upgrade(alembic_cfg, "head")

    verify = sqlite3.connect(db_file)
    try:
        verify.execute("PRAGMA foreign_keys=ON")
        col_info = {
            row[1]: row for row in verify.execute("PRAGMA table_info(workout_routine_items)").fetchall()
        }
        assert "muscle_group_id" in col_info
        assert col_info["activity_type_id"][3] == 0  # notnull == 0 (nullable)

        existing = verify.execute(
            "SELECT activity_type_id, muscle_group_id, goal_type, goal_value FROM workout_routine_items WHERE id = 40"
        ).fetchone()
        assert existing == (10, None, "reps", 50)

        # Insert muscle-group item with activity_type_id = NULL and verify CASCADE delete
        verify.execute(
            "INSERT INTO workout_routine_items (id, routine_id, activity_type_id, muscle_group_id, goal_type, goal_value, display_order, created_at, updated_at) "
            "VALUES (41, 30, NULL, 20, 'sets', 12, 1, ?, ?)",
            (ts, ts),
        )
        verify.commit()
        verify.execute("DELETE FROM workout_muscle_groups WHERE id = 20")
        verify.commit()
        remaining = verify.execute("SELECT id FROM workout_routine_items ORDER BY id").fetchall()
        assert remaining == [(40,)]
    finally:
        verify.close()


def test_migration_0035_adds_goal_per_side_default_false_and_preserves_existing_rows(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "migrate_0035.db"
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(alembic_cfg, "0034_seed_diet_sleep_and_default_window")

    ts = "2026-12-25T00:00:00+00:00"
    conn = sqlite3.connect(db_file)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute(
            "INSERT INTO trackers (id, category, name, created_at, updated_at) "
            "VALUES (1, 'workout', '내 운동', ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO activity_types (id, tracker_id, category, code, name, source_type, supports_timer, is_active, display_order, created_at, updated_at) "
            "VALUES (10, 1, 'workout', 'ankle', '발목 스트레칭', 'custom', 1, 1, 0, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO workout_routines (id, tracker_id, name, routine_type, display_order, created_at, updated_at) "
            "VALUES (30, 1, '기존 루틴', 'regular', 0, ?, ?)",
            (ts, ts),
        )
        conn.execute(
            "INSERT INTO workout_routine_items (id, routine_id, activity_type_id, goal_type, goal_value, display_order, created_at, updated_at) "
            "VALUES (40, 30, 10, 'seconds', 30, 0, ?, ?)",
            (ts, ts),
        )
        conn.commit()
    finally:
        conn.close()

    command.upgrade(alembic_cfg, "head")

    verify = sqlite3.connect(db_file)
    try:
        col_info = {
            row[1]: row
            for row in verify.execute("PRAGMA table_info(workout_routine_items)").fetchall()
        }
        assert "goal_per_side" in col_info
        assert col_info["goal_per_side"][3] == 1  # NOT NULL
        assert str(col_info["goal_per_side"][4]) == "0"  # DEFAULT 0

        existing = verify.execute(
            "SELECT goal_type, goal_value, goal_per_side FROM workout_routine_items WHERE id = 40"
        ).fetchone()
        assert existing == ("seconds", 30, 0)
    finally:
        verify.close()

    # Verify downgrade and re-upgrade round-trip
    command.downgrade(alembic_cfg, "0034_seed_diet_sleep_and_default_window")
    verify_down = sqlite3.connect(db_file)
    try:
        cols_down = {
            row[1] for row in verify_down.execute("PRAGMA table_info(workout_routine_items)").fetchall()
        }
        assert "goal_per_side" not in cols_down
    finally:
        verify_down.close()

    command.upgrade(alembic_cfg, "head")
