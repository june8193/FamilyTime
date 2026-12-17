from fastapi.testclient import TestClient
from sqlalchemy import inspect, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.models import EntryFieldPreset, Member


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


def _setup_tracker_with_roles(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], Member, Member, Member, Member]:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    editor = _make_member(db_session, "grandma@family.org", "할머니")
    viewer = _make_member(db_session, "aunt@family.org", "고모")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    sub_res = client.post("/api/subjects", json={"name": "장현", "birth_date": "2026-06-15"})
    assert sub_res.status_code == 201
    tracker_res = client.post(
        "/api/trackers",
        json={"subject_id": sub_res.json()["id"], "category": "babycare", "name": "장현 육아"},
    )
    assert tracker_res.status_code == 201
    tracker_id = tracker_res.json()["id"]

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

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, editor, viewer, outsider


def test_entry_field_presets_table_and_unique_constraint_exist(db_engine: Engine) -> None:
    inspector = inspect(db_engine)
    assert "entry_field_presets" in inspector.get_table_names()

    columns = {col["name"] for col in inspector.get_columns("entry_field_presets")}
    expected = {
        "id",
        "tracker_id",
        "activity_type_id",
        "field_key",
        "value",
        "display_order",
        "created_by",
        "created_at",
        "updated_at",
    }
    assert expected.issubset(columns)

    uniques = inspector.get_unique_constraints("entry_field_presets")
    assert any(
        set(uc["column_names"]) == {"tracker_id", "activity_type_id", "field_key", "value"}
        for uc in uniques
    )


def test_presets_get_and_post_rbac_and_ordering(client: TestClient, db_session: Session) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    formula_id = activity_map["formula"]
    memo_id = activity_map["memo"]

    # Editor can create presets; display_order increments per (tracker, activity_type, field_key)
    _login_as(client, db_session, editor)
    res1 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": formula_id, "field_key": "amount_ml", "value": " 160 "},
    )
    assert res1.status_code == 201
    body1 = res1.json()
    assert body1["tracker_id"] == tracker_id
    assert body1["activity_type_id"] == formula_id
    assert body1["field_key"] == "amount_ml"
    assert body1["value"] == "160"
    assert body1["display_order"] == 0
    assert body1["created_by"] == editor.id

    res2 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": formula_id, "field_key": "amount_ml", "value": "200"},
    )
    assert res2.status_code == 201
    assert res2.json()["display_order"] == 1

    # Owner can create on another activity_type
    _login_as(client, db_session, owner)
    res3 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": memo_id, "field_key": "memo", "value": "고구마"},
    )
    assert res3.status_code == 201
    assert res3.json()["display_order"] == 0

    # Viewer can GET all or filtered by activity_type_id, but cannot POST (403)
    _login_as(client, db_session, viewer)
    get_all = client.get(f"/api/trackers/{tracker_id}/presets")
    assert get_all.status_code == 200
    assert [p["value"] for p in get_all.json()] == ["160", "200", "고구마"]

    get_filtered = client.get(
        f"/api/trackers/{tracker_id}/presets", params={"activity_type_id": formula_id}
    )
    assert get_filtered.status_code == 200
    assert [p["value"] for p in get_filtered.json()] == ["160", "200"]

    viewer_post = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": formula_id, "field_key": "amount_ml", "value": "120"},
    )
    assert viewer_post.status_code == 403

    # Outsider gets 404 on GET and POST
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/presets").status_code == 404
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": formula_id, "field_key": "amount_ml", "value": "120"},
        ).status_code
        == 404
    )


def test_presets_field_key_and_value_validation(client: TestClient, db_session: Session) -> None:
    tracker_id, activity_map, owner, _, _, _ = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    # Create a custom activity type with text, number, select, boolean fields
    custom_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "간식",
            "supports_timer": False,
            "field_schema": [
                {"key": "snack_item", "label": "간식명", "type": "text", "required": True},
                {"key": "kcal", "label": "열량", "type": "number", "required": False},
                {
                    "key": "mood",
                    "label": "기분",
                    "type": "select",
                    "required": False,
                    "options": ["좋음", "보통"],
                },
                {"key": "finished", "label": "완식", "type": "boolean", "required": False},
            ],
        },
    )
    assert custom_res.status_code == 201
    custom_id = custom_res.json()["id"]

    # Built-in supported fields succeed
    for code, field_key, val in [
        ("baby_food", "menu", "소고기 미음"),
        ("baby_food", "amount_g", "80"),
        ("medication", "medicine_name", "타이레놀"),
        ("medication", "dosage", "5ml"),
        ("medication", "temperature_c", "37.8"),
        ("hospital", "hospital_name", "서울소아과"),
        ("hospital", "diagnosis", "감기"),
        ("hospital", "temperature_c", "36.5"),
        ("sleep", "memo", "잘 잤음"),
    ]:
        res = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": activity_map[code], "field_key": field_key, "value": val},
        )
        assert res.status_code == 201, f"Failed for {code}.{field_key}: {res.text}"

    # Excluded built-in fields and unknown fields are rejected with 422
    for code, field_key, val in [
        ("sleep", "sleep_type", "낮잠"),
        ("breastfeeding", "side", "좌"),
        ("diaper", "diaper_type", "소변"),
        ("formula", "unknown_key", "100"),
    ]:
        res = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": activity_map[code], "field_key": field_key, "value": val},
        )
        assert res.status_code == 422

    # Custom text, number, and memo succeed; select and boolean fail with 422
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": custom_id, "field_key": "snack_item", "value": "고구마"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": custom_id, "field_key": "kcal", "value": "125.5"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": custom_id, "field_key": "memo", "value": "잘 먹음"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": custom_id, "field_key": "mood", "value": "좋음"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": custom_id, "field_key": "finished", "value": "true"},
        ).status_code
        == 422
    )

    # Blank and out-of-range numeric values are rejected with 422
    for code, field_key, bad_val in [
        ("formula", "amount_ml", "   "),
        ("formula", "amount_ml", "0"),
        ("formula", "amount_ml", "2001"),
        ("formula", "amount_ml", "160.5"),
        ("formula", "amount_ml", "abc"),
        ("baby_food", "amount_g", "0"),
        ("medication", "temperature_c", "29.9"),
        ("medication", "temperature_c", "45.1"),
        ("medication", "temperature_c", "nan"),
    ]:
        res = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": activity_map[code], "field_key": field_key, "value": bad_val},
        )
        assert res.status_code == 422, f"Expected 422 for {code}.{field_key}={bad_val!r}"

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": custom_id, "field_key": "kcal", "value": "inf"},
        ).status_code
        == 422
    )


def test_presets_duplicate_conflict_max_limit_delete_and_cascade(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    formula_id = activity_map["formula"]
    memo_id = activity_map["memo"]

    # Create a second tracker owned by owner to verify cross-tracker DELETE isolation
    _login_as(client, db_session, owner)
    other_sub = client.post("/api/subjects", json={"name": "장준", "birth_date": "2024-01-01"}).json()
    other_tracker_id = client.post(
        "/api/trackers",
        json={"subject_id": other_sub["id"], "category": "babycare", "name": "장준 육아"},
    ).json()["id"]

    # Duplicate value returns 409 Conflict
    first = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": formula_id, "field_key": "amount_ml", "value": "160"},
    )
    assert first.status_code == 201
    preset_id = first.json()["id"]

    dup = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": formula_id, "field_key": "amount_ml", "value": " 160 "},
    )
    assert dup.status_code == 409

    # Max 30 presets per field -> 31st returns 422
    for idx in range(1, 31):
        res = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": memo_id, "field_key": "memo", "value": f"메모-{idx}"},
        )
        assert res.status_code == 201

    over_limit = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": memo_id, "field_key": "memo", "value": "메모-31"},
    )
    assert over_limit.status_code == 422

    # Viewer gets 403 on DELETE, outsider gets 404, wrong tracker gets 404
    _login_as(client, db_session, viewer)
    assert client.delete(f"/api/trackers/{tracker_id}/presets/{preset_id}").status_code == 403

    _login_as(client, db_session, outsider)
    assert client.delete(f"/api/trackers/{tracker_id}/presets/{preset_id}").status_code == 404

    _login_as(client, db_session, owner)
    assert client.delete(f"/api/trackers/{other_tracker_id}/presets/{preset_id}").status_code == 404

    # Editor can DELETE preset
    _login_as(client, db_session, editor)
    assert client.delete(f"/api/trackers/{tracker_id}/presets/{preset_id}").status_code == 204
    remaining = client.get(
        f"/api/trackers/{tracker_id}/presets", params={"activity_type_id": formula_id}
    ).json()
    assert remaining == []

    # Deleting Tracker cascades to remaining presets
    _login_as(client, db_session, owner)
    assert client.delete(f"/api/trackers/{tracker_id}").status_code == 204
    assert (
        db_session.scalars(
            select(EntryFieldPreset).where(EntryFieldPreset.tracker_id == tracker_id)
        ).all()
        == []
    )


def test_presets_reorder_rbac_validation_and_persistence(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    baby_food_id = activity_map["baby_food"]
    formula_id = activity_map["formula"]

    _login_as(client, db_session, owner)
    p1 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": baby_food_id, "field_key": "menu", "value": "소고기미음"},
    ).json()
    p2 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": baby_food_id, "field_key": "menu", "value": "단호박죽"},
    ).json()
    p3 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": baby_food_id, "field_key": "menu", "value": "닭고기죽"},
    ).json()
    other_field_preset = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": formula_id, "field_key": "amount_ml", "value": "160"},
    ).json()

    # Viewer gets 403, outsider gets 404
    _login_as(client, db_session, viewer)
    res_viewer = client.put(
        f"/api/trackers/{tracker_id}/presets/reorder",
        json={
            "activity_type_id": baby_food_id,
            "field_key": "menu",
            "preset_ids": [p3["id"], p1["id"], p2["id"]],
        },
    )
    assert res_viewer.status_code == 403

    _login_as(client, db_session, outsider)
    res_outsider = client.put(
        f"/api/trackers/{tracker_id}/presets/reorder",
        json={
            "activity_type_id": baby_food_id,
            "field_key": "menu",
            "preset_ids": [p3["id"], p1["id"], p2["id"]],
        },
    )
    assert res_outsider.status_code == 404

    # Mismatched set (missing ID, duplicate ID, foreign field ID) returns 422
    _login_as(client, db_session, editor)
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/presets/reorder",
            json={
                "activity_type_id": baby_food_id,
                "field_key": "menu",
                "preset_ids": [p3["id"], p1["id"]],
            },
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/presets/reorder",
            json={
                "activity_type_id": baby_food_id,
                "field_key": "menu",
                "preset_ids": [p3["id"], p1["id"], p1["id"]],
            },
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/presets/reorder",
            json={
                "activity_type_id": baby_food_id,
                "field_key": "menu",
                "preset_ids": [p3["id"], p1["id"], other_field_preset["id"]],
            },
        ).status_code
        == 422
    )

    # Editor can reorder and display_order is persisted as 0..N-1
    reordered = client.put(
        f"/api/trackers/{tracker_id}/presets/reorder",
        json={
            "activity_type_id": baby_food_id,
            "field_key": "menu",
            "preset_ids": [p3["id"], p1["id"], p2["id"]],
        },
    )
    assert reordered.status_code == 200
    assert [(item["value"], item["display_order"]) for item in reordered.json()] == [
        ("닭고기죽", 0),
        ("소고기미음", 1),
        ("단호박죽", 2),
    ]

    listed = client.get(
        f"/api/trackers/{tracker_id}/presets", params={"activity_type_id": baby_food_id}
    )
    assert listed.status_code == 200
    assert [(item["value"], item["display_order"]) for item in listed.json()] == [
        ("닭고기죽", 0),
        ("소고기미음", 1),
        ("단호박죽", 2),
    ]


