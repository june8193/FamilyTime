from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.activity_types import ResolvedActivityType, resolve_entry_activity_types
from app.models import ActivityType, Entry, Tracker, WorkoutMuscleGroup, ensure_utc
from app.stats.aggregator import resolve_tz, utc_window_for_local_dates
from app.stats.ai_copy import build_ai_copy_markdown, resolve_ai_copy_window
from app.stats.diet import compute_diet_stats, six_months_window_start, summarize_alcohol_anchor
from app.stats.engine import compute_tracker_stats
from app.stats.general import compute_general_stats
from app.stats.schemas import AiCopyPreset, AiCopyResponse, TrackerStatsResponse
from app.stats.workout import compute_workout_stats

_STATS_COMPUTERS = {
    "workout": compute_workout_stats,
    "diet": compute_diet_stats,
    "general": compute_general_stats,
}


def validate_tz_offset(tz_offset_minutes: int) -> None:
    """Validate UTC offset minutes within [-720, +840]."""
    if tz_offset_minutes < -720 or tz_offset_minutes > 840:
        raise ValueError("tz_offset_minutes must be between -720 and 840")


def validate_stats_params(days: int, tz_offset_minutes: int) -> None:
    """Validate common stats bounds."""
    if days < 1 or days > 90:
        raise ValueError("days must be between 1 and 90")
    validate_tz_offset(tz_offset_minutes)


def fetch_completed_entries(
    db: Session,
    tracker_id: int,
    window_start_utc: datetime | None = None,
    window_end_utc: datetime | None = None,
    activity_code: str | None = None,
) -> list[tuple[Entry, ResolvedActivityType]]:
    """Fetch non-deleted completed Entries overlapping [window_start_utc, window_end_utc)."""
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


def fetch_active_timers_for_window(
    db: Session,
    tracker_id: int,
    window_start_utc: datetime,
    effective_end_utc: datetime,
) -> list[tuple[Entry, ResolvedActivityType]]:
    """Fetch non-deleted Active Timers overlapping [window_start_utc, effective_end_utc)."""
    if effective_end_utc <= window_start_utc:
        return []
    stmt = (
        select(Entry, ActivityType)
        .join(ActivityType, ActivityType.id == Entry.activity_type_id)
        .where(
            Entry.tracker_id == tracker_id,
            Entry.deleted_at.is_(None),
            Entry.ended_at.is_(None),
            Entry.started_at < effective_end_utc,
        )
        .order_by(Entry.started_at.asc(), Entry.id.asc())
    )
    rows = db.execute(stmt).all()
    return resolve_entry_activity_types(db, tracker_id, [(entry, at) for entry, at in rows])


def _fetch_workout_muscle_groups(db: Session, tracker_id: int) -> list[WorkoutMuscleGroup]:
    """Fetch WorkoutMuscleGroup rows for a workout Tracker ordered by display_order."""
    return list(
        db.scalars(
            select(WorkoutMuscleGroup)
            .where(WorkoutMuscleGroup.tracker_id == tracker_id)
            .order_by(WorkoutMuscleGroup.display_order.asc(), WorkoutMuscleGroup.id.asc())
        )
    )


def compute_tracker_stats_for_tracker(
    db: Session,
    tracker: Tracker,
    *,
    days: int = 7,
    start_date: date | None = None,
    end_date: date | None = None,
    tz_offset_minutes: int = 540,
    time_zone: str | None = None,
) -> TrackerStatsResponse:
    """Compute category-aware statistics for a Tracker over the requested date range."""
    validate_stats_params(days, tz_offset_minutes)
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
    rows = fetch_completed_entries(db, tracker.id, window_start_utc, window_end_utc)
    extra_kwargs: dict[str, Any] = {}
    if tracker.category == "workout":
        extra_kwargs["benchmark_rows"] = fetch_completed_entries(db, tracker.id)
        extra_kwargs["muscle_groups"] = _fetch_workout_muscle_groups(db, tracker.id)
    compute_fn = _STATS_COMPUTERS.get(tracker.category, compute_tracker_stats)
    return compute_fn(
        tracker_id=tracker.id,
        rows=rows,
        start_date=resolved_start,
        end_date=resolved_end,
        tz=tz,
        **extra_kwargs,
    )


def generate_tracker_ai_copy(
    db: Session,
    tracker: Tracker,
    *,
    preset: AiCopyPreset = "last_24h",
    start_date: date | None = None,
    end_date: date | None = None,
    tz_offset_minutes: int = 540,
    now_iso: datetime | None = None,
    time_zone: str | None = None,
) -> AiCopyResponse:
    """Generate structured AI Copy Markdown for a Tracker over the selected preset or range."""
    validate_tz_offset(tz_offset_minutes)
    tz = resolve_tz(tz_offset_minutes, time_zone)
    now_utc = ensure_utc(now_iso or datetime.now(UTC))
    window = resolve_ai_copy_window(
        preset=preset,
        start_date=start_date,
        end_date=end_date,
        tz=tz,
        now_iso=now_utc,
    )
    win_start_utc = window.start_local.astimezone(UTC)
    win_end_utc = window.end_local.astimezone(UTC)
    effective_end_utc = min(now_utc, win_end_utc)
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
        anchor_rows = fetch_completed_entries(
            db, tracker.id, anchor_start_utc, win_end_utc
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
        rows = fetch_completed_entries(db, tracker.id, win_start_utc, win_end_utc)
    active_rows = fetch_active_timers_for_window(
        db, tracker.id, win_start_utc, effective_end_utc
    )
    muscle_groups = (
        _fetch_workout_muscle_groups(db, tracker.id)
        if tracker.category == "workout"
        else ()
    )
    markdown = build_ai_copy_markdown(
        tracker_name=tracker.name,
        birth_date=tracker.birth_date,
        rows=rows,
        window=window,
        category=tracker.category,
        alcohol_summary=alcohol_summary,
        active_rows=active_rows,
        now_utc=now_utc,
        muscle_groups=muscle_groups,
    )
    return AiCopyResponse(
        tracker_id=tracker.id,
        preset=preset,
        start_at=window.start_label,
        end_at=window.end_label,
        markdown=markdown,
    )
