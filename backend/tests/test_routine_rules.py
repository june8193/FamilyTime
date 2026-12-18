import json
import threading
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import inspect, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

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
    sub2 = client.post("/api/subjects", json={"name": "장준"}).json()
    other_tracker_id = client.post(
        "/api/trackers",
        json={"subject_id": sub2["id"], "category": "babycare", "name": "장준 육아"},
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





