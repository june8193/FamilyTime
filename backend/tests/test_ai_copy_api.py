from datetime import date

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import ActivityType, Tracker, TrackerMembership
from app.stats.aggregator import resolve_tz
from app.stats.ai_copy import resolve_ai_copy_window
from tests.test_stats_api import _login_as, _make_member, _setup_tracker_with_roles


def test_ai_copy_default_last_24h_formats_age_summary_and_chronological_bullets(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # 2026-12-16 14:10 ~ 15:30 낮잠 (80m) with memo
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-16T14:10:00+09:00",
                "ended_at": "2026-12-16T15:30:00+09:00",
                "memo": "잘 잤음",
                "details": {"sleep_type": "낮잠"},
            },
        ).status_code
        == 201
    )
    # 2026-12-16 16:00 분유 160ml
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": "2026-12-16T16:00:00+09:00",
                "ended_at": "2026-12-16T16:00:00+09:00",
                "details": {"amount_ml": 160},
            },
        ).status_code
        == 201
    )
    # 2026-12-16 17:00 모유수유 15분
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["breastfeeding"],
                "started_at": "2026-12-16T17:00:00+09:00",
                "ended_at": "2026-12-16T17:15:00+09:00",
                "details": {"side": "좌"},
            },
        ).status_code
        == 201
    )
    # 2026-12-16 18:00 이유식
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["baby_food"],
                "started_at": "2026-12-16T18:00:00+09:00",
                "ended_at": "2026-12-16T18:00:00+09:00",
                "memo": "잘 먹음",
                "details": {"menu": "소고기미음", "amount_g": 80},
            },
        ).status_code
        == 201
    )
    # 2026-12-16 19:00 기저귀 소변
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["diaper"],
                "started_at": "2026-12-16T19:00:00+09:00",
                "ended_at": "2026-12-16T19:00:00+09:00",
                "details": {"diaper_type": "소변"},
            },
        ).status_code
        == 201
    )
    # 2026-12-16 21:30 ~ 2026-12-17 06:30 밤잠 (540m = 9시간)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-16T21:30:00+09:00",
                "ended_at": "2026-12-17T06:30:00+09:00",
                "details": {"sleep_type": "밤잠"},
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["preset"] == "last_24h"
    assert body["start_at"] == "2026-12-16 11:00"
    assert body["end_at"] == "2026-12-17 11:00"

    md = body["markdown"]
    assert "# 장현 육아 일과 (생후 120일 / 3개월)" in md
    assert "기간: 2026-12-16 11:00 ~ 2026-12-17 11:00" in md
    assert "## 요약" in md
    assert "- 총 분유량: 160ml (1회) | 모유수유: 1회 (15분) | 이유식: 1회" in md
    assert "- 총 수면시간: 10시간 20분 (밤잠 9시간 / 낮잠 1시간 20분)" in md
    assert "- 기저귀: 총 1회 (소변 1, 대변 0, 혼합 0)" in md
    assert "## 2026-12-16" in md
    assert "- 14:10 ~ 15:30 수면 (낮잠, 1시간 20분) — 잘 잤음" in md
    assert "- 16:00 분유 160ml" in md
    assert "- 17:00 ~ 17:15 모유수유 (좌, 15분)" in md
    assert "- 18:00 이유식 (소고기미음, 80g) — 잘 먹음" in md
    assert "- 19:00 기저귀 (소변)" in md
    assert "## 2026-12-17" in md
    assert "- 00:00 ~ 06:30 수면 (밤잠, 6시간 30분)" in md


def test_ai_copy_includes_active_timer_and_excludes_soft_deleted_member_name_and_prompt_template(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Completed entry
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": "2026-12-17T08:00:00+09:00",
                "ended_at": "2026-12-17T08:00:00+09:00",
                "details": {"amount_ml": 180},
            },
        ).status_code
        == 201
    )

    # Soft-deleted entry (must be excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["formula"],
            "started_at": "2026-12-17T09:00:00+09:00",
            "ended_at": "2026-12-17T09:00:00+09:00",
            "details": {"amount_ml": 200},
        },
    )
    assert del_res.status_code == 201
    assert (
        client.delete(f"/api/trackers/{tracker_id}/entries/{del_res.json()['id']}").status_code
        == 200
    )

    # Active timer (must be included in summary and timeline without polluting completed totals)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-17T10:00:00+09:00",
                "details": {"sleep_type": "낮잠"},
            },
        ).status_code
        == 201
    )

    # Viewer can fetch
    _login_as(client, db_session, viewer)
    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "today", "tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "총 분유량: 180ml (1회)" in md
    assert "총 수면시간: 0분 (밤잠 0분 / 낮잠 0분)" in md
    assert "- 진행 중: 수면 (낮잠, 10:00~, 1시간 경과)" in md
    assert "- 10:00 ~ 진행 중 수면 (낮잠, 1시간 경과)" in md
    assert "200ml" not in md
    assert "아빠" not in md
    assert "고모" not in md
    assert "상담" not in md
    assert "질문" not in md

    # Outsider cannot access tracker (404 non-disclosure)
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/stats/ai-copy").status_code == 404


def test_ai_copy_presets_custom_range_and_missing_birth_date(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Tracker without birth_date
    t2 = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "장준 육아"},
    ).json()
    res_no_birth = client.get(
        f"/api/trackers/{t2['id']}/stats/ai-copy",
        params={"preset": "last_3d", "tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res_no_birth.status_code == 200
    assert res_no_birth.json()["markdown"].startswith("# 장준 육아 일과\n")
    assert "생후" not in res_no_birth.json()["markdown"]
    assert "기록된 일과가 없습니다." in res_no_birth.json()["markdown"]

    # Entry on 2026-12-11 (inside last_7d and custom 2026-12-11~2026-12-12)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["diaper"],
                "started_at": "2026-12-11T10:00:00+09:00",
                "ended_at": "2026-12-11T10:00:00+09:00",
                "details": {"diaper_type": "대변"},
            },
        ).status_code
        == 201
    )

    res_7d = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "last_7d", "tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res_7d.status_code == 200
    assert "기간: 2026-12-11 00:00 ~ 2026-12-17 11:00" in res_7d.json()["markdown"]
    assert "10:00 기저귀 (대변)" in res_7d.json()["markdown"]

    res_custom = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "custom",
            "start_date": "2026-12-11",
            "end_date": "2026-12-12",
            "tz_offset_minutes": 540,
        },
    )
    assert res_custom.status_code == 200
    assert "기간: 2026-12-11 00:00 ~ 2026-12-12 23:59" in res_custom.json()["markdown"]
    assert "기저귀: 총 1회 (소변 0, 대변 1, 혼합 0)" in res_custom.json()["markdown"]

    # Invalid custom range -> 400
    assert (
        client.get(
            f"/api/trackers/{tracker_id}/stats/ai-copy",
            params={"preset": "custom", "start_date": "2026-12-15", "end_date": "2026-12-12"},
        ).status_code
        == 400
    )
    assert (
        client.get(
            f"/api/trackers/{tracker_id}/stats/ai-copy",
            params={"preset": "custom"},
        ).status_code
        == 400
    )
    assert (
        client.get(
            f"/api/trackers/{tracker_id}/stats/ai-copy",
            params={"preset": "custom", "start_date": "2026-01-01", "end_date": "2026-04-01"},
        ).status_code
        == 400
    )


def test_ai_copy_iana_time_zone_dst_midnight_split_and_invalid_zone(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # 2026-03-07 22:00 EST ~ 2026-03-08 06:00 EDT (2h on 03-07 + 5h on 03-08 = 7h total)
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

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "custom",
            "start_date": "2026-03-07",
            "end_date": "2026-03-08",
            "time_zone": "America/New_York",
            "tz_offset_minutes": 540,
        },
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "총 수면시간: 7시간 (밤잠 7시간 / 낮잠 0분)" in md
    assert "- 22:00 ~ 24:00 수면 (밤잠, 2시간)" in md
    assert "- 00:00 ~ 06:00 수면 (밤잠, 5시간)" in md

    invalid_res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"time_zone": "Invalid/Zone"},
    )
    assert invalid_res.status_code == 400


def test_resolve_ai_copy_window_raises_value_error_not_http_exception() -> None:
    tz = resolve_tz(540)
    with pytest.raises(ValueError) as exc_missing:
        resolve_ai_copy_window("custom", None, None, tz)
    assert not isinstance(exc_missing.value, HTTPException)

    with pytest.raises(ValueError) as exc_inverted:
        resolve_ai_copy_window("custom", date(2026, 12, 15), date(2026, 12, 12), tz)
    assert not isinstance(exc_inverted.value, HTTPException)


def test_stats_and_ai_copy_parity_across_boundaries_and_10_metrics(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    entries = [
        # Sleep starting before window (2026-12-14 22:00 ~ 2026-12-15 06:00): 360m on 12-15
        {
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-14T22:00:00+09:00",
            "ended_at": "2026-12-15T06:00:00+09:00",
            "details": {"sleep_type": "밤잠"},
        },
        # Midnight-spanning night sleep (2026-12-15 21:30 ~ 2026-12-16 06:30): 150m + 390m = 540m
        {
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-15T21:30:00+09:00",
            "ended_at": "2026-12-16T06:30:00+09:00",
            "details": {"sleep_type": "밤잠"},
        },
        # Nap inside window (80m)
        {
            "activity_type_id": activity_map["sleep"],
            "started_at": "2026-12-15T13:00:00+09:00",
            "ended_at": "2026-12-15T14:20:00+09:00",
            "details": {"sleep_type": "낮잠"},
        },
        # Formula at exact window start (included)
        {
            "activity_type_id": activity_map["formula"],
            "started_at": "2026-12-15T00:00:00+09:00",
            "details": {"amount_ml": 120},
        },
        # Breastfeeding (17m)
        {
            "activity_type_id": activity_map["breastfeeding"],
            "started_at": "2026-12-16T09:00:00+09:00",
            "ended_at": "2026-12-16T09:17:00+09:00",
            "details": {"side": "우"},
        },
        # Baby food
        {
            "activity_type_id": activity_map["baby_food"],
            "started_at": "2026-12-16T12:00:00+09:00",
            "details": {"menu": "단호박미음", "amount_g": 60},
        },
        # Diapers: pee 1, poop 1, mixed 1
        {
            "activity_type_id": activity_map["diaper"],
            "started_at": "2026-12-15T08:00:00+09:00",
            "details": {"diaper_type": "소변"},
        },
        {
            "activity_type_id": activity_map["diaper"],
            "started_at": "2026-12-16T10:00:00+09:00",
            "details": {"diaper_type": "대변"},
        },
        {
            "activity_type_id": activity_map["diaper"],
            "started_at": "2026-12-16T15:00:00+09:00",
            "details": {"diaper_type": "혼합"},
        },
        # Entry at exact window end (2026-12-17 00:00:00+09:00 -> must be excluded in BOTH)
        {
            "activity_type_id": activity_map["formula"],
            "started_at": "2026-12-17T00:00:00+09:00",
            "details": {"amount_ml": 999},
        },
    ]
    for payload in entries:
        assert client.post(f"/api/trackers/{tracker_id}/entries", json=payload).status_code == 201

    stats_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-12-15", "end_date": "2026-12-16", "tz_offset_minutes": 540},
    )
    ai_res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "custom",
            "start_date": "2026-12-15",
            "end_date": "2026-12-16",
            "tz_offset_minutes": 540,
        },
    )
    assert stats_res.status_code == 200
    assert ai_res.status_code == 200

    daily = stats_res.json()["daily"]
    total_night = sum(d["night_sleep_minutes"] for d in daily)
    total_nap = sum(d["nap_sleep_minutes"] for d in daily)
    total_formula_ml = sum(d["formula_ml"] for d in daily)
    total_formula_count = sum(d["formula_count"] for d in daily)
    total_bf_count = sum(d["breastfeeding_count"] for d in daily)
    total_bf_min = sum(d["breastfeeding_minutes"] for d in daily)
    total_baby_food = sum(d["baby_food_count"] for d in daily)
    total_pee = sum(d["diaper_pee_count"] for d in daily)
    total_poop = sum(d["diaper_poop_count"] for d in daily)
    total_mixed = sum(d["diaper_mixed_count"] for d in daily)

    assert total_night == 900  # 360 + 150 + 390
    assert total_nap == 80
    assert total_formula_ml == 120
    assert total_formula_count == 1
    assert total_bf_count == 1
    assert total_bf_min == 17
    assert total_baby_food == 1
    assert (total_pee, total_poop, total_mixed) == (1, 1, 1)

    md = ai_res.json()["markdown"]
    assert "총 분유량: 120ml (1회)" in md
    assert "모유수유: 1회 (17분)" in md
    assert "이유식: 1회" in md
    assert "총 수면시간: 16시간 20분 (밤잠 15시간 / 낮잠 1시간 20분)" in md
    assert "기저귀: 총 3회 (소변 1, 대변 1, 혼합 1)" in md
    assert "999ml" not in md


def test_ai_copy_formats_bath_type_and_legacy_empty_details(
    client: TestClient, db_session: Session
) -> None:
    from datetime import UTC, datetime

    from app.models import Entry

    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # New bath entries with bath_type
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["bath"],
                "started_at": "2026-12-16T19:00:00+09:00",
                "ended_at": "2026-12-16T19:00:00+09:00",
                "details": {"bath_type": "물목욕"},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["bath"],
                "started_at": "2026-12-16T20:00:00+09:00",
                "ended_at": "2026-12-16T20:00:00+09:00",
                "memo": "거품 놀이",
                "details": {"bath_type": "거품목욕"},
            },
        ).status_code
        == 201
    )

    # Legacy bath entry with empty details={}
    db_session.add(
        Entry(
            tracker_id=tracker_id,
            activity_type_id=activity_map["bath"],
            started_at=datetime(2026, 12, 16, 9, 0, tzinfo=UTC),  # 18:00 KST
            ended_at=datetime(2026, 12, 16, 9, 0, tzinfo=UTC),
            details={},
            created_by=owner.id,
            updated_by=owner.id,
        )
    )
    db_session.commit()

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "- 18:00 목욕\n" in md
    assert "- 19:00 목욕 (물목욕)\n" in md
    assert "- 20:00 목욕 (거품목욕) — 거품 놀이" in md


def _setup_non_babycare_tracker(
    db_session: Session,
    *,
    category: str = "exercise",
    tracker_name: str = "장현 운동",
) -> tuple[int, dict[str, int], dict[str, object]]:
    owner = _make_member(db_session, "owner-ex@family.org", "엄마")
    editor = _make_member(db_session, "editor-ex@family.org", "아빠")
    viewer = _make_member(db_session, "viewer-ex@family.org", "할머니")
    outsider = _make_member(db_session, "outsider-ex@family.org", "외부인")

    tracker = Tracker(category=category, name=tracker_name)
    db_session.add(tracker)
    db_session.flush()

    for member, role in ((owner, "Owner"), (editor, "Editor"), (viewer, "Viewer")):
        db_session.add(TrackerMembership(tracker_id=tracker.id, member_id=member.id, role=role))

    running = ActivityType(
        tracker_id=tracker.id,
        category=category,
        code="custom_running",
        name="달리기",
        source_type="custom",
        supports_timer=True,
        display_order=1,
    )
    stretching = ActivityType(
        tracker_id=tracker.id,
        category=category,
        code="custom_stretching",
        name="스트레칭",
        source_type="custom",
        supports_timer=True,
        display_order=2,
    )
    water = ActivityType(
        tracker_id=tracker.id,
        category=category,
        code="custom_water",
        name="수분 섭취",
        source_type="custom",
        supports_timer=False,
        display_order=3,
    )
    db_session.add_all([running, stretching, water])
    db_session.commit()

    activity_map = {
        "running": running.id,
        "stretching": stretching.id,
        "water": water.id,
    }
    members = {
        "owner": owner,
        "editor": editor,
        "viewer": viewer,
        "outsider": outsider,
    }
    return tracker.id, activity_map, members


def test_ai_copy_non_babycare_aggregates_total_count_and_per_activity_summary(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, members = _setup_non_babycare_tracker(db_session)
    _login_as(client, db_session, members["owner"])  # type: ignore[arg-type]

    # 1) 2026-12-16 14:00 ~ 14:40 달리기 (40분)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["running"],
                "started_at": "2026-12-16T14:00:00+09:00",
                "ended_at": "2026-12-16T14:40:00+09:00",
                "memo": "컨디션 좋음",
            },
        ).status_code
        == 201
    )
    # 2) 2026-12-16 15:00 수분 섭취 (0분)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["water"],
                "started_at": "2026-12-16T15:00:00+09:00",
                "ended_at": "2026-12-16T15:00:00+09:00",
            },
        ).status_code
        == 201
    )
    # 3) 2026-12-17 08:00 ~ 08:30 달리기 (30분 -> 총 70분 = 1시간 10분)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["running"],
                "started_at": "2026-12-17T08:00:00+09:00",
                "ended_at": "2026-12-17T08:30:00+09:00",
            },
        ).status_code
        == 201
    )
    # 4) 2026-12-17 09:00 ~ 09:15 스트레칭 (15분)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["stretching"],
                "started_at": "2026-12-17T09:00:00+09:00",
                "ended_at": "2026-12-17T09:15:00+09:00",
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res.status_code == 200
    md = res.json()["markdown"]

    assert "# 장현 운동 일과\n" in md
    assert "총 분유량" not in md
    assert "총 수면시간" not in md
    assert "기저귀" not in md
    assert "## 요약\n- 총 기록: 4건\n- 달리기: 2회 (총 1시간 10분)\n- 수분 섭취: 1회\n- 스트레칭: 1회 (총 15분)" in md
    assert "## 2026-12-16" in md
    assert "- 14:00 ~ 14:40 달리기 (40분) — 컨디션 좋음" in md
    assert "- 15:00 수분 섭취" in md
    assert "## 2026-12-17" in md
    assert "- 08:00 ~ 08:30 달리기 (30분)" in md
    assert "- 09:00 ~ 09:15 스트레칭 (15분)" in md


def test_ai_copy_non_babycare_empty_entries_returns_zero_summary_and_empty_notice(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _activity_map, members = _setup_non_babycare_tracker(
        db_session, category="diet", tracker_name="장현 식단"
    )
    _login_as(client, db_session, members["owner"])  # type: ignore[arg-type]

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "last_24h", "tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "# 장현 식단 식단/수면 일지\n" in md
    assert "- 총 수면시간: 0분 (밤잠 0분 / 낮잠 0분)" in md
    assert "- 기록된 식단·수면 내역이 없습니다." in md


def test_ai_copy_non_babycare_excludes_active_timer_soft_deleted_member_name_and_enforces_rbac(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, members = _setup_non_babycare_tracker(db_session)
    _login_as(client, db_session, members["owner"])  # type: ignore[arg-type]

    # Completed entry
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["running"],
                "started_at": "2026-12-17T07:00:00+09:00",
                "ended_at": "2026-12-17T07:25:00+09:00",
                "memo": "아침 조깅",
            },
        ).status_code
        == 201
    )

    # Soft-deleted entry (must be excluded)
    del_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["stretching"],
            "started_at": "2026-12-17T08:00:00+09:00",
            "ended_at": "2026-12-17T08:20:00+09:00",
        },
    )
    assert del_res.status_code == 201
    assert (
        client.delete(f"/api/trackers/{tracker_id}/entries/{del_res.json()['id']}").status_code
        == 200
    )

    # Active timer (must be excluded)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["running"],
                "started_at": "2026-12-17T10:00:00+09:00",
            },
        ).status_code
        == 201
    )

    params = {"preset": "today", "tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"}
    for role_key in ("owner", "editor", "viewer"):
        _login_as(client, db_session, members[role_key])  # type: ignore[arg-type]
        res = client.get(f"/api/trackers/{tracker_id}/stats/ai-copy", params=params)
        assert res.status_code == 200
        md = res.json()["markdown"]
        assert "## 요약\n- 총 기록: 1건\n- 달리기: 1회 (총 25분)" in md
        assert "- 진행 중: 달리기 (10:00~, 1시간 경과)" in md
        assert "- 07:00 ~ 07:25 달리기 (25분) — 아침 조깅" in md
        assert "- 10:00 ~ 진행 중 달리기 (1시간 경과)" in md
        assert "스트레칭" not in md
        assert "엄마" not in md
        assert "아빠" not in md
        assert "할머니" not in md

    _login_as(client, db_session, members["outsider"])  # type: ignore[arg-type]
    assert client.get(f"/api/trackers/{tracker_id}/stats/ai-copy", params=params).status_code == 404


def test_ai_copy_splits_overnight_active_sleep_and_excludes_non_overlapping_custom_range(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["sleep"],
                "started_at": "2026-12-16T21:30:00+09:00",
                "memo": "밤수면 중",
                "details": {"sleep_type": "밤잠"},
            },
        ).status_code
        == 201
    )

    # last_24h: splits across midnight into 2026-12-16 (21:30 ~ 24:00) and 2026-12-17 (00:00 ~ 진행 중)
    res_24h = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "last_24h", "tz_offset_minutes": 540, "now_iso": "2026-12-17T06:30:00+09:00"},
    )
    assert res_24h.status_code == 200
    md_24h = res_24h.json()["markdown"]
    assert "- 총 수면시간: 0분 (밤잠 0분 / 낮잠 0분)" in md_24h
    assert "- 진행 중: 수면 (밤잠, 21:30~, 9시간 경과)" in md_24h
    assert "## 2026-12-16\n- 21:30 ~ 24:00 수면 (밤잠, 2시간 30분) — 밤수면 중" in md_24h
    assert "## 2026-12-17\n- 00:00 ~ 진행 중 수면 (밤잠, 6시간 30분 경과) — 밤수면 중" in md_24h
    assert "기록된 일과가 없습니다" not in md_24h

    # today: only today's segment (00:00 ~ 진행 중) appears in timeline
    res_today = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "today", "tz_offset_minutes": 540, "now_iso": "2026-12-17T06:30:00+09:00"},
    )
    assert res_today.status_code == 200
    md_today = res_today.json()["markdown"]
    assert "- 진행 중: 수면 (밤잠, 21:30~, 9시간 경과)" in md_today
    assert "## 2026-12-16" not in md_today
    assert "## 2026-12-17\n- 00:00 ~ 진행 중 수면 (밤잠, 6시간 30분 경과) — 밤수면 중" in md_today
    assert "기록된 일과가 없습니다" not in md_today

    # custom past range that does not overlap the active timer: excluded
    res_past = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "custom",
            "start_date": "2026-12-14",
            "end_date": "2026-12-15",
            "tz_offset_minutes": 540,
            "now_iso": "2026-12-17T06:30:00+09:00",
        },
    )
    assert res_past.status_code == 200
    md_past = res_past.json()["markdown"]
    assert "진행 중" not in md_past
    assert "- 기록된 일과가 없습니다." in md_past

    # stats dashboard continues to exclude active timers
    stats_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"days": 2, "end_date": "2026-12-17", "tz_offset_minutes": 540},
    )
    assert stats_res.status_code == 200
    assert stats_res.json()["kpi"]["avg_night_sleep_minutes"] == 0
    assert all(day["night_sleep_minutes"] == 0 for day in stats_res.json()["daily"])
