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
    assert body["night_sleep_start"] == "21:00"
    assert body["night_sleep_end"] == "06:00"
    tracker_id = body["id"]

    # babycare tracker keeps 18:00~05:00 default
    baby_res = client.post("/api/trackers", json={"category": "babycare", "name": "아기 육아"})
    assert baby_res.status_code == 201
    assert baby_res.json()["night_sleep_start"] == "18:00"
    assert baby_res.json()["night_sleep_end"] == "05:00"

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

    assert list(by_code.keys()) == ["meal", "snack", "alcohol", "sleep"]
    assert by_code["meal"]["name"] == "식사"
    assert by_code["snack"]["name"] == "간식"
    assert by_code["alcohol"]["name"] == "음주"
    assert by_code["alcohol"]["display_order"] == 3
    assert by_code["sleep"]["name"] == "수면"
    assert by_code["sleep"]["source_type"] == "built-in"
    assert by_code["sleep"]["supports_timer"] is True
    assert by_code["sleep"]["is_active"] is True
    assert by_code["sleep"]["display_order"] == 4
    for code in ("meal", "snack", "alcohol"):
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
    assert set(workout_codes) == {"benchmark"}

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


def test_alcohol_validation_and_timer_rejection(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session)
    alcohol_id = by_code["alcohol"]["id"]
    started_at = "2026-12-20T12:00:00+00:00"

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
    assert a_ok.json()["details"] == {"drink_type": ["맥주"], "amount": "2잔", "calories_kcal": 300}

    for bad_alc in (
        {"drink_type": 123},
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
    for code in ("meal", "snack", "alcohol"):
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
    alcohol_id = by_code["alcohol"]["id"]

    # Presets: menu, calories_kcal, amount, memo
    valid_presets = [
        (meal_id, "menu", "  닭가슴살 샐러드  ", "닭가슴살 샐러드"),
        (meal_id, "calories_kcal", "550", "550"),
        (meal_id, "memo", "저염식", "저염식"),
        (snack_id, "menu", "그릭요거트", "그릭요거트"),
        (snack_id, "calories_kcal", "180", "180"),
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
        (meal_id, "calories_kcal", "-10"),
    ):
        bad = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": at_id, "field_key": field_key, "value": bad_val},
        )
        assert bad.status_code == 422

    # Subtype color overrides for meal_type; alcohol rejects subtype_colors and uses representative color only
    meal_color = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{meal_id}/colors",
        json={"subtype_colors": {"아침": "amber", "저녁": "indigo"}},
    )
    assert meal_color.status_code == 200
    assert meal_color.json()["subtype_colors"] == {"아침": "amber", "저녁": "indigo"}

    alc_bad_subtype_color = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{alcohol_id}/colors",
        json={"subtype_colors": {"맥주": "amber", "와인": "rose"}},
    )
    assert alc_bad_subtype_color.status_code == 422

    alc_rep_color = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{alcohol_id}/colors",
        json={"color": "rose"},
    )
    assert alc_rep_color.status_code == 200
    assert alc_rep_color.json()["color"] == "rose"
    assert alc_rep_color.json()["subtype_colors"] == {}

    bad_color = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{meal_id}/colors",
        json={"subtype_colors": {"브런치": "amber"}},
    )
    assert bad_color.status_code == 422

    # Routine rule with meal_type and drink_type filters
    rule_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "아침 식사 후 간식",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [meal_id],
            "source_activity_filters": {str(meal_id): {"meal_type": ["아침"]}},
            "target_activity_type_ids": [snack_id],
            "anchor": "start",
            "min_minutes": 60,
        },
    )
    assert rule_res.status_code == 201, rule_res.text

    alc_rule_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "맥주 후 간식",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [alcohol_id],
            "source_activity_filters": {str(alcohol_id): {"drink_type": ["맥주"]}},
            "target_activity_type_ids": [snack_id],
            "anchor": "start",
            "min_minutes": 30,
        },
    )
    assert alc_rule_res.status_code == 201, alc_rule_res.text


def test_diet_entries_rbac_and_prefill(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session, email="owner@family.org")
    meal_id = by_code["meal"]["id"]

    p0 = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert p0.status_code == 200
    assert "water_last_amount_ml" not in p0.json()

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


def test_migration_0026_removes_diet_water_and_related_records() -> None:
    import json
    from pathlib import Path
    from alembic import command
    from alembic.config import Config
    import sqlalchemy as sa
    from app.db import create_db_engine

    backend_dir = Path(__file__).resolve().parent.parent
    engine = create_db_engine("sqlite:///:memory:")
    try:
        with engine.begin() as conn:
            alembic_cfg = Config(str(backend_dir / "alembic.ini"))
            alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
            alembic_cfg.attributes["connection"] = conn
            command.upgrade(alembic_cfg, "0025_workout_routines")

            water_id = conn.execute(
                sa.text(
                    "SELECT id FROM activity_types "
                    "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'water'"
                )
            ).scalar_one()
            meal_id = conn.execute(
                sa.text(
                    "SELECT id FROM activity_types "
                    "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'meal'"
                )
            ).scalar_one()

            conn.execute(
                sa.text(
                    "INSERT INTO trackers (category, name, elapsed_summary_keys, created_at, updated_at) "
                    "VALUES ('diet', '식단', :keys, '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00')"
                ),
                {"keys": json.dumps(["__meal__", "water", "alcohol"])},
            )
            tracker_id = conn.execute(sa.text("SELECT last_insert_rowid()")).scalar_one()

            conn.execute(
                sa.text(
                    "INSERT INTO entries (tracker_id, activity_type_id, started_at, ended_at, details, created_at, updated_at) "
                    "VALUES (:tid, :aid, '2026-12-20T09:00:00+00:00', '2026-12-20T09:00:00+00:00', '{\"amount_ml\": 300}', '2026-12-20T09:00:00+00:00', '2026-12-20T09:00:00+00:00')"
                ),
                {"tid": tracker_id, "aid": water_id},
            )
            conn.execute(
                sa.text(
                    "INSERT INTO entries (tracker_id, activity_type_id, started_at, ended_at, details, created_at, updated_at) "
                    "VALUES (:tid, :aid, '2026-12-20T12:00:00+00:00', '2026-12-20T12:00:00+00:00', '{\"meal_type\": \"점심\"}', '2026-12-20T12:00:00+00:00', '2026-12-20T12:00:00+00:00')"
                ),
                {"tid": tracker_id, "aid": meal_id},
            )
            conn.execute(
                sa.text(
                    "INSERT INTO entry_field_presets (tracker_id, activity_type_id, field_key, value, display_order, created_at, updated_at) "
                    "VALUES (:tid, :aid, 'amount_ml', '500', 0, '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00')"
                ),
                {"tid": tracker_id, "aid": water_id},
            )
            conn.execute(
                sa.text(
                    "INSERT INTO tracker_activity_color_overrides (tracker_id, activity_type_id, subtype_key, color, created_at, updated_at) "
                    "VALUES (:tid, :aid, '', 'sky', '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00')"
                ),
                {"tid": tracker_id, "aid": water_id},
            )
            conn.execute(
                sa.text(
                    "INSERT INTO tracker_activity_overrides (tracker_id, activity_type_id, name, created_at, updated_at) "
                    "VALUES (:tid, :aid, '물', '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00')"
                ),
                {"tid": tracker_id, "aid": water_id},
            )
            conn.execute(
                sa.text(
                    "INSERT INTO routine_rules (tracker_id, name, intent, rule_type, source_activity_type_ids, source_activity_filters, target_activity_type_ids, target_activity_filters, created_at, updated_at) "
                    "VALUES (:tid, '식후 수분', 'recommended', 'elapsed_interval', :src, '{}', :tgt, :tfilt, '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00')"
                ),
                {
                    "tid": tracker_id,
                    "src": json.dumps([meal_id]),
                    "tgt": json.dumps([water_id]),
                    "tfilt": json.dumps({str(water_id): {}}),
                },
            )
            conn.execute(
                sa.text(
                    "INSERT INTO routine_rules (tracker_id, name, intent, rule_type, source_activity_type_ids, source_activity_filters, target_activity_type_ids, target_activity_filters, created_at, updated_at) "
                    "VALUES (:tid, '물 또는 식사', 'recommended', 'elapsed_interval', :src, :sfilt, :tgt, '{}', '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00')"
                ),
                {
                    "tid": tracker_id,
                    "src": json.dumps([water_id, meal_id]),
                    "sfilt": json.dumps({str(water_id): {}, str(meal_id): {"meal_type": ["아침"]}}),
                    "tgt": json.dumps([meal_id]),
                },
            )

            command.upgrade(alembic_cfg, "0026_remove_diet_water_builtin_activity_type")

            assert (
                conn.execute(
                    sa.text(
                        "SELECT id FROM activity_types "
                        "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'water'"
                    )
                ).scalar()
                is None
            )
            assert (
                conn.execute(
                    sa.text(
                        "SELECT display_order FROM activity_types "
                        "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'alcohol'"
                    )
                ).scalar()
                == 3
            )
            remaining_entries = conn.execute(
                sa.text("SELECT activity_type_id FROM entries WHERE tracker_id = :tid"),
                {"tid": tracker_id},
            ).scalars().all()
            assert remaining_entries == [meal_id]
            assert (
                conn.execute(
                    sa.text("SELECT COUNT(*) FROM entry_field_presets WHERE activity_type_id = :aid"),
                    {"aid": water_id},
                ).scalar()
                == 0
            )
            assert (
                conn.execute(
                    sa.text("SELECT COUNT(*) FROM tracker_activity_color_overrides WHERE activity_type_id = :aid"),
                    {"aid": water_id},
                ).scalar()
                == 0
            )
            assert (
                conn.execute(
                    sa.text("SELECT COUNT(*) FROM tracker_activity_overrides WHERE activity_type_id = :aid"),
                    {"aid": water_id},
                ).scalar()
                == 0
            )
            rules = conn.execute(
                sa.text(
                    "SELECT name, source_activity_type_ids, source_activity_filters "
                    "FROM routine_rules WHERE tracker_id = :tid"
                ),
                {"tid": tracker_id},
            ).mappings().all()
            assert len(rules) == 1
            assert rules[0]["name"] == "물 또는 식사"
            assert json.loads(rules[0]["source_activity_type_ids"]) == [meal_id]
            assert json.loads(rules[0]["source_activity_filters"]) == {str(meal_id): {"meal_type": ["아침"]}}

            raw_keys = conn.execute(
                sa.text("SELECT elapsed_summary_keys FROM trackers WHERE id = :tid"),
                {"tid": tracker_id},
            ).scalar_one()
            assert json.loads(raw_keys) == ["__meal__", "alcohol"]
    finally:
        engine.dispose()


def test_alcohol_multi_select_drink_type_legacy_compat_deleted_option_and_ai_copy(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session, "multi_drink@family.org")
    alcohol_id = by_code["alcohol"]["id"]

    # 1. Multi-select array: trim, deduplicate preserving order
    create_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": alcohol_id,
            "started_at": "2026-12-20T19:00:00+09:00",
            "details": {
                "drink_type": [" 소주 ", "맥주", "소주", " ", "하이볼"],
                "amount": "소주 1병, 맥주 2잔",
                "calories_kcal": 480,
            },
        },
    )
    assert create_res.status_code == 201
    entry_multi = create_res.json()
    assert entry_multi["details"] == {
        "drink_type": ["소주", "맥주", "하이볼"],
        "amount": "소주 1병, 맥주 2잔",
        "calories_kcal": 480,
    }

    # 2. Empty array omits drink_type key
    empty_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": alcohol_id,
            "started_at": "2026-12-20T19:30:00+09:00",
            "details": {"drink_type": ["  ", ""], "amount": "1잔"},
        },
    )
    assert empty_res.status_code == 201
    assert empty_res.json()["details"] == {"amount": "1잔"}

    # 3. Legacy single string is accepted and normalized to single-element list
    legacy_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": alcohol_id,
            "started_at": "2026-12-20T20:00:00+09:00",
            "details": {"drink_type": " 와인 ", "amount": "2잔"},
        },
    )
    assert legacy_res.status_code == 201
    assert legacy_res.json()["details"] == {"drink_type": ["와인"], "amount": "2잔"}

    # 4. Invalid types are rejected with 422
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": alcohol_id,
                "started_at": "2026-12-20T20:10:00+09:00",
                "details": {"drink_type": 123},
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": alcohol_id,
                "started_at": "2026-12-20T20:15:00+09:00",
                "details": {"drink_type": ["맥주", 123]},
            },
        ).status_code
        == 422
    )

    # 5. Override drink_type options removing "하이볼"; past entry with "하이볼" can still be edited
    patch_opts_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{alcohol_id}",
        json={"core_field_options": {"drink_type": ["맥주", "소주"]}},
    )
    assert patch_opts_res.status_code == 200

    edit_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{entry_multi['id']}",
        json={
            "started_at": "2026-12-20T19:00:00+09:00",
            "details": {
                "drink_type": ["소주", "맥주", "하이볼"],
                "amount": "소주 1병, 하이볼 1잔",
                "calories_kcal": 480,
            },
        },
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["details"]["drink_type"] == ["소주", "맥주", "하이볼"]

    # 6. AI copy formats multi_select drink_type as "소주, 맥주, 하이볼" and single as "와인"
    ai_res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "last_24h", "now_iso": "2026-12-20T23:00:00+09:00"},
    )
    assert ai_res.status_code == 200
    md = ai_res.json()["markdown"]
    assert "19:00 음주 (소주, 맥주, 하이볼, 소주 1병, 하이볼 1잔, 480kcal)" in md
    assert "20:00 음주 (와인, 2잔)" in md


def test_migration_0032_seeds_diet_sleep_and_updates_default_night_window() -> None:
    from pathlib import Path

    import sqlalchemy as sa
    from alembic.config import Config

    from alembic import command
    from app.db import create_db_engine

    backend_dir = Path(__file__).resolve().parent.parent
    engine = create_db_engine("sqlite:///:memory:")
    try:
        with engine.begin() as conn:
            alembic_cfg = Config(str(backend_dir / "alembic.ini"))
            alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
            alembic_cfg.attributes["connection"] = conn
            command.upgrade(alembic_cfg, "0031_tracker_activity_core_field_options")

            # Seed three trackers before 0032:
            # 1) diet with old default 18:00~05:00 -> should migrate to 21:00~06:00
            # 2) diet with custom window 22:00~07:00 -> must stay 22:00~07:00
            # 3) babycare with default 18:00~05:00 -> must stay 18:00~05:00
            conn.execute(
                sa.text(
                    "INSERT INTO trackers "
                    "(id, category, name, night_sleep_start, night_sleep_end, created_at, updated_at) "
                    "VALUES "
                    "(1, 'diet', '기본 식단', '18:00', '05:00', '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00'), "
                    "(2, 'diet', '커스텀 식단', '22:00', '07:00', '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00'), "
                    "(3, 'babycare', '아기 육아', '18:00', '05:00', '2026-12-20T00:00:00+00:00', '2026-12-20T00:00:00+00:00')"
                )
            )

            command.upgrade(alembic_cfg, "0032_seed_diet_sleep_and_default_window")

            sleep_row = conn.execute(
                sa.text(
                    "SELECT tracker_id, category, code, name, source_type, supports_timer, is_active, display_order "
                    "FROM activity_types "
                    "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'sleep'"
                )
            ).mappings().one()
            assert dict(sleep_row) == {
                "tracker_id": None,
                "category": "diet",
                "code": "sleep",
                "name": "수면",
                "source_type": "built-in",
                "supports_timer": 1,
                "is_active": 1,
                "display_order": 4,
            }

            def _load_windows() -> dict[int, tuple[str, str]]:
                return {
                    row["id"]: (row["night_sleep_start"], row["night_sleep_end"])
                    for row in conn.execute(
                        sa.text(
                            "SELECT id, night_sleep_start, night_sleep_end "
                            "FROM trackers ORDER BY id"
                        )
                    ).mappings()
                }

            assert _load_windows() == {
                1: ("21:00", "06:00"),
                2: ("22:00", "07:00"),
                3: ("18:00", "05:00"),
            }

            # Downgrade reverts diet sleep type and 21:00~06:00 diet trackers only
            command.downgrade(alembic_cfg, "0031_tracker_activity_core_field_options")
            assert (
                conn.execute(
                    sa.text(
                        "SELECT id FROM activity_types "
                        "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'sleep'"
                    )
                ).scalar()
                is None
            )
            assert _load_windows() == {
                1: ("18:00", "05:00"),
                2: ("22:00", "07:00"),
                3: ("18:00", "05:00"),
            }
    finally:
        engine.dispose()


def test_diet_sleep_timer_direct_entry_and_settings(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_diet_tracker(client, db_session, "sleeper@family.org")
    sleep_id = by_code["sleep"]["id"]

    # Update night sleep settings on diet tracker
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/sleep-settings",
        json={"night_sleep_start": "22:30", "night_sleep_end": "06:30"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["night_sleep_start"] == "22:30"
    assert patch_res.json()["night_sleep_end"] == "06:30"

    # Start & stop Active Timer for sleep
    start_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": sleep_id,
            "started_at": "2026-12-20T14:00:00+00:00",
            "details": {"sleep_type": "밤잠"},
        },
    )
    assert start_res.status_code == 201
    timer_id = start_res.json()["id"]
    assert start_res.json()["ended_at"] is None
    assert start_res.json()["details"] == {"sleep_type": "밤잠"}

    stop_res = client.post(
        f"/api/trackers/{tracker_id}/timers/{timer_id}/stop",
        json={
            "ended_at": "2026-12-20T21:30:00+00:00",
            "details": {"sleep_type": "밤잠"},
        },
    )
    assert stop_res.status_code == 200
    assert stop_res.json()["ended_at"] == "2026-12-20T21:30:00Z"

    # Direct sleep entry (nap) succeeds and invalid sleep_type fails with 422
    nap_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": sleep_id,
            "started_at": "2026-12-21T04:00:00+00:00",
            "ended_at": "2026-12-21T04:45:00+00:00",
            "details": {"sleep_type": "낮잠"},
            "memo": "점심 후 쪽잠",
        },
    )
    assert nap_res.status_code == 201
    assert nap_res.json()["details"] == {"sleep_type": "낮잠"}

    bad_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": sleep_id,
            "started_at": "2026-12-21T05:00:00+00:00",
            "ended_at": "2026-12-21T05:30:00+00:00",
            "details": {"sleep_type": "새벽잠"},
        },
    )
    assert bad_res.status_code == 422


