from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from typing import Any

from app.activity_types import ResolvedActivityType, extract_extra_details
from app.models import ActivityType, Entry, WorkoutMuscleGroup, ensure_utc
from app.stats.aggregator import (
    NIGHT_SLEEP_VALUES,
    SleepSegment,
    WindowAggregationResult,
    WindowEntry,
    aggregate_window_metrics,
    elapsed_minutes,
    split_interval_by_midnight,
    validate_date_range,
)
from app.stats.diet import (
    DietAlcoholSummary,
    extract_optional_calories,
    format_detail_text,
    summarize_alcohol_anchor,
    summarize_diet_window,
)
from app.stats.general import summarize_general_window
from app.stats.schemas import AiCopyPreset
from app.stats.workout import (
    extract_positive_seconds,
    extract_sets_and_reps,
    extract_workout_duration_seconds,
    is_benchmark_entry,
    parse_benchmark_reading,
    summarize_workout_window,
    to_non_negative_float,
    to_non_negative_int,
)


@dataclass(frozen=True)
class AiCopyWindow:
    """Resolved local time window and display bounds for AI copy generation."""

    start_local: datetime
    end_local: datetime
    start_label: str
    end_label: str


@dataclass(frozen=True)
class ActiveTimerCopySection:
    """Pre-formatted Active Timer summary lines and per-day timeline bullets."""

    summary_lines: list[str]
    bullets_by_day: dict[date, list[tuple[int, str]]]


_EMPTY_ACTIVE_SECTION = ActiveTimerCopySection(summary_lines=[], bullets_by_day={})


def format_duration_ko(minutes: int) -> str:
    """Format non-negative minutes as Korean duration string (e.g. '1시간 20분')."""
    safe = max(0, minutes)
    hours, mins = divmod(safe, 60)
    if hours > 0 and mins > 0:
        return f"{hours}시간 {mins}분"
    if hours > 0:
        return f"{hours}시간"
    return f"{mins}분"


def format_duration_seconds_ko(seconds: int) -> str:
    """Format non-negative seconds as Korean duration string (e.g. '30초', '1분', '1분 30초')."""
    safe = max(0, seconds)
    if safe < 60:
        return f"{safe}초"
    mins, rem = divmod(safe, 60)
    if rem == 0:
        return f"{mins}분"
    return f"{mins}분 {rem}초"


_WORKOUT_SIDE_LABELS: dict[str, str] = {"좌": "좌측", "우": "우측"}


def _format_workout_side(raw: Any) -> str | None:
    if isinstance(raw, str):
        return _WORKOUT_SIDE_LABELS.get(raw)
    return None


def format_subject_age_suffix(birth_date: date | None, ref_date: date) -> str:
    """Return ' (생후 N일 / M개월)' when birth_date is available, else empty string."""
    if birth_date is None:
        return ""
    days_old = max(0, (ref_date - birth_date).days)
    months_old = (ref_date.year - birth_date.year) * 12 + (ref_date.month - birth_date.month)
    if ref_date.day < birth_date.day:
        months_old -= 1
    months_old = max(0, months_old)
    return f" (생후 {days_old}일 / {months_old}개월)"


def resolve_ai_copy_window(
    preset: AiCopyPreset,
    start_date: date | None,
    end_date: date | None,
    tz: tzinfo,
    now_iso: datetime | None = None,
) -> AiCopyWindow:
    """Resolve local [start, end) window and display strings for the requested AI copy preset."""
    now_local = ensure_utc(now_iso or datetime.now(UTC)).astimezone(tz)

    if preset == "custom":
        if start_date is None or end_date is None:
            raise ValueError("start_date and end_date are required for custom preset")
        validate_date_range(start_date, end_date)
        win_start = datetime.combine(start_date, time.min, tzinfo=tz)
        win_end = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=tz)
        return AiCopyWindow(
            start_local=win_start,
            end_local=win_end,
            start_label=win_start.strftime("%Y-%m-%d %H:%M"),
            end_label=f"{end_date.isoformat()} 23:59",
        )

    if preset == "today":
        win_start = datetime.combine(now_local.date(), time.min, tzinfo=tz)
    elif preset == "last_24h":
        win_start = (now_local.astimezone(UTC) - timedelta(hours=24)).astimezone(tz)
    elif preset == "last_3d":
        win_start = datetime.combine(now_local.date() - timedelta(days=2), time.min, tzinfo=tz)
    else:  # last_7d
        win_start = datetime.combine(now_local.date() - timedelta(days=6), time.min, tzinfo=tz)

    return AiCopyWindow(
        start_local=win_start,
        end_local=now_local,
        start_label=win_start.strftime("%Y-%m-%d %H:%M"),
        end_label=now_local.strftime("%Y-%m-%d %H:%M"),
    )


def _format_hhmm(minute_of_day: int) -> str:
    hours, mins = divmod(minute_of_day, 60)
    return f"{hours:02d}:{mins:02d}"


def _format_custom_details(details: dict) -> str:
    return ", ".join(str(v) for v in details.values() if v is not None and v != "")


def _extract_extra_detail_values(code: str, details: dict[str, Any]) -> list[str]:
    return [str(val) for val in extract_extra_details(code, details).values()]


def _format_formula_bullet(entry: WindowEntry) -> str:
    amount = int(entry.details.get("amount_ml") or 0)
    start_str = entry.start_local.strftime("%H:%M")
    base = f"{start_str} {entry.name} {amount}ml" if amount else f"{start_str} {entry.name}"
    extras = _extract_extra_detail_values(entry.code, entry.details)
    return f"{base} ({', '.join(extras)})" if extras else base


def _format_breastfeeding_bullet(entry: WindowEntry) -> str:
    duration_min = elapsed_minutes(entry.start_local, entry.end_local)
    side = entry.details.get("side")
    meta = [str(side)] if side else []
    start_str = entry.start_local.strftime("%H:%M")
    if duration_min > 0:
        meta.append(format_duration_ko(duration_min))
        time_part = f"{start_str} ~ {entry.end_local.strftime('%H:%M')}"
    else:
        time_part = start_str
    meta.extend(_extract_extra_detail_values(entry.code, entry.details))
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{time_part} {entry.name}{suffix}"


def _format_baby_food_bullet(entry: WindowEntry) -> str:
    meta: list[str] = []
    if entry.details.get("menu"):
        meta.append(str(entry.details["menu"]))
    if entry.details.get("amount_g"):
        meta.append(f"{int(entry.details['amount_g'])}g")
    meta.extend(_extract_extra_detail_values(entry.code, entry.details))
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{entry.start_local.strftime('%H:%M')} {entry.name}{suffix}"


def _format_subtype_bullet(entry: WindowEntry, detail_key: str) -> str:
    subtype = entry.details.get(detail_key)
    meta = [str(subtype)] if subtype else []
    meta.extend(_extract_extra_detail_values(entry.code, entry.details))
    start_str = entry.start_local.strftime("%H:%M")
    return f"{start_str} {entry.name} ({', '.join(meta)})" if meta else f"{start_str} {entry.name}"


def _format_diaper_bullet(entry: WindowEntry) -> str:
    return _format_subtype_bullet(entry, "diaper_type")


def _format_bath_bullet(entry: WindowEntry) -> str:
    return _format_subtype_bullet(entry, "bath_type")


_NON_SLEEP_FORMATTERS: dict[str, Callable[[WindowEntry], str]] = {
    "formula": _format_formula_bullet,
    "breastfeeding": _format_breastfeeding_bullet,
    "baby_food": _format_baby_food_bullet,
    "diaper": _format_diaper_bullet,
    "bath": _format_bath_bullet,
}


def _format_generic_bullet(entry: WindowEntry) -> str:
    start_str = entry.start_local.strftime("%H:%M")
    duration_min = elapsed_minutes(entry.start_local, entry.end_local)
    detail_text = _format_custom_details(entry.details)
    if duration_min > 0:
        meta = [format_duration_ko(duration_min)]
        if detail_text:
            meta.append(detail_text)
        return (
            f"{start_str} ~ {entry.end_local.strftime('%H:%M')} {entry.name} ({', '.join(meta)})"
        )
    suffix = f" ({detail_text})" if detail_text else ""
    return f"{start_str} {entry.name}{suffix}"


def _format_total_sleep_summary_line(
    total_sleep_minutes: int,
    night_sleep_minutes: int,
    nap_sleep_minutes: int,
) -> str:
    return (
        f"- 총 수면시간: {format_duration_ko(total_sleep_minutes)} "
        f"(밤잠 {format_duration_ko(night_sleep_minutes)} / "
        f"낮잠 {format_duration_ko(nap_sleep_minutes)})"
    )


def _build_babycare_summary_lines(agg: WindowAggregationResult) -> list[str]:
    totals = agg.totals
    total_sleep = totals.night_sleep_minutes + totals.nap_sleep_minutes
    total_diaper = (
        totals.diaper_pee_count + totals.diaper_poop_count + totals.diaper_mixed_count
    )
    return [
        (
            f"- 총 분유량: {totals.formula_ml}ml ({totals.formula_count}회) | "
            f"모유수유: {totals.breastfeeding_count}회 "
            f"({format_duration_ko(totals.breastfeeding_minutes)}) | "
            f"이유식: {totals.baby_food_count}회"
        ),
        _format_total_sleep_summary_line(
            total_sleep,
            totals.night_sleep_minutes,
            totals.nap_sleep_minutes,
        ),
        (
            f"- 기저귀: 총 {total_diaper}회 "
            f"(소변 {totals.diaper_pee_count}, "
            f"대변 {totals.diaper_poop_count}, "
            f"혼합 {totals.diaper_mixed_count})"
        ),
    ]


def _build_generic_summary_lines(agg: WindowAggregationResult) -> list[str]:
    total_count = 0
    activity_totals: dict[tuple[str, str], list[int]] = {}
    for day_metrics in agg.daily:
        for entry in day_metrics.entries:
            total_count += 1
            duration_min = elapsed_minutes(entry.start_local, entry.end_local)
            bucket = activity_totals.setdefault((entry.code, entry.name), [0, 0])
            bucket[0] += 1
            bucket[1] += duration_min

    summary_lines = [f"- 총 기록: {total_count}건"]
    for (_code, name), (count, total_minutes) in activity_totals.items():
        if total_minutes >= 1:
            summary_lines.append(f"- {name}: {count}회 (총 {format_duration_ko(total_minutes)})")
        else:
            summary_lines.append(f"- {name}: {count}회")
    return summary_lines


def _format_number_clean(val: float) -> str:
    if float(val).is_integer():
        return f"{int(val):,}"
    return f"{val:,.1f}"


def _format_workout_set(item: object) -> str | None:
    if not isinstance(item, dict):
        return None
    reps = to_non_negative_int(item.get("reps"))
    if reps <= 0:
        return None
    weight = to_non_negative_float(item.get("weight_kg"))
    if weight > 0:
        return f"{_format_number_clean(weight)}kg×{reps}회"
    return f"맨몸×{reps}회"


def _format_entry_time_part(entry: WindowEntry) -> tuple[str, int]:
    start_str = entry.start_local.strftime("%H:%M")
    duration_min = elapsed_minutes(entry.start_local, entry.end_local)
    time_part = f"{start_str} ~ {entry.end_local.strftime('%H:%M')}" if duration_min > 0 else start_str
    return time_part, duration_min


def _extract_formatted_sets(details: dict[str, Any]) -> tuple[int, float, list[str]]:
    set_count, _total_reps, volume_kg = extract_sets_and_reps(details)
    raw_sets = details.get("sets") if isinstance(details.get("sets"), list) else []
    set_strs = [s for s in (_format_workout_set(item) for item in raw_sets) if s is not None]
    return set_count, volume_kg, set_strs


def _format_benchmark_title_and_meta(
    code: str,
    name: str,
    details: dict[str, Any],
    initial_meta: list[str] | None = None,
) -> tuple[str, list[str]]:
    ex_name = str(details.get("exercise_name") or "").strip()
    if ex_name:
        title = f"{name} — {ex_name}"
    elif code != "benchmark":
        title = f"{name} — 기록 측정"
    else:
        title = name
    meta = list(initial_meta or [])
    reading = parse_benchmark_reading(code, name, details)
    if reading is not None:
        meta.append(f"{_format_number_clean(reading.value)}{reading.unit}")
    if code == "benchmark":
        meta.extend(_extract_extra_detail_values(code, details))
    return title, meta


def _format_activity_name_with_muscle_group(
    name: str,
    muscle_group_id: int | None,
    mg_names: dict[int, str],
) -> str:
    if muscle_group_id is not None and muscle_group_id in mg_names:
        return f"{name} [{mg_names[muscle_group_id]}]"
    return name


def _format_benchmark_bullet(
    entry: WindowEntry,
    mg_names: dict[int, str] | None = None,
) -> str:
    time_part, _ = _format_entry_time_part(entry)
    display_name = _format_activity_name_with_muscle_group(
        entry.name, entry.muscle_group_id, mg_names or {}
    )
    title, meta = _format_benchmark_title_and_meta(entry.code, display_name, entry.details)
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{time_part} {title}{suffix}"


def _format_workout_body(
    time_part: str,
    code: str,
    name: str,
    details: dict[str, Any],
    initial_meta: list[str],
) -> str:
    if is_benchmark_entry(code, details):
        title, meta = _format_benchmark_title_and_meta(code, name, details, initial_meta)
        suffix = f" ({', '.join(meta)})" if meta else ""
        return f"{time_part} {title}{suffix}"

    set_count, volume_kg, set_strs = _extract_formatted_sets(details)
    meta = list(initial_meta)
    duration_seconds = extract_positive_seconds(details.get("duration_seconds"))
    if duration_seconds is not None:
        meta.append(format_duration_seconds_ko(duration_seconds))
    if set_strs:
        meta.append(f"{set_count}세트")
        if volume_kg > 0:
            meta.append(f"총 {_format_number_clean(volume_kg)}kg")
    elif not isinstance(details.get("reps"), bool) and isinstance(
        details.get("reps"), (int, float)
    ):
        reps = to_non_negative_int(details.get("reps"))
        if reps > 0:
            meta.append(f"{reps}회")

    for key, value in details.items():
        if key in ("sets", "reps", "is_benchmark", "metric_value", "unit", "duration_seconds"):
            continue
        if key == "side":
            side_label = _format_workout_side(value)
            if side_label is not None:
                meta.append(side_label)
            continue
        if value is not None and value != "":
            meta.append(str(value))

    suffix = f" ({', '.join(meta)})" if meta else ""
    sets_detail = f": {', '.join(set_strs)}" if set_strs else ""
    return f"{time_part} {name}{suffix}{sets_detail}"


def _format_custom_workout_bullet(
    entry: WindowEntry,
    mg_names: dict[int, str] | None = None,
) -> str:
    time_part, duration_min = _format_entry_time_part(entry)
    has_manual_seconds = extract_positive_seconds(entry.details.get("duration_seconds")) is not None
    initial_meta = (
        [format_duration_ko(duration_min)]
        if duration_min > 0 and not has_manual_seconds
        else []
    )
    display_name = _format_activity_name_with_muscle_group(
        entry.name, entry.muscle_group_id, mg_names or {}
    )
    return _format_workout_body(
        time_part, entry.code, display_name, entry.details, initial_meta
    )


_WORKOUT_BULLET_FORMATTERS: dict[str, Callable[[WindowEntry], str]] = {
    "benchmark": _format_benchmark_bullet,
}


def _format_bullet_with_meta(entry: WindowEntry, meta: list[str]) -> str:
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{entry.start_local.strftime('%H:%M')} {entry.name}{suffix}"


def _build_diet_meta(
    code: str,
    details: dict[str, Any],
    initial_meta: list[str] | None = None,
) -> list[str]:
    meta = list(initial_meta or [])
    for key in ("meal_type", "menu", "drink_type", "amount"):
        val = details.get(key)
        if val:
            formatted = format_detail_text(val)
            if formatted:
                meta.append(formatted)
    cal = extract_optional_calories(details)
    if cal is not None:
        meta.append(f"{cal}kcal")
    meta.extend(_extract_extra_detail_values(code, details))
    return meta


def _format_diet_meal_bullet(entry: WindowEntry) -> str:
    return _format_bullet_with_meta(entry, _build_diet_meta(entry.code, entry.details))


def _format_diet_snack_bullet(entry: WindowEntry) -> str:
    return _format_bullet_with_meta(entry, _build_diet_meta(entry.code, entry.details))


def _format_diet_alcohol_bullet(entry: WindowEntry) -> str:
    return _format_bullet_with_meta(entry, _build_diet_meta(entry.code, entry.details))


_DIET_BULLET_FORMATTERS: dict[str, Callable[[WindowEntry], str]] = {
    "meal": _format_diet_meal_bullet,
    "snack": _format_diet_snack_bullet,
    "alcohol": _format_diet_alcohol_bullet,
}


def _build_active_timer_summary_lines(
    active_rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    tz: tzinfo,
    effective_end_local: datetime,
    mg_names: dict[int, str] | None = None,
    category: str = "babycare",
) -> list[str]:
    summary_lines: list[str] = []
    resolved_mg_names = mg_names or {}
    for entry, activity_type in active_rows:
        start_local = ensure_utc(entry.started_at).astimezone(tz)
        duration_min = elapsed_minutes(start_local, effective_end_local)
        details = entry.details or {}
        meta: list[str] = []
        if activity_type.code == "sleep":
            meta.append("밤잠" if details.get("sleep_type") in NIGHT_SLEEP_VALUES else "낮잠")
        elif activity_type.code == "breastfeeding" and details.get("side"):
            meta.append(str(details["side"]))
        elif category == "workout":
            side_label = _format_workout_side(details.get("side"))
            if side_label is not None:
                meta.append(side_label)
        meta.extend([f"{start_local.strftime('%H:%M')}~", f"{format_duration_ko(duration_min)} 경과"])
        display_name = _format_activity_name_with_muscle_group(
            activity_type.name,
            getattr(activity_type, "muscle_group_id", None),
            resolved_mg_names,
        )
        summary_lines.append(f"- 진행 중: {display_name} ({', '.join(meta)})")
    return summary_lines


def _format_active_non_sleep_bullet(
    entry: Entry,
    activity_type: ActivityType | ResolvedActivityType,
    start_local: datetime,
    duration_min: int,
    category: str,
    mg_names: dict[int, str] | None = None,
) -> str:
    details = entry.details or {}
    code = activity_type.code
    time_part = f"{start_local.strftime('%H:%M')} ~ 진행 중"
    elapsed_str = f"{format_duration_ko(duration_min)} 경과"

    if category == "workout":
        display_name = _format_activity_name_with_muscle_group(
            activity_type.name,
            getattr(activity_type, "muscle_group_id", None),
            mg_names or {},
        )
        return _format_workout_body(
            time_part, code, display_name, details, [elapsed_str]
        )

    if category == "diet":
        meta = _build_diet_meta(code, details, [elapsed_str])
        return f"{time_part} {activity_type.name} ({', '.join(meta)})"

    if category == "babycare":
        meta = []
        if code == "breastfeeding" and details.get("side"):
            meta.append(str(details["side"]))
        meta.append(elapsed_str)
        meta.extend(_extract_extra_detail_values(code, details))
        return f"{time_part} {activity_type.name} ({', '.join(meta)})"

    detail_text = _format_custom_details(details)
    meta = [elapsed_str]
    if detail_text:
        meta.append(detail_text)
    return f"{time_part} {activity_type.name} ({', '.join(meta)})"


def _format_sleep_segment_bullet(seg: SleepSegment, *, is_ongoing: bool = False) -> str:
    sleep_label = "밤잠" if seg.is_night else "낮잠"
    dur_str = (
        f"{format_duration_ko(seg.duration_minutes)} 경과"
        if is_ongoing
        else format_duration_ko(seg.duration_minutes)
    )
    sleep_meta = [sleep_label, dur_str]
    extra_text = _format_custom_details(seg.extra_details) if seg.extra_details else ""
    if extra_text:
        sleep_meta.append(extra_text)
    end_label = "진행 중" if is_ongoing else _format_hhmm(seg.end_minute)
    line = (
        f"- {_format_hhmm(seg.start_minute)} ~ {end_label} "
        f"{seg.name} ({', '.join(sleep_meta)})"
    )
    return f"{line} — {seg.memo}" if seg.memo else line


def _build_active_timer_daily_bullets(
    active_rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    window: AiCopyWindow,
    effective_end_local: datetime,
    now_utc: datetime,
    category: str,
    mg_names: dict[int, str] | None = None,
) -> dict[date, list[tuple[int, str]]]:
    tz = window.start_local.tzinfo
    win_start_utc = window.start_local.astimezone(UTC)
    effective_end_utc = effective_end_local.astimezone(UTC)
    if effective_end_utc <= win_start_utc:
        return {}

    bullets_by_day: dict[date, list[tuple[int, str]]] = {}
    is_still_running_at_end = effective_end_utc == now_utc

    for entry, activity_type in active_rows:
        start_utc = ensure_utc(entry.started_at)
        if start_utc >= effective_end_utc:
            continue
        start_local = start_utc.astimezone(tz)
        code = activity_type.code
        details = entry.details or {}
        memo_clean = (entry.memo or "").strip()

        if code == "sleep":
            clamped_start_utc = max(start_utc, win_start_utc)
            is_night = details.get("sleep_type") in NIGHT_SLEEP_VALUES
            extra_sleep_details = extract_extra_details(code, details)
            segments = split_interval_by_midnight(
                clamped_start_utc.astimezone(tz),
                effective_end_local,
                is_night=is_night,
                memo=memo_clean,
                name=activity_type.name,
                extra_details=extra_sleep_details,
            )
            if not segments and start_utc >= win_start_utc:
                start_min = start_local.hour * 60 + start_local.minute
                segments = [
                    SleepSegment(
                        day=start_local.date(),
                        start_minute=start_min,
                        end_minute=start_min,
                        duration_minutes=0,
                        is_night=is_night,
                        memo=memo_clean,
                        name=activity_type.name,
                        extra_details=extra_sleep_details,
                    )
                ]
            for idx, seg in enumerate(segments):
                is_ongoing = is_still_running_at_end and (idx == len(segments) - 1)
                line = _format_sleep_segment_bullet(seg, is_ongoing=is_ongoing)
                bullets_by_day.setdefault(seg.day, []).append((seg.start_minute, line))
            continue

        if start_utc < win_start_utc:
            continue

        duration_min = elapsed_minutes(start_local, effective_end_local)
        body = _format_active_non_sleep_bullet(
            entry, activity_type, start_local, duration_min, category, mg_names=mg_names
        )
        bullet = f"- {body} — {memo_clean}" if memo_clean else f"- {body}"
        start_min = start_local.hour * 60 + start_local.minute
        bullets_by_day.setdefault(start_local.date(), []).append((start_min, bullet))

    return bullets_by_day


def _append_chronological_entry_bullets(
    lines: list[str],
    agg: WindowAggregationResult,
    formatters: dict[str, Callable[[WindowEntry], str]],
    empty_message: str,
    default_formatter: Callable[[WindowEntry], str] = _format_generic_bullet,
    active_bullets_by_day: dict[date, list[tuple[int, str]]] | None = None,
    *,
    include_sleep_segments: bool = False,
) -> None:
    has_bullets = False
    for day_metrics in agg.daily:
        day_bullets = list((active_bullets_by_day or {}).get(day_metrics.day, []))
        if include_sleep_segments:
            for seg in day_metrics.sleep_segments:
                day_bullets.append((seg.start_minute, _format_sleep_segment_bullet(seg)))
        for entry in day_metrics.entries:
            formatter = formatters.get(entry.code, default_formatter)
            body = formatter(entry)
            bullet = f"- {body} — {entry.memo}" if entry.memo else f"- {body}"
            start_min = entry.start_local.hour * 60 + entry.start_local.minute
            day_bullets.append((start_min, bullet))
        if not day_bullets:
            continue
        has_bullets = True
        lines.extend(["", f"## {day_metrics.day.isoformat()}"])
        for _, bullet in sorted(day_bullets, key=lambda item: item[0]):
            lines.append(bullet)

    if not has_bullets:
        lines.extend(["", empty_message])


def _build_general_ai_copy_markdown(
    tracker_name: str,
    agg: WindowAggregationResult,
    window: AiCopyWindow,
    active_section: ActiveTimerCopySection = _EMPTY_ACTIVE_SECTION,
) -> str:
    payload = summarize_general_window(agg)
    kpi = payload.kpi
    header_parts = [f"총 기록: {kpi.total_entries}건", f"활동 일수: {kpi.active_days}일"]
    if kpi.total_duration_minutes > 0:
        header_parts.append(f"총 소요 시간: {format_duration_ko(kpi.total_duration_minutes)}")

    summary_lines = [f"- {' · '.join(header_parts)}"]
    for item in payload.by_activity_type:
        if item.total_duration_minutes >= 1:
            summary_lines.append(
                f"- {item.name}: {item.count}회 (총 {format_duration_ko(item.total_duration_minutes)})"
            )
        else:
            summary_lines.append(f"- {item.name}: {item.count}회")
    summary_lines.extend(active_section.summary_lines)

    lines = [
        f"# {tracker_name} 기록",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        *summary_lines,
    ]
    _append_chronological_entry_bullets(
        lines,
        agg,
        {},
        "- 기록된 내용이 없습니다.",
        active_bullets_by_day=active_section.bullets_by_day,
    )
    return "\n".join(lines)


def _build_workout_ai_copy_markdown(
    tracker_name: str,
    agg: WindowAggregationResult,
    window: AiCopyWindow,
    active_section: ActiveTimerCopySection = _EMPTY_ACTIVE_SECTION,
    muscle_groups: Sequence[WorkoutMuscleGroup] = (),
) -> str:
    payload = summarize_workout_window(agg, muscle_groups=muscle_groups)
    kpi = payload.kpi
    mg_names = {g.id: g.name for g in muscle_groups}
    act_mg_name: dict[int, str] = {}
    act_duration_seconds: dict[int, float] = {}
    act_has_manual_seconds: set[int] = set()
    for day in agg.daily:
        for entry in day.entries:
            if entry.muscle_group_id is not None and entry.muscle_group_id in mg_names:
                act_mg_name[entry.activity_type_id] = mg_names[entry.muscle_group_id]
            act_duration_seconds[entry.activity_type_id] = (
                act_duration_seconds.get(entry.activity_type_id, 0.0)
                + extract_workout_duration_seconds(
                    entry.details, entry.start_local, entry.end_local
                )
            )
            if extract_positive_seconds(entry.details.get("duration_seconds")) is not None:
                act_has_manual_seconds.add(entry.activity_type_id)

    summary_lines = [
        f"- 운동 일수: {kpi.active_days}일 (주 {kpi.weekly_frequency}회)",
        f"- 총 기록: {kpi.total_workouts}건",
    ]
    if payload.by_muscle_group:
        mg_parts: list[str] = []
        for mg in payload.by_muscle_group:
            mg_text = f"{mg.name} {mg.total_sets}세트"
            if mg.total_volume_kg > 0:
                mg_text = f"{mg_text} (총 {_format_number_clean(mg.total_volume_kg)}kg)"
            mg_parts.append(mg_text)
        summary_lines.append(f"- 부위별 세트: {', '.join(mg_parts)}")

    for item in payload.by_activity_type:
        parts = [f"{item.count}회"]
        if item.total_sets > 0:
            parts.append(f"{item.total_sets}세트")
        if item.total_volume_kg > 0:
            parts.append(f"총 {_format_number_clean(item.total_volume_kg)}kg")
        total_secs = act_duration_seconds.get(item.activity_type_id, 0.0)
        if item.activity_type_id in act_has_manual_seconds and total_secs > 0:
            parts.append(format_duration_seconds_ko(round(total_secs)))
        elif item.total_duration_minutes > 0:
            parts.append(format_duration_ko(item.total_duration_minutes))
        mg_tag = f" [{act_mg_name[item.activity_type_id]}]" if item.activity_type_id in act_mg_name else ""
        summary_lines.append(f"- {item.name}{mg_tag}: {' · '.join(parts)}")
    benchmark_count = sum(
        1
        for day in agg.daily
        for entry in day.entries
        if is_benchmark_entry(entry.code, entry.details)
    )
    if benchmark_count > 0:
        summary_lines.append(f"- 기록 측정: {benchmark_count}건")
    summary_lines.extend(active_section.summary_lines)

    lines = [
        f"# {tracker_name} 운동 일지",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        *summary_lines,
    ]
    _append_chronological_entry_bullets(
        lines,
        agg,
        {"benchmark": lambda e: _format_benchmark_bullet(e, mg_names)},
        "- 기록된 운동이 없습니다.",
        default_formatter=lambda e: _format_custom_workout_bullet(e, mg_names),
        active_bullets_by_day=active_section.bullets_by_day,
    )
    return "\n".join(lines)


def _build_diet_ai_copy_markdown(
    tracker_name: str,
    agg: WindowAggregationResult,
    window: AiCopyWindow,
    alcohol_summary: DietAlcoholSummary | None = None,
    active_section: ActiveTimerCopySection = _EMPTY_ACTIVE_SECTION,
) -> str:
    resolved_alcohol = alcohol_summary or summarize_alcohol_anchor(
        [], window.end_local.date(), window.end_local.tzinfo or UTC
    )
    payload = summarize_diet_window(agg, resolved_alcohol)
    kpi = payload.kpi

    summary_lines = [
        f"- 식사·간식: 총 {kpi.total_meals + kpi.total_snacks}건 (식사 {kpi.total_meals}건 · 간식 {kpi.total_snacks}건)",
    ]
    if kpi.calorie_recorded_days > 0 and kpi.avg_recorded_day_calories_kcal is not None:
        summary_lines.append(
            f"- 칼로리: 총 {kpi.total_calories_kcal:,}kcal "
            f"(기록 {kpi.calorie_recorded_days}일 · 일평균 {kpi.avg_recorded_day_calories_kcal:,}kcal)"
        )
    summary_lines.append(
        f"- 음주: 기간 내 {kpi.alcohol_days}일 ({kpi.alcohol_count}건) | "
        f"이번 주 {kpi.this_week_alcohol_days}일 · 이번 달 {kpi.this_month_alcohol_days}일"
    )
    summary_lines.append(
        _format_total_sleep_summary_line(
            kpi.total_sleep_minutes,
            kpi.total_night_sleep_minutes,
            kpi.total_nap_sleep_minutes,
        )
    )
    summary_lines.extend(active_section.summary_lines)

    lines = [
        f"# {tracker_name} 식단/수면 일지",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        *summary_lines,
    ]
    _append_chronological_entry_bullets(
        lines,
        agg,
        _DIET_BULLET_FORMATTERS,
        "- 기록된 식단·수면 내역이 없습니다.",
        active_bullets_by_day=active_section.bullets_by_day,
        include_sleep_segments=True,
    )
    return "\n".join(lines)


_CATEGORY_AI_COPY_BUILDERS: dict[
    str,
    Callable[
        [
            str,
            WindowAggregationResult,
            AiCopyWindow,
            ActiveTimerCopySection,
        ],
        str,
    ],
] = {
    "workout": _build_workout_ai_copy_markdown,
    "general": _build_general_ai_copy_markdown,
}


def build_ai_copy_markdown(
    tracker_name: str,
    birth_date: date | None,
    rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]],
    window: AiCopyWindow,
    category: str = "babycare",
    alcohol_summary: DietAlcoholSummary | None = None,
    active_rows: Sequence[tuple[Entry, ActivityType | ResolvedActivityType]] = (),
    now_utc: datetime | None = None,
    muscle_groups: Sequence[WorkoutMuscleGroup] = (),
) -> str:
    """Build structured Markdown for AI consultation, including overlapping Active Timers."""
    agg = aggregate_window_metrics(rows, window.start_local, window.end_local)
    tz = window.start_local.tzinfo or UTC
    resolved_now_utc = ensure_utc(now_utc) if now_utc is not None else datetime.now(UTC)
    effective_end_utc = min(resolved_now_utc, window.end_local.astimezone(UTC))
    effective_end_local = effective_end_utc.astimezone(tz)
    mg_names = {g.id: g.name for g in muscle_groups}
    active_summary_lines = (
        _build_active_timer_summary_lines(
            active_rows, tz, effective_end_local, mg_names, category=category
        )
        if active_rows and effective_end_utc > window.start_local.astimezone(UTC)
        else []
    )
    active_bullets_by_day = (
        _build_active_timer_daily_bullets(
            active_rows, window, effective_end_local, resolved_now_utc, category, mg_names
        )
        if active_rows
        else {}
    )
    active_section = ActiveTimerCopySection(
        summary_lines=active_summary_lines,
        bullets_by_day=active_bullets_by_day,
    )

    if category == "workout":
        return _build_workout_ai_copy_markdown(
            tracker_name,
            agg,
            window,
            active_section,
            muscle_groups=muscle_groups,
        )

    if category == "diet":
        return _build_diet_ai_copy_markdown(
            tracker_name,
            agg,
            window,
            alcohol_summary,
            active_section,
        )
    category_builder = _CATEGORY_AI_COPY_BUILDERS.get(category)
    if category_builder is not None:
        return category_builder(tracker_name, agg, window, active_section)
    age_suffix = format_subject_age_suffix(birth_date, window.end_local.date())
    summary_lines = (
        _build_babycare_summary_lines(agg)
        if category == "babycare"
        else _build_generic_summary_lines(agg)
    )
    summary_lines.extend(active_section.summary_lines)

    lines = [
        f"# {tracker_name} 일과{age_suffix}",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        *summary_lines,
    ]

    _append_chronological_entry_bullets(
        lines,
        agg,
        _NON_SLEEP_FORMATTERS,
        "- 기록된 일과가 없습니다.",
        active_bullets_by_day=active_section.bullets_by_day,
        include_sleep_segments=True,
    )
    return "\n".join(lines)
