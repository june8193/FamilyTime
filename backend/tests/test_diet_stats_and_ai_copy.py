from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.test_stats_api import _login_as, _make_member


def _setup_diet_tracker(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], object, object, object]:
    owner = _make_member(db_session, "dieter@family.org", "준")
    viewer = _make_member(db_session, "viewer@family.org", "가족")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    tracker_res = client.post(
        "/api/trackers",
        json={"category": "diet", "name": "내 식단"},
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

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, viewer, outsider


def _post_entry(
    client: TestClient,
    tracker_id: int,
    activity_type_id: int,
    started_at: str,
    details: dict[str, object] | None = None,
    memo: str | None = None,
    ended_at: str | None = None,
) -> int:
    payload: dict[str, object] = {
        "activity_type_id": activity_type_id,
        "started_at": started_at,
        "details": details or {},
    }
    if ended_at is not None:
        payload["ended_at"] = ended_at
    if memo is not None:
        payload["memo"] = memo
    res = client.post(f"/api/trackers/{tracker_id}/entries", json=payload)
    assert res.status_code == 201
    return int(res.json()["id"])


def test_diet_stats_aggregates_alcohol_days_6_months_and_daily_metrics(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, viewer, outsider = _setup_diet_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Outside 6-month window (2026-06-15) -> must be excluded from monthly_alcohol
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-06-15T20:00:00+09:00",
        {"drink_type": "와인", "amount": "1잔"},
    )
    # After end_date (2026-12-22) -> must be excluded when end_date=2026-12-20
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-22T20:00:00+09:00",
        {"drink_type": "맥주", "amount": "1캔"},
    )

    # 2026-07 (6th month back from 2026-12): 1 drinking day, 1 entry
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-07-10T19:00:00+09:00",
        {"drink_type": "맥주", "amount": "500ml"},
    )
    # 2026-10: 2 drinking days, 3 entries
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-10-03T19:00:00+09:00",
        {"drink_type": "소주", "amount": "1병"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-10-03T22:00:00+09:00",
        {"drink_type": "맥주", "amount": "1잔"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-10-18T20:00:00+09:00",
        {"drink_type": "와인", "amount": "2잔"},
    )
    # Earlier in 2026-12 (outside 7d range 12-14~12-20, inside this_month): 12-05
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-05T21:00:00+09:00",
        {"drink_type": "소주", "amount": "1병"},
    )

    # Within 7d range (2026-12-14 Mon ~ 2026-12-20 Sun)
    # 12-15: meal (아침, 450kcal) + alcohol (맥주, 200kcal)
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-15T08:30:00+09:00",
        {"meal_type": "아침", "menu": "오트밀", "calories_kcal": 450},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-15T19:30:00+09:00",
        {"drink_type": "맥주", "amount": "1캔", "calories_kcal": 200},
    )

    # 12-18: meal (점심, no calories) + snack (no calories)
    #        + 2 alcohol entries on the SAME day -> 1 drinking day, 2 entries!
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-18T12:30:00+09:00",
        {"meal_type": "점심", "menu": "비빔밥"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["snack"],
        "2026-12-18T15:30:00+09:00",
        {"menu": "아몬드"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-18T19:00:00+09:00",
        {"drink_type": "소주", "amount": "1병"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-18T22:00:00+09:00",
        {"amount": "하이볼 1잔"},
    )

    # 12-20: meal (저녁, 650kcal) + snack (150kcal)
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-20T18:30:00+09:00",
        {"meal_type": "저녁", "menu": "연어 샐러드", "calories_kcal": 650},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["snack"],
        "2026-12-20T21:00:00+09:00",
        {"menu": "요거트", "calories_kcal": 150},
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 7, "end_date": "2026-12-20", "tz_offset_minutes": 540},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["category"] == "diet"
    assert body["start_date"] == "2026-12-14"
    assert body["end_date"] == "2026-12-20"
    assert body["days"] == 7

    diet = body["diet"]
    kpi = diet["kpi"]
    assert kpi["active_days"] == 3
    assert kpi["total_meals"] == 3
    assert kpi["total_snacks"] == 2
    assert kpi["total_calories_kcal"] == 1450
    assert kpi["calorie_recorded_days"] == 2
    assert kpi["avg_recorded_day_calories_kcal"] == 725
    assert kpi["alcohol_days"] == 2
    assert kpi["alcohol_count"] == 3
    assert kpi["this_week_alcohol_days"] == 2
    assert kpi["this_week_alcohol_count"] == 3
    assert kpi["this_month_alcohol_days"] == 3
    assert kpi["this_month_alcohol_count"] == 4

    # 6-month trend: 2026-07 .. 2026-12
    monthly = diet["monthly_alcohol"]
    assert len(monthly) == 6
    assert [m["month"] for m in monthly] == [
        "2026-07",
        "2026-08",
        "2026-09",
        "2026-10",
        "2026-11",
        "2026-12",
    ]
    monthly_by_key = {m["month"]: m for m in monthly}
    assert monthly_by_key["2026-07"]["alcohol_days"] == 1
    assert monthly_by_key["2026-07"]["alcohol_count"] == 1
    assert monthly_by_key["2026-08"]["alcohol_days"] == 0
    assert monthly_by_key["2026-10"]["alcohol_days"] == 2
    assert monthly_by_key["2026-10"]["alcohol_count"] == 3
    assert monthly_by_key["2026-12"]["alcohol_days"] == 3
    assert monthly_by_key["2026-12"]["alcohol_count"] == 4

    # Weekly in range
    assert len(diet["weekly"]) == 1
    assert diet["weekly"][0]["alcohol_days"] == 2
    assert diet["weekly"][0]["alcohol_count"] == 3

    # Daily in range
    daily_by_date = {d["date"]: d for d in diet["daily"]}
    assert daily_by_date["2026-12-15"]["meal_count"] == 1
    assert daily_by_date["2026-12-15"]["calories_kcal"] == 650
    assert daily_by_date["2026-12-15"]["has_calories"] is True
    assert daily_by_date["2026-12-15"]["alcohol_day"] is True
    assert daily_by_date["2026-12-15"]["alcohol_count"] == 1

    assert daily_by_date["2026-12-18"]["has_calories"] is False
    assert daily_by_date["2026-12-18"]["calories_kcal"] == 0
    assert daily_by_date["2026-12-18"]["alcohol_day"] is True
    assert daily_by_date["2026-12-18"]["alcohol_count"] == 2

    # Meal types in range (drink_types removed)
    meal_types = {m["meal_type"]: m for m in diet["meal_types"]}
    assert meal_types["아침"]["count"] == 1
    assert meal_types["점심"]["count"] == 1
    assert meal_types["저녁"]["count"] == 1
    assert "drink_types" not in diet

    # RBAC: viewer allowed, outsider forbidden
    _login_as(client, db_session, viewer)
    assert (
        client.get(
            f"/api/trackers/{tracker_id}/stats",
            params={"days": 7, "end_date": "2026-12-20"},
        ).status_code
        == 200
    )
    _login_as(client, db_session, outsider)
    assert (
        client.get(
            f"/api/trackers/{tracker_id}/stats",
            params={"days": 7, "end_date": "2026-12-20"},
        ).status_code
        == 404
    )


def test_diet_ai_copy_formats_summary_alcohol_days_optional_calories_and_timeline(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_diet_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Earlier in the same month (12-04) and earlier in the same week (12-16)
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-04T20:00:00+09:00",
        {"drink_type": "와인", "amount": "1잔"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-16T20:00:00+09:00",
        {"drink_type": "소주", "amount": "1병"},
    )

    # Today (2026-12-20): meal (no calories), snack (no calories)
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-20T08:30:00+09:00",
        {"meal_type": "아침", "menu": "토스트"},
        memo="가볍게",
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["snack"],
        "2026-12-20T15:00:00+09:00",
        {"menu": "바나나"},
    )

    # 1) When no calories are recorded in window, calorie line is omitted
    res_no_cal = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "today",
            "now_iso": "2026-12-20T22:00:00+09:00",
            "tz_offset_minutes": 540,
        },
    )
    assert res_no_cal.status_code == 200
    md_no_cal = res_no_cal.json()["markdown"]
    assert "# 내 식단 식단/수면 일지" in md_no_cal
    assert "- 식사·간식: 총 2건 (식사 1건 · 간식 1건)" in md_no_cal
    assert "수분" not in md_no_cal
    assert "칼로리" not in md_no_cal
    assert "- 음주: 기간 내 0일 (0건) | 이번 주 1일 · 이번 달 2일" in md_no_cal
    assert "- 총 수면시간: 0분 (밤잠 0분 / 낮잠 0분)" in md_no_cal
    assert "- 08:30 식사 (아침, 토스트) — 가볍게" in md_no_cal
    assert "- 15:00 간식 (바나나)" in md_no_cal

    # 2) Add calories + alcohol on 12-20 and check last_7d
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-20T18:30:00+09:00",
        {"meal_type": "저녁", "menu": "닭가슴살 샐러드", "calories_kcal": 480},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-20T20:30:00+09:00",
        {"drink_type": "맥주", "amount": "500ml", "calories_kcal": 220},
    )
    res_with_cal = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-20T22:00:00+09:00",
            "tz_offset_minutes": 540,
        },
    )
    assert res_with_cal.status_code == 200
    md_with_cal = res_with_cal.json()["markdown"]
    assert "- 칼로리: 총 700kcal (기록 1일 · 일평균 700kcal)" in md_with_cal
    assert "- 음주: 기간 내 2일 (2건) | 이번 주 2일 · 이번 달 3일" in md_with_cal
    assert "- 주종:" not in md_with_cal
    assert "- 18:30 식사 (저녁, 닭가슴살 샐러드, 480kcal)" in md_with_cal
    assert "- 20:30 음주 (맥주, 500ml, 220kcal)" in md_with_cal

    # 3) Empty window message
    res_empty = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "today",
            "now_iso": "2026-12-25T12:00:00+09:00",
            "tz_offset_minutes": 540,
        },
    )
    assert res_empty.status_code == 200
    assert "- 총 수면시간: 0분 (밤잠 0분 / 낮잠 0분)" in res_empty.json()["markdown"]
    assert "- 기록된 식단·수면 내역이 없습니다." in res_empty.json()["markdown"]

    # 4) Active timer on diet tracker is included in summary and timeline without changing totals
    fasting_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "단식", "supports_timer": True},
    )
    assert fasting_res.status_code == 201
    fasting_id = fasting_res.json()["id"]
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": fasting_id,
                "started_at": "2026-12-20T21:00:00+09:00",
                "memo": "야간 단식",
            },
        ).status_code
        == 201
    )
    res_active = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-20T22:00:00+09:00",
            "tz_offset_minutes": 540,
        },
    )
    assert res_active.status_code == 200
    md_active = res_active.json()["markdown"]
    assert "- 식사·간식: 총 3건 (식사 2건 · 간식 1건)" in md_active
    assert "- 칼로리: 총 700kcal (기록 1일 · 일평균 700kcal)" in md_active
    assert "- 진행 중: 단식 (21:00~, 1시간 경과)" in md_active
    assert "- 21:00 ~ 진행 중 단식 (1시간 경과) — 야간 단식" in md_active


def test_diet_stats_calendar_returns_daily_entries_for_week_and_month(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, viewer, _outsider = _setup_diet_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # 2026-12-05 (same month, outside week 12-14..12-20)
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-05T12:00:00+09:00",
        {"meal_type": "점심", "menu": "김치찌개"},
        memo="외식",
    )
    # 2026-12-15 (inside week): meal + alcohol
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-15T08:30:00+09:00",
        {"meal_type": "아침", "menu": "오트밀", "calories_kcal": 450},
        memo="단백질 추가",
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-15T20:00:00+09:00",
        {"drink_type": "맥주", "amount": "500ml"},
    )

    # Weekly range (Mon 2026-12-14 ~ Sun 2026-12-20)
    _login_as(client, db_session, viewer)
    week_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={
            "start_date": "2026-12-14",
            "end_date": "2026-12-20",
            "days": 7,
            "tz_offset_minutes": 540,
        },
    )
    assert week_res.status_code == 200
    week_diet = week_res.json()["diet"]
    assert len(week_diet["daily"]) == 7

    by_date = {d["date"]: d for d in week_diet["daily"]}
    assert by_date["2026-12-14"]["entries"] == []

    day_15 = by_date["2026-12-15"]
    assert day_15["meal_count"] == 1
    assert day_15["alcohol_count"] == 1
    assert day_15["alcohol_day"] is True
    assert [e["code"] for e in day_15["entries"]] == ["meal", "alcohol"]
    assert day_15["entries"][0]["name"] == "식사"
    assert day_15["entries"][0]["details"]["menu"] == "오트밀"
    assert day_15["entries"][0]["memo"] == "단백질 추가"
    assert day_15["entries"][1]["details"]["drink_type"] == ["맥주"]
    assert day_15["entries"][1]["memo"] is None

    # Monthly range (2026-12-01 ~ 2026-12-31)
    month_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={
            "start_date": "2026-12-01",
            "end_date": "2026-12-31",
            "days": 31,
            "tz_offset_minutes": 540,
        },
    )
    assert month_res.status_code == 200
    month_daily = {d["date"]: d for d in month_res.json()["diet"]["daily"]}
    assert len(month_daily) == 31
    assert len(month_daily["2026-12-05"]["entries"]) == 1
    assert month_daily["2026-12-05"]["entries"][0]["memo"] == "외식"
    assert len(month_daily["2026-12-15"]["entries"]) == 2


def test_diet_stats_aggregates_midnight_split_sleep_matching_babycare(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_diet_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Also create a babycare tracker with identical sleep intervals to verify parity
    baby_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "아기 육아", "birth_date": "2026-01-01"},
    )
    assert baby_res.status_code == 201
    baby_id = baby_res.json()["id"]
    baby_sleep_id = next(
        at["id"] for at in client.get(f"/api/trackers/{baby_id}").json()["activity_types"] if at["code"] == "sleep"
    )

    sleep_intervals = [
        # Crosses window start boundary (12-13 22:00 ~ 12-14 06:00 -> clamped to 12-14 00:00~06:00 = 360m)
        ("2026-12-13T22:00:00+09:00", "2026-12-14T06:00:00+09:00", "밤잠", "숙면"),
        # Overnight inside window (12-14 23:00 ~ 12-15 06:30 -> 60m on 12-14, 390m on 12-15)
        ("2026-12-14T23:00:00+09:00", "2026-12-15T06:30:00+09:00", "밤잠", "새벽 기상"),
        # Nap inside window (12-15 13:00 ~ 12-15 14:30 -> 90m)
        ("2026-12-15T13:00:00+09:00", "2026-12-15T14:30:00+09:00", "낮잠", "점심 낮잠"),
        # Crosses window end boundary (12-20 23:00 ~ 12-21 07:00 -> clamped to 12-20 23:00~24:00 = 60m)
        ("2026-12-20T23:00:00+09:00", "2026-12-21T07:00:00+09:00", "밤잠", "주말 밤잠"),
    ]
    for start, end, sleep_type, memo in sleep_intervals:
        _post_entry(
            client,
            tracker_id,
            activity_map["sleep"],
            start,
            {"sleep_type": sleep_type},
            memo=memo,
            ended_at=end,
        )
        _post_entry(
            client,
            baby_id,
            baby_sleep_id,
            start,
            {"sleep_type": sleep_type},
            memo=memo,
            ended_at=end,
        )

    # Meal on 12-15 only (12-14 and 12-20 are sleep-only days)
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-15T08:00:00+09:00",
        {"meal_type": "아침", "menu": "계란"},
    )

    # Soft-deleted sleep must be excluded
    deleted_id = _post_entry(
        client,
        tracker_id,
        activity_map["sleep"],
        "2026-12-16T14:00:00+09:00",
        {"sleep_type": "낮잠"},
        ended_at="2026-12-16T15:00:00+09:00",
    )
    assert client.delete(f"/api/trackers/{tracker_id}/entries/{deleted_id}").status_code == 200

    # Running sleep active timer must be excluded from completed stats
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-17T22:00:00+09:00",
                "details": {"sleep_type": "밤잠"},
            },
        ).status_code
        == 201
    )

    params = {
        "start_date": "2026-12-14",
        "end_date": "2026-12-20",
        "days": 7,
        "tz_offset_minutes": 540,
    }
    diet_res = client.get(f"/api/trackers/{tracker_id}/stats", params=params)
    baby_res = client.get(f"/api/trackers/{baby_id}/stats", params=params)
    assert diet_res.status_code == 200
    assert baby_res.status_code == 200

    diet = diet_res.json()["diet"]
    baby = baby_res.json()

    # Sleep-only days do not inflate meal/snack/alcohol active_days
    assert diet["kpi"]["active_days"] == 1
    assert diet["kpi"]["total_meals"] == 1

    # Totals & averages match babycare
    assert diet["kpi"]["total_night_sleep_minutes"] == 870
    assert diet["kpi"]["total_nap_sleep_minutes"] == 90
    assert diet["kpi"]["total_sleep_minutes"] == 960
    assert diet["kpi"]["sleep_days"] == 3
    assert diet["kpi"]["avg_daily_sleep_minutes"] == baby["kpi"]["avg_daily_sleep_minutes"]
    assert diet["kpi"]["avg_night_sleep_minutes"] == baby["kpi"]["avg_night_sleep_minutes"]
    assert diet["kpi"]["avg_nap_sleep_minutes"] == baby["kpi"]["avg_nap_sleep_minutes"]
    assert diet["kpi"]["avg_night_bedtime"] == baby["kpi"]["avg_night_bedtime"]
    assert diet["kpi"]["avg_night_waketime"] == baby["kpi"]["avg_night_waketime"]
    assert diet["kpi"]["avg_night_bedtime"] == "23:00"
    assert diet["kpi"]["avg_night_waketime"] == "06:15"

    # Per-day parity with babycare
    diet_by_date = {d["date"]: d for d in diet["daily"]}
    baby_by_date = {d["date"]: d for d in baby["daily"]}
    for d_key in baby_by_date:
        assert diet_by_date[d_key]["night_sleep_minutes"] == baby_by_date[d_key]["night_sleep_minutes"]
        assert diet_by_date[d_key]["nap_sleep_minutes"] == baby_by_date[d_key]["nap_sleep_minutes"]

    # Check midnight-split segments on 12-14 and 12-15
    assert diet_by_date["2026-12-14"]["night_sleep_minutes"] == 420
    assert diet_by_date["2026-12-14"]["nap_sleep_minutes"] == 0
    assert diet_by_date["2026-12-14"]["sleep_segments"] == [
        {
            "sleep_type": "밤잠",
            "name": "수면",
            "start_minute": 0,
            "end_minute": 360,
            "duration_minutes": 360,
            "memo": "숙면",
        },
        {
            "sleep_type": "밤잠",
            "name": "수면",
            "start_minute": 1380,
            "end_minute": 1440,
            "duration_minutes": 60,
            "memo": "새벽 기상",
        },
    ]

    assert diet_by_date["2026-12-15"]["night_sleep_minutes"] == 390
    assert diet_by_date["2026-12-15"]["nap_sleep_minutes"] == 90
    assert diet_by_date["2026-12-15"]["sleep_segments"] == [
        {
            "sleep_type": "밤잠",
            "name": "수면",
            "start_minute": 0,
            "end_minute": 390,
            "duration_minutes": 390,
            "memo": "새벽 기상",
        },
        {
            "sleep_type": "낮잠",
            "name": "수면",
            "start_minute": 780,
            "end_minute": 870,
            "duration_minutes": 90,
            "memo": "점심 낮잠",
        },
    ]
    assert diet_by_date["2026-12-16"]["sleep_segments"] == []
    assert diet_by_date["2026-12-17"]["sleep_segments"] == []
    assert diet_by_date["2026-12-20"]["sleep_segments"] == [
        {
            "sleep_type": "밤잠",
            "name": "수면",
            "start_minute": 1380,
            "end_minute": 1440,
            "duration_minutes": 60,
            "memo": "주말 밤잠",
        },
    ]


def test_diet_ai_copy_integrates_midnight_split_sleep_timeline_and_active_sleep_timer(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_diet_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Sleep starting before window (2026-12-18 22:00 ~ 2026-12-19 05:30 -> 330m on 12-19)
    _post_entry(
        client,
        tracker_id,
        activity_map["sleep"],
        "2026-12-18T22:00:00+09:00",
        {"sleep_type": "밤잠"},
        ended_at="2026-12-19T05:30:00+09:00",
    )
    # Overnight sleep (2026-12-19 23:00 ~ 2026-12-20 06:30 -> 60m on 12-19, 390m on 12-20)
    _post_entry(
        client,
        tracker_id,
        activity_map["sleep"],
        "2026-12-19T23:00:00+09:00",
        {"sleep_type": "밤잠"},
        memo="숙면",
        ended_at="2026-12-20T06:30:00+09:00",
    )
    # Nap on 12-20 (13:00 ~ 13:45 -> 45m)
    _post_entry(
        client,
        tracker_id,
        activity_map["sleep"],
        "2026-12-20T13:00:00+09:00",
        {"sleep_type": "낮잠"},
        ended_at="2026-12-20T13:45:00+09:00",
    )
    # Soft-deleted sleep on 12-20 (must be excluded)
    deleted_sleep_id = _post_entry(
        client,
        tracker_id,
        activity_map["sleep"],
        "2026-12-20T16:00:00+09:00",
        {"sleep_type": "낮잠"},
        ended_at="2026-12-20T17:00:00+09:00",
    )
    assert client.delete(f"/api/trackers/{tracker_id}/entries/{deleted_sleep_id}").status_code == 200

    # Meal, snack, alcohol on 12-20 interleaved with sleep
    _post_entry(
        client,
        tracker_id,
        activity_map["meal"],
        "2026-12-20T08:00:00+09:00",
        {"meal_type": "아침", "menu": "오트밀"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["snack"],
        "2026-12-20T15:00:00+09:00",
        {"menu": "요거트"},
    )
    _post_entry(
        client,
        tracker_id,
        activity_map["alcohol"],
        "2026-12-20T19:30:00+09:00",
        {"drink_type": "맥주", "amount": "1캔"},
    )

    # 1) Sleep-only day (12-19) in custom range must not emit empty notice
    res_sleep_only = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "custom",
            "start_date": "2026-12-19",
            "end_date": "2026-12-19",
            "tz_offset_minutes": 540,
        },
    )
    assert res_sleep_only.status_code == 200
    md_sleep_only = res_sleep_only.json()["markdown"]
    assert "# 내 식단 식단/수면 일지" in md_sleep_only
    assert "- 총 수면시간: 6시간 30분 (밤잠 6시간 30분 / 낮잠 0분)" in md_sleep_only
    assert "기록된 식단·수면 내역이 없습니다." not in md_sleep_only
    assert (
        "## 2026-12-19\n"
        "- 00:00 ~ 05:30 수면 (밤잠, 5시간 30분)\n"
        "- 23:00 ~ 24:00 수면 (밤잠, 1시간) — 숙면"
    ) in md_sleep_only

    # 2) Start ongoing overnight sleep active timer (2026-12-20 21:30 ~ ongoing)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-20T21:30:00+09:00",
                "details": {"sleep_type": "밤잠"},
                "memo": "밤수면 중",
            },
        ).status_code
        == 201
    )

    # 3) last_7d ending 2026-12-21 06:30: completed total excludes active timer (900m night + 45m nap = 945m = 15h 45m)
    res_7d = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "last_7d",
            "now_iso": "2026-12-21T06:30:00+09:00",
            "tz_offset_minutes": 540,
        },
    )
    assert res_7d.status_code == 200
    md_7d = res_7d.json()["markdown"]
    assert "- 총 수면시간: 15시간 45분 (밤잠 15시간 / 낮잠 45분)" in md_7d
    assert "- 진행 중: 수면 (밤잠, 21:30~, 9시간 경과)" in md_7d
    assert "## 2026-12-18\n- 22:00 ~ 24:00 수면 (밤잠, 2시간)" in md_7d
    assert (
        "## 2026-12-20\n"
        "- 00:00 ~ 06:30 수면 (밤잠, 6시간 30분) — 숙면\n"
        "- 08:00 식사 (아침, 오트밀)\n"
        "- 13:00 ~ 13:45 수면 (낮잠, 45분)\n"
        "- 15:00 간식 (요거트)\n"
        "- 19:30 음주 (맥주, 1캔)\n"
        "- 21:30 ~ 24:00 수면 (밤잠, 2시간 30분) — 밤수면 중"
    ) in md_7d
    assert (
        "## 2026-12-21\n"
        "- 00:00 ~ 진행 중 수면 (밤잠, 6시간 30분 경과) — 밤수면 중"
    ) in md_7d
    assert "16:00 ~ 17:00" not in md_7d

    # 4) today preset shows only today's split segment of the overnight active timer
    res_today = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "today",
            "now_iso": "2026-12-21T06:30:00+09:00",
            "tz_offset_minutes": 540,
        },
    )
    assert res_today.status_code == 200
    md_today = res_today.json()["markdown"]
    assert "- 총 수면시간: 0분 (밤잠 0분 / 낮잠 0분)" in md_today
    assert "- 진행 중: 수면 (밤잠, 21:30~, 9시간 경과)" in md_today
    assert "## 2026-12-20" not in md_today
    assert (
        "## 2026-12-21\n"
        "- 00:00 ~ 진행 중 수면 (밤잠, 6시간 30분 경과) — 밤수면 중"
    ) in md_today
    assert "기록된 식단·수면 내역이 없습니다." not in md_today

    # 5) Non-overlapping past custom range excludes the active timer
    res_past = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "custom",
            "start_date": "2026-12-14",
            "end_date": "2026-12-15",
            "now_iso": "2026-12-21T06:30:00+09:00",
            "tz_offset_minutes": 540,
        },
    )
    assert res_past.status_code == 200
    md_past = res_past.json()["markdown"]
    assert "진행 중" not in md_past
    assert "- 기록된 식단·수면 내역이 없습니다." in md_past
