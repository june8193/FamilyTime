import json
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.models import Member


def _make_member(db_session: Session, email: str, display_name: str, *, is_admin: bool = False) -> Member:
    member = Member(
        email=email,
        display_name=display_name,
        is_active=True,
        is_system_admin=is_admin,
        is_initial_admin=False,
    )
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)
    return member


def _login_as(client: TestClient, db_session: Session, member: Member) -> None:
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.set("familytime_session", session.id)


def _setup_tracker(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], Member, Member, Member, Member]:
    owner = _make_member(db_session, "dad@family.org", "아빠", is_admin=True)
    editor = _make_member(db_session, "mom@family.org", "엄마")
    viewer = _make_member(db_session, "aunt@family.org", "고모")
    outsider = _make_member(db_session, "outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    sub_res = client.post("/api/subjects", json={"name": "장현", "birth_date": "2026-06-15"})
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
            json={"member_id": editor.id, "role": "Editor"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": viewer.id, "role": "Viewer"},
        ).status_code
        == 201
    )

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, editor, viewer, outsider


def test_active_timer_lifecycle_conflict_and_soft_delete_unblocks(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)
    t0 = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)

    # Multiple point-in-time formula entries must not collide with active-timer partial unique index
    _login_as(client, db_session, editor)
    for offset_min in (0, 180):
        res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": (t0 + timedelta(minutes=offset_min)).isoformat(),
                "details": {"amount_ml": 160},
            },
        )
        assert res.status_code == 201

    # Non-timer activity type cannot start an active timer -> 422
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["formula"], "details": {"amount_ml": 160}},
        ).status_code
        == 422
    )

    # Viewer cannot start timer -> 403; outsider -> 404
    _login_as(client, db_session, viewer)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["sleep"], "details": {"sleep_type": "낮잠"}},
        ).status_code
        == 403
    )
    _login_as(client, db_session, outsider)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["sleep"], "details": {"sleep_type": "낮잠"}},
        ).status_code
        == 404
    )

    # Owner starts sleep timer
    _login_as(client, db_session, owner)
    start_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": t0.isoformat(),
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert start_res.status_code == 201
    sleep_timer = start_res.json()
    assert sleep_timer["ended_at"] is None
    assert sleep_timer["created_by_name"] == "아빠"

    # Editor tries to start duplicate sleep timer -> 409 Conflict with active timer metadata
    _login_as(client, db_session, editor)
    dup_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": (t0 + timedelta(minutes=5)).isoformat(),
            "details": {"sleep_type": "밤잠"},
        },
    )
    assert dup_res.status_code == 409
    detail = dup_res.json()["detail"]
    assert detail["entry_id"] == sleep_timer["id"]
    assert detail["display_name"] == "아빠"
    assert detail["started_at"].startswith("2026-12-17T10:00:00")

    # Different timer type (breastfeeding) can run concurrently
    bf_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["breastfeeding"],
            "started_at": (t0 + timedelta(minutes=10)).isoformat(),
            "details": {"side": "좌"},
        },
    )
    assert bf_res.status_code == 201
    bf_timer = bf_res.json()

    # Viewer can list active timers
    _login_as(client, db_session, viewer)
    list_res = client.get(f"/api/trackers/{tracker_id}/timers")
    assert list_res.status_code == 200
    assert {t["id"] for t in list_res.json()} == {sleep_timer["id"], bf_timer["id"]}

    # Editor cancels sleep timer via soft delete -> frees partial unique index
    _login_as(client, db_session, editor)
    cancel_res = client.delete(f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}")
    assert cancel_res.status_code == 200
    assert cancel_res.json()["deleted_at"] is not None

    # Cancelling already-cancelled timer -> 404
    assert client.delete(f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}").status_code == 404

    # Starting a new sleep timer now succeeds
    new_sleep_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": (t0 + timedelta(minutes=15)).isoformat(),
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert new_sleep_res.status_code == 201
    new_sleep_id = new_sleep_res.json()["id"]

    # Update active timer start time / details / memo
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/timers/{new_sleep_id}",
        json={"details": {"sleep_type": "밤잠"}, "memo": "뒤척임"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["details"] == {"sleep_type": "밤잠"}
    assert patch_res.json()["memo"] == "뒤척임"

    # Stop active timer with explicit ended_at
    stop_res = client.post(
        f"/api/trackers/{tracker_id}/timers/{new_sleep_id}/stop",
        json={"ended_at": (t0 + timedelta(hours=1)).isoformat()},
    )
    assert stop_res.status_code == 200
    assert stop_res.json()["ended_at"] is not None

    # Duplicate stop -> 409 Conflict
    dup_stop_res = client.post(
        f"/api/trackers/{tracker_id}/timers/{new_sleep_id}/stop",
        json={"ended_at": (t0 + timedelta(hours=1, minutes=5)).isoformat()},
    )
    assert dup_stop_res.status_code == 409

    # Stopping cancelled timer -> 404
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}/stop",
            json={"ended_at": (t0 + timedelta(hours=1)).isoformat()},
        ).status_code
        == 404
    )


def test_sse_broadcasts_timer_updates_and_closes_on_member_deactivation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    # Outsider cannot subscribe to SSE -> 404
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/events").status_code == 404

    # Viewer subscribes to SSE stream in background thread
    viewer_client = TestClient(client.app)
    _login_as(viewer_client, db_session, viewer)

    connected_event = threading.Event()
    received_lines: list[str] = []

    def _consume_sse() -> None:
        with viewer_client.stream("GET", f"/api/trackers/{tracker_id}/events") as response:
            assert response.status_code == 200
            for line in response.iter_lines():
                received_lines.append(line)
                if line.startswith("event: connected"):
                    connected_event.set()

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(_consume_sse)
        assert connected_event.wait(timeout=3.0), "SSE stream did not emit connected event"

        # Editor starts a timer -> viewer SSE receives tracker_updated event
        _login_as(client, db_session, editor)
        start_res = client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["sleep"], "details": {"sleep_type": "낮잠"}},
        )
        assert start_res.status_code == 201

        # Owner (System Admin) deactivates viewer -> SSE stream must close immediately
        _login_as(client, db_session, owner)
        deact_res = client.patch(
            f"/api/admin/members/{viewer.id}",
            json={"is_active": False},
        )
        assert deact_res.status_code == 200

        # Stream must finish promptly without hanging
        future.result(timeout=3.0)

    joined = "\n".join(received_lines)
    assert "event: tracker_updated" in joined
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    payloads = [json.loads(dl) for dl in data_lines if dl.strip()]
    assert any(p.get("tracker_id") == tracker_id and p.get("reason") == "timer_started" for p in payloads)

