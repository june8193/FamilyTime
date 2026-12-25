import json
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from alembic import command
from app.auth.sessions import create_db_session
from app.models import ActivityType, Member, RoutineRule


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

    for member, role in ((editor, "Editor"), (viewer, "Viewer")):
        res = client.post(
            f"/api/trackers/{tracker_id}/members",
            json={"member_id": member.id, "role": role},
        )
        assert res.status_code == 201

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, editor, viewer, outsider


def test_list_routine_rules_rbac_and_empty(client: TestClient, db_session: Session) -> None:
    tracker_id, _, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    for member in (owner, editor, viewer):
        _login_as(client, db_session, member)
        res = client.get(f"/api/trackers/{tracker_id}/routine-rules")
        assert res.status_code == 200
        assert res.json() == []

    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/routine-rules").status_code == 404


def test_create_routine_rule_rbac_ordering_and_cascade(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    elapsed_payload = {
        "name": "  권장 식사  ",
        "intent": "recommended",
        "rule_type": "elapsed_interval",
        "source_activity_type_ids": [activity_map["formula"], activity_map["baby_food"]],
        "target_activity_type_ids": [activity_map["formula"], activity_map["baby_food"]],
        "anchor": "start",
        "min_minutes": 180,
        "max_minutes": 240,
        "active_window_start": "07:00",
        "active_window_end": "21:00",
        "message": "  수유/이유식 시간입니다  ",
    }

    # Viewer -> 403, Outsider -> 404
    _login_as(client, db_session, viewer)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=elapsed_payload).status_code == 403

    _login_as(client, db_session, outsider)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=elapsed_payload).status_code == 404

    # Editor creates elapsed_interval rule -> display_order 0
    _login_as(client, db_session, editor)
    res1 = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=elapsed_payload)
    assert res1.status_code == 201
    r1 = res1.json()
    assert r1["name"] == "권장 식사"
    assert r1["message"] == "수유/이유식 시간입니다"
    assert r1["display_order"] == 0
    assert r1["is_enabled"] is True
    assert r1["created_by"] == editor.id
    assert r1["updated_by"] == editor.id

    # Owner creates daily_window rule (overnight) -> display_order 1
    _login_as(client, db_session, owner)
    daily_payload = {
        "name": "저녁 간식 제한",
        "intent": "restricted",
        "rule_type": "daily_window",
        "source_activity_type_ids": [],
        "target_activity_type_ids": [activity_map["baby_food"]],
        "daily_start": "21:00",
        "daily_end": "06:00",
        "message": "취침 전 간식 제한",
        "is_enabled": False,
    }
    res2 = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=daily_payload)
    assert res2.status_code == 201
    r2 = res2.json()
    assert r2["display_order"] == 1
    assert r2["is_enabled"] is False

    # GET returns ordered by (display_order, id)
    list_res = client.get(f"/api/trackers/{tracker_id}/routine-rules")
    assert list_res.status_code == 200
    assert [item["id"] for item in list_res.json()] == [r1["id"], r2["id"]]

    # Deleting Tracker cascades to routine_rules
    assert client.delete(f"/api/trackers/{tracker_id}").status_code == 204
    assert db_session.scalars(select(RoutineRule).where(RoutineRule.tracker_id == tracker_id)).all() == []


def test_create_routine_rule_cross_validation_and_cap(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, _, _ = _setup_tracker(client, db_session)

    # Create a second tracker and a custom activity type on it, plus an inactive custom activity on tracker 1
    _login_as(client, db_session, owner)
    other_tracker_id = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "장준 육아"},
    ).json()["id"]
    foreign_at = client.post(
        f"/api/trackers/{other_tracker_id}/activity-types",
        json={"name": "특수활동", "supports_timer": False},
    ).json()

    inactive_at = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "비활성활동", "supports_timer": False},
    ).json()
    db_at = db_session.get(ActivityType, inactive_at["id"])
    assert db_at is not None
    db_at.is_active = False
    db_session.commit()

    _login_as(client, db_session, editor)
    base_elapsed = {
        "name": "낮잠 깨시",
        "intent": "recommended",
        "rule_type": "elapsed_interval",
        "source_activity_type_ids": [activity_map["sleep"]],
        "target_activity_type_ids": [],
        "anchor": "end_or_start",
        "min_minutes": 120,
        "max_minutes": 180,
    }

    invalid_cases = [
        {**base_elapsed, "name": "   "},
        {**base_elapsed, "source_activity_type_ids": []},
        {**base_elapsed, "source_activity_type_ids": [foreign_at["id"]]},
        {**base_elapsed, "source_activity_type_ids": [inactive_at["id"]]},
        {**base_elapsed, "target_activity_type_ids": [999999]},
        {**base_elapsed, "anchor": None},
        {**base_elapsed, "min_minutes": 0},
        {**base_elapsed, "min_minutes": 180, "max_minutes": 180},
        {**base_elapsed, "min_minutes": 180, "max_minutes": 2881},
        {**base_elapsed, "active_window_start": "07:00", "active_window_end": None},
        {**base_elapsed, "active_window_start": "07:00", "active_window_end": "07:00"},
        {**base_elapsed, "active_window_start": "24:00", "active_window_end": "07:00"},
        {**base_elapsed, "daily_start": "08:00", "daily_end": "09:00"},
        {
            "name": "고정 시간",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [activity_map["sleep"]],
            "daily_start": "18:00",
            "daily_end": "20:00",
        },
        {
            "name": "고정 시간",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "daily_start": "18:00",
            "daily_end": "18:00",
        },
        {
            "name": "고정 시간",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "daily_start": "9:00",
            "daily_end": "20:00",
        },
        {
            "name": "고정 시간",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "daily_start": "18:00",
            "daily_end": "20:00",
            "min_minutes": 60,
        },
    ]

    for payload in invalid_cases:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}: {res.text}"

    # 30-rule cap per Tracker
    for i in range(30):
        ok_res = client.post(
            f"/api/trackers/{tracker_id}/routine-rules",
            json={
                "name": f"규칙 {i + 1}",
                "intent": "recommended",
                "rule_type": "daily_window",
                "source_activity_type_ids": [],
                "daily_start": "08:00",
                "daily_end": "09:00",
            },
        )
        assert ok_res.status_code == 201

    cap_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "규칙 31",
            "intent": "recommended",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "daily_start": "08:00",
            "daily_end": "09:00",
        },
    )
    assert cap_res.status_code == 422


def test_patch_reorder_and_delete_routine_rules(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    _login_as(client, db_session, owner)
    r1 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "규칙 A",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [activity_map["formula"]],
            "target_activity_type_ids": [activity_map["formula"]],
            "anchor": "start",
            "min_minutes": 180,
            "max_minutes": 240,
        },
    ).json()
    r2 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "규칙 B",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "target_activity_type_ids": [activity_map["baby_food"]],
            "daily_start": "19:00",
            "daily_end": "21:00",
        },
    ).json()

    # Viewer -> 403 on PATCH, PUT /reorder, DELETE
    _login_as(client, db_session, viewer)
    assert client.patch(f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}", json={"is_enabled": False}).status_code == 403
    assert client.put(f"/api/trackers/{tracker_id}/routine-rules/reorder", json={"rule_ids": [r2["id"], r1["id"]]}).status_code == 403
    assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}").status_code == 403

    # Outsider -> 404
    _login_as(client, db_session, outsider)
    assert client.patch(f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}", json={"is_enabled": False}).status_code == 404
    assert client.put(f"/api/trackers/{tracker_id}/routine-rules/reorder", json={"rule_ids": [r2["id"], r1["id"]]}).status_code == 404
    assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}").status_code == 404

    # Editor PATCHes is_enabled and min_minutes
    _login_as(client, db_session, editor)
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}",
        json={"is_enabled": False, "min_minutes": 150, "message": "  새 메시지  "},
    )
    assert patch_res.status_code == 200
    patched = patch_res.json()
    assert patched["is_enabled"] is False
    assert patched["min_minutes"] == 150
    assert patched["message"] == "새 메시지"
    assert patched["updated_by"] == editor.id

    # Invalid PATCH violating cross-field invariant -> 422
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}",
            json={"min_minutes": 250},
        ).status_code
        == 422
    )

    # PUT /reorder mismatch / duplicates -> 422
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/routine-rules/reorder",
            json={"rule_ids": [r1["id"]]},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/trackers/{tracker_id}/routine-rules/reorder",
            json={"rule_ids": [r1["id"], r1["id"]]},
        ).status_code
        == 422
    )

    # Valid PUT /reorder -> persists 0..N-1
    reorder_res = client.put(
        f"/api/trackers/{tracker_id}/routine-rules/reorder",
        json={"rule_ids": [r2["id"], r1["id"]]},
    )
    assert reorder_res.status_code == 200
    reordered = reorder_res.json()
    assert [item["id"] for item in reordered] == [r2["id"], r1["id"]]
    assert [item["display_order"] for item in reordered] == [0, 1]

    list_after = client.get(f"/api/trackers/{tracker_id}/routine-rules").json()
    assert [item["id"] for item in list_after] == [r2["id"], r1["id"]]

    # DELETE -> 204, missing -> 404
    assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}").status_code == 204
    assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}").status_code == 404
    assert [item["id"] for item in client.get(f"/api/trackers/{tracker_id}/routine-rules").json()] == [r2["id"]]


def test_sse_broadcasts_routine_rules_updated_on_all_writes(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, _ = _setup_tracker(client, db_session)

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
            f"/api/trackers/{tracker_id}/routine-rules",
            json={
                "name": "권장 식사",
                "intent": "recommended",
                "rule_type": "elapsed_interval",
                "source_activity_type_ids": [activity_map["formula"]],
                "anchor": "start",
                "min_minutes": 180,
            },
        )
        assert created.status_code == 201
        rule_id = created.json()["id"]

        assert (
            client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                json={"is_enabled": False},
            ).status_code
            == 200
        )
        assert (
            client.put(
                f"/api/trackers/{tracker_id}/routine-rules/reorder",
                json={"rule_ids": [rule_id]},
            ).status_code
            == 200
        )
        assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}").status_code == 204

        # Close stream by deactivating viewer
        _login_as(client, db_session, owner)
        assert (
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False}).status_code
            == 200
        )
        future.result(timeout=3.0)

    event_lines = [line for line in received_lines if line == "event: routine_rules_updated"]
    assert len(event_lines) == 4
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    reasons = [json.loads(dl).get("reason") for dl in data_lines if dl.strip()]
    assert [r for r in reasons if r is not None] == [
        "rule_created",
        "rule_updated",
        "rules_reordered",
        "rule_deleted",
    ]


def test_source_activity_filters_column_and_default_empty_dict(
    client: TestClient, db_session: Session, db_engine: Engine
) -> None:
    columns = {col["name"]: col for col in inspect(db_engine).get_columns("routine_rules")}
    assert "source_activity_filters" in columns
    assert columns["source_activity_filters"]["nullable"] is False

    tracker_id, activity_map, _, editor, _, _ = _setup_tracker(client, db_session)
    _login_as(client, db_session, editor)

    res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "수면 규칙",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [activity_map["sleep"]],
            "anchor": "end_or_start",
            "min_minutes": 120,
        },
    )
    assert res.status_code == 201
    created = res.json()
    assert created["source_activity_filters"] == {}

    listed = client.get(f"/api/trackers/{tracker_id}/routine-rules")
    assert listed.status_code == 200
    assert listed.json()[0]["source_activity_filters"] == {}


def test_source_activity_filters_normalization_and_structural_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _, editor, _, _ = _setup_tracker(client, db_session)
    _login_as(client, db_session, editor)
    sleep_id = activity_map["sleep"]
    formula_id = activity_map["formula"]

    # Deduplicates option values preserving order
    res1 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "낮잠 깨시",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "source_activity_filters": {str(sleep_id): {"sleep_type": ["밤잠", "낮잠", "밤잠"]}},
            "anchor": "end_or_start",
            "min_minutes": 120,
        },
    )
    assert res1.status_code == 201
    assert res1.json()["source_activity_filters"] == {
        str(sleep_id): {"sleep_type": ["밤잠", "낮잠"]}
    }

    # Prunes empty per-activity filter dict
    res2 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "전체 수면",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "source_activity_filters": {str(sleep_id): {}},
            "anchor": "end_or_start",
            "min_minutes": 120,
        },
    )
    assert res2.status_code == 201
    assert res2.json()["source_activity_filters"] == {}

    # Rejects non-empty filters on daily_window and keys not in source_activity_type_ids
    invalid_payloads = [
        {
            "name": "고정 시간",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "source_activity_filters": {str(sleep_id): {"sleep_type": ["밤잠"]}},
            "daily_start": "21:00",
            "daily_end": "06:00",
        },
        {
            "name": "없는 활동 키",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "source_activity_filters": {str(formula_id): {"sleep_type": ["밤잠"]}},
            "anchor": "start",
            "min_minutes": 120,
        },
        {
            "name": "비정수 키",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "source_activity_filters": {"abc": {"sleep_type": ["밤잠"]}},
            "anchor": "start",
            "min_minutes": 120,
        },
        {
            "name": "선행 0 키",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "source_activity_filters": {f"0{sleep_id}": {"sleep_type": ["밤잠"]}},
            "anchor": "start",
            "min_minutes": 120,
        },
    ]
    for payload in invalid_payloads:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}: {res.text}"


def test_source_activity_filters_predefined_and_custom_select_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, _, _ = _setup_tracker(client, db_session)

    _login_as(client, db_session, owner)
    custom_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "체온 측정",
            "supports_timer": False,
            "field_schema": [
                {"key": "temp", "label": "체온", "type": "number", "required": True},
                {
                    "key": "mood",
                    "label": "기분",
                    "type": "select",
                    "required": True,
                    "options": ["좋음", "보통", "보챔"],
                    "display_mode": "chip",
                },
                {"key": "fever_patch", "label": "해열패치", "type": "boolean", "required": False},
            ],
        },
    )
    assert custom_res.status_code == 201
    custom_id = custom_res.json()["id"]

    _login_as(client, db_session, editor)
    valid_cases = [
        (activity_map["sleep"], {"sleep_type": ["밤잠"]}),
        (activity_map["diaper"], {"diaper_type": ["대변", "혼합"]}),
        (activity_map["breastfeeding"], {"side": ["좌"]}),
        (custom_id, {"mood": ["보챔"]}),
    ]
    for idx, (aid, filters) in enumerate(valid_cases):
        res = client.post(
            f"/api/trackers/{tracker_id}/routine-rules",
            json={
                "name": f"유효 필터 {idx}",
                "intent": "recommended",
                "rule_type": "elapsed_interval",
                "source_activity_type_ids": [aid],
                "source_activity_filters": {str(aid): filters},
                "anchor": "start",
                "min_minutes": 60,
            },
        )
        assert res.status_code == 201, res.text
        assert res.json()["source_activity_filters"] == {str(aid): filters}

    invalid_cases = [
        (activity_map["sleep"], {"sleep_type": []}),
        (activity_map["sleep"], {"side": ["좌"]}),
        (activity_map["sleep"], {"sleep_type": ["쪽잠"]}),
        (activity_map["formula"], {"amount_ml": ["160"]}),
        (custom_id, {"temp": ["37.5"]}),
        (custom_id, {"mood": ["화남"]}),
        (custom_id, {"mood": []}),
    ]
    for aid, filters in invalid_cases:
        res = client.post(
            f"/api/trackers/{tracker_id}/routine-rules",
            json={
                "name": "무효 필터",
                "intent": "recommended",
                "rule_type": "elapsed_interval",
                "source_activity_type_ids": [aid],
                "source_activity_filters": {str(aid): filters},
                "anchor": "start",
                "min_minutes": 60,
            },
        )
        assert res.status_code == 422, f"Expected 422 for ({aid}, {filters}), got {res.status_code}: {res.text}"


def test_patch_source_activity_filters_partial_update_invariants(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _, editor, viewer, outsider = _setup_tracker(client, db_session)
    sleep_id = activity_map["sleep"]
    formula_id = activity_map["formula"]

    _login_as(client, db_session, editor)
    created = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "낮잠 깨시",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "source_activity_filters": {str(sleep_id): {"sleep_type": ["밤잠"]}},
            "anchor": "end_or_start",
            "min_minutes": 120,
        },
    )
    assert created.status_code == 201
    rule_id = created.json()["id"]

    # Viewer -> 403, Outsider -> 404
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json={"source_activity_filters": {}},
        ).status_code
        == 403
    )
    _login_as(client, db_session, outsider)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json={"source_activity_filters": {}},
        ).status_code
        == 404
    )

    _login_as(client, db_session, editor)
    # Valid PATCH normalizes and persists
    patch_ok = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
        json={"source_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠", "낮잠"]}}},
    )
    assert patch_ok.status_code == 200
    assert patch_ok.json()["source_activity_filters"] == {
        str(sleep_id): {"sleep_type": ["낮잠"]}
    }

    # Invalid PATCHes -> 422
    invalid_patches = [
        {"source_activity_filters": None},
        {"source_activity_type_ids": [formula_id]},
        {
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "anchor": None,
            "min_minutes": None,
            "daily_start": "21:00",
            "daily_end": "06:00",
        },
        {"source_activity_filters": {str(sleep_id): {"sleep_type": ["쪽잠"]}}},
    ]
    for patch_body in invalid_patches:
        res = client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json=patch_body,
        )
        assert res.status_code == 422, f"Expected 422 for {patch_body}, got {res.status_code}: {res.text}"


def test_count_interval_columns_create_and_list_compatibility(
    client: TestClient, db_session: Session, db_engine: Engine
) -> None:
    columns = {col["name"]: col for col in inspect(db_engine).get_columns("routine_rules")}
    assert "target_activity_filters" in columns
    assert columns["target_activity_filters"]["nullable"] is False
    assert "target_count" in columns
    assert columns["target_count"]["nullable"] is True

    tracker_id, activity_map, _, editor, _, _ = _setup_tracker(client, db_session)
    bath_id = activity_map["bath"]
    sleep_id = activity_map["sleep"]

    _login_as(client, db_session, editor)

    # Existing elapsed_interval rule exposes default target_activity_filters={} and target_count=None
    elapsed_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "수면 깨시",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "anchor": "end_or_start",
            "min_minutes": 120,
        },
    )
    assert elapsed_res.status_code == 201
    assert elapsed_res.json()["target_activity_filters"] == {}
    assert elapsed_res.json()["target_count"] is None

    # Create count_interval rule: 물목욕 3회 누적 -> 거품목욕
    count_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "거품목욕 주기",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "source_activity_filters": {str(bath_id): {"bath_type": ["물목욕"]}},
            "target_activity_type_ids": [bath_id],
            "target_activity_filters": {str(bath_id): {"bath_type": ["거품목욕"]}},
            "target_count": 3,
            "active_window_start": "08:00",
            "active_window_end": "21:00",
            "message": "물목욕 3회 후 거품목욕 권장",
        },
    )
    assert count_res.status_code == 201, count_res.text
    created = count_res.json()
    assert created["rule_type"] == "count_interval"
    assert created["source_activity_type_ids"] == [bath_id]
    assert created["source_activity_filters"] == {str(bath_id): {"bath_type": ["물목욕"]}}
    assert created["target_activity_type_ids"] == [bath_id]
    assert created["target_activity_filters"] == {str(bath_id): {"bath_type": ["거품목욕"]}}
    assert created["target_count"] == 3
    assert created["active_window_start"] == "08:00"
    assert created["active_window_end"] == "21:00"
    assert created["anchor"] is None
    assert created["min_minutes"] is None
    assert created["max_minutes"] is None
    assert created["daily_start"] is None
    assert created["daily_end"] is None

    listed = client.get(f"/api/trackers/{tracker_id}/routine-rules")
    assert listed.status_code == 200
    items = listed.json()
    assert len(items) == 2
    assert items[1]["target_activity_filters"] == {str(bath_id): {"bath_type": ["거품목욕"]}}
    assert items[1]["target_count"] == 3


def test_count_interval_and_legacy_cross_field_invariants(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _, editor, _, _ = _setup_tracker(client, db_session)
    bath_id = activity_map["bath"]
    sleep_id = activity_map["sleep"]

    _login_as(client, db_session, editor)

    base_count = {
        "name": "거품목욕 주기",
        "intent": "recommended",
        "rule_type": "count_interval",
        "source_activity_type_ids": [bath_id],
        "target_activity_type_ids": [sleep_id],
        "target_count": 3,
    }

    invalid_count_payloads = [
        {**base_count, "source_activity_type_ids": []},
        {**base_count, "target_activity_type_ids": []},
        {**base_count, "target_count": None},
        {**base_count, "target_count": 0},
        {**base_count, "target_count": 100},
        {**base_count, "anchor": "start"},
        {**base_count, "min_minutes": 60},
        {**base_count, "max_minutes": 120},
        {**base_count, "daily_start": "08:00", "daily_end": "20:00"},
        {**base_count, "active_window_start": "08:00"},
        {**base_count, "active_window_start": "08:00", "active_window_end": "08:00"},
    ]
    for payload in invalid_count_payloads:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}"

    # Boundary target_count values 1 and 99 succeed
    for boundary in (1, 99):
        res = client.post(
            f"/api/trackers/{tracker_id}/routine-rules",
            json={**base_count, "name": f"경계 {boundary}", "target_count": boundary},
        )
        assert res.status_code == 201, res.text

    # elapsed_interval rejects non-empty target_activity_filters / target_count; daily_window rejects target_count
    invalid_legacy_payloads = [
        {
            "name": "수면 깨시",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "target_activity_type_ids": [bath_id],
            "target_activity_filters": {str(bath_id): {"bath_type": ["물목욕"]}},
            "anchor": "start",
            "min_minutes": 120,
        },
        {
            "name": "수면 깨시",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "target_count": 2,
            "anchor": "start",
            "min_minutes": 120,
        },
        {
            "name": "야간 제한",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "target_count": 1,
            "daily_start": "21:00",
            "daily_end": "06:00",
        },
    ]
    for payload in invalid_legacy_payloads:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}"


def test_count_interval_filters_validation_and_source_target_conflict(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _, editor, _, _ = _setup_tracker(client, db_session)
    bath_id = activity_map["bath"]
    sleep_id = activity_map["sleep"]
    formula_id = activity_map["formula"]

    _login_as(client, db_session, editor)

    # Deduplication and empty field-map stripping on target_activity_filters
    res_ok = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "거품목욕 주기",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "source_activity_filters": {str(bath_id): {"bath_type": ["물목욕", "물목욕"]}},
            "target_activity_type_ids": [bath_id, bath_id],
            "target_activity_filters": {
                str(bath_id): {"bath_type": ["거품목욕", "거품목욕"]},
                str(sleep_id): {},
            },
            "target_count": 3,
        },
    )
    assert res_ok.status_code == 201, res_ok.text
    assert res_ok.json()["target_activity_type_ids"] == [bath_id]
    assert res_ok.json()["target_activity_filters"] == {
        str(bath_id): {"bath_type": ["거품목욕"]}
    }

    # Same ID with unfiltered source vs filtered target is NOT a conflict
    res_diff_filter = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "목욕 필터 분리",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "source_activity_filters": {},
            "target_activity_type_ids": [bath_id],
            "target_activity_filters": {str(bath_id): {"bath_type": ["거품목욕"]}},
            "target_count": 3,
        },
    )
    assert res_diff_filter.status_code == 201, res_diff_filter.text

    # Structural, semantic, and conflict 422s
    invalid_payloads = [
        # Key not in target_activity_type_ids
        {
            "name": "잘못된 타겟 키",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "target_activity_type_ids": [sleep_id],
            "target_activity_filters": {str(bath_id): {"bath_type": ["거품목욕"]}},
            "target_count": 3,
        },
        # Empty option array in target_activity_filters
        {
            "name": "빈 옵션 배열",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "target_activity_type_ids": [sleep_id],
            "target_activity_filters": {str(sleep_id): {"sleep_type": []}},
            "target_count": 3,
        },
        # Invalid field key for target Activity Type
        {
            "name": "잘못된 필드",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "target_activity_type_ids": [formula_id],
            "target_activity_filters": {str(formula_id): {"amount_ml": ["100"]}},
            "target_count": 3,
        },
        # Invalid option value for target Activity Type
        {
            "name": "잘못된 옵션",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [sleep_id],
            "target_activity_type_ids": [bath_id],
            "target_activity_filters": {str(bath_id): {"bath_type": ["스파목욕"]}},
            "target_count": 3,
        },
        # Conflict: identical IDs without filters
        {
            "name": "충돌 1",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id, sleep_id],
            "target_activity_type_ids": [sleep_id, bath_id],
            "target_count": 2,
        },
        # Conflict: identical IDs and equivalent filters (different option order)
        {
            "name": "충돌 2",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "source_activity_filters": {str(bath_id): {"bath_type": ["물목욕", "거품목욕"]}},
            "target_activity_type_ids": [bath_id],
            "target_activity_filters": {str(bath_id): {"bath_type": ["거품목욕", "물목욕"]}},
            "target_count": 2,
        },
    ]
    for payload in invalid_payloads:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}: {res.text}"


def test_count_interval_patch_reorder_delete_rbac_and_sse(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)
    bath_id = activity_map["bath"]
    sleep_id = activity_map["sleep"]

    # Viewer -> 403, Outsider -> 404 on POST count_interval
    count_payload = {
        "name": "거품목욕 주기",
        "intent": "recommended",
        "rule_type": "count_interval",
        "source_activity_type_ids": [bath_id],
        "source_activity_filters": {str(bath_id): {"bath_type": ["물목욕"]}},
        "target_activity_type_ids": [bath_id],
        "target_activity_filters": {str(bath_id): {"bath_type": ["거품목욕"]}},
        "target_count": 3,
    }
    _login_as(client, db_session, viewer)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=count_payload).status_code == 403
    _login_as(client, db_session, outsider)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=count_payload).status_code == 404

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
        try:
            assert connected_event.wait(timeout=3.0), "SSE stream did not emit connected event"

            _login_as(client, db_session, editor)
            c1 = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=count_payload)
            assert c1.status_code == 201
            r1 = c1.json()

            # Partial PATCH updates target_count, target_activity_filters, active_window
            patched = client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}",
                json={
                    "target_count": 5,
                    "target_activity_filters": {str(bath_id): {"bath_type": ["거품목욕", "거품목욕"]}},
                    "active_window_start": "09:00",
                    "active_window_end": "20:00",
                },
            )
            assert patched.status_code == 200, patched.text
            assert patched.json()["target_count"] == 5
            assert patched.json()["target_activity_filters"] == {
                str(bath_id): {"bath_type": ["거품목욕"]}
            }
            assert patched.json()["active_window_start"] == "09:00"
            assert patched.json()["active_window_end"] == "20:00"

            # Invalid PATCHes -> 422
            for bad_patch in (
                {"target_activity_filters": None},
                {"target_activity_filters": {str(bath_id): {"bath_type": ["스파목욕"]}}},
                {"target_activity_filters": {str(bath_id): {"bath_type": ["물목욕"]}}},
                {"target_count": 0},
                {"rule_type": "elapsed_interval", "anchor": "start", "min_minutes": 60},
            ):
                bad_res = client.patch(
                    f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}",
                    json=bad_patch,
                )
                assert bad_res.status_code == 422, f"Expected 422 for {bad_patch}, got {bad_res.status_code}"

            # Switching count_interval -> elapsed_interval by clearing target_count & target_activity_filters works
            switched = client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}",
                json={
                    "rule_type": "elapsed_interval",
                    "target_count": None,
                    "target_activity_filters": {},
                    "target_activity_type_ids": [sleep_id],
                    "anchor": "start",
                    "min_minutes": 90,
                },
            )
            assert switched.status_code == 200, switched.text
            assert switched.json()["rule_type"] == "elapsed_interval"
            assert switched.json()["target_count"] is None
            assert switched.json()["target_activity_filters"] == {}

            # Reorder and delete
            assert (
                client.put(
                    f"/api/trackers/{tracker_id}/routine-rules/reorder",
                    json={"rule_ids": [r1["id"]]},
                ).status_code
                == 200
            )
            assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{r1['id']}").status_code == 204
        finally:
            _login_as(client, db_session, owner)
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False})
            future.result(timeout=3.0)

    event_lines = [line for line in received_lines if line == "event: routine_rules_updated"]
    assert len(event_lines) == 5
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    reasons = [json.loads(dl).get("reason") for dl in data_lines if dl.strip()]
    assert [r for r in reasons if r is not None] == [
        "rule_created",
        "rule_updated",
        "rule_updated",
        "rules_reordered",
        "rule_deleted",
    ]


def test_alembic_migration_0018_consecutive_days_upgrade_and_downgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_0018.db"
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(cfg, "0017_tracker_elapsed_summary_keys")

    engine = create_engine(f"sqlite:///{db_file}")
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO trackers (category, name, created_at, updated_at) "
                    "VALUES ('babycare', '아기', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
                )
            )
            tracker_id = conn.execute(text("SELECT id FROM trackers")).scalar_one()
            conn.execute(
                text(
                    "INSERT INTO routine_rules ("
                    "tracker_id, name, intent, rule_type, source_activity_type_ids, "
                    "source_activity_filters, target_activity_type_ids, target_activity_filters, "
                    "is_enabled, display_order, created_at, updated_at"
                    ") VALUES ("
                    ":tid, '기존 규칙', 'recommended', 'elapsed_interval', '[1]', "
                    "'{}', '[1]', '{}', 1, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'"
                    ")"
                ),
                {"tid": tracker_id},
            )

        command.upgrade(cfg, "0019_routine_rule_consecutive_days")

        inspector = inspect(engine)
        columns = {col["name"]: col for col in inspector.get_columns("routine_rules")}
        assert "max_consecutive_days" in columns
        assert columns["max_consecutive_days"]["nullable"] is True
        assert "rest_days" in columns
        assert columns["rest_days"]["nullable"] is True

        with engine.connect() as conn:
            row = conn.execute(
                text("SELECT name, max_consecutive_days, rest_days FROM routine_rules")
            ).one()
            assert row == ("기존 규칙", None, None)

        command.downgrade(cfg, "0017_tracker_elapsed_summary_keys")
        inspector = inspect(engine)
        columns_after = {col["name"] for col in inspector.get_columns("routine_rules")}
        assert "max_consecutive_days" not in columns_after
        assert "rest_days" not in columns_after
    finally:
        engine.dispose()


def _create_ointment_activity_type(client: TestClient, tracker_id: int) -> int:
    res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "연고",
            "supports_timer": False,
            "field_schema": [
                {
                    "key": "ointment_type",
                    "label": "종류",
                    "type": "select",
                    "options": ["스테로이드", "보습제"],
                    "required": True,
                    "display_mode": "chip",
                }
            ],
        },
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_consecutive_days_create_and_validation(client: TestClient, db_session: Session) -> None:
    tracker_id, activity_map, owner, editor, _, _ = _setup_tracker(client, db_session)
    _login_as(client, db_session, owner)

    ointment_id = _create_ointment_activity_type(client, tracker_id)
    bath_id = activity_map["bath"]

    inactive_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "비활성 연고", "supports_timer": False, "field_schema": []},
    )
    assert inactive_res.status_code == 201
    inactive_id = inactive_res.json()["id"]
    db_inactive = db_session.get(ActivityType, inactive_id)
    assert db_inactive is not None
    db_inactive.is_active = False
    db_session.commit()

    other_tracker_res = client.post(
        "/api/trackers",
        json={"category": "babycare", "name": "다른 트래커", "birth_date": "2026-07-01"},
    )
    assert other_tracker_res.status_code == 201
    other_custom_res = client.post(
        f"/api/trackers/{other_tracker_res.json()['id']}/activity-types",
        json={"name": "다른 트래커 연고", "supports_timer": False},
    )
    assert other_custom_res.status_code == 201
    other_bath_id = other_custom_res.json()["id"]

    _login_as(client, db_session, editor)

    res1 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "스테로이드 연고 제한",
            "intent": "restricted",
            "rule_type": "consecutive_days",
            "source_activity_type_ids": [ointment_id],
            "source_activity_filters": {str(ointment_id): {"ointment_type": ["스테로이드"]}},
            "max_consecutive_days": 5,
            "rest_days": 2,
            "message": "5일 연속 사용 후 2일 휴약",
        },
    )
    assert res1.status_code == 201, res1.text
    r1 = res1.json()
    assert r1["rule_type"] == "consecutive_days"
    assert r1["intent"] == "restricted"
    assert r1["source_activity_type_ids"] == [ointment_id]
    assert r1["source_activity_filters"] == {str(ointment_id): {"ointment_type": ["스테로이드"]}}
    assert r1["target_activity_type_ids"] == []
    assert r1["target_activity_filters"] == {}
    assert r1["max_consecutive_days"] == 5
    assert r1["rest_days"] == 2

    res2 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "장기 제한",
            "intent": "restricted",
            "rule_type": "consecutive_days",
            "source_activity_type_ids": [ointment_id],
            "target_activity_type_ids": [ointment_id, bath_id],
            "max_consecutive_days": 90,
            "rest_days": 1,
        },
    )
    assert res2.status_code == 201, res2.text
    assert res2.json()["target_activity_type_ids"] == [ointment_id, bath_id]
    assert res2.json()["max_consecutive_days"] == 90
    assert res2.json()["rest_days"] == 1

    base_valid = {
        "name": "잘못된 규칙",
        "intent": "restricted",
        "rule_type": "consecutive_days",
        "source_activity_type_ids": [ointment_id],
        "max_consecutive_days": 5,
        "rest_days": 2,
    }
    invalid_payloads = [
        {**base_valid, "intent": "recommended"},
        {**base_valid, "source_activity_type_ids": []},
        {**base_valid, "max_consecutive_days": None},
        {**base_valid, "max_consecutive_days": 0},
        {**base_valid, "max_consecutive_days": 91},
        {**base_valid, "rest_days": None},
        {**base_valid, "rest_days": 0},
        {**base_valid, "rest_days": 91},
        {**base_valid, "target_activity_filters": {str(ointment_id): {"ointment_type": ["보습제"]}}},
        {**base_valid, "target_count": 2},
        {**base_valid, "anchor": "start"},
        {**base_valid, "min_minutes": 60},
        {**base_valid, "max_minutes": 120},
        {**base_valid, "active_window_start": "08:00", "active_window_end": "20:00"},
        {**base_valid, "daily_start": "08:00", "daily_end": "20:00"},
        {**base_valid, "source_activity_type_ids": [inactive_id]},
        {**base_valid, "source_activity_type_ids": [other_bath_id]},
        {**base_valid, "target_activity_type_ids": [inactive_id]},
        {**base_valid, "source_activity_filters": {str(ointment_id): {"unknown_field": ["x"]}}},
        {**base_valid, "source_activity_filters": {str(ointment_id): {"ointment_type": ["없는옵션"]}}},
        {
            "name": "간격 규칙",
            "intent": "restricted",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [bath_id],
            "anchor": "start",
            "min_minutes": 60,
            "max_consecutive_days": 3,
        },
        {
            "name": "시간대 규칙",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "daily_start": "21:00",
            "daily_end": "06:00",
            "rest_days": 2,
        },
        {
            "name": "횟수 규칙",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [bath_id],
            "source_activity_filters": {str(bath_id): {"bath_type": ["물목욕"]}},
            "target_activity_type_ids": [bath_id],
            "target_activity_filters": {str(bath_id): {"bath_type": ["거품목욕"]}},
            "target_count": 3,
            "max_consecutive_days": 5,
            "rest_days": 2,
        },
    ]
    for payload in invalid_payloads:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}: {res.text}"


def test_consecutive_days_patch_rbac_and_sse(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _, owner, editor, viewer, outsider = _setup_tracker(client, db_session)
    _login_as(client, db_session, owner)
    ointment_id = _create_ointment_activity_type(client, tracker_id)

    payload = {
        "name": "스테로이드 연고 제한",
        "intent": "restricted",
        "rule_type": "consecutive_days",
        "source_activity_type_ids": [ointment_id],
        "source_activity_filters": {str(ointment_id): {"ointment_type": ["스테로이드"]}},
        "max_consecutive_days": 5,
        "rest_days": 2,
    }

    _login_as(client, db_session, viewer)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload).status_code == 403
    _login_as(client, db_session, outsider)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload).status_code == 404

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
        try:
            assert connected_event.wait(timeout=3.0), "SSE stream did not emit connected event"

            _login_as(client, db_session, editor)
            created = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
            assert created.status_code == 201, created.text
            rule_id = created.json()["id"]

            patched = client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                json={
                    "max_consecutive_days": 7,
                    "rest_days": 3,
                    "target_activity_type_ids": [ointment_id],
                    "is_enabled": False,
                },
            )
            assert patched.status_code == 200, patched.text
            assert patched.json()["max_consecutive_days"] == 7
            assert patched.json()["rest_days"] == 3
            assert patched.json()["target_activity_type_ids"] == [ointment_id]
            assert patched.json()["is_enabled"] is False

            for bad_patch in (
                {"intent": "recommended"},
                {"max_consecutive_days": 0},
                {"rest_days": 91},
                {"target_activity_filters": {str(ointment_id): {"ointment_type": ["보습제"]}}},
                {"anchor": "start"},
                {"rule_type": "elapsed_interval", "anchor": "start", "min_minutes": 60},
            ):
                bad_res = client.patch(
                    f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                    json=bad_patch,
                )
                assert bad_res.status_code == 422, f"Expected 422 for {bad_patch}, got {bad_res.status_code}"

            switched = client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                json={
                    "rule_type": "elapsed_interval",
                    "max_consecutive_days": None,
                    "rest_days": None,
                    "anchor": "start",
                    "min_minutes": 60,
                },
            )
            assert switched.status_code == 200, switched.text
            assert switched.json()["rule_type"] == "elapsed_interval"
            assert switched.json()["max_consecutive_days"] is None
            assert switched.json()["rest_days"] is None

            assert (
                client.put(
                    f"/api/trackers/{tracker_id}/routine-rules/reorder",
                    json={"rule_ids": [rule_id]},
                ).status_code
                == 200
            )
            assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}").status_code == 204
        finally:
            _login_as(client, db_session, owner)
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False})
            future.result(timeout=3.0)

    event_lines = [line for line in received_lines if line == "event: routine_rules_updated"]
    assert len(event_lines) == 5
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    reasons = [json.loads(dl).get("reason") for dl in data_lines if dl.strip()]
    assert [r for r in reasons if r is not None] == [
        "rule_created",
        "rule_updated",
        "rule_updated",
        "rules_reordered",
        "rule_deleted",
    ]


def test_routine_rules_history_endpoint(client: TestClient, db_session: Session) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)
    _login_as(client, db_session, owner)
    ointment_id = _create_ointment_activity_type(client, tracker_id)
    bath_id = activity_map["bath"]

    # Create an elapsed_interval rule and entries -> history still returns []
    _login_as(client, db_session, editor)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/routine-rules",
            json={
                "name": "목욕 간격",
                "intent": "recommended",
                "rule_type": "elapsed_interval",
                "source_activity_type_ids": [bath_id],
                "anchor": "start",
                "min_minutes": 120,
            },
        ).status_code
        == 201
    )

    now = datetime.now(UTC)
    e_recent = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": ointment_id,
            "started_at": (now - timedelta(days=3)).isoformat(),
            "details": {"ointment_type": "스테로이드"},
        },
    )
    assert e_recent.status_code == 201
    e_deleted = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": ointment_id,
            "started_at": (now - timedelta(days=2)).isoformat(),
            "details": {"ointment_type": "스테로이드"},
        },
    )
    assert e_deleted.status_code == 201
    assert (
        client.delete(
            f"/api/trackers/{tracker_id}/entries/{e_deleted.json()['id']}"
        ).status_code
        == 200
    )
    e_other = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": bath_id,
            "started_at": (now - timedelta(days=1)).isoformat(),
            "details": {"bath_type": "물목욕"},
        },
    )
    assert e_other.status_code == 201
    e_too_old = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": ointment_id,
            "started_at": (now - timedelta(days=185)).isoformat(),
            "details": {"ointment_type": "스테로이드"},
        },
    )
    assert e_too_old.status_code == 201

    # No consecutive_days rules -> empty list for members, 404 for outsider
    for member in (owner, editor, viewer):
        _login_as(client, db_session, member)
        res = client.get(f"/api/trackers/{tracker_id}/routine-rules/history")
        assert res.status_code == 200
        assert res.json() == []
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/routine-rules/history").status_code == 404

    # Disabled consecutive_days rule -> still empty list
    _login_as(client, db_session, editor)
    rule_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "스테로이드 연고 제한",
            "intent": "restricted",
            "rule_type": "consecutive_days",
            "source_activity_type_ids": [ointment_id],
            "source_activity_filters": {str(ointment_id): {"ointment_type": ["스테로이드"]}},
            "max_consecutive_days": 5,
            "rest_days": 2,
            "is_enabled": False,
        },
    )
    assert rule_res.status_code == 201
    rule_id = rule_res.json()["id"]
    assert client.get(f"/api/trackers/{tracker_id}/routine-rules/history").json() == []

    # Enable consecutive_days rule -> returns matching non-deleted entries within lookback window
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json={"is_enabled": True},
        ).status_code
        == 200
    )

    for member in (owner, editor, viewer):
        _login_as(client, db_session, member)
        res = client.get(f"/api/trackers/{tracker_id}/routine-rules/history")
        assert res.status_code == 200
        items = res.json()
        assert [item["id"] for item in items] == [e_recent.json()["id"]]
        assert items[0]["activity_type_id"] == ointment_id
        assert items[0]["details"] == {"ointment_type": "스테로이드"}


def test_alembic_migration_0022_daily_goal_upgrade_and_downgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_0022.db"
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(cfg, "0021_seed_workout_benchmark_activity_type")

    engine = create_engine(f"sqlite:///{db_file}")
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO trackers (category, name, created_at, updated_at) "
                    "VALUES ('workout', '내 운동', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
                )
            )
            tracker_id = conn.execute(text("SELECT id FROM trackers")).scalar_one()
            conn.execute(
                text(
                    "INSERT INTO routine_rules ("
                    "tracker_id, name, intent, rule_type, source_activity_type_ids, "
                    "source_activity_filters, target_activity_type_ids, target_activity_filters, "
                    "is_enabled, display_order, created_at, updated_at"
                    ") VALUES ("
                    ":tid, '기존 규칙', 'recommended', 'elapsed_interval', '[1]', "
                    "'{}', '[1]', '{}', 1, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'"
                    ")"
                ),
                {"tid": tracker_id},
            )

        command.upgrade(cfg, "0022_routine_rule_daily_goal")

        inspector = inspect(engine)
        columns = {col["name"]: col for col in inspector.get_columns("routine_rules")}
        assert "target_unit" in columns
        assert columns["target_unit"]["nullable"] is True
        assert "activated_date" in columns
        assert columns["activated_date"]["nullable"] is True

        with engine.connect() as conn:
            row = conn.execute(
                text("SELECT name, target_unit, activated_date FROM routine_rules")
            ).one()
            assert row == ("기존 규칙", None, None)

        command.downgrade(cfg, "0021_seed_workout_benchmark_activity_type")
        inspector = inspect(engine)
        columns_after = {col["name"] for col in inspector.get_columns("routine_rules")}
        assert "target_unit" not in columns_after
        assert "activated_date" not in columns_after
    finally:
        engine.dispose()


def _setup_workout_tracker(
    client: TestClient, db_session: Session
) -> tuple[int, dict[str, int], Member, Member, Member, Member]:
    owner = _make_member(db_session, "dad@family.org", "아빠", is_admin=True)
    editor = _make_member(db_session, "mom@family.org", "엄마")
    viewer = _make_member(db_session, "aunt@family.org", "고모")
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

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    return tracker_id, activity_map, owner, editor, viewer, outsider


def _create_custom_workout_activity(
    client: TestClient,
    tracker_id: int,
    *,
    name: str,
    template_fields: dict[str, bool] | None = None,
    field_schema: list[dict] | None = None,
) -> int:
    payload: dict = {"name": name, "supports_timer": True}
    if template_fields is not None:
        payload["template_fields"] = template_fields
    if field_schema is not None:
        payload["field_schema"] = field_schema
    res = client.post(f"/api/trackers/{tracker_id}/activity-types", json=payload)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_text_field_activity_filters_validation_and_normalization(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _, _, _ = _setup_workout_tracker(client, db_session)
    _login_as(client, db_session, owner)
    upper_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="상체 운동",
        field_schema=[
            {"key": "exercise_name", "label": "종목명", "type": "text", "required": False}
        ],
    )
    benchmark_id = activity_map["benchmark"]

    # Valid text filter on source_activity_filters (trimmed and deduped)
    res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "푸시업 간격",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [upper_id],
            "source_activity_filters": {
                str(upper_id): {"exercise_name": ["  푸시업  ", "푸시업"]}
            },
            "anchor": "end_or_start",
            "min_minutes": 30,
        },
    )
    assert res.status_code == 201, res.text
    assert res.json()["source_activity_filters"] == {
        str(upper_id): {"exercise_name": ["푸시업"]}
    }

    # Valid text filter on target_activity_filters in count_interval
    res_target = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "푸시업 후 기록 측정",
            "intent": "recommended",
            "rule_type": "count_interval",
            "source_activity_type_ids": [upper_id],
            "source_activity_filters": {str(upper_id): {"exercise_name": ["푸시업"]}},
            "target_activity_type_ids": [benchmark_id],
            "target_activity_filters": {str(benchmark_id): {"exercise_name": ["푸시업 최대"]}},
            "target_count": 5,
        },
    )
    assert res_target.status_code == 201, res_target.text
    assert res_target.json()["target_activity_filters"] == {
        str(benchmark_id): {"exercise_name": ["푸시업 최대"]}
    }

    # Blank string in text filter -> 422
    res_blank = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "공백 필터",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [upper_id],
            "source_activity_filters": {str(upper_id): {"exercise_name": ["   "]}},
            "anchor": "start",
            "min_minutes": 10,
        },
    )
    assert res_blank.status_code == 422

    # Exceeding max_length (120 for benchmark exercise_name) -> 422
    res_too_long = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "길이 초과 필터",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [benchmark_id],
            "source_activity_filters": {str(benchmark_id): {"exercise_name": ["가" * 121]}},
            "anchor": "start",
            "min_minutes": 10,
        },
    )
    assert res_too_long.status_code == 422

    # Non-filterable field (number / workout_sets) -> 422
    res_number = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "숫자 필드 필터",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [benchmark_id],
            "source_activity_filters": {str(benchmark_id): {"metric_value": ["30"]}},
            "anchor": "start",
            "min_minutes": 10,
        },
    )
    assert res_number.status_code == 422


def test_daily_goal_create_and_validation(client: TestClient, db_session: Session) -> None:
    tracker_id, _activity_map, owner, _, _, _ = _setup_workout_tracker(client, db_session)
    _login_as(client, db_session, owner)
    pushup_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="푸시업",
        template_fields={"sets": True},
        field_schema=[
            {"key": "exercise_name", "label": "종목명", "type": "text", "required": False}
        ],
    )
    running_id = _create_custom_workout_activity(client, tracker_id, name="유산소")

    res_sets = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "푸시업 GTG",
            "intent": "recommended",
            "rule_type": "daily_goal",
            "source_activity_type_ids": [pushup_id],
            "source_activity_filters": {str(pushup_id): {"exercise_name": ["푸시업"]}},
            "target_count": 6,
            "target_unit": "sets",
            "message": "15회씩 가볍게",
        },
    )
    assert res_sets.status_code == 201, res_sets.text
    body_sets = res_sets.json()
    assert body_sets["rule_type"] == "daily_goal"
    assert body_sets["target_count"] == 6
    assert body_sets["target_unit"] == "sets"
    assert body_sets["activated_date"] is None

    res_entries = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "유산소 2회",
            "intent": "recommended",
            "rule_type": "daily_goal",
            "source_activity_type_ids": [running_id],
            "target_count": 2,
            "target_unit": "entries",
            "activated_date": "2026-12-20",
        },
    )
    assert res_entries.status_code == 201, res_entries.text
    assert res_entries.json()["target_unit"] == "entries"
    assert res_entries.json()["activated_date"] == "2026-12-20"

    base = {
        "name": "잘못된 목표",
        "intent": "recommended",
        "rule_type": "daily_goal",
        "source_activity_type_ids": [pushup_id],
        "target_count": 5,
        "target_unit": "sets",
    }
    invalid_cases = [
        {**base, "intent": "restricted"},
        {**base, "source_activity_type_ids": []},
        {
            **base,
            "target_activity_type_ids": [pushup_id],
            "target_activity_filters": {str(pushup_id): {"exercise_name": ["풀업"]}},
        },
        {**base, "target_count": None},
        {**base, "target_count": 0},
        {**base, "target_count": 100},
        {**base, "target_unit": None},
        {**base, "target_unit": "reps"},
        {**base, "activated_date": "2026-02-30"},
        {**base, "activated_date": "2026/12/20"},
        {**base, "anchor": "start"},
        {**base, "min_minutes": 30},
        {**base, "max_minutes": 60},
        {**base, "active_window_start": "09:00", "active_window_end": "18:00"},
        {**base, "daily_start": "09:00", "daily_end": "18:00"},
        {**base, "max_consecutive_days": 3},
        {**base, "rest_days": 1},
        {
            "name": "기존 규칙에 target_unit 금지",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [pushup_id],
            "anchor": "start",
            "min_minutes": 30,
            "target_unit": "sets",
        },
        {
            "name": "기존 규칙에 activated_date 금지",
            "intent": "recommended",
            "rule_type": "daily_window",
            "daily_start": "09:00",
            "daily_end": "12:00",
            "activated_date": "2026-12-20",
        },
    ]
    for bad in invalid_cases:
        bad_res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=bad)
        assert bad_res.status_code == 422, f"Expected 422 for {bad}, got {bad_res.status_code}: {bad_res.text}"


def test_daily_goal_patch_activated_date_rbac_and_sse(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _activity_map, owner, editor, viewer, outsider = _setup_workout_tracker(
        client, db_session
    )
    _login_as(client, db_session, owner)
    pullup_id = _create_custom_workout_activity(
        client,
        tracker_id,
        name="풀업",
        template_fields={"sets": True},
        field_schema=[
            {"key": "exercise_name", "label": "종목명", "type": "text", "required": False}
        ],
    )
    payload = {
        "name": "풀업 GTG",
        "intent": "recommended",
        "rule_type": "daily_goal",
        "source_activity_type_ids": [pullup_id],
        "source_activity_filters": {str(pullup_id): {"exercise_name": ["풀업"]}},
        "target_count": 5,
        "target_unit": "sets",
    }

    _login_as(client, db_session, viewer)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload).status_code == 403
    _login_as(client, db_session, outsider)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload).status_code == 404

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
        try:
            assert connected_event.wait(timeout=3.0), "SSE stream did not emit connected event"

            _login_as(client, db_session, editor)
            created = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
            assert created.status_code == 201, created.text
            rule_id = created.json()["id"]

            # Viewer cannot activate/update/delete
            _login_as(client, db_session, viewer)
            assert (
                client.patch(
                    f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                    json={"activated_date": "2026-12-20"},
                ).status_code
                == 403
            )
            assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}").status_code == 403

            # Editor activates for today, then deactivates
            _login_as(client, db_session, editor)
            activated = client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                json={"activated_date": "2026-12-20"},
            )
            assert activated.status_code == 200, activated.text
            assert activated.json()["activated_date"] == "2026-12-20"

            deactivated = client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                json={"activated_date": None},
            )
            assert deactivated.status_code == 200, deactivated.text
            assert deactivated.json()["activated_date"] is None

            assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}").status_code == 204
        finally:
            _login_as(client, db_session, owner)
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False})
            future.result(timeout=3.0)

    event_lines = [line for line in received_lines if line == "event: routine_rules_updated"]
    assert len(event_lines) == 4
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    reasons = [json.loads(dl).get("reason") for dl in data_lines if dl.strip()]
    assert [r for r in reasons if r is not None] == [
        "rule_created",
        "rule_updated",
        "rule_updated",
        "rule_deleted",
    ]


def test_diet_alcohol_custom_core_field_options_in_routine_rule_filters(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "diet-rule-owner@example.com", "식단소유자", is_admin=True)
    _login_as(client, db_session, owner)

    tracker_res = client.post("/api/trackers", json={"name": "식단", "category": "diet"})
    assert tracker_res.status_code == 201, tracker_res.text
    tracker_id = tracker_res.json()["id"]

    types_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    assert types_res.status_code == 200
    alcohol_id = next(at["id"] for at in types_res.json() if at["code"] == "alcohol")

    # Override alcohol drink_type options for this Tracker
    override_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{alcohol_id}",
        json={"core_field_options": {"drink_type": ["하이볼", "사케"]}},
    )
    assert override_res.status_code == 200, override_res.text

    # Custom option is accepted on POST
    created = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "하이볼 주의",
            "intent": "restricted",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [alcohol_id],
            "source_activity_filters": {str(alcohol_id): {"drink_type": ["하이볼"]}},
            "anchor": "start",
            "min_minutes": 1440,
        },
    )
    assert created.status_code == 201, created.text
    rule_id = created.json()["id"]
    assert created.json()["source_activity_filters"] == {
        str(alcohol_id): {"drink_type": ["하이볼"]}
    }

    # Removed default option is rejected on POST
    bad_create = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "맥주 주의",
            "intent": "restricted",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [alcohol_id],
            "source_activity_filters": {str(alcohol_id): {"drink_type": ["맥주"]}},
            "anchor": "start",
            "min_minutes": 1440,
        },
    )
    assert bad_create.status_code == 422

    # Updating filter to another custom option succeeds; removed option fails
    updated = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
        json={"source_activity_filters": {str(alcohol_id): {"drink_type": ["사케"]}}},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["source_activity_filters"] == {
        str(alcohol_id): {"drink_type": ["사케"]}
    }

    bad_update = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
        json={"source_activity_filters": {str(alcohol_id): {"drink_type": ["와인"]}}},
    )
    assert bad_update.status_code == 422


def test_alembic_migration_0032_dismissed_at_upgrade_and_downgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_0032.db"
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(cfg, "0031_tracker_activity_core_field_options")

    engine = create_engine(f"sqlite:///{db_file}")
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO trackers (category, name, created_at, updated_at) "
                    "VALUES ('babycare', '장현 육아', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
                )
            )
            tracker_id = conn.execute(text("SELECT id FROM trackers")).scalar_one()
            conn.execute(
                text(
                    "INSERT INTO routine_rules ("
                    "tracker_id, name, intent, rule_type, source_activity_type_ids, "
                    "source_activity_filters, target_activity_type_ids, target_activity_filters, "
                    "is_enabled, display_order, created_at, updated_at"
                    ") VALUES ("
                    ":tid, '기존 규칙', 'recommended', 'elapsed_interval', '[1]', "
                    "'{}', '[1]', '{}', 1, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'"
                    ")"
                ),
                {"tid": tracker_id},
            )

        command.upgrade(cfg, "0032_routine_rule_dismissed_at")

        inspector = inspect(engine)
        columns = {col["name"]: col for col in inspector.get_columns("routine_rules")}
        assert "dismissed_at" in columns
        assert columns["dismissed_at"]["nullable"] is True

        with engine.connect() as conn:
            row = conn.execute(text("SELECT name, dismissed_at FROM routine_rules")).one()
            assert row == ("기존 규칙", None)

        command.downgrade(cfg, "0031_tracker_activity_core_field_options")
        inspector = inspect(engine)
        columns_after = {col["name"] for col in inspector.get_columns("routine_rules")}
        assert "dismissed_at" not in columns_after
    finally:
        engine.dispose()


def test_dismiss_and_restore_routine_rule_rbac_utc_and_sse(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)

    _login_as(client, db_session, owner)
    created = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "권장 식사",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [activity_map["formula"]],
            "anchor": "start",
            "min_minutes": 180,
        },
    )
    assert created.status_code == 201, created.text
    rule_id = created.json()["id"]
    assert created.json()["dismissed_at"] is None

    listed = client.get(f"/api/trackers/{tracker_id}/routine-rules").json()
    assert listed[0]["dismissed_at"] is None

    patched = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
        json={"message": "확인"},
    )
    assert patched.status_code == 200
    assert patched.json()["dismissed_at"] is None

    # Viewer -> 403, Outsider -> 404
    _login_as(client, db_session, viewer)
    assert (
        client.post(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}/dismiss").status_code
        == 403
    )
    assert (
        client.post(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}/restore").status_code
        == 403
    )

    _login_as(client, db_session, outsider)
    assert (
        client.post(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}/dismiss").status_code
        == 404
    )
    assert (
        client.post(f"/api/trackers/{tracker_id}/routine-rules/{rule_id}/restore").status_code
        == 404
    )

    # Non-existent rule -> 404
    _login_as(client, db_session, owner)
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules/999999/dismiss").status_code == 404
    assert client.post(f"/api/trackers/{tracker_id}/routine-rules/999999/restore").status_code == 404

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
        try:
            assert connected_event.wait(timeout=3.0), "SSE stream did not emit connected event"

            # Editor dismisses rule
            _login_as(client, db_session, editor)
            before = datetime.now(UTC) - timedelta(seconds=1)
            dismiss_res = client.post(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}/dismiss"
            )
            after = datetime.now(UTC) + timedelta(seconds=1)
            assert dismiss_res.status_code == 200, dismiss_res.text
            dismissed = dismiss_res.json()
            assert dismissed["dismissed_at"] is not None
            parsed_dismissed_at = datetime.fromisoformat(dismissed["dismissed_at"])
            assert parsed_dismissed_at.tzinfo is not None
            assert before <= parsed_dismissed_at.astimezone(UTC) <= after
            assert dismissed["updated_by"] == editor.id

            # Persists in GET
            fetched = client.get(f"/api/trackers/{tracker_id}/routine-rules").json()[0]
            assert fetched["dismissed_at"] == dismissed["dismissed_at"]

            # Owner restores rule
            _login_as(client, db_session, owner)
            restore_res = client.post(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}/restore"
            )
            assert restore_res.status_code == 200, restore_res.text
            restored = restore_res.json()
            assert restored["dismissed_at"] is None
            assert restored["updated_by"] == owner.id

            fetched_after = client.get(f"/api/trackers/{tracker_id}/routine-rules").json()[0]
            assert fetched_after["dismissed_at"] is None
        finally:
            _login_as(client, db_session, owner)
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False})
            future.result(timeout=3.0)

    event_lines = [line for line in received_lines if line == "event: routine_rules_updated"]
    assert len(event_lines) == 2
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    payloads = [json.loads(dl) for dl in data_lines if dl.strip()]
    rule_events = [p for p in payloads if "reason" in p]
    assert rule_events == [
        {"tracker_id": tracker_id, "reason": "rule_dismissed", "rule_id": rule_id},
        {"tracker_id": tracker_id, "reason": "rule_restored", "rule_id": rule_id},
    ]


def test_alembic_migration_0033_expires_at_upgrade_and_downgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_0033.db"
    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(cfg, "0032_routine_rule_dismissed_at")

    engine = create_engine(f"sqlite:///{db_file}")
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO trackers (category, name, created_at, updated_at) "
                    "VALUES ('babycare', '장현 육아', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
                )
            )
            tracker_id = conn.execute(text("SELECT id FROM trackers")).scalar_one()
            conn.execute(
                text(
                    "INSERT INTO routine_rules ("
                    "tracker_id, name, intent, rule_type, source_activity_type_ids, "
                    "source_activity_filters, target_activity_type_ids, target_activity_filters, "
                    "is_enabled, display_order, created_at, updated_at"
                    ") VALUES ("
                    ":tid, '영구 규칙', 'recommended', 'elapsed_interval', '[1]', "
                    "'{}', '[1]', '{}', 1, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'"
                    ")"
                ),
                {"tid": tracker_id},
            )

        command.upgrade(cfg, "0033_routine_rule_expires_at")

        inspector = inspect(engine)
        columns = {col["name"]: col for col in inspector.get_columns("routine_rules")}
        assert "expires_at" in columns
        assert columns["expires_at"]["nullable"] is True

        with engine.connect() as conn:
            row = conn.execute(text("SELECT name, expires_at FROM routine_rules")).one()
            assert row == ("영구 규칙", None)

        command.downgrade(cfg, "0032_routine_rule_dismissed_at")
        inspector = inspect(engine)
        columns_after = {col["name"] for col in inspector.get_columns("routine_rules")}
        assert "expires_at" not in columns_after
    finally:
        engine.dispose()


def test_routine_rule_expires_at_crud_and_utc_normalization(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, _, _ = _setup_tracker(client, db_session)
    _login_as(client, db_session, editor)

    # Permanent rule exposes expires_at=None in create, list, and patch responses
    perm = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "영구 식사",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [activity_map["formula"]],
            "anchor": "start",
            "min_minutes": 180,
        },
    )
    assert perm.status_code == 201, perm.text
    assert perm.json()["expires_at"] is None
    perm_id = perm.json()["id"]

    # Create temporary existing-type rule with non-UTC offset -> normalized to UTC
    temp = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "임시 수유 간격",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [activity_map["formula"]],
            "anchor": "start",
            "min_minutes": 120,
            "expires_at": "2030-01-02T09:00:00+09:00",
        },
    )
    assert temp.status_code == 201, temp.text
    temp_data = temp.json()
    assert temp_data["expires_at"] is not None
    assert datetime.fromisoformat(temp_data["expires_at"]) == datetime(
        2030, 1, 2, 0, 0, 0, tzinfo=UTC
    )

    # GET returns both with expires_at
    listed = client.get(f"/api/trackers/{tracker_id}/routine-rules").json()
    assert listed[0]["expires_at"] is None
    assert datetime.fromisoformat(listed[1]["expires_at"]) == datetime(
        2030, 1, 2, 0, 0, 0, tzinfo=UTC
    )

    # PATCH sets expires_at on permanent rule and clears it back to None
    _login_as(client, db_session, owner)
    patched = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{perm_id}",
        json={"expires_at": "2030-06-01T12:30:00Z"},
    )
    assert patched.status_code == 200, patched.text
    assert datetime.fromisoformat(patched.json()["expires_at"]) == datetime(
        2030, 6, 1, 12, 30, 0, tzinfo=UTC
    )

    cleared = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{perm_id}",
        json={"expires_at": None},
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["expires_at"] is None


def test_temporary_guide_cross_field_invariants(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _, editor, _, _ = _setup_tracker(client, db_session)
    _login_as(client, db_session, editor)
    sleep_id = activity_map["sleep"]

    # Valid recommended temporary_guide without active_window
    valid_rec = {
        "name": "소아과 진료 후 미온수 목욕",
        "intent": "recommended",
        "rule_type": "temporary_guide",
        "expires_at": "2030-01-02T15:00:00Z",
        "message": "38도 이상 시 미온수 마사지",
    }
    res_rec = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=valid_rec)
    assert res_rec.status_code == 201, res_rec.text
    created = res_rec.json()
    assert created["rule_type"] == "temporary_guide"
    assert created["source_activity_type_ids"] == []
    assert created["target_activity_type_ids"] == []
    assert created["source_activity_filters"] == {}
    assert created["target_activity_filters"] == {}
    assert created["active_window_start"] is None
    assert created["active_window_end"] is None
    rule_id = created["id"]

    # Valid restricted temporary_guide with active_window pair
    res_rest = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "오후 외출 중 낮잠 주의",
            "intent": "restricted",
            "rule_type": "temporary_guide",
            "active_window_start": "13:00",
            "active_window_end": "17:00",
            "expires_at": "2030-01-03T00:00:00Z",
        },
    )
    assert res_rest.status_code == 201, res_rest.text
    assert res_rest.json()["active_window_start"] == "13:00"
    assert res_rest.json()["active_window_end"] == "17:00"

    # Invalid create payloads
    invalid_payloads = [
        {**valid_rec, "expires_at": None},
        {k: v for k, v in valid_rec.items() if k != "expires_at"},
        {**valid_rec, "source_activity_type_ids": [sleep_id]},
        {**valid_rec, "target_activity_type_ids": [sleep_id]},
        {**valid_rec, "source_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠"]}}},
        {**valid_rec, "target_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠"]}}},
        {**valid_rec, "active_window_start": "09:00", "active_window_end": None},
        {**valid_rec, "active_window_start": None, "active_window_end": "18:00"},
        {**valid_rec, "active_window_start": "09:00", "active_window_end": "09:00"},
        {**valid_rec, "anchor": "start"},
        {**valid_rec, "min_minutes": 60},
        {**valid_rec, "max_minutes": 120},
        {**valid_rec, "daily_start": "09:00"},
        {**valid_rec, "daily_end": "18:00"},
        {**valid_rec, "target_count": 3},
        {**valid_rec, "max_consecutive_days": 5},
        {**valid_rec, "rest_days": 2},
        {**valid_rec, "target_unit": "entries"},
        {**valid_rec, "activated_date": "2030-01-01"},
        {**valid_rec, "message": "가" * 161},
    ]
    for payload in invalid_payloads:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}: {res.text}"

    # PATCH clearing expires_at to None on temporary_guide -> 422
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json={"expires_at": None},
        ).status_code
        == 422
    )
    # PATCH adding forbidden field -> 422
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json={"min_minutes": 30},
        ).status_code
        == 422
    )


def test_routine_rule_cap_excludes_expired_temporary_rules(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, _, _, editor, _, _ = _setup_tracker(client, db_session)
    _login_as(client, db_session, editor)

    # Create 2 expired temporary rules (one with non-UTC offset equivalent to past UTC)
    past_utc = (datetime.now(UTC) - timedelta(minutes=5)).isoformat()
    past_offset = (datetime.now(UTC) - timedelta(seconds=10) + timedelta(hours=9)).strftime(
        "%Y-%m-%dT%H:%M:%S+09:00"
    )
    exp1 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "만료 안내 1",
            "intent": "recommended",
            "rule_type": "temporary_guide",
            "expires_at": past_utc,
        },
    )
    assert exp1.status_code == 201, exp1.text
    exp2 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "만료 시간대 2",
            "intent": "restricted",
            "rule_type": "daily_window",
            "daily_start": "20:00",
            "daily_end": "21:00",
            "expires_at": past_offset,
        },
    )
    assert exp2.status_code == 201, exp2.text

    # Create 29 permanent rules -> total 31 rows, 29 non-expired
    for i in range(29):
        res = client.post(
            f"/api/trackers/{tracker_id}/routine-rules",
            json={
                "name": f"영구 규칙 {i + 1}",
                "intent": "recommended",
                "rule_type": "daily_window",
                "daily_start": "08:00",
                "daily_end": "09:00",
            },
        )
        assert res.status_code == 201, res.text

    # 30th non-expired rule (future temporary_guide) MUST succeed
    future_iso = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    rule_30 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "임시 규칙 30",
            "intent": "recommended",
            "rule_type": "temporary_guide",
            "expires_at": future_iso,
        },
    )
    assert rule_30.status_code == 201, rule_30.text

    # 31st non-expired rule MUST fail with 422
    rule_31 = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "초과 규칙 31",
            "intent": "recommended",
            "rule_type": "daily_window",
            "daily_start": "10:00",
            "daily_end": "11:00",
        },
    )
    assert rule_31.status_code == 422

    # Reviving an expired rule via PATCH (future expires_at or null) MUST fail with 422 at cap
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{exp1.json()['id']}",
            json={"expires_at": future_iso},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{exp2.json()['id']}",
            json={"expires_at": None},
        ).status_code
        == 422
    )

    # Deleting one active rule opens a slot so revival via PATCH succeeds
    assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/{rule_30.json()['id']}").status_code == 204
    revived = client.patch(
        f"/api/trackers/{tracker_id}/routine-rules/{exp1.json()['id']}",
        json={"expires_at": future_iso},
    )
    assert revived.status_code == 200, revived.text

    # GET still returns all 31 rows (1 expired + 30 active) for settings archive
    all_rules = client.get(f"/api/trackers/{tracker_id}/routine-rules").json()
    assert len(all_rules) == 31


def test_routine_rule_history_excludes_expired_consecutive_days_rules(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _, editor, _, _ = _setup_tracker(client, db_session)
    _login_as(client, db_session, editor)
    sleep_id = activity_map["sleep"]

    # Create a sleep entry 1 day ago
    started = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": sleep_id,
            "started_at": started,
            "ended_at": started,
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert entry_res.status_code == 201, entry_res.text

    # Expired consecutive_days rule must NOT trigger history fetch
    past_iso = (datetime.now(UTC) - timedelta(minutes=5)).isoformat()
    res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "만료 연속일 제한",
            "intent": "restricted",
            "rule_type": "consecutive_days",
            "source_activity_type_ids": [sleep_id],
            "max_consecutive_days": 3,
            "rest_days": 1,
            "expires_at": past_iso,
        },
    )
    assert res.status_code == 201, res.text

    history_res = client.get(f"/api/trackers/{tracker_id}/routine-rules/history")
    assert history_res.status_code == 200
    assert history_res.json() == []


def test_delete_expired_routine_rules_rbac_filtering_and_sse(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker(client, db_session)
    _login_as(client, db_session, owner)

    # Create a second tracker to ensure cleanup is strictly scoped to tracker_id
    other_tracker_res = client.post(
        "/api/trackers",
        json={"category": "general", "name": "다른 트래커"},
    )
    assert other_tracker_res.status_code == 201
    other_tracker_id = other_tracker_res.json()["id"]

    now = datetime.now(UTC)
    past_iso_1 = (now - timedelta(hours=2)).isoformat()
    past_iso_2 = (now - timedelta(seconds=1)).isoformat()
    future_iso = (now + timedelta(hours=2)).isoformat()

    def _create_rule(tid: int, payload: dict[str, object]) -> int:
        res = client.post(f"/api/trackers/{tid}/routine-rules", json=payload)
        assert res.status_code == 201, res.text
        return int(res.json()["id"])

    permanent_id = _create_rule(
        tracker_id,
        {
            "name": "영구 권장 식사",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [activity_map["formula"]],
            "anchor": "start",
            "min_minutes": 180,
        },
    )
    active_temp_id = _create_rule(
        tracker_id,
        {
            "name": "활성 임시 안내",
            "intent": "recommended",
            "rule_type": "temporary_guide",
            "expires_at": future_iso,
        },
    )
    expired_guide_id = _create_rule(
        tracker_id,
        {
            "name": "만료 임시 안내",
            "intent": "restricted",
            "rule_type": "temporary_guide",
            "expires_at": past_iso_1,
        },
    )
    expired_interval_id = _create_rule(
        tracker_id,
        {
            "name": "만료 임시 간격",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [activity_map["formula"]],
            "anchor": "start",
            "min_minutes": 120,
            "expires_at": past_iso_2,
        },
    )
    other_expired_id = _create_rule(
        other_tracker_id,
        {
            "name": "타 트래커 만료 안내",
            "intent": "recommended",
            "rule_type": "temporary_guide",
            "expires_at": past_iso_1,
        },
    )

    # RBAC: Viewer -> 403, Outsider -> 404 (and must not hit /{rule_id} int validation 422)
    _login_as(client, db_session, viewer)
    assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/expired").status_code == 403

    _login_as(client, db_session, outsider)
    assert client.delete(f"/api/trackers/{tracker_id}/routine-rules/expired").status_code == 404

    # Subscribe SSE as viewer before editor runs bulk cleanup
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
        try:
            assert connected_event.wait(timeout=3.0), "SSE stream did not emit connected event"

            _login_as(client, db_session, editor)
            cleanup_res = client.delete(f"/api/trackers/{tracker_id}/routine-rules/expired")
            assert cleanup_res.status_code == 200, cleanup_res.text
            assert cleanup_res.json() == {"deleted_count": 2}

            # Second call is a no-op with deleted_count=0 and no extra SSE event
            cleanup_again = client.delete(f"/api/trackers/{tracker_id}/routine-rules/expired")
            assert cleanup_again.status_code == 200, cleanup_again.text
            assert cleanup_again.json() == {"deleted_count": 0}
        finally:
            _login_as(client, db_session, owner)
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False})
            future.result(timeout=3.0)

    # Target tracker retains only permanent and active temporary rules
    remaining_ids = [
        r["id"] for r in client.get(f"/api/trackers/{tracker_id}/routine-rules").json()
    ]
    assert remaining_ids == [permanent_id, active_temp_id]
    assert expired_guide_id not in remaining_ids
    assert expired_interval_id not in remaining_ids

    # Other tracker's expired rule is untouched
    other_ids = [
        r["id"] for r in client.get(f"/api/trackers/{other_tracker_id}/routine-rules").json()
    ]
    assert other_ids == [other_expired_id]

    event_lines = [line for line in received_lines if line == "event: routine_rules_updated"]
    assert len(event_lines) == 1
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    payloads = [json.loads(dl) for dl in data_lines if dl.strip()]
    rule_events = [p for p in payloads if "reason" in p]
    assert rule_events == [
        {"tracker_id": tracker_id, "reason": "expired_rules_deleted"},
    ]


def test_daily_window_target_activity_filters_crud_validation_rbac_and_sse(
    client: TestClient, db_session: Session
) -> None:
    owner = _make_member(db_session, "diet_owner@family.org", "준", is_admin=True)
    editor = _make_member(db_session, "diet_editor@family.org", "가족")
    viewer = _make_member(db_session, "diet_viewer@family.org", "뷰어")
    outsider = _make_member(db_session, "diet_outsider@family.org", "외부인")

    _login_as(client, db_session, owner)
    tracker_res = client.post(
        "/api/trackers",
        json={"category": "diet", "name": "내 식단"},
    )
    assert tracker_res.status_code == 201
    tracker_id = tracker_res.json()["id"]

    for member, role in ((editor, "Editor"), (viewer, "Viewer")):
        assert (
            client.post(
                f"/api/trackers/{tracker_id}/members",
                json={"member_id": member.id, "role": role},
            ).status_code
            == 201
        )

    detail = client.get(f"/api/trackers/{tracker_id}").json()
    activity_map = {at["code"]: at["id"] for at in detail["activity_types"]}
    sleep_id = activity_map["sleep"]
    meal_id = activity_map["meal"]
    alcohol_id = activity_map["alcohol"]

    # Custom text-field Activity Type for text filter validation
    custom_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={
            "name": "음료",
            "supports_timer": False,
            "field_schema": [
                {"key": "drink_name", "label": "음료명", "type": "text", "required": True, "max_length": 10},
                {"key": "caffeine", "label": "카페인", "type": "boolean", "required": False},
            ],
        },
    )
    assert custom_res.status_code == 201
    custom_id = custom_res.json()["id"]

    # Normalization: trims whitespace, deduplicates preserving order, prunes empty per-activity dict
    _login_as(client, db_session, editor)
    create_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "낮잠 컷오프",
            "intent": "restricted",
            "rule_type": "daily_window",
            "source_activity_type_ids": [],
            "target_activity_type_ids": [sleep_id, meal_id],
            "target_activity_filters": {
                str(sleep_id): {"sleep_type": ["  낮잠  ", "낮잠"]},
                str(meal_id): {},
            },
            "daily_start": "14:30",
            "daily_end": "21:00",
            "message": "오후 낮잠 금지",
        },
    )
    assert create_res.status_code == 201, create_res.text
    created = create_res.json()
    rule_id = created["id"]
    assert created["target_activity_type_ids"] == [sleep_id, meal_id]
    assert created["target_activity_filters"] == {str(sleep_id): {"sleep_type": ["낮잠"]}}

    # GET returns persisted target_activity_filters
    listed = client.get(f"/api/trackers/{tracker_id}/routine-rules").json()
    assert listed[0]["target_activity_filters"] == {str(sleep_id): {"sleep_type": ["낮잠"]}}

    # Empty target_activity_type_ids stays allowed for daily_window
    empty_target_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "스크린 오프",
            "intent": "recommended",
            "rule_type": "daily_window",
            "target_activity_type_ids": [],
            "target_activity_filters": {},
            "daily_start": "22:30",
            "daily_end": "23:30",
        },
    )
    assert empty_target_res.status_code == 201, empty_target_res.text
    assert empty_target_res.json()["target_activity_type_ids"] == []
    assert empty_target_res.json()["target_activity_filters"] == {}

    # Valid multi_select and text target_activity_filters on daily_window
    multi_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "야간 음주·카페인 제한",
            "intent": "restricted",
            "rule_type": "daily_window",
            "target_activity_type_ids": [alcohol_id, custom_id],
            "target_activity_filters": {
                str(alcohol_id): {"drink_type": ["소주", "맥주", "소주"]},
                str(custom_id): {"drink_name": [" 아메리카노 ", "아메리카노"]},
            },
            "daily_start": "20:00",
            "daily_end": "06:00",
        },
    )
    assert multi_res.status_code == 201, multi_res.text
    assert multi_res.json()["target_activity_filters"] == {
        str(alcohol_id): {"drink_type": ["소주", "맥주"]},
        str(custom_id): {"drink_name": ["아메리카노"]},
    }

    # Invalid POST payloads -> 422
    base_daily = {
        "name": "무효 시간대",
        "intent": "restricted",
        "rule_type": "daily_window",
        "daily_start": "14:30",
        "daily_end": "21:00",
    }
    invalid_posts = [
        {**base_daily, "source_activity_type_ids": [sleep_id]},
        {**base_daily, "source_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠"]}}},
        {
            **base_daily,
            "target_activity_type_ids": [],
            "target_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠"]}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [meal_id],
            "target_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠"]}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [sleep_id],
            "target_activity_filters": {str(sleep_id): {"invalid_field": ["낮잠"]}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [sleep_id],
            "target_activity_filters": {str(sleep_id): {"sleep_type": ["쪽잠"]}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [sleep_id],
            "target_activity_filters": {str(sleep_id): {"sleep_type": []}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [alcohol_id],
            "target_activity_filters": {str(alcohol_id): {"drink_type": ["데킬라"]}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [custom_id],
            "target_activity_filters": {str(custom_id): {"drink_name": ["   "]}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [meal_id],
            "target_activity_filters": {str(meal_id): {"menu": ["가" * 121]}},
        },
        {
            **base_daily,
            "target_activity_type_ids": [custom_id],
            "target_activity_filters": {str(custom_id): {"caffeine": ["true"]}},
        },
    ]
    for payload in invalid_posts:
        res = client.post(f"/api/trackers/{tracker_id}/routine-rules", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}: {res.text}"

    # Partial PATCH violations -> 422
    invalid_patches = [
        {"target_activity_type_ids": []},
        {"target_activity_type_ids": [meal_id]},
        {"target_activity_filters": {str(sleep_id): {"sleep_type": ["쪽잠"]}}},
        {"target_activity_filters": {str(sleep_id): {"sleep_type": []}}},
        {"target_activity_filters": {str(alcohol_id): {"drink_type": ["소주"]}}},
        {"source_activity_type_ids": [sleep_id]},
        {"source_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠"]}}},
        {"target_activity_filters": None},
    ]
    for patch_body in invalid_patches:
        res = client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json=patch_body,
        )
        assert res.status_code == 422, f"Expected 422 for PATCH {patch_body}, got {res.status_code}: {res.text}"

    # RBAC: Viewer -> 403, Outsider -> 404
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json={"target_activity_filters": {str(sleep_id): {"sleep_type": ["밤잠"]}}},
        ).status_code
        == 403
    )
    _login_as(client, db_session, outsider)
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
            json={"target_activity_filters": {str(sleep_id): {"sleep_type": ["밤잠"]}}},
        ).status_code
        == 404
    )

    # Valid PATCH emits routine_rules_updated SSE event and persists normalized filters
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
        try:
            assert connected_event.wait(timeout=3.0)
            _login_as(client, db_session, editor)
            patch_res = client.patch(
                f"/api/trackers/{tracker_id}/routine-rules/{rule_id}",
                json={
                    "target_activity_type_ids": [sleep_id],
                    "target_activity_filters": {str(sleep_id): {"sleep_type": [" 밤잠 ", "밤잠"]}},
                },
            )
            assert patch_res.status_code == 200, patch_res.text
            assert patch_res.json()["target_activity_filters"] == {
                str(sleep_id): {"sleep_type": ["밤잠"]}
            }
        finally:
            _login_as(client, db_session, owner)
            client.patch(f"/api/admin/members/{viewer.id}", json={"is_active": False})
            future.result(timeout=3.0)

    event_lines = [line for line in received_lines if line == "event: routine_rules_updated"]
    assert len(event_lines) == 1
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    rule_events = [json.loads(dl) for dl in data_lines if dl.strip() and "reason" in json.loads(dl)]
    assert rule_events == [
        {"tracker_id": tracker_id, "reason": "rule_updated", "rule_id": rule_id}
    ]







