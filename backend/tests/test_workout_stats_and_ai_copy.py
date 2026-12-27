from datetime import UTC, date, datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import ActivityType, Entry, WorkoutMuscleGroup
from app.stats.aggregator import aggregate_date_range_metrics, resolve_tz, utc_window_for_local_dates
from app.stats.service import _fetch_workout_muscle_groups, fetch_completed_entries
from app.stats.workout import (
    resolve_workout_duration,
    summarize_workout_window_metrics,
)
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

    custom_types = [
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="custom_bench",
            name="벤치프레스",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=1,
            template_fields={"sets": True},
        ),
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="custom_pullup",
            name="풀업",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=2,
            template_fields={"sets": True},
        ),
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="custom_squat",
            name="스쿼트",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=3,
            template_fields={"sets": True},
        ),
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="custom_running",
            name="러닝",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=4,
            field_schema=[
                {"key": "distance_km", "label": "거리", "type": "number", "required": False},
                {"key": "calories_kcal", "label": "칼로리", "type": "number", "required": False},
            ],
        ),
        ActivityType(
            tracker_id=tracker_id,
            category="workout",
            code="custom_roller",
            name="폼롤러",
            source_type="custom",
            supports_timer=True,
            is_active=True,
            display_order=5,
        ),
    ]
    db_session.add_all(custom_types)
    db_session.commit()

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, viewer, outsider


def test_workout_stats_aggregates_custom_sets_volume_and_omits_legacy_fields(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Week 1 (2026-12-07 Mon ~ 2026-12-13 Sun): 2 active days (12-08, 12-10)
    # 12-08: 벤치프레스: 60kg x 10, 70kg x 8 => 2 sets, 1160kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_bench"],
                "started_at": "2026-12-08T07:00:00+09:00",
                "ended_at": "2026-12-08T07:45:00+09:00",
                "details": {
                    "sets": [
                        {"weight_kg": 60, "reps": 10},
                        {"weight_kg": 70, "reps": 8},
                    ],
                },
            },
        ).status_code
        == 201
    )

    # 12-10: 풀업 (bodyweight): null x 10, 0 x 8 => 2 sets, 0kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_pullup"],
                "started_at": "2026-12-10T18:00:00+09:00",
                "ended_at": "2026-12-10T18:30:00+09:00",
                "details": {
                    "sets": [
                        {"reps": 10},
                        {"weight_kg": 0, "reps": 8},
                    ],
                },
            },
        ).status_code
        == 201
    )

    # Week 2 (2026-12-14 Mon ~ 2026-12-20 Sun): 1 active day (12-15) with 스쿼트 + 러닝 + 폼롤러
    # 12-15: 스쿼트: 100kg x 5 => 1 set, 500kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_squat"],
                "started_at": "2026-12-15T19:00:00+09:00",
                "ended_at": "2026-12-15T19:30:00+09:00",
                "details": {
                    "sets": [{"weight_kg": 100, "reps": 5}],
                },
            },
        ).status_code
        == 201
    )

    # 12-15: 러닝: 30 min, 5.2 km, 320 kcal (0 sets)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_running"],
                "started_at": "2026-12-15T19:35:00+09:00",
                "ended_at": "2026-12-15T20:05:00+09:00",
                "details": {
                    "distance_km": 5.2,
                    "calories_kcal": 320,
                },
            },
        ).status_code
        == 201
    )

    # 12-15: 폼롤러: 15 min (0 sets)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_roller"],
                "started_at": "2026-12-15T20:10:00+09:00",
                "ended_at": "2026-12-15T20:25:00+09:00",
                "details": {},
            },
        ).status_code
        == 201
    )

    # Soft-deleted entry on 12-15 (must be excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["custom_bench"],
            "started_at": "2026-12-15T21:00:00+09:00",
            "ended_at": "2026-12-15T21:10:00+09:00",
            "details": {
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
                "activity_type_id": activity_map["custom_running"],
                "started_at": "2026-12-15T22:00:00+09:00",
                "details": {"distance_km": 10, "calories_kcal": 400},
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
    assert "body_parts" not in workout
    assert "cardio_summary" not in workout

    kpi = workout["kpi"]
    assert kpi["active_days"] == 3
    assert kpi["weekly_frequency"] == 1.5
    assert kpi["total_workouts"] == 5
    assert kpi["total_sets"] == 5
    assert kpi["total_volume_kg"] == 1660.0
    for removed_kpi_key in (
        "total_cardio_minutes",
        "total_cardio_distance_km",
        "total_cardio_calories_kcal",
        "total_mobility_count",
        "total_mobility_minutes",
    ):
        assert removed_kpi_key not in kpi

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
    for removed_daily_key in (
        "cardio_minutes",
        "cardio_distance_km",
        "cardio_calories_kcal",
        "mobility_minutes",
    ):
        assert removed_daily_key not in daily_by_date["2026-12-15"]


def test_workout_stats_rbac_and_empty_tracker(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _activity_map, _owner, viewer, outsider = _setup_workout_tracker(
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
    assert "body_parts" not in empty_body["workout"]
    assert "cardio_summary" not in empty_body["workout"]
    assert len(empty_body["workout"]["daily"]) == 7

    # Outsider gets 404
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/stats").status_code == 404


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

    # Add weighted custom workout, bodyweight custom workout, timed cardio-like & mobility-like custom workouts, plus active timer & soft-deleted
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_bench"],
                "started_at": "2026-12-18T07:00:00+09:00",
                "ended_at": "2026-12-18T07:45:00+09:00",
                "details": {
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
                "activity_type_id": activity_map["custom_pullup"],
                "started_at": "2026-12-19T18:00:00+09:00",
                "ended_at": "2026-12-19T18:20:00+09:00",
                "details": {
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
                "activity_type_id": activity_map["custom_running"],
                "started_at": "2026-12-19T18:30:00+09:00",
                "ended_at": "2026-12-19T19:00:00+09:00",
                "details": {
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
                "activity_type_id": activity_map["custom_roller"],
                "started_at": "2026-12-19T19:05:00+09:00",
                "ended_at": "2026-12-19T19:20:00+09:00",
                "details": {},
            },
        ).status_code
        == 201
    )

    # Soft-deleted & active timer (must be excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["custom_squat"],
            "started_at": "2026-12-20T08:00:00+09:00",
            "ended_at": "2026-12-20T08:30:00+09:00",
            "details": {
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
                "activity_type_id": activity_map["custom_running"],
                "started_at": "2026-12-20T20:30:00+09:00",
                "details": {"distance_km": 10},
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
    assert "- 운동 일수: 2일 (주 2.0회)" in md
    assert "- 총 기록: 4건" in md
    assert "- 벤치프레스: 1회 · 2세트 · 총 1,160kg · 45분" in md
    assert "- 풀업: 1회 · 1세트 · 20분" in md
    assert "- 러닝: 1회 · 30분" in md
    assert "- 폼롤러: 1회 · 15분" in md
    assert "- 진행 중: 러닝 (20:30~, 30분 경과)" in md
    for removed_heading in ("근력 운동:", "부위별:", "유산소:", "스트레칭/회복:"):
        assert removed_heading not in md
    assert "## 2026-12-18" in md
    assert "07:00 ~ 07:45 벤치프레스 (45분, 2세트, 총 1,160kg): 60kg×10회, 70kg×8회 — 컨디션 좋음" in md
    assert "## 2026-12-19" in md
    assert "18:00 ~ 18:20 풀업 (20분, 1세트): 맨몸×12회" in md
    assert "18:30 ~ 19:00 러닝 (30분, 4.5, 280)" in md
    assert "19:05 ~ 19:20 폼롤러 (15분)" in md
    assert "## 2026-12-20\n- 20:30 ~ 진행 중 러닝 (30분 경과, 10)" in md
    assert "스쿼트" not in md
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
    assert workout["kpi"]["total_sets"] == 4

    # Daily calendar summaries
    daily_by_date = {d["date"]: d for d in workout["daily"]}
    assert daily_by_date["2026-12-15"]["workout_count"] == 0
    assert daily_by_date["2026-12-15"]["activities"] == []
    assert daily_by_date["2026-12-15"]["entries"] == []
    assert daily_by_date["2026-12-16"]["total_sets"] == 3
    assert daily_by_date["2026-12-17"]["total_sets"] == 1
    assert daily_by_date["2026-12-18"]["total_sets"] == 0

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

    # Custom activity breakdown: 3 sets on 12-16 + 1 reps-only set on 12-17 + 0 for benchmark on 12-18
    by_act = {item["name"]: item for item in workout["by_activity_type"]}
    assert by_act["푸시업"]["count"] == 3
    assert by_act["푸시업"]["color"] == "rose"
    assert by_act["푸시업"]["total_sets"] == 4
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


def test_workout_stats_and_ai_copy_count_reps_entry_as_one_set(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)
    pushup_id, swim_id = _create_custom_pushup_and_swim(client, tracker_id)

    # 12-18: reps-only entry (10회 -> 1세트)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-18T08:00:00+09:00",
                "ended_at": "2026-12-18T08:05:00+09:00",
                "details": {"reps": 10},
            },
        ).status_code
        == 201
    )
    # 12-18: memo/cardio-only entry (no sets, no reps -> 0세트)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": swim_id,
                "started_at": "2026-12-18T19:00:00+09:00",
                "ended_at": "2026-12-18T19:30:00+09:00",
                "details": {"laps": 15},
                "memo": "자유형",
            },
        ).status_code
        == 201
    )
    # 12-19: sets-array entry (2세트) + benchmark entry (0세트)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-19T08:00:00+09:00",
                "ended_at": "2026-12-19T08:10:00+09:00",
                "details": {"sets": [{"reps": 12}, {"reps": 12}]},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["benchmark"],
                "started_at": "2026-12-19T09:00:00+09:00",
                "ended_at": "2026-12-19T09:00:00+09:00",
                "details": {"exercise_name": "푸시업", "metric_value": 40, "unit": "회"},
            },
        ).status_code
        == 201
    )

    stats_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-12-14", "end_date": "2026-12-20", "time_zone": "Asia/Seoul"},
    )
    assert stats_res.status_code == 200
    workout = stats_res.json()["workout"]
    assert workout["kpi"]["total_sets"] == 3
    assert workout["weekly"][0]["total_sets"] == 3
    daily_by_date = {d["date"]: d for d in workout["daily"]}
    assert daily_by_date["2026-12-18"]["total_sets"] == 1
    assert daily_by_date["2026-12-19"]["total_sets"] == 2
    by_act = {item["name"]: item for item in workout["by_activity_type"]}
    assert by_act["푸시업"]["total_sets"] == 3
    assert by_act["수영"]["total_sets"] == 0
    assert by_act["기록 측정"]["total_sets"] == 0

    ai_res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-20T21:00:00+09:00",
            "time_zone": "Asia/Seoul",
        },
    )
    assert ai_res.status_code == 200
    md = ai_res.json()["markdown"]
    assert "- 푸시업: 2회 · 3세트" in md
    assert "- 수영: 1회 · 30분" in md
    assert "08:00 푸시업 (10회)" in md
    assert "08:00 푸시업 (2세트): 맨몸×12회, 맨몸×12회" in md


def test_workout_stats_aggregates_by_muscle_group_with_unassigned_and_exclusions(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    groups_res = client.get(f"/api/trackers/{tracker_id}/muscle-groups")
    assert groups_res.status_code == 200
    groups_by_name = {g["name"]: g for g in groups_res.json()}
    chest = groups_by_name["가슴"]
    back = groups_by_name["등"]

    # Create a second chest exercise (푸시업) and assign custom_bench -> 가슴, custom_pullup -> 등
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{activity_map['custom_bench']}",
            json={"muscle_group_id": chest["id"]},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{activity_map['custom_pullup']}",
            json={"muscle_group_id": back["id"]},
        ).status_code
        == 200
    )
    pushup_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "푸시업",
            "supports_timer": False,
            "color": "rose",
            "template_fields": {"sets": True, "reps": True, "memo": True},
            "muscle_group_id": chest["id"],
        },
    )
    assert pushup_res.status_code == 201
    pushup_id = pushup_res.json()["id"]

    # 12-16: 벤치프레스 (가슴) 2 sets, 1000kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_bench"],
                "started_at": "2026-12-16T07:00:00+09:00",
                "ended_at": "2026-12-16T07:30:00+09:00",
                "details": {
                    "sets": [
                        {"weight_kg": 50, "reps": 10},
                        {"weight_kg": 50, "reps": 10},
                    ]
                },
            },
        ).status_code
        == 201
    )
    # 12-16: 푸시업 (가슴) 2 sets, 0kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-16T07:35:00+09:00",
                "ended_at": "2026-12-16T07:35:00+09:00",
                "details": {"sets": [{"reps": 15}, {"reps": 15}]},
            },
        ).status_code
        == 201
    )
    # 12-17: 풀업 (등) 1 set, 0kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_pullup"],
                "started_at": "2026-12-17T18:00:00+09:00",
                "ended_at": "2026-12-17T18:20:00+09:00",
                "details": {"sets": [{"reps": 10}]},
            },
        ).status_code
        == 201
    )
    # 12-17: 러닝 (미지정) 0 sets, 0kg
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_running"],
                "started_at": "2026-12-17T18:30:00+09:00",
                "ended_at": "2026-12-17T19:00:00+09:00",
                "details": {"distance_km": 5},
            },
        ).status_code
        == 201
    )
    # 12-18: Benchmark on 가슴 (counted in workout_count, excluded from total_sets / total_volume_kg)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": pushup_id,
                "started_at": "2026-12-18T08:00:00+09:00",
                "ended_at": "2026-12-18T08:00:00+09:00",
                "details": {"is_benchmark": True, "metric_value": 40, "unit": "회"},
            },
        ).status_code
        == 201
    )
    # Soft-deleted & active timer (must be excluded completely)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["custom_pullup"],
            "started_at": "2026-12-18T10:00:00+09:00",
            "ended_at": "2026-12-18T10:15:00+09:00",
            "details": {"sets": [{"reps": 10}, {"reps": 10}]},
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
                "activity_type_id": activity_map["custom_bench"],
                "started_at": "2026-12-18T12:00:00+09:00",
                "details": {"sets": [{"weight_kg": 80, "reps": 5}]},
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-12-14", "end_date": "2026-12-20", "time_zone": "Asia/Seoul"},
    )
    assert res.status_code == 200
    workout = res.json()["workout"]
    assert workout["kpi"]["total_workouts"] == 5
    assert workout["kpi"]["total_sets"] == 5
    assert workout["kpi"]["total_volume_kg"] == 1000.0

    by_mg = workout["by_muscle_group"]
    assert [item["name"] for item in by_mg] == ["가슴", "등", "미지정"]

    chest_item, back_item, unassigned_item = by_mg
    assert chest_item == {
        "muscle_group_id": chest["id"],
        "name": "가슴",
        "color": chest["color"],
        "workout_count": 3,
        "total_sets": 4,
        "total_volume_kg": 1000.0,
        "share_pct": 80.0,
    }
    assert back_item == {
        "muscle_group_id": back["id"],
        "name": "등",
        "color": back["color"],
        "workout_count": 1,
        "total_sets": 1,
        "total_volume_kg": 0.0,
        "share_pct": 20.0,
    }
    assert unassigned_item == {
        "muscle_group_id": None,
        "name": "미지정",
        "color": None,
        "workout_count": 1,
        "total_sets": 0,
        "total_volume_kg": 0.0,
        "share_pct": 0.0,
    }


def test_workout_ai_copy_includes_muscle_group_summary_and_activity_tags(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    groups_res = client.get(f"/api/trackers/{tracker_id}/muscle-groups")
    assert groups_res.status_code == 200
    groups_by_name = {g["name"]: g for g in groups_res.json()}

    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{activity_map['custom_bench']}",
            json={"muscle_group_id": groups_by_name["가슴"]["id"]},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{activity_map['custom_pullup']}",
            json={"muscle_group_id": groups_by_name["등"]["id"]},
        ).status_code
        == 200
    )

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_bench"],
                "started_at": "2026-12-18T07:00:00+09:00",
                "ended_at": "2026-12-18T07:45:00+09:00",
                "details": {
                    "sets": [
                        {"weight_kg": 60, "reps": 10},
                        {"weight_kg": 70, "reps": 8},
                    ]
                },
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_pullup"],
                "started_at": "2026-12-19T18:00:00+09:00",
                "ended_at": "2026-12-19T18:20:00+09:00",
                "details": {"sets": [{"reps": 12}]},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["custom_running"],
                "started_at": "2026-12-19T18:30:00+09:00",
                "ended_at": "2026-12-19T19:00:00+09:00",
                "details": {"distance_km": 4.5},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["custom_bench"],
                "started_at": "2026-12-20T20:30:00+09:00",
                "details": {"sets": [{"weight_kg": 60, "reps": 8}]},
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
    assert "- 부위별 세트: 가슴 2세트 (총 1,160kg), 등 1세트, 미지정 0세트" in md
    assert "- 벤치프레스 [가슴]: 1회 · 2세트 · 총 1,160kg · 45분" in md
    assert "- 풀업 [등]: 1회 · 1세트 · 20분" in md
    assert "- 러닝: 1회 · 30분" in md
    assert "- 진행 중: 벤치프레스 [가슴] (20:30~, 30분 경과)" in md
    assert "07:00 ~ 07:45 벤치프레스 [가슴] (45분, 2세트, 총 1,160kg): 60kg×10회, 70kg×8회" in md
    assert "18:00 ~ 18:20 풀업 [등] (20분, 1세트): 맨몸×12회" in md
    assert "18:30 ~ 19:00 러닝 (30분, 4.5)" in md
    assert "20:30 ~ 진행 중 벤치프레스 [가슴] (30분 경과, 1세트, 총 480kg): 60kg×8회" in md


def test_workout_stats_aggregates_duration_seconds_without_double_counting(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    ankle_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "발목 스트레칭",
            "color": "emerald",
            "supports_timer": True,
            "standalone": True,
            "template_fields": {"duration_seconds": True, "side": True, "memo": True},
        },
    )
    assert ankle_res.status_code == 201
    ankle_id = ankle_res.json()["id"]

    calf_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "종아리 늘리기",
            "color": "teal",
            "supports_timer": False,
            "standalone": True,
            "template_fields": {"duration_seconds": True, "side": True, "memo": True},
        },
    )
    assert calf_res.status_code == 201
    calf_id = calf_res.json()["id"]

    # Point entries: 30s + 30s = 60s -> 1분 (proves seconds summed before minute rounding)
    for started_at, side in (
        ("2026-12-18T07:00:00+09:00", "좌"),
        ("2026-12-18T07:01:00+09:00", "우"),
    ):
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/entries",
                json={
                    "activity_type_id": calf_id,
                    "started_at": started_at,
                    "ended_at": started_at,
                    "details": {"side": side, "duration_seconds": 30},
                },
            ).status_code
            == 201
        )

    # Mixed manual duration_seconds + timer elapsed on same activity:
    # 30s (point) + 30s (point) + 60s (overrides 300s timer!) + 120s (timer fallback) = 240s -> 4분
    for payload in (
        {
            "activity_type_id": ankle_id,
            "started_at": "2026-12-18T08:00:00+09:00",
            "ended_at": "2026-12-18T08:00:00+09:00",
            "details": {"side": "좌", "duration_seconds": 30},
        },
        {
            "activity_type_id": ankle_id,
            "started_at": "2026-12-18T08:01:00+09:00",
            "ended_at": "2026-12-18T08:01:00+09:00",
            "details": {"side": "우", "duration_seconds": 30},
        },
        {
            "activity_type_id": ankle_id,
            "started_at": "2026-12-18T08:10:00+09:00",
            "ended_at": "2026-12-18T08:15:00+09:00",
            "details": {"side": "좌", "duration_seconds": 60},
        },
        {
            "activity_type_id": ankle_id,
            "started_at": "2026-12-18T08:20:00+09:00",
            "ended_at": "2026-12-18T08:22:00+09:00",
            "details": {"side": "우"},
        },
    ):
        assert client.post(f"/api/trackers/{tracker_id}/entries", json=payload).status_code == 201

    # Single 30s entry: round-half-up -> 1분 (not 0분 from banker's rounding)
    single_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "고관절 늘리기",
            "color": "sky",
            "supports_timer": False,
            "standalone": True,
            "template_fields": {"duration_seconds": True, "side": True, "memo": True},
        },
    )
    assert single_res.status_code == 201
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": single_res.json()["id"],
                "started_at": "2026-12-18T09:00:00+09:00",
                "ended_at": "2026-12-18T09:00:00+09:00",
                "details": {"side": "좌", "duration_seconds": 30},
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-12-14", "end_date": "2026-12-20", "time_zone": "Asia/Seoul"},
    )
    assert res.status_code == 200
    by_act = {item["name"]: item for item in res.json()["workout"]["by_activity_type"]}
    assert by_act["종아리 늘리기"]["total_duration_minutes"] == 1
    assert by_act["발목 스트레칭"]["total_duration_minutes"] == 4
    assert by_act["고관절 늘리기"]["total_duration_minutes"] == 1


def test_workout_ai_copy_formats_side_and_duration_seconds(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    def create_stretch_type(name: str, supports_timer: bool = False) -> int:
        res = client.post(
            f"/api/trackers/{tracker_id}/activity-types",
            json={
                "name": name,
                "color": "emerald",
                "supports_timer": supports_timer,
                "standalone": True,
                "template_fields": {"duration_seconds": True, "side": True, "memo": True},
            },
        )
        assert res.status_code == 201
        return res.json()["id"]

    ankle_id = create_stretch_type("발목 스트레칭", supports_timer=True)
    calf_id = create_stretch_type("종아리 늘리기")
    hip_id = create_stretch_type("고관절 늘리기")

    entries = [
        # 발목 스트레칭: 30s (point) + 60s (point) + 90s (overrides 5m timer) = 180s -> 3분
        {
            "activity_type_id": ankle_id,
            "started_at": "2026-12-18T08:00:00+09:00",
            "ended_at": "2026-12-18T08:00:00+09:00",
            "details": {"side": "좌", "duration_seconds": 30},
        },
        {
            "activity_type_id": ankle_id,
            "started_at": "2026-12-18T08:05:00+09:00",
            "ended_at": "2026-12-18T08:05:00+09:00",
            "details": {"side": "우", "duration_seconds": 60},
        },
        {
            "activity_type_id": ankle_id,
            "started_at": "2026-12-18T08:20:00+09:00",
            "ended_at": "2026-12-18T08:25:00+09:00",
            "details": {"side": "좌", "duration_seconds": 90},
        },
        # 종아리 늘리기: single 30s entry -> summary '30초'
        {
            "activity_type_id": calf_id,
            "started_at": "2026-12-19T09:00:00+09:00",
            "ended_at": "2026-12-19T09:00:00+09:00",
            "details": {"side": "우", "duration_seconds": 30},
        },
        # 고관절 늘리기: single 90s entry -> summary '1분 30초'
        {
            "activity_type_id": hip_id,
            "started_at": "2026-12-19T09:10:00+09:00",
            "ended_at": "2026-12-19T09:10:00+09:00",
            "details": {"side": "좌", "duration_seconds": 90},
        },
    ]
    for payload in entries:
        assert client.post(f"/api/trackers/{tracker_id}/entries", json=payload).status_code == 201

    # Active timer with side and duration_seconds
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": ankle_id,
                "started_at": "2026-12-20T20:30:00+09:00",
                "details": {"side": "우", "duration_seconds": 30},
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

    assert "- 발목 스트레칭: 3회 · 3분" in md
    assert "- 종아리 늘리기: 1회 · 30초" in md
    assert "- 고관절 늘리기: 1회 · 1분 30초" in md
    assert "- 진행 중: 발목 스트레칭 (우측, 20:30~, 30분 경과)" in md
    assert "08:00 발목 스트레칭 (30초, 좌측)" in md
    assert "08:05 발목 스트레칭 (1분, 우측)" in md
    assert "08:20 ~ 08:25 발목 스트레칭 (1분 30초, 좌측)" in md
    assert "09:00 종아리 늘리기 (30초, 우측)" in md
    assert "09:10 고관절 늘리기 (1분 30초, 좌측)" in md
    assert "20:30 ~ 진행 중 발목 스트레칭 (30분 경과, 30초, 우측)" in md
    assert "duration_seconds" not in md
    assert "(5분" not in md


def test_resolve_workout_duration_enforces_priority_and_manual_flag() -> None:
    kst = timezone(timedelta(hours=9))
    t0 = datetime(2026, 12, 18, 8, 0, 0, tzinfo=kst)
    t5 = datetime(2026, 12, 18, 8, 5, 0, tzinfo=kst)

    # 1. manual duration_seconds wins over timer elapsed and duration_minutes
    reading = resolve_workout_duration(
        {"duration_seconds": 45, "duration_minutes": 10}, t0, t5
    )
    assert reading.seconds == 45.0
    assert reading.is_manual_seconds is True

    # 2. non-positive / bool / non-finite duration_seconds falls through to timer elapsed
    for bad_seconds in (0, -10, True, "30", float("nan"), float("inf")):
        fallback_timer = resolve_workout_duration(
            {"duration_seconds": bad_seconds, "duration_minutes": 10}, t0, t5
        )
        assert fallback_timer.seconds == 300.0
        assert fallback_timer.is_manual_seconds is False

    # 3. duration_minutes wins when timer elapsed is 0 and no valid duration_seconds
    minutes_reading = resolve_workout_duration(
        {"duration_minutes": 2.5}, t0, t0
    )
    assert minutes_reading.seconds == 150.0
    assert minutes_reading.is_manual_seconds is False

    # 4. zero when none are usable
    empty_reading = resolve_workout_duration({}, t0, t0)
    assert empty_reading.seconds == 0.0
    assert empty_reading.is_manual_seconds is False
    # fractional positive duration_seconds is rounded consistently
    rounded_reading = resolve_workout_duration({"duration_seconds": 30.4}, t0, t0)
    assert rounded_reading.seconds == 30.0
    assert rounded_reading.is_manual_seconds is True


def test_summarize_workout_window_metrics_single_pass_metadata_and_parity() -> None:
    kst = timezone(timedelta(hours=9))
    chest = WorkoutMuscleGroup(id=10, tracker_id=1, name="가슴", color="rose", display_order=0)
    back = WorkoutMuscleGroup(id=20, tracker_id=1, name="등", color="sky", display_order=1)
    muscle_groups = [chest, back]

    bench = ActivityType(
        id=1, tracker_id=1, category="workout", code="custom_bench", name="벤치프레스",
        source_type="custom", color="rose", muscle_group_id=10,
    )
    stretch = ActivityType(
        id=2, tracker_id=1, category="workout", code="custom_stretch", name="스트레칭",
        source_type="custom", color="emerald", muscle_group_id=20,
    )
    walk = ActivityType(
        id=3, tracker_id=1, category="workout", code="custom_walk", name="걷기",
        source_type="custom", color="slate", muscle_group_id=None,
    )
    builtin_bm = ActivityType(
        id=4, tracker_id=1, category="workout", code="benchmark", name="기록 측정",
        source_type="builtin", muscle_group_id=None,
    )
    deleted_group_act = ActivityType(
        id=5, tracker_id=1, category="workout", code="custom_row", name="로우",
        source_type="custom", muscle_group_id=999,
    )

    def _entry(
        entry_id: int,
        at: ActivityType,
        start_iso: str,
        end_iso: str | None,
        details: dict,
        *,
        deleted: bool = False,
    ) -> tuple[Entry, ActivityType]:
        return (
            Entry(
                id=entry_id,
                tracker_id=1,
                activity_type_id=at.id,
                started_at=datetime.fromisoformat(start_iso),
                ended_at=datetime.fromisoformat(end_iso) if end_iso is not None else None,
                details=details,
                deleted_at=datetime(2026, 12, 20, 0, 0, tzinfo=UTC) if deleted else None,
            ),
            at,
        )

    rows = [
        # bench: 2 sets / 1000kg, timer 30m (1800s), non-manual, assigned chest
        _entry(1, bench, "2026-12-18T07:00:00+09:00", "2026-12-18T07:30:00+09:00",
               {"sets": [{"weight_kg": 50, "reps": 10}, {"weight_kg": 50, "reps": 10}]}),
        # bench: custom benchmark entry (is_benchmark: True), 0s, counted in benchmark_count only
        _entry(2, bench, "2026-12-18T08:00:00+09:00", "2026-12-18T08:00:00+09:00",
               {"is_benchmark": True, "metric_value": 100, "unit": "kg"}),
        # bench: strict bool check — is_benchmark=False and is_benchmark=1 are NOT benchmarks
        _entry(3, bench, "2026-12-18T08:10:00+09:00", "2026-12-18T08:10:00+09:00",
               {"is_benchmark": False, "reps": 5}),
        _entry(4, bench, "2026-12-18T08:20:00+09:00", "2026-12-18T08:20:00+09:00",
               {"is_benchmark": 1, "reps": 5}),
        # stretch: manual 45s (overrides 5m timer) + timer 90s => 135s, has_manual_duration_seconds=True
        _entry(5, stretch, "2026-12-19T09:00:00+09:00", "2026-12-19T09:05:00+09:00",
               {"duration_seconds": 45, "duration_minutes": 10}),
        _entry(6, stretch, "2026-12-19T09:10:00+09:00", "2026-12-19T09:11:30+09:00", {}),
        # walk: duration_minutes fallback (2.5m = 150s), invalid duration_seconds => has_manual=False
        _entry(7, walk, "2026-12-19T10:00:00+09:00", "2026-12-19T10:00:00+09:00",
               {"duration_seconds": 0, "duration_minutes": 2.5}),
        # built-in benchmark (in window)
        _entry(8, builtin_bm, "2026-12-19T11:00:00+09:00", "2026-12-19T11:00:00+09:00",
               {"exercise_name": "플랭크", "metric_value": 120, "unit": "초"}),
        # unknown/deleted muscle_group_id => muscle_group_name None
        _entry(9, deleted_group_act, "2026-12-19T12:00:00+09:00", "2026-12-19T12:01:00+09:00", {}),
        # excluded: soft-deleted benchmark, active timer benchmark, out-of-window benchmark
        _entry(10, builtin_bm, "2026-12-19T13:00:00+09:00", "2026-12-19T13:00:00+09:00",
               {"exercise_name": "삭제", "metric_value": 1, "unit": "회"}, deleted=True),
        _entry(11, builtin_bm, "2026-12-19T14:00:00+09:00", None,
               {"exercise_name": "진행중", "metric_value": 1, "unit": "회"}),
        _entry(12, builtin_bm, "2026-12-01T14:00:00+09:00", "2026-12-01T14:00:00+09:00",
               {"exercise_name": "기간외", "metric_value": 1, "unit": "회"}),
    ]

    agg = aggregate_date_range_metrics(rows, date(2026, 12, 14), date(2026, 12, 20), kst)
    metrics = summarize_workout_window_metrics(agg, muscle_groups=muscle_groups)

    assert metrics.muscle_group_names == {10: "가슴", 20: "등"}
    assert metrics.benchmark_count == 2

    bench_m = metrics.activity_metrics[bench.id]
    assert bench_m.activity_type_id == bench.id
    assert bench_m.total_duration_seconds == 1800.0
    assert bench_m.has_manual_duration_seconds is False
    assert bench_m.muscle_group_name == "가슴"

    stretch_m = metrics.activity_metrics[stretch.id]
    assert stretch_m.total_duration_seconds == 135.0
    assert stretch_m.has_manual_duration_seconds is True
    assert stretch_m.muscle_group_name == "등"

    walk_m = metrics.activity_metrics[walk.id]
    assert walk_m.total_duration_seconds == 150.0
    assert walk_m.has_manual_duration_seconds is False
    assert walk_m.muscle_group_name is None

    row_m = metrics.activity_metrics[deleted_group_act.id]
    assert row_m.total_duration_seconds == 60.0
    assert row_m.has_manual_duration_seconds is False
    assert row_m.muscle_group_name is None

    # Verify stats payload round-half-up parity (135s -> 2m, 150s -> 3m)
    by_act = {item.name: item for item in metrics.payload.by_activity_type}
    assert by_act["스트레칭"].total_duration_minutes == 2
    assert by_act["걷기"].total_duration_minutes == 3
    assert by_act["벤치프레스"].total_sets == 4  # 2 from sets + 1 + 1 from non-benchmark reps
    assert by_act["벤치프레스"].total_volume_kg == 1000.0


def test_summarize_workout_window_metrics_merges_colliding_activity_type_ids() -> None:
    kst = timezone(timedelta(hours=9))
    chest = WorkoutMuscleGroup(id=10, tracker_id=1, name="가슴", color="rose", display_order=0)
    variant_a = ActivityType(
        id=0, tracker_id=1, category="workout", code="custom_a", name="종목A",
        source_type="custom", muscle_group_id=10,
    )
    variant_b = ActivityType(
        id=0, tracker_id=1, category="workout", code="custom_b", name="종목B",
        source_type="custom", muscle_group_id=None,
    )
    rows = [
        (
            Entry(
                id=1, tracker_id=1, activity_type_id=0,
                started_at=datetime(2026, 12, 18, 8, 0, tzinfo=kst),
                ended_at=datetime(2026, 12, 18, 8, 1, tzinfo=kst),
                details={},
            ),
            variant_a,
        ),
        (
            Entry(
                id=2, tracker_id=1, activity_type_id=0,
                started_at=datetime(2026, 12, 18, 8, 5, tzinfo=kst),
                ended_at=datetime(2026, 12, 18, 8, 5, tzinfo=kst),
                details={"duration_seconds": 30},
            ),
            variant_b,
        ),
    ]
    agg = aggregate_date_range_metrics(rows, date(2026, 12, 18), date(2026, 12, 18), kst)
    metrics = summarize_workout_window_metrics(agg, muscle_groups=[chest])

    merged = metrics.activity_metrics[0]
    assert merged.total_duration_seconds == 90.0
    assert merged.has_manual_duration_seconds is True
    assert merged.muscle_group_name == "가슴"


def test_workout_window_metrics_matches_stats_and_ai_copy_endpoints(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    groups_by_name = {
        g["name"]: g for g in client.get(f"/api/trackers/{tracker_id}/muscle-groups").json()
    }
    chest_id = groups_by_name["가슴"]["id"]
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{activity_map['custom_bench']}",
            json={"muscle_group_id": chest_id},
        ).status_code
        == 200
    )
    stretch_id = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "종아리 늘리기",
            "color": "teal",
            "supports_timer": False,
            "standalone": True,
            "template_fields": {"duration_seconds": True, "side": True, "memo": True},
        },
    ).json()["id"]

    for payload in (
        {
            "activity_type_id": activity_map["custom_bench"],
            "started_at": "2026-12-18T07:00:00+09:00",
            "ended_at": "2026-12-18T07:30:00+09:00",
            "details": {"sets": [{"weight_kg": 60, "reps": 10}]},
        },
        {
            "activity_type_id": stretch_id,
            "started_at": "2026-12-18T08:00:00+09:00",
            "ended_at": "2026-12-18T08:00:00+09:00",
            "details": {"side": "좌", "duration_seconds": 30},
        },
        {
            "activity_type_id": activity_map["benchmark"],
            "started_at": "2026-12-19T09:00:00+09:00",
            "ended_at": "2026-12-19T09:00:00+09:00",
            "details": {"exercise_name": "푸시업", "metric_value": 30, "unit": "회"},
        },
    ):
        assert client.post(f"/api/trackers/{tracker_id}/entries", json=payload).status_code == 201

    tz = resolve_tz(540, "Asia/Seoul")
    start_d, end_d = date(2026, 12, 14), date(2026, 12, 20)
    win_start, win_end = utc_window_for_local_dates(start_d, end_d, tz)
    rows = fetch_completed_entries(db_session, tracker_id, win_start, win_end)
    muscle_groups = _fetch_workout_muscle_groups(db_session, tracker_id)
    agg = aggregate_date_range_metrics(rows, start_d, end_d, tz)
    metrics = summarize_workout_window_metrics(agg, muscle_groups=muscle_groups)

    stats_body = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": start_d.isoformat(), "end_date": end_d.isoformat(), "time_zone": "Asia/Seoul"},
    ).json()["workout"]
    ai_md = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "last_7d", "now_iso": "2026-12-20T21:00:00+09:00", "time_zone": "Asia/Seoul"},
    ).json()["markdown"]

    assert metrics.payload.kpi.model_dump() == stats_body["kpi"]
    assert metrics.payload.model_dump()["by_activity_type"] == stats_body["by_activity_type"]
    assert metrics.payload.model_dump()["by_muscle_group"] == stats_body["by_muscle_group"]
    assert metrics.benchmark_count == 1
    assert "- 기록 측정: 1건" in ai_md
    assert metrics.activity_metrics[stretch_id].has_manual_duration_seconds is True
    assert metrics.activity_metrics[stretch_id].total_duration_seconds == 30.0
    assert "- 종아리 늘리기: 1회 · 30초" in ai_md
    assert metrics.activity_metrics[activity_map["custom_bench"]].muscle_group_name == "가슴"
    assert "- 벤치프레스 [가슴]: 1회 · 1세트 · 총 600kg · 30분" in ai_md


def test_ai_copy_dispatch_table_covers_all_categories_and_fallback() -> None:
    from app.stats import ai_copy

    assert set(ai_copy._CATEGORY_AI_COPY_BUILDERS.keys()) == {
        "babycare",
        "workout",
        "diet",
        "general",
    }

    kst = timezone(timedelta(hours=9))
    window = ai_copy.AiCopyWindow(
        start_local=datetime(2026, 12, 20, 0, 0, tzinfo=kst),
        end_local=datetime(2026, 12, 20, 23, 59, tzinfo=kst),
        start_label="2026-12-20 00:00",
        end_label="2026-12-20 23:59",
    )

    babycare_md = ai_copy.build_ai_copy_markdown(
        "현이", date(2026, 6, 20), [], window, category="babycare"
    )
    assert babycare_md.startswith("# 현이 일과 (생후 ")
    assert "- 총 분유량: 0ml (0회)" in babycare_md
    assert "- 기록된 일과가 없습니다." in babycare_md

    workout_md = ai_copy.build_ai_copy_markdown(
        "운동", None, [], window, category="workout"
    )
    assert workout_md.startswith("# 운동 운동 일지\n")
    assert "- 운동 일수: 0일 (주 0.0회)" in workout_md
    assert "- 기록된 운동이 없습니다." in workout_md

    diet_md = ai_copy.build_ai_copy_markdown(
        "식단", None, [], window, category="diet"
    )
    assert diet_md.startswith("# 식단 식단/수면 일지\n")
    assert "- 식사·간식: 총 0건" in diet_md
    assert "- 기록된 식단·수면 내역이 없습니다." in diet_md

    general_md = ai_copy.build_ai_copy_markdown(
        "일상", None, [], window, category="general"
    )
    assert general_md.startswith("# 일상 기록\n")
    assert "- 총 기록: 0건 · 활동 일수: 0일" in general_md
    assert "- 기록된 내용이 없습니다." in general_md

    fallback_md = ai_copy.build_ai_copy_markdown(
        "기타", None, [], window, category="exercise"
    )
    assert fallback_md.startswith("# 기타 일과\n")
    assert "- 총 기록: 0건" in fallback_md
    assert "- 기록된 일과가 없습니다." in fallback_md


def test_workout_summary_excluded_detail_keys_single_source_and_frontend_parity() -> None:
    import re
    from pathlib import Path

    from app.activity_types import (
        WORKOUT_BENCHMARK_DETAIL_KEYS,
        WORKOUT_SUMMARY_EXCLUDED_DETAIL_KEYS,
        WORKOUT_TEMPLATE_DETAIL_KEYS,
    )
    from app.stats import ai_copy

    assert WORKOUT_SUMMARY_EXCLUDED_DETAIL_KEYS == frozenset(
        (*WORKOUT_TEMPLATE_DETAIL_KEYS, *WORKOUT_BENCHMARK_DETAIL_KEYS)
    )
    assert set(WORKOUT_SUMMARY_EXCLUDED_DETAIL_KEYS) == {
        "sets",
        "reps",
        "duration_seconds",
        "side",
        "is_benchmark",
        "metric_value",
        "unit",
    }

    kst = timezone(timedelta(hours=9))
    window = ai_copy.AiCopyWindow(
        start_local=datetime(2026, 12, 20, 0, 0, tzinfo=kst),
        end_local=datetime(2026, 12, 20, 23, 59, tzinfo=kst),
        start_label="2026-12-20 00:00",
        end_label="2026-12-20 23:59",
    )
    act = ActivityType(
        id=99, tracker_id=1, category="workout", code="custom_hold", name="버티기",
        source_type="custom",
    )
    entry = Entry(
        id=99,
        tracker_id=1,
        activity_type_id=99,
        started_at=datetime(2026, 12, 20, 9, 0, tzinfo=kst),
        ended_at=datetime(2026, 12, 20, 9, 2, tzinfo=kst),
        details={
            "note": "메모값",
            "side": "좌",
            "duration_seconds": 45,
            "reps": 3,
            "metric_value": 999,
            "unit": "회",
            "is_benchmark": False,
        },
    )
    md = ai_copy.build_ai_copy_markdown(
        "운동", None, [(entry, act)], window, category="workout"
    )
    assert "- 09:00 ~ 09:02 버티기 (45초, 3회, 메모값, 좌측)" in md
    assert "999" not in md
    assert "False" not in md

    frontend_path = (
        Path(__file__).resolve().parents[2]
        / "frontend"
        / "src"
        / "components"
        / "WorkoutStatsSection.tsx"
    )
    source = frontend_path.read_text(encoding="utf-8")
    match = re.search(
        r"const KNOWN_SUMMARY_DETAIL_KEYS = new Set\(\[(.*?)\]\)",
        source,
        re.DOTALL,
    )
    assert match is not None
    frontend_keys = set(re.findall(r"""['"]([^'"]+)['"]""", match.group(1)))
    assert WORKOUT_SUMMARY_EXCLUDED_DETAIL_KEYS <= frontend_keys


def test_workout_ai_copy_formats_single_pass_metrics_without_legacy_wrappers() -> None:
    from app.stats import ai_copy, workout

    assert not hasattr(workout, "extract_workout_duration_seconds")
    assert not hasattr(workout, "summarize_workout_window")

    kst = timezone(timedelta(hours=9))
    window = ai_copy.AiCopyWindow(
        start_local=datetime(2026, 12, 20, 0, 0, tzinfo=kst),
        end_local=datetime(2026, 12, 20, 23, 59, tzinfo=kst),
        start_label="2026-12-20 00:00",
        end_label="2026-12-20 23:59",
    )
    chest = WorkoutMuscleGroup(id=10, tracker_id=1, name="가슴", color="rose", display_order=0)
    bench = ActivityType(
        id=1, tracker_id=1, category="workout", code="custom_bench", name="벤치프레스",
        source_type="custom", muscle_group_id=10,
    )
    stretch = ActivityType(
        id=2, tracker_id=1, category="workout", code="custom_stretch", name="스트레칭",
        source_type="custom", muscle_group_id=None,
    )
    bm = ActivityType(
        id=3, tracker_id=1, category="workout", code="benchmark", name="기록 측정",
        source_type="builtin", muscle_group_id=None,
    )
    rows = [
        (
            Entry(
                id=1, tracker_id=1, activity_type_id=1,
                started_at=datetime(2026, 12, 20, 8, 0, tzinfo=kst),
                ended_at=datetime(2026, 12, 20, 8, 20, tzinfo=kst),
                details={"sets": [{"weight_kg": 60, "reps": 10}]},
            ),
            bench,
        ),
        (
            Entry(
                id=2, tracker_id=1, activity_type_id=1,
                started_at=datetime(2026, 12, 20, 8, 25, tzinfo=kst),
                ended_at=datetime(2026, 12, 20, 8, 25, tzinfo=kst),
                details={"is_benchmark": True, "metric_value": 100, "unit": "kg"},
            ),
            bench,
        ),
        (
            Entry(
                id=3, tracker_id=1, activity_type_id=2,
                started_at=datetime(2026, 12, 20, 9, 0, tzinfo=kst),
                ended_at=datetime(2026, 12, 20, 9, 5, tzinfo=kst),
                details={"duration_seconds": 45, "duration_minutes": 10},
            ),
            stretch,
        ),
        (
            Entry(
                id=4, tracker_id=1, activity_type_id=3,
                started_at=datetime(2026, 12, 20, 10, 0, tzinfo=kst),
                ended_at=datetime(2026, 12, 20, 10, 0, tzinfo=kst),
                details={"exercise_name": "푸시업", "metric_value": 30, "unit": "회"},
            ),
            bm,
        ),
    ]
    md = ai_copy.build_ai_copy_markdown(
        "내 운동", None, rows, window, category="workout", muscle_groups=[chest]
    )
    assert "- 부위별 세트: 가슴 1세트 (총 600kg)" in md
    assert "- 벤치프레스 [가슴]: 2회 · 1세트 · 총 600kg · 20분" in md
    assert "- 스트레칭: 1회 · 45초" in md
    assert "- 기록 측정: 2건" in md
