from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta, tzinfo
from typing import Any

from app.activity_types import ResolvedActivityType
from app.models import ActivityType, Entry, ensure_utc
from app.stats.aggregator import (
    SleepSegment,
    WindowAggregationResult,
    WindowEntry,
    aggregate_date_range_metrics,
    validate_date_range,
)
from app.stats.engine import sleep_type_label, summarize_sleep_metrics
from app.stats.schemas import (
    DietDailyItem,
    DietDayEntryItem,
    DietKpiSummary,
    DietMealTypeItem,
    DietMonthlyAlcoholItem,
    DietSleepSegmentItem,
    DietStatsPayload,
    DietWeeklyItem,
    TrackerStatsResponse,
)
from app.stats.workout import to_non_negative_int

_MEAL_TYPE_ORDER: dict[str, int] = {
    "아침": 0,
    "점심": 1,
    "저녁": 2,
    "야식": 3,
}


def six_months_window_start(end_date: date) -> date:
    """Return the 1st day of the month 5 months prior to end_date's month (6-month window)."""
    total_months = end_date.year * 12 + (end_date.month - 1) - 5
    year, month_zero = divmod(total_months, 12)
    return date(year, month_zero + 1, 1)


def extract_optional_calories(details: dict[str, Any]) -> int | None:
    """Parse optional non-negative calories_kcal from details, returning None if absent."""
    raw = details.get("calories_kcal")
    if raw is None or isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    return max(0, round(float(raw)))


def format_detail_text(raw: Any) -> str:
    """Format a scalar or list detail value as a trimmed comma-joined string."""
    if isinstance(raw, list):
        return ", ".join(str(v).strip() for v in raw if str(v).strip())
    if raw is None:
        return ""
    return str(raw).strip()


def _normalize_label(raw: Any, fallback: str = "미지정") -> str:
    formatted = format_detail_text(raw)
    return formatted if formatted else fallback


@dataclass(frozen=True)
class DietAlcoholSummary:
    """Alcohol frequency summary relative to an end_date anchor."""

    this_week_days: int
    this_week_count: int
    this_month_days: int
    this_month_count: int
    monthly_alcohol: list[DietMonthlyAlcoholItem]


def summarize_alcohol_anchor(
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    end_date: date,
    tz: tzinfo,
) -> DietAlcoholSummary:
    """Compute this-week, this-month, and 6-month monthly alcohol frequency anchored at end_date."""
    six_start = six_months_window_start(end_date)
    this_week_start = end_date - timedelta(days=end_date.weekday())
    this_month_start = end_date.replace(day=1)

    alcohol_counts_by_day: dict[date, int] = {}
    for entry, at in rows:
        if at.code != "alcohol":
            continue
        local_day = ensure_utc(entry.started_at).astimezone(tz).date()
        if local_day > end_date:
            continue
        alcohol_counts_by_day[local_day] = alcohol_counts_by_day.get(local_day, 0) + 1

    this_week_days = sum(
        1 for d in alcohol_counts_by_day if this_week_start <= d <= end_date
    )
    this_week_count = sum(
        c for d, c in alcohol_counts_by_day.items() if this_week_start <= d <= end_date
    )
    this_month_days = sum(
        1 for d in alcohol_counts_by_day if this_month_start <= d <= end_date
    )
    this_month_count = sum(
        c for d, c in alcohol_counts_by_day.items() if this_month_start <= d <= end_date
    )

    monthly_items: list[DietMonthlyAlcoholItem] = []
    start_total = six_start.year * 12 + (six_start.month - 1)
    for offset in range(6):
        year, month_zero = divmod(start_total + offset, 12)
        month = month_zero + 1
        days_count = sum(
            1
            for d in alcohol_counts_by_day
            if d.year == year and d.month == month and d <= end_date
        )
        entry_count = sum(
            c
            for d, c in alcohol_counts_by_day.items()
            if d.year == year and d.month == month and d <= end_date
        )
        monthly_items.append(
            DietMonthlyAlcoholItem(
                month=f"{year:04d}-{month:02d}",
                label=f"{month}월",
                alcohol_days=days_count,
                alcohol_count=entry_count,
            )
        )

    return DietAlcoholSummary(
        this_week_days=this_week_days,
        this_week_count=this_week_count,
        this_month_days=this_month_days,
        this_month_count=this_month_count,
        monthly_alcohol=monthly_items,
    )


@dataclass
class _DietDayAcc:
    day: date
    entry_count: int = 0
    meal_count: int = 0
    snack_count: int = 0
    calories_kcal: int = 0
    has_calories: bool = False
    alcohol_count: int = 0


@dataclass
class _DietWeekAcc:
    week_start: date
    alcohol_days: int = 0
    alcohol_count: int = 0


def _accumulate_diet_entry(
    acc: _DietDayAcc,
    meal_type_counts: dict[str, int],
    code: str,
    details: dict[str, Any],
) -> None:
    acc.entry_count += 1
    if code == "meal":
        acc.meal_count += 1
        meal_type = _normalize_label(details.get("meal_type"))
        meal_type_counts[meal_type] = meal_type_counts.get(meal_type, 0) + 1
    elif code == "snack":
        acc.snack_count += 1
    elif code == "alcohol":
        acc.alcohol_count += 1

    cal = extract_optional_calories(details)
    if cal is not None:
        acc.has_calories = True
        acc.calories_kcal += cal


def _build_diet_day_entry_item(entry: WindowEntry) -> DietDayEntryItem:
    return DietDayEntryItem(
        id=entry.entry_id,
        activity_type_id=entry.activity_type_id,
        code=entry.code,
        name=entry.name,
        color=entry.color,
        started_at=entry.start_local.isoformat(),
        ended_at=entry.end_local.isoformat(),
        details=dict(entry.details),
        memo=entry.memo or None,
    )


def _build_diet_sleep_segment_item(seg: SleepSegment) -> DietSleepSegmentItem:
    return DietSleepSegmentItem(
        sleep_type=sleep_type_label(seg.is_night),
        name=seg.name,
        start_minute=seg.start_minute,
        end_minute=seg.end_minute,
        duration_minutes=seg.duration_minutes,
        memo=seg.memo or None,
    )


def summarize_diet_window(
    agg: WindowAggregationResult,
    alcohol_summary: DietAlcoholSummary,
) -> DietStatsPayload:
    """Build DietStatsPayload from an aggregated window and anchored alcohol summary."""
    meal_type_counts: dict[str, int] = {}
    week_map: dict[date, _DietWeekAcc] = {}
    daily_items: list[DietDailyItem] = []

    active_days = 0
    total_meals = 0
    total_snacks = 0
    total_calories_kcal = 0
    calorie_recorded_days = 0
    alcohol_days = 0
    alcohol_count = 0

    for d in agg.daily:
        acc = _DietDayAcc(day=d.day)
        for entry in d.entries:
            _accumulate_diet_entry(acc, meal_type_counts, entry.code, entry.details)

        if acc.entry_count > 0:
            active_days += 1
        total_meals += acc.meal_count
        total_snacks += acc.snack_count
        if acc.has_calories:
            calorie_recorded_days += 1
            total_calories_kcal += acc.calories_kcal
        is_alcohol_day = acc.alcohol_count > 0
        if is_alcohol_day:
            alcohol_days += 1
        alcohol_count += acc.alcohol_count

        sorted_segments = sorted(
            d.sleep_segments, key=lambda seg: (seg.start_minute, seg.end_minute)
        )
        daily_items.append(
            DietDailyItem(
                date=acc.day.isoformat(),
                label=acc.day.strftime("%m/%d"),
                meal_count=acc.meal_count,
                snack_count=acc.snack_count,
                calories_kcal=acc.calories_kcal,
                has_calories=acc.has_calories,
                alcohol_count=acc.alcohol_count,
                alcohol_day=is_alcohol_day,
                night_sleep_minutes=d.night_sleep_minutes,
                nap_sleep_minutes=d.nap_sleep_minutes,
                sleep_segments=[
                    _build_diet_sleep_segment_item(seg) for seg in sorted_segments
                ],
                entries=[_build_diet_day_entry_item(entry) for entry in d.entries],
            )
        )

        monday = acc.day - timedelta(days=acc.day.weekday())
        clamped_week_start = max(agg.start_date, monday)
        w_acc = week_map.setdefault(
            clamped_week_start, _DietWeekAcc(week_start=clamped_week_start)
        )
        if is_alcohol_day:
            w_acc.alcohol_days += 1
        w_acc.alcohol_count += acc.alcohol_count

    avg_recorded_day_calories_kcal = (
        round(total_calories_kcal / calorie_recorded_days)
        if calorie_recorded_days > 0
        else None
    )

    weekly_items = [
        DietWeeklyItem(
            week_start=w.week_start.isoformat(),
            label=f"{w.week_start.strftime('%m/%d')}~",
            alcohol_days=w.alcohol_days,
            alcohol_count=w.alcohol_count,
        )
        for w in week_map.values()
    ]

    meal_type_items = [
        DietMealTypeItem(
            meal_type=mt,
            count=cnt,
            share_pct=round((cnt / total_meals) * 100.0, 1) if total_meals > 0 else 0.0,
        )
        for mt, cnt in sorted(
            meal_type_counts.items(),
            key=lambda item: (_MEAL_TYPE_ORDER.get(item[0], 99), item[0]),
        )
    ]

    sleep_summary = summarize_sleep_metrics(agg)

    return DietStatsPayload(
        kpi=DietKpiSummary(
            active_days=active_days,
            total_meals=total_meals,
            total_snacks=total_snacks,
            total_calories_kcal=total_calories_kcal,
            calorie_recorded_days=calorie_recorded_days,
            avg_recorded_day_calories_kcal=avg_recorded_day_calories_kcal,
            alcohol_days=alcohol_days,
            alcohol_count=alcohol_count,
            this_week_alcohol_days=alcohol_summary.this_week_days,
            this_week_alcohol_count=alcohol_summary.this_week_count,
            this_month_alcohol_days=alcohol_summary.this_month_days,
            this_month_alcohol_count=alcohol_summary.this_month_count,
            total_sleep_minutes=sleep_summary.total_sleep_minutes,
            total_night_sleep_minutes=sleep_summary.total_night_sleep_minutes,
            total_nap_sleep_minutes=sleep_summary.total_nap_sleep_minutes,
            sleep_days=sleep_summary.sleep_days,
            avg_daily_sleep_minutes=sleep_summary.avg_daily_sleep_minutes,
            avg_night_sleep_minutes=sleep_summary.avg_night_sleep_minutes,
            avg_nap_sleep_minutes=sleep_summary.avg_nap_sleep_minutes,
            avg_night_bedtime=sleep_summary.avg_night_bedtime,
            avg_night_waketime=sleep_summary.avg_night_waketime,
        ),
        weekly=weekly_items,
        monthly_alcohol=alcohol_summary.monthly_alcohol,
        daily=daily_items,
        meal_types=meal_type_items,
    )


def compute_diet_stats(
    tracker_id: int,
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> TrackerStatsResponse:
    """Aggregate completed, non-deleted Entries into diet KPIs, alcohol trends, and distributions."""
    validate_date_range(start_date, end_date)
    agg = aggregate_date_range_metrics(rows, start_date, end_date, tz)
    alcohol_summary = summarize_alcohol_anchor(rows, end_date, tz)
    payload = summarize_diet_window(agg, alcohol_summary)
    num_days = (end_date - start_date).days + 1
    return TrackerStatsResponse(
        tracker_id=tracker_id,
        category="diet",
        start_date=start_date,
        end_date=end_date,
        days=num_days,
        diet=payload,
    )
