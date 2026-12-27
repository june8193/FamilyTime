import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, tzinfo
from typing import Any

from app.activity_types import ResolvedActivityType
from app.models import ActivityType, Entry, WorkoutMuscleGroup, ensure_utc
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
    WorkoutDailyItem,
    WorkoutDayActivityItem,
    WorkoutDayEntryItem,
    WorkoutKpiSummary,
    WorkoutMuscleGroupSummaryItem,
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


def _extract_positive_float(raw: Any) -> float | None:
    """Return float value if finite and strictly positive, or None otherwise."""
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    if not math.isfinite(raw) or raw <= 0:
        return None
    return float(raw)


def _seconds_to_minutes(total_seconds: float) -> int:
    """Convert non-negative seconds to minutes using round-half-up (matching JS Math.round)."""
    return max(0, math.floor(total_seconds / 60.0 + 0.5))


def extract_positive_seconds(raw: Any) -> int | None:
    """Return rounded positive seconds for finite numeric input, or None otherwise."""
    val = _extract_positive_float(raw)
    return round(val) if val is not None else None


@dataclass(frozen=True)
class WorkoutDurationReading:
    """Resolved workout duration in seconds and whether manual duration_seconds was used."""

    seconds: float
    is_manual_seconds: bool


def resolve_workout_duration(
    details: dict[str, Any],
    start_local: datetime,
    end_local: datetime,
) -> WorkoutDurationReading:
    """Resolve workout duration: duration_seconds > timer elapsed > duration_minutes * 60."""
    manual_seconds = extract_positive_seconds(details.get("duration_seconds"))
    if manual_seconds is not None:
        return WorkoutDurationReading(seconds=float(manual_seconds), is_manual_seconds=True)
    timer_seconds = max(0.0, (end_local.astimezone(UTC) - start_local.astimezone(UTC)).total_seconds())
    if timer_seconds > 0:
        return WorkoutDurationReading(seconds=timer_seconds, is_manual_seconds=False)
    manual_minutes = _extract_positive_float(details.get("duration_minutes"))
    if manual_minutes is not None:
        return WorkoutDurationReading(seconds=manual_minutes * 60.0, is_manual_seconds=False)
    return WorkoutDurationReading(seconds=0.0, is_manual_seconds=False)


def extract_workout_duration_seconds(
    details: dict[str, Any],
    start_local: datetime,
    end_local: datetime,
) -> float:
    """Return workout duration seconds: duration_seconds > timer elapsed > duration_minutes * 60."""
    return resolve_workout_duration(details, start_local, end_local).seconds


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
    if set_count == 0 and top_reps > 0:
        set_count = 1
    total_reps = set_reps if set_reps > 0 else top_reps
    return set_count, total_reps, round(volume, 2)


@dataclass
class _WorkoutDayAcc:
    day: date
    workout_count: int = 0
    total_sets: int = 0
    total_volume_kg: float = 0.0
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
    total_duration_seconds: float = 0.0
    has_manual_duration_seconds: bool = False
    muscle_group_name: str | None = None


@dataclass(frozen=True)
class WorkoutActivityWindowMetrics:
    """Per-activity AI-copy metadata collected alongside WorkoutStatsPayload."""

    activity_type_id: int
    total_duration_seconds: float
    has_manual_duration_seconds: bool
    muscle_group_name: str | None = None


@dataclass(frozen=True)
class WorkoutWindowMetrics:
    """Single-pass workout aggregation pairing public API payload with AI-copy metadata."""

    payload: WorkoutStatsPayload
    activity_metrics: dict[int, WorkoutActivityWindowMetrics]
    muscle_group_names: dict[int, str]
    benchmark_count: int


@dataclass
class _MuscleGroupAcc:
    muscle_group_id: int | None
    name: str
    color: str | None
    display_order: int
    workout_count: int = 0
    total_sets: int = 0
    total_volume_kg: float = 0.0


@dataclass
class _WeekAcc:
    week_start: date
    active_days: int = 0
    workout_count: int = 0
    total_sets: int = 0
    total_volume_kg: float = 0.0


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
    activity_map: dict[_ActivityKey, _WorkoutActivityAcc],
    mg_map: dict[int | None, _MuscleGroupAcc] | None = None,
) -> WorkoutStatsPayload:
    daily_items: list[WorkoutDailyItem] = []
    week_map: dict[date, _WeekAcc] = {}

    active_days = 0
    total_workouts = 0
    total_sets = 0
    total_volume_kg = 0.0

    for d_acc in day_map.values():
        is_active = d_acc.workout_count > 0
        if is_active:
            active_days += 1
        total_workouts += d_acc.workout_count
        total_sets += d_acc.total_sets
        total_volume_kg = round(total_volume_kg + d_acc.total_volume_kg, 2)

        daily_items.append(
            WorkoutDailyItem(
                date=d_acc.day.isoformat(),
                label=d_acc.day.strftime("%m/%d"),
                workout_count=d_acc.workout_count,
                total_sets=d_acc.total_sets,
                total_volume_kg=d_acc.total_volume_kg,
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

    streak_days = _compute_max_streak(list(day_map.values()))
    by_activity_type = [
        WorkoutActivitySummaryItem(
            **acc.key.as_ref(),
            count=acc.count,
            total_sets=acc.total_sets,
            total_reps=acc.total_reps,
            total_volume_kg=acc.total_volume_kg,
            total_duration_minutes=_seconds_to_minutes(acc.total_duration_seconds),
            share_pct=round((acc.count / total_workouts) * 100.0, 1) if total_workouts > 0 else 0.0,
        )
        for acc in sorted(
            activity_map.values(),
            key=lambda item: (
                -item.count,
                -item.total_sets,
                -_seconds_to_minutes(item.total_duration_seconds),
                item.key.name,
            ),
        )
    ]

    by_muscle_group = [
        WorkoutMuscleGroupSummaryItem(
            muscle_group_id=acc.muscle_group_id,
            name=acc.name,
            color=acc.color,
            workout_count=acc.workout_count,
            total_sets=acc.total_sets,
            total_volume_kg=acc.total_volume_kg,
            share_pct=round((acc.total_sets / total_sets) * 100.0, 1) if total_sets > 0 else 0.0,
        )
        for acc in sorted(
            (mg_map or {}).values(),
            key=lambda item: (
                -item.total_sets,
                -item.workout_count,
                -item.total_volume_kg,
                item.display_order,
                item.name,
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
        ),
        weekly=weekly_items,
        daily=daily_items,
        by_activity_type=by_activity_type,
        by_muscle_group=by_muscle_group,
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


@dataclass
class _WorkoutWindowAcc:
    group_by_id: dict[int, WorkoutMuscleGroup]
    activity_map: dict[_ActivityKey, _WorkoutActivityAcc]
    mg_map: dict[int | None, _MuscleGroupAcc]
    benchmark_count: int = 0


def _add_workout_totals(
    target: _WorkoutDayAcc | _WorkoutActivityAcc | _MuscleGroupAcc,
    set_count: int,
    volume_kg: float,
) -> None:
    target.total_sets += set_count
    target.total_volume_kg = round(target.total_volume_kg + volume_kg, 2)


def _accumulate_window_entry(
    window_acc: _WorkoutWindowAcc,
    day_acc: _WorkoutDayAcc,
    day_activities: dict[_ActivityKey, WorkoutDayActivityItem],
    entry: WindowEntry,
) -> None:
    """Accumulate a single entry across day, activity, and muscle-group buckets in one pass."""
    key = _entry_activity_key(entry)
    is_benchmark = is_benchmark_entry(entry.code, entry.details)
    if is_benchmark:
        window_acc.benchmark_count += 1
        set_count = 0
        total_reps = 0
        volume_kg = 0.0
    else:
        set_count, total_reps, volume_kg = extract_sets_and_reps(entry.details)
    duration = resolve_workout_duration(entry.details, entry.start_local, entry.end_local)
    group = (
        window_acc.group_by_id.get(entry.muscle_group_id)
        if entry.muscle_group_id is not None
        else None
    )

    day_acc.workout_count += 1
    _add_workout_totals(day_acc, set_count, volume_kg)

    day_act = day_activities.get(key)
    if day_act is None:
        day_activities[key] = WorkoutDayActivityItem(**key.as_ref(), count=1)
    else:
        day_act.count += 1
    assert day_acc.entries is not None
    day_acc.entries.append(_build_day_entry_item(entry))

    act_acc = window_acc.activity_map.setdefault(key, _WorkoutActivityAcc(key=key))
    act_acc.count += 1
    act_acc.total_reps += total_reps
    _add_workout_totals(act_acc, set_count, volume_kg)
    act_acc.total_duration_seconds += duration.seconds
    if duration.is_manual_seconds:
        act_acc.has_manual_duration_seconds = True
    if group is not None:
        act_acc.muscle_group_name = group.name

    bucket_id = group.id if group is not None else None
    mg_acc = window_acc.mg_map.get(bucket_id)
    if mg_acc is None:
        mg_acc = _MuscleGroupAcc(
            muscle_group_id=bucket_id,
            name=group.name if group is not None else "미지정",
            color=group.color if group is not None else None,
            display_order=group.display_order if group is not None else 10**9,
        )
        window_acc.mg_map[bucket_id] = mg_acc
    mg_acc.workout_count += 1
    _add_workout_totals(mg_acc, set_count, volume_kg)


def _merge_activity_metrics(
    activity_map: dict[_ActivityKey, _WorkoutActivityAcc],
) -> dict[int, WorkoutActivityWindowMetrics]:
    """Build per-activity_type_id AI-copy metadata, merging buckets if an ID repeats."""
    merged: dict[int, WorkoutActivityWindowMetrics] = {}
    for acc in activity_map.values():
        act_id = acc.key.activity_type_id
        existing = merged.get(act_id)
        if existing is None:
            merged[act_id] = WorkoutActivityWindowMetrics(
                activity_type_id=act_id,
                total_duration_seconds=acc.total_duration_seconds,
                has_manual_duration_seconds=acc.has_manual_duration_seconds,
                muscle_group_name=acc.muscle_group_name,
            )
        else:
            merged[act_id] = WorkoutActivityWindowMetrics(
                activity_type_id=act_id,
                total_duration_seconds=(
                    existing.total_duration_seconds + acc.total_duration_seconds
                ),
                has_manual_duration_seconds=(
                    existing.has_manual_duration_seconds or acc.has_manual_duration_seconds
                ),
                muscle_group_name=acc.muscle_group_name or existing.muscle_group_name,
            )
    return merged


def summarize_workout_window_metrics(
    agg: WindowAggregationResult,
    benchmarks: list[WorkoutBenchmarkItem] | None = None,
    muscle_groups: Sequence[WorkoutMuscleGroup] = (),
) -> WorkoutWindowMetrics:
    """Build WorkoutStatsPayload and AI-copy metadata in a single pass over window entries."""
    day_map: dict[date, _WorkoutDayAcc] = {}
    window_acc = _WorkoutWindowAcc(
        group_by_id={g.id: g for g in muscle_groups},
        activity_map={},
        mg_map={},
    )
    muscle_group_names = {g.id: g.name for g in muscle_groups}

    for d in agg.daily:
        acc = _WorkoutDayAcc(day=d.day, entries=[])
        day_activities: dict[_ActivityKey, WorkoutDayActivityItem] = {}
        ordered_entries = sorted(d.entries, key=lambda e: (e.start_local, e.entry_id))
        for entry in ordered_entries:
            _accumulate_window_entry(window_acc, acc, day_activities, entry)
        acc.activities = list(day_activities.values())
        day_map[d.day] = acc

    payload = _finalize_workout_payload(
        agg.start_date, agg.end_date, day_map, window_acc.activity_map, window_acc.mg_map
    )
    if benchmarks is not None:
        payload.benchmarks = benchmarks

    return WorkoutWindowMetrics(
        payload=payload,
        activity_metrics=_merge_activity_metrics(window_acc.activity_map),
        muscle_group_names=muscle_group_names,
        benchmark_count=window_acc.benchmark_count,
    )


def summarize_workout_window(
    agg: WindowAggregationResult,
    benchmarks: list[WorkoutBenchmarkItem] | None = None,
    muscle_groups: Sequence[WorkoutMuscleGroup] = (),
) -> WorkoutStatsPayload:
    """Build WorkoutStatsPayload from an existing WindowAggregationResult."""
    return summarize_workout_window_metrics(
        agg, benchmarks=benchmarks, muscle_groups=muscle_groups
    ).payload


def compute_workout_stats(
    tracker_id: int,
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    start_date: date,
    end_date: date,
    tz: tzinfo,
    benchmark_rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]] | None = None,
    muscle_groups: Sequence[WorkoutMuscleGroup] = (),
) -> TrackerStatsResponse:
    """Aggregate completed, non-deleted Entries into workout KPIs, trends, distributions, and PRs."""
    validate_date_range(start_date, end_date)
    agg = aggregate_date_range_metrics(rows, start_date, end_date, tz)
    benchmarks = summarize_workout_benchmarks(
        benchmark_rows if benchmark_rows is not None else rows,
        tz,
    )
    payload = summarize_workout_window_metrics(
        agg, benchmarks=benchmarks, muscle_groups=muscle_groups
    ).payload
    num_days = (end_date - start_date).days + 1
    return TrackerStatsResponse(
        tracker_id=tracker_id,
        category="workout",
        start_date=start_date,
        end_date=end_date,
        days=num_days,
        workout=payload,
    )
