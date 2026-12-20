from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.models import Member
from app.stats.schemas import AiCopyPreset, AiCopyResponse, TrackerStatsResponse
from app.stats.service import compute_tracker_stats_for_tracker, generate_tracker_ai_copy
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
    time_zone: str | None = None,
) -> TrackerStatsResponse:
    """Return category-aware statistics for an accessible Tracker."""
    access = get_tracker_access(db, tracker_id, current_member)
    try:
        return compute_tracker_stats_for_tracker(
            db,
            access.tracker,
            days=days,
            start_date=start_date,
            end_date=end_date,
            tz_offset_minutes=tz_offset_minutes,
            time_zone=time_zone,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@stats_router.get("/ai-copy", response_model=AiCopyResponse)
def get_tracker_ai_copy(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    preset: AiCopyPreset = "last_24h",
    start_date: date | None = None,
    end_date: date | None = None,
    tz_offset_minutes: Annotated[int, Query(ge=-720, le=840)] = 540,
    now_iso: datetime | None = None,
    time_zone: str | None = None,
) -> AiCopyResponse:
    """Return structured Markdown for AI consultation over the selected preset or date range."""
    access = get_tracker_access(db, tracker_id, current_member)
    try:
        return generate_tracker_ai_copy(
            db,
            access.tracker,
            preset=preset,
            start_date=start_date,
            end_date=end_date,
            tz_offset_minutes=tz_offset_minutes,
            now_iso=now_iso,
            time_zone=time_zone,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
