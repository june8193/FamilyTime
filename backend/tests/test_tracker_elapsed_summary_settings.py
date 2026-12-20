from pathlib import Path

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from alembic import command
from app.auth.sessions import create_db_session
from app.config import BACKEND_DIR
from app.db import create_db_engine
from app.models import Member


def _make_member(db_session: Session, email: str, display_name: str) -> Member:
    member = Member(
        email=email,
        display_name=display_name,
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)
    return member


def _login_as(client: TestClient, db_session: Session, member: Member) -> None:
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.set("familytime_session", session.id)


def _setup_tracker_with_roles(client: TestClient, db_session: Session):
    owner = _make_member(db_session, "elapsed-owner@family.org", "아빠")
    editor = _make_member(db_session, "elapsed-editor@family.org", "엄마")
    viewer = _make_member(db_session, "elapsed-viewer@family.org", "고모")
    outsider = _make_member(db_session, "elapsed-outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    tr_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "장현 육아"},
    )
    assert tr_res.status_code == 201
    tracker = tr_res.json()
    tracker_id = tracker["id"]

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": editor.id, "role": "Editor"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": viewer.id, "role": "Viewer"},
        ).status_code
        == 201
    )
    return tracker, owner, editor, viewer, outsider


def test_tracker_defaults_to_null_elapsed_summary_keys(
    client: TestClient, db_session: Session
) -> None:
    tracker, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(client, db_session)
    assert tracker["elapsed_summary_keys"] is None

    _login_as(client, db_session, owner)
    trackers_res = client.get("/api/trackers")
    assert trackers_res.status_code == 200
    assert trackers_res.json()[0]["elapsed_summary_keys"] is None

    detail_res = client.get(f"/api/trackers/{tracker['id']}")
    assert detail_res.status_code == 200
    assert detail_res.json()["elapsed_summary_keys"] is None


def test_owner_and_editor_can_update_elapsed_summary_settings(
    client: TestClient, db_session: Session
) -> None:
    tracker, owner, editor, _viewer, _outsider = _setup_tracker_with_roles(client, db_session)
    tracker_id = tracker["id"]

    _login_as(client, db_session, owner)
    res_owner = client.patch(
        f"/api/trackers/{tracker_id}/elapsed-summary-settings",
        json={"elapsed_summary_keys": ["sleep", "__meal__", "sleep", "diaper", "__meal__"]},
    )
    assert res_owner.status_code == 200
    assert res_owner.json()["elapsed_summary_keys"] == ["sleep", "__meal__", "diaper"]

    _login_as(client, db_session, editor)
    res_hide = client.patch(
        f"/api/trackers/{tracker_id}/elapsed-summary-settings",
        json={"elapsed_summary_keys": []},
    )
    assert res_hide.status_code == 200
    assert res_hide.json()["elapsed_summary_keys"] == []

    detail_res = client.get(f"/api/trackers/{tracker_id}")
    assert detail_res.status_code == 200
    assert detail_res.json()["elapsed_summary_keys"] == []

    res_reset = client.patch(
        f"/api/trackers/{tracker_id}/elapsed-summary-settings",
        json={"elapsed_summary_keys": None},
    )
    assert res_reset.status_code == 200
    assert res_reset.json()["elapsed_summary_keys"] is None


def test_viewer_and_outsider_cannot_update_elapsed_summary_settings(
    client: TestClient, db_session: Session
) -> None:
    tracker, _owner, _editor, viewer, outsider = _setup_tracker_with_roles(client, db_session)
    tracker_id = tracker["id"]

    _login_as(client, db_session, viewer)
    res_viewer = client.patch(
        f"/api/trackers/{tracker_id}/elapsed-summary-settings",
        json={"elapsed_summary_keys": ["sleep"]},
    )
    assert res_viewer.status_code == 403

    _login_as(client, db_session, outsider)
    res_outsider = client.patch(
        f"/api/trackers/{tracker_id}/elapsed-summary-settings",
        json={"elapsed_summary_keys": ["sleep"]},
    )
    assert res_outsider.status_code == 404


@pytest.mark.parametrize(
    "payload",
    [
        {"elapsed_summary_keys": [""]},
        {"elapsed_summary_keys": ["   "]},
        {"elapsed_summary_keys": ["sleep", ""]},
        {"elapsed_summary_keys": "sleep"},
        {"elapsed_summary_keys": [123]},
        {"elapsed_summary_keys": [None]},
        {},
    ],
)
def test_invalid_elapsed_summary_settings_return_422(
    client: TestClient, db_session: Session, payload: dict
) -> None:
    tracker, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    res = client.patch(
        f"/api/trackers/{tracker['id']}/elapsed-summary-settings",
        json=payload,
    )
    assert res.status_code == 422


def test_alembic_migration_0017_upgrade_and_downgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_0017.db"
    db_url = f"sqlite:///{db_file}"
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(cfg, "0016_seed_workout_builtin_activity_types")
    command.upgrade(cfg, "0017_tracker_elapsed_summary_keys")

    engine = create_db_engine(db_url)
    try:
        columns = {col["name"]: col for col in inspect(engine).get_columns("trackers")}
        assert "elapsed_summary_keys" in columns
        assert columns["elapsed_summary_keys"]["nullable"] is True
    finally:
        engine.dispose()

    command.downgrade(cfg, "0016_seed_workout_builtin_activity_types")

    engine = create_db_engine(db_url)
    try:
        columns_after = {col["name"] for col in inspect(engine).get_columns("trackers")}
        assert "elapsed_summary_keys" not in columns_after
    finally:
        engine.dispose()
