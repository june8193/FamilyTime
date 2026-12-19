from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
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
    owner = _make_member(db_session, "owner@family.org", "아빠")
    editor = _make_member(db_session, "editor@family.org", "엄마")
    viewer = _make_member(db_session, "viewer@family.org", "고모")

    _login_as(client, db_session, owner)
    sub_res = client.post("/api/subjects", json={"name": "장현"})
    assert sub_res.status_code == 201
    tr_res = client.post(
        "/api/trackers",
        json={"subject_id": sub_res.json()["id"], "category": "babycare", "name": "장현 육아"},
    )
    assert tr_res.status_code == 201
    tracker_id = tr_res.json()["id"]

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
    return tracker_id, owner, editor, viewer


def test_owner_and_editor_can_manage_custom_activity_types_and_builtin_is_immutable(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer = _setup_tracker_with_roles(client, db_session)

    # Built-in list initially has 9 items
    list_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    assert list_res.status_code == 200
    builtin_types = list_res.json()
    assert len(builtin_types) == 9
    sleep_id = next(t["id"] for t in builtin_types if t["code"] == "sleep")

    # Built-in cannot be modified or deleted even by Owner
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
            json={"name": "수면 변경"},
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/trackers/{tracker_id}/activity-types/{sleep_id}").status_code == 403
    )

    custom_payload = {
        "name": "체온 측정",
        "supports_timer": False,
        "field_schema": [
            {"key": "temp", "label": "체온", "type": "number", "required": True, "unit": "℃"},
            {"key": "note", "label": "증상", "type": "text", "required": False},
            {
                "key": "mood",
                "label": "기분",
                "type": "select",
                "required": True,
                "options": ["좋음", "보통", "보챔"],
                "display_mode": "chip",
            },
            {"key": "fever_patch", "label": "해열패치 부착", "type": "boolean", "required": False},
        ],
    }

    # Viewer receives 403 when trying to create
    _login_as(client, db_session, viewer)
    res = client.post(f"/api/trackers/{tracker_id}/activity-types", json=custom_payload)
    assert res.status_code == 403

    # Editor can create, update, and deactivate custom Activity Type (built-in still 403)
    _login_as(client, db_session, editor)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
            json={"name": "수면 변경"},
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/trackers/{tracker_id}/activity-types/{sleep_id}").status_code == 403
    )
    editor_create_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "편집자 활동", "supports_timer": False},
    )
    assert editor_create_res.status_code == 201
    editor_custom_id = editor_create_res.json()["id"]
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{editor_custom_id}",
            json={"name": "편집자 활동 수정"},
        ).status_code
        == 200
    )
    assert (
        client.delete(f"/api/trackers/{tracker_id}/activity-types/{editor_custom_id}").status_code
        == 200
    )

    # Owner creates custom Activity Type
    _login_as(client, db_session, owner)
    create_res = client.post(f"/api/trackers/{tracker_id}/activity-types", json=custom_payload)
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["source_type"] == "custom"
    assert created["tracker_id"] == tracker_id
    assert created["is_active"] is True
    assert created["name"] == "체온 측정"
    assert created["supports_timer"] is False
    assert len(created["field_schema"]) == 4

    custom_id = created["id"]

    # Viewer cannot update or deactivate
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
            json={"name": "변경"},
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/trackers/{tracker_id}/activity-types/{custom_id}").status_code
        == 403
    )

    # Owner updates custom Activity Type
    _login_as(client, db_session, owner)
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
        json={"name": "정밀 체온", "supports_timer": True},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["name"] == "정밀 체온"
    assert patch_res.json()["supports_timer"] is True

    # Owner deactivates custom Activity Type
    del_res = client.delete(f"/api/trackers/{tracker_id}/activity-types/{custom_id}")
    assert del_res.status_code == 200
    assert del_res.json()["is_active"] is False

    # Active listing excludes deactivated custom Activity Type, include_inactive=true includes it
    active_list = client.get(f"/api/trackers/{tracker_id}/activity-types").json()
    assert all(t["id"] != custom_id for t in active_list)
    full_list = client.get(
        f"/api/trackers/{tracker_id}/activity-types?include_inactive=true"
    ).json()
    assert any(t["id"] == custom_id and t["is_active"] is False for t in full_list)


def test_dynamic_field_schema_validation_and_custom_timer_lifecycle(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    # Create custom Activity Type with all 4 field types and timer support
    create_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "터미타임",
            "supports_timer": True,
            "field_schema": [
                {"key": "weight", "label": "체중", "type": "number", "required": True, "unit": "kg"},
                {"key": "reaction", "label": "반응", "type": "text", "required": False},
                {
                    "key": "mat",
                    "label": "매트",
                    "type": "select",
                    "required": True,
                    "options": ["거실", "침실"],
                    "display_mode": "dropdown",
                },
                {"key": "happy", "label": "기분 좋음", "type": "boolean", "required": True},
            ],
        },
    )
    assert create_res.status_code == 201
    custom_id = create_res.json()["id"]

    _login_as(client, db_session, editor)
    base_time = "2026-12-17T01:00:00Z"

    # Empty details and partial details omitting required fields -> 201 (relaxed validation)
    empty_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": custom_id,
            "started_at": base_time,
            "ended_at": base_time,
            "details": {},
        },
    )
    assert empty_res.status_code == 201
    assert empty_res.json()["details"] == {}

    partial_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": custom_id,
            "started_at": base_time,
            "ended_at": base_time,
            "details": {"weight": 7.2, "mat": "거실"},
        },
    )
    assert partial_res.status_code == 201
    assert partial_res.json()["details"] == {"weight": 7.2, "mat": "거실"}

    # PATCH clearing required fields to empty -> 200
    patch_empty_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{partial_res.json()['id']}",
        json={"details": {}},
    )
    assert patch_empty_res.status_code == 200
    assert patch_empty_res.json()["details"] == {}

    # Bool passed as number -> 422
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": custom_id,
                "started_at": base_time,
                "details": {"weight": True, "mat": "거실", "happy": True},
            },
        ).status_code
        == 422
    )

    # Invalid select option -> 422
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": custom_id,
                "started_at": base_time,
                "details": {"weight": 7.2, "mat": "주방", "happy": True},
            },
        ).status_code
        == 422
    )

    # Unknown extra key -> 422
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": custom_id,
                "started_at": base_time,
                "details": {"weight": 7.2, "mat": "거실", "happy": True, "unknown": "x"},
            },
        ).status_code
        == 422
    )

    # Valid entry -> 201
    ok_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": custom_id,
            "started_at": base_time,
            "ended_at": "2026-12-17T01:15:00Z",
            "details": {"weight": 7.2, "reaction": "  잘 버팀 ", "mat": "거실", "happy": False},
        },
    )
    assert ok_res.status_code == 201
    assert ok_res.json()["details"] == {
        "weight": 7.2,
        "reaction": "잘 버팀",
        "mat": "거실",
        "happy": False,
    }

    # Start & stop Active Timer for custom Activity Type
    start_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": custom_id,
            "started_at": "2026-12-17T02:00:00Z",
            "details": {"weight": 7.2, "mat": "침실", "happy": True},
        },
    )
    assert start_res.status_code == 201
    timer_id = start_res.json()["id"]

    stop_res = client.post(
        f"/api/trackers/{tracker_id}/timers/{timer_id}/stop",
        json={"ended_at": "2026-12-17T02:10:00Z"},
    )
    assert stop_res.status_code == 200
    assert stop_res.json()["ended_at"] is not None

    # Deactivate custom Activity Type -> new entries rejected, existing entries remain visible
    _login_as(client, db_session, owner)
    assert (
        client.delete(f"/api/trackers/{tracker_id}/activity-types/{custom_id}").status_code
        == 200
    )

    _login_as(client, db_session, editor)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": custom_id,
                "started_at": base_time,
                "details": {"weight": 7.2, "mat": "거실", "happy": True},
            },
        ).status_code
        == 422
    )
    entries_res = client.get(f"/api/trackers/{tracker_id}/entries")
    assert entries_res.status_code == 200
    assert len(entries_res.json()["items"]) == 4


def test_custom_activity_type_color_validation_persistence_and_rbac(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer = _setup_tracker_with_roles(client, db_session)

    # Built-in activity type color cannot be modified even by Owner
    _login_as(client, db_session, owner)
    builtin_types = client.get(f"/api/trackers/{tracker_id}/activity-types").json()
    sleep_id = next(t["id"] for t in builtin_types if t["code"] == "sleep")
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
            json={"color": "rose"},
        ).status_code
        == 403
    )

    # Invalid color value (e.g. arbitrary hex or unknown key) is rejected with 422
    for invalid_color in ("#ff0000", "neon", ""):
        res = client.post(
            f"/api/trackers/{tracker_id}/activity-types",
            json={"name": "잘못된 색상", "color": invalid_color},
        )
        assert res.status_code == 422

    # Create with explicit preset color
    create_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "체온 측정", "color": "rose"},
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["color"] == "rose"
    custom_id = created["id"]

    # Create without color -> defaults to None (auto)
    auto_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "자동 색상", "color": None},
    )
    assert auto_res.status_code == 201
    assert auto_res.json()["color"] is None

    # Viewer cannot update custom activity type color; Editor can
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
            json={"color": "emerald"},
        ).status_code
        == 403
    )
    _login_as(client, db_session, editor)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
            json={"color": "sky"},
        ).status_code
        == 200
    )

    # Owner updates color to another valid preset
    _login_as(client, db_session, owner)
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
        json={"color": "emerald"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["color"] == "emerald"

    # Invalid color on PATCH -> 422
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
            json={"color": "#123456"},
        ).status_code
        == 422
    )

    # Owner resets color to null (auto)
    reset_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}",
        json={"color": None},
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["color"] is None

    # Verify via tracker detail endpoint
    detail_res = client.get(f"/api/trackers/{tracker_id}")
    assert detail_res.status_code == 200
    custom_item = next(
        t for t in detail_res.json()["activity_types"] if t["id"] == custom_id
    )
    assert custom_item["color"] is None

