from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta, timezone, tzinfo
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.activity_types import ResolvedActivityType, extract_extra_details
from app.models import ActivityType, Entry, ensure_utc

MAX_WINDOW_DAYS = 90
MEAL_CODES = frozenset({"formula", "breastfeeding", "baby_food"})
NIGHT_SLEEP_VALUES = frozenset({"밤잠", "night"})
DIAPER_FIELD_BY_TYPE: dict[str, str] = {
    "소변": "diaper_pee_count",
    "대변": "diaper_poop_count",
    "혼합": "diaper_mixed_count",
}


def validate_date_range(start_date: date, end_date: date) -> None:
    """Validate that start_date <= end_date and the inclusive span is at most 90 days."""
    if start_date > end_date:
        raise ValueError("start_date must be less than or equal to end_date")
    if (end_date - start_date).days >= MAX_WINDOW_DAYS:
        raise ValueError("Date range must not exceed 90 days")


def resolve_tz(tz_offset_minutes: int = 540, time_zone: str | None = None) -> tzinfo:
    """Resolve an IANA ZoneInfo when time_zone is given, or fall back to fixed-offset timezone."""
    if time_zone is not None:
        if not time_zone.strip():
            raise ValueError("Invalid time_zone: empty string")
        try:
            return ZoneInfo(time_zone)
        except (ZoneInfoNotFoundError, KeyError, ValueError) as exc:
            raise ValueError(f"Invalid time_zone: {time_zone}") from exc
    return timezone(timedelta(minutes=tz_offset_minutes))


def _local_window_for_dates(
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> tuple[datetime, datetime]:
    validate_date_range(start_date, end_date)
    local_start = datetime.combine(start_date, time.min, tzinfo=tz)
    local_end = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=tz)
    return local_start, local_end


def utc_window_for_local_dates(
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> tuple[datetime, datetime]:
    """Return [start_utc, end_utc) covering local calendar dates [start_date, end_date]."""
    local_start, local_end = _local_window_for_dates(start_date, end_date, tz)
    return local_start.astimezone(UTC), local_end.astimezone(UTC)


def elapsed_minutes(start: datetime, end: datetime) -> int:
    """Return non-negative rounded elapsed minutes between two aware datetimes using UTC instants."""
    return max(0, round((end.astimezone(UTC) - start.astimezone(UTC)).total_seconds() / 60.0))


def _minute_of_day(dt: datetime) -> int:
    return dt.hour * 60 + dt.minute


@dataclass(frozen=True)
class SleepSegment:
    """Clamped and midnight-split sleep segment within a single local calendar day."""

    day: date
    start_minute: int
    end_minute: int
    duration_minutes: int
    is_night: bool
    memo: str = ""
    name: str = "수면"
    extra_details: dict[str, Any] = field(default_factory=dict)


def split_interval_by_midnight(
    start_local: datetime,
    end_local: datetime,
    *,
    is_night: bool = False,
    memo: str = "",
    name: str = "수면",
    extra_details: dict[str, Any] | None = None,
) -> list[SleepSegment]:
    """Split a local [start, end) interval across calendar days at 00:00 boundaries."""
    start_utc = start_local.astimezone(UTC)
    end_utc = end_local.astimezone(UTC)
    if end_utc <= start_utc:
        return []

    segments: list[SleepSegment] = []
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
                segments.append(
                    SleepSegment(
                        day=current_date,
                        start_minute=start_min,
                        end_minute=max(start_min, end_min),
                        duration_minutes=duration_min,
                        is_night=is_night,
                        memo=memo,
                        name=name,
                        extra_details=dict(extra_details) if extra_details else {},
                    )
                )
        current_date += timedelta(days=1)

    return segments


@dataclass(frozen=True)
class WindowEntry:
    """Non-sleep completed Entry falling inside the aggregation window."""

    code: str
    name: str
    start_local: datetime
    end_local: datetime
    details: dict[str, Any]
    memo: str = ""
    entry_id: int = 0
    activity_type_id: int = 0
    color: str | None = None
    muscle_group_id: int | None = None


@dataclass
class DayMetrics:
    """Per-day 10-metric babycare accumulator and contained entries."""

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
    sleep_segments: list[SleepSegment] = field(default_factory=list)
    entries: list[WindowEntry] = field(default_factory=list)


@dataclass(frozen=True)
class WindowMetricsTotals:
    """Sum of the 10 babycare metrics across the entire aggregation window."""

    night_sleep_minutes: int
    nap_sleep_minutes: int
    formula_ml: int
    formula_count: int
    breastfeeding_count: int
    breastfeeding_minutes: int
    baby_food_count: int
    diaper_pee_count: int
    diaper_poop_count: int
    diaper_mixed_count: int


@dataclass(frozen=True)
class WindowAggregationResult:
    """Single-source aggregation output consumed by stats and AI copy formatters."""

    start_date: date
    end_date: date
    daily: list[DayMetrics]
    totals: WindowMetricsTotals
    night_bedtimes: list[datetime]
    night_waketimes: list[datetime]
    meal_starts: list[datetime]


def _init_day_map(start_date: date, end_date: date) -> dict[date, DayMetrics]:
    day_map: dict[date, DayMetrics] = {}
    cur = start_date
    while cur <= end_date:
        day_map[cur] = DayMetrics(day=cur)
        cur += timedelta(days=1)
    return day_map


def _accumulate_non_sleep(
    acc: DayMetrics, code: str, details: dict[str, Any], start_local: datetime, end_local: datetime
) -> None:
    if code == "formula":
        acc.formula_ml += int(details.get("amount_ml") or 0)
        acc.formula_count += 1
    elif code == "breastfeeding":
        acc.breastfeeding_count += 1
        if end_local.astimezone(UTC) > start_local.astimezone(UTC):
            acc.breastfeeding_minutes += elapsed_minutes(start_local, end_local)
    elif code == "baby_food":
        acc.baby_food_count += 1
    elif code == "diaper":
        dtype = details.get("diaper_type")
        field_name = DIAPER_FIELD_BY_TYPE.get(dtype) if isinstance(dtype, str) else None
        if field_name is not None:
            setattr(acc, field_name, getattr(acc, field_name) + 1)


def aggregate_window_metrics(
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    window_start_local: datetime,
    window_end_local: datetime,
) -> WindowAggregationResult:
    """Aggregate completed, non-deleted Entries over [window_start_local, window_end_local)."""
    tz = window_start_local.tzinfo
    if tz is None or window_end_local.tzinfo is None:
        raise ValueError("window_start_local and window_end_local must be timezone-aware")

    win_start_utc = window_start_local.astimezone(UTC)
    win_end_utc = window_end_local.astimezone(UTC)
    if win_end_utc <= win_start_utc:
        raise ValueError("window_start_local must be before window_end_local")
    if (win_end_utc - win_start_utc) > timedelta(days=MAX_WINDOW_DAYS, hours=2):
        raise ValueError("Date range must not exceed 90 days")

    start_date = window_start_local.date()
    end_date = max(start_date, (win_end_utc - timedelta(microseconds=1)).astimezone(tz).date())
    day_map = _init_day_map(start_date, end_date)
    night_bedtimes: list[datetime] = []
    night_waketimes: list[datetime] = []
    meal_starts: list[datetime] = []

    for entry, activity_type in rows:
        if entry.deleted_at is not None or entry.ended_at is None:
            continue

        start_utc = ensure_utc(entry.started_at)
        end_utc = ensure_utc(entry.ended_at)
        start_local = start_utc.astimezone(tz)
        end_local = end_utc.astimezone(tz)
        code = activity_type.code
        details = entry.details or {}
        memo_clean = (entry.memo or "").strip()

        if code == "sleep":
            clamped_start_utc = max(start_utc, win_start_utc)
            clamped_end_utc = min(end_utc, win_end_utc)
            if clamped_end_utc <= clamped_start_utc:
                continue

            is_night = details.get("sleep_type") in NIGHT_SLEEP_VALUES
            if is_night:
                if win_start_utc <= start_utc < win_end_utc:
                    night_bedtimes.append(start_local)
                if win_start_utc <= end_utc < win_end_utc:
                    night_waketimes.append(end_local)

            extra_sleep_details = extract_extra_details(code, details)
            for segment in split_interval_by_midnight(
                clamped_start_utc.astimezone(tz),
                clamped_end_utc.astimezone(tz),
                is_night=is_night,
                memo=memo_clean,
                name=activity_type.name,
                extra_details=extra_sleep_details,
            ):
                acc = day_map.get(segment.day)
                if acc is None:
                    continue
                if is_night:
                    acc.night_sleep_minutes += segment.duration_minutes
                else:
                    acc.nap_sleep_minutes += segment.duration_minutes
                acc.sleep_segments.append(segment)
            continue

        if start_utc < win_start_utc or start_utc >= win_end_utc:
            continue

        acc = day_map.get(start_local.date())
        if acc is None:
            continue

        if code in MEAL_CODES:
            meal_starts.append(start_local)

        _accumulate_non_sleep(acc, code, details, start_local, end_local)
        acc.entries.append(
            WindowEntry(
                code=code,
                name=activity_type.name,
                start_local=start_local,
                end_local=end_local,
                details=details,
                memo=memo_clean,
                entry_id=entry.id,
                activity_type_id=activity_type.id,
                color=getattr(activity_type, "color", None),
                muscle_group_id=getattr(activity_type, "muscle_group_id", None),
            )
        )

    daily = list(day_map.values())
    totals = WindowMetricsTotals(
        night_sleep_minutes=sum(d.night_sleep_minutes for d in daily),
        nap_sleep_minutes=sum(d.nap_sleep_minutes for d in daily),
        formula_ml=sum(d.formula_ml for d in daily),
        formula_count=sum(d.formula_count for d in daily),
        breastfeeding_count=sum(d.breastfeeding_count for d in daily),
        breastfeeding_minutes=sum(d.breastfeeding_minutes for d in daily),
        baby_food_count=sum(d.baby_food_count for d in daily),
        diaper_pee_count=sum(d.diaper_pee_count for d in daily),
        diaper_poop_count=sum(d.diaper_poop_count for d in daily),
        diaper_mixed_count=sum(d.diaper_mixed_count for d in daily),
    )

    return WindowAggregationResult(
        start_date=start_date,
        end_date=end_date,
        daily=daily,
        totals=totals,
        night_bedtimes=night_bedtimes,
        night_waketimes=night_waketimes,
        meal_starts=meal_starts,
    )


def aggregate_date_range_metrics(
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    start_date: date,
    end_date: date,
    tz: tzinfo,
) -> WindowAggregationResult:
    """Validate [start_date, end_date] and aggregate Entries over local calendar dates."""
    window_start_local, window_end_local = _local_window_for_dates(start_date, end_date, tz)
    return aggregate_window_metrics(rows, window_start_local, window_end_local)
