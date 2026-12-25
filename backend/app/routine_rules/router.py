from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.ledger import EntryLedger
from app.entries.schemas import EntryResponse
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import Member, RoutineRule, utcnow
from app.routine_rules.schemas import (
    RoutineRuleCleanupResponse,
    RoutineRuleCreateRequest,
    RoutineRuleReorderRequest,
    RoutineRuleResponse,
    RoutineRuleUpdateRequest,
)
from app.routine_rules.service import (
    create_routine_rule_record,
    delete_expired_routine_rules,
    delete_routine_rule_record,
    get_routine_rule_or_404,
    list_routine_rules_for_tracker,
    non_expired_routine_rule_clause,
    publish_routine_rules_update,
    set_routine_rule_dismissed,
    update_routine_rule_record,
)
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access

MAX_HISTORY_LOOKBACK_DAYS = 180
HISTORY_LOOKBACK_BUFFER_DAYS = 7

routine_rules_router = APIRouter(
    prefix="/api/trackers/{tracker_id}/routine-rules",
    tags=["routine-rules"],
)


@routine_rules_router.get("", response_model=list[RoutineRuleResponse])
def list_routine_rules(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> list[RoutineRule]:
    """List routine rules for a Tracker ordered by (display_order, id)."""
    get_tracker_access(db, tracker_id, current_member)
    return list_routine_rules_for_tracker(db, tracker_id)


@routine_rules_router.get("/history", response_model=list[EntryResponse])
def list_routine_rule_history(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> list[EntryResponse]:
    """Return non-deleted Entries needed to evaluate active consecutive_days rules."""
    get_tracker_access(db, tracker_id, current_member)
    rules = list(
        db.scalars(
            select(RoutineRule).where(
                RoutineRule.tracker_id == tracker_id,
                RoutineRule.rule_type == "consecutive_days",
                RoutineRule.is_enabled.is_(True),
                non_expired_routine_rule_clause(),
            )
        )
    )
    if not rules:
        return []

    activity_ids = {aid for rule in rules for aid in rule.source_activity_type_ids}
    if not activity_ids:
        return []

    lookback_days = min(
        MAX_HISTORY_LOOKBACK_DAYS,
        max((rule.max_consecutive_days or 0) + (rule.rest_days or 0) for rule in rules)
        + HISTORY_LOOKBACK_BUFFER_DAYS,
    )
    since = utcnow() - timedelta(days=lookback_days)
    return EntryLedger(db).list_entries_by_activity_since(tracker_id, activity_ids, since)


@routine_rules_router.post(
    "", response_model=RoutineRuleResponse, status_code=status.HTTP_201_CREATED
)
def create_routine_rule(
    tracker_id: int,
    payload: RoutineRuleCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> RoutineRule:
    """Create a routine rule for a Tracker (Editor or Owner only)."""
    access = get_tracker_access(
        db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES
    )
    return create_routine_rule_record(
        db, access.tracker, payload, current_member.id, broker
    )


@routine_rules_router.put("/reorder", response_model=list[RoutineRuleResponse])
def reorder_routine_rules(
    tracker_id: int,
    payload: RoutineRuleReorderRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> list[RoutineRule]:
    """Reorder all routine rules for a Tracker (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)

    existing_rules = list(
        db.scalars(select(RoutineRule).where(RoutineRule.tracker_id == tracker_id))
    )
    existing_by_id = {rule.id: rule for rule in existing_rules}
    if len(payload.rule_ids) != len(set(payload.rule_ids)) or set(payload.rule_ids) != set(
        existing_by_id
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="rule_ids must match the exact set of routine rules for this Tracker",
        )

    reordered: list[RoutineRule] = []
    for order, rule_id in enumerate(payload.rule_ids):
        rule = existing_by_id[rule_id]
        rule.display_order = order
        rule.updated_by = current_member.id
        reordered.append(rule)

    db.commit()
    for rule in reordered:
        db.refresh(rule)
    publish_routine_rules_update(broker, tracker_id, "rules_reordered")
    return reordered


@routine_rules_router.patch("/{rule_id}", response_model=RoutineRuleResponse)
def update_routine_rule(
    tracker_id: int,
    rule_id: int,
    payload: RoutineRuleUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> RoutineRule:
    """Partially update a routine rule (Editor or Owner only)."""
    access = get_tracker_access(
        db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES
    )
    rule = get_routine_rule_or_404(db, tracker_id, rule_id)
    return update_routine_rule_record(
        db, access.tracker, rule, payload, current_member.id, broker
    )


@routine_rules_router.post("/{rule_id}/dismiss", response_model=RoutineRuleResponse)
def dismiss_routine_rule(
    tracker_id: int,
    rule_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> RoutineRule:
    """Dismiss a routine rule for the current cycle (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    return set_routine_rule_dismissed(
        db, tracker_id, rule_id, current_member.id, broker, dismissed=True
    )


@routine_rules_router.post("/{rule_id}/restore", response_model=RoutineRuleResponse)
def restore_routine_rule(
    tracker_id: int,
    rule_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> RoutineRule:
    """Restore a dismissed routine rule (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    return set_routine_rule_dismissed(
        db, tracker_id, rule_id, current_member.id, broker, dismissed=False
    )


@routine_rules_router.delete("/expired", response_model=RoutineRuleCleanupResponse)
def cleanup_expired_routine_rules(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> RoutineRuleCleanupResponse:
    """Bulk-delete expired temporary routine rules for a Tracker (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    deleted_count = delete_expired_routine_rules(db, tracker_id, broker)
    return RoutineRuleCleanupResponse(deleted_count=deleted_count)


@routine_rules_router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_routine_rule(
    tracker_id: int,
    rule_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> Response:
    """Delete a routine rule belonging to a Tracker (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    rule = get_routine_rule_or_404(db, tracker_id, rule_id)
    delete_routine_rule_record(db, tracker_id, rule, broker)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
