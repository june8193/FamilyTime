import traceback
from pathlib import Path

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory

from alembic import command
from app.backup import create_sqlite_backup
from app.config import BACKEND_DIR
from app.db import create_db_engine, resolve_sqlite_file_path
from app.logging_config import emit_structured_log


def _build_alembic_config(database_url: str) -> Config:
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", database_url)
    return alembic_cfg


def run_startup_migrations_with_backup(
    database_url: str,
    backup_dir: Path,
    max_count: int,
) -> Path | None:
    """Detect pending Alembic migrations on file SQLite DBs, back up via WAL-safe .backup(), and upgrade head."""
    db_file = resolve_sqlite_file_path(database_url)
    if db_file is None:
        return None

    alembic_cfg = _build_alembic_config(database_url)
    head_revision = ScriptDirectory.from_config(alembic_cfg).get_current_head()

    backup_path: Path | None = None
    try:
        if db_file.exists() and db_file.stat().st_size > 0:
            probe_engine = create_db_engine(database_url)
            try:
                with probe_engine.connect() as conn:
                    current_revision = MigrationContext.configure(conn).get_current_revision()
            finally:
                probe_engine.dispose()

            if current_revision == head_revision:
                return None

            backup_path = create_sqlite_backup(
                source_db_path=db_file,
                backup_dir=backup_dir,
                prefix="familytime_pre_migration",
                max_count=max_count,
            )
        else:
            db_file.parent.mkdir(parents=True, exist_ok=True)

        command.upgrade(alembic_cfg, "head")
    except Exception as exc:
        emit_structured_log(
            level="ERROR",
            source="ops",
            message="Alembic migration failed",
            error_type=type(exc).__name__,
            traceback=traceback.format_exc(),
        )
        raise

    emit_structured_log(
        level="INFO",
        source="ops",
        message=f"Alembic migration completed (head={head_revision})",
    )
    return backup_path
