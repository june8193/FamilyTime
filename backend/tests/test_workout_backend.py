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


def _create_workout_tracker(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, dict]]:
    owner = _make_member(db_session, "lifter@family.org", "준")
    _login_as(client, db_session, owner)
    res = client.post("/api/trackers", json={"category": "workout", "name": "내 운동"})
    assert res.status_code == 201
    tracker_id = res.json()["id"]

    detail = client.get(f"/api/trackers/{tracker_id}")
    assert detail.status_code == 200
    by_code = {at["code"]: at for at in detail.json()["activity_types"]}
    return tracker_id, by_code


def test_workout_tracker_exposes_only_benchmark_builtin_activity_type(
    client: TestClient, db_session: Session
) -> None:
    from app.activity_types.spec import BUILTIN_WORKOUT_SPECS

    _, by_code = _create_workout_tracker(client, db_session)

    assert list(by_code.keys()) == ["benchmark"]
    assert by_code["benchmark"]["name"] == "기록 측정"
    assert by_code["benchmark"]["source_type"] == "built-in"
    assert by_code["benchmark"]["supports_timer"] is False
    assert by_code["benchmark"]["is_active"] is True
    assert by_code["benchmark"]["display_order"] == 4
    assert list(BUILTIN_WORKOUT_SPECS.keys()) == ["benchmark"]


def _create_custom_workout_activity(
    client: TestClient,
    tracker_id: int,
    *,
    name: str,
    supports_timer: bool = True,
    template_fields: dict[str, bool] | None = None,
    custom_fields: list[dict] | None = None,
) -> int:
    payload: dict = {
        "name": name,
        "supports_timer": supports_timer,
        "standalone": True,
    }
    if template_fields is not None:
        payload["template_fields"] = template_fields
    if custom_fields is not None:
        payload["field_schema"] = custom_fields
    res = client.post(f"/api/trackers/{tracker_id}/activity-types", json=payload)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_custom_workout_sets_validation_normalization_and_bodyweight(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _ = _create_workout_tracker(client, db_session)
    bench_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="벤치프레스",
        template_fields={"sets": True},
    )
    started_at = "2026-12-19T10:00:00+00:00"
    ended_at = "2026-12-19T10:20:00+00:00"

    # Weighted custom sets entry
    res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": bench_id,
            "started_at": started_at,
            "ended_at": ended_at,
            "details": {
                "sets": [
                    {"weight_kg": 60, "reps": 10},
                    {"weight_kg": 62.5, "reps": 8.0},
                ],
            },
        },
    )
    assert res.status_code == 201
    assert res.json()["details"] == {
        "sets": [
            {"weight_kg": 60, "reps": 10},
            {"weight_kg": 62.5, "reps": 8},
        ],
    }

    # Bodyweight exercise: weight_kg omitted, 0, or null
    pullup_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="풀업",
        template_fields={"sets": True},
    )
    bw_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": pullup_id,
            "started_at": "2026-12-19T10:30:00+00:00",
            "ended_at": "2026-12-19T10:45:00+00:00",
            "details": {
                "sets": [
                    {"reps": 15},
                    {"weight_kg": 0, "reps": 12},
                    {"weight_kg": None, "reps": 10},
                ],
            },
        },
    )
    assert bw_res.status_code == 201
    assert bw_res.json()["details"] == {
        "sets": [
            {"reps": 15},
            {"weight_kg": 0, "reps": 12},
            {"reps": 10},
        ],
    }

    # Invalid inputs -> 422
    invalid_details_list = [
        {"sets": []},  # empty sets
        {"sets": [{"weight_kg": 50, "reps": 0}]},  # reps < 1
        {"sets": [{"weight_kg": 50, "reps": 10.5}]},  # non-int reps
        {"sets": [{"weight_kg": 50, "reps": True}]},  # bool reps
        {"sets": [{"weight_kg": -1, "reps": 10}]},  # weight < 0
        {"sets": [{"weight_kg": True, "reps": 10}]},  # bool weight
        {"sets": [{"reps": 10, "extra": 1}]},  # unknown set key
        {"sets": [{"reps": 10}], "extra": 1},  # unknown top-level key
    ]
    for bad_details in invalid_details_list:
        bad_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": bench_id,
                "started_at": started_at,
                "details": bad_details,
            },
        )
        assert bad_res.status_code == 422, f"Expected 422 for {bad_details}, got {bad_res.status_code}"


def test_custom_workout_entries_and_update(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _ = _create_workout_tracker(client, db_session)
    run_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="러닝",
        custom_fields=[
            {"key": "distance_km", "label": "거리(km)", "type": "number", "required": False},
            {"key": "calories_kcal", "label": "칼로리(kcal)", "type": "number", "required": False},
        ],
    )
    stretch_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="폼롤러",
        template_fields={"memo": True},
    )

    # Custom cardio-like entry + update
    run_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": run_id,
            "started_at": "2026-12-19T08:00:00+00:00",
            "ended_at": "2026-12-19T08:30:00+00:00",
            "details": {"distance_km": 5.2, "calories_kcal": 320},
        },
    )
    assert run_res.status_code == 201
    assert run_res.json()["details"] == {"distance_km": 5.2, "calories_kcal": 320}

    # Empty details are allowed
    empty_run = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": run_id,
            "started_at": "2026-12-19T09:00:00+00:00",
            "ended_at": "2026-12-19T09:15:00+00:00",
            "details": {},
        },
    )
    assert empty_run.status_code == 201
    assert empty_run.json()["details"] == {}

    stretch_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": stretch_id,
            "started_at": "2026-12-19T09:20:00+00:00",
            "ended_at": "2026-12-19T09:30:00+00:00",
            "memo": "  하체 이완  ",
            "details": {},
        },
    )
    assert stretch_res.status_code == 201
    assert stretch_res.json()["memo"] == "하체 이완"

    # Update entry details
    run_entry_id = run_res.json()["id"]
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{run_entry_id}",
        json={"details": {"distance_km": 6.0, "calories_kcal": 380}},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["details"] == {"distance_km": 6.0, "calories_kcal": 380}

    # Invalid types -> 422
    for bad_details in (
        {"distance_km": "abc"},
        {"calories_kcal": True},
    ):
        bad_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": run_id,
                "started_at": "2026-12-19T09:40:00+00:00",
                "ended_at": "2026-12-19T09:50:00+00:00",
                "details": bad_details,
            },
        )
        assert bad_res.status_code == 422


def test_workout_timers_start_update_and_stop(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _ = _create_workout_tracker(client, db_session)
    cycle_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="사이클",
        custom_fields=[
            {"key": "distance_km", "label": "거리(km)", "type": "number", "required": False},
            {"key": "calories_kcal", "label": "칼로리(kcal)", "type": "number", "required": False},
        ],
    )
    stretch_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="전신 스트레칭",
        template_fields={"memo": True},
    )
    squat_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="스쿼트",
        template_fields={"sets": True},
    )

    # Start timer with empty details, update, then stop
    start_cycle = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": cycle_id,
            "started_at": "2026-12-19T07:00:00+00:00",
            "details": {},
        },
    )
    assert start_cycle.status_code == 201
    cycle_timer_id = start_cycle.json()["id"]
    assert start_cycle.json()["ended_at"] is None

    upd_cycle = client.patch(
        f"/api/trackers/{tracker_id}/timers/{cycle_timer_id}",
        json={"details": {"distance_km": 10.5}},
    )
    assert upd_cycle.status_code == 200
    assert upd_cycle.json()["details"] == {"distance_km": 10.5}

    stop_cycle = client.post(
        f"/api/trackers/{tracker_id}/timers/{cycle_timer_id}/stop",
        json={
            "ended_at": "2026-12-19T07:45:00+00:00",
            "details": {"distance_km": 12.0, "calories_kcal": 410},
        },
    )
    assert stop_cycle.status_code == 200
    assert stop_cycle.json()["ended_at"] is not None
    assert stop_cycle.json()["details"] == {"distance_km": 12.0, "calories_kcal": 410}

    # Start & stop stretch timer
    start_mob = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={"activity_type_id": stretch_id, "started_at": "2026-12-19T07:50:00+00:00"},
    )
    assert start_mob.status_code == 201
    mob_id = start_mob.json()["id"]
    stop_mob = client.post(
        f"/api/trackers/{tracker_id}/timers/{mob_id}/stop",
        json={
            "ended_at": "2026-12-19T08:00:00+00:00",
            "memo": "전신 스트레칭",
            "details": {},
        },
    )
    assert stop_mob.status_code == 200
    assert stop_mob.json()["memo"] == "전신 스트레칭"

    # Start, update sets, and stop custom sets timer
    start_str = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": squat_id,
            "started_at": "2026-12-19T08:10:00+00:00",
            "details": {"sets": [{"weight_kg": 80, "reps": 5}]},
        },
    )
    assert start_str.status_code == 201
    str_id = start_str.json()["id"]
    stop_str = client.post(
        f"/api/trackers/{tracker_id}/timers/{str_id}/stop",
        json={
            "ended_at": "2026-12-19T08:30:00+00:00",
            "details": {"sets": [{"weight_kg": 80, "reps": 5}, {"weight_kg": 90, "reps": 5}]},
        },
    )
    assert stop_str.status_code == 200
    assert len(stop_str.json()["details"]["sets"]) == 2


def test_workout_presets_create_list_and_reorder(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_workout_tracker(client, db_session)
    benchmark_id = by_code["benchmark"]["id"]
    custom_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="벤치프레스",
        template_fields={"sets": True},
        custom_fields=[{"key": "note", "label": "메모", "type": "text", "required": False}],
    )

    # Create exercise_name presets on benchmark & custom text field presets on custom workout
    p1 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": benchmark_id, "field_key": "exercise_name", "value": "  푸시업  "},
    )
    p2 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": benchmark_id, "field_key": "exercise_name", "value": "플랭크"},
    )
    p3 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": custom_id, "field_key": "note", "value": "워밍업 후 진행"},
    )
    assert p1.status_code == 201 and p1.json()["value"] == "푸시업"
    assert p2.status_code == 201
    assert p3.status_code == 201

    # Non-presettable fields (sets on custom, unit on benchmark) are rejected with 422
    for at_id, bad_key, bad_val in (
        (custom_id, "sets", "10"),
        (benchmark_id, "unit", "회"),
    ):
        bad = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": at_id, "field_key": bad_key, "value": bad_val},
        )
        assert bad.status_code == 422

    # List & reorder benchmark exercise_name presets
    listed = client.get(f"/api/trackers/{tracker_id}/presets?activity_type_id={benchmark_id}")
    assert listed.status_code == 200
    assert [item["value"] for item in listed.json()] == ["푸시업", "플랭크"]

    reordered = client.put(
        f"/api/trackers/{tracker_id}/presets/reorder",
        json={
            "activity_type_id": benchmark_id,
            "field_key": "exercise_name",
            "preset_ids": [p2.json()["id"], p1.json()["id"]],
        },
    )
    assert reordered.status_code == 200
    assert [item["value"] for item in reordered.json()] == ["플랭크", "푸시업"]


def test_benchmark_entry_validation_presets_and_category_isolation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_workout_tracker(client, db_session)
    benchmark_id = by_code["benchmark"]["id"]
    started_at = "2026-12-19T11:00:00+00:00"

    # Valid instant benchmark entry (no ended_at, whitespace trimmed)
    res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": benchmark_id,
            "started_at": started_at,
            "details": {"exercise_name": "  푸시업  ", "metric_value": 30, "unit": "회"},
            "memo": "  최대 반복  ",
        },
    )
    assert res.status_code == 201
    created = res.json()
    assert created["details"] == {"exercise_name": "푸시업", "metric_value": 30, "unit": "회"}
    assert created["memo"] == "최대 반복"
    assert created["ended_at"] == created["started_at"]

    # Update & delete benchmark entry
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{created['id']}",
        json={
            "details": {"exercise_name": "플랭크", "metric_value": 95.5, "unit": "초"},
            "memo": "수정됨",
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["details"] == {"exercise_name": "플랭크", "metric_value": 95.5, "unit": "초"}
    assert patch_res.json()["memo"] == "수정됨"

    # Timer start on non-timer benchmark is rejected
    timer_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={"activity_type_id": benchmark_id, "started_at": started_at, "details": {}},
    )
    assert timer_res.status_code in (400, 422)

    # Invalid inputs -> 422
    invalid_details = [
        {"metric_value": 30, "unit": "회"},  # missing exercise_name
        {"exercise_name": "   ", "metric_value": 30, "unit": "회"},  # blank exercise_name
        {"exercise_name": "a" * 121, "metric_value": 30, "unit": "회"},  # > 120 chars
        {"exercise_name": "푸시업", "unit": "회"},  # missing metric_value
        {"exercise_name": "푸시업", "metric_value": -1, "unit": "회"},  # < 0
        {"exercise_name": "푸시업", "metric_value": True, "unit": "회"},  # bool
        {"exercise_name": "푸시업", "metric_value": 30},  # missing unit
        {"exercise_name": "푸시업", "metric_value": 30, "unit": "lb"},  # invalid unit
        {"exercise_name": "푸시업", "metric_value": 30, "unit": "회", "extra": 1},  # unknown key
    ]
    for bad in invalid_details:
        bad_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={"activity_type_id": benchmark_id, "started_at": started_at, "details": bad},
        )
        assert bad_res.status_code == 422, f"Expected 422 for {bad}, got {bad_res.status_code}"

    # Presets: exercise_name is supported, metric_value is supported, unit is rejected
    preset_ok = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": benchmark_id, "field_key": "exercise_name", "value": "  턱걸이  "},
    )
    assert preset_ok.status_code == 201
    assert preset_ok.json()["value"] == "턱걸이"

    preset_unit_bad = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": benchmark_id, "field_key": "unit", "value": "회"},
    )
    assert preset_unit_bad.status_code == 422

    # Delete entry
    del_res = client.delete(f"/api/trackers/{tracker_id}/entries/{created['id']}")
    assert del_res.status_code == 200

    # Other categories do not expose benchmark
    for cat in ("babycare", "diet", "general"):
        cat_res = client.post("/api/trackers", json={"category": cat, "name": f"{cat} tracker"})
        assert cat_res.status_code == 201
        cat_detail = client.get(f"/api/trackers/{cat_res.json()['id']}")
        assert cat_detail.status_code == 200
        codes = [at["code"] for at in cat_detail.json()["activity_types"]]
        assert "benchmark" not in codes


def test_custom_workout_activity_template_fields_standalone_and_prefill(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _ = _create_workout_tracker(client, db_session)

    # Create custom workout activity with template_fields (sets + reps ON, memo OFF), standalone=True, and custom fields
    create_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "푸시업",
            "supports_timer": False,
            "standalone": True,
            "template_fields": {"sets": True, "reps": True, "memo": False},
            "color": "indigo",
            "field_schema": [
                {"key": "grip", "label": "그립", "type": "select", "required": False, "options": ["기본", "와이드"]},
                {"key": "rpe", "label": "강도", "type": "number", "required": False, "unit": "RPE"},
                {"key": "note", "label": "자세 메모", "type": "text", "required": False},
                {"key": "weighted", "label": "중량 조끼", "type": "boolean", "required": False},
            ],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["name"] == "푸시업"
    assert created["standalone"] is True
    assert created["template_fields"] == {
        "sets": True,
        "reps": True,
        "duration_seconds": False,
        "side": False,
        "memo": False,
    }
    assert created["copy_previous_entry"] is True
    assert len(created["field_schema"]) == 4

    at_id = created["id"]

    # Reject custom field key colliding with active template_fields (sets / reps)
    collide_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "충돌 테스트",
            "template_fields": {"sets": True, "reps": False, "memo": True},
            "field_schema": [{"key": "sets", "label": "세트", "type": "number"}],
        },
    )
    assert collide_res.status_code == 422

    # Reject template_fields on non-workout tracker
    baby_res = client.post("/api/trackers", json={"category": "babycare", "name": "아기"})
    assert baby_res.status_code == 201
    non_workout_res = client.post(
        f"/api/trackers/{baby_res.json()['id']}/activity-types",
        json={
            "name": "잘못된 템플릿",
            "template_fields": {"sets": True, "reps": False, "memo": True},
        },
    )
    assert non_workout_res.status_code == 422

    # Log valid entry with sets, reps, and custom fields
    entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": at_id,
            "started_at": "2026-12-19T10:00:00+00:00",
            "details": {
                "sets": [{"weight_kg": 10, "reps": 15}, {"reps": 12}],
                "reps": 27,
                "grip": "와이드",
                "rpe": 8.5,
                "note": "  가슴 집중  ",
                "weighted": True,
            },
        },
    )
    assert entry_res.status_code == 201
    assert entry_res.json()["details"] == {
        "sets": [{"weight_kg": 10, "reps": 15}, {"reps": 12}],
        "reps": 27,
        "grip": "와이드",
        "rpe": 8.5,
        "note": "가슴 집중",
        "weighted": True,
    }

    # Invalid sets / reps -> 422
    for bad_details in (
        {"sets": []},
        {"sets": [{"reps": 0}]},
        {"sets": [{"reps": True}]},
        {"reps": 0},
        {"reps": 10.5},
        {"reps": True},
    ):
        bad_entry = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": at_id,
                "started_at": "2026-12-19T11:00:00+00:00",
                "details": bad_details,
            },
        )
        assert bad_entry.status_code == 422, f"Expected 422 for {bad_details}"

    # Prefill endpoint returns latest_by_activity with sets, reps, and custom fields
    prefill_res = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_res.status_code == 200
    latest = prefill_res.json()["latest_by_activity"][str(at_id)]
    assert latest["details"] == {
        "sets": [{"weight_kg": 10, "reps": 15}, {"reps": 12}],
        "reps": 27,
        "grip": "와이드",
        "rpe": 8.5,
        "note": "가슴 집중",
        "weighted": True,
    }

    # Update template_fields (turn sets OFF, memo ON) and standalone=False
    patch_at = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{at_id}",
        json={
            "standalone": False,
            "template_fields": {"sets": False, "reps": True, "memo": True},
        },
    )
    assert patch_at.status_code == 200
    assert patch_at.json()["standalone"] is False
    assert patch_at.json()["template_fields"] == {
        "sets": False,
        "reps": True,
        "duration_seconds": False,
        "side": False,
        "memo": True,
    }

    # Now prefill filters out removed `sets` field
    prefill_after = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_after.status_code == 200
    assert "sets" not in prefill_after.json()["latest_by_activity"][str(at_id)]["details"]


def test_custom_workout_activity_side_and_duration_seconds_template_fields(
    client: TestClient, db_session: Session
) -> None:
    from app.models import ActivityType

    tracker_id, _ = _create_workout_tracker(client, db_session)

    # Create custom workout activity with side + duration_seconds ON
    create_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "하프 닐링 발목 밀기",
            "supports_timer": False,
            "standalone": True,
            "template_fields": {
                "sets": False,
                "reps": False,
                "duration_seconds": True,
                "side": True,
                "memo": True,
            },
            "color": "teal",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["template_fields"] == {
        "sets": False,
        "reps": False,
        "duration_seconds": True,
        "side": True,
        "memo": True,
    }
    at_id = created["id"]

    # Legacy DB row missing duration_seconds and side defaults both to False
    legacy = ActivityType(
        tracker_id=tracker_id,
        category="workout",
        code="custom_legacy_tpl",
        name="레거시 운동",
        source_type="custom",
        supports_timer=False,
        is_active=True,
        copy_previous_entry=True,
        standalone=False,
        template_fields={"sets": True, "reps": False, "memo": True},
        display_order=99,
        field_schema=[],
    )
    db_session.add(legacy)
    db_session.commit()
    db_session.refresh(legacy)

    detail_res = client.get(f"/api/trackers/{tracker_id}")
    assert detail_res.status_code == 200
    legacy_resp = next(at for at in detail_res.json()["activity_types"] if at["id"] == legacy.id)
    assert legacy_resp["template_fields"] == {
        "sets": True,
        "reps": False,
        "duration_seconds": False,
        "side": False,
        "memo": True,
    }

    # Reject custom field key colliding with active side or duration_seconds (create)
    for colliding_key, tpl in (
        ("side", {"sets": False, "reps": False, "duration_seconds": False, "side": True, "memo": True}),
        ("duration_seconds", {"sets": False, "reps": False, "duration_seconds": True, "side": False, "memo": True}),
    ):
        collide_res = client.post(
            f"/api/trackers/{tracker_id}/activity-types",
            json={
                "name": f"충돌 {colliding_key}",
                "template_fields": tpl,
                "field_schema": [{"key": colliding_key, "label": "충돌", "type": "text"}],
            },
        )
        assert collide_res.status_code == 422, f"Expected 422 for colliding key {colliding_key}"

    # Reject custom field key colliding on PATCH
    patch_collide = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{at_id}",
        json={"field_schema": [{"key": "side", "label": "방향", "type": "text"}]},
    )
    assert patch_collide.status_code == 422

    # Valid entry with side + duration_seconds
    entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": at_id,
            "started_at": "2026-12-25T10:00:00+00:00",
            "details": {"side": "좌", "duration_seconds": 30},
        },
    )
    assert entry_res.status_code == 201
    assert entry_res.json()["details"] == {"side": "좌", "duration_seconds": 30}

    # Both side and duration_seconds are optional (empty details and benchmark PR entry allowed)
    empty_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": at_id,
            "started_at": "2026-12-25T10:05:00+00:00",
            "details": {},
        },
    )
    assert empty_res.status_code == 201
    bench_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": at_id,
            "started_at": "2026-12-25T10:10:00+00:00",
            "details": {"is_benchmark": True, "metric_value": 60, "unit": "초"},
        },
    )
    assert bench_res.status_code == 201

    # Invalid side or duration_seconds -> 422
    for bad_details in (
        {"side": "양쪽"},
        {"side": ""},
        {"side": 1},
        {"duration_seconds": 0},
        {"duration_seconds": -30},
        {"duration_seconds": 30.5},
        {"duration_seconds": True},
        {"duration_seconds": "30"},
    ):
        bad_entry = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": at_id,
                "started_at": "2026-12-25T10:15:00+00:00",
                "details": bad_details,
            },
        )
        assert bad_entry.status_code == 422, f"Expected 422 for {bad_details}"

    # duration_seconds supports field presets (int >= 1)
    preset_ok = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": at_id, "field_key": "duration_seconds", "value": "30"},
    )
    assert preset_ok.status_code == 201
    assert preset_ok.json()["value"] == "30"
    for bad_preset in ("0", "-10", "12.5", "abc"):
        preset_bad = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": at_id, "field_key": "duration_seconds", "value": bad_preset},
        )
        assert preset_bad.status_code == 422, f"Expected 422 for preset {bad_preset}"

    # Prefill latest_by_activity preserves side and duration_seconds (non-benchmark latest)
    client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": at_id,
            "started_at": "2026-12-25T10:20:00+00:00",
            "details": {"side": "우", "duration_seconds": 45},
        },
    )
    prefill_res = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_res.status_code == 200
    assert prefill_res.json()["latest_by_activity"][str(at_id)]["details"] == {
        "side": "우",
        "duration_seconds": 45,
    }

    # Turning side & duration_seconds OFF removes them from prefill
    patch_off = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{at_id}",
        json={
            "template_fields": {
                "sets": False,
                "reps": False,
                "duration_seconds": False,
                "side": False,
                "memo": True,
            }
        },
    )
    assert patch_off.status_code == 200
    assert patch_off.json()["template_fields"] == {
        "sets": False,
        "reps": False,
        "duration_seconds": False,
        "side": False,
        "memo": True,
    }
    prefill_after = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_after.status_code == 200
    latest_after = prefill_after.json()["latest_by_activity"][str(at_id)]["details"]
    assert "side" not in latest_after
    assert "duration_seconds" not in latest_after


def test_builtin_benchmark_hide_toggle_preserves_entries(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_workout_tracker(client, db_session)
    benchmark_id = by_code["benchmark"]["id"]

    # Create a benchmark entry before hiding
    entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": benchmark_id,
            "started_at": "2026-12-19T10:00:00+00:00",
            "details": {"exercise_name": "스쿼트", "metric_value": 100, "unit": "kg"},
        },
    )
    assert entry_res.status_code == 201
    entry_id = entry_res.json()["id"]

    # Hide built-in benchmark activity type
    hide_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{benchmark_id}",
        json={"is_active": False},
    )
    assert hide_res.status_code == 200
    assert hide_res.json()["is_active"] is False

    # Active list excludes hidden built-in, include_inactive=true includes it
    active_list = client.get(f"/api/trackers/{tracker_id}/activity-types?include_inactive=false")
    assert active_list.status_code == 200
    assert all(at["id"] != benchmark_id for at in active_list.json())

    all_list = client.get(f"/api/trackers/{tracker_id}/activity-types?include_inactive=true")
    assert all_list.status_code == 200
    assert any(at["id"] == benchmark_id and at["is_active"] is False for at in all_list.json())

    # Existing entry retrieval remains intact
    entries_res = client.get(f"/api/trackers/{tracker_id}/entries")
    assert entries_res.status_code == 200
    assert any(e["id"] == entry_id for e in entries_res.json()["items"])

    # Re-enable built-in benchmark
    show_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{benchmark_id}",
        json={"is_active": True},
    )
    assert show_res.status_code == 200
    assert show_res.json()["is_active"] is True


def test_alembic_migration_0027_removes_workout_builtin_types_and_references(tmp_path) -> None:
    import json
    import sqlite3
    from datetime import UTC, datetime

    from alembic.config import Config

    from alembic import command
    from tests.conftest import BACKEND_DIR

    db_file = tmp_path / "mig_0027.db"
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(cfg, "0026_remove_diet_water_builtin_activity_type")

    now = datetime.now(UTC).isoformat()
    conn = sqlite3.connect(str(db_file))
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        rows = conn.execute(
            "SELECT id, code FROM activity_types WHERE tracker_id IS NULL AND category = 'workout'"
        ).fetchall()
        builtin_ids = {code: row_id for row_id, code in rows}
        assert set(builtin_ids.keys()) == {"strength", "cardio", "mobility", "benchmark"}

        conn.execute(
            "INSERT INTO members (email, display_name, is_active, is_system_admin, is_initial_admin, created_at, updated_at) "
            "VALUES ('m@family.org', '준', 1, 0, 0, ?, ?)",
            (now, now),
        )

        conn.execute(
            "INSERT INTO trackers (category, name, created_at, updated_at) VALUES ('workout', '내 운동', ?, ?)",
            (now, now),
        )
        tracker_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        conn.execute(
            "INSERT INTO activity_types (tracker_id, category, code, name, source_type, supports_timer, is_active, display_order, created_at, updated_at) "
            "VALUES (?, 'workout', 'push_up', '푸시업', 'custom', 1, 1, 10, ?, ?)",
            (tracker_id, now, now),
        )
        custom_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        conn.execute(
            "INSERT INTO workout_routines (tracker_id, name, routine_type, display_order, created_at, updated_at) "
            "VALUES (?, '상체 루틴', 'normal', 0, ?, ?)",
            (tracker_id, now, now),
        )
        routine_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        for at_id in (
            builtin_ids["strength"],
            builtin_ids["cardio"],
            builtin_ids["mobility"],
            builtin_ids["benchmark"],
            custom_id,
        ):
            conn.execute(
                "INSERT INTO entries (tracker_id, activity_type_id, started_at, ended_at, details, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, '{}', ?, ?)",
                (tracker_id, at_id, now, now, now, now),
            )
            conn.execute(
                "INSERT INTO entry_field_presets (tracker_id, activity_type_id, field_key, value, display_order, created_at, updated_at) "
                "VALUES (?, ?, 'exercise_name', '테스트', 0, ?, ?)",
                (tracker_id, at_id, now, now),
            )

        for at_id in (builtin_ids["strength"], builtin_ids["cardio"], builtin_ids["benchmark"], custom_id):
            conn.execute(
                "INSERT INTO workout_routine_items (routine_id, activity_type_id, display_order, created_at, updated_at) "
                "VALUES (?, ?, 0, ?, ?)",
                (routine_id, at_id, now, now),
            )

        for at_id in (builtin_ids["strength"], builtin_ids["mobility"], builtin_ids["benchmark"]):
            conn.execute(
                "INSERT INTO tracker_activity_overrides (tracker_id, activity_type_id, is_active, created_at, updated_at) "
                "VALUES (?, ?, 0, ?, ?)",
                (tracker_id, at_id, now, now),
            )

        for at_id in (builtin_ids["strength"], builtin_ids["cardio"], builtin_ids["benchmark"]):
            conn.execute(
                "INSERT INTO tracker_activity_color_overrides (tracker_id, activity_type_id, subtype_key, color, created_at, updated_at) "
                "VALUES (?, ?, '', '#111111', ?, ?)",
                (tracker_id, at_id, now, now),
            )

        # RoutineRules referencing removed types vs preserved types
        conn.execute(
            "INSERT INTO routine_rules (tracker_id, name, intent, rule_type, source_activity_type_ids, source_activity_filters, target_activity_type_ids, target_activity_filters, is_enabled, display_order, created_at, updated_at) "
            "VALUES (?, '근력 규칙', 'guidance', 'interval', ?, '{}', '[]', '{}', 1, 0, ?, ?)",
            (tracker_id, json.dumps([builtin_ids["strength"]]), now, now),
        )
        conn.execute(
            "INSERT INTO routine_rules (tracker_id, name, intent, rule_type, source_activity_type_ids, source_activity_filters, target_activity_type_ids, target_activity_filters, is_enabled, display_order, created_at, updated_at) "
            "VALUES (?, '유산소 타겟 규칙', 'guidance', 'interval', ?, '{}', ?, '{}', 1, 1, ?, ?)",
            (tracker_id, json.dumps([custom_id]), json.dumps([builtin_ids["cardio"]]), now, now),
        )
        conn.execute(
            "INSERT INTO routine_rules (tracker_id, name, intent, rule_type, source_activity_type_ids, source_activity_filters, target_activity_type_ids, target_activity_filters, is_enabled, display_order, created_at, updated_at) "
            "VALUES (?, '커스텀 규칙', 'guidance', 'interval', ?, '{}', ?, '{}', 1, 2, ?, ?)",
            (tracker_id, json.dumps([custom_id]), json.dumps([builtin_ids["benchmark"]]), now, now),
        )
        conn.commit()
    finally:
        conn.close()

    command.upgrade(cfg, "0027_remove_workout_builtin_types")

    conn = sqlite3.connect(str(db_file))
    try:
        rev = conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
        assert rev == "0027_remove_workout_builtin_types"

        remaining_builtins = conn.execute(
            "SELECT code FROM activity_types WHERE tracker_id IS NULL AND category = 'workout'"
        ).fetchall()
        assert [r[0] for r in remaining_builtins] == ["benchmark"]

        kept_ids = {builtin_ids["benchmark"], custom_id}
        for table in (
            "entries",
            "entry_field_presets",
            "workout_routine_items",
            "tracker_activity_overrides",
            "tracker_activity_color_overrides",
        ):
            table_at_ids = {r[0] for r in conn.execute(f"SELECT activity_type_id FROM {table}").fetchall()}
            assert table_at_ids.issubset(kept_ids), f"Unexpected activity_type_id in {table}: {table_at_ids}"
            assert builtin_ids["benchmark"] in table_at_ids

        rule_names = [r[0] for r in conn.execute("SELECT name FROM routine_rules").fetchall()]
        assert rule_names == ["커스텀 규칙"]
    finally:
        conn.close()

    # Downgrade restores the 3 built-in rows cleanly, and re-upgrade removes them again
    command.downgrade(cfg, "0025_workout_routines")
    conn = sqlite3.connect(str(db_file))
    try:
        restored = {
            r[0]
            for r in conn.execute(
                "SELECT code FROM activity_types WHERE tracker_id IS NULL AND category = 'workout'"
            ).fetchall()
        }
        assert restored == {"strength", "cardio", "mobility", "benchmark"}
    finally:
        conn.close()

    command.upgrade(cfg, "0027_remove_workout_builtin_types")
