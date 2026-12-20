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


def test_diet_tracker_creation_birth_date_isolation_and_category_immutability(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "dieter@family.org", "준")
    _login_as(client, db_session, owner)

    # Create diet tracker
    res = client.post("/api/trackers", json={"category": "diet", "name": "내 식단"})
    assert res.status_code == 201
    body = res.json()
    assert body["category"] == "diet"
    assert body["name"] == "내 식단"
    assert body["birth_date"] is None
    tracker_id = body["id"]

    # birth_date is rejected on diet tracker creation and update
    bad_create = client.post(
        "/api/trackers",
        json={"category": "diet", "name": "아기 식단", "birth_date": "2026-01-01"},
    )
    assert bad_create.status_code == 422

    bad_patch_birth = client.patch(
        f"/api/trackers/{tracker_id}",
        json={"birth_date": "2026-01-01"},
    )
    assert bad_patch_birth.status_code == 422

    # Category is immutable after creation
    bad_patch_cat = client.patch(
        f"/api/trackers/{tracker_id}",
        json={"category": "babycare"},
    )
    assert bad_patch_cat.status_code == 422


def _create_diet_tracker(
    client: TestClient, db_session: Session, email: str = "dieter@family.org"
) -> tuple[int, dict[str, dict]]:
    owner = _make_member(db_session, email, "준")
    _login_as(client, db_session, owner)
    res = client.post("/api/trackers", json={"category": "diet", "name": "내 식단"})
    assert res.status_code == 201
    tracker_id = res.json()["id"]

    detail = client.get(f"/api/trackers/{tracker_id}")
    assert detail.status_code == 200
    by_code = {at["code"]: at for at in detail.json()["activity_types"]}
    return tracker_id, by_code


def test_diet_tracker_exposes_four_builtin_activity_types_and_isolates_categories(
    client: TestClient, db_session: Session
) -> None:
    diet_tracker_id, by_code = _create_diet_tracker(client, db_session)

    assert list(by_code.keys()) == ["meal", "snack", "water", "alcohol"]
    assert by_code["meal"]["name"] == "식사"
    assert by_code["snack"]["name"] == "간식"
    assert by_code["water"]["name"] == "수분"
    assert by_code["alcohol"]["name"] == "음주"
    for code in ("meal", "snack", "water", "alcohol"):
        assert by_code[code]["source_type"] == "built-in"
        assert by_code[code]["supports_timer"] is False
        assert by_code[code]["is_active"] is True

    # Other categories do not see diet built-in types, and diet does not see babycare/workout types
    workout_res = client.post("/api/trackers", json={"category": "workout", "name": "운동"})
    assert workout_res.status_code == 201
    workout_id = workout_res.json()["id"]
    workout_codes = [
        at["code"]
        for at in client.get(f"/api/trackers/{workout_id}/activity-types").json()
    ]
    assert set(workout_codes) == {"strength", "cardio", "mobility", "benchmark"}

    general_res = client.post("/api/trackers", json={"category": "general", "name": "일반"})
    assert general_res.status_code == 201
    general_id = general_res.json()["id"]
    assert client.get(f"/api/trackers/{general_id}/activity-types").json() == []

    # Cross-category entry logging is rejected
    workout_at_id = client.get(f"/api/trackers/{workout_id}/activity-types").json()[0]["id"]
    cross_res = client.post(
        f"/api/trackers/{diet_tracker_id}/entries",
        json={
            "activity_type_id": workout_at_id,
            "started_at": "2026-12-20T08:00:00+00:00",
            "details": {},
        },
    )
    assert cross_res.status_code in (404, 422)


def test_meal_and_snack_validation_and_normalization(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session)
    meal_id = by_code["meal"]["id"]
    snack_id = by_code["snack"]["id"]
    started_at = "2026-12-20T08:00:00+00:00"

    # Valid meal with meal_type, trimmed menu, calories_kcal=0
    meal_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": meal_id,
            "started_at": started_at,
            "details": {
                "meal_type": "아침",
                "menu": "  샐러드  ",
                "calories_kcal": 0,
            },
        },
    )
    assert meal_res.status_code == 201
    assert meal_res.json()["details"] == {
        "meal_type": "아침",
        "menu": "샐러드",
        "calories_kcal": 0,
    }

    # Update meal
    meal_entry_id = meal_res.json()["id"]
    patch_meal = client.patch(
        f"/api/trackers/{tracker_id}/entries/{meal_entry_id}",
        json={"details": {"meal_type": "점심", "menu": "비빔밥", "calories_kcal": 650}},
    )
    assert patch_meal.status_code == 200
    assert patch_meal.json()["details"] == {
        "meal_type": "점심",
        "menu": "비빔밥",
        "calories_kcal": 650,
    }

    # Invalid meal inputs -> 422
    for bad_meal in (
        {},  # missing required meal_type
        {"meal_type": "브런치"},  # invalid select option
        {"meal_type": "저녁", "calories_kcal": -1},
        {"meal_type": "저녁", "calories_kcal": 120.5},
        {"meal_type": "저녁", "calories_kcal": True},
        {"meal_type": "야식", "menu": "a" * 121},
        {"meal_type": "야식", "extra": 1},
    ):
        bad = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={"activity_type_id": meal_id, "started_at": started_at, "details": bad_meal},
        )
        assert bad.status_code == 422, f"Expected 422 for {bad_meal}, got {bad.status_code}"

    # Valid snack (empty details allowed, and menu + calories_kcal)
    snack_empty = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={"activity_type_id": snack_id, "started_at": started_at, "details": {}},
    )
    assert snack_empty.status_code == 201
    assert snack_empty.json()["details"] == {}

    snack_full = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": snack_id,
            "started_at": started_at,
            "details": {"menu": "  아몬드  ", "calories_kcal": 150},
        },
    )
    assert snack_full.status_code == 201
    assert snack_full.json()["details"] == {"menu": "아몬드", "calories_kcal": 150}

    for bad_snack in (
        {"calories_kcal": -5},
        {"calories_kcal": 10.5},
        {"menu": "x" * 121},
        {"extra": "x"},
    ):
        bad = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={"activity_type_id": snack_id, "started_at": started_at, "details": bad_snack},
        )
        assert bad.status_code == 422


def test_water_alcohol_validation_and_timer_rejection(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session)
    water_id = by_code["water"]["id"]
    alcohol_id = by_code["alcohol"]["id"]
    started_at = "2026-12-20T12:00:00+00:00"

    # Water: empty allowed, 1..5000 allowed
    w_empty = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={"activity_type_id": water_id, "started_at": started_at, "details": {}},
    )
    assert w_empty.status_code == 201
    assert w_empty.json()["details"] == {}

    w_ok = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={"activity_type_id": water_id, "started_at": started_at, "details": {"amount_ml": 350}},
    )
    assert w_ok.status_code == 201
    assert w_ok.json()["details"] == {"amount_ml": 350}

    for bad_water in (
        {"amount_ml": 0},
        {"amount_ml": 5001},
        {"amount_ml": 250.5},
        {"amount_ml": True},
        {"extra": 1},
    ):
        bad = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={"activity_type_id": water_id, "started_at": started_at, "details": bad_water},
        )
        assert bad.status_code == 422

    # Alcohol: empty allowed, valid drink_type, trimmed amount, calories_kcal
    a_empty = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={"activity_type_id": alcohol_id, "started_at": started_at, "details": {}},
    )
    assert a_empty.status_code == 201
    assert a_empty.json()["details"] == {}

    a_ok = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": alcohol_id,
            "started_at": started_at,
            "details": {"drink_type": "맥주", "amount": "  2잔  ", "calories_kcal": 300},
        },
    )
    assert a_ok.status_code == 201
    assert a_ok.json()["details"] == {"drink_type": "맥주", "amount": "2잔", "calories_kcal": 300}

    for bad_alc in (
        {"drink_type": "막걸리"},
        {"amount": "x" * 121},
        {"calories_kcal": -1},
        {"calories_kcal": True},
        {"extra": 1},
    ):
        bad = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={"activity_type_id": alcohol_id, "started_at": started_at, "details": bad_alc},
        )
        assert bad.status_code == 422

    # Built-in diet types do not support timers
    for code in ("meal", "snack", "water", "alcohol"):
        timer_res = client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": by_code[code]["id"], "started_at": started_at},
        )
        assert timer_res.status_code == 422


def test_diet_presets_subtype_colors_and_routine_rule_filters(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session)
    meal_id = by_code["meal"]["id"]
    snack_id = by_code["snack"]["id"]
    water_id = by_code["water"]["id"]
    alcohol_id = by_code["alcohol"]["id"]

    # Presets: menu, calories_kcal, amount_ml, amount, memo
    valid_presets = [
        (meal_id, "menu", "  닭가슴살 샐러드  ", "닭가슴살 샐러드"),
        (meal_id, "calories_kcal", "550", "550"),
        (meal_id, "memo", "저염식", "저염식"),
        (snack_id, "menu", "그릭요거트", "그릭요거트"),
        (snack_id, "calories_kcal", "180", "180"),
        (water_id, "amount_ml", "500", "500"),
        (alcohol_id, "amount", "2잔", "2잔"),
        (alcohol_id, "calories_kcal", "240", "240"),
    ]
    for at_id, field_key, raw_val, expected_val in valid_presets:
        res = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": at_id, "field_key": field_key, "value": raw_val},
        )
        assert res.status_code == 201, f"Failed preset {field_key}={raw_val}: {res.text}"
        assert res.json()["value"] == expected_val

    # Invalid preset values / select fields -> 422
    for at_id, field_key, bad_val in (
        (meal_id, "meal_type", "아침"),
        (alcohol_id, "drink_type", "맥주"),
        (water_id, "amount_ml", "0"),
        (water_id, "amount_ml", "5001"),
        (meal_id, "calories_kcal", "-10"),
    ):
        bad = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": at_id, "field_key": field_key, "value": bad_val},
        )
        assert bad.status_code == 422

    # Subtype color overrides for meal_type and drink_type
    meal_color = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{meal_id}/colors",
        json={"subtype_colors": {"아침": "amber", "저녁": "indigo"}},
    )
    assert meal_color.status_code == 200
    assert meal_color.json()["subtype_colors"] == {"아침": "amber", "저녁": "indigo"}

    alc_color = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{alcohol_id}/colors",
        json={"subtype_colors": {"맥주": "amber", "와인": "rose"}},
    )
    assert alc_color.status_code == 200
    assert alc_color.json()["subtype_colors"] == {"맥주": "amber", "와인": "rose"}

    bad_color = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{meal_id}/colors",
        json={"subtype_colors": {"브런치": "amber"}},
    )
    assert bad_color.status_code == 422

    # Routine rule with meal_type and drink_type filters
    rule_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "아침 식사 후 수분",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [meal_id],
            "source_activity_filters": {str(meal_id): {"meal_type": ["아침"]}},
            "target_activity_type_ids": [water_id],
            "anchor": "start",
            "min_minutes": 60,
        },
    )
    assert rule_res.status_code == 201, rule_res.text

    alc_rule_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "맥주 후 수분",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [alcohol_id],
            "source_activity_filters": {str(alcohol_id): {"drink_type": ["맥주"]}},
            "target_activity_type_ids": [water_id],
            "anchor": "start",
            "min_minutes": 30,
        },
    )
    assert alc_rule_res.status_code == 201, alc_rule_res.text


def test_water_last_amount_ml_prefill_and_rbac(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session, email="owner@family.org")
    water_id = by_code["water"]["id"]
    meal_id = by_code["meal"]["id"]

    # Initially null
    p0 = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert p0.status_code == 200
    assert p0.json()["water_last_amount_ml"] is None

    # Log water with 300ml, then a newer water entry without amount_ml -> still 300
    w1 = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": water_id,
            "started_at": "2026-12-20T09:00:00+00:00",
            "details": {"amount_ml": 300},
        },
    )
    assert w1.status_code == 201

    w2 = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": water_id,
            "started_at": "2026-12-20T10:00:00+00:00",
            "details": {},
        },
    )
    assert w2.status_code == 201

    p1 = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert p1.status_code == 200
    assert p1.json()["water_last_amount_ml"] == 300

    # Log newer water with 450ml, then soft-delete it -> falls back to 300
    w3 = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": water_id,
            "started_at": "2026-12-20T11:00:00+00:00",
            "details": {"amount_ml": 450},
        },
    )
    assert w3.status_code == 201
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").json()["water_last_amount_ml"] == 450

    del_res = client.delete(f"/api/trackers/{tracker_id}/entries/{w3.json()['id']}")
    assert del_res.status_code == 200
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").json()["water_last_amount_ml"] == 300

    # RBAC: Viewer can read prefill, cannot create entry; Editor can create entry; outsider denied
    viewer = _make_member(db_session, "viewer@family.org", "뷰어")
    editor = _make_member(db_session, "editor@family.org", "에디터")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")
    for m, role in ((viewer, "Viewer"), (editor, "Editor")):
        add_m = client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": m.id, "role": role},
        )
        assert add_m.status_code == 201

    _login_as(client, db_session, viewer)
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").status_code == 200
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": meal_id,
                "started_at": "2026-12-20T12:00:00+00:00",
                "details": {"meal_type": "점심"},
            },
        ).status_code
        == 403
    )

    _login_as(client, db_session, editor)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": meal_id,
                "started_at": "2026-12-20T12:00:00+00:00",
                "details": {"meal_type": "점심"},
            },
        ).status_code
        == 201
    )

    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").status_code in (403, 404)
