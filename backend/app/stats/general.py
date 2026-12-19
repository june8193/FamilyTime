from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta, tzinfo

from app.models import ActivityType, Entry
from app.stats.aggregator import (
    WindowAggregationResult,
    aggregate_date_range_metrics,
    elapsed_minutes,
    validate_date_range,
)
from app.stats.schemas import (
    GeneralActivityTypeItem,
    GeneralDailyItem,
    GeneralKpiSummary,
    GeneralStatsPayload,
    GeneralWeeklyItem,
    TrackerStatsResponse,
)


@dataclass
class _ActivityTypeAcc:
    code: str
    name: str
    count: int = 0
    total_duration_minutes: int = 0


@dataclass
class _GeneralWeekAcc:
    week_start: date
    active_days: int = 0
    entry_count: int = 0
    duration_minutes: int = 0


def summarize_general_window(agg: WindowAggregationResult) -> GeneralStatsPayload:
    """Build GeneralStatsPayload from an existing WindowAggregationResult."""
    by_type_map: dict[tuple[str, str], _ActivityTypeAcc] = {}
    daily_items: list[GeneralDailyItem] = []
    week_map: dict[date, _GeneralWeekAcc] = {}

    total_entries = 0
    active_days = 0
    total_duration_minutes = 0

    for d in agg.daily:
        day_count = 0
        day_duration = 0
        for entry in d.entries:
            duration_min = elapsed_minutes(entry.start_local, entry.end_local)
            day_count += 1
            day_duration += duration_min
            type_acc = by_type_map.setdefault(
                (entry.code, entry.name),
                _ActivityTypeAcc(code=entry.code, name=entry.name),
            )
            type_acc.count += 1
            type_acc.total_duration_minutes += duration_min

        is_active = day_count > 0
        if is_active:
            active_days += 1
        total_entries += day_count
        total_duration_minutes += day_duration

        daily_items.append(
            GeneralDailyItem(
                date=d.day.isoformat(),
                label=d.day.strftime("%m/%d"),
                entry_count=day_count,
                duration_minutes=day_duration,
            )
        )

        monday = d.day - timedelta(days=d.day.weekday())
        clamped_week_start = max(agg.start_date, monday)
        w_acc = week_map.setdefault(
            clamped_week_start, _GeneralWeekAcc(week_start=clamped_week_start)
        )
        if is_active:
            w_acc.active_days += 1
        w_acc.entry_count += day_count
        w_acc.duration_minutes += day_duration

    num_days = (agg.end_date - agg.start_date).days + 1
    weekly_active_days = round(active_days / max(1.0, num_days / 7.0), 1)

    by_activity_type = [
        GeneralActivityTypeItem(
            code=acc.code,
            name=acc.name,
            count=acc.count,
            total_duration_minutes=acc.total_duration_minutes,
            share_pct=round((acc.count / total_entries) * 100.0, 1) if total_entries > 0 else 0.0,
        )
        for acc in sorted(
            by_type_map.values(),
            key=lambda item: (-item.count, -item.total_duration_minutes, item.name),
        )
    ]

    weekly_items = [
        GeneralWeeklyItem(
            week_start=w.week_start.isoformat(),
            label=f"{w.week_start.strftime('%m/%d')}~",
            active_days=w.active_days,
            entry_count=w.entry_count,
            duration_minutes=w.duration_minutes,
        )
        for w in week_map.values()
    ]

    return GeneralStatsPayload(
        kpi=GeneralKpiSummary(
            total_entries=total_entries,
            active_days=active_days,
            weekly_active_days=weekly_active_days,
            total_duration_minutes=total_duration_minutes,
        ),
        by_activity_type=by_activity_type,
        weekly=weekly_items,
        daily=daily_items,
    )


def compute_general_stats(
    tracker_id: int,
    rows: Sequence[tuple[Entry, ActivityType]],
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> TrackerStatsResponse:
    """Aggregate completed, non-deleted Entries into general tracker KPIs and distributions."""
    validate_date_range(start_date, end_date)
    agg = aggregate_date_range_metrics(rows, start_date, end_date, tz)
    payload = summarize_general_window(agg)
    num_days = (end_date - start_date).days + 1
    return TrackerStatsResponse(
        tracker_id=tracker_id,
        category="general",
        start_date=start_date,
        end_date=end_date,
        days=num_days,
        general=payload,
    )
