from datetime import date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.models import ActivityType, Entry, Member
from app.stats.engine import compute_tracker_stats, make_tz, utc_window_for_local_dates
from app.stats.schemas import TrackerStatsResponse
from app.trackers.rbac import get_tracker_access

stats_router = APIRouter(prefix="/api/trackers/{tracker_id}/stats", tags=["stats"])


@stats_router.get("", response_model=TrackerStatsResponse)
def get_tracker_stats(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    days: Annotated[int, Query(ge=1, le=90)] = 7,
    end_date: date | None = None,
    start_date: date | None = None,
    tz_offset_minutes: Annotated[int, Query(ge=-720, le=840)] = 540,
) -> TrackerStatsResponse:
    """Return babycare statistics for an accessible Tracker."""
    get_tracker_access(db, tracker_id, current_member)

    tz = make_tz(tz_offset_minutes)
    resolved_end = end_date or datetime.now(tz).date()
    resolved_start = start_date or (resolved_end - timedelta(days=days - 1))

    if resolved_start > resolved_end:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="start_date must be less than or equal to end_date",
        )
    if (resolved_end - resolved_start).days >= 90:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Date range must not exceed 90 days",
        )

    window_start_utc, window_end_utc = utc_window_for_local_dates(
        resolved_start, resolved_end, tz_offset_minutes
    )

    rows = db.execute(
        select(Entry, ActivityType)
        .join(ActivityType, ActivityType.id == Entry.activity_type_id)
        .where(
            Entry.tracker_id == tracker_id,
            Entry.deleted_at.is_(None),
            Entry.ended_at.is_not(None),
            Entry.ended_at >= window_start_utc,
            Entry.started_at < window_end_utc,
        )
        .order_by(Entry.started_at.asc(), Entry.id.asc())
    ).all()

    return compute_tracker_stats(
        tracker_id=tracker_id,
        rows=[(entry, at) for entry, at in rows],
        start_date=resolved_start,
        end_date=resolved_end,
        tz_offset_minutes=tz_offset_minutes,
    )
