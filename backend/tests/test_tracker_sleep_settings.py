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
    owner = _make_member(db_session, "sleep-owner@family.org", "아빠")
    editor = _make_member(db_session, "sleep-editor@family.org", "엄마")
    viewer = _make_member(db_session, "sleep-viewer@family.org", "고모")
    outsider = _make_member(db_session, "sleep-outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    sub_res = client.post("/api/subjects", json={"name": "장현"})
    assert sub_res.status_code == 201
    tr_res = client.post(
        "/api/trackers",
        json={"subject_id": sub_res.json()["id"], "category": "babycare", "name": "장현 육아"},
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


def test_tracker_defaults_to_18_00_to_05_00_night_sleep_window(
    client: TestClient, db_session: Session
) -> None:
    tracker, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(client, db_session)
    assert tracker["night_sleep_start"] == "18:00"
    assert tracker["night_sleep_end"] == "05:00"

    _login_as(client, db_session, owner)
    subjects_res = client.get("/api/subjects")
    assert subjects_res.status_code == 200
    summary = subjects_res.json()[0]["trackers"][0]
    assert summary["night_sleep_start"] == "18:00"
    assert summary["night_sleep_end"] == "05:00"

    detail_res = client.get(f"/api/trackers/{tracker['id']}")
    assert detail_res.status_code == 200
    assert detail_res.json()["night_sleep_start"] == "18:00"
    assert detail_res.json()["night_sleep_end"] == "05:00"


def test_owner_and_editor_can_update_sleep_settings(
    client: TestClient, db_session: Session
) -> None:
    tracker, owner, editor, _viewer, _outsider = _setup_tracker_with_roles(client, db_session)
    tracker_id = tracker["id"]

    _login_as(client, db_session, owner)
    res_owner = client.patch(
        f"/api/trackers/{tracker_id}/sleep-settings",
        json={"night_sleep_start": "18:30", "night_sleep_end": "05:30"},
    )
    assert res_owner.status_code == 200
    assert res_owner.json()["night_sleep_start"] == "18:30"
    assert res_owner.json()["night_sleep_end"] == "05:30"

    _login_as(client, db_session, editor)
    res_editor = client.patch(
        f"/api/trackers/{tracker_id}/sleep-settings",
        json={"night_sleep_start": "20:00", "night_sleep_end": "06:00"},
    )
    assert res_editor.status_code == 200
    assert res_editor.json()["night_sleep_start"] == "20:00"
    assert res_editor.json()["night_sleep_end"] == "06:00"

    detail_res = client.get(f"/api/trackers/{tracker_id}")
    assert detail_res.status_code == 200
    assert detail_res.json()["night_sleep_start"] == "20:00"
    assert detail_res.json()["night_sleep_end"] == "06:00"


def test_viewer_and_outsider_cannot_update_sleep_settings(
    client: TestClient, db_session: Session
) -> None:
    tracker, _owner, _editor, viewer, outsider = _setup_tracker_with_roles(client, db_session)
    tracker_id = tracker["id"]

    _login_as(client, db_session, viewer)
    res_viewer = client.patch(
        f"/api/trackers/{tracker_id}/sleep-settings",
        json={"night_sleep_start": "18:30", "night_sleep_end": "05:30"},
    )
    assert res_viewer.status_code == 403

    _login_as(client, db_session, outsider)
    res_outsider = client.patch(
        f"/api/trackers/{tracker_id}/sleep-settings",
        json={"night_sleep_start": "18:30", "night_sleep_end": "05:30"},
    )
    assert res_outsider.status_code == 404


@pytest.mark.parametrize(
    ("start", "end"),
    [
        ("25:00", "05:00"),
        ("18:60", "05:00"),
        ("6:00", "05:00"),
        ("", "05:00"),
        ("18:00", "18:00"),
    ],
)
def test_invalid_sleep_settings_return_422(
    client: TestClient, db_session: Session, start: str, end: str
) -> None:
    tracker, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    res = client.patch(
        f"/api/trackers/{tracker['id']}/sleep-settings",
        json={"night_sleep_start": start, "night_sleep_end": end},
    )
    assert res.status_code == 422


def test_alembic_migration_0012_upgrade_and_downgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_0012.db"
    db_url = f"sqlite:///{db_file}"
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(cfg, "0011_tracker_activity_color_overrides")
    command.upgrade(cfg, "0012_tracker_night_sleep_window")

    engine = create_db_engine(db_url)
    try:
        cols = {c["name"] for c in inspect(engine).get_columns("trackers")}
        assert "night_sleep_start" in cols
        assert "night_sleep_end" in cols
    finally:
        engine.dispose()

    command.downgrade(cfg, "0011_tracker_activity_color_overrides")
    engine = create_db_engine(db_url)
    try:
        cols = {c["name"] for c in inspect(engine).get_columns("trackers")}
        assert "night_sleep_start" not in cols
        assert "night_sleep_end" not in cols
    finally:
        engine.dispose()
