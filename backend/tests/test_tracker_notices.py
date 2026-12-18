import json
import threading
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.models import Member, Subject, Tracker, TrackerNotice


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
) -> tuple[int, Member, Member, Member, Member]:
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

    for member, role in ((editor, "Editor"), (viewer, "Viewer")):
        res = client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": member.id, "role": role},
        )
        assert res.status_code == 201

    return tracker_id, owner, editor, viewer, outsider


def test_tracker_notices_table_and_cascade_delete(db_session: Session) -> None:
    inspector = inspect(db_session.bind)
    assert inspector.has_table("tracker_notices")

    columns = {col["name"] for col in inspector.get_columns("tracker_notices")}
    assert {
        "id",
        "tracker_id",
        "content",
        "level",
        "display_order",
        "created_by",
        "updated_by",
        "created_at",
        "updated_at",
    }.issubset(columns)

    member = Member(email="parent@family.org", display_name="부모", is_active=True)
    subject = Subject(name="장현")
    db_session.add_all([member, subject])
    db_session.flush()

    tracker = Tracker(subject_id=subject.id, category="babycare", name="장현 육아")
    db_session.add(tracker)
    db_session.flush()

    notice = TrackerNotice(
        tracker_id=tracker.id,
        content="식사 간격은 4~5시간 유지",
        level="warn",
        display_order=0,
        created_by=member.id,
        updated_by=member.id,
    )
    db_session.add(notice)
    db_session.commit()
    notice_id = notice.id

    db_session.delete(tracker)
    db_session.commit()
    assert db_session.get(TrackerNotice, notice_id) is None


def test_list_notices_rbac_and_ordering(client: TestClient, db_session: Session) -> None:
    tracker_id, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    for member in (owner, editor, viewer):
        _login_as(client, db_session, member)
        res = client.get(f"/api/trackers/{tracker_id}/notices")
        assert res.status_code == 200
        assert res.json() == []

    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/notices").status_code == 404


def test_create_notice_rbac_validation_and_limit(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    payload = {"content": "  식사 간격은 4~5시간 유지\n간식 금지  ", "level": "warn"}

    # Viewer -> 403, Outsider -> 404
    _login_as(client, db_session, viewer)
    assert client.post(f"/api/trackers/{tracker_id}/notices", json=payload).status_code == 403

    _login_as(client, db_session, outsider)
    assert client.post(f"/api/trackers/{tracker_id}/notices", json=payload).status_code == 404

    # Editor creates first notice
    _login_as(client, db_session, editor)
    res1 = client.post(f"/api/trackers/{tracker_id}/notices", json=payload)
    assert res1.status_code == 201
    n1 = res1.json()
    assert n1["tracker_id"] == tracker_id
    assert n1["content"] == "식사 간격은 4~5시간 유지\n간식 금지"
    assert n1["level"] == "warn"
    assert n1["display_order"] == 0
    assert n1["created_by"] == editor.id
    assert n1["updated_by"] == editor.id

    # Owner creates second notice with default level='normal'
    _login_as(client, db_session, owner)
    res2 = client.post(
        f"/api/trackers/{tracker_id}/notices",
        json={"content": "분유는 미지근하게"},
    )
    assert res2.status_code == 201
    n2 = res2.json()
    assert n2["level"] == "normal"
    assert n2["display_order"] == 1

    # Validation errors -> 422
    assert (
        client.post(f"/api/trackers/{tracker_id}/notices", json={"content": "   \n  "}).status_code
        == 422
    )
    assert (
        client.post(f"/api/trackers/{tracker_id}/notices", json={"content": "가" * 301}).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/notices",
            json={"content": "유효", "level": "urgent"},
        ).status_code
        == 422
    )

    # Exactly 300 chars is allowed
    res300 = client.post(
        f"/api/trackers/{tracker_id}/notices",
        json={"content": "가" * 300},
    )
    assert res300.status_code == 201

    # Fill up to 20 notices, 21st -> 422
    for idx in range(3, 20):
        r = client.post(
            f"/api/trackers/{tracker_id}/notices",
            json={"content": f"공지 {idx}"},
        )
        assert r.status_code == 201

    over_limit = client.post(
        f"/api/trackers/{tracker_id}/notices",
        json={"content": "21번째 공지"},
    )
    assert over_limit.status_code == 422

    # GET returns all 20 in (display_order, id) order
    listed = client.get(f"/api/trackers/{tracker_id}/notices").json()
    assert len(listed) == 20
    assert [item["display_order"] for item in listed] == list(range(20))


def test_update_and_delete_notice_rbac_and_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    # Create a second tracker owned by owner to test cross-tracker isolation
    _login_as(client, db_session, owner)
    other_sub = client.post("/api/subjects", json={"name": "장준"}).json()
    other_tracker_id = client.post(
        "/api/trackers",
        json={"subject_id": other_sub["id"], "category": "babycare", "name": "장준 육아"},
    ).json()["id"]
    other_notice_id = client.post(
        f"/api/trackers/{other_tracker_id}/notices",
        json={"content": "다른 트래커 공지"},
    ).json()["id"]

    created = client.post(
        f"/api/trackers/{tracker_id}/notices",
        json={"content": "초기 공지", "level": "normal"},
    ).json()
    notice_id = created["id"]

    # Viewer -> 403, Outsider -> 404
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/notices/{notice_id}",
            json={"content": "수정 시도"},
        ).status_code
        == 403
    )
    assert client.delete(f"/api/trackers/{tracker_id}/notices/{notice_id}").status_code == 403

    _login_as(client, db_session, outsider)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/notices/{notice_id}",
            json={"content": "수정 시도"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/trackers/{tracker_id}/notices/{notice_id}").status_code == 404

    # Editor partially updates content, then Owner updates level
    _login_as(client, db_session, editor)
    patch1 = client.patch(
        f"/api/trackers/{tracker_id}/notices/{notice_id}",
        json={"content": "  줄1\n줄2  "},
    )
    assert patch1.status_code == 200
    assert patch1.json()["content"] == "줄1\n줄2"
    assert patch1.json()["level"] == "normal"
    assert patch1.json()["updated_by"] == editor.id

    _login_as(client, db_session, owner)
    patch2 = client.patch(
        f"/api/trackers/{tracker_id}/notices/{notice_id}",
        json={"level": "warn"},
    )
    assert patch2.status_code == 200
    assert patch2.json()["content"] == "줄1\n줄2"
    assert patch2.json()["level"] == "warn"
    assert patch2.json()["updated_by"] == owner.id

    # Validation errors on PATCH -> 422
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/notices/{notice_id}",
            json={"content": None},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/notices/{notice_id}",
            json={"level": None},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/notices/{notice_id}",
            json={"content": "   "},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/notices/{notice_id}",
            json={"content": "가" * 301},
        ).status_code
        == 422
    )

    # Cross-tracker or missing notice -> 404
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/notices/{other_notice_id}",
            json={"content": "교차 수정"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/trackers/{tracker_id}/notices/{other_notice_id}").status_code == 404

    # Delete succeeds -> 204, second delete -> 404
    assert client.delete(f"/api/trackers/{tracker_id}/notices/{notice_id}").status_code == 204
    assert client.delete(f"/api/trackers/{tracker_id}/notices/{notice_id}").status_code == 404
    assert client.get(f"/api/trackers/{tracker_id}/notices").json() == []


def test_reorder_notices_rbac_and_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    # Empty reorder succeeds -> []
    _login_as(client, db_session, editor)
    empty_res = client.put(
        f"/api/trackers/{tracker_id}/notices/reorder",
        json={"notice_ids": []},
    )
    assert empty_res.status_code == 200
    assert empty_res.json() == []

    n1 = client.post(f"/api/trackers/{tracker_id}/notices", json={"content": "첫째"}).json()
    n2 = client.post(f"/api/trackers/{tracker_id}/notices", json={"content": "둘째"}).json()
    n3 = client.post(f"/api/trackers/{tracker_id}/notices", json={"content": "셋째"}).json()

    # Viewer -> 403, Outsider -> 404
    _login_as(client, db_session, viewer)
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/notices/reorder",
            json={"notice_ids": [n3["id"], n1["id"], n2["id"]]},
        ).status_code
        == 403
    )

    _login_as(client, db_session, outsider)
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/notices/reorder",
            json={"notice_ids": [n3["id"], n1["id"], n2["id"]]},
        ).status_code
        == 404
    )

    # Validation errors: missing, duplicate, unknown ID -> 422
    _login_as(client, db_session, owner)
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/notices/reorder",
            json={"notice_ids": [n1["id"], n2["id"]]},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/notices/reorder",
            json={"notice_ids": [n1["id"], n1["id"], n2["id"]]},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/notices/reorder",
            json={"notice_ids": [n1["id"], n2["id"], n3["id"], 99999]},
        ).status_code
        == 422
    )

    # Valid reorder -> 200 and persisted
    reorder_res = client.put(
        f"/api/trackers/{tracker_id}/notices/reorder",
        json={"notice_ids": [n3["id"], n1["id"], n2["id"]]},
    )
    assert reorder_res.status_code == 200
    reordered = reorder_res.json()
    assert [item["id"] for item in reordered] == [n3["id"], n1["id"], n2["id"]]
    assert [item["display_order"] for item in reordered] == [0, 1, 2]

    listed = client.get(f"/api/trackers/{tracker_id}/notices").json()
    assert [item["id"] for item in listed] == [n3["id"], n1["id"], n2["id"]]


def test_sse_broadcasts_notices_updated_on_all_writes(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, editor, viewer, _ = _setup_tracker(client, db_session)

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

        _login_as(client, db_session, editor)
        created = client.post(
            f"/api/trackers/{tracker_id}/notices",
            json={"content": "식사 2시간 전 간식 금지", "level": "warn"},
        )
        assert created.status_code == 201
        notice_id = created.json()["id"]

        assert (
            client.patch(
                f"/api/trackers/{tracker_id}/notices/{notice_id}",
                json={"content": "식사 2시간 전 간식 금지!"},
            ).status_code
            == 200
        )
        assert (
            client.put(
                f"/api/trackers/{tracker_id}/notices/reorder",
                json={"notice_ids": [notice_id]},
            ).status_code
            == 200
        )
        assert client.delete(f"/api/trackers/{tracker_id}/notices/{notice_id}").status_code == 204

        # Close stream by deactivating viewer
        _login_as(client, db_session, owner)
        assert (
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False}).status_code
            == 200
        )
        future.result(timeout=3.0)

    event_lines = [line for line in received_lines if line == "event: notices_updated"]
    assert len(event_lines) == 4
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    payloads = [json.loads(dl) for dl in data_lines if dl.strip()]
    notice_payloads = [p for p in payloads if "reason" in p]
    assert notice_payloads == [
        {"tracker_id": tracker_id, "reason": "created", "notice_id": notice_id},
        {"tracker_id": tracker_id, "reason": "updated", "notice_id": notice_id},
        {"tracker_id": tracker_id, "reason": "reordered"},
        {"tracker_id": tracker_id, "reason": "deleted", "notice_id": notice_id},
    ]
