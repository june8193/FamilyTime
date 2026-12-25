from dataclasses import fields as dataclass_fields
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.activity_types import (
    ResolvedActivityType,
    get_tracker_activity_types_by_ids,
    resolve_activity_type_spec,
)
from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.ledger import EntryLedger
from app.entries.schemas import EntryResponse
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import ActivityFilters, Member, RoutineRule, Tracker, ensure_utc, utcnow
from app.routine_rules.schemas import (
    RoutineRuleCleanupResponse,
    RoutineRuleCreateRequest,
    RoutineRuleReorderRequest,
    RoutineRuleResponse,
    RoutineRuleState,
    RoutineRuleUpdateRequest,
)
from app.routine_rules.service import (
    delete_expired_routine_rules,
    ensure_routine_rule_cap,
    get_routine_rule_or_404,
    non_expired_routine_rule_clause,
    publish_routine_rules_update,
    set_routine_rule_dismissed,
)
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access

MAX_HISTORY_LOOKBACK_DAYS = 180
HISTORY_LOOKBACK_BUFFER_DAYS = 7

routine_rules_router = APIRouter(
    prefix="/api/trackers/{tracker_id}/routine-rules",
    tags=["routine-rules"],
)


def _validate_activity_type_ids(
    db: Session, tracker: Tracker, activity_type_ids: list[int]
) -> dict[int, ResolvedActivityType]:
    if not activity_type_ids:
        return {}
    requested = set(activity_type_ids)
    by_id = get_tracker_activity_types_by_ids(db, tracker, requested)
    if set(by_id) != requested:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="One or more Activity Types are inactive or do not belong to this Tracker",
        )
    return by_id


def _validate_activity_filters(
    activity_types_by_id: dict[int, ResolvedActivityType],
    filters: ActivityFilters,
) -> None:
    for aid_key, field_map in filters.items():
        activity_type = activity_types_by_id[int(aid_key)]
        spec = resolve_activity_type_spec(activity_type)
        select_fields = spec.allowed_select_filters()
        text_fields = spec.allowed_text_filters()
        for field_key, values in field_map.items():
            if field_key in select_fields:
                allowed_options = select_fields[field_key]
                if any(val not in allowed_options for val in values):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=(
                            f"Invalid option value in filter '{field_key}' for "
                            f"Activity Type '{activity_type.name}'"
                        ),
                    )
                continue
            if field_key in text_fields:
                max_length = text_fields[field_key]
                for val in values:
                    if not val.strip():
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                            detail=(
                                f"Filter value for '{field_key}' in "
                                f"Activity Type '{activity_type.name}' must not be blank"
                            ),
                        )
                    if max_length is not None and len(val) > max_length:
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                            detail=(
                                f"Filter value for '{field_key}' in "
                                f"Activity Type '{activity_type.name}' must be at most "
                                f"{max_length} characters"
                            ),
                        )
                continue
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=(
                    f"Field '{field_key}' is not a valid filter for "
                    f"Activity Type '{activity_type.name}'"
                ),
            )


@routine_rules_router.get("", response_model=list[RoutineRuleResponse])
def list_routine_rules(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> list[RoutineRule]:
    """List routine rules for a Tracker ordered by (display_order, id)."""
    get_tracker_access(db, tracker_id, current_member)
    return list(
        db.scalars(
            select(RoutineRule)
            .where(RoutineRule.tracker_id == tracker_id)
            .order_by(RoutineRule.display_order.asc(), RoutineRule.id.asc())
        )
    )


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
    activity_types_by_id = _validate_activity_type_ids(
        db,
        access.tracker,
        [*payload.source_activity_type_ids, *payload.target_activity_type_ids],
    )
    _validate_activity_filters(activity_types_by_id, payload.source_activity_filters)
    _validate_activity_filters(activity_types_by_id, payload.target_activity_filters)

    ensure_routine_rule_cap(db, tracker_id)
    max_order = db.scalar(
        select(func.max(RoutineRule.display_order)).where(RoutineRule.tracker_id == tracker_id)
    )
    next_order = 0 if max_order is None else max_order + 1

    rule = RoutineRule(
        tracker_id=tracker_id,
        name=payload.name,
        intent=payload.intent,
        rule_type=payload.rule_type,
        source_activity_type_ids=payload.source_activity_type_ids,
        source_activity_filters=payload.source_activity_filters,
        target_activity_type_ids=payload.target_activity_type_ids,
        target_activity_filters=payload.target_activity_filters,
        target_count=payload.target_count,
        anchor=payload.anchor,
        min_minutes=payload.min_minutes,
        max_minutes=payload.max_minutes,
        active_window_start=payload.active_window_start,
        active_window_end=payload.active_window_end,
        daily_start=payload.daily_start,
        daily_end=payload.daily_end,
        max_consecutive_days=payload.max_consecutive_days,
        rest_days=payload.rest_days,
        target_unit=payload.target_unit,
        activated_date=payload.activated_date,
        expires_at=payload.expires_at,
        message=payload.message,
        is_enabled=payload.is_enabled,
        display_order=next_order,
        created_by=current_member.id,
        updated_by=current_member.id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    publish_routine_rules_update(broker, tracker_id, "rule_created", rule.id)
    return rule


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

    updates = payload.model_dump(exclude_unset=True)
    for required_field in (
        "name",
        "intent",
        "rule_type",
        "source_activity_type_ids",
        "source_activity_filters",
        "target_activity_type_ids",
        "target_activity_filters",
        "is_enabled",
    ):
        if required_field in updates and updates[required_field] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{required_field} cannot be null",
            )

    ids_to_validate: list[int] = []
    if "source_activity_type_ids" in updates:
        ids_to_validate.extend(updates["source_activity_type_ids"])
    elif updates.get("source_activity_filters"):
        ids_to_validate.extend(rule.source_activity_type_ids)
    if "target_activity_type_ids" in updates:
        ids_to_validate.extend(updates["target_activity_type_ids"])
    elif updates.get("target_activity_filters"):
        ids_to_validate.extend(rule.target_activity_type_ids)
    activity_types_by_id = _validate_activity_type_ids(db, access.tracker, ids_to_validate)

    state_kwargs = {
        f.name: updates.get(f.name, getattr(rule, f.name))
        for f in dataclass_fields(RoutineRuleState)
    }
    state = RoutineRuleState(**state_kwargs)
    try:
        state.validate()
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    now = utcnow()
    was_expired = rule.expires_at is not None and ensure_utc(rule.expires_at) <= now
    will_be_active = state.expires_at is None or ensure_utc(state.expires_at) > now
    if was_expired and will_be_active:
        ensure_routine_rule_cap(db, tracker_id, now=now)

    if "source_activity_filters" in updates and state.source_activity_filters:
        _validate_activity_filters(activity_types_by_id, state.source_activity_filters)
    if "target_activity_filters" in updates and state.target_activity_filters:
        _validate_activity_filters(activity_types_by_id, state.target_activity_filters)

    for field, value in updates.items():
        setattr(rule, field, value)
    rule.updated_by = current_member.id

    db.commit()
    db.refresh(rule)
    publish_routine_rules_update(broker, tracker_id, "rule_updated", rule.id)
    return rule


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

    db.delete(rule)
    db.commit()
    publish_routine_rules_update(broker, tracker_id, "rule_deleted", rule_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
