from datetime import UTC, datetime, tzinfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.models import Member
from app.workout_routines import router as workout_routines_router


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


def _setup_workout_tracker(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], Member, Member, Member, Member]:
    owner = _make_member(db_session, "owner@family.org", "준")
    editor = _make_member(db_session, "editor@family.org", "성은")
    viewer = _make_member(db_session, "viewer@family.org", "가족")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    tracker_res = client.post(
        "/api/trackers",
        json={"category": "workout", "name": "내 운동"},
    )
    assert tracker_res.status_code == 201
    tracker_id = tracker_res.json()["id"]

    for member, role in ((editor, "Editor"), (viewer, "Viewer")):
        res = client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": member.id, "role": role},
        )
        assert res.status_code == 201

    pushup_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "푸시업",
            "supports_timer": False,
            "standalone": False,
            "template_fields": {"sets": False, "reps": True, "memo": True},
            "color": "indigo",
            "field_schema": [],
        },
    )
    assert pushup_res.status_code == 201

    bench_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "벤치프레스",
            "supports_timer": False,
            "standalone": False,
            "template_fields": {"sets": True, "reps": False, "memo": True},
            "color": "orange",
            "field_schema": [],
        },
    )
    assert bench_res.status_code == 201

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_ids = {at["name"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_ids, owner, editor, viewer, outsider


def test_workout_routine_crud_items_reorder_and_activation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_ids, owner, editor, _, _ = _setup_workout_tracker(client, db_session)

    # Empty list initially
    res = client.get(f"/api/trackers/{tracker_id}/workout-routines")
    assert res.status_code == 200
    assert res.json() == []

    # Owner creates a regular routine with two items
    regular_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "홈트 GTG",
            "routine_type": "regular",
            "color": "indigo",
            "memo": "하루 틈틈이 누적",
            "items": [
                {
                    "activity_type_id": activity_ids["푸시업"],
                    "goal_type": "reps",
                    "goal_value": 100,
                    "note": "정자세",
                },
                {
                    "activity_type_id": activity_ids["벤치프레스"],
                    "goal_type": "sets",
                    "goal_value": 5,
                },
            ],
        },
    )
    assert regular_res.status_code == 201
    regular = regular_res.json()
    assert regular["name"] == "홈트 GTG"
    assert regular["routine_type"] == "regular"
    assert regular["color"] == "indigo"
    assert regular["memo"] == "하루 틈틈이 누적"
    assert regular["display_order"] == 0
    assert regular["activated_date"] is None
    assert len(regular["items"]) == 2
    assert regular["items"][0]["activity_type_id"] == activity_ids["푸시업"]
    assert regular["items"][0]["goal_type"] == "reps"
    assert regular["items"][0]["goal_value"] == 100
    assert regular["items"][0]["metric_unit"] is None
    assert regular["items"][0]["note"] == "정자세"
    assert regular["items"][0]["display_order"] == 0
    assert regular["items"][1]["display_order"] == 1

    # Editor creates a benchmark routine
    _login_as(client, db_session, editor)
    bench_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "체력 측정 (PR)",
            "routine_type": "benchmark",
            "color": "amber",
            "items": [
                {
                    "activity_type_id": activity_ids["푸시업"],
                    "metric_unit": "회",
                    "note": "1세트 최대",
                },
                {
                    "activity_type_id": activity_ids["벤치프레스"],
                    "metric_unit": "kg",
                    "note": "1RM",
                },
            ],
        },
    )
    assert bench_res.status_code == 201
    bench = bench_res.json()
    assert bench["routine_type"] == "benchmark"
    assert bench["display_order"] == 1
    assert bench["items"][0]["goal_type"] is None
    assert bench["items"][0]["goal_value"] is None
    assert bench["items"][0]["metric_unit"] == "회"
    assert bench["items"][1]["metric_unit"] == "kg"

    # Update routine metadata and replace items
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/workout-routines/{regular['id']}",
        json={
            "name": "홈트 GTG v2",
            "items": [
                {
                    "activity_type_id": activity_ids["푸시업"],
                    "goal_type": "none",
                    "note": "자유 누적",
                }
            ],
        },
    )
    assert patch_res.status_code == 200
    patched = patch_res.json()
    assert patched["name"] == "홈트 GTG v2"
    assert len(patched["items"]) == 1
    assert patched["items"][0]["goal_type"] == "none"
    assert patched["items"][0]["goal_value"] is None

    # Reorder routines
    reorder_res = client.put(
        f"/api/trackers/{tracker_id}/workout-routines/reorder",
        json={"routine_ids": [bench["id"], regular["id"]]},
    )
    assert reorder_res.status_code == 200
    assert [r["id"] for r in reorder_res.json()] == [bench["id"], regular["id"]]

    list_res = client.get(f"/api/trackers/{tracker_id}/workout-routines")
    assert list_res.status_code == 200
    assert [r["id"] for r in list_res.json()] == [bench["id"], regular["id"]]

    # Activate & deactivate today
    act_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines/{regular['id']}/activate",
        json={"activated_date": "2026-12-20"},
    )
    assert act_res.status_code == 200
    assert act_res.json()["activated_date"] == "2026-12-20"

    deact_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines/{regular['id']}/deactivate",
    )
    assert deact_res.status_code == 200
    assert deact_res.json()["activated_date"] is None

    # Delete routine
    _login_as(client, db_session, owner)
    del_res = client.delete(f"/api/trackers/{tracker_id}/workout-routines/{bench['id']}")
    assert del_res.status_code == 204
    remaining = client.get(f"/api/trackers/{tracker_id}/workout-routines").json()
    assert [r["id"] for r in remaining] == [regular["id"]]


def test_workout_routine_rbac_viewer_blocked_and_outsider_denied(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_ids, _, _, viewer, outsider = _setup_workout_tracker(client, db_session)

    created = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "상체 루틴",
            "routine_type": "regular",
            "items": [{"activity_type_id": activity_ids["푸시업"], "goal_type": "reps", "goal_value": 50}],
        },
    ).json()

    # Viewer can read but cannot mutate
    _login_as(client, db_session, viewer)
    assert client.get(f"/api/trackers/{tracker_id}/workout-routines").status_code == 200
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={"name": "차단", "routine_type": "regular", "items": []},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/workout-routines/{created['id']}",
            json={"name": "수정 불가"},
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/workout-routines/reorder",
            json={"routine_ids": [created["id"]]},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines/{created['id']}/activate",
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines/{created['id']}/deactivate",
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/trackers/{tracker_id}/workout-routines/{created['id']}",
        ).status_code
        == 403
    )

    # Outsider gets 404 on read as well
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/workout-routines").status_code == 404


def test_workout_routine_validation_errors(client: TestClient, db_session: Session) -> None:
    tracker_id, activity_ids, owner, _, _, _ = _setup_workout_tracker(client, db_session)

    # Non-workout tracker rejected
    baby_res = client.post("/api/trackers", json={"category": "babycare", "name": "육아"})
    assert baby_res.status_code == 201
    baby_id = baby_res.json()["id"]
    assert (
        client.post(
            f"/api/trackers/{baby_id}/workout-routines",
            json={"name": "잘못된 루틴", "routine_type": "regular", "items": []},
        ).status_code
        == 422
    )

    # Regular routine item with metric_unit rejected
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "일반",
                "routine_type": "regular",
                "items": [
                    {
                        "activity_type_id": activity_ids["푸시업"],
                        "goal_type": "reps",
                        "goal_value": 20,
                        "metric_unit": "회",
                    }
                ],
            },
        ).status_code
        == 422
    )

    # Regular routine item with goal_type != 'none' and missing goal_value rejected
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "일반",
                "routine_type": "regular",
                "items": [
                    {
                        "activity_type_id": activity_ids["푸시업"],
                        "goal_type": "reps",
                    }
                ],
            },
        ).status_code
        == 422
    )

    # Benchmark routine item without metric_unit rejected
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "측정",
                "routine_type": "benchmark",
                "items": [{"activity_type_id": activity_ids["푸시업"]}],
            },
        ).status_code
        == 422
    )

    # Invalid activity_type_id rejected
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "없는 활동",
                "routine_type": "regular",
                "items": [{"activity_type_id": 999999, "goal_type": "none"}],
            },
        ).status_code
        == 422
    )


def test_workout_benchmark_routine_entry_metadata_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_ids, _, _, _, _ = _setup_workout_tracker(client, db_session)

    # Custom workout activity logged via benchmark routine with is_benchmark, metric_value, unit
    create_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_ids["푸시업"],
            "started_at": "2026-12-20T09:00:00Z",
            "ended_at": "2026-12-20T09:05:00Z",
            "memo": "1세트 최대",
            "details": {
                "is_benchmark": True,
                "metric_value": 45,
                "unit": "회",
            },
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["details"] == {
        "is_benchmark": True,
        "metric_value": 45,
        "unit": "회",
    }

    # Update benchmark metric_value
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{created['id']}",
        json={
            "details": {
                "is_benchmark": True,
                "metric_value": 50.5,
                "unit": "회",
            }
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["details"]["metric_value"] == 50.5

    # Invalid payloads rejected with 422
    for bad_details in (
        {"is_benchmark": True, "unit": "회"},
        {"is_benchmark": True, "metric_value": 10},
        {"is_benchmark": True, "metric_value": -1, "unit": "kg"},
        {"is_benchmark": True, "metric_value": 10, "unit": "lbs"},
        {"is_benchmark": False, "metric_value": 10, "unit": "kg"},
    ):
        bad_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_ids["푸시업"],
                "started_at": "2026-12-20T09:10:00Z",
                "ended_at": "2026-12-20T09:10:00Z",
                "details": bad_details,
            },
        )
        assert bad_res.status_code == 422, f"Expected 422 for {bad_details}"

    # Non-workout tracker rejects is_benchmark metadata
    baby_res = client.post("/api/trackers", json={"category": "babycare", "name": "육아"})
    assert baby_res.status_code == 201
    baby_id = baby_res.json()["id"]
    baby_detail = client.get(f"/api/trackers/{baby_id}").json()
    baby_sleep_id = next(a["id"] for a in baby_detail["activity_types"] if a["code"] == "sleep")
    non_workout_res = client.post(
        f"/api/trackers/{baby_id}/entries",
        json={
            "activity_type_id": baby_sleep_id,
            "started_at": "2026-12-20T09:10:00Z",
            "ended_at": "2026-12-20T09:20:00Z",
            "details": {
                "sleep_type": "낮잠",
                "is_benchmark": True,
                "metric_value": 10,
                "unit": "분",
            },
        },
    )
    assert non_workout_res.status_code == 422


def test_regular_routine_supports_muscle_group_targets_mixed_validation_and_cascade_delete(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_ids, owner, _, _, _ = _setup_workout_tracker(client, db_session)
    _login_as(client, db_session, owner)

    groups_res = client.get(f"/api/trackers/{tracker_id}/muscle-groups")
    assert groups_res.status_code == 200
    groups_by_name = {g["name"]: g["id"] for g in groups_res.json()}
    chest_id = groups_by_name["가슴"]
    back_id = groups_by_name["등"]

    # Create a mixed regular routine (muscle group + individual activity)
    create_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "상체 분할",
            "routine_type": "regular",
            "items": [
                {
                    "muscle_group_id": chest_id,
                    "goal_type": "sets",
                    "goal_value": 12,
                    "note": "가슴 총량",
                },
                {
                    "activity_type_id": activity_ids["푸시업"],
                    "goal_type": "reps",
                    "goal_value": 50,
                },
                {
                    "muscle_group_id": back_id,
                    "goal_type": "none",
                },
            ],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert len(created["items"]) == 3
    assert created["items"][0]["muscle_group_id"] == chest_id
    assert created["items"][0]["activity_type_id"] is None
    assert created["items"][0]["goal_type"] == "sets"
    assert created["items"][0]["goal_value"] == 12
    assert created["items"][1]["activity_type_id"] == activity_ids["푸시업"]
    assert created["items"][1]["muscle_group_id"] is None
    assert created["items"][2]["muscle_group_id"] == back_id
    assert created["items"][2]["goal_type"] == "none"
    assert created["items"][2]["goal_value"] is None

    routine_id = created["id"]

    # PATCH reorder/update goal types on mixed items
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/workout-routines/{routine_id}",
        json={
            "items": [
                {
                    "activity_type_id": activity_ids["푸시업"],
                    "goal_type": "minutes",
                    "goal_value": 15,
                },
                {
                    "muscle_group_id": chest_id,
                    "goal_type": "sets",
                    "goal_value": 16,
                },
                {
                    "muscle_group_id": back_id,
                    "goal_type": "count",
                    "goal_value": 3,
                },
            ]
        },
    )
    assert patch_res.status_code == 200
    patched_items = patch_res.json()["items"]
    assert [
        (i["activity_type_id"], i["muscle_group_id"], i["goal_type"], i["goal_value"])
        for i in patched_items
    ] == [
        (activity_ids["푸시업"], None, "minutes", 15),
        (None, chest_id, "sets", 16),
        (None, back_id, "count", 3),
    ]

    # XOR validation: both set or neither set -> 422
    both_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "둘 다 지정",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": activity_ids["푸시업"],
                    "muscle_group_id": chest_id,
                    "goal_type": "sets",
                    "goal_value": 10,
                }
            ],
        },
    )
    assert both_res.status_code == 422

    neither_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "둘 다 미지정",
            "routine_type": "regular",
            "items": [{"goal_type": "sets", "goal_value": 10}],
        },
    )
    assert neither_res.status_code == 422

    # Benchmark routine rejects muscle_group_id on create -> 422
    bench_mg_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "잘못된 기록 측정",
            "routine_type": "benchmark",
            "items": [{"muscle_group_id": chest_id, "metric_unit": "회"}],
        },
    )
    assert bench_mg_res.status_code == 422

    # Switching regular routine with muscle_group_id to benchmark -> 422
    switch_res = client.patch(
        f"/api/trackers/{tracker_id}/workout-routines/{routine_id}",
        json={"routine_type": "benchmark"},
    )
    assert switch_res.status_code == 422

    # Cross-tracker muscle_group_id -> 422
    other_tracker_res = client.post(
        "/api/trackers", json={"category": "workout", "name": "다른 운동"}
    )
    assert other_tracker_res.status_code == 201
    other_tracker_id = other_tracker_res.json()["id"]
    other_mg_id = client.get(f"/api/trackers/{other_tracker_id}/muscle-groups").json()[0]["id"]
    cross_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "타 트래커 부위",
            "routine_type": "regular",
            "items": [{"muscle_group_id": other_mg_id, "goal_type": "sets", "goal_value": 5}],
        },
    )
    assert cross_res.status_code == 422

    # Deleting a muscle group cascades and removes routine items referencing it
    del_mg_res = client.delete(f"/api/trackers/{tracker_id}/muscle-groups/{chest_id}")
    assert del_mg_res.status_code == 204

    routines_after = client.get(f"/api/trackers/{tracker_id}/workout-routines").json()
    updated_routine = next(r for r in routines_after if r["id"] == routine_id)
    assert [
        (i["activity_type_id"], i["muscle_group_id"]) for i in updated_routine["items"]
    ] == [
        (activity_ids["푸시업"], None),
        (None, back_id),
    ]


def test_regular_routine_supports_seconds_goal_type_and_rejects_invalid_payloads(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_ids, owner, _, _, _ = _setup_workout_tracker(client, db_session)
    _login_as(client, db_session, owner)

    stretch_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "하프 닐링 발목 밀기",
            "supports_timer": False,
            "standalone": False,
            "template_fields": {
                "sets": False,
                "reps": False,
                "duration_seconds": True,
                "side": True,
                "memo": True,
            },
            "color": "teal",
            "field_schema": [],
        },
    )
    assert stretch_res.status_code == 201
    stretch_id = stretch_res.json()["id"]

    # Create regular routine with goal_type: "seconds"
    create_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "발목 스트레칭",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": stretch_id,
                    "goal_type": "seconds",
                    "goal_value": 60,
                    "note": "좌/우 각 30초",
                }
            ],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["items"][0]["goal_type"] == "seconds"
    assert created["items"][0]["goal_value"] == 60

    # Read back via list endpoint
    list_res = client.get(f"/api/trackers/{tracker_id}/workout-routines")
    assert list_res.status_code == 200
    found = next(r for r in list_res.json() if r["id"] == created["id"])
    assert found["items"][0]["goal_type"] == "seconds"
    assert found["items"][0]["goal_value"] == 60

    # Update goal_value via PATCH
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/workout-routines/{created['id']}",
        json={
            "items": [
                {
                    "activity_type_id": stretch_id,
                    "goal_type": "seconds",
                    "goal_value": 90,
                }
            ]
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["items"][0]["goal_type"] == "seconds"
    assert patch_res.json()["items"][0]["goal_value"] == 90

    # Reject benchmark routine with goal_type: "seconds"
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "잘못된 측정 루틴",
                "routine_type": "benchmark",
                "items": [
                    {
                        "activity_type_id": activity_ids["푸시업"],
                        "goal_type": "seconds",
                        "goal_value": 60,
                        "metric_unit": "초",
                    }
                ],
            },
        ).status_code
        == 422
    )

    # Reject missing, zero, or negative goal_value for goal_type: "seconds"
    for bad_item in (
        {"activity_type_id": stretch_id, "goal_type": "seconds"},
        {"activity_type_id": stretch_id, "goal_type": "seconds", "goal_value": 0},
        {"activity_type_id": stretch_id, "goal_type": "seconds", "goal_value": -30},
    ):
        bad_res = client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "잘못된 초 목표",
                "routine_type": "regular",
                "items": [bad_item],
            },
        )
        assert bad_res.status_code == 422, f"Expected 422 for {bad_item}"


def test_workout_routine_goal_per_side_crud_and_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_ids, owner, _, _, _ = _setup_workout_tracker(client, db_session)
    _login_as(client, db_session, owner)

    stretch_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "발목 밀기",
            "supports_timer": True,
            "standalone": False,
            "template_fields": {
                "sets": False,
                "reps": False,
                "duration_seconds": True,
                "side": True,
                "memo": True,
            },
            "color": "teal",
            "field_schema": [],
        },
    )
    assert stretch_res.status_code == 201
    stretch_id = stretch_res.json()["id"]
    pushup_id = activity_ids["푸시업"]
    chest_id = client.get(f"/api/trackers/{tracker_id}/muscle-groups").json()[0]["id"]

    # Create regular routine with goal_per_side=True on a side-enabled activity
    create_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "좌우 스트레칭",
            "routine_type": "regular",
            "items": [
                {
                    "activity_type_id": stretch_id,
                    "goal_type": "seconds",
                    "goal_value": 30,
                    "goal_per_side": True,
                    "note": "각 30초",
                },
                {
                    "activity_type_id": pushup_id,
                    "goal_type": "reps",
                    "goal_value": 20,
                },
            ],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["items"][0]["goal_per_side"] is True
    assert created["items"][1]["goal_per_side"] is False

    # Read back via list endpoint
    list_res = client.get(f"/api/trackers/{tracker_id}/workout-routines")
    assert list_res.status_code == 200
    found = next(r for r in list_res.json() if r["id"] == created["id"])
    assert found["items"][0]["goal_per_side"] is True
    assert found["items"][1]["goal_per_side"] is False

    # Update goal_per_side to False via PATCH
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/workout-routines/{created['id']}",
        json={
            "items": [
                {
                    "activity_type_id": stretch_id,
                    "goal_type": "seconds",
                    "goal_value": 60,
                    "goal_per_side": False,
                }
            ]
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["items"][0]["goal_per_side"] is False

    # Update back to True via PATCH
    patch_true_res = client.patch(
        f"/api/trackers/{tracker_id}/workout-routines/{created['id']}",
        json={
            "items": [
                {
                    "activity_type_id": stretch_id,
                    "goal_type": "seconds",
                    "goal_value": 30,
                    "goal_per_side": True,
                }
            ]
        },
    )
    assert patch_true_res.status_code == 200
    assert patch_true_res.json()["items"][0]["goal_per_side"] is True

    # Reject goal_per_side=True on benchmark routine
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "잘못된 측정",
                "routine_type": "benchmark",
                "items": [
                    {
                        "activity_type_id": stretch_id,
                        "metric_unit": "초",
                        "goal_per_side": True,
                    }
                ],
            },
        ).status_code
        == 422
    )

    # Reject goal_per_side=True on muscle_group_id item
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "잘못된 부위",
                "routine_type": "regular",
                "items": [
                    {
                        "muscle_group_id": chest_id,
                        "goal_type": "sets",
                        "goal_value": 5,
                        "goal_per_side": True,
                    }
                ],
            },
        ).status_code
        == 422
    )

    # Reject goal_per_side=True when goal_type is 'none' (or omitted)
    for bad_item in (
        {"activity_type_id": stretch_id, "goal_type": "none", "goal_per_side": True},
        {"activity_type_id": stretch_id, "goal_per_side": True},
    ):
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/workout-routines",
                json={
                    "name": "목표 없음",
                    "routine_type": "regular",
                    "items": [bad_item],
                },
            ).status_code
            == 422
        )

    # Reject goal_per_side=True when activity template_fields.side is not true
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/workout-routines",
            json={
                "name": "비방향 종목",
                "routine_type": "regular",
                "items": [
                    {
                        "activity_type_id": pushup_id,
                        "goal_type": "reps",
                        "goal_value": 20,
                        "goal_per_side": True,
                    }
                ],
            },
        ).status_code
        == 422
    )

    # Also reject invalid goal_per_side=True on PATCH (non-side activity)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/workout-routines/{created['id']}",
            json={
                "items": [
                    {
                        "activity_type_id": pushup_id,
                        "goal_type": "reps",
                        "goal_value": 20,
                        "goal_per_side": True,
                    }
                ]
            },
        ).status_code
        == 422
    )

    # Also reject switching routine_type to benchmark when existing item has goal_per_side=True
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/workout-routines/{created['id']}",
            json={"routine_type": "benchmark"},
        ).status_code
        == 422
    )

    # Disabling template_fields.side on the Activity Type after routine creation must still succeed and list cleanly
    disable_side_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{stretch_id}",
        json={
            "template_fields": {
                "sets": False,
                "reps": False,
                "duration_seconds": True,
                "side": False,
                "memo": True,
            }
        },
    )
    assert disable_side_res.status_code == 200
    after_list = client.get(f"/api/trackers/{tracker_id}/workout-routines")
    assert after_list.status_code == 200
    after_item = next(r for r in after_list.json() if r["id"] == created["id"])["items"][0]
    assert after_item["goal_per_side"] is True


def _patch_router_clock(monkeypatch: pytest.MonkeyPatch, utc_now: datetime) -> None:
    class _FixedDateTime(datetime):
        @classmethod
        def now(cls, tz: tzinfo | None = None) -> datetime:
            return utc_now if tz is None else utc_now.astimezone(tz)

    monkeypatch.setattr(workout_routines_router, "datetime", _FixedDateTime, raising=False)


def test_activate_workout_routine_defaults_to_resolve_tz_date_across_utc_kst_boundary(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tracker_id, activity_ids, owner, _, _, _ = _setup_workout_tracker(client, db_session)
    _login_as(client, db_session, owner)

    created = client.post(
        f"/api/trackers/{tracker_id}/workout-routines",
        json={
            "name": "새벽 루틴",
            "routine_type": "regular",
            "items": [{"activity_type_id": activity_ids["푸시업"], "goal_type": "reps", "goal_value": 20}],
        },
    ).json()

    # UTC 2026-01-15 16:00 == KST 2026-01-16 01:00 (no request body)
    _patch_router_clock(monkeypatch, datetime(2026, 1, 15, 16, 0, tzinfo=UTC))
    act_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines/{created['id']}/activate",
    )
    assert act_res.status_code == 200
    assert act_res.json()["activated_date"] == "2026-01-16"

    # Empty JSON body and explicit null fall back to the resolved timezone date
    _patch_router_clock(monkeypatch, datetime(2026, 1, 15, 14, 59, 59, tzinfo=UTC))
    before_midnight_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines/{created['id']}/activate",
        json={},
    )
    assert before_midnight_res.status_code == 200
    assert before_midnight_res.json()["activated_date"] == "2026-01-15"

    _patch_router_clock(monkeypatch, datetime(2026, 1, 15, 15, 0, 0, tzinfo=UTC))
    at_midnight_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines/{created['id']}/activate",
        json={"activated_date": None},
    )
    assert at_midnight_res.status_code == 200
    assert at_midnight_res.json()["activated_date"] == "2026-01-16"

    # Explicit activated_date is preserved regardless of the resolved clock
    _patch_router_clock(monkeypatch, datetime(2026, 1, 15, 16, 0, tzinfo=UTC))
    explicit_res = client.post(
        f"/api/trackers/{tracker_id}/workout-routines/{created['id']}/activate",
        json={"activated_date": "2026-12-20"},
    )
    assert explicit_res.status_code == 200
    assert explicit_res.json()["activated_date"] == "2026-12-20"
