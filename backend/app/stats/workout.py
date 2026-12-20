from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta, tzinfo
from typing import Any

from app.activity_types import ResolvedActivityType
from app.models import ActivityType, Entry, ensure_utc
from app.stats.aggregator import (
    WindowAggregationResult,
    WindowEntry,
    aggregate_date_range_metrics,
    elapsed_minutes,
    validate_date_range,
)
from app.stats.schemas import (
    TrackerStatsResponse,
    WorkoutActivitySummaryItem,
    WorkoutBenchmarkItem,
    WorkoutBodyPartItem,
    WorkoutCardioSummary,
    WorkoutDailyItem,
    WorkoutDayActivityItem,
    WorkoutDayEntryItem,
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


@dataclass(frozen=True)
class BenchmarkReading:
    """Typed benchmark measurement extracted from a built-in or routine benchmark entry."""

    exercise_name: str
    unit: str
    value: float


def is_benchmark_entry(code: str, details: dict[str, Any]) -> bool:
    """Return True if an entry represents a built-in or routine benchmark measurement."""
    return code == "benchmark" or details.get("is_benchmark") is True


def parse_benchmark_reading(
    code: str,
    default_name: str,
    details: dict[str, Any],
) -> BenchmarkReading | None:
    """Parse a validated BenchmarkReading from Entry metadata, or None if not a benchmark."""
    if not is_benchmark_entry(code, details):
        return None
    raw_name = details.get("exercise_name")
    clean_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else default_name.strip()
    raw_unit = details.get("unit")
    raw_value = details.get("metric_value")
    if not clean_name or not isinstance(raw_unit, str) or not raw_unit.strip():
        return None
    if isinstance(raw_value, bool) or not isinstance(raw_value, (int, float)):
        return None
    return BenchmarkReading(
        exercise_name=clean_name,
        unit=raw_unit.strip(),
        value=round(max(0.0, float(raw_value)), 2),
    )


def extract_sets_and_reps(details: dict[str, Any]) -> tuple[int, int, float]:
    """Return (set_count, total_reps, volume_kg) for a workout entry's details."""
    raw_sets = details.get("sets")
    set_count = 0
    set_reps = 0
    volume = 0.0
    if isinstance(raw_sets, list):
        for item in raw_sets:
            if not isinstance(item, dict):
                continue
            reps = to_non_negative_int(item.get("reps"))
            if reps <= 0:
                continue
            weight = to_non_negative_float(item.get("weight_kg"))
            set_count += 1
            set_reps += reps
            volume += weight * reps
    top_reps = to_non_negative_int(details.get("reps"))
    total_reps = set_reps if set_reps > 0 else top_reps
    return set_count, total_reps, round(volume, 2)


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
    activities: list[WorkoutDayActivityItem] | None = None
    entries: list[WorkoutDayEntryItem] | None = None


@dataclass(frozen=True)
class _ActivityKey:
    activity_type_id: int
    code: str
    name: str
    color: str | None

    def as_ref(self) -> dict[str, Any]:
        return {
            "activity_type_id": self.activity_type_id,
            "code": self.code,
            "name": self.name,
            "color": self.color,
        }


@dataclass
class _WorkoutActivityAcc:
    key: _ActivityKey
    count: int = 0
    total_sets: int = 0
    total_reps: int = 0
    total_volume_kg: float = 0.0
    total_duration_minutes: int = 0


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
        set_count, _total_reps, volume_kg = extract_sets_and_reps(details)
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


def _entry_activity_key(entry: WindowEntry) -> _ActivityKey:
    return _ActivityKey(
        activity_type_id=entry.activity_type_id,
        code=entry.code,
        name=entry.name,
        color=entry.color,
    )


def _build_day_entry_item(entry: WindowEntry) -> WorkoutDayEntryItem:
    return WorkoutDayEntryItem(
        id=entry.entry_id,
        **_entry_activity_key(entry).as_ref(),
        started_at=entry.start_local.isoformat(),
        ended_at=entry.end_local.isoformat(),
        duration_minutes=elapsed_minutes(entry.start_local, entry.end_local),
        details=dict(entry.details),
        memo=entry.memo or None,
    )


def _summarize_day_activities(entries: Sequence[WindowEntry]) -> list[WorkoutDayActivityItem]:
    by_act: dict[_ActivityKey, WorkoutDayActivityItem] = {}
    for entry in entries:
        key = _entry_activity_key(entry)
        existing = by_act.get(key)
        if existing is None:
            by_act[key] = WorkoutDayActivityItem(**key.as_ref(), count=1)
        else:
            existing.count += 1
    return list(by_act.values())


def _accumulate_activity_summary(
    activity_map: dict[_ActivityKey, _WorkoutActivityAcc],
    entry: WindowEntry,
) -> None:
    key = _entry_activity_key(entry)
    acc = activity_map.setdefault(key, _WorkoutActivityAcc(key=key))
    set_count, total_reps, volume_kg = extract_sets_and_reps(entry.details)
    acc.count += 1
    acc.total_sets += set_count
    acc.total_reps += total_reps
    acc.total_volume_kg = round(acc.total_volume_kg + volume_kg, 2)
    acc.total_duration_minutes += elapsed_minutes(entry.start_local, entry.end_local)


def _compute_max_streak(day_accs: Sequence[_WorkoutDayAcc]) -> int:
    best = 0
    current = 0
    for d_acc in day_accs:
        if d_acc.workout_count > 0:
            current += 1
            best = max(best, current)
        else:
            current = 0
    return best


def _finalize_workout_payload(
    start_date: date,
    end_date: date,
    day_map: dict[date, _WorkoutDayAcc],
    body_part_map: dict[str, _BodyPartAcc],
    activity_map: dict[_ActivityKey, _WorkoutActivityAcc],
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
                activities=d_acc.activities or [],
                entries=d_acc.entries or [],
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

    streak_days = _compute_max_streak(list(day_map.values()))
    by_activity_type = [
        WorkoutActivitySummaryItem(
            **acc.key.as_ref(),
            count=acc.count,
            total_sets=acc.total_sets,
            total_reps=acc.total_reps,
            total_volume_kg=acc.total_volume_kg,
            total_duration_minutes=acc.total_duration_minutes,
            share_pct=round((acc.count / total_workouts) * 100.0, 1) if total_workouts > 0 else 0.0,
        )
        for acc in sorted(
            activity_map.values(),
            key=lambda item: (
                -item.count,
                -item.total_sets,
                -item.total_duration_minutes,
                item.key.name,
            ),
        )
    ]

    return WorkoutStatsPayload(
        kpi=WorkoutKpiSummary(
            active_days=active_days,
            streak_days=streak_days,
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
        by_activity_type=by_activity_type,
    )


@dataclass(frozen=True)
class _BenchmarkPoint:
    started_at: datetime
    entry_id: int
    local_date: date
    exercise_name: str
    unit: str
    value: float


def summarize_workout_benchmarks(
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    tz: tzinfo,
) -> list[WorkoutBenchmarkItem]:
    """Aggregate all-time completed, non-deleted benchmark entries by (normalized name, unit)."""
    grouped: dict[tuple[str, str], list[_BenchmarkPoint]] = {}
    for entry, activity_type in rows:
        if entry.deleted_at is not None or entry.ended_at is None:
            continue
        reading = parse_benchmark_reading(activity_type.code, activity_type.name, entry.details or {})
        if reading is None:
            continue

        start_utc = ensure_utc(entry.started_at)
        local_date = start_utc.astimezone(tz).date()
        key = (reading.exercise_name.lower(), reading.unit)
        grouped.setdefault(key, []).append(
            _BenchmarkPoint(
                started_at=start_utc,
                entry_id=entry.id,
                local_date=local_date,
                exercise_name=reading.exercise_name,
                unit=reading.unit,
                value=reading.value,
            )
        )

    items: list[WorkoutBenchmarkItem] = []
    for points in grouped.values():
        ordered = sorted(points, key=lambda p: (p.started_at, p.entry_id))
        latest = ordered[-1]
        previous_value = ordered[-2].value if len(ordered) >= 2 else None
        delta = round(latest.value - previous_value, 2) if previous_value is not None else None

        best = ordered[0]
        for point in ordered[1:]:
            if point.value >= best.value:
                best = point

        items.append(
            WorkoutBenchmarkItem(
                exercise_name=latest.exercise_name,
                unit=latest.unit,
                best_value=best.value,
                best_date=best.local_date.isoformat(),
                latest_value=latest.value,
                latest_date=latest.local_date.isoformat(),
                previous_value=previous_value,
                delta=delta,
                test_count=len(ordered),
            )
        )

    return sorted(
        items,
        key=lambda item: (-date.fromisoformat(item.latest_date).toordinal(), -item.test_count, item.exercise_name.lower(), item.unit),
    )


def summarize_workout_window(
    agg: WindowAggregationResult,
    benchmarks: list[WorkoutBenchmarkItem] | None = None,
) -> WorkoutStatsPayload:
    """Build WorkoutStatsPayload from an existing WindowAggregationResult."""
    day_map: dict[date, _WorkoutDayAcc] = {}
    body_part_map: dict[str, _BodyPartAcc] = {}
    activity_map: dict[_ActivityKey, _WorkoutActivityAcc] = {}
    for d in agg.daily:
        acc = _WorkoutDayAcc(day=d.day)
        ordered_entries = sorted(d.entries, key=lambda e: (e.start_local, e.entry_id))
        for entry in ordered_entries:
            _accumulate_workout_entry(
                acc, body_part_map, entry.code, entry.details, entry.start_local, entry.end_local
            )
            _accumulate_activity_summary(activity_map, entry)
        acc.activities = _summarize_day_activities(ordered_entries)
        acc.entries = [_build_day_entry_item(entry) for entry in ordered_entries]
        day_map[d.day] = acc
    payload = _finalize_workout_payload(
        agg.start_date, agg.end_date, day_map, body_part_map, activity_map
    )
    if benchmarks is not None:
        payload.benchmarks = benchmarks
    return payload


def compute_workout_stats(
    tracker_id: int,
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    start_date: date,
    end_date: date,
    tz: tzinfo,
    benchmark_rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]] | None = None,
) -> TrackerStatsResponse:
    """Aggregate completed, non-deleted Entries into workout KPIs, trends, distributions, and PRs."""
    validate_date_range(start_date, end_date)
    agg = aggregate_date_range_metrics(rows, start_date, end_date, tz)
    benchmarks = summarize_workout_benchmarks(
        benchmark_rows if benchmark_rows is not None else rows,
        tz,
    )
    payload = summarize_workout_window(agg, benchmarks=benchmarks)
    num_days = (end_date - start_date).days + 1
    return TrackerStatsResponse(
        tracker_id=tracker_id,
        category="workout",
        start_date=start_date,
        end_date=end_date,
        days=num_days,
        workout=payload,
    )
