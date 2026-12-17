from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import create_db_engine
from app.main import create_app
from app.models import Member
from tests.conftest import run_migrations_on_connection


def test_alembic_creates_auth_tables(db_engine) -> None:
    inspector = inspect(db_engine)
    table_names = set(inspector.get_table_names())
    assert {"members", "sessions", "auth_access_logs"}.issubset(table_names)

    member_cols = {col["name"] for col in inspector.get_columns("members")}
    assert {
        "id",
        "email",
        "display_name",
        "is_active",
        "is_system_admin",
        "is_initial_admin",
        "created_at",
        "updated_at",
    }.issubset(member_cols)

    session_cols = {col["name"] for col in inspector.get_columns("sessions")}
    assert {"id", "member_id", "expires_at", "created_at", "last_seen_at"}.issubset(session_cols)

    log_cols = {col["name"] for col in inspector.get_columns("auth_access_logs")}
    assert {"id", "email", "attempted_at", "ip_address"}.issubset(log_cols)


def test_initial_admin_emails_bootstrapped_on_startup(tmp_path: Path) -> None:
    db_file = tmp_path / "bootstrap.db"
    db_url = f"sqlite:///{db_file}"
    engine = create_db_engine(db_url)
    with engine.begin() as conn:
        run_migrations_on_connection(conn)
    engine.dispose()

    settings = Settings(
        app_env="production",
        database_url=db_url,
        frontend_dist_dir=tmp_path / "dist-not-built",
        initial_admin_emails="Admin@Family.org, second.admin@family.org ",
    )

    app = create_app(settings=settings)
    with TestClient(app):
        pass

    verify_engine = create_db_engine(db_url)
    with Session(verify_engine) as session:
        admins = session.scalars(select(Member).order_by(Member.email)).all()
        assert len(admins) == 2
        assert [a.email for a in admins] == ["admin@family.org", "second.admin@family.org"]
        for admin in admins:
            assert admin.is_active is True
            assert admin.is_system_admin is True
            assert admin.is_initial_admin is True
    verify_engine.dispose()
