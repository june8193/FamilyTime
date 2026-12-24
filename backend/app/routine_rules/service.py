from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.entries.sse import TrackerEventBroker
from app.models import RoutineRule, utcnow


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
