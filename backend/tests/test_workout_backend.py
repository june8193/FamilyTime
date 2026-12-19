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


def test_workout_tracker_exposes_three_builtin_activity_types(
    client: TestClient, db_session: Session
) -> None:
    _, by_code = _create_workout_tracker(client, db_session)

    assert list(by_code.keys()) == ["strength", "cardio", "mobility"]
    assert by_code["strength"]["name"] == "근력 운동"
    assert by_code["cardio"]["name"] == "유산소"
    assert by_code["mobility"]["name"] == "스트레칭/회복"
    for code in ("strength", "cardio", "mobility"):
        assert by_code[code]["source_type"] == "built-in"
        assert by_code[code]["supports_timer"] is True
        assert by_code[code]["is_active"] is True


def test_strength_entry_validation_normalization_and_bodyweight(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_workout_tracker(client, db_session)
    strength_id = by_code["strength"]["id"]
    started_at = "2026-12-19T10:00:00+00:00"
    ended_at = "2026-12-19T10:20:00+00:00"

    # Weighted strength entry with whitespace trimming & optional body_part
    res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": strength_id,
            "started_at": started_at,
            "ended_at": ended_at,
            "details": {
                "exercise_name": "  벤치프레스  ",
                "body_part": "가슴",
                "sets": [
                    {"weight_kg": 60, "reps": 10},
                    {"weight_kg": 62.5, "reps": 8.0},
                ],
            },
        },
    )
    assert res.status_code == 201
    assert res.json()["details"] == {
        "exercise_name": "벤치프레스",
        "body_part": "가슴",
        "sets": [
            {"weight_kg": 60, "reps": 10},
            {"weight_kg": 62.5, "reps": 8},
        ],
    }

    # Bodyweight exercise: weight_kg omitted, 0, or null
    bw_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": strength_id,
            "started_at": "2026-12-19T10:30:00+00:00",
            "ended_at": "2026-12-19T10:45:00+00:00",
            "details": {
                "exercise_name": "풀업",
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
        "exercise_name": "풀업",
        "sets": [
            {"reps": 15},
            {"weight_kg": 0, "reps": 12},
            {"reps": 10},
        ],
    }

    # Invalid inputs -> 422
    invalid_details_list = [
        {"sets": [{"weight_kg": 50, "reps": 10}]},  # missing exercise_name
        {"exercise_name": "   ", "sets": [{"reps": 10}]},  # blank exercise_name
        {"exercise_name": "스쿼트", "body_part": "손목", "sets": [{"reps": 10}]},  # bad body_part
        {"exercise_name": "스쿼트"},  # missing sets
        {"exercise_name": "스쿼트", "sets": []},  # empty sets
        {"exercise_name": "스쿼트", "sets": [{"weight_kg": 50, "reps": 0}]},  # reps < 1
        {"exercise_name": "스쿼트", "sets": [{"weight_kg": 50, "reps": 10.5}]},  # non-int reps
        {"exercise_name": "스쿼트", "sets": [{"weight_kg": 50, "reps": True}]},  # bool reps
        {"exercise_name": "스쿼트", "sets": [{"weight_kg": -1, "reps": 10}]},  # weight < 0
        {"exercise_name": "스쿼트", "sets": [{"weight_kg": True, "reps": 10}]},  # bool weight
        {"exercise_name": "스쿼트", "sets": [{"reps": 10, "extra": 1}]},  # unknown set key
        {"exercise_name": "스쿼트", "sets": [{"reps": 10}], "extra": 1},  # unknown top-level key
    ]
    for bad_details in invalid_details_list:
        bad_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": strength_id,
                "started_at": started_at,
                "details": bad_details,
            },
        )
        assert bad_res.status_code == 422, f"Expected 422 for {bad_details}, got {bad_res.status_code}"


def test_cardio_and_mobility_entries_and_update(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_workout_tracker(client, db_session)
    cardio_id = by_code["cardio"]["id"]
    mobility_id = by_code["mobility"]["id"]

    # Cardio: optional fields + normalization + update
    cardio_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": cardio_id,
            "started_at": "2026-12-19T08:00:00+00:00",
            "ended_at": "2026-12-19T08:30:00+00:00",
            "details": {"exercise_name": "  러닝  ", "distance_km": 5.2, "calories_kcal": 320},
        },
    )
    assert cardio_res.status_code == 201
    assert cardio_res.json()["details"] == {
        "exercise_name": "러닝",
        "distance_km": 5.2,
        "calories_kcal": 320,
    }

    # Empty cardio & mobility details are allowed
    empty_cardio = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": cardio_id,
            "started_at": "2026-12-19T09:00:00+00:00",
            "ended_at": "2026-12-19T09:15:00+00:00",
            "details": {},
        },
    )
    assert empty_cardio.status_code == 201
    assert empty_cardio.json()["details"] == {}

    mobility_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": mobility_id,
            "started_at": "2026-12-19T09:20:00+00:00",
            "ended_at": "2026-12-19T09:30:00+00:00",
            "details": {"exercise_name": "  폼롤러  "},
        },
    )
    assert mobility_res.status_code == 201
    assert mobility_res.json()["details"] == {"exercise_name": "폼롤러"}

    # Update cardio entry details
    cardio_entry_id = cardio_res.json()["id"]
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{cardio_entry_id}",
        json={"details": {"exercise_name": "트레드밀", "distance_km": 6.0, "calories_kcal": 380}},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["details"] == {
        "exercise_name": "트레드밀",
        "distance_km": 6.0,
        "calories_kcal": 380,
    }

    # Invalid cardio bounds -> 422
    for bad_cardio in (
        {"distance_km": -0.1},
        {"calories_kcal": -1},
        {"calories_kcal": 120.5},
        {"calories_kcal": True},
    ):
        bad_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": cardio_id,
                "started_at": "2026-12-19T09:40:00+00:00",
                "ended_at": "2026-12-19T09:50:00+00:00",
                "details": bad_cardio,
            },
        )
        assert bad_res.status_code == 422


def test_workout_timers_start_update_and_stop(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_workout_tracker(client, db_session)
    cardio_id = by_code["cardio"]["id"]
    mobility_id = by_code["mobility"]["id"]
    strength_id = by_code["strength"]["id"]

    # Start cardio timer with empty details, update, then stop
    start_cardio = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": cardio_id,
            "started_at": "2026-12-19T07:00:00+00:00",
            "details": {},
        },
    )
    assert start_cardio.status_code == 201
    cardio_timer_id = start_cardio.json()["id"]
    assert start_cardio.json()["ended_at"] is None

    upd_cardio = client.patch(
        f"/api/trackers/{tracker_id}/timers/{cardio_timer_id}",
        json={"details": {"exercise_name": "사이클", "distance_km": 10.5}},
    )
    assert upd_cardio.status_code == 200
    assert upd_cardio.json()["details"] == {"exercise_name": "사이클", "distance_km": 10.5}

    stop_cardio = client.post(
        f"/api/trackers/{tracker_id}/timers/{cardio_timer_id}/stop",
        json={
            "ended_at": "2026-12-19T07:45:00+00:00",
            "details": {"exercise_name": "사이클", "distance_km": 12.0, "calories_kcal": 410},
        },
    )
    assert stop_cardio.status_code == 200
    assert stop_cardio.json()["ended_at"] is not None
    assert stop_cardio.json()["details"] == {
        "exercise_name": "사이클",
        "distance_km": 12.0,
        "calories_kcal": 410,
    }

    # Start & stop mobility timer
    start_mob = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={"activity_type_id": mobility_id, "started_at": "2026-12-19T07:50:00+00:00"},
    )
    assert start_mob.status_code == 201
    mob_id = start_mob.json()["id"]
    stop_mob = client.post(
        f"/api/trackers/{tracker_id}/timers/{mob_id}/stop",
        json={
            "ended_at": "2026-12-19T08:00:00+00:00",
            "details": {"exercise_name": "전신 스트레칭"},
        },
    )
    assert stop_mob.status_code == 200
    assert stop_mob.json()["details"] == {"exercise_name": "전신 스트레칭"}

    # Start, update sets, and stop strength timer
    start_str = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": strength_id,
            "started_at": "2026-12-19T08:10:00+00:00",
            "details": {
                "exercise_name": "스쿼트",
                "body_part": "하체",
                "sets": [{"weight_kg": 80, "reps": 5}],
            },
        },
    )
    assert start_str.status_code == 201
    str_id = start_str.json()["id"]
    stop_str = client.post(
        f"/api/trackers/{tracker_id}/timers/{str_id}/stop",
        json={
            "ended_at": "2026-12-19T08:30:00+00:00",
            "details": {
                "exercise_name": "스쿼트",
                "body_part": "하체",
                "sets": [{"weight_kg": 80, "reps": 5}, {"weight_kg": 90, "reps": 5}],
            },
        },
    )
    assert stop_str.status_code == 200
    assert len(stop_str.json()["details"]["sets"]) == 2


def test_workout_exercise_name_presets_create_list_and_reorder(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, by_code = _create_workout_tracker(client, db_session)
    strength_id = by_code["strength"]["id"]
    cardio_id = by_code["cardio"]["id"]
    mobility_id = by_code["mobility"]["id"]

    # Create exercise_name presets for strength, cardio, mobility
    p1 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": strength_id, "field_key": "exercise_name", "value": "  벤치프레스  "},
    )
    p2 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": strength_id, "field_key": "exercise_name", "value": "스쿼트"},
    )
    p3 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": cardio_id, "field_key": "exercise_name", "value": "러닝"},
    )
    p4 = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": mobility_id, "field_key": "exercise_name", "value": "폼롤러"},
    )
    assert p1.status_code == 201 and p1.json()["value"] == "벤치프레스"
    assert p2.status_code == 201
    assert p3.status_code == 201
    assert p4.status_code == 201

    # Non-presettable fields on strength (sets, body_part) are rejected with 422
    for bad_key, bad_val in (("sets", "10"), ("body_part", "가슴")):
        bad = client.post(
            f"/api/trackers/{tracker_id}/presets",
            json={"activity_type_id": strength_id, "field_key": bad_key, "value": bad_val},
        )
        assert bad.status_code == 422

    # List & reorder strength exercise_name presets
    listed = client.get(f"/api/trackers/{tracker_id}/presets?activity_type_id={strength_id}")
    assert listed.status_code == 200
    assert [item["value"] for item in listed.json()] == ["벤치프레스", "스쿼트"]

    reordered = client.put(
        f"/api/trackers/{tracker_id}/presets/reorder",
        json={
            "activity_type_id": strength_id,
            "field_key": "exercise_name",
            "preset_ids": [p2.json()["id"], p1.json()["id"]],
        },
    )
    assert reordered.status_code == 200
    assert [item["value"] for item in reordered.json()] == ["스쿼트", "벤치프레스"]
