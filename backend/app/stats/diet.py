from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta, tzinfo
from typing import Any

from app.activity_types import ResolvedActivityType
from app.models import ActivityType, Entry, ensure_utc
from app.stats.aggregator import (
    WindowAggregationResult,
    WindowEntry,
    aggregate_date_range_metrics,
    validate_date_range,
)
from app.stats.schemas import (
    DietDailyItem,
    DietDayEntryItem,
    DietDrinkTypeItem,
    DietKpiSummary,
    DietMealTypeItem,
    DietMonthlyAlcoholItem,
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


def _normalize_label(raw: Any, fallback: str = "미지정") -> str:
    if isinstance(raw, str) and raw.strip():
        return raw.strip()
    return fallback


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
    water_ml: int = 0
    calories_kcal: int = 0
    has_calories: bool = False
    alcohol_count: int = 0


@dataclass
class _DietWeekAcc:
    week_start: date
    alcohol_days: int = 0
    alcohol_count: int = 0


@dataclass
class _DrinkTypeAcc:
    count: int = 0
    days: set[date] = field(default_factory=set)


def _accumulate_diet_entry(
    acc: _DietDayAcc,
    meal_type_counts: dict[str, int],
    drink_type_map: dict[str, _DrinkTypeAcc],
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
    elif code == "water":
        acc.water_ml += to_non_negative_int(details.get("amount_ml"))
    elif code == "alcohol":
        acc.alcohol_count += 1
        drink_type = _normalize_label(details.get("drink_type"))
        dt_acc = drink_type_map.setdefault(drink_type, _DrinkTypeAcc())
        dt_acc.count += 1
        dt_acc.days.add(acc.day)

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


def summarize_diet_window(
    agg: WindowAggregationResult,
    alcohol_summary: DietAlcoholSummary,
) -> DietStatsPayload:
    """Build DietStatsPayload from an aggregated window and anchored alcohol summary."""
    meal_type_counts: dict[str, int] = {}
    drink_type_map: dict[str, _DrinkTypeAcc] = {}
    week_map: dict[date, _DietWeekAcc] = {}
    daily_items: list[DietDailyItem] = []

    active_days = 0
    total_meals = 0
    total_snacks = 0
    total_water_ml = 0
    total_calories_kcal = 0
    calorie_recorded_days = 0
    alcohol_days = 0
    alcohol_count = 0

    for d in agg.daily:
        acc = _DietDayAcc(day=d.day)
        for entry in d.entries:
            _accumulate_diet_entry(
                acc, meal_type_counts, drink_type_map, entry.code, entry.details
            )

        if acc.entry_count > 0:
            active_days += 1
        total_meals += acc.meal_count
        total_snacks += acc.snack_count
        total_water_ml += acc.water_ml
        if acc.has_calories:
            calorie_recorded_days += 1
            total_calories_kcal += acc.calories_kcal
        is_alcohol_day = acc.alcohol_count > 0
        if is_alcohol_day:
            alcohol_days += 1
        alcohol_count += acc.alcohol_count

        daily_items.append(
            DietDailyItem(
                date=acc.day.isoformat(),
                label=acc.day.strftime("%m/%d"),
                meal_count=acc.meal_count,
                snack_count=acc.snack_count,
                water_ml=acc.water_ml,
                calories_kcal=acc.calories_kcal,
                has_calories=acc.has_calories,
                alcohol_count=acc.alcohol_count,
                alcohol_day=is_alcohol_day,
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

    num_days = max(1, (agg.end_date - agg.start_date).days + 1)
    avg_daily_water_ml = round(total_water_ml / num_days)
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

    drink_type_items = [
        DietDrinkTypeItem(
            drink_type=dt,
            count=dt_acc.count,
            days=len(dt_acc.days),
            share_pct=(
                round((dt_acc.count / alcohol_count) * 100.0, 1)
                if alcohol_count > 0
                else 0.0
            ),
        )
        for dt, dt_acc in sorted(
            drink_type_map.items(),
            key=lambda item: (-item[1].count, -len(item[1].days), item[0]),
        )
    ]

    return DietStatsPayload(
        kpi=DietKpiSummary(
            active_days=active_days,
            total_meals=total_meals,
            total_snacks=total_snacks,
            total_water_ml=total_water_ml,
            avg_daily_water_ml=avg_daily_water_ml,
            total_calories_kcal=total_calories_kcal,
            calorie_recorded_days=calorie_recorded_days,
            avg_recorded_day_calories_kcal=avg_recorded_day_calories_kcal,
            alcohol_days=alcohol_days,
            alcohol_count=alcohol_count,
            this_week_alcohol_days=alcohol_summary.this_week_days,
            this_week_alcohol_count=alcohol_summary.this_week_count,
            this_month_alcohol_days=alcohol_summary.this_month_days,
            this_month_alcohol_count=alcohol_summary.this_month_count,
        ),
        weekly=weekly_items,
        monthly_alcohol=alcohol_summary.monthly_alcohol,
        daily=daily_items,
        meal_types=meal_type_items,
        drink_types=drink_type_items,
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
