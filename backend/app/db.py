from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session
from sqlalchemy.pool import StaticPool


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy models."""


def _is_in_memory_sqlite(database_url: str) -> bool:
    return database_url.startswith("sqlite") and ":memory:" in database_url


def create_db_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine with SQLite pragmas configured."""
    is_sqlite = database_url.startswith("sqlite")
    is_memory = _is_in_memory_sqlite(database_url)

    engine_kwargs: dict = {}
    if is_sqlite:
        engine_kwargs["connect_args"] = {"check_same_thread": False}
    if is_memory:
        engine_kwargs["poolclass"] = StaticPool

    engine = create_engine(database_url, **engine_kwargs)

    if is_sqlite:

        @event.listens_for(engine, "connect")
        def _configure_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            if not is_memory:
                cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()

    return engine


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency placeholder overridden by app state or test fixtures."""
    raise RuntimeError("Database dependency is not configured")
