from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.orm import Session

from app.activity_types import list_tracker_activity_types
from app.entries.ledger import (
    ActiveTimerConflict,
    EntryLedger,
    EntryNotDeleted,
    EntryNotFound,
    EntryValidationError,
    InvalidActivityType,
    TimerAlreadyEnded,
    TimerCancelled,
    TimerNotSupported,
)
from app.entries.schemas import (
    EntryCreateRequest,
    EntryUpdateRequest,
    TimerStartRequest,
    TimerStopRequest,
    TimerUpdateRequest,
)
from app.models import ActivityType, Member, Tracker, TrackerMembership, TrackerRole


def _seed_tracker(db_session: Session) -> tuple[Tracker, dict[str, ActivityType], Member, Member]:
    owner = Member(
        email="dad@family.org",
        display_name="아빠",
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    editor = Member(
        email="mom@family.org",
        display_name="엄마",
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add_all([owner, editor])
    db_session.flush()

    tracker = Tracker(category="babycare", name="장현 육아")
    db_session.add(tracker)
    db_session.flush()

    db_session.add_all(
        [
            TrackerMembership(tracker_id=tracker.id, member_id=owner.id, role=TrackerRole.OWNER.value),
            TrackerMembership(tracker_id=tracker.id, member_id=editor.id, role=TrackerRole.EDITOR.value),
        ]
    )
    db_session.commit()
    db_session.refresh(tracker)
    db_session.refresh(owner)
    db_session.refresh(editor)

    activity_map = {at.code: at for at in list_tracker_activity_types(db_session, tracker)}
    return tracker, activity_map, owner, editor


def test_create_and_list_entries_normalizes_point_in_time_and_hydrates_names(
    db_session: Session,
) -> None:
    tracker, activity_map, owner, editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 9, 0, tzinfo=UTC)

    # Point-in-time activity (formula, supports_timer=False) with ended_at=None -> ended_at == started_at
    created_formula = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["formula"].id,
            started_at=t0,
            memo="  잘 먹음  ",
            details={"amount_ml": 160},
        ),
    )
    assert created_formula.started_at == t0
    assert created_formula.ended_at == t0
    assert created_formula.memo == "잘 먹음"
    assert created_formula.details == {"amount_ml": 160}
    assert created_formula.created_by_name == "아빠"
    assert created_formula.updated_by_name == "아빠"
    assert created_formula.activity_type_code == "formula"

    # Timer-capable activity (sleep) with explicit ended_at
    created_sleep = ledger.create_entry(
        tracker,
        editor.id,
        EntryCreateRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0 + timedelta(hours=1),
            ended_at=t0 + timedelta(hours=2),
            details={"sleep_type": "낮잠"},
        ),
    )
    assert created_sleep.ended_at == t0 + timedelta(hours=2)
    assert created_sleep.created_by_name == "엄마"

    # List entries returns newest first
    entries = ledger.list_entries(tracker.id).items
    assert [e.id for e in entries] == [created_sleep.id, created_formula.id]

    # Invalid time range -> EntryValidationError
    with pytest.raises(EntryValidationError, match="ended_at"):
        ledger.create_entry(
            tracker,
            owner.id,
            EntryCreateRequest(
                activity_type_id=activity_map["sleep"].id,
                started_at=t0 + timedelta(hours=2),
                ended_at=t0 + timedelta(hours=1),
                details={"sleep_type": "낮잠"},
            ),
        )

    # Non-existent / out-of-scope activity type -> InvalidActivityType
    with pytest.raises(InvalidActivityType):
        ledger.create_entry(
            tracker,
            owner.id,
            EntryCreateRequest(
                activity_type_id=999999,
                started_at=t0,
                details={},
            ),
        )


def test_update_lww_soft_delete_and_restore(db_session: Session) -> None:
    tracker, activity_map, owner, editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)

    sleep_entry = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0,
            ended_at=t0 + timedelta(hours=1),
            memo="초기 메모",
            details={"sleep_type": "낮잠"},
        ),
    )

    # LWW partial update: only memo is in model_fields_set -> started_at, ended_at, details preserved
    updated_memo = ledger.update_entry(
        tracker.id,
        sleep_entry.id,
        editor.id,
        EntryUpdateRequest(memo=None),
    )
    assert updated_memo.memo is None
    assert updated_memo.started_at == t0
    assert updated_memo.ended_at == t0 + timedelta(hours=1)
    assert updated_memo.details == {"sleep_type": "낮잠"}
    assert updated_memo.updated_by_name == "엄마"

    # Clearing ended_at via LWW on timer-capable entry reverts to Active Timer (ended_at=None)
    reverted = ledger.update_entry(
        tracker.id,
        sleep_entry.id,
        owner.id,
        EntryUpdateRequest(ended_at=None),
    )
    assert reverted.ended_at is None

    # Point-in-time entry keeps ended_at == started_at even when ended_at=None is explicitly passed
    formula_entry = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["formula"].id,
            started_at=t0,
            details={"amount_ml": 120},
        ),
    )
    formula_updated = ledger.update_entry(
        tracker.id,
        formula_entry.id,
        editor.id,
        EntryUpdateRequest(started_at=t0 + timedelta(minutes=15), ended_at=None),
    )
    assert formula_updated.started_at == t0 + timedelta(minutes=15)
    assert formula_updated.ended_at == t0 + timedelta(minutes=15)

    # Restore on non-deleted entry -> EntryNotDeleted
    with pytest.raises(EntryNotDeleted):
        ledger.restore_entry(tracker.id, formula_entry.id, owner.id)

    # Soft delete removes from list_entries and records deleted_by_name
    deleted = ledger.delete_entry(tracker.id, formula_entry.id, editor.id)
    assert deleted.deleted_at is not None
    assert deleted.deleted_by == editor.id
    assert deleted.deleted_by_name == "엄마"
    assert all(e.id != formula_entry.id for e in ledger.list_entries(tracker.id).items)

    # Updating or deleting an already soft-deleted entry -> EntryNotFound
    with pytest.raises(EntryNotFound):
        ledger.update_entry(tracker.id, formula_entry.id, owner.id, EntryUpdateRequest(memo="x"))
    with pytest.raises(EntryNotFound):
        ledger.delete_entry(tracker.id, formula_entry.id, owner.id)

    # Restore clears deleted_at / deleted_by and brings it back to list_entries
    restored = ledger.restore_entry(tracker.id, formula_entry.id, owner.id)
    assert restored.deleted_at is None
    assert restored.deleted_by is None
    assert restored.updated_by == owner.id
    assert any(e.id == formula_entry.id for e in ledger.list_entries(tracker.id).items)


def test_active_timer_lifecycle_start_update_stop_cancel_and_errors(
    db_session: Session,
) -> None:
    tracker, activity_map, owner, editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)

    # Non-timer activity cannot start timer -> TimerNotSupported
    with pytest.raises(TimerNotSupported):
        ledger.start_timer(
            tracker,
            owner.id,
            TimerStartRequest(
                activity_type_id=activity_map["formula"].id,
                started_at=t0,
                details={"amount_ml": 160},
            ),
        )

    # Start sleep timer
    sleep_timer = ledger.start_timer(
        tracker,
        owner.id,
        TimerStartRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0,
            details={"sleep_type": "낮잠"},
        ),
    )
    assert sleep_timer.ended_at is None
    assert [t.id for t in ledger.list_active_timers(tracker.id)] == [sleep_timer.id]

    # Update running timer started_at and memo (LWW)
    updated_timer = ledger.update_timer(
        tracker.id,
        sleep_timer.id,
        editor.id,
        TimerUpdateRequest(started_at=t0 - timedelta(minutes=10), memo="조용히 잠"),
    )
    assert updated_timer.started_at == t0 - timedelta(minutes=10)
    assert updated_timer.ended_at is None
    assert updated_timer.memo == "조용히 잠"

    # Stop timer with explicit ended_at
    stopped_timer = ledger.stop_timer(
        tracker.id,
        sleep_timer.id,
        editor.id,
        TimerStopRequest(ended_at=t0 + timedelta(minutes=30)),
    )
    assert stopped_timer.ended_at == t0 + timedelta(minutes=30)
    assert ledger.list_active_timers(tracker.id) == []

    # Operating on already ended timer -> TimerAlreadyEnded
    with pytest.raises(TimerAlreadyEnded):
        ledger.stop_timer(tracker.id, sleep_timer.id, owner.id)
    with pytest.raises(TimerAlreadyEnded):
        ledger.update_timer(tracker.id, sleep_timer.id, owner.id, TimerUpdateRequest(memo="x"))
    with pytest.raises(TimerAlreadyEnded):
        ledger.cancel_timer(tracker.id, sleep_timer.id, owner.id)

    # Start another timer and cancel it -> soft deleted, TimerCancelled on subsequent ops
    bf_timer = ledger.start_timer(
        tracker,
        owner.id,
        TimerStartRequest(
            activity_type_id=activity_map["breastfeeding"].id,
            started_at=t0 + timedelta(hours=1),
            details={"side": "좌"},
        ),
    )
    cancelled = ledger.cancel_timer(tracker.id, bf_timer.id, editor.id)
    assert cancelled.deleted_at is not None
    assert cancelled.deleted_by == editor.id
    assert ledger.list_active_timers(tracker.id) == []

    with pytest.raises(TimerCancelled):
        ledger.stop_timer(tracker.id, bf_timer.id, owner.id)
    with pytest.raises(TimerCancelled):
        ledger.update_timer(tracker.id, bf_timer.id, owner.id, TimerUpdateRequest(memo="x"))
    with pytest.raises(TimerCancelled):
        ledger.cancel_timer(tracker.id, bf_timer.id, owner.id)


def test_four_active_timer_conflict_paths_raise_unified_conflict(db_session: Session) -> None:
    tracker, activity_map, owner, editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 14, 0, tzinfo=UTC)
    sleep_id = activity_map["sleep"].id

    # Create a soft-deleted active timer first (before any active timer runs)
    deleted_active = ledger.start_timer(
        tracker,
        editor.id,
        TimerStartRequest(
            activity_type_id=sleep_id,
            started_at=t0 - timedelta(hours=2),
            details={"sleep_type": "낮잠"},
        ),
    )
    ledger.cancel_timer(tracker.id, deleted_active.id, editor.id)

    # Create a completed sleep entry so we can try clearing its ended_at later
    completed_sleep = ledger.create_entry(
        tracker,
        editor.id,
        EntryCreateRequest(
            activity_type_id=sleep_id,
            started_at=t0 - timedelta(hours=1),
            ended_at=t0 - timedelta(minutes=30),
            details={"sleep_type": "낮잠"},
        ),
    )

    # Owner starts an active sleep timer
    running = ledger.start_timer(
        tracker,
        owner.id,
        TimerStartRequest(
            activity_type_id=sleep_id,
            started_at=t0,
            details={"sleep_type": "낮잠"},
        ),
    )

    def _assert_conflict(exc_info: pytest.ExceptionInfo[ActiveTimerConflict]) -> None:
        detail = exc_info.value.to_detail()
        assert detail["code"] == "ACTIVE_TIMER_CONFLICT"
        assert detail["entry_id"] == running.id
        assert detail["display_name"] == "아빠"
        assert detail["activity_type_name"] == "수면"
        assert "아빠" in detail["message"]
        assert detail["started_at"] == t0.isoformat()

    # Path 1: start_timer
    with pytest.raises(ActiveTimerConflict) as exc_start:
        ledger.start_timer(
            tracker,
            editor.id,
            TimerStartRequest(activity_type_id=sleep_id, started_at=t0, details={"sleep_type": "낮잠"}),
        )
    _assert_conflict(exc_start)

    # Path 2: create_entry with ended_at=None
    with pytest.raises(ActiveTimerConflict) as exc_create:
        ledger.create_entry(
            tracker,
            editor.id,
            EntryCreateRequest(
                activity_type_id=sleep_id,
                started_at=t0,
                ended_at=None,
                details={"sleep_type": "낮잠"},
            ),
        )
    _assert_conflict(exc_create)

    # Path 3: update_entry clearing ended_at=None
    with pytest.raises(ActiveTimerConflict) as exc_update:
        ledger.update_entry(
            tracker.id,
            completed_sleep.id,
            editor.id,
            EntryUpdateRequest(ended_at=None),
        )
    _assert_conflict(exc_update)

    # Path 4: restore_entry on soft-deleted active timer
    with pytest.raises(ActiveTimerConflict) as exc_restore:
        ledger.restore_entry(tracker.id, deleted_active.id, editor.id)
    _assert_conflict(exc_restore)

    # Original running timer remains intact
    active = ledger.list_active_timers(tracker.id)
    assert [t.id for t in active] == [running.id]


def test_get_prefill_uses_latest_non_deleted_breastfeeding_and_non_empty_formula(
    db_session: Session,
) -> None:
    tracker, activity_map, owner, _editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 8, 0, tzinfo=UTC)

    # Empty tracker -> None/None
    empty_prefill = ledger.get_prefill(tracker.id)
    assert empty_prefill.breastfeeding_last_side is None
    assert empty_prefill.formula_last_amount_ml is None

    # Breastfeeding entries: latest non-deleted is "좌" (newer "우" is soft-deleted)
    ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["breastfeeding"].id,
            started_at=t0,
            ended_at=t0 + timedelta(minutes=15),
            details={"side": "좌"},
        ),
    )
    deleted_bf = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["breastfeeding"].id,
            started_at=t0 + timedelta(hours=1),
            ended_at=t0 + timedelta(hours=1, minutes=15),
            details={"side": "우"},
        ),
    )
    ledger.delete_entry(tracker.id, deleted_bf.id, owner.id)

    # Formula entries: 180ml followed by empty {} -> prefill still returns 180
    ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["formula"].id,
            started_at=t0,
            details={"amount_ml": 180},
        ),
    )
    ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["formula"].id,
            started_at=t0 + timedelta(hours=2),
            details={},
        ),
    )

    prefill = ledger.get_prefill(tracker.id)
    assert prefill.breastfeeding_last_side == "좌"
    assert prefill.formula_last_amount_ml == 180


def test_cross_tracker_isolation_concurrent_timers_and_restore_completed_entry(
    db_session: Session,
) -> None:
    tracker_a, activity_map, owner, editor = _seed_tracker(db_session)
    tracker_b = Tracker(category="babycare", name="장준 육아")
    db_session.add(tracker_b)
    db_session.commit()
    db_session.refresh(tracker_b)

    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 15, 0, tzinfo=UTC)

    # Same Activity Type can run concurrently across different Trackers
    timer_a_sleep = ledger.start_timer(
        tracker_a,
        owner.id,
        TimerStartRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0 + timedelta(minutes=10),
            details={"sleep_type": "낮잠"},
        ),
    )
    timer_b_sleep = ledger.start_timer(
        tracker_b,
        owner.id,
        TimerStartRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0,
            details={"sleep_type": "낮잠"},
        ),
    )

    # Different timer-capable Activity Type runs concurrently in tracker_a;
    # list_active_timers returns oldest first (started_at.asc(), id.asc())
    timer_a_bf = ledger.start_timer(
        tracker_a,
        editor.id,
        TimerStartRequest(
            activity_type_id=activity_map["breastfeeding"].id,
            started_at=t0,
            details={"side": "우"},
        ),
    )
    assert [t.id for t in ledger.list_active_timers(tracker_a.id)] == [
        timer_a_bf.id,
        timer_a_sleep.id,
    ]
    assert [t.id for t in ledger.list_active_timers(tracker_b.id)] == [timer_b_sleep.id]

    # Tracker B cannot mutate or read Tracker A's entries/timers
    with pytest.raises(EntryNotFound):
        ledger.update_entry(tracker_b.id, timer_a_sleep.id, owner.id, EntryUpdateRequest(memo="x"))
    with pytest.raises(EntryNotFound):
        ledger.delete_entry(tracker_b.id, timer_a_sleep.id, owner.id)
    with pytest.raises(EntryNotFound):
        ledger.restore_entry(tracker_b.id, timer_a_sleep.id, owner.id)
    with pytest.raises(EntryNotFound):
        ledger.stop_timer(tracker_b.id, timer_a_sleep.id, owner.id)
    with pytest.raises(EntryNotFound):
        ledger.update_timer(tracker_b.id, timer_a_sleep.id, owner.id, TimerUpdateRequest(memo="x"))
    with pytest.raises(EntryNotFound):
        ledger.cancel_timer(tracker_b.id, timer_a_sleep.id, owner.id)

    assert ledger.get_prefill(tracker_b.id).breastfeeding_last_side is None
    assert ledger.get_prefill(tracker_a.id).breastfeeding_last_side == "우"

    # Soft-deleting an Active Timer via delete_entry frees the slot for a new timer
    ledger.delete_entry(tracker_a.id, timer_a_sleep.id, owner.id)
    restarted = ledger.create_entry(
        tracker_a,
        editor.id,
        EntryCreateRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0 + timedelta(minutes=20),
            ended_at=None,
            details={"sleep_type": "밤잠"},
        ),
    )
    assert restarted.ended_at is None

    # Restoring a completed (non-active) entry succeeds even while an Active Timer is running
    completed = ledger.create_entry(
        tracker_a,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0 - timedelta(hours=2),
            ended_at=t0 - timedelta(hours=1),
            details={"sleep_type": "낮잠"},
        ),
    )
    ledger.delete_entry(tracker_a.id, completed.id, owner.id)
    restored_completed = ledger.restore_entry(tracker_a.id, completed.id, owner.id)
    assert restored_completed.deleted_at is None
    assert restored_completed.ended_at == t0 - timedelta(hours=1)


def test_lww_and_timer_edge_cases_and_tie_breaking(db_session: Session) -> None:
    tracker, activity_map, owner, editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 16, 0, tzinfo=UTC)

    # Tie-breaking on equal started_at -> id.desc()
    e1 = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["bath"].id,
            started_at=t0,
            details={"bath_type": "물목욕"},
        ),
    )
    e2 = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["memo"].id,
            started_at=t0,
            memo="목욕 후",
            details={},
        ),
    )
    assert [e.id for e in ledger.list_entries(tracker.id).items] == [e2.id, e1.id]

    # Moving point-in-time started_at forward without ended_at shifts ended_at == new started_at
    shifted = ledger.update_entry(
        tracker.id,
        e1.id,
        editor.id,
        EntryUpdateRequest(started_at=t0 + timedelta(hours=1)),
    )
    assert shifted.started_at == t0 + timedelta(hours=1)
    assert shifted.ended_at == t0 + timedelta(hours=1)

    # Moving timer-capable started_at past existing ended_at -> EntryValidationError
    sleep_entry = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0,
            ended_at=t0 + timedelta(minutes=30),
            memo="  초기  ",
            details={"sleep_type": "낮잠"},
        ),
    )
    with pytest.raises(EntryValidationError, match="ended_at"):
        ledger.update_entry(
            tracker.id,
            sleep_entry.id,
            owner.id,
            EntryUpdateRequest(started_at=t0 + timedelta(hours=1)),
        )

    # Whitespace-only memo normalizes to None; invalid details raises EntryValidationError without mutating
    memo_cleared = ledger.update_entry(
        tracker.id,
        sleep_entry.id,
        editor.id,
        EntryUpdateRequest(memo="   "),
    )
    assert memo_cleared.memo is None

    with pytest.raises(EntryValidationError):
        ledger.update_entry(
            tracker.id,
            sleep_entry.id,
            editor.id,
            EntryUpdateRequest(details={"sleep_type": "쪽잠"}),
        )

    # start_timer with started_at=None defaults to UTC; stop_timer with payload=None sets ended_at
    auto_timer = ledger.start_timer(
        tracker,
        owner.id,
        TimerStartRequest(
            activity_type_id=activity_map["sleep"].id,
            memo="  자동 시작  ",
            details={"sleep_type": "낮잠"},
        ),
    )
    assert auto_timer.started_at.tzinfo is not None
    assert auto_timer.memo == "자동 시작"

    # update_timer updates details & clears memo while remaining active
    updated_timer = ledger.update_timer(
        tracker.id,
        auto_timer.id,
        editor.id,
        TimerUpdateRequest(details={"sleep_type": "밤잠"}, memo=None),
    )
    assert updated_timer.details == {"sleep_type": "밤잠"}
    assert updated_timer.memo is None
    assert updated_timer.ended_at is None

    # stop_timer with ended_at < started_at -> EntryValidationError and timer stays active
    with pytest.raises(EntryValidationError, match="ended_at"):
        ledger.stop_timer(
            tracker.id,
            auto_timer.id,
            editor.id,
            TimerStopRequest(ended_at=updated_timer.started_at - timedelta(minutes=5)),
        )
    assert [t.id for t in ledger.list_active_timers(tracker.id)] == [auto_timer.id]

    # stop_timer with payload=None stops the timer and preserves details
    stopped = ledger.stop_timer(tracker.id, auto_timer.id, owner.id)
    assert stopped.ended_at is not None
    assert stopped.ended_at >= stopped.started_at
    assert stopped.details == {"sleep_type": "밤잠"}
    assert ledger.list_active_timers(tracker.id) == []


def test_get_prefill_skips_deleted_formula_and_respects_20_entry_window(
    db_session: Session,
) -> None:
    tracker, activity_map, owner, _editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 7, 0, tzinfo=UTC)

    # Older formula with amount_ml, then 20 newer empty formula entries -> outside 20-entry window
    ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["formula"].id,
            started_at=t0,
            details={"amount_ml": 150},
        ),
    )
    for idx in range(1, 21):
        ledger.create_entry(
            tracker,
            owner.id,
            EntryCreateRequest(
                activity_type_id=activity_map["formula"].id,
                started_at=t0 + timedelta(minutes=idx),
                details={},
            ),
        )
    assert ledger.get_prefill(tracker.id).formula_last_amount_ml is None

    # Adding a valid amount_ml and soft-deleting it still returns None
    recent_formula = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["formula"].id,
            started_at=t0 + timedelta(hours=1),
            details={"amount_ml": 200},
        ),
    )
    assert ledger.get_prefill(tracker.id).formula_last_amount_ml == 200
    ledger.delete_entry(tracker.id, recent_formula.id, owner.id)
    assert ledger.get_prefill(tracker.id).formula_last_amount_ml is None


def test_update_entry_noop_preserves_updater_and_updated_at(
    db_session: Session,
) -> None:
    tracker, activity_map, owner, editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 9, 0, tzinfo=UTC)

    created = ledger.create_entry(
        tracker,
        owner.id,
        EntryCreateRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0,
            ended_at=t0 + timedelta(hours=1),
            memo="잘 잠",
            details={"sleep_type": "낮잠"},
        ),
    )
    assert created.created_at == created.updated_at
    assert created.updated_by == owner.id
    assert created.updated_by_name == "아빠"

    # Another Member sends identical values (with whitespace padding on memo) -> no-op
    noop = ledger.update_entry(
        tracker.id,
        created.id,
        editor.id,
        EntryUpdateRequest(
            started_at=t0,
            ended_at=t0 + timedelta(hours=1),
            memo="  잘 잠  ",
            details={"sleep_type": "낮잠"},
        ),
    )
    assert noop.updated_by == owner.id
    assert noop.updated_by_name == "아빠"
    assert noop.updated_at == created.updated_at

    # Real change by editor updates updated_by and updated_at
    changed = ledger.update_entry(
        tracker.id,
        created.id,
        editor.id,
        EntryUpdateRequest(memo="깨어남"),
    )
    assert changed.memo == "깨어남"
    assert changed.updated_by == editor.id
    assert changed.updated_by_name == "엄마"
    assert changed.updated_at >= created.updated_at


def test_update_timer_noop_preserves_updater_and_stop_timer_updates_it(
    db_session: Session,
) -> None:
    tracker, activity_map, owner, editor = _seed_tracker(db_session)
    ledger = EntryLedger(db_session)
    t0 = datetime(2026, 12, 17, 21, 0, tzinfo=UTC)

    timer = ledger.start_timer(
        tracker,
        owner.id,
        TimerStartRequest(
            activity_type_id=activity_map["sleep"].id,
            started_at=t0,
            memo="밤잠 시작",
            details={"sleep_type": "밤잠"},
        ),
    )
    assert timer.created_at == timer.updated_at
    assert timer.updated_by == owner.id
    assert timer.updated_by_name == "아빠"

    # Another Member sends identical values to update_timer -> no-op
    noop = ledger.update_timer(
        tracker.id,
        timer.id,
        editor.id,
        TimerUpdateRequest(
            started_at=t0,
            memo="  밤잠 시작  ",
            details={"sleep_type": "밤잠"},
        ),
    )
    assert noop.updated_by == owner.id
    assert noop.updated_by_name == "아빠"
    assert noop.updated_at == timer.updated_at

    # Real change to started_at updates updated_by and updated_at
    shifted = ledger.update_timer(
        tracker.id,
        timer.id,
        editor.id,
        TimerUpdateRequest(started_at=t0 + timedelta(minutes=5)),
    )
    assert shifted.updated_by == editor.id
    assert shifted.updated_by_name == "엄마"
    assert shifted.updated_at >= timer.updated_at

    # Another Member (owner) stops the timer -> updated_by becomes owner
    stopped = ledger.stop_timer(
        tracker.id,
        timer.id,
        owner.id,
        TimerStopRequest(ended_at=t0 + timedelta(hours=8)),
    )
    assert stopped.ended_at == t0 + timedelta(hours=8)
    assert stopped.updated_by == owner.id
    assert stopped.updated_by_name == "아빠"
    assert stopped.updated_at >= shifted.updated_at
