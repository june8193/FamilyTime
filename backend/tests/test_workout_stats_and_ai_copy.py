from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import ActivityType
from tests.test_stats_api import _login_as, _make_member


def _setup_workout_tracker(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], object, object, object]:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    viewer = _make_member(db_session, "mom@family.org", "엄마")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    tracker_res = client.post(
        "/api/trackers",
        json={"category": "workout", "name": "내 운동"},
    )
    assert tracker_res.status_code == 201
    tracker_id = tracker_res.json()["id"]

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": viewer.id, "role": "Viewer"},
        ).status_code
        == 201
    )

    legacy_custom_types = [
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="strength",
            name="근력 운동",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=1,
            template_fields={"sets": True},
            field_schema=[
                {"key": "exercise_name", "label": "종목명", "type": "text", "required": False},
                {
                    "key": "body_part",
                    "label": "부위",
                    "type": "select",
                    "required": False,
                    "options": ["가슴", "등", "하체", "어깨", "팔", "코어", "전신"],
                },
            ],
        ),
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="cardio",
            name="유산소",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=2,
            field_schema=[
                {"key": "exercise_name", "label": "종목명", "type": "text", "required": False},
                {"key": "distance_km", "label": "거리", "type": "number", "required": False},
                {"key": "calories_kcal", "label": "칼로리", "type": "number", "required": False},
            ],
        ),
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="mobility",
            name="스트레칭/회복",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=3,
            field_schema=[
                {"key": "exercise_name", "label": "종목명", "type": "text", "required": False},
            ],
        ),
    ]
    db_session.add_all(legacy_custom_types)
    db_session.commit()

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, viewer, outsider


def test_workout_stats_aggregates_frequency_sets_volume_body_parts_and_cardio(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Week 1 (2026-12-07 Mon ~ 2026-12-13 Sun): 2 active days (12-08, 12-10)
    # 12-08: strength (벤치프레스, 가슴): 60kg x 10, 70kg x 8 => 2 sets, 1160kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["strength"],
                "started_at": "2026-12-08T07:00:00+09:00",
                "ended_at": "2026-12-08T07:45:00+09:00",
                "details": {
                    "exercise_name": "벤치프레스",
                    "body_part": "가슴",
                    "sets": [
                        {"weight_kg": 60, "reps": 10},
                        {"weight_kg": 70, "reps": 8},
                    ],
                },
            },
        ).status_code
        == 201
    )

    # 12-10: strength (풀업, 등, bodyweight): null x 10, 0 x 8 => 2 sets, 0kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["strength"],
                "started_at": "2026-12-10T18:00:00+09:00",
                "ended_at": "2026-12-10T18:30:00+09:00",
                "details": {
                    "exercise_name": "풀업",
                    "body_part": "등",
                    "sets": [
                        {"reps": 10},
                        {"weight_kg": 0, "reps": 8},
                    ],
                },
            },
        ).status_code
        == 201
    )

    # Week 2 (2026-12-14 Mon ~ 2026-12-20 Sun): 1 active day (12-15) with strength + cardio + mobility
    # 12-15: strength (스쿼트, 하체): 100kg x 5 => 1 set, 500kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["strength"],
                "started_at": "2026-12-15T19:00:00+09:00",
                "ended_at": "2026-12-15T19:30:00+09:00",
                "details": {
                    "exercise_name": "스쿼트",
                    "body_part": "하체",
                    "sets": [{"weight_kg": 100, "reps": 5}],
                },
            },
        ).status_code
        == 201
    )

    # 12-15: cardio (러닝): 30 min, 5.2 km, 320 kcal
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["cardio"],
                "started_at": "2026-12-15T19:35:00+09:00",
                "ended_at": "2026-12-15T20:05:00+09:00",
                "details": {
                    "exercise_name": "러닝",
                    "distance_km": 5.2,
                    "calories_kcal": 320,
                },
            },
        ).status_code
        == 201
    )

    # 12-15: mobility (폼롤러): 15 min
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["mobility"],
                "started_at": "2026-12-15T20:10:00+09:00",
                "ended_at": "2026-12-15T20:25:00+09:00",
                "details": {"exercise_name": "폼롤러"},
            },
        ).status_code
        == 201
    )

    # Soft-deleted entry on 12-15 (must be excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["strength"],
            "started_at": "2026-12-15T21:00:00+09:00",
            "ended_at": "2026-12-15T21:10:00+09:00",
            "details": {
                "exercise_name": "삭제된 운동",
                "body_part": "가슴",
                "sets": [{"weight_kg": 200, "reps": 10}],
            },
        },
    )
    assert del_res.status_code == 201
    assert (
        client.delete(f"/api/trackers/{tracker_id}/entries/{del_res.json()['id']}").status_code
        == 200
    )

    # Active timer on 12-15 (must be excluded)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["cardio"],
                "started_at": "2026-12-15T22:00:00+09:00",
                "details": {"exercise_name": "사이클", "distance_km": 10, "calories_kcal": 400},
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 14, "end_date": "2026-12-20", "time_zone": "Asia/Seoul"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["category"] == "workout"
    assert body["start_date"] == "2026-12-07"
    assert body["end_date"] == "2026-12-20"
    assert body["days"] == 14

    workout = body["workout"]
    kpi = workout["kpi"]
    assert kpi["active_days"] == 3
    assert kpi["weekly_frequency"] == 1.5
    assert kpi["total_workouts"] == 5
    assert kpi["total_sets"] == 5
    assert kpi["total_volume_kg"] == 1660.0
    assert kpi["total_cardio_minutes"] == 30
    assert kpi["total_cardio_distance_km"] == 5.2
    assert kpi["total_cardio_calories_kcal"] == 320
    assert kpi["total_mobility_count"] == 1
    assert kpi["total_mobility_minutes"] == 15

    # Weekly breakdown: 2026-12-07 week (2 active days), 2026-12-14 week (1 active day)
    assert len(workout["weekly"]) == 2
    assert workout["weekly"][0]["week_start"] == "2026-12-07"
    assert workout["weekly"][0]["active_days"] == 2
    assert workout["weekly"][0]["total_sets"] == 4
    assert workout["weekly"][0]["total_volume_kg"] == 1160.0
    assert workout["weekly"][1]["week_start"] == "2026-12-14"
    assert workout["weekly"][1]["active_days"] == 1
    assert workout["weekly"][1]["total_sets"] == 1
    assert workout["weekly"][1]["total_volume_kg"] == 500.0

    # Daily breakdown
    daily_by_date = {d["date"]: d for d in workout["daily"]}
    assert len(daily_by_date) == 14
    assert daily_by_date["2026-12-08"]["total_sets"] == 2
    assert daily_by_date["2026-12-08"]["total_volume_kg"] == 1160.0
    assert daily_by_date["2026-12-10"]["total_sets"] == 2
    assert daily_by_date["2026-12-10"]["total_volume_kg"] == 0.0
    assert daily_by_date["2026-12-15"]["workout_count"] == 3
    assert daily_by_date["2026-12-15"]["total_sets"] == 1
    assert daily_by_date["2026-12-15"]["total_volume_kg"] == 500.0
    assert daily_by_date["2026-12-15"]["cardio_minutes"] == 30

    # Body-part distribution: sorted by volume desc, then sets desc
    bp_by_name = {bp["body_part"]: bp for bp in workout["body_parts"]}
    assert bp_by_name["가슴"]["sets"] == 2
    assert bp_by_name["가슴"]["volume_kg"] == 1160.0
    assert bp_by_name["가슴"]["set_share_pct"] == 40.0
    assert bp_by_name["가슴"]["volume_share_pct"] == 69.9
    assert bp_by_name["하체"]["sets"] == 1
    assert bp_by_name["하체"]["volume_kg"] == 500.0
    assert bp_by_name["하체"]["set_share_pct"] == 20.0
    assert bp_by_name["등"]["sets"] == 2
    assert bp_by_name["등"]["volume_kg"] == 0.0

    # Cardio summary
    assert workout["cardio_summary"] == {
        "session_count": 1,
        "total_minutes": 30,
        "total_distance_km": 5.2,
        "total_calories_kcal": 320,
    }


def test_workout_stats_rbac_empty_tracker_and_unspecified_body_part(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, viewer, outsider = _setup_workout_tracker(
        client, db_session
    )

    # Viewer can read empty workout stats
    _login_as(client, db_session, viewer)
    empty_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 7, "end_date": "2026-12-20", "time_zone": "Asia/Seoul"},
    )
    assert empty_res.status_code == 200
    empty_body = empty_res.json()
    assert empty_body["category"] == "workout"
    assert empty_body["workout"]["kpi"]["active_days"] == 0
    assert empty_body["workout"]["kpi"]["weekly_frequency"] == 0.0
    assert empty_body["workout"]["kpi"]["total_sets"] == 0
    assert empty_body["workout"]["kpi"]["total_volume_kg"] == 0.0
    assert empty_body["workout"]["body_parts"] == []
    assert len(empty_body["workout"]["daily"]) == 7

    # Outsider gets 404
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/stats").status_code == 404

    # Strength without body_part groups under '미지정'
    _login_as(client, db_session, owner)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["strength"],
                "started_at": "2026-12-20T09:00:00+09:00",
                "ended_at": "2026-12-20T09:20:00+09:00",
                "details": {
                    "exercise_name": "케틀벨 스윙",
                    "sets": [{"weight_kg": 16, "reps": 20}],
                },
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 7, "end_date": "2026-12-20", "time_zone": "Asia/Seoul"},
    )
    assert res.status_code == 200
    body_parts = res.json()["workout"]["body_parts"]
    assert body_parts == [
        {
            "body_part": "미지정",
            "sets": 1,
            "volume_kg": 320.0,
            "set_share_pct": 100.0,
            "volume_share_pct": 100.0,
        }
    ]


def test_workout_stats_aggregates_all_time_benchmarks_without_skewing_strength(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Out-of-window benchmark (2026-11-01): Push Up 25회 (PR candidate? No, later 30회)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-11-01T09:00:00+09:00",
                "ended_at": "2026-11-01T09:00:00+09:00",
                "details": {"exercise_name": "push up", "metric_value": 25, "unit": "회"},
            },
        ).status_code
        == 201
    )
    # Out-of-window benchmark (2026-11-15): Push Up 35회 (all-time best!)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-11-15T09:00:00+09:00",
                "ended_at": "2026-11-15T09:00:00+09:00",
                "details": {"exercise_name": "Push Up", "metric_value": 35, "unit": "회"},
            },
        ).status_code
        == 201
    )
    # In-window benchmark (2026-12-18): "  PUSH UP " 30회 (latest display name, delta = 30 - 35 = -5)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-12-18T10:00:00+09:00",
                "ended_at": "2026-12-18T10:00:00+09:00",
                "details": {"exercise_name": "  PUSH UP ", "metric_value": 30, "unit": "회"},
            },
        ).status_code
        == 201
    )
    # Separate unit for same exercise name: Push Up 10kg (single test -> previous_value/delta None)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-12-19T10:00:00+09:00",
                "ended_at": "2026-12-19T10:00:00+09:00",
                "details": {"exercise_name": "Push Up", "metric_value": 10, "unit": "kg"},
            },
        ).status_code
        == 201
    )
    # Soft-deleted benchmark (must be excluded from both counts and PRs)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["benchmark"],
            "started_at": "2026-12-20T08:00:00+09:00",
            "ended_at": "2026-12-20T08:00:00+09:00",
            "details": {"exercise_name": "Push Up", "metric_value": 999, "unit": "회"},
        },
    )
    assert del_res.status_code == 201
    assert (
        client.delete(f"/api/trackers/{tracker_id}/entries/{del_res.json()['id']}").status_code
        == 200
    )

    # Query 7-day window: 2026-12-14 ~ 2026-12-20
    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 7, "end_date": "2026-12-20", "time_zone": "Asia/Seoul"},
    )
    assert res.status_code == 200
    workout = res.json()["workout"]

    # In-window benchmark entries count toward active_days and total_workouts, NOT strength sets/volume
    assert workout["kpi"]["active_days"] == 2
    assert workout["kpi"]["total_workouts"] == 2
    assert workout["kpi"]["total_sets"] == 0
    assert workout["kpi"]["total_volume_kg"] == 0.0
    daily_by_date = {d["date"]: d for d in workout["daily"]}
    assert daily_by_date["2026-12-18"]["workout_count"] == 1
    assert daily_by_date["2026-12-19"]["workout_count"] == 1

    # All-time benchmarks grouped by (normalized exercise_name, unit)
    benchmarks = {(b["exercise_name"], b["unit"]): b for b in workout["benchmarks"]}
    assert ("PUSH UP", "회") in benchmarks
    push_up_reps = benchmarks[("PUSH UP", "회")]
    assert push_up_reps["best_value"] == 35.0
    assert push_up_reps["best_date"] == "2026-11-15"
    assert push_up_reps["latest_value"] == 30.0
    assert push_up_reps["latest_date"] == "2026-12-18"
    assert push_up_reps["previous_value"] == 35.0
    assert push_up_reps["delta"] == -5.0
    assert push_up_reps["test_count"] == 3

    assert ("Push Up", "kg") in benchmarks
    push_up_kg = benchmarks[("Push Up", "kg")]
    assert push_up_kg["best_value"] == 10.0
    assert push_up_kg["best_date"] == "2026-12-19"
    assert push_up_kg["latest_value"] == 10.0
    assert push_up_kg["latest_date"] == "2026-12-19"
    assert push_up_kg["previous_value"] is None
    assert push_up_kg["delta"] is None
    assert push_up_kg["test_count"] == 1


def test_workout_ai_copy_formats_summary_and_exercise_set_entries(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Empty state first
    empty_res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-20T21:00:00+09:00",
            "time_zone": "Asia/Seoul",
        },
    )
    assert empty_res.status_code == 200
    assert empty_res.json()["markdown"].endswith("- 기록된 운동이 없습니다.")

    # Add strength (weighted), strength (bodyweight), cardio, mobility, plus active timer & soft-deleted
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["strength"],
                "started_at": "2026-12-18T07:00:00+09:00",
                "ended_at": "2026-12-18T07:45:00+09:00",
                "details": {
                    "exercise_name": "벤치프레스",
                    "body_part": "가슴",
                    "sets": [
                        {"weight_kg": 60, "reps": 10},
                        {"weight_kg": 70, "reps": 8},
                    ],
                },
                "memo": "컨디션 좋음",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["strength"],
                "started_at": "2026-12-19T18:00:00+09:00",
                "ended_at": "2026-12-19T18:20:00+09:00",
                "details": {
                    "exercise_name": "풀업",
                    "body_part": "등",
                    "sets": [{"reps": 12}],
                },
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["cardio"],
                "started_at": "2026-12-19T18:30:00+09:00",
                "ended_at": "2026-12-19T19:00:00+09:00",
                "details": {
                    "exercise_name": "트레드밀",
                    "distance_km": 4.5,
                    "calories_kcal": 280,
                },
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["mobility"],
                "started_at": "2026-12-19T19:05:00+09:00",
                "ended_at": "2026-12-19T19:20:00+09:00",
                "details": {"exercise_name": "폼롤러"},
            },
        ).status_code
        == 201
    )

    # Soft-deleted & active timer (must be excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["strength"],
            "started_at": "2026-12-20T08:00:00+09:00",
            "ended_at": "2026-12-20T08:30:00+09:00",
            "details": {
                "exercise_name": "삭제종목",
                "body_part": "하체",
                "sets": [{"weight_kg": 150, "reps": 5}],
            },
        },
    )
    assert del_res.status_code == 201
    assert (
        client.delete(f"/api/trackers/{tracker_id}/entries/{del_res.json()['id']}").status_code
        == 200
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["cardio"],
                "started_at": "2026-12-20T20:30:00+09:00",
                "details": {"exercise_name": "진행중사이클"},
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-20T21:00:00+09:00",
            "time_zone": "Asia/Seoul",
        },
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "# 내 운동 운동 일지" in md
    assert "## 요약" in md
    assert "운동 일수: 2일" in md
    assert "총 3세트" in md
    assert "1,160kg" in md or "1160kg" in md
    assert "가슴 2세트" in md
    assert "등 1세트" in md
    assert "유산소: 1회" in md
    assert "4.5km" in md
    assert "280kcal" in md
    assert "스트레칭/회복: 1회 (15분)" in md
    assert "## 2026-12-18" in md
    assert "벤치프레스 [가슴]" in md
    assert "60kg×10회, 70kg×8회" in md
    assert "컨디션 좋음" in md
    assert "## 2026-12-19" in md
    assert "풀업 [등]" in md
    assert "맨몸×12회" in md
    assert "트레드밀" in md
    assert "폼롤러" in md
    assert "삭제종목" not in md
    assert "진행중사이클" not in md
    assert "아빠" not in md


def test_workout_ai_copy_includes_benchmark_entries_with_value_unit_and_memo(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Out-of-window benchmark (excluded from AI copy window)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-12-01T09:00:00+09:00",
                "ended_at": "2026-12-01T09:00:00+09:00",
                "details": {"exercise_name": "기간외종목", "metric_value": 10, "unit": "회"},
            },
        ).status_code
        == 201
    )

    # In-window benchmark with memo
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-12-20T09:15:00+09:00",
                "ended_at": "2026-12-20T09:15:00+09:00",
                "details": {"exercise_name": "푸시업", "metric_value": 30, "unit": "회"},
                "memo": "실패 지점까지",
            },
        ).status_code
        == 201
    )

    # Soft-deleted benchmark (excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["benchmark"],
            "started_at": "2026-12-20T10:00:00+09:00",
            "ended_at": "2026-12-20T10:00:00+09:00",
            "details": {"exercise_name": "삭제측정", "metric_value": 99, "unit": "kg"},
        },
    )
    assert del_res.status_code == 201
    assert (
        client.delete(f"/api/trackers/{tracker_id}/entries/{del_res.json()['id']}").status_code
        == 200
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-20T21:00:00+09:00",
            "time_zone": "Asia/Seoul",
        },
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "09:15 기록 측정 — 푸시업 (30회) — 실패 지점까지" in md
    assert "기간외종목" not in md
    assert "삭제측정" not in md


def _create_custom_pushup_and_swim(client: TestClient, tracker_id: int) -> tuple[int, int]:
    pushup_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "푸시업",
            "color": "rose",
            "standalone": True,
            "template_fields": {"sets": True, "reps": True, "memo": True},
        },
    )
    assert pushup_res.status_code == 201
    swim_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "수영",
            "color": "sky",
            "supports_timer": True,
            "standalone": True,
            "template_fields": {"sets": False, "reps": False, "memo": True},
            "field_schema": [{"key": "laps", "label": "바퀴", "type": "number", "unit": "회"}],
        },
    )
    assert swim_res.status_code == 201
    return pushup_res.json()["id"], swim_res.json()["id"]


def test_workout_stats_calendar_custom_activities_streak_and_consolidated_prs(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    pushup_id, swim_id = _create_custom_pushup_and_swim(client, tracker_id)

    # Out-of-window built-in benchmark (2026-11-10): 푸시업 25회
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-11-10T09:00:00+09:00",
                "ended_at": "2026-11-10T09:00:00+09:00",
                "details": {"exercise_name": "푸시업", "metric_value": 25, "unit": "회"},
            },
        ).status_code
        == 201
    )

    # Streak of 3 consecutive days: 2026-12-16, 2026-12-17, 2026-12-18 (plus isolated 2026-12-14)
    # 12-14: 수영 40분
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": swim_id,
                "started_at": "2026-12-14T07:00:00+09:00",
                "ended_at": "2026-12-14T07:40:00+09:00",
                "details": {"laps": 20},
                "memo": "자유형 위주",
            },
        ).status_code
        == 201
    )
    # 12-16: 푸시업 (3 sets, 45 reps)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-16T08:00:00+09:00",
                "ended_at": "2026-12-16T08:15:00+09:00",
                "details": {"sets": [{"reps": 15}, {"reps": 15}, {"reps": 15}]},
            },
        ).status_code
        == 201
    )
    # 12-17: 푸시업 (20 reps) + 수영 (30분)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-17T08:00:00+09:00",
                "ended_at": "2026-12-17T08:05:00+09:00",
                "details": {"reps": 20},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": swim_id,
                "started_at": "2026-12-17T19:00:00+09:00",
                "ended_at": "2026-12-17T19:30:00+09:00",
                "details": {"laps": 15},
            },
        ).status_code
        == 201
    )
    # 12-18: 푸시업 benchmark routine entry (is_benchmark: True, 35회) -> consolidates with 11-10 built-in!
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-18T09:00:00+09:00",
                "ended_at": "2026-12-18T09:00:00+09:00",
                "details": {"is_benchmark": True, "metric_value": 35, "unit": "회"},
                "memo": "신기록",
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={
            "start_date": "2026-12-14",
            "end_date": "2026-12-20",
            "time_zone": "Asia/Seoul",
        },
    )
    assert res.status_code == 200
    workout = res.json()["workout"]

    # Period KPIs: active_days=4 (14,16,17,18), streak_days=3 (16,17,18), total_workouts=5
    assert workout["kpi"]["active_days"] == 4
    assert workout["kpi"]["streak_days"] == 3
    assert workout["kpi"]["total_workouts"] == 5

    # Daily calendar summaries
    daily_by_date = {d["date"]: d for d in workout["daily"]}
    assert daily_by_date["2026-12-15"]["workout_count"] == 0
    assert daily_by_date["2026-12-15"]["activities"] == []
    assert daily_by_date["2026-12-15"]["entries"] == []

    day17 = daily_by_date["2026-12-17"]
    assert day17["workout_count"] == 2
    assert [(a["name"], a["color"], a["count"]) for a in day17["activities"]] == [
        ("푸시업", "rose", 1),
        ("수영", "sky", 1),
    ]
    assert len(day17["entries"]) == 2
    assert day17["entries"][0]["name"] == "푸시업"
    assert day17["entries"][0]["color"] == "rose"
    assert day17["entries"][1]["name"] == "수영"
    assert day17["entries"][1]["duration_minutes"] == 30

    # Custom activity breakdown
    by_act = {item["name"]: item for item in workout["by_activity_type"]}
    assert by_act["푸시업"]["count"] == 3
    assert by_act["푸시업"]["color"] == "rose"
    assert by_act["푸시업"]["total_sets"] == 3
    assert by_act["푸시업"]["total_reps"] == 65
    assert by_act["푸시업"]["share_pct"] == 60.0
    assert by_act["수영"]["count"] == 2
    assert by_act["수영"]["color"] == "sky"
    assert by_act["수영"]["total_duration_minutes"] == 70
    assert by_act["수영"]["share_pct"] == 40.0

    # Consolidated PRs: built-in benchmark (25회 on 11-10) + custom is_benchmark (35회 on 12-18)
    benchmarks = {(b["exercise_name"], b["unit"]): b for b in workout["benchmarks"]}
    assert ("푸시업", "회") in benchmarks
    pr = benchmarks[("푸시업", "회")]
    assert pr["best_value"] == 35.0
    assert pr["best_date"] == "2026-12-18"
    assert pr["latest_value"] == 35.0
    assert pr["latest_date"] == "2026-12-18"
    assert pr["previous_value"] == 25.0
    assert pr["delta"] == 10.0
    assert pr["test_count"] == 2


def test_workout_ai_copy_formats_custom_activities_and_routine_benchmarks(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    pushup_id, swim_id = _create_custom_pushup_and_swim(client, tracker_id)

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-18T08:00:00+09:00",
                "ended_at": "2026-12-18T08:00:00+09:00",
                "details": {"sets": [{"reps": 15}, {"weight_kg": 10, "reps": 12}]},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-19T09:00:00+09:00",
                "ended_at": "2026-12-19T09:00:00+09:00",
                "details": {"is_benchmark": True, "metric_value": 35, "unit": "회"},
                "memo": "신기록",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": swim_id,
                "started_at": "2026-12-20T07:00:00+09:00",
                "ended_at": "2026-12-20T07:40:00+09:00",
                "details": {"laps": 20},
                "memo": "자유형",
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-20T21:00:00+09:00",
            "time_zone": "Asia/Seoul",
        },
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "- 기록 측정: 1건" in md
    assert "푸시업 (2세트, 총 120kg): 맨몸×15회, 10kg×12회" in md
    assert "09:00 푸시업 — 기록 측정 (35회) — 신기록" in md
    assert "07:00 ~ 07:40 수영 (40분, 20) — 자유형" in md
    assert "is_benchmark" not in md
    assert "'weight_kg'" not in md
