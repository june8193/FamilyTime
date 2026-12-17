from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.main import create_app


def _make_dev_client(
    db_session: Session,
    tmp_path: Path,
    *,
    app_env: str,
    dev_auth_bypass: bool,
) -> TestClient:
    settings = Settings(
        app_env=app_env,  # type: ignore[arg-type]
        dev_auth_bypass=dev_auth_bypass,
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        session_cookie_secure=False,
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app)


@pytest.mark.parametrize(
    ("app_env", "dev_auth_bypass"),
    [
        ("production", False),
        ("production", True),
        ("development", False),
    ],
)
def test_dev_auth_routes_are_not_registered_unless_both_flags_enabled(
    db_session: Session,
    tmp_path: Path,
    app_env: str,
    dev_auth_bypass: bool,
) -> None:
    with _make_dev_client(
        db_session, tmp_path, app_env=app_env, dev_auth_bypass=dev_auth_bypass
    ) as client:
        assert client.get("/auth/dev/personas").status_code == 404
        assert client.post("/auth/dev/login", json={"persona": "owner"}).status_code == 404


def test_dev_auth_bypass_lists_personas_and_switches_roles(
    db_session: Session, tmp_path: Path
) -> None:
    with _make_dev_client(
        db_session, tmp_path, app_env="development", dev_auth_bypass=True
    ) as client:
        personas_res = client.get("/auth/dev/personas")
        assert personas_res.status_code == 200
        personas = personas_res.json()["personas"]
        keys = {p["key"] for p in personas}
        assert {"owner", "editor", "viewer"}.issubset(keys)

        owner_res = client.post("/auth/dev/login", json={"persona": "owner"})
        assert owner_res.status_code == 200
        me_owner = client.get("/api/me")
        assert me_owner.status_code == 200
        assert me_owner.json()["email"] == "owner@familytime.local"
        assert me_owner.json()["is_system_admin"] is True

        viewer_res = client.post("/auth/dev/login", json={"persona": "viewer"})
        assert viewer_res.status_code == 200
        me_viewer = client.get("/api/me")
        assert me_viewer.status_code == 200
        assert me_viewer.json()["email"] == "viewer@familytime.local"
        assert me_viewer.json()["is_system_admin"] is False
