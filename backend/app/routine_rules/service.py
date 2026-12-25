from datetime import datetime

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, and_, delete, func, or_, select
from sqlalchemy.orm import Session

from app.entries.sse import TrackerEventBroker
from app.models import RoutineRule, utcnow
from app.routine_rules.schemas import MAX_ROUTINE_RULES_PER_TRACKER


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
