import math
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta, timezone, tzinfo
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status

from app.models import ActivityType, Entry, ensure_utc
from app.stats.schemas import (
    DailyStatsItem,
    RoutineBlockItem,
    RoutineBlockKind,
    RoutineDayItem,
    StatsKpiSummary,
    TrackerStatsResponse,
)

MEAL_CODES = frozenset({"formula", "breastfeeding", "baby_food"})
NIGHT_SLEEP_VALUES = frozenset({"밤잠", "night"})
DIAPER_FIELD_BY_TYPE: dict[str, str] = {
    "소변": "diaper_pee_count",
    "대변": "diaper_poop_count",
    "혼합": "diaper_mixed_count",
}


def make_tz(tz_offset_minutes: int, time_zone: str | None = None) -> tzinfo:
    """Resolve an IANA ZoneInfo when time_zone is given, or fall back to fixed-offset timezone."""
    if time_zone is not None:
        if not time_zone.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid time_zone: empty string",
            )
        try:
            return ZoneInfo(time_zone)
        except (ZoneInfoNotFoundError, KeyError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Invalid time_zone: {time_zone}",
            ) from exc
    return timezone(timedelta(minutes=tz_offset_minutes))


def elapsed_minutes(start: datetime, end: datetime) -> int:
    """Return non-negative rounded elapsed minutes between two aware datetimes using UTC instants."""
    return max(0, round((end.astimezone(UTC) - start.astimezone(UTC)).total_seconds() / 60.0))


def _minute_of_day(dt: datetime) -> int:
    return dt.hour * 60 + dt.minute


def _is_night_sleep(details: dict) -> bool:
    return details.get("sleep_type") in NIGHT_SLEEP_VALUES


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


def split_interval_by_midnight(
    start_local: datetime, end_local: datetime
) -> list[tuple[date, int, int, int]]:
    """Split a local [start, end) interval across calendar days at 00:00 boundaries.

    Returns (date, start_minute, end_minute, duration_minutes) using UTC instants for
    comparisons and elapsed duration so 23h/25h DST transitions are measured accurately.
    """
    start_utc = start_local.astimezone(UTC)
    end_utc = end_local.astimezone(UTC)
    if end_utc <= start_utc:
        return []

    segments: list[tuple[date, int, int, int]] = []
    tz = start_local.tzinfo
    current_date = start_local.date()
    final_date = end_local.date()

    while current_date <= final_date:
        day_start = datetime.combine(current_date, time.min, tzinfo=tz)
        day_end = datetime.combine(current_date + timedelta(days=1), time.min, tzinfo=tz)
        day_start_utc = day_start.astimezone(UTC)
        day_end_utc = day_end.astimezone(UTC)

        seg_start_utc = max(start_utc, day_start_utc)
        seg_end_utc = min(end_utc, day_end_utc)
        if seg_end_utc > seg_start_utc:
            seg_start_local = seg_start_utc.astimezone(tz)
            seg_end_local = seg_end_utc.astimezone(tz)
            start_min = _minute_of_day(seg_start_local)
            end_min = 1440 if seg_end_utc == day_end_utc else _minute_of_day(seg_end_local)
            duration_min = elapsed_minutes(seg_start_utc, seg_end_utc)
            if duration_min > 0:
                segments.append((current_date, start_min, max(start_min, end_min), duration_min))
        current_date += timedelta(days=1)

    return segments


@dataclass
class _DayAccumulator:
    day: date
    night_sleep_minutes: int = 0
    nap_sleep_minutes: int = 0
    formula_ml: int = 0
    formula_count: int = 0
    breastfeeding_count: int = 0
    breastfeeding_minutes: int = 0
    baby_food_count: int = 0
    diaper_pee_count: int = 0
    diaper_poop_count: int = 0
    diaper_mixed_count: int = 0
    blocks: list[RoutineBlockItem] = field(default_factory=list)


@dataclass
class _AggregationState:
    start_date: date
    end_date: date
    day_map: dict[date, _DayAccumulator]
    night_bedtimes: list[datetime] = field(default_factory=list)
    night_waketimes: list[datetime] = field(default_factory=list)
    meal_starts: list[datetime] = field(default_factory=list)


def _init_day_map(start_date: date, end_date: date) -> dict[date, _DayAccumulator]:
    day_map: dict[date, _DayAccumulator] = {}
    cur = start_date
    while cur <= end_date:
        day_map[cur] = _DayAccumulator(day=cur)
        cur += timedelta(days=1)
    return day_map


def _record_sleep(
    state: _AggregationState,
    start_local: datetime,
    end_local: datetime,
    details: dict,
) -> None:
    is_night = _is_night_sleep(details)
    if is_night:
        if state.start_date <= start_local.date() <= state.end_date:
            state.night_bedtimes.append(start_local)
        if state.start_date <= end_local.date() <= state.end_date:
            state.night_waketimes.append(end_local)

    kind: RoutineBlockKind = "night_sleep" if is_night else "nap_sleep"
    label = "밤잠" if is_night else "낮잠"
    for seg_date, start_min, end_min, duration in split_interval_by_midnight(
        start_local, end_local
    ):
        acc = state.day_map.get(seg_date)
        if acc is None:
            continue
        if is_night:
            acc.night_sleep_minutes += duration
        else:
            acc.nap_sleep_minutes += duration
        acc.blocks.append(
            RoutineBlockItem(
                kind=kind,
                label=label,
                start_minute=start_min,
                end_minute=end_min,
                is_point=False,
                subtype=label,
            )
        )


def _record_point_or_duration_block(
    acc: _DayAccumulator,
    kind: RoutineBlockKind,
    label: str,
    start_local: datetime,
    end_local: datetime,
    subtype: str | None = None,
) -> None:
    start_min = _minute_of_day(start_local)
    if end_local > start_local and end_local.date() == start_local.date():
        end_min = _minute_of_day(end_local)
        acc.blocks.append(
            RoutineBlockItem(
                kind=kind,
                label=label,
                start_minute=start_min,
                end_minute=max(start_min + 1, end_min),
                is_point=False,
                subtype=subtype,
            )
        )
    else:
        acc.blocks.append(
            RoutineBlockItem(
                kind=kind,
                label=label,
                start_minute=start_min,
                end_minute=min(1440, start_min + 15),
                is_point=True,
                subtype=subtype,
            )
        )


def _record_formula(
    acc: _DayAccumulator, details: dict, start_local: datetime, end_local: datetime
) -> None:
    amount = int(details.get("amount_ml") or 0)
    acc.formula_ml += amount
    acc.formula_count += 1
    _record_point_or_duration_block(
        acc, "formula", f"분유 {amount}ml" if amount else "분유", start_local, end_local
    )


def _record_breastfeeding(
    acc: _DayAccumulator, details: dict, start_local: datetime, end_local: datetime
) -> None:
    acc.breastfeeding_count += 1
    if end_local.astimezone(UTC) > start_local.astimezone(UTC):
        acc.breastfeeding_minutes += elapsed_minutes(start_local, end_local)
    side = details.get("side")
    subtype = side if isinstance(side, str) and side else None
    _record_point_or_duration_block(
        acc, "breastfeeding", "모유수유", start_local, end_local, subtype=subtype
    )


def _record_baby_food(
    acc: _DayAccumulator, _details: dict, start_local: datetime, end_local: datetime
) -> None:
    acc.baby_food_count += 1
    _record_point_or_duration_block(acc, "baby_food", "이유식", start_local, end_local)


def _record_diaper(
    acc: _DayAccumulator, details: dict, start_local: datetime, end_local: datetime
) -> None:
    dtype = details.get("diaper_type")
    subtype = dtype if isinstance(dtype, str) and dtype else None
    field_name = DIAPER_FIELD_BY_TYPE.get(subtype) if subtype is not None else None
    if field_name is not None:
        setattr(acc, field_name, getattr(acc, field_name) + 1)
    _record_point_or_duration_block(
        acc,
        "diaper",
        f"기저귀({subtype})" if subtype else "기저귀",
        start_local,
        end_local,
        subtype=subtype,
    )


_NON_SLEEP_RECORDERS = {
    "formula": _record_formula,
    "breastfeeding": _record_breastfeeding,
    "baby_food": _record_baby_food,
    "diaper": _record_diaper,
}


def compute_tracker_stats(
    tracker_id: int,
    rows: list[tuple[Entry, ActivityType]],
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> TrackerStatsResponse:
    """Aggregate completed, non-deleted Entries into babycare KPIs, daily trends, and 24h blocks."""
    state = _AggregationState(
        start_date=start_date,
        end_date=end_date,
        day_map=_init_day_map(start_date, end_date),
    )

    for entry, activity_type in rows:
        if entry.deleted_at is not None or entry.ended_at is None:
            continue

        start_local = ensure_utc(entry.started_at).astimezone(tz)
        end_local = ensure_utc(entry.ended_at).astimezone(tz)
        code = activity_type.code
        details = entry.details or {}

        if code == "sleep":
            _record_sleep(state, start_local, end_local, details)
            continue

        acc = state.day_map.get(start_local.date())
        if acc is None:
            continue

        if code in MEAL_CODES:
            state.meal_starts.append(start_local)

        recorder = _NON_SLEEP_RECORDERS.get(code)
        if recorder is not None:
            recorder(acc, details, start_local, end_local)

    daily: list[DailyStatsItem] = []
    routine_days: list[RoutineDayItem] = []
    sleep_days = 0
    formula_days = 0
    total_sleep = 0
    total_night = 0
    total_nap = 0
    total_formula_ml = 0
    total_meal_count = 0
    total_diaper_count = 0

    for acc in state.day_map.values():
        day_sleep = acc.night_sleep_minutes + acc.nap_sleep_minutes
        day_meals = acc.formula_count + acc.breastfeeding_count + acc.baby_food_count
        day_diapers = acc.diaper_pee_count + acc.diaper_poop_count + acc.diaper_mixed_count

        if day_sleep > 0:
            sleep_days += 1
            total_sleep += day_sleep
            total_night += acc.night_sleep_minutes
            total_nap += acc.nap_sleep_minutes

        if acc.formula_ml > 0:
            formula_days += 1
            total_formula_ml += acc.formula_ml

        total_meal_count += day_meals
        total_diaper_count += day_diapers

        date_str = acc.day.isoformat()
        label_str = acc.day.strftime("%m/%d")
        daily.append(
            DailyStatsItem(
                date=date_str,
                label=label_str,
                night_sleep_minutes=acc.night_sleep_minutes,
                nap_sleep_minutes=acc.nap_sleep_minutes,
                total_sleep_minutes=day_sleep,
                formula_ml=acc.formula_ml,
                formula_count=acc.formula_count,
                breastfeeding_count=acc.breastfeeding_count,
                breastfeeding_minutes=acc.breastfeeding_minutes,
                baby_food_count=acc.baby_food_count,
                meal_count=day_meals,
                diaper_pee_count=acc.diaper_pee_count,
                diaper_poop_count=acc.diaper_poop_count,
                diaper_mixed_count=acc.diaper_mixed_count,
                diaper_total_count=day_diapers,
            )
        )
        sorted_blocks = sorted(acc.blocks, key=lambda b: (b.start_minute, b.end_minute))
        routine_days.append(RoutineDayItem(date=date_str, label=label_str, blocks=sorted_blocks))

    avg_meal_interval: int | None = None
    if len(state.meal_starts) >= 2:
        meal_starts_utc = sorted(dt.astimezone(UTC) for dt in state.meal_starts)
        intervals = [
            (meal_starts_utc[i] - meal_starts_utc[i - 1]).total_seconds() / 60.0
            for i in range(1, len(meal_starts_utc))
        ]
        avg_meal_interval = round(sum(intervals) / len(intervals))

    kpi = StatsKpiSummary(
        avg_daily_sleep_minutes=round(total_sleep / sleep_days) if sleep_days > 0 else 0,
        avg_night_sleep_minutes=round(total_night / sleep_days) if sleep_days > 0 else 0,
        avg_nap_sleep_minutes=round(total_nap / sleep_days) if sleep_days > 0 else 0,
        avg_night_bedtime=circular_mean_hhmm(state.night_bedtimes),
        avg_night_waketime=circular_mean_hhmm(state.night_waketimes),
        avg_meal_interval_minutes=avg_meal_interval,
        avg_daily_formula_ml=round(total_formula_ml / formula_days) if formula_days > 0 else 0,
        total_formula_ml=total_formula_ml,
        total_meal_count=total_meal_count,
        total_diaper_count=total_diaper_count,
    )

    return TrackerStatsResponse(
        tracker_id=tracker_id,
        start_date=start_date,
        end_date=end_date,
        days=(end_date - start_date).days + 1,
        kpi=kpi,
        daily=daily,
        routine_days=routine_days,
    )


def utc_window_for_local_dates(
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> tuple[datetime, datetime]:
    """Return [start_utc, end_utc) covering local calendar dates [start_date, end_date]."""
    local_start = datetime.combine(start_date, time.min, tzinfo=tz)
    local_end = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=tz)
    return local_start.astimezone(UTC), local_end.astimezone(UTC)
