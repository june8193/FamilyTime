from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta, tzinfo
from typing import Any

from app.models import ActivityType, Entry
from app.stats.aggregator import (
    WindowAggregationResult,
    aggregate_date_range_metrics,
    elapsed_minutes,
    validate_date_range,
)
from app.stats.schemas import (
    TrackerStatsResponse,
    WorkoutBodyPartItem,
    WorkoutCardioSummary,
    WorkoutDailyItem,
    WorkoutKpiSummary,
    WorkoutStatsPayload,
    WorkoutWeeklyItem,
)


def to_non_negative_float(raw: Any) -> float:
    """Parse finite numeric input as a non-negative float, returning 0.0 otherwise."""
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return 0.0
    return max(0.0, float(raw))


def to_non_negative_int(raw: Any) -> int:
    """Parse finite numeric input as a rounded non-negative int, returning 0 otherwise."""
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return 0
    return max(0, round(float(raw)))


def extract_strength_sets_metrics(details: dict[str, Any]) -> tuple[int, float]:
    """Return (set_count, volume_kg) for a strength entry's details."""
    raw_sets = details.get("sets")
    if not isinstance(raw_sets, list):
        return 0, 0.0
    set_count = 0
    volume = 0.0
    for item in raw_sets:
        if not isinstance(item, dict):
            continue
        reps = to_non_negative_int(item.get("reps"))
        if reps <= 0:
            continue
        weight = to_non_negative_float(item.get("weight_kg"))
        set_count += 1
        volume += weight * reps
    return set_count, round(volume, 2)


@dataclass
class _WorkoutDayAcc:
    day: date
    workout_count: int = 0
    total_sets: int = 0
    total_volume_kg: float = 0.0
    cardio_minutes: int = 0
    cardio_distance_km: float = 0.0
    cardio_calories_kcal: int = 0
    mobility_minutes: int = 0
    mobility_count: int = 0
    cardio_count: int = 0


@dataclass
class _BodyPartAcc:
    sets: int = 0
    volume_kg: float = 0.0


@dataclass
class _WeekAcc:
    week_start: date
    active_days: int = 0
    workout_count: int = 0
    total_sets: int = 0
    total_volume_kg: float = 0.0


def _accumulate_workout_entry(
    acc: _WorkoutDayAcc,
    body_part_map: dict[str, _BodyPartAcc],
    code: str,
    details: dict[str, Any],
    start_local: datetime,
    end_local: datetime,
) -> None:
    acc.workout_count += 1
    if code == "strength":
        set_count, volume_kg = extract_strength_sets_metrics(details)
        acc.total_sets += set_count
        acc.total_volume_kg = round(acc.total_volume_kg + volume_kg, 2)

        raw_bp = details.get("body_part")
        body_part = raw_bp.strip() if isinstance(raw_bp, str) and raw_bp.strip() else "미지정"
        bp_acc = body_part_map.setdefault(body_part, _BodyPartAcc())
        bp_acc.sets += set_count
        bp_acc.volume_kg = round(bp_acc.volume_kg + volume_kg, 2)
    elif code == "cardio":
        acc.cardio_count += 1
        acc.cardio_minutes += elapsed_minutes(start_local, end_local)
        acc.cardio_distance_km = round(
            acc.cardio_distance_km + to_non_negative_float(details.get("distance_km")), 2
        )
        acc.cardio_calories_kcal += to_non_negative_int(details.get("calories_kcal"))
    elif code == "mobility":
        acc.mobility_count += 1
        acc.mobility_minutes += elapsed_minutes(start_local, end_local)


def _finalize_workout_payload(
    start_date: date,
    end_date: date,
    day_map: dict[date, _WorkoutDayAcc],
    body_part_map: dict[str, _BodyPartAcc],
) -> WorkoutStatsPayload:
    daily_items: list[WorkoutDailyItem] = []
    week_map: dict[date, _WeekAcc] = {}

    active_days = 0
    total_workouts = 0
    total_sets = 0
    total_volume_kg = 0.0
    total_cardio_sessions = 0
    total_cardio_minutes = 0
    total_cardio_distance_km = 0.0
    total_cardio_calories_kcal = 0
    total_mobility_count = 0
    total_mobility_minutes = 0

    for d_acc in day_map.values():
        is_active = d_acc.workout_count > 0
        if is_active:
            active_days += 1
        total_workouts += d_acc.workout_count
        total_sets += d_acc.total_sets
        total_volume_kg = round(total_volume_kg + d_acc.total_volume_kg, 2)
        total_cardio_sessions += d_acc.cardio_count
        total_cardio_minutes += d_acc.cardio_minutes
        total_cardio_distance_km = round(total_cardio_distance_km + d_acc.cardio_distance_km, 2)
        total_cardio_calories_kcal += d_acc.cardio_calories_kcal
        total_mobility_count += d_acc.mobility_count
        total_mobility_minutes += d_acc.mobility_minutes

        daily_items.append(
            WorkoutDailyItem(
                date=d_acc.day.isoformat(),
                label=d_acc.day.strftime("%m/%d"),
                workout_count=d_acc.workout_count,
                total_sets=d_acc.total_sets,
                total_volume_kg=d_acc.total_volume_kg,
                cardio_minutes=d_acc.cardio_minutes,
                cardio_distance_km=d_acc.cardio_distance_km,
                cardio_calories_kcal=d_acc.cardio_calories_kcal,
                mobility_minutes=d_acc.mobility_minutes,
            )
        )

        monday = d_acc.day - timedelta(days=d_acc.day.weekday())
        clamped_week_start = max(start_date, monday)
        w_acc = week_map.setdefault(clamped_week_start, _WeekAcc(week_start=clamped_week_start))
        if is_active:
            w_acc.active_days += 1
        w_acc.workout_count += d_acc.workout_count
        w_acc.total_sets += d_acc.total_sets
        w_acc.total_volume_kg = round(w_acc.total_volume_kg + d_acc.total_volume_kg, 2)

    num_days = (end_date - start_date).days + 1
    weekly_frequency = round(active_days / max(1.0, num_days / 7.0), 1)

    weekly_items = [
        WorkoutWeeklyItem(
            week_start=w.week_start.isoformat(),
            label=f"{w.week_start.strftime('%m/%d')}~",
            active_days=w.active_days,
            workout_count=w.workout_count,
            total_sets=w.total_sets,
            total_volume_kg=w.total_volume_kg,
        )
        for w in week_map.values()
    ]

    body_part_items = [
        WorkoutBodyPartItem(
            body_part=bp_name,
            sets=bp_acc.sets,
            volume_kg=bp_acc.volume_kg,
            set_share_pct=round((bp_acc.sets / total_sets) * 100.0, 1) if total_sets > 0 else 0.0,
            volume_share_pct=(
                round((bp_acc.volume_kg / total_volume_kg) * 100.0, 1)
                if total_volume_kg > 0
                else 0.0
            ),
        )
        for bp_name, bp_acc in sorted(
            body_part_map.items(),
            key=lambda item: (-item[1].volume_kg, -item[1].sets, item[0]),
        )
    ]

    return WorkoutStatsPayload(
        kpi=WorkoutKpiSummary(
            active_days=active_days,
            weekly_frequency=weekly_frequency,
            total_workouts=total_workouts,
            total_sets=total_sets,
            total_volume_kg=total_volume_kg,
            total_cardio_minutes=total_cardio_minutes,
            total_cardio_distance_km=total_cardio_distance_km,
            total_cardio_calories_kcal=total_cardio_calories_kcal,
            total_mobility_count=total_mobility_count,
            total_mobility_minutes=total_mobility_minutes,
        ),
        weekly=weekly_items,
        daily=daily_items,
        body_parts=body_part_items,
        cardio_summary=WorkoutCardioSummary(
            session_count=total_cardio_sessions,
            total_minutes=total_cardio_minutes,
            total_distance_km=total_cardio_distance_km,
            total_calories_kcal=total_cardio_calories_kcal,
        ),
    )


def summarize_workout_window(agg: WindowAggregationResult) -> WorkoutStatsPayload:
    """Build WorkoutStatsPayload from an existing WindowAggregationResult."""
    day_map: dict[date, _WorkoutDayAcc] = {}
    body_part_map: dict[str, _BodyPartAcc] = {}
    for d in agg.daily:
        acc = _WorkoutDayAcc(day=d.day)
        for entry in d.entries:
            _accumulate_workout_entry(
                acc, body_part_map, entry.code, entry.details, entry.start_local, entry.end_local
            )
        day_map[d.day] = acc
    return _finalize_workout_payload(agg.start_date, agg.end_date, day_map, body_part_map)


def compute_workout_stats(
    tracker_id: int,
    rows: Sequence[tuple[Entry, ActivityType]],
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> TrackerStatsResponse:
    """Aggregate completed, non-deleted Entries into workout KPIs, trends, and distributions."""
    validate_date_range(start_date, end_date)
    agg = aggregate_date_range_metrics(rows, start_date, end_date, tz)
    payload = summarize_workout_window(agg)
    num_days = (end_date - start_date).days + 1
    return TrackerStatsResponse(
        tracker_id=tracker_id,
        category="workout",
        start_date=start_date,
        end_date=end_date,
        days=num_days,
        workout=payload,
    )
