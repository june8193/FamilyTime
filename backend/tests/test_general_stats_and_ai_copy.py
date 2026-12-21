from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.test_stats_api import _login_as, _make_member


def _setup_general_tracker(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], object, object, object]:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    viewer = _make_member(db_session, "mom@family.org", "엄마")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    tracker_res = client.post(
        "/api/trackers",
        json={"category": "general", "name": "일상 습관"},
    )
    assert tracker_res.status_code == 201
    tracker_id = tracker_res.json()["id"]

    # general tracker starts with zero built-in Activity Types
    detail = client.get(f"/api/trackers/{tracker_id}").json()
    assert detail["category"] == "general"
    assert detail["activity_types"] == []

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": viewer.id, "role": "Viewer"},
        ).status_code
        == 201
    )

    reading_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "독서", "supports_timer": True},
    )
    assert reading_res.status_code == 201

    supplement_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "영양제", "supports_timer": False},
    )
    assert supplement_res.status_code == 201

    activity_map = {
        "reading": reading_res.json()["id"],
        "supplement": supplement_res.json()["id"],
    }
    return tracker_id, activity_map, owner, viewer, outsider


def test_general_stats_aggregates_counts_duration_weekly_days_and_distribution(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, viewer, outsider = _setup_general_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Week 1 (2026-12-07 Mon ~ 2026-12-13 Sun): 2 active days (12-08, 12-10)
    # 12-08: 독서 45분 + 영양제 (point)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["reading"],
                "started_at": "2026-12-08T07:00:00+09:00",
                "ended_at": "2026-12-08T07:45:00+09:00",
                "memo": "아침 독서",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["supplement"],
                "started_at": "2026-12-08T08:00:00+09:00",
                "ended_at": "2026-12-08T08:00:00+09:00",
            },
        ).status_code
        == 201
    )

    # 12-10: 독서 30분
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["reading"],
                "started_at": "2026-12-10T21:00:00+09:00",
                "ended_at": "2026-12-10T21:30:00+09:00",
            },
        ).status_code
        == 201
    )

    # Week 2 (2026-12-14 Mon ~ 2026-12-20 Sun): 1 active day (12-15)
    # 12-15: 영양제 (point)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["supplement"],
                "started_at": "2026-12-15T09:00:00+09:00",
                "ended_at": "2026-12-15T09:00:00+09:00",
            },
        ).status_code
        == 201
    )

    # Active Timer (must be excluded from stats)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["reading"]},
        ).status_code
        == 201
    )

    # Soft-deleted entry (must be excluded from stats)
    del_entry = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["reading"],
            "started_at": "2026-12-16T10:00:00+09:00",
            "ended_at": "2026-12-16T11:00:00+09:00",
        },
    ).json()
    assert client.delete(f"/api/trackers/{tracker_id}/entries/{del_entry['id']}").status_code == 200

    # Viewer can read stats
    _login_as(client, db_session, viewer)
    res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-12-07", "end_date": "2026-12-20", "tz_offset_minutes": 540},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["category"] == "general"
    assert data["kpi"] is None
    assert data["workout"] is None

    gen = data["general"]
    assert gen is not None
    assert gen["kpi"] == {
        "total_entries": 4,
        "active_days": 3,
        "weekly_active_days": 1.5,
        "total_duration_minutes": 75,
    }

    assert len(gen["by_activity_type"]) == 2
    by_name = {item["name"]: item for item in gen["by_activity_type"]}
    assert by_name["독서"]["count"] == 2
    assert by_name["독서"]["total_duration_minutes"] == 75
    assert by_name["독서"]["share_pct"] == 50.0
    assert by_name["영양제"]["count"] == 2
    assert by_name["영양제"]["total_duration_minutes"] == 0
    assert by_name["영양제"]["share_pct"] == 50.0

    assert len(gen["weekly"]) == 2
    assert gen["weekly"][0]["week_start"] == "2026-12-07"
    assert gen["weekly"][0]["active_days"] == 2
    assert gen["weekly"][0]["entry_count"] == 3
    assert gen["weekly"][0]["duration_minutes"] == 75
    assert gen["weekly"][1]["week_start"] == "2026-12-14"
    assert gen["weekly"][1]["active_days"] == 1
    assert gen["weekly"][1]["entry_count"] == 1
    assert gen["weekly"][1]["duration_minutes"] == 0

    daily_by_date = {d["date"]: d for d in gen["daily"]}
    assert len(daily_by_date) == 14
    assert daily_by_date["2026-12-08"] == {
        "date": "2026-12-08",
        "label": "12/08",
        "entry_count": 2,
        "duration_minutes": 45,
    }
    assert daily_by_date["2026-12-10"] == {
        "date": "2026-12-10",
        "label": "12/10",
        "entry_count": 1,
        "duration_minutes": 30,
    }
    assert daily_by_date["2026-12-15"] == {
        "date": "2026-12-15",
        "label": "12/15",
        "entry_count": 1,
        "duration_minutes": 0,
    }
    assert daily_by_date["2026-12-16"]["entry_count"] == 0

    # Outsider cannot read stats
    _login_as(client, db_session, outsider)
    outsider_res = client.get(f"/api/trackers/{tracker_id}/stats")
    assert outsider_res.status_code == 404


def test_general_ai_copy_outputs_activity_summary_and_chronological_log(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_general_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["reading"],
                "started_at": "2026-12-08T07:00:00+09:00",
                "ended_at": "2026-12-08T07:45:00+09:00",
                "memo": "아침 독서",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["supplement"],
                "started_at": "2026-12-08T08:00:00+09:00",
                "ended_at": "2026-12-08T08:00:00+09:00",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["reading"],
                "started_at": "2026-12-10T21:00:00+09:00",
                "ended_at": "2026-12-10T21:30:00+09:00",
            },
        ).status_code
        == 201
    )

    # Active timer and soft-deleted entry should be excluded
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["reading"]},
        ).status_code
        == 201
    )
    del_entry = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["reading"],
            "started_at": "2026-12-09T10:00:00+09:00",
            "ended_at": "2026-12-09T10:30:00+09:00",
        },
    ).json()
    assert client.delete(f"/api/trackers/{tracker_id}/entries/{del_entry['id']}").status_code == 200

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={
            "preset": "custom",
            "start_date": "2026-12-08",
            "end_date": "2026-12-10",
            "tz_offset_minutes": 540,
        },
    )
    assert res.status_code == 200
    md = res.json()["markdown"]

    assert "# 일상 습관 기록\n" in md
    assert "총 분유량" not in md
    assert "총 수면시간" not in md
    assert "아빠" not in md
    assert "- 총 기록: 3건 · 활동 일수: 2일 · 총 소요 시간: 1시간 15분" in md
    assert "- 독서: 2회 (총 1시간 15분)" in md
    assert "- 영양제: 1회" in md
    assert "## 2026-12-08" in md
    assert "- 07:00 ~ 07:45 독서 (45분) — 아침 독서" in md
    assert "- 08:00 영양제" in md
    assert "## 2026-12-10" in md
    assert "- 21:00 ~ 21:30 독서 (30분)" in md
    assert "## 2026-12-09" not in md


def test_general_ai_copy_empty_entries_returns_zero_summary_and_empty_notice(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _activity_map, owner, _viewer, _outsider = _setup_general_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "last_24h", "tz_offset_minutes": 540, "now_iso": "2026-12-17T11:00:00+09:00"},
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "# 일상 습관 기록\n" in md
    assert "- 총 기록: 0건 · 활동 일수: 0일" in md
    assert "- 기록된 내용이 없습니다." in md


def test_general_ai_copy_includes_active_timer_without_changing_totals(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _viewer, _outsider = _setup_general_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={
                "activity_type_id": activity_map["reading"],
                "started_at": "2026-12-10T22:00:00+09:00",
                "memo": "집중 독서",
            },
        ).status_code
        == 201
    )

    res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "today", "tz_offset_minutes": 540, "now_iso": "2026-12-10T22:45:00+09:00"},
    )
    assert res.status_code == 200
    md = res.json()["markdown"]
    assert "- 총 기록: 0건 · 활동 일수: 0일" in md
    assert "- 진행 중: 독서 (22:00~, 45분 경과)" in md
    assert "## 2026-12-10\n- 22:00 ~ 진행 중 독서 (45분 경과) — 집중 독서" in md
    assert "- 기록된 내용이 없습니다." not in md
