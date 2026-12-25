from dataclasses import fields as dataclass_fields
from datetime import datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, and_, delete, func, or_, select
from sqlalchemy.orm import Session

from app.activity_types import (
    ResolvedActivityType,
    get_tracker_activity_types_by_ids,
    resolve_activity_type_spec,
)
from app.entries.sse import TrackerEventBroker
from app.models import ActivityFilters, RoutineRule, Tracker, ensure_utc, utcnow
from app.routine_rules.schemas import (
    MAX_ROUTINE_RULES_PER_TRACKER,
    RoutineRuleCreateRequest,
    RoutineRuleResponse,
    RoutineRuleState,
    RoutineRuleUpdateRequest,
)


def is_routine_rule_expired(rule: RoutineRule, *, now: datetime | None = None) -> bool:
    """Return True when a temporary rule's expiration timestamp has passed."""
    if rule.expires_at is None:
        return False
    cutoff = now if now is not None else utcnow()
    return ensure_utc(rule.expires_at) <= ensure_utc(cutoff)


def ensure_future_expiration(
    expires_at: datetime | None,
    *,
    now: datetime | None = None,
) -> datetime:
    """Normalize expires_at to UTC and raise 422 when missing or not in the future."""
    if expires_at is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="expires_at is required for temporary routine guides",
        )
    normalized = ensure_utc(expires_at)
    cutoff = ensure_utc(now if now is not None else utcnow())
    if normalized <= cutoff:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="expires_at must be in the future",
        )
    return normalized


def validate_routine_rule_activity_type_ids(
    db: Session,
    tracker: Tracker,
    activity_type_ids: list[int],
) -> dict[int, ResolvedActivityType]:
    """Verify every Activity Type ID is active and belongs to the Tracker."""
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


def validate_routine_rule_activity_filters(
    activity_types_by_id: dict[int, ResolvedActivityType],
    filters: ActivityFilters,
) -> None:
    """Verify activity filter keys and values match each Activity Type spec."""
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


def create_routine_rule_record(
    db: Session,
    tracker: Tracker,
    payload: RoutineRuleCreateRequest,
    actor_member_id: int,
    broker: TrackerEventBroker,
    *,
    now: datetime | None = None,
) -> RoutineRule:
    """Validate and persist a new RoutineRule and broadcast routine_rules_updated."""
    activity_types_by_id = validate_routine_rule_activity_type_ids(
        db,
        tracker,
        [*payload.source_activity_type_ids, *payload.target_activity_type_ids],
    )
    validate_routine_rule_activity_filters(activity_types_by_id, payload.source_activity_filters)
    validate_routine_rule_activity_filters(activity_types_by_id, payload.target_activity_filters)

    ensure_routine_rule_cap(db, tracker.id, now=now)
    max_order = db.scalar(
        select(func.max(RoutineRule.display_order)).where(RoutineRule.tracker_id == tracker.id)
    )
    next_order = 0 if max_order is None else max_order + 1

    rule = RoutineRule(
        tracker_id=tracker.id,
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
        created_by=actor_member_id,
        updated_by=actor_member_id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    publish_routine_rules_update(broker, tracker.id, "rule_created", rule.id)
    return rule


def ensure_temporary_routine_rule(rule: RoutineRule) -> None:
    """Raise 422 when attempting a temporary-only mutation on a permanent rule."""
    if rule.expires_at is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only temporary routine rules (with expires_at) can be modified or deleted via this operation",
        )


def update_routine_rule_record(
    db: Session,
    tracker: Tracker,
    rule: RoutineRule,
    payload: RoutineRuleUpdateRequest,
    actor_member_id: int,
    broker: TrackerEventBroker,
    *,
    now: datetime | None = None,
) -> RoutineRule:
    """Partially validate and update a RoutineRule and broadcast routine_rules_updated."""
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
    activity_types_by_id = validate_routine_rule_activity_type_ids(db, tracker, ids_to_validate)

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

    cutoff = ensure_utc(now if now is not None else utcnow())
    was_expired = is_routine_rule_expired(rule, now=cutoff)
    will_be_active = state.expires_at is None or ensure_utc(state.expires_at) > cutoff
    if was_expired and will_be_active:
        ensure_routine_rule_cap(db, tracker.id, now=cutoff)

    if "source_activity_filters" in updates and state.source_activity_filters:
        validate_routine_rule_activity_filters(activity_types_by_id, state.source_activity_filters)
    if "target_activity_filters" in updates and state.target_activity_filters:
        validate_routine_rule_activity_filters(activity_types_by_id, state.target_activity_filters)

    for field, value in updates.items():
        setattr(rule, field, value)
    rule.updated_by = actor_member_id

    db.commit()
    db.refresh(rule)
    publish_routine_rules_update(broker, tracker.id, "rule_updated", rule.id)
    return rule


def delete_routine_rule_record(
    db: Session,
    tracker_id: int,
    rule: RoutineRule,
    broker: TrackerEventBroker,
) -> None:
    """Delete a RoutineRule and broadcast routine_rules_updated."""
    rule_id = rule.id
    db.delete(rule)
    db.commit()
    publish_routine_rules_update(broker, tracker_id, "rule_deleted", rule_id)


def list_routine_rules_for_tracker(db: Session, tracker_id: int) -> list[RoutineRule]:
    """Return all routine rules for a Tracker ordered by (display_order, id)."""
    return list(
        db.scalars(
            select(RoutineRule)
            .where(RoutineRule.tracker_id == tracker_id)
            .order_by(RoutineRule.display_order.asc(), RoutineRule.id.asc())
        )
    )


def serialize_routine_rule_with_status(
    rule: RoutineRule,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Serialize a RoutineRule with derived temporary/expired status flags."""
    payload = RoutineRuleResponse.model_validate(rule).model_dump(mode="json")
    payload["is_temporary"] = rule.expires_at is not None
    payload["is_expired"] = is_routine_rule_expired(rule, now=now)
    return payload


def non_expired_routine_rule_clause(now: datetime | None = None) -> ColumnElement[bool]:
    """Return SQLAlchemy predicate matching permanent and not-yet-expired temporary rules."""
    cutoff = now if now is not None else utcnow()
    return or_(RoutineRule.expires_at.is_(None), RoutineRule.expires_at > cutoff)


def expired_routine_rule_clause(now: datetime | None = None) -> ColumnElement[bool]:
    """Return SQLAlchemy predicate matching temporary rules whose expiration has passed."""
    cutoff = now if now is not None else utcnow()
    return and_(RoutineRule.expires_at.is_not(None), RoutineRule.expires_at <= cutoff)


def count_non_expired_routine_rules(
    db: Session,
    tracker_id: int,
    *,
    now: datetime | None = None,
) -> int:
    """Count permanent and not-yet-expired temporary routine rules for a Tracker."""
    count = db.scalar(
        select(func.count(RoutineRule.id)).where(
            RoutineRule.tracker_id == tracker_id,
            non_expired_routine_rule_clause(now),
        )
    )
    return int(count or 0)


def ensure_routine_rule_cap(
    db: Session,
    tracker_id: int,
    *,
    now: datetime | None = None,
) -> None:
    """Raise 422 when the Tracker already has the maximum number of non-expired rules."""
    if count_non_expired_routine_rules(db, tracker_id, now=now) >= MAX_ROUTINE_RULES_PER_TRACKER:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Maximum of {MAX_ROUTINE_RULES_PER_TRACKER} routine rules per Tracker reached",
        )


def get_routine_rule_or_404(db: Session, tracker_id: int, rule_id: int) -> RoutineRule:
    """Return a RoutineRule belonging to tracker_id or raise 404."""
    rule = db.scalar(
        select(RoutineRule).where(
            RoutineRule.id == rule_id,
            RoutineRule.tracker_id == tracker_id,
        )
    )
    if rule is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routine rule not found")
    return rule


def publish_routine_rules_update(
    broker: TrackerEventBroker,
    tracker_id: int,
    reason: str,
    rule_id: int | None = None,
) -> None:
    """Broadcast a routine_rules_updated SSE event for the given Tracker."""
    payload: dict[str, int | str] = {"tracker_id": tracker_id, "reason": reason}
    if rule_id is not None:
        payload["rule_id"] = rule_id
    broker.publish(tracker_id, "routine_rules_updated", payload)


def set_routine_rule_dismissed(
    db: Session,
    tracker_id: int,
    rule_id: int,
    actor_member_id: int,
    broker: TrackerEventBroker,
    *,
    dismissed: bool,
) -> RoutineRule:
    """Dismiss a rule for the current cycle or restore it, and emit an SSE event."""
    rule = get_routine_rule_or_404(db, tracker_id, rule_id)
    rule.dismissed_at = utcnow() if dismissed else None
    rule.updated_by = actor_member_id
    db.commit()
    db.refresh(rule)
    reason = "rule_dismissed" if dismissed else "rule_restored"
    publish_routine_rules_update(broker, tracker_id, reason, rule.id)
    return rule


def delete_expired_routine_rules(
    db: Session,
    tracker_id: int,
    broker: TrackerEventBroker,
    *,
    now: datetime | None = None,
) -> int:
    """Bulk-delete expired temporary routine rules for a Tracker and emit SSE if any were removed."""
    result = db.execute(
        delete(RoutineRule).where(
            RoutineRule.tracker_id == tracker_id,
            expired_routine_rule_clause(now),
        )
    )
    deleted_count = int(result.rowcount or 0)
    if deleted_count > 0:
        db.commit()
        publish_routine_rules_update(broker, tracker_id, "expired_rules_deleted")
    return deleted_count
