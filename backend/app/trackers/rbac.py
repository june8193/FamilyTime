from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Member, Tracker, TrackerMembership, TrackerRole

OWNER_TRACKER_ROLES = frozenset({TrackerRole.OWNER})
EDITOR_TRACKER_ROLES = frozenset({TrackerRole.OWNER, TrackerRole.EDITOR})


@dataclass(frozen=True)
class TrackerAccess:
    """Resolved Tracker and the current Member's TrackerMembership."""

    tracker: Tracker
    membership: TrackerMembership


def get_tracker_access(
    db: Session,
    tracker_id: int,
    member: Member,
    allowed_roles: frozenset[TrackerRole] | None = None,
) -> TrackerAccess:
    """Resolve a Tracker and verify the Member's Tracker Role.

    Returns 404 when the Tracker does not exist or the Member has no membership
    so unassigned Trackers remain completely hidden. Returns 403 when the Member
    holds a role without sufficient privileges.
    """
    row = db.execute(
        select(Tracker, TrackerMembership)
        .join(TrackerMembership, TrackerMembership.tracker_id == Tracker.id)
        .where(Tracker.id == tracker_id, TrackerMembership.member_id == member.id)
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracker not found")

    tracker, membership = row
    if allowed_roles is not None and TrackerRole(membership.role) not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient tracker role",
        )
    return TrackerAccess(tracker=tracker, membership=membership)
