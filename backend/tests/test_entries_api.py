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


def test_create_entry_rbac_and_http_validation_contract(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, _owner, editor, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    started = datetime(2026, 12, 17, 1, 0, tzinfo=UTC).isoformat()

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

    # Editor -> 201 with hydrated member names
    _login_as(client, db_session, editor)
    res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["formula"],
            "started_at": started,
            "details": {"amount_ml": 160},
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["activity_type_code"] == "formula"
    assert data["created_by_name"] == "할머니"
    assert data["updated_by_name"] == "할머니"

    # Domain validation error maps to HTTP 422
    invalid_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": started,
            "details": {"sleep_type": "쪽잠"},
        },
    )
    assert invalid_res.status_code == 422


def test_entries_rbac_and_crud_http_contracts(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, viewer, outsider = _setup_tracker_with_roles(
        client, db_session
    )
    t1 = datetime(2026, 12, 17, 8, 0, tzinfo=UTC)
    t2 = t1 + timedelta(hours=2)

    # Editor logs breastfeeding and formula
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

    # Viewer can read timeline and prefill, but gets 403 on PATCH, DELETE, and restore
    _login_as(client, db_session, viewer)
    list_res = client.get(f"/api/trackers/{tracker_id}/entries")
    assert list_res.status_code == 200
    list_body = list_res.json()
    assert [e["id"] for e in list_body["items"]] == [formula_id, bf_id]
    assert list_body["has_more"] is False
    assert list_body["next_cursor"] is None

    prefill_res = client.get(f"/api/trackers/{tracker_id}/entries/prefill")
    assert prefill_res.status_code == 200
    assert prefill_res.json() == {
        "breastfeeding_last_side": "좌",
        "formula_last_amount_ml": 160,
        "water_last_amount_ml": None,
        "latest_by_activity": {
            str(activity_map["breastfeeding"]): {"details": {"side": "좌"}, "memo": None},
            str(activity_map["formula"]): {"details": {"amount_ml": 160}, "memo": None},
        },
    }

    # Viewer gets 403 and Outsider gets 404 on write endpoints
    for member, expected_status in ((viewer, 403), (outsider, 404)):
        _login_as(client, db_session, member)
        assert (
            client.patch(
                f"/api/trackers/{tracker_id}/entries/{formula_id}",
                json={"details": {"amount_ml": 180}},
            ).status_code
            == expected_status
        )
        assert (
            client.delete(f"/api/trackers/{tracker_id}/entries/{formula_id}").status_code
            == expected_status
        )
        assert (
            client.post(f"/api/trackers/{tracker_id}/entries/{formula_id}/restore").status_code
            == expected_status
        )

    # Outsider gets 404 on read endpoints
    _login_as(client, db_session, outsider)
    assert client.get(f"/api/trackers/{tracker_id}/entries").status_code == 404
    assert client.get(f"/api/trackers/{tracker_id}/entries/prefill").status_code == 404

    # Owner updates, soft-deletes, and restores -> 200 HTTP contracts
    _login_as(client, db_session, owner)
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{formula_id}",
        json={"details": {"amount_ml": 180}, "memo": "다 먹음"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["updated_by_name"] == "아빠"

    # Restoring non-deleted entry maps EntryNotDeleted -> 409
    assert (
        client.post(f"/api/trackers/{tracker_id}/entries/{formula_id}/restore").status_code == 409
    )

    del_res = client.delete(f"/api/trackers/{tracker_id}/entries/{formula_id}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted_by_name"] == "아빠"

    # Deleting non-existent/already-deleted entry maps EntryNotFound -> 404
    assert client.delete(f"/api/trackers/{tracker_id}/entries/{formula_id}").status_code == 404

    restore_res = client.post(f"/api/trackers/{tracker_id}/entries/{formula_id}/restore")
    assert restore_res.status_code == 200
    assert restore_res.json()["deleted_at"] is None


def test_patch_entry_active_timer_conflict_returns_structured_409(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    base = datetime(2026, 12, 17, 1, 0, tzinfo=UTC)

    _login_as(client, db_session, owner)
    sleep_1_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": base.isoformat(),
            "ended_at": None,
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert sleep_1_res.status_code == 201
    sleep_1_id = sleep_1_res.json()["id"]

    _login_as(client, db_session, editor)
    sleep_2_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": (base + timedelta(hours=2)).isoformat(),
            "ended_at": (base + timedelta(hours=3)).isoformat(),
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert sleep_2_res.status_code == 201
    sleep_2_id = sleep_2_res.json()["id"]

    conflict_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{sleep_2_id}",
        json={"ended_at": None},
    )
    assert conflict_res.status_code == 409
    detail = conflict_res.json()["detail"]
    assert detail["code"] == "ACTIVE_TIMER_CONFLICT"
    assert detail["entry_id"] == sleep_1_id
    assert detail["display_name"] == "아빠"
    assert detail["activity_type_name"] == "수면"
    assert detail["started_at"].startswith("2026-12-17T01:00:00")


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


def test_bath_entry_requires_valid_bath_type_and_preserves_legacy_empty_details(
    client: TestClient, db_session: Session
) -> None:
    from app.models import Entry

    tracker_id, activity_map, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    t0 = datetime(2026, 12, 17, 19, 0, tzinfo=UTC)
    _login_as(client, db_session, owner)

    # Missing or invalid bath_type -> 422
    for bad_details in ({}, {"bath_type": "사우나"}, {"bath_type": "물목욕", "extra": 1}):
        res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_map["bath"],
                "started_at": t0.isoformat(),
                "details": bad_details,
            },
        )
        assert res.status_code == 422

    # Valid create with 물목욕 -> 201
    create_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["bath"],
            "started_at": t0.isoformat(),
            "details": {"bath_type": "물목욕"},
        },
    )
    assert create_res.status_code == 201
    entry_id = create_res.json()["id"]
    assert create_res.json()["details"] == {"bath_type": "물목욕"}

    # Update to invalid bath_type -> 422
    bad_patch = client.patch(
        f"/api/trackers/{tracker_id}/entries/{entry_id}",
        json={"details": {"bath_type": "스파"}},
    )
    assert bad_patch.status_code == 422

    # Update to 거품목욕 -> 200
    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{entry_id}",
        json={"details": {"bath_type": "거품목욕"}},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["details"] == {"bath_type": "거품목욕"}

    # Legacy DB row with empty details={} stays intact when listed
    legacy = Entry(
        tracker_id=tracker_id,
        activity_type_id=activity_map["bath"],
        started_at=t0 - timedelta(days=1),
        ended_at=t0 - timedelta(days=1),
        details={},
        created_by=owner.id,
        updated_by=owner.id,
    )
    db_session.add(legacy)
    db_session.commit()

    list_res = client.get(f"/api/trackers/{tracker_id}/entries")
    assert list_res.status_code == 200
    by_id = {item["id"]: item for item in list_res.json()["items"]}
    assert by_id[legacy.id]["details"] == {}
    assert by_id[entry_id]["details"] == {"bath_type": "거품목욕"}


def test_create_non_timer_entry_normalizes_ended_at_to_started_at(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    custom_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "체온 측정", "supports_timer": False, "field_schema": []},
    )
    assert custom_res.status_code == 201
    custom_type_id = custom_res.json()["id"]

    started = datetime(2026, 12, 17, 9, 0, tzinfo=UTC)
    cases: list[tuple[int, dict[str, object]]] = [
        (activity_map["formula"], {"details": {"amount_ml": 120}}),
        (activity_map["formula"], {"ended_at": None, "details": {"amount_ml": 120}}),
        (
            activity_map["formula"],
            {"ended_at": (started + timedelta(hours=2)).isoformat(), "details": {"amount_ml": 120}},
        ),
        (
            activity_map["formula"],
            {"ended_at": (started - timedelta(hours=1)).isoformat(), "details": {"amount_ml": 120}},
        ),
        (
            custom_type_id,
            {"ended_at": (started + timedelta(minutes=30)).isoformat(), "details": {}},
        ),
        (
            custom_type_id,
            {"ended_at": (started - timedelta(minutes=30)).isoformat(), "details": {}},
        ),
    ]

    for activity_type_id, extra in cases:
        res = client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": activity_type_id,
                "started_at": started.isoformat(),
                **extra,
            },
        )
        assert res.status_code == 201
        body = res.json()
        assert body["ended_at"] == body["started_at"]


def test_patch_non_timer_entry_normalizes_ended_at_and_preserves_timer_validation(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    custom_timer_res = client.post(
        f"/api/trackers/{tracker_id}/activity-types",
        json={"name": "커스텀 타이머", "supports_timer": True, "field_schema": []},
    )
    assert custom_timer_res.status_code == 201
    custom_timer_id = custom_timer_res.json()["id"]

    t0 = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)
    formula_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["formula"],
            "started_at": t0.isoformat(),
            "details": {"amount_ml": 150},
        },
    )
    assert formula_res.status_code == 201
    formula_id = formula_res.json()["id"]

    # Move started_at earlier while passing stale ended_at -> 200 and ended_at == started_at
    earlier = t0 - timedelta(hours=3)
    patch_earlier = client.patch(
        f"/api/trackers/{tracker_id}/entries/{formula_id}",
        json={"started_at": earlier.isoformat(), "ended_at": t0.isoformat()},
    )
    assert patch_earlier.status_code == 200
    assert patch_earlier.json()["started_at"] == earlier.isoformat().replace("+00:00", "Z")
    assert patch_earlier.json()["ended_at"] == patch_earlier.json()["started_at"]

    # Move started_at later than stale ended_at -> 200 (no 422) and ended_at == started_at
    later = t0 + timedelta(hours=2)
    patch_later = client.patch(
        f"/api/trackers/{tracker_id}/entries/{formula_id}",
        json={"started_at": later.isoformat(), "ended_at": t0.isoformat()},
    )
    assert patch_later.status_code == 200
    assert patch_later.json()["started_at"] == later.isoformat().replace("+00:00", "Z")
    assert patch_later.json()["ended_at"] == patch_later.json()["started_at"]

    # Timer-capable types keep ended_at < started_at -> 422, duration storage, and Active Timer (None)
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": custom_timer_id,
                "started_at": t0.isoformat(),
                "ended_at": (t0 - timedelta(minutes=10)).isoformat(),
                "details": {},
            },
        ).status_code
        == 422
    )

    sleep_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": t0.isoformat(),
            "ended_at": (t0 + timedelta(minutes=45)).isoformat(),
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert sleep_res.status_code == 201
    sleep_id = sleep_res.json()["id"]
    assert sleep_res.json()["ended_at"] != sleep_res.json()["started_at"]

    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/entries/{sleep_id}",
            json={"started_at": (t0 + timedelta(hours=1)).isoformat()},
        ).status_code
        == 422
    )

    active_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{sleep_id}",
        json={"ended_at": None},
    )
    assert active_res.status_code == 200
    assert active_res.json()["ended_at"] is None


def test_list_entries_keyset_cursor_pagination_and_validation(
    client: TestClient, db_session: Session
) -> None:
    from app.models import Entry

    tracker_id, activity_map, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    # Seed 55 entries: 52 distinct timestamps + 3 sharing identical started_at to verify (started_at, id) tie-breaking
    base = datetime(2026, 12, 10, 0, 0, tzinfo=UTC)
    created_ids: list[int] = []
    for idx in range(55):
        offset_minutes = 30 if 25 <= idx <= 27 else idx
        entry = Entry(
            tracker_id=tracker_id,
            activity_type_id=activity_map["diaper"],
            started_at=base + timedelta(minutes=offset_minutes),
            ended_at=base + timedelta(minutes=offset_minutes),
            details={"diaper_type": "소변"},
            created_by=owner.id,
            updated_by=owner.id,
        )
        db_session.add(entry)
        db_session.flush()
        created_ids.append(entry.id)
    db_session.commit()

    # Default limit = 50
    page1_res = client.get(f"/api/trackers/{tracker_id}/entries")
    assert page1_res.status_code == 200
    page1 = page1_res.json()
    assert len(page1["items"]) == 50
    assert page1["has_more"] is True
    assert isinstance(page1["next_cursor"], str) and page1["next_cursor"]

    page2_res = client.get(
        f"/api/trackers/{tracker_id}/entries",
        params={"cursor": page1["next_cursor"]},
    )
    assert page2_res.status_code == 200
    page2 = page2_res.json()
    assert len(page2["items"]) == 5
    assert page2["has_more"] is False
    assert page2["next_cursor"] is None

    collected_ids = [item["id"] for item in page1["items"]] + [item["id"] for item in page2["items"]]
    assert len(collected_ids) == 55
    assert set(collected_ids) == set(created_ids)

    # Walk with small limit=10 across tie-breaking boundary
    walked_ids: list[int] = []
    cursor: str | None = None
    while True:
        params: dict[str, object] = {"limit": 10}
        if cursor is not None:
            params["cursor"] = cursor
        res = client.get(f"/api/trackers/{tracker_id}/entries", params=params)
        assert res.status_code == 200
        body = res.json()
        walked_ids.extend(item["id"] for item in body["items"])
        if not body["has_more"]:
            assert body["next_cursor"] is None
            break
        cursor = body["next_cursor"]
        assert cursor is not None

    assert walked_ids == collected_ids

    # Limit bounds and invalid cursor validation -> 422
    assert client.get(f"/api/trackers/{tracker_id}/entries", params={"limit": 0}).status_code == 422
    assert client.get(f"/api/trackers/{tracker_id}/entries", params={"limit": 101}).status_code == 422
    assert (
        client.get(f"/api/trackers/{tracker_id}/entries", params={"cursor": "not-a-valid-cursor"})
        .status_code
        == 422
    )


def test_list_entries_cursor_stability_when_top_entries_added_or_deleted(
    client: TestClient, db_session: Session
) -> None:
    from app.models import Entry

    tracker_id, activity_map, owner, _editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    _login_as(client, db_session, owner)

    base = datetime(2026, 12, 15, 0, 0, tzinfo=UTC)
    seeded_ids: list[int] = []
    for idx in range(6):
        entry = Entry(
            tracker_id=tracker_id,
            activity_type_id=activity_map["diaper"],
            started_at=base + timedelta(minutes=idx * 10),
            ended_at=base + timedelta(minutes=idx * 10),
            details={"diaper_type": "소변"},
            created_by=owner.id,
            updated_by=owner.id,
        )
        db_session.add(entry)
        db_session.flush()
        seeded_ids.append(entry.id)
    db_session.commit()
    # seeded_ids[5] is newest (idx=5), seeded_ids[0] is oldest (idx=0)

    # Fetch page 1 (limit=3): expects [idx5, idx4, idx3]
    page1 = client.get(f"/api/trackers/{tracker_id}/entries", params={"limit": 3}).json()
    assert [e["id"] for e in page1["items"]] == [seeded_ids[5], seeded_ids[4], seeded_ids[3]]
    assert page1["has_more"] is True

    # Before fetching page 2: add a brand-new entry at the top and delete an entry in page 1 (idx4)
    new_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["diaper"],
            "started_at": (base + timedelta(hours=2)).isoformat(),
            "details": {"diaper_type": "대변"},
        },
    )
    assert new_res.status_code == 201
    assert client.delete(f"/api/trackers/{tracker_id}/entries/{seeded_ids[4]}").status_code == 200

    # Page 2 with cursor from page 1 must still return [idx2, idx1, idx0] without duplicates or gaps
    page2 = client.get(
        f"/api/trackers/{tracker_id}/entries",
        params={"limit": 3, "cursor": page1["next_cursor"]},
    ).json()
    assert [e["id"] for e in page2["items"]] == [seeded_ids[2], seeded_ids[1], seeded_ids[0]]
    assert page2["has_more"] is False
    assert page2["next_cursor"] is None


def test_patch_entry_noop_preserves_updater_and_real_change_updates_it(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, activity_map, owner, editor, _viewer, _outsider = _setup_tracker_with_roles(
        client, db_session
    )
    t0 = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)

    _login_as(client, db_session, owner)
    create_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": activity_map["sleep"],
            "started_at": t0.isoformat(),
            "ended_at": (t0 + timedelta(hours=1)).isoformat(),
            "memo": "낮잠 1",
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["created_at"] == created["updated_at"]

    # Another Member sends identical values (including whitespace-only difference in memo) -> no-op
    _login_as(client, db_session, editor)
    noop_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{created['id']}",
        json={
            "started_at": t0.isoformat(),
            "ended_at": (t0 + timedelta(hours=1)).isoformat(),
            "memo": "  낮잠 1  ",
            "details": {"sleep_type": "낮잠"},
        },
    )
    assert noop_res.status_code == 200
    noop_body = noop_res.json()
    assert noop_body["updated_by"] == owner.id
    assert noop_body["updated_by_name"] == owner.display_name
    assert noop_body["updated_at"] == created["updated_at"]

    # Empty PATCH body -> no-op
    empty_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{created['id']}",
        json={},
    )
    assert empty_res.status_code == 200
    empty_body = empty_res.json()
    assert empty_body["updated_by"] == owner.id
    assert empty_body["updated_at"] == created["updated_at"]

    # Real change (details) -> updates updated_by, updated_by_name, updated_at
    changed_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{created['id']}",
        json={"details": {"sleep_type": "밤잠"}},
    )
    assert changed_res.status_code == 200
    changed_body = changed_res.json()
    assert changed_body["details"] == {"sleep_type": "밤잠"}
    assert changed_body["updated_by"] == editor.id
    assert changed_body["updated_by_name"] == editor.display_name
    assert changed_body["updated_at"] >= created["updated_at"]

