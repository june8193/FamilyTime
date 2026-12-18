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


def _setup_tracker_with_roles(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], Member, Member, Member]:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    viewer = _make_member(db_session, "aunt@family.org", "고모")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    sub_res = client.post("/api/subjects", json={"name": "장현", "birth_date": "2026-08-19"})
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
            json={"member_id": viewer.id, "role": "Viewer"},
        ).status_code
        == 201
    )

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, viewer, outsider


def test_midnight_split_and_excludes_active_timer_and_soft_deleted(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # KST (+09:00): 2026-12-15 21:30 ~ 2026-12-16 06:30 (night sleep: 150m on 12-15, 390m on 12-16)
    res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-15T21:30:00+09:00",
            "ended_at": "2026-12-16T06:30:00+09:00",
            "details": {"sleep_type": "밤잠"},
        },
    )
    assert res.status_code == 201

    # Soft-deleted sleep on 2026-12-16 (must be excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-16T13:00:00+09:00",
            "ended_at": "2026-12-16T15:00:00+09:00",
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert del_res.status_code == 201
    assert (
        client.delete(f"/api/trackers/{tracker_id}/entries/{del_res.json()['id']}").status_code
        == 200
    )

    # Active timer for sleep (ended_at IS NULL, must be excluded)
    timer_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-16T19:00:00+09:00",
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert timer_res.status_code == 201

    stats_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 7, "end_date": "2026-12-17", "tz_offset_minutes": 540},
    )
    assert stats_res.status_code == 200
    body = stats_res.json()
    assert body["start_date"] == "2026-12-11"
    assert body["end_date"] == "2026-12-17"
    assert len(body["daily"]) == 7

    by_date = {d["date"]: d for d in body["daily"]}
    assert by_date["2026-12-15"]["night_sleep_minutes"] == 150
    assert by_date["2026-12-15"]["nap_sleep_minutes"] == 0
    assert by_date["2026-12-15"]["total_sleep_minutes"] == 150

    assert by_date["2026-12-16"]["night_sleep_minutes"] == 390
    assert by_date["2026-12-16"]["nap_sleep_minutes"] == 0
    assert by_date["2026-12-16"]["total_sleep_minutes"] == 390

    routine_by_date = {d["date"]: d for d in body["routine_days"]}
    assert routine_by_date["2026-12-15"]["blocks"] == [
        {
            "kind": "night_sleep",
            "label": "밤잠",
            "start_minute": 21 * 60 + 30,
            "end_minute": 24 * 60,
            "is_point": False,
            "subtype": "밤잠",
        }
    ]
    assert routine_by_date["2026-12-16"]["blocks"] == [
        {
            "kind": "night_sleep",
            "label": "밤잠",
            "start_minute": 0,
            "end_minute": 6 * 60 + 30,
            "is_point": False,
            "subtype": "밤잠",
        }
    ]


def test_circular_night_sleep_average_unified_meal_interval_and_diapers(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Night sleep 1: 23:30 ~ 06:15 (405m total: 30m on 12-15, 375m on 12-16)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-15T23:30:00+09:00",
                "ended_at": "2026-12-16T06:15:00+09:00",
                "details": {"sleep_type": "밤잠"},
            },
        ).status_code
        == 201
    )
    # Night sleep 2: 00:30 ~ 06:45 (375m on 12-17) -> avg bedtime 00:00, avg waketime 06:30
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-17T00:30:00+09:00",
                "ended_at": "2026-12-17T06:45:00+09:00",
                "details": {"sleep_type": "밤잠"},
            },
        ).status_code
        == 201
    )
    # Nap on 12-16: 13:00 ~ 14:30 (90m)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-16T13:00:00+09:00",
                "ended_at": "2026-12-16T14:30:00+09:00",
                "details": {"sleep_type": "낮잠"},
            },
        ).status_code
        == 201
    )

    # Unified meals on 2026-12-16: 08:00 (formula 160ml), 11:00 (breastfeeding 15m), 14:30 (baby_food)
    # Intervals: 180m, 210m -> avg = 195m
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": "2026-12-16T08:00:00+09:00",
                "details": {"amount_ml": 160},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["breastfeeding"],
                "started_at": "2026-12-16T11:00:00+09:00",
                "ended_at": "2026-12-16T11:15:00+09:00",
                "details": {"side": "좌"},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["baby_food"],
                "started_at": "2026-12-16T14:30:00+09:00",
                "details": {"menu": "소고기미음", "amount_g": 80},
            },
        ).status_code
        == 201
    )
    # Formula on 2026-12-17: 09:00 (200ml) -> interval from 12-16 14:30 to 12-17 09:00 is 1110m
    # Wait: let's keep meals only on 12-16 or check exact average: (180 + 210 + 1110)/3 = 500m
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": "2026-12-17T09:00:00+09:00",
                "details": {"amount_ml": 200},
            },
        ).status_code
        == 201
    )

    # Diapers on 2026-12-16: 소변 2, 대변 1, 혼합 1
    for dt_str, dtype in [
        ("2026-12-16T07:00:00+09:00", "소변"),
        ("2026-12-16T10:00:00+09:00", "소변"),
        ("2026-12-16T12:00:00+09:00", "대변"),
        ("2026-12-16T16:00:00+09:00", "혼합"),
    ]:
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/entries",
                json={
                    "activity_type_id": activity_map["diaper"],
                    "started_at": dt_str,
                    "details": {"diaper_type": dtype},
                },
            ).status_code
            == 201
        )

    # Viewer can read stats
    _login_as(client, db_session, viewer)
    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 7, "end_date": "2026-12-17", "tz_offset_minutes": 540},
    )
    assert res.status_code == 200
    body = res.json()
    kpi = body["kpi"]
    assert kpi["avg_night_bedtime"] == "00:00"
    assert kpi["avg_night_waketime"] == "06:30"
    assert kpi["avg_meal_interval_minutes"] == 500
    assert kpi["avg_daily_formula_ml"] == 180
    assert kpi["total_formula_ml"] == 360
    assert kpi["total_meal_count"] == 4
    assert kpi["total_diaper_count"] == 4

    by_date = {d["date"]: d for d in body["daily"]}
    assert by_date["2026-12-16"]["formula_ml"] == 160
    assert by_date["2026-12-16"]["meal_count"] == 3
    assert by_date["2026-12-16"]["diaper_pee_count"] == 2
    assert by_date["2026-12-16"]["diaper_poop_count"] == 1
    assert by_date["2026-12-16"]["diaper_mixed_count"] == 1
    assert by_date["2026-12-16"]["diaper_total_count"] == 4
    assert by_date["2026-12-16"]["nap_sleep_minutes"] == 90
    assert by_date["2026-12-16"]["night_sleep_minutes"] == 375

    # Outsider gets 404
    _login_as(client, db_session, outsider)
    outsider_res = client.get(f"/api/trackers/{tracker_id}/stats")
    assert outsider_res.status_code == 404


def test_iana_time_zone_dst_spring_forward_and_fall_back_and_invalid_zone(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # America/New_York spring forward on 2026-03-08 (23h day):
    # 2026-03-07 22:00 EST (-05:00) ~ 2026-03-08 06:00 EDT (-04:00)
    # 2026-03-07: 120m; 2026-03-08: 300m (5h elapsed, even though 00:00..06:00 wall clock)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-03-07T22:00:00-05:00",
                "ended_at": "2026-03-08T06:00:00-04:00",
                "details": {"sleep_type": "밤잠"},
            },
        ).status_code
        == 201
    )

    # America/New_York fall back on 2026-11-01 (25h day):
    # 2026-10-31 22:00 EDT (-04:00) ~ 2026-11-01 06:00 EST (-05:00)
    # 2026-10-31: 120m; 2026-11-01: 420m (7h elapsed)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-10-31T22:00:00-04:00",
                "ended_at": "2026-11-01T06:00:00-05:00",
                "details": {"sleep_type": "밤잠"},
            },
        ).status_code
        == 201
    )

    spring_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={
            "days": 3,
            "end_date": "2026-03-09",
            "time_zone": "America/New_York",
            "tz_offset_minutes": 540,
        },
    )
    assert spring_res.status_code == 200
    spring_by_date = {d["date"]: d for d in spring_res.json()["daily"]}
    assert spring_by_date["2026-03-07"]["night_sleep_minutes"] == 120
    assert spring_by_date["2026-03-08"]["night_sleep_minutes"] == 300

    fall_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={
            "days": 3,
            "end_date": "2026-11-02",
            "time_zone": "America/New_York",
        },
    )
    assert fall_res.status_code == 200
    fall_by_date = {d["date"]: d for d in fall_res.json()["daily"]}
    assert fall_by_date["2026-10-31"]["night_sleep_minutes"] == 120
    assert fall_by_date["2026-11-01"]["night_sleep_minutes"] == 420

    invalid_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"time_zone": "Mars/Olympus_Mons"},
    )
    assert invalid_res.status_code == 400

    inverted_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-12-15", "end_date": "2026-12-12"},
    )
    assert inverted_res.status_code == 400

    over_90_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-01-01", "end_date": "2026-04-01"},
    )
    assert over_90_res.status_code == 400


def test_routine_blocks_include_optional_subtype(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    entries_payload = [
        {
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-17T01:00:00+09:00",
            "ended_at": "2026-12-17T06:00:00+09:00",
            "details": {"sleep_type": "밤잠"},
        },
        {
            "activity_type_id": activity_map["diaper"],
            "started_at": "2026-12-17T07:00:00+09:00",
            "details": {"diaper_type": "소변"},
        },
        {
            "activity_type_id": activity_map["breastfeeding"],
            "started_at": "2026-12-17T08:00:00+09:00",
            "ended_at": "2026-12-17T08:15:00+09:00",
            "details": {"side": "좌"},
        },
        {
            "activity_type_id": activity_map["formula"],
            "started_at": "2026-12-17T10:00:00+09:00",
            "details": {"amount_ml": 160},
        },
        {
            "activity_type_id": activity_map["diaper"],
            "started_at": "2026-12-17T11:00:00+09:00",
            "details": {"diaper_type": "대변"},
        },
        {
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-17T13:00:00+09:00",
            "ended_at": "2026-12-17T14:30:00+09:00",
            "details": {"sleep_type": "낮잠"},
        },
        {
            "activity_type_id": activity_map["baby_food"],
            "started_at": "2026-12-17T15:00:00+09:00",
            "details": {"menu": "소고기미음"},
        },
        {
            "activity_type_id": activity_map["breastfeeding"],
            "started_at": "2026-12-17T16:00:00+09:00",
            "ended_at": "2026-12-17T16:20:00+09:00",
            "details": {"side": "우"},
        },
        {
            "activity_type_id": activity_map["diaper"],
            "started_at": "2026-12-17T18:00:00+09:00",
            "details": {"diaper_type": "혼합"},
        },
    ]
    for payload in entries_payload:
        assert client.post(f"/api/trackers/{tracker_id}/entries", json=payload).status_code == 201

    stats_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 1, "end_date": "2026-12-17", "tz_offset_minutes": 540},
    )
    assert stats_res.status_code == 200
    blocks = stats_res.json()["routine_days"][0]["blocks"]
    assert [(b["kind"], b["subtype"]) for b in blocks] == [
        ("night_sleep", "밤잠"),
        ("diaper", "소변"),
        ("breastfeeding", "좌"),
        ("formula", None),
        ("diaper", "대변"),
        ("nap_sleep", "낮잠"),
        ("baby_food", None),
        ("breastfeeding", "우"),
        ("diaper", "혼합"),
    ]
