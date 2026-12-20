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
    tracker_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "장현 육아", "birth_date": "2026-06-15"},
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


def test_timers_rbac_409_conflict_and_http_error_contracts(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)
    t0 = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)

    # Non-timer activity type cannot start an active timer -> 422
    _login_as(client, db_session, editor)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["formula"], "details": {"amount_ml": 160}},
        ).status_code
        == 422
    )

    # Owner starts sleep timer -> 201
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

    # Viewer can list active timers (200); Outsider gets 404
    _login_as(client, db_session, viewer)
    list_res = client.get(f"/api/trackers/{tracker_id}/timers")
    assert list_res.status_code == 200
    assert [t["id"] for t in list_res.json()] == [sleep_timer["id"]]

    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/timers").status_code == 404

    # Viewer gets 403 and Outsider gets 404 on all timer mutation endpoints
    for member, expected_status in ((viewer, 403), (outsider, 404)):
        _login_as(client, db_session, member)
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/timers/start",
                json={"activity_type_id": activity_map["sleep"], "details": {"sleep_type": "낮잠"}},
            ).status_code
            == expected_status
        )
        assert (
            client.patch(
                f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}",
                json={"memo": "rbac"},
            ).status_code
            == expected_status
        )
        assert (
            client.post(f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}/stop").status_code
            == expected_status
        )
        assert (
            client.delete(f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}").status_code
            == expected_status
        )

    # Editor tries to start duplicate sleep timer -> 409 ACTIVE_TIMER_CONFLICT JSON contract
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
    assert detail["code"] == "ACTIVE_TIMER_CONFLICT"
    assert detail["entry_id"] == sleep_timer["id"]
    assert detail["display_name"] == "아빠"
    assert detail["activity_type_name"] == "수면"
    assert detail["started_at"].startswith("2026-12-17T10:00:00")
    assert "아빠" in detail["message"]

    # Editor updates, stops, and hits 409 TIMER_ALREADY_ENDED on duplicate stop
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}",
        json={"details": {"sleep_type": "밤잠"}, "memo": "뒤척임"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["memo"] == "뒤척임"

    stop_res = client.post(
        f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}/stop",
        json={"ended_at": (t0 + timedelta(hours=1)).isoformat()},
    )
    assert stop_res.status_code == 200
    assert stop_res.json()["ended_at"] is not None

    dup_stop_res = client.post(
        f"/api/trackers/{tracker_id}/timers/{sleep_timer['id']}/stop",
        json={"ended_at": (t0 + timedelta(hours=1, minutes=5)).isoformat()},
    )
    assert dup_stop_res.status_code == 409
    assert dup_stop_res.json()["detail"]["code"] == "TIMER_ALREADY_ENDED"

    # Cancel timer -> 200; subsequent cancel/stop -> 404 TIMER_CANCELLED
    bf_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["breastfeeding"],
            "started_at": (t0 + timedelta(hours=2)).isoformat(),
            "details": {"side": "좌"},
        },
    )
    assert bf_res.status_code == 201
    bf_id = bf_res.json()["id"]

    cancel_res = client.delete(f"/api/trackers/{tracker_id}/timers/{bf_id}")
    assert cancel_res.status_code == 200
    assert cancel_res.json()["deleted_at"] is not None

    recancel_res = client.delete(f"/api/trackers/{tracker_id}/timers/{bf_id}")
    assert recancel_res.status_code == 404
    assert recancel_res.json()["detail"]["code"] == "TIMER_CANCELLED"

    stop_cancelled_res = client.post(f"/api/trackers/{tracker_id}/timers/{bf_id}/stop")
    assert stop_cancelled_res.status_code == 404
    assert stop_cancelled_res.json()["detail"]["code"] == "TIMER_CANCELLED"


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

        # Editor creates an entry, starts a timer, and stops it -> viewer SSE receives tracker_updated events
        _login_as(client, db_session, editor)
        entry_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": datetime(2026, 12, 17, 11, 0, tzinfo=UTC).isoformat(),
                "details": {"amount_ml": 160},
            },
        )
        assert entry_res.status_code == 201
        created_entry_id = entry_res.json()["id"]

        start_res = client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            json={"activity_type_id": activity_map["sleep"], "details": {"sleep_type": "낮잠"}},
        )
        assert start_res.status_code == 201
        started_timer_id = start_res.json()["id"]

        stop_res = client.post(f"/api/trackers/{tracker_id}/timers/{started_timer_id}/stop")
        assert stop_res.status_code == 200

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
    assert {
        "tracker_id": tracker_id,
        "reason": "entry_created",
        "entry_id": created_entry_id,
        "origin_client_id": None,
    } in payloads
    assert {
        "tracker_id": tracker_id,
        "reason": "timer_started",
        "entry_id": started_timer_id,
        "origin_client_id": None,
    } in payloads
    assert {
        "tracker_id": tracker_id,
        "reason": "timer_stopped",
        "entry_id": started_timer_id,
        "origin_client_id": None,
    } in payloads


def test_sse_broadcasts_origin_client_id_from_x_client_id_header(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _owner, editor, viewer, _outsider = _setup_tracker(client, db_session)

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

    headers = {"X-Client-Id": "tab-alpha-123"}
    t0 = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(_consume_sse)
        assert connected_event.wait(timeout=3.0), "SSE stream did not emit connected event"

        _login_as(client, db_session, editor)

        # 1. POST /entries
        create_res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            headers=headers,
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": t0.isoformat(),
                "details": {"amount_ml": 150},
            },
        )
        assert create_res.status_code == 201
        entry_id = create_res.json()["id"]

        # 2. PATCH /entries/{id}
        assert (
            client.patch(
                f"/api/trackers/{tracker_id}/entries/{entry_id}",
                headers=headers,
                json={"memo": "updated"},
            ).status_code
            == 200
        )

        # 3. DELETE /entries/{id}
        assert (
            client.delete(
                f"/api/trackers/{tracker_id}/entries/{entry_id}",
                headers=headers,
            ).status_code
            == 200
        )

        # 4. POST /entries/{id}/restore
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/entries/{entry_id}/restore",
                headers=headers,
            ).status_code
            == 200
        )

        # 5. POST /timers/start
        start_res = client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            headers=headers,
            json={"activity_type_id": activity_map["sleep"], "details": {"sleep_type": "낮잠"}},
        )
        assert start_res.status_code == 201
        timer_id = start_res.json()["id"]

        # 6. PATCH /timers/{id}
        assert (
            client.patch(
                f"/api/trackers/{tracker_id}/timers/{timer_id}",
                headers=headers,
                json={"memo": "sleepy"},
            ).status_code
            == 200
        )

        # 7. POST /timers/{id}/stop
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/timers/{timer_id}/stop",
                headers=headers,
            ).status_code
            == 200
        )

        # 8. POST /timers/start + DELETE /timers/{id} (cancel)
        cancel_start_res = client.post(
            f"/api/trackers/{tracker_id}/timers/start",
            headers={"X-Client-Id": "   "},
            json={"activity_type_id": activity_map["breastfeeding"], "details": {"side": "좌"}},
        )
        assert cancel_start_res.status_code == 201
        cancel_timer_id = cancel_start_res.json()["id"]

        assert (
            client.delete(
                f"/api/trackers/{tracker_id}/timers/{cancel_timer_id}",
                headers=headers,
            ).status_code
            == 200
        )

        _login_as(client, db_session, _owner)
        assert (
            client.patch(
                f"/api/admin/members/{viewer.id}",
                json={"is_active": False},
            ).status_code
            == 200
        )
        future.result(timeout=3.0)

    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    payloads = [json.loads(dl) for dl in data_lines if dl.strip()]
    expected = [
        {"tracker_id": tracker_id, "reason": "entry_created", "entry_id": entry_id, "origin_client_id": "tab-alpha-123"},
        {"tracker_id": tracker_id, "reason": "entry_updated", "entry_id": entry_id, "origin_client_id": "tab-alpha-123"},
        {"tracker_id": tracker_id, "reason": "entry_deleted", "entry_id": entry_id, "origin_client_id": "tab-alpha-123"},
        {"tracker_id": tracker_id, "reason": "entry_restored", "entry_id": entry_id, "origin_client_id": "tab-alpha-123"},
        {"tracker_id": tracker_id, "reason": "timer_started", "entry_id": timer_id, "origin_client_id": "tab-alpha-123"},
        {"tracker_id": tracker_id, "reason": "timer_updated", "entry_id": timer_id, "origin_client_id": "tab-alpha-123"},
        {"tracker_id": tracker_id, "reason": "timer_stopped", "entry_id": timer_id, "origin_client_id": "tab-alpha-123"},
        {"tracker_id": tracker_id, "reason": "timer_started", "entry_id": cancel_timer_id, "origin_client_id": None},
        {"tracker_id": tracker_id, "reason": "timer_cancelled", "entry_id": cancel_timer_id, "origin_client_id": "tab-alpha-123"},
    ]
    for item in expected:
        assert item in payloads


def test_patch_timer_noop_preserves_updater_and_stop_updates_it(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, _viewer, _outsider = _setup_tracker(
        client, db_session
    )
    t0 = datetime(2026, 12, 17, 21, 0, tzinfo=UTC)

    _login_as(client, db_session, owner)
    start_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": t0.isoformat(),
            "memo": "밤잠",
            "details": {"sleep_type": "밤잠"},
        },
    )
    assert start_res.status_code == 201
    started = start_res.json()
    assert started["created_at"] == started["updated_at"]

    # Another Member sends identical values to PATCH /timers/{id} -> no-op
    _login_as(client, db_session, editor)
    noop_res = client.patch(
        f"/api/trackers/{tracker_id}/timers/{started['id']}",
        json={
            "started_at": t0.isoformat(),
            "memo": " 밤잠 ",
            "details": {"sleep_type": "밤잠"},
        },
    )
    assert noop_res.status_code == 200
    noop_body = noop_res.json()
    assert noop_body["updated_by"] == owner.id
    assert noop_body["updated_by_name"] == owner.display_name
    assert noop_body["updated_at"] == started["updated_at"]

    # Another Member stops the timer -> updated_by becomes editor
    stop_res = client.post(
        f"/api/trackers/{tracker_id}/timers/{started['id']}/stop",
        json={"ended_at": (t0 + timedelta(hours=7)).isoformat()},
    )
    assert stop_res.status_code == 200
    stopped = stop_res.json()
    assert stopped["ended_at"] is not None
    assert stopped["updated_by"] == editor.id
    assert stopped["updated_by_name"] == editor.display_name
    assert stopped["updated_at"] >= started["updated_at"]


