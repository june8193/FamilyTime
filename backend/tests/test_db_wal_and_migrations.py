from pathlib import Path

from sqlalchemy import text

from app.db import create_db_engine


def test_file_sqlite_enables_wal_mode(tmp_path: Path):
    """File-based SQLite connections must enable WAL journal mode and foreign keys."""
    db_file = tmp_path / "familytime_test.db"
    engine = create_db_engine(f"sqlite:///{db_file}")
    try:
        with engine.connect() as conn:
            journal_mode = conn.execute(text("PRAGMA journal_mode")).scalar_one()
            foreign_keys = conn.execute(text("PRAGMA foreign_keys")).scalar_one()

        assert journal_mode.lower() == "wal"
        assert foreign_keys == 1
    finally:
        engine.dispose()


def test_alembic_migrations_apply_to_in_memory_db(db_session):
    """Isolated :memory: test DB has Alembic migration state applied."""
    version = db_session.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
    assert isinstance(version, str)
    assert len(version) > 0
