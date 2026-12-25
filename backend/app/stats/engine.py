import math
from dataclasses import dataclass
from datetime import UTC, datetime, tzinfo
from typing import Literal

from app.models import ActivityType, Entry
from app.stats.aggregator import (
    DayMetrics,
    SleepSegment,
    WindowAggregationResult,
    WindowEntry,
    aggregate_date_range_metrics,
)
from app.stats.schemas import (
    DailyStatsItem,
    RoutineBlockItem,
    RoutineBlockKind,
    RoutineDayItem,
    StatsKpiSummary,
    TrackerStatsResponse,
)


def circular_mean_hhmm(datetimes: list[datetime]) -> str | None:
    """Compute circular mean time-of-day (HH:MM) to avoid midnight wraparound distortion."""
    if not datetimes:
        return None

    sum_sin = 0.0
    sum_cos = 0.0
    for dt in datetimes:
        seconds = dt.hour * 3600 + dt.minute * 60 + dt.second
        angle = (seconds / 86400.0) * 2.0 * math.pi
        sum_cos += math.cos(angle)
        sum_sin += math.sin(angle)

    n = len(datetimes)
    avg_cos = sum_cos / n
    avg_sin = sum_sin / n
    if avg_cos * avg_cos + avg_sin * avg_sin < 1e-9:
        return None

    mean_angle = math.atan2(avg_sin, avg_cos) % (2.0 * math.pi)
    total_minutes = round((mean_angle / (2.0 * math.pi)) * 1440.0) % 1440
    hours, minutes = divmod(total_minutes, 60)
    return f"{hours:02d}:{minutes:02d}"


def sleep_type_label(is_night: bool) -> Literal["밤잠", "낮잠"]:
    """Return the Korean sleep_type label for a night/nap segment."""
    return "밤잠" if is_night else "낮잠"


@dataclass(frozen=True)
class SleepSummaryMetrics:
    """Shared sleep totals and daily/bedtime/waketime averages across a window."""

    sleep_days: int
    total_sleep_minutes: int
    total_night_sleep_minutes: int
    total_nap_sleep_minutes: int
    avg_daily_sleep_minutes: int
    avg_night_sleep_minutes: int
    avg_nap_sleep_minutes: int
    avg_night_bedtime: str | None
    avg_night_waketime: str | None


def summarize_sleep_metrics(agg: WindowAggregationResult) -> SleepSummaryMetrics:
    """Compute shared sleep totals, sleep_days, and circular bedtime/waketime averages."""
    sleep_days = 0
    total_sleep = 0
    total_night = 0
    total_nap = 0
    for d in agg.daily:
        day_sleep = d.night_sleep_minutes + d.nap_sleep_minutes
        if day_sleep > 0:
            sleep_days += 1
            total_sleep += day_sleep
            total_night += d.night_sleep_minutes
            total_nap += d.nap_sleep_minutes

    return SleepSummaryMetrics(
        sleep_days=sleep_days,
        total_sleep_minutes=total_sleep,
        total_night_sleep_minutes=total_night,
        total_nap_sleep_minutes=total_nap,
        avg_daily_sleep_minutes=round(total_sleep / sleep_days) if sleep_days > 0 else 0,
        avg_night_sleep_minutes=round(total_night / sleep_days) if sleep_days > 0 else 0,
        avg_nap_sleep_minutes=round(total_nap / sleep_days) if sleep_days > 0 else 0,
        avg_night_bedtime=circular_mean_hhmm(agg.night_bedtimes),
        avg_night_waketime=circular_mean_hhmm(agg.night_waketimes),
    )


def _format_sleep_block(seg: SleepSegment) -> RoutineBlockItem:
    kind: RoutineBlockKind = "night_sleep" if seg.is_night else "nap_sleep"
    label = sleep_type_label(seg.is_night)
    return RoutineBlockItem(
        kind=kind,
        label=label,
        start_minute=seg.start_minute,
        end_minute=seg.end_minute,
        is_point=False,
        subtype=label,
    )


def _format_point_or_duration_block(
    kind: RoutineBlockKind,
    label: str,
    start_local: datetime,
    end_local: datetime,
    subtype: str | None = None,
) -> RoutineBlockItem:
    start_min = start_local.hour * 60 + start_local.minute
    if end_local > start_local and end_local.date() == start_local.date():
        end_min = end_local.hour * 60 + end_local.minute
        return RoutineBlockItem(
            kind=kind,
            label=label,
            start_minute=start_min,
            end_minute=max(start_min + 1, end_min),
            is_point=False,
            subtype=subtype,
        )
    return RoutineBlockItem(
        kind=kind,
        label=label,
        start_minute=start_min,
        end_minute=min(1440, start_min + 15),
        is_point=True,
        subtype=subtype,
    )


def _format_entry_block(entry: WindowEntry) -> RoutineBlockItem | None:
    if entry.code == "formula":
        amount = int(entry.details.get("amount_ml") or 0)
        label = f"분유 {amount}ml" if amount else "분유"
        return _format_point_or_duration_block(
            "formula", label, entry.start_local, entry.end_local
        )
    if entry.code == "breastfeeding":
        side = entry.details.get("side")
        subtype = side if isinstance(side, str) and side else None
        return _format_point_or_duration_block(
            "breastfeeding", "모유수유", entry.start_local, entry.end_local, subtype=subtype
        )
    if entry.code == "baby_food":
        return _format_point_or_duration_block(
            "baby_food", "이유식", entry.start_local, entry.end_local
        )
    if entry.code == "diaper":
        dtype = entry.details.get("diaper_type")
        subtype = dtype if isinstance(dtype, str) and dtype else None
        label = f"기저귀({subtype})" if subtype else "기저귀"
        return _format_point_or_duration_block(
            "diaper", label, entry.start_local, entry.end_local, subtype=subtype
        )
    return None


def _build_routine_blocks(day_metrics: DayMetrics) -> list[RoutineBlockItem]:
    blocks = [_format_sleep_block(seg) for seg in day_metrics.sleep_segments]
    for entry in day_metrics.entries:
        block = _format_entry_block(entry)
        if block is not None:
            blocks.append(block)
    return sorted(blocks, key=lambda b: (b.start_minute, b.end_minute))


def format_tracker_stats(
    tracker_id: int,
    agg: WindowAggregationResult,
) -> TrackerStatsResponse:
    """Format a WindowAggregationResult into KPIs, daily trends, and 24h routine blocks."""
    daily: list[DailyStatsItem] = []
    routine_days: list[RoutineDayItem] = []
    formula_days = 0
    total_formula_ml = 0
    total_meal_count = 0
    total_diaper_count = 0

    for d in agg.daily:
        day_sleep = d.night_sleep_minutes + d.nap_sleep_minutes
        day_meals = d.formula_count + d.breastfeeding_count + d.baby_food_count
        day_diapers = d.diaper_pee_count + d.diaper_poop_count + d.diaper_mixed_count

        if d.formula_ml > 0:
            formula_days += 1
            total_formula_ml += d.formula_ml

        total_meal_count += day_meals
        total_diaper_count += day_diapers

        date_str = d.day.isoformat()
        label_str = d.day.strftime("%m/%d")
        daily.append(
            DailyStatsItem(
                date=date_str,
                label=label_str,
                night_sleep_minutes=d.night_sleep_minutes,
                nap_sleep_minutes=d.nap_sleep_minutes,
                total_sleep_minutes=day_sleep,
                formula_ml=d.formula_ml,
                formula_count=d.formula_count,
                breastfeeding_count=d.breastfeeding_count,
                breastfeeding_minutes=d.breastfeeding_minutes,
                baby_food_count=d.baby_food_count,
                meal_count=day_meals,
                diaper_pee_count=d.diaper_pee_count,
                diaper_poop_count=d.diaper_poop_count,
                diaper_mixed_count=d.diaper_mixed_count,
                diaper_total_count=day_diapers,
            )
        )
        routine_days.append(
            RoutineDayItem(
                date=date_str,
                label=label_str,
                blocks=_build_routine_blocks(d),
            )
        )

    avg_meal_interval: int | None = None
    if len(agg.meal_starts) >= 2:
        meal_starts_utc = sorted(dt.astimezone(UTC) for dt in agg.meal_starts)
        intervals = [
            (meal_starts_utc[i] - meal_starts_utc[i - 1]).total_seconds() / 60.0
            for i in range(1, len(meal_starts_utc))
        ]
        avg_meal_interval = round(sum(intervals) / len(intervals))

    sleep_summary = summarize_sleep_metrics(agg)
    kpi = StatsKpiSummary(
        avg_daily_sleep_minutes=sleep_summary.avg_daily_sleep_minutes,
        avg_night_sleep_minutes=sleep_summary.avg_night_sleep_minutes,
        avg_nap_sleep_minutes=sleep_summary.avg_nap_sleep_minutes,
        avg_night_bedtime=sleep_summary.avg_night_bedtime,
        avg_night_waketime=sleep_summary.avg_night_waketime,
        avg_meal_interval_minutes=avg_meal_interval,
        avg_daily_formula_ml=round(total_formula_ml / formula_days) if formula_days > 0 else 0,
        total_formula_ml=total_formula_ml,
        total_meal_count=total_meal_count,
        total_diaper_count=total_diaper_count,
    )

    return TrackerStatsResponse(
        tracker_id=tracker_id,
        start_date=agg.start_date,
        end_date=agg.end_date,
        days=(agg.end_date - agg.start_date).days + 1,
        kpi=kpi,
        daily=daily,
        routine_days=routine_days,
    )


def compute_tracker_stats(
    tracker_id: int,
    rows: list[tuple[Entry, ActivityType]],
    start_date,
    end_date,
    tz: tzinfo,
) -> TrackerStatsResponse:
    """Aggregate completed, non-deleted Entries and format babycare statistics."""
    agg = aggregate_date_range_metrics(rows, start_date, end_date, tz)
    return format_tracker_stats(tracker_id, agg)
