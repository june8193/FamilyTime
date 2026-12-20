from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.activity_types import (
    ResolvedActivityType,
    resolve_entry_activity_types,
)
from app.auth.sessions import get_current_member
from app.db import get_db
from app.models import ActivityType, Entry, Member, ensure_utc
from app.stats.aggregator import resolve_tz, utc_window_for_local_dates
from app.stats.ai_copy import build_ai_copy_markdown, resolve_ai_copy_window
from app.stats.diet import (
    compute_diet_stats,
    six_months_window_start,
    summarize_alcohol_anchor,
)
from app.stats.engine import compute_tracker_stats
from app.stats.general import compute_general_stats
from app.stats.schemas import AiCopyPreset, AiCopyResponse, TrackerStatsResponse
from app.stats.workout import compute_workout_stats
from app.trackers.rbac import get_tracker_access

stats_router = APIRouter(prefix="/api/trackers/{tracker_id}/stats", tags=["stats"])

_STATS_COMPUTERS = {
    "workout": compute_workout_stats,
    "diet": compute_diet_stats,
    "general": compute_general_stats,
}


def _fetch_completed_entries(
    db: Session,
    tracker_id: int,
    window_start_utc: datetime | None = None,
    window_end_utc: datetime | None = None,
    activity_code: str | None = None,
) -> list[tuple[Entry, ResolvedActivityType]]:
    stmt = (
        select(Entry, ActivityType)
        .join(ActivityType, ActivityType.id == Entry.activity_type_id)
        .where(
            Entry.tracker_id == tracker_id,
            Entry.deleted_at.is_(None),
            Entry.ended_at.is_not(None),
        )
    )
    if window_start_utc is not None and window_end_utc is not None:
        stmt = stmt.where(
            Entry.ended_at >= window_start_utc,
            Entry.started_at < window_end_utc,
        )
    if activity_code is not None:
        stmt = stmt.where(ActivityType.code == activity_code)
    rows = db.execute(stmt.order_by(Entry.started_at.asc(), Entry.id.asc())).all()
    return resolve_entry_activity_types(db, tracker_id, [(entry, at) for entry, at in rows])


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
    tracker = access.tracker

    try:
        tz = resolve_tz(tz_offset_minutes, time_zone)
        resolved_end = end_date or datetime.now(tz).date()
        resolved_start = start_date or (resolved_end - timedelta(days=days - 1))
        window_start_utc, window_end_utc = utc_window_for_local_dates(
            resolved_start, resolved_end, tz
        )
        if tracker.category == "diet":
            this_week_start = resolved_end - timedelta(days=resolved_end.weekday())
            fetch_start = min(
                resolved_start, this_week_start, six_months_window_start(resolved_end)
            )
            window_start_utc = datetime.combine(
                fetch_start, time.min, tzinfo=tz
            ).astimezone(UTC)
        rows = _fetch_completed_entries(db, tracker_id, window_start_utc, window_end_utc)
        extra_kwargs: dict[str, Any] = {}
        if tracker.category == "workout":
            extra_kwargs["benchmark_rows"] = _fetch_completed_entries(
                db, tracker_id, activity_code="benchmark"
            )
        compute_fn = _STATS_COMPUTERS.get(tracker.category, compute_tracker_stats)
        return compute_fn(
            tracker_id=tracker_id,
            rows=rows,
            start_date=resolved_start,
            end_date=resolved_end,
            tz=tz,
            **extra_kwargs,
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
    tracker = access.tracker
    try:
        tz = resolve_tz(tz_offset_minutes, time_zone)
        window = resolve_ai_copy_window(
            preset=preset,
            start_date=start_date,
            end_date=end_date,
            tz=tz,
            now_iso=now_iso,
        )
        win_start_utc = window.start_local.astimezone(UTC)
        win_end_utc = window.end_local.astimezone(UTC)
        alcohol_summary = None
        if tracker.category == "diet":
            end_local_date = window.end_local.date()
            anchor_start = min(
                window.start_local.date(),
                end_local_date - timedelta(days=end_local_date.weekday()),
                end_local_date.replace(day=1),
            )
            anchor_start_utc = min(
                win_start_utc,
                datetime.combine(anchor_start, time.min, tzinfo=tz).astimezone(UTC),
            )
            anchor_rows = _fetch_completed_entries(
                db, tracker_id, anchor_start_utc, win_end_utc
            )
            alcohol_summary = summarize_alcohol_anchor(anchor_rows, end_local_date, tz)
            rows = [
                (entry, at)
                for entry, at in anchor_rows
                if entry.ended_at is not None
                and ensure_utc(entry.ended_at) >= win_start_utc
                and ensure_utc(entry.started_at) < win_end_utc
            ]
        else:
            rows = _fetch_completed_entries(db, tracker_id, win_start_utc, win_end_utc)
        markdown = build_ai_copy_markdown(
            tracker_name=tracker.name,
            birth_date=tracker.birth_date,
            rows=rows,
            window=window,
            category=tracker.category,
            alcohol_summary=alcohol_summary,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return AiCopyResponse(
        tracker_id=tracker_id,
        preset=preset,
        start_at=window.start_label,
        end_at=window.end_label,
        markdown=markdown,
    )
