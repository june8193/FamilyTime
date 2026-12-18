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
    owner = _make_member(db_session, "color-owner@family.org", "아빠")
    editor = _make_member(db_session, "color-editor@family.org", "엄마")
    viewer = _make_member(db_session, "color-viewer@family.org", "고모")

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


def test_15_color_palette_includes_yellow_brown_pink(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    for color in ("yellow", "brown", "pink"):
        res = client.post(
            f"/api/trackers/{tracker_id}/activity-types",
            json={"name": f"테스트-{color}", "color": color},
        )
        assert res.status_code == 201
        assert res.json()["color"] == color


def test_activity_type_response_includes_subtype_colors_by_default(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    list_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 9
    for item in items:
        assert item["subtype_colors"] == {}

    detail_res = client.get(f"/api/trackers/{tracker_id}")
    assert detail_res.status_code == 200
    for item in detail_res.json()["activity_types"]:
        assert item["subtype_colors"] == {}


def test_patch_activity_type_colors_overrides_isolation_reset_and_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    # Create a second tracker to verify per-Tracker isolation
    sub2_res = client.post("/api/subjects", json={"name": "장준"})
    assert sub2_res.status_code == 201
    tr2_res = client.post(
        "/api/trackers",
        json={"subject_id": sub2_res.json()["id"], "category": "babycare", "name": "장준 육아"},
    )
    assert tr2_res.status_code == 201
    tracker2_id = tr2_res.json()["id"]

    builtin_types = client.get(f"/api/trackers/{tracker_id}/activity-types").json()
    by_code = {t["code"]: t for t in builtin_types}
    diaper_id = by_code["diaper"]["id"]
    sleep_id = by_code["sleep"]["id"]
    bf_id = by_code["breastfeeding"]["id"]
    formula_id = by_code["formula"]["id"]

    # 1. Set representative color + subtype colors on diaper
    res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
        json={
            "color": "pink",
            "subtype_colors": {"소변": "yellow", "대변": "brown", "혼합": "olive"},
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["color"] == "pink"
    assert body["subtype_colors"] == {"소변": "yellow", "대변": "brown", "혼합": "olive"}

    # 2. Set sleep and breastfeeding subtype colors
    sleep_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{sleep_id}/colors",
        json={"subtype_colors": {"밤잠": "violet", "낮잠": "cyan"}},
    )
    assert sleep_res.status_code == 200
    assert sleep_res.json()["color"] is None
    assert sleep_res.json()["subtype_colors"] == {"밤잠": "violet", "낮잠": "cyan"}

    bf_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{bf_id}/colors",
        json={"color": "rose", "subtype_colors": {"좌": "orange", "우": "pink"}},
    )
    assert bf_res.status_code == 200
    assert bf_res.json()["color"] == "rose"
    assert bf_res.json()["subtype_colors"] == {"좌": "orange", "우": "pink"}

    bath_id = by_code["bath"]["id"]
    bath_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{bath_id}/colors",
        json={"color": "cyan", "subtype_colors": {"물목욕": "cyan", "거품목욕": "violet"}},
    )
    assert bath_res.status_code == 200
    assert bath_res.json()["subtype_colors"] == {"물목욕": "cyan", "거품목욕": "violet"}

    # 3. Verify GET endpoints reflect merged overrides
    list_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    assert list_res.status_code == 200
    list_by_code = {t["code"]: t for t in list_res.json()}
    assert list_by_code["diaper"]["color"] == "pink"
    assert list_by_code["diaper"]["subtype_colors"] == {
        "소변": "yellow",
        "대변": "brown",
        "혼합": "olive",
    }

    detail_res = client.get(f"/api/trackers/{tracker_id}")
    assert detail_res.status_code == 200
    detail_by_code = {t["code"]: t for t in detail_res.json()["activity_types"]}
    assert detail_by_code["sleep"]["subtype_colors"] == {"밤잠": "violet", "낮잠": "cyan"}

    # 4. Verify second tracker is completely isolated
    tr2_list = client.get(f"/api/trackers/{tracker2_id}/activity-types").json()
    tr2_by_code = {t["code"]: t for t in tr2_list}
    assert tr2_by_code["diaper"]["color"] is None
    assert tr2_by_code["diaper"]["subtype_colors"] == {}
    assert tr2_by_code["sleep"]["subtype_colors"] == {}
    assert tr2_by_code["breastfeeding"]["color"] is None
    assert tr2_by_code["breastfeeding"]["subtype_colors"] == {}

    # 5. Partial update preserves existing overrides; null resets individual/all overrides
    partial_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
        json={"subtype_colors": {"소변": None}},
    )
    assert partial_res.status_code == 200
    assert partial_res.json()["color"] == "pink"
    assert partial_res.json()["subtype_colors"] == {"대변": "brown", "혼합": "olive"}

    reset_rep_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
        json={"color": None},
    )
    assert reset_rep_res.status_code == 200
    assert reset_rep_res.json()["color"] is None
    assert reset_rep_res.json()["subtype_colors"] == {"대변": "brown", "혼합": "olive"}

    reset_all_subtypes_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
        json={"subtype_colors": None},
    )
    assert reset_all_subtypes_res.status_code == 200
    assert reset_all_subtypes_res.json()["subtype_colors"] == {}

    # 6. Validation errors (422)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
            json={"color": "#ff0000"},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
            json={"subtype_colors": {"소변": "neon"}},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
            json={"subtype_colors": {"밤잠": "indigo"}},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{formula_id}/colors",
            json={"subtype_colors": {"소변": "yellow"}},
        ).status_code
        == 422
    )

    # 7. Custom activity type representative color via /colors endpoint & 404 isolation
    custom_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "체온", "color": "sky"},
    )
    assert custom_res.status_code == 201
    custom_id = custom_res.json()["id"]

    custom_patch = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}/colors",
        json={"color": "pink"},
    )
    assert custom_patch.status_code == 200
    assert custom_patch.json()["color"] == "pink"

    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{custom_id}/colors",
            json={"subtype_colors": {"소변": "yellow"}},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker2_id}/activity-types/{custom_id}/colors",
            json={"color": "yellow"},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/999999/colors",
            json={"color": "yellow"},
        ).status_code
        == 404
    )


def test_custom_select_activity_type_allows_subtype_color_overrides_and_reset(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    custom_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "놀이",
            "color": "emerald",
            "field_schema": [
                {
                    "key": "zone",
                    "label": "장소",
                    "type": "select",
                    "required": True,
                    "options": ["거실", "침실"],
                }
            ],
        },
    )
    assert custom_res.status_code == 201
    custom_id = custom_res.json()["id"]

    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}/colors",
        json={"subtype_colors": {"거실": "sky", "침실": "indigo"}},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["subtype_colors"] == {"거실": "sky", "침실": "indigo"}

    list_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    assert list_res.status_code == 200
    custom_item = next(t for t in list_res.json() if t["id"] == custom_id)
    assert custom_item["subtype_colors"] == {"거실": "sky", "침실": "indigo"}

    detail_res = client.get(f"/api/trackers/{tracker_id}")
    assert detail_res.status_code == 200
    detail_item = next(t for t in detail_res.json()["activity_types"] if t["id"] == custom_id)
    assert detail_item["subtype_colors"] == {"거실": "sky", "침실": "indigo"}

    bad_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}/colors",
        json={"subtype_colors": {"주방": "red"}},
    )
    assert bad_res.status_code == 422

    reset_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{custom_id}/colors",
        json={"subtype_colors": None},
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["subtype_colors"] == {}


def test_color_override_rbac_allows_owner_and_editor_blocks_viewer(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)
    builtin_types = client.get(f"/api/trackers/{tracker_id}/activity-types").json()
    diaper_id = next(t["id"] for t in builtin_types if t["code"] == "diaper")

    # Viewer is blocked with 403
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
            json={"color": "pink"},
        ).status_code
        == 403
    )

    # Editor is allowed
    _login_as(client, db_session, editor)
    editor_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
        json={"color": "pink", "subtype_colors": {"소변": "yellow"}},
    )
    assert editor_res.status_code == 200
    assert editor_res.json()["color"] == "pink"
    assert editor_res.json()["subtype_colors"] == {"소변": "yellow"}

    # Owner is allowed to reset
    _login_as(client, db_session, owner)
    owner_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{diaper_id}/colors",
        json={"color": None, "subtype_colors": None},
    )
    assert owner_res.status_code == 200
    assert owner_res.json()["color"] is None
    assert owner_res.json()["subtype_colors"] == {}
