from collections.abc import Generator
from pathlib import Path

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from alembic import command
from app.config import Settings
from app.db import create_db_engine, get_db
from app.main import create_app

BACKEND_DIR = Path(__file__).resolve().parent.parent


def run_migrations_on_connection(connection) -> None:
    """Apply Alembic migrations using an existing SQLAlchemy connection."""
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.attributes["connection"] = connection
    command.upgrade(alembic_cfg, "head")


@pytest.fixture(autouse=True)
def _isolate_runtime_logging(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Isolate default log directory and runtime logging config from repo data/."""
    monkeypatch.setenv("LOG_DIR", str(tmp_path / "isolated_logs"))
    monkeypatch.setenv("LOGGING_CONFIG_PATH", str(tmp_path / "isolated_logging_config.json"))


@pytest.fixture()
def db_engine() -> Generator[Engine, None, None]:
    """Provide an isolated in-memory SQLite engine with Alembic migrations applied."""
    engine = create_db_engine("sqlite:///:memory:")

    with engine.begin() as conn:
        run_migrations_on_connection(conn)

    yield engine
    engine.dispose()


@pytest.fixture()
def db_session(db_engine: Engine) -> Generator[Session, None, None]:
    """Provide a SQLAlchemy session bound to the isolated in-memory engine."""
    testing_session_local = sessionmaker(bind=db_engine, autoflush=False, autocommit=False)
    session = testing_session_local()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(db_session: Session, tmp_path: Path) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to the isolated in-memory DB."""
    settings = Settings(
        app_env="development",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        log_dir=tmp_path / "logs",
        logging_config_path=tmp_path / "logging_config.json",
    )
    app = create_app(settings=settings)

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
