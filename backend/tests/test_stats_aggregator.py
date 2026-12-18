from datetime import UTC, date, datetime

import pytest
from fastapi import HTTPException

from app.models import ActivityType, Entry
from app.stats.aggregator import (
    MAX_WINDOW_DAYS,
    aggregate_date_range_metrics,
    aggregate_window_metrics,
    resolve_tz,
    utc_window_for_local_dates,
    validate_date_range,
)


def _make_row(
    code: str,
    started_iso: str,
    ended_iso: str | None = None,
    details: dict | None = None,
    *,
    name: str | None = None,
    deleted: bool = False,
    memo: str | None = None,
) -> tuple[Entry, ActivityType]:
    at = ActivityType(
        category="babycare",
        code=code,
        name=name or code,
        source_type="builtin",
        supports_timer=code in {"sleep", "breastfeeding"},
    )
    entry = Entry(
        tracker_id=1,
        activity_type_id=1,
        started_at=datetime.fromisoformat(started_iso),
        ended_at=datetime.fromisoformat(ended_iso) if ended_iso is not None else None,
        details=details or {},
        memo=memo,
        deleted_at=datetime(2026, 12, 16, 0, 0, tzinfo=UTC) if deleted else None,
    )
    return entry, at


def test_validate_date_range_rejects_inverted_and_over_90_days_with_value_error() -> None:
    assert MAX_WINDOW_DAYS == 90

    # Valid boundaries: 1 day and exactly 90 days inclusive
    validate_date_range(date(2026, 12, 1), date(2026, 12, 1))
    validate_date_range(date(2026, 1, 1), date(2026, 3, 31))  # 31 + 28 + 31 = 90 days

    with pytest.raises(ValueError, match="start_date") as exc_inverted:
        validate_date_range(date(2026, 12, 10), date(2026, 12, 9))
    assert not isinstance(exc_inverted.value, HTTPException)

    with pytest.raises(ValueError, match="90") as exc_over:
        validate_date_range(date(2026, 1, 1), date(2026, 4, 1))  # 91 days
    assert not isinstance(exc_over.value, HTTPException)


def test_resolve_tz_and_utc_window_raise_value_error_on_invalid_input() -> None:
    with pytest.raises(ValueError, match="time_zone"):
        resolve_tz(540, "")

    with pytest.raises(ValueError, match="time_zone"):
        resolve_tz(540, "Mars/Olympus_Mons")

    tz = resolve_tz(540, "Asia/Seoul")
    start_utc, end_utc = utc_window_for_local_dates(date(2026, 12, 15), date(2026, 12, 15), tz)
    assert start_utc.isoformat() == "2026-12-14T15:00:00+00:00"
    assert end_utc.isoformat() == "2026-12-15T15:00:00+00:00"


def test_aggregate_10_metrics_and_half_open_window_filtering() -> None:
    tz = resolve_tz(540)
    rows = [
        # Included at exact window start (2026-12-16 00:00 KST)
        _make_row("formula", "2026-12-16T00:00:00+09:00", "2026-12-16T00:00:00+09:00", {"amount_ml": 120}),
        _make_row("formula", "2026-12-16T12:00:00+09:00", "2026-12-16T12:00:00+09:00", {"amount_ml": 160}),
        _make_row("breastfeeding", "2026-12-16T08:00:00+09:00", "2026-12-16T08:18:00+09:00", {"side": "좌"}),
        _make_row("baby_food", "2026-12-16T10:30:00+09:00", "2026-12-16T10:30:00+09:00", {"menu": "미음"}),
        _make_row("sleep", "2026-12-16T13:00:00+09:00", "2026-12-16T14:25:00+09:00", {"sleep_type": "낮잠"}),
        _make_row("sleep", "2026-12-16T21:00:00+09:00", "2026-12-16T23:30:00+09:00", {"sleep_type": "밤잠"}),
        _make_row("diaper", "2026-12-16T07:00:00+09:00", "2026-12-16T07:00:00+09:00", {"diaper_type": "소변"}),
        _make_row("diaper", "2026-12-16T09:00:00+09:00", "2026-12-16T09:00:00+09:00", {"diaper_type": "대변"}),
        _make_row("diaper", "2026-12-16T15:00:00+09:00", "2026-12-16T15:00:00+09:00", {"diaper_type": "혼합"}),
        # Excluded: active timer (ended_at is None)
        _make_row("breastfeeding", "2026-12-16T16:00:00+09:00", None, {"side": "우"}),
        # Excluded: soft-deleted
        _make_row("formula", "2026-12-16T17:00:00+09:00", "2026-12-16T17:00:00+09:00", {"amount_ml": 200}, deleted=True),
        # Excluded: at exact window end (2026-12-17 00:00 KST, half-open)
        _make_row("formula", "2026-12-17T00:00:00+09:00", "2026-12-17T00:00:00+09:00", {"amount_ml": 999}),
    ]

    result = aggregate_date_range_metrics(rows, date(2026, 12, 16), date(2026, 12, 16), tz)
    assert result.totals.formula_ml == 280
    assert result.totals.formula_count == 2
    assert result.totals.breastfeeding_count == 1
    assert result.totals.breastfeeding_minutes == 18
    assert result.totals.baby_food_count == 1
    assert result.totals.night_sleep_minutes == 150
    assert result.totals.nap_sleep_minutes == 85
    assert result.totals.diaper_pee_count == 1
    assert result.totals.diaper_poop_count == 1
    assert result.totals.diaper_mixed_count == 1
    assert len(result.daily) == 1
    assert result.daily[0].day == date(2026, 12, 16)
    assert len(result.meal_starts) == 4


def test_sleep_midnight_split_and_window_clamping() -> None:
    rows = [
        # Partially before window start (11:00): 09:00 ~ 12:30 -> clamped to 11:00 ~ 12:30 (90m)
        _make_row("sleep", "2026-12-16T09:00:00+09:00", "2026-12-16T12:30:00+09:00", {"sleep_type": "낮잠"}),
        # Spans midnight inside window: 21:30 ~ 06:30 -> 150m on 12-16, 390m on 12-17
        _make_row("sleep", "2026-12-16T21:30:00+09:00", "2026-12-17T06:30:00+09:00", {"sleep_type": "밤잠"}),
        # Partially after window end (11:00): 10:00 ~ 12:00 -> clamped to 10:00 ~ 11:00 (60m)
        _make_row("sleep", "2026-12-17T10:00:00+09:00", "2026-12-17T12:00:00+09:00", {"sleep_type": "낮잠"}),
        # Completely outside window
        _make_row("sleep", "2026-12-16T06:00:00+09:00", "2026-12-16T08:00:00+09:00", {"sleep_type": "낮잠"}),
    ]

    win_start = datetime.fromisoformat("2026-12-16T11:00:00+09:00")
    win_end = datetime.fromisoformat("2026-12-17T11:00:00+09:00")
    result = aggregate_window_metrics(rows, win_start, win_end)

    by_day = {d.day: d for d in result.daily}
    assert by_day[date(2026, 12, 16)].nap_sleep_minutes == 90
    assert by_day[date(2026, 12, 16)].night_sleep_minutes == 150
    assert by_day[date(2026, 12, 17)].night_sleep_minutes == 390
    assert by_day[date(2026, 12, 17)].nap_sleep_minutes == 60
    assert result.totals.night_sleep_minutes == 540
    assert result.totals.nap_sleep_minutes == 150

    seg_16 = by_day[date(2026, 12, 16)].sleep_segments
    assert [(s.start_minute, s.end_minute, s.duration_minutes) for s in seg_16] == [
        (11 * 60, 12 * 60 + 30, 90),
        (21 * 60 + 30, 1440, 150),
    ]
    seg_17 = by_day[date(2026, 12, 17)].sleep_segments
    assert [(s.start_minute, s.end_minute, s.duration_minutes) for s in seg_17] == [
        (0, 6 * 60 + 30, 390),
        (10 * 60, 11 * 60, 60),
    ]


def test_dst_spring_forward_and_fall_back_sleep_durations() -> None:
    tz = resolve_tz(0, "America/New_York")

    # Spring forward: 2026-03-08 02:00 jumps to 03:00 (23h day)
    # 2026-03-07 22:00 EST (-05:00) ~ 2026-03-08 06:30 EDT (-04:00) = 450m total (120m + 330m)
    spring_rows = [
        _make_row("sleep", "2026-03-07T22:00:00-05:00", "2026-03-08T06:30:00-04:00", {"sleep_type": "밤잠"}),
    ]
    spring_res = aggregate_date_range_metrics(spring_rows, date(2026, 3, 7), date(2026, 3, 8), tz)
    spring_by_day = {d.day: d for d in spring_res.daily}
    assert spring_by_day[date(2026, 3, 7)].night_sleep_minutes == 120
    assert spring_by_day[date(2026, 3, 8)].night_sleep_minutes == 330
    assert spring_res.totals.night_sleep_minutes == 450

    # Fall back: 2026-11-01 02:00 repeats as 01:00 (25h day)
    # 2026-10-31 22:00 EDT (-04:00) ~ 2026-11-01 06:30 EST (-05:00) = 570m total (120m + 450m)
    fall_rows = [
        _make_row("sleep", "2026-10-31T22:00:00-04:00", "2026-11-01T06:30:00-05:00", {"sleep_type": "밤잠"}),
    ]
    fall_res = aggregate_date_range_metrics(fall_rows, date(2026, 10, 31), date(2026, 11, 1), tz)
    fall_by_day = {d.day: d for d in fall_res.daily}
    assert fall_by_day[date(2026, 10, 31)].night_sleep_minutes == 120
    assert fall_by_day[date(2026, 11, 1)].night_sleep_minutes == 450
    assert fall_res.totals.night_sleep_minutes == 570


