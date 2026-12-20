from collections.abc import Generator
from contextlib import contextmanager

from fastapi import FastAPI
from sqlalchemy.orm import Session

from app.db import get_db


@contextmanager
def open_app_db_session(app: FastAPI) -> Generator[Session, None, None]:
    """Open a DB session honoring FastAPI dependency_overrides[get_db] for tests."""
    provider = app.dependency_overrides.get(get_db)
    if provider is None:
        session_factory = getattr(app.state, "db_session_factory", None)
        if session_factory is None:
            raise RuntimeError("Database session factory is not configured on app.state")
        db = session_factory()
        try:
            yield db
        finally:
            db.close()
        return

    provided = provider()
    if isinstance(provided, Generator):
        try:
            db = next(provided)
            yield db
        finally:
            provided.close()
    else:
        yield provided
