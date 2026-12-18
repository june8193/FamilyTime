from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import inspect
from sqlalchemy.engine import Engine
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
) -> tuple[int, dict[str, int], Member, Member, Member, Member]:
    owner = _make_member(db_session, "dad@family.org", "아빠")
    editor = _make_member(db_session, "grandma@family.org", "할머니")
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


def test_entries_table_and_partial_unique_index_exist(db_engine: Engine) -> None:
    inspector = inspect(db_engine)
    assert "entries" in inspector.get_table_names()

    columns = {col["name"] for col in inspector.get_columns("entries")}
    expected = {
        "id",
        "tracker_id",
        "activity_type_id",
        "started_at",
        "ended_at",
        "memo",
        "details",
        "created_by",
        "updated_by",
        "deleted_at",
        "deleted_by",
        "created_at",
        "updated_at",
    }
    assert expected.issubset(columns)

    indexes = {idx["name"] for idx in inspector.get_indexes("entries")}
    assert "uq_entries_active_timer_per_tracker_type" in indexes


def test_create_entry_rbac_and_9_builtin_babycare_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _owner, editor, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    started = datetime(2026, 12, 17, 1, 0, tzinfo=UTC).isoformat()
    ended = datetime(2026, 12, 17, 2, 0, tzinfo=UTC).isoformat()

    # Unauthenticated -> 401
    client.cookies.clear()
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": started,
                "details": {"amount_ml": 160},
            },
        ).status_code
        == 401
    )

    # Unassigned member -> 404
    _login_as(client, db_session, outsider)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": started,
                "details": {"amount_ml": 160},
            },
        ).status_code
        == 404
    )

    # Viewer -> 403
    _login_as(client, db_session, viewer)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["formula"],
                "started_at": started,
                "details": {"amount_ml": 160},
            },
        ).status_code
        == 403
    )

    # Editor -> 201 for all 9 built-in babycare Activity Types
    _login_as(client, db_session, editor)
    valid_payloads = [
        ("sleep", {"started_at": started, "ended_at": ended, "details": {"sleep_type": "밤잠"}}),
        ("breastfeeding", {"started_at": started, "ended_at": ended, "details": {"side": "좌"}}),
        ("formula", {"started_at": started, "details": {"amount_ml": 160}}),
        ("baby_food", {"started_at": started, "details": {"menu": "소고기 미음", "amount_g": 80}}),
        ("diaper", {"started_at": started, "details": {"diaper_type": "소변"}}),
        (
            "medication",
            {
                "started_at": started,
                "details": {"medicine_name": "해열제", "dosage": "5ml", "temperature_c": 38.2},
            },
        ),
        (
            "hospital",
            {
                "started_at": started,
                "details": {"hospital_name": "서울소아과", "diagnosis": "감기", "temperature_c": 37.8},
            },
        ),
        ("bath", {"started_at": started, "details": {}}),
        ("memo", {"started_at": started, "memo": "컨디션 양호", "details": {}}),
        ("memo", {"started_at": started, "memo": None, "details": {}}),
        ("memo", {"started_at": started, "memo": "   ", "details": {}}),
    ]
    for code, body in valid_payloads:
        res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={"activity_type_id": activity_map[code], **body},
        )
        assert res.status_code == 201, f"Failed for {code}: {res.text}"
        data = res.json()
        assert data["activity_type_code"] == code
        assert data["created_by_name"] == "할머니"
        assert data["updated_by_name"] == "할머니"
        if code == "memo" and (body.get("memo") is None or not str(body.get("memo")).strip()):
            assert data["memo"] is None

    # PATCH memo entry to empty memo -> 200 with memo=None
    memo_entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={"activity_type_id": activity_map["memo"], "started_at": started, "memo": "초기 메모", "details": {}},
    )
    assert memo_entry_res.status_code == 201
    memo_patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{memo_entry_res.json()['id']}",
        json={"memo": "   "},
    )
    assert memo_patch_res.status_code == 200
    assert memo_patch_res.json()["memo"] is None

    # Invalid payloads -> 422
    invalid_payloads = [
        ("sleep", {"started_at": started, "details": {"sleep_type": "쪽잠"}}),
        ("breastfeeding", {"started_at": started, "details": {"side": "양쪽"}}),
        ("formula", {"started_at": started, "details": {"amount_ml": -10}}),
        ("formula", {"started_at": started, "details": {"amount_ml": 160, "extra": 1}}),
        ("baby_food", {"started_at": started, "details": {"amount_g": 0}}),
        ("diaper", {"started_at": started, "details": {"diaper_type": "unknown"}}),
        ("medication", {"started_at": started, "details": {"temperature_c": 50.0}}),
        ("hospital", {"started_at": started, "details": {"hospital_name": "a" * 121}}),
        ("bath", {"started_at": started, "details": {"unexpected": True}}),
        ("memo", {"started_at": started, "memo": "내용", "details": {"unexpected": True}}),
        (
            "sleep",
            {
                "started_at": ended,
                "ended_at": started,
                "details": {"sleep_type": "낮잠"},
            },
        ),
    ]
    for code, body in invalid_payloads:
        res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={"activity_type_id": activity_map[code], **body},
        )
        assert res.status_code == 422, f"Expected 422 for {code} with {body}, got {res.status_code}"


def test_entries_timeline_prefill_lww_soft_delete_and_restore(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    t1 = datetime(2026, 12, 17, 8, 0, tzinfo=UTC)
    t2 = t1 + timedelta(hours=2)

    # Editor logs breastfeeding (좌) and formula (160ml)
    _login_as(client, db_session, editor)
    bf_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["breastfeeding"],
            "started_at": t1.isoformat(),
            "ended_at": (t1 + timedelta(minutes=15)).isoformat(),
            "details": {"side": "좌"},
        },
    )
    assert bf_res.status_code == 201
    bf_id = bf_res.json()["id"]

    formula_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["formula"],
            "started_at": t2.isoformat(),
            "details": {"amount_ml": 160},
        },
    )
    assert formula_res.status_code == 201
    formula_id = formula_res.json()["id"]

    # Viewer can read timeline and prefill, but cannot PATCH, DELETE, or restore
    _login_as(client, db_session, viewer)
    list_res = client.get(f"/api/trackers/{tracker_id}/entries")
    assert list_res.status_code == 200
    assert [e["id"] for e in list_res.json()] == [formula_id, bf_id]

    prefill_res = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_res.status_code == 200
    assert prefill_res.json() == {
        "breastfeeding_last_side": "좌",
        "formula_last_amount_ml": 160,
    }

    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/entries/{formula_id}",
            json={"details": {"amount_ml": 180}},
        ).status_code
        == 403
    )
    assert client.delete(f"/api/trackers/{tracker_id}/entries/{formula_id}").status_code == 403

    # Outsider gets 404 on list and prefill
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/entries").status_code == 404
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").status_code == 404

    # Owner updates formula entry (LWW: created_by stays 할머니, updated_by becomes 아빠)
    _login_as(client, db_session, owner)
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{formula_id}",
        json={
            "started_at": (t2 + timedelta(minutes=5)).isoformat(),
            "details": {"amount_ml": 180},
            "memo": "다 먹음",
        },
    )
    assert patch_res.status_code == 200
    patched = patch_res.json()
    assert patched["details"] == {"amount_ml": 180}
    assert patched["memo"] == "다 먹음"
    assert patched["created_by_name"] == "할머니"
    assert patched["updated_by_name"] == "아빠"

    # Prefill reflects updated formula amount
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").json() == {
        "breastfeeding_last_side": "좌",
        "formula_last_amount_ml": 180,
    }

    # Soft delete formula entry
    del_res = client.delete(f"/api/trackers/{tracker_id}/entries/{formula_id}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted_at"] is not None
    assert del_res.json()["deleted_by_name"] == "아빠"

    # Deleted entry disappears from timeline & prefill
    assert [e["id"] for e in client.get(f"/api/trackers/{tracker_id}/entries").json()] == [bf_id]
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").json() == {
        "breastfeeding_last_side": "좌",
        "formula_last_amount_ml": None,
    }

    # Viewer cannot restore
    _login_as(client, db_session, viewer)
    assert (
        client.post(f"/api/trackers/{tracker_id}/entries/{formula_id}/restore").status_code == 403
    )

    # Owner restores soft-deleted entry
    _login_as(client, db_session, owner)
    restore_res = client.post(f"/api/trackers/{tracker_id}/entries/{formula_id}/restore")
    assert restore_res.status_code == 200
    assert restore_res.json()["deleted_at"] is None
    assert restore_res.json()["deleted_by"] is None
    assert [e["id"] for e in client.get(f"/api/trackers/{tracker_id}/entries").json()] == [
        formula_id,
        bf_id,
    ]


def test_update_entry_clear_ended_at_and_active_timer_conflict(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    base = datetime(2026, 12, 17, 1, 0, tzinfo=UTC)

    # 1. Create a completed sleep entry (supports_timer=True)
    sleep_1_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": base.isoformat(),
            "ended_at": (base + timedelta(hours=1)).isoformat(),
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert sleep_1_res.status_code == 201
    sleep_1_id = sleep_1_res.json()["id"]

    # 2. Clear ended_at via PATCH -> reverts to active timer (ended_at=None)
    clear_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{sleep_1_id}",
        json={"ended_at": None},
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["ended_at"] is None

    active_timers = client.get(f"/api/trackers/{tracker_id}/timers").json()
    assert any(timer["id"] == sleep_1_id for timer in active_timers)

    # 3. Create a second completed sleep entry while sleep_1 is active
    sleep_2_start = (base + timedelta(hours=2)).isoformat()
    sleep_2_end = (base + timedelta(hours=3)).isoformat()
    sleep_2_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": sleep_2_start,
            "ended_at": sleep_2_end,
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert sleep_2_res.status_code == 201
    sleep_2_id = sleep_2_res.json()["id"]

    # 4. Clearing ended_at on sleep_2 should return 409 ACTIVE_TIMER_CONFLICT
    conflict_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{sleep_2_id}",
        json={"ended_at": None},
    )
    assert conflict_res.status_code == 409
    assert conflict_res.json()["detail"]["code"] == "ACTIVE_TIMER_CONFLICT"

    entries = client.get(f"/api/trackers/{tracker_id}/entries").json()
    sleep_2_row = next(item for item in entries if item["id"] == sleep_2_id)
    assert sleep_2_row["ended_at"] is not None

    # 5. Non-timer activity (formula) keeps ended_at == started_at when ended_at=None
    formula_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["formula"],
            "started_at": base.isoformat(),
            "details": {"amount_ml": 160},
        },
    )
    assert formula_res.status_code == 201
    formula_id = formula_res.json()["id"]

    formula_patch = client.patch(
        f"/api/trackers/{tracker_id}/entries/{formula_id}",
        json={"ended_at": None},
    )
    assert formula_patch.status_code == 200
    assert formula_patch.json()["ended_at"] == formula_patch.json()["started_at"]


def test_optional_details_for_formula_baby_food_medication_hospital(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _owner, editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, editor)
    t0 = datetime(2026, 12, 17, 9, 0, tzinfo=UTC)

    cases = [
        ("formula", {}, {}),
        ("formula", {"amount_ml": None}, {}),
        ("baby_food", {}, {}),
        ("baby_food", {"menu": "   "}, {}),
        ("medication", {}, {}),
        ("medication", {"medicine_name": "해열제"}, {"medicine_name": "해열제"}),
        (
            "medication",
            {"medicine_name": " ", "dosage": "  ", "temperature_c": 38.5},
            {"temperature_c": 38.5},
        ),
        ("hospital", {}, {}),
        ("hospital", {"hospital_name": "소아과", "diagnosis": ""}, {"hospital_name": "소아과"}),
        ("hospital", {"diagnosis": "예방접종"}, {"diagnosis": "예방접종"}),
    ]
    created_ids: list[tuple[str, int]] = []
    for idx, (code, details, expected_details) in enumerate(cases):
        res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map[code],
                "started_at": (t0 + timedelta(minutes=idx)).isoformat(),
                "details": details,
            },
        )
        assert res.status_code == 201, f"Failed for {code} with {details}: {res.text}"
        assert res.json()["details"] == expected_details
        created_ids.append((code, res.json()["id"]))

    # PATCH clearing previously filled optional fields
    med_id = next(eid for code, eid in created_ids if code == "medication")
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{med_id}",
        json={"details": {}},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["details"] == {}

    # Prefill keeps most recent non-empty formula amount_ml even when newer formula entry has {}
    f_with_amount = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["formula"],
            "started_at": (t0 + timedelta(hours=1)).isoformat(),
            "details": {"amount_ml": 180},
        },
    )
    assert f_with_amount.status_code == 201

    f_empty = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["formula"],
            "started_at": (t0 + timedelta(hours=2)).isoformat(),
            "details": {},
        },
    )
    assert f_empty.status_code == 201

    prefill_res = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_res.status_code == 200
    assert prefill_res.json()["formula_last_amount_ml"] == 180


def test_restore_active_timer_conflict_returns_structured_409(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    t0 = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)

    # Owner starts a sleep timer and then soft-deletes (cancels) it
    _login_as(client, db_session, owner)
    first_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": t0.isoformat(),
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert first_res.status_code == 201
    first_timer_id = first_res.json()["id"]

    del_res = client.delete(f"/api/trackers/{tracker_id}/entries/{first_timer_id}")
    assert del_res.status_code == 200

    # Editor starts a new sleep timer
    _login_as(client, db_session, editor)
    second_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": (t0 + timedelta(minutes=10)).isoformat(),
            "details": {"sleep_type": "밤잠"},
        },
    )
    assert second_res.status_code == 201
    second_timer = second_res.json()

    # Owner tries to restore the cancelled active timer -> 409 ACTIVE_TIMER_CONFLICT
    _login_as(client, db_session, owner)
    restore_res = client.post(f"/api/trackers/{tracker_id}/entries/{first_timer_id}/restore")
    assert restore_res.status_code == 409
    detail = restore_res.json()["detail"]
    assert detail["code"] == "ACTIVE_TIMER_CONFLICT"
    assert detail["entry_id"] == second_timer["id"]
    assert detail["display_name"] == "할머니"
    assert detail["activity_type_name"] == "수면"
    assert detail["started_at"].startswith("2026-12-17T10:10:00")
    assert "할머니" in detail["message"]


