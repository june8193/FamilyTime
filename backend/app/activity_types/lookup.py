from collections.abc import Iterable

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import ActivityType, Tracker


def tracker_activity_types_filter(tracker: Tracker):
    """Return SQLAlchemy predicate matching built-in or custom Activity Types for a Tracker."""
    return or_(
        (ActivityType.tracker_id.is_(None)) & (ActivityType.category == tracker.category),
        ActivityType.tracker_id == tracker.id,
    )


def list_tracker_activity_types(
    db: Session,
    tracker: Tracker,
    *,
    include_inactive: bool = False,
) -> list[ActivityType]:
    """List built-in and custom Activity Types belonging to a Tracker."""
    stmt = select(ActivityType).where(tracker_activity_types_filter(tracker))
    if not include_inactive:
        stmt = stmt.where(ActivityType.is_active.is_(True))
    return list(db.scalars(stmt.order_by(ActivityType.display_order.asc(), ActivityType.id.asc())))


def get_tracker_activity_type(
    db: Session,
    tracker: Tracker,
    activity_type_id: int,
    *,
    active_only: bool = True,
) -> ActivityType | None:
    """Fetch a single Activity Type within a Tracker's scope, or None if not found."""
    stmt = select(ActivityType).where(
        ActivityType.id == activity_type_id,
        tracker_activity_types_filter(tracker),
    )
    if active_only:
        stmt = stmt.where(ActivityType.is_active.is_(True))
    return db.scalar(stmt)


def require_tracker_activity_type(
    db: Session,
    tracker: Tracker,
    activity_type_id: int,
) -> ActivityType:
    """Fetch an active Activity Type within a Tracker's scope or raise HTTP 422."""
    activity_type = get_tracker_activity_type(db, tracker, activity_type_id)
    if activity_type is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Activity Type is inactive or does not belong to this Tracker",
        )
    return activity_type


def get_tracker_activity_types_by_ids(
    db: Session,
    tracker: Tracker,
    activity_type_ids: Iterable[int],
    *,
    active_only: bool = True,
) -> dict[int, ActivityType]:
    """Fetch Activity Types by ID within a Tracker's scope, keyed by ID."""
    requested = set(activity_type_ids)
    if not requested:
        return {}
    stmt = select(ActivityType).where(
        ActivityType.id.in_(requested),
        tracker_activity_types_filter(tracker),
    )
    if active_only:
        stmt = stmt.where(ActivityType.is_active.is_(True))
    return {at.id: at for at in db.scalars(stmt)}
