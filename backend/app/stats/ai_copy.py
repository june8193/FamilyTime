from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from typing import Any

from app.activity_types import ResolvedActivityType, extract_extra_details
from app.models import ActivityType, Entry, ensure_utc
from app.stats.aggregator import (
    WindowAggregationResult,
    WindowEntry,
    aggregate_window_metrics,
    elapsed_minutes,
    validate_date_range,
)
from app.stats.diet import (
    DietAlcoholSummary,
    extract_optional_calories,
    summarize_alcohol_anchor,
    summarize_diet_window,
)
from app.stats.general import summarize_general_window
from app.stats.schemas import AiCopyPreset
from app.stats.workout import (
    extract_sets_and_reps,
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


def format_duration_ko(minutes: int) -> str:
    """Format non-negative minutes as Korean duration string (e.g. '1시간 20분')."""
    safe = max(0, minutes)
    hours, mins = divmod(safe, 60)
    if hours > 0 and mins > 0:
        return f"{hours}시간 {mins}분"
    if hours > 0:
        return f"{hours}시간"
    return f"{mins}분"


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
        (
            f"- 총 수면시간: {format_duration_ko(total_sleep)} "
            f"(밤잠 {format_duration_ko(totals.night_sleep_minutes)} / "
            f"낮잠 {format_duration_ko(totals.nap_sleep_minutes)})"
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


def _append_benchmark_metric(meta: list[str], entry: WindowEntry) -> None:
    reading = parse_benchmark_reading(entry.code, entry.name, entry.details)
    if reading is not None:
        value_str = _format_number_clean(reading.value)
        meta.append(f"{value_str}{reading.unit}")


def _format_strength_bullet(entry: WindowEntry) -> str:
    time_part, _ = _format_entry_time_part(entry)
    details = entry.details
    ex_name = str(details.get("exercise_name") or entry.name)
    body_part = str(details.get("body_part") or "").strip()
    bp_part = f" [{body_part}]" if body_part else ""
    set_count, volume_kg, set_strs = _extract_formatted_sets(details)
    vol_part = f", 총 {_format_number_clean(volume_kg)}kg" if volume_kg > 0 else ""
    extras = _extract_extra_detail_values(entry.code, details)
    extra_part = f", {', '.join(extras)}" if extras else ""
    sets_detail = f": {', '.join(set_strs)}" if set_strs else ""
    return (
        f"{time_part} {entry.name} — {ex_name}{bp_part} "
        f"({set_count}세트{vol_part}{extra_part}){sets_detail}"
    )


def _format_cardio_bullet(entry: WindowEntry) -> str:
    time_part, duration_min = _format_entry_time_part(entry)
    details = entry.details
    ex_name = str(details.get("exercise_name") or "").strip()
    title = f"{entry.name} — {ex_name}" if ex_name else entry.name
    meta: list[str] = []
    if duration_min > 0:
        meta.append(format_duration_ko(duration_min))
    dist = to_non_negative_float(details.get("distance_km"))
    if dist > 0:
        meta.append(f"{_format_number_clean(dist)}km")
    kcal = to_non_negative_int(details.get("calories_kcal"))
    if kcal > 0:
        meta.append(f"{kcal}kcal")
    meta.extend(_extract_extra_detail_values(entry.code, details))
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{time_part} {title}{suffix}"


def _format_mobility_bullet(entry: WindowEntry) -> str:
    time_part, duration_min = _format_entry_time_part(entry)
    ex_name = str(entry.details.get("exercise_name") or "").strip()
    title = f"{entry.name} — {ex_name}" if ex_name else entry.name
    meta: list[str] = []
    if duration_min > 0:
        meta.append(format_duration_ko(duration_min))
    meta.extend(_extract_extra_detail_values(entry.code, entry.details))
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{time_part} {title}{suffix}"


def _format_benchmark_bullet(entry: WindowEntry) -> str:
    time_part, _ = _format_entry_time_part(entry)
    details = entry.details
    ex_name = str(details.get("exercise_name") or "").strip()
    if ex_name:
        title = f"{entry.name} — {ex_name}"
    elif entry.code != "benchmark":
        title = f"{entry.name} — 기록 측정"
    else:
        title = entry.name
    meta: list[str] = []
    _append_benchmark_metric(meta, entry)
    if entry.code == "benchmark":
        meta.extend(_extract_extra_detail_values(entry.code, details))
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{time_part} {title}{suffix}"


def _format_custom_workout_bullet(entry: WindowEntry) -> str:
    details = entry.details
    if is_benchmark_entry(entry.code, details):
        return _format_benchmark_bullet(entry)
    time_part, duration_min = _format_entry_time_part(entry)

    set_count, volume_kg, set_strs = _extract_formatted_sets(details)
    meta = []
    if duration_min > 0:
        meta.append(format_duration_ko(duration_min))
    if set_count > 0:
        meta.append(f"{set_count}세트")
        if volume_kg > 0:
            meta.append(f"총 {_format_number_clean(volume_kg)}kg")
    elif not isinstance(details.get("reps"), bool) and isinstance(details.get("reps"), (int, float)):
        reps = to_non_negative_int(details.get("reps"))
        if reps > 0:
            meta.append(f"{reps}회")

    for key, value in details.items():
        if key in ("sets", "reps", "is_benchmark", "metric_value", "unit"):
            continue
        if value is not None and value != "":
            meta.append(str(value))

    suffix = f" ({', '.join(meta)})" if meta else ""
    sets_detail = f": {', '.join(set_strs)}" if set_strs else ""
    return f"{time_part} {entry.name}{suffix}{sets_detail}"


_WORKOUT_BULLET_FORMATTERS: dict[str, Callable[[WindowEntry], str]] = {
    "strength": _format_strength_bullet,
    "cardio": _format_cardio_bullet,
    "mobility": _format_mobility_bullet,
    "benchmark": _format_benchmark_bullet,
}


def _format_bullet_with_meta(entry: WindowEntry, meta: list[str]) -> str:
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{entry.start_local.strftime('%H:%M')} {entry.name}{suffix}"


def _append_diet_calories_and_extras(meta: list[str], entry: WindowEntry) -> None:
    cal = extract_optional_calories(entry.details)
    if cal is not None:
        meta.append(f"{cal}kcal")
    meta.extend(_extract_extra_detail_values(entry.code, entry.details))


def _format_diet_meal_bullet(entry: WindowEntry) -> str:
    meta: list[str] = []
    if entry.details.get("meal_type"):
        meta.append(str(entry.details["meal_type"]))
    if entry.details.get("menu"):
        meta.append(str(entry.details["menu"]))
    _append_diet_calories_and_extras(meta, entry)
    return _format_bullet_with_meta(entry, meta)


def _format_diet_snack_bullet(entry: WindowEntry) -> str:
    meta: list[str] = []
    if entry.details.get("menu"):
        meta.append(str(entry.details["menu"]))
    _append_diet_calories_and_extras(meta, entry)
    return _format_bullet_with_meta(entry, meta)


def _format_diet_water_bullet(entry: WindowEntry) -> str:
    meta: list[str] = []
    amount_ml = to_non_negative_int(entry.details.get("amount_ml"))
    if amount_ml > 0:
        meta.append(f"{amount_ml}ml")
    meta.extend(_extract_extra_detail_values(entry.code, entry.details))
    return _format_bullet_with_meta(entry, meta)


def _format_diet_alcohol_bullet(entry: WindowEntry) -> str:
    meta: list[str] = []
    if entry.details.get("drink_type"):
        meta.append(str(entry.details["drink_type"]))
    if entry.details.get("amount"):
        meta.append(str(entry.details["amount"]))
    _append_diet_calories_and_extras(meta, entry)
    return _format_bullet_with_meta(entry, meta)


_DIET_BULLET_FORMATTERS: dict[str, Callable[[WindowEntry], str]] = {
    "meal": _format_diet_meal_bullet,
    "snack": _format_diet_snack_bullet,
    "water": _format_diet_water_bullet,
    "alcohol": _format_diet_alcohol_bullet,
}


def _append_chronological_entry_bullets(
    lines: list[str],
    agg: WindowAggregationResult,
    formatters: dict[str, Callable[[WindowEntry], str]],
    empty_message: str,
    default_formatter: Callable[[WindowEntry], str] = _format_generic_bullet,
) -> None:
    has_bullets = False
    for day_metrics in agg.daily:
        if not day_metrics.entries:
            continue
        has_bullets = True
        lines.extend(["", f"## {day_metrics.day.isoformat()}"])
        day_bullets = []
        for entry in day_metrics.entries:
            formatter = formatters.get(entry.code, default_formatter)
            body = formatter(entry)
            bullet = f"- {body} — {entry.memo}" if entry.memo else f"- {body}"
            start_min = entry.start_local.hour * 60 + entry.start_local.minute
            day_bullets.append((start_min, bullet))
        for _, bullet in sorted(day_bullets, key=lambda item: item[0]):
            lines.append(bullet)

    if not has_bullets:
        lines.extend(["", empty_message])


def _build_general_ai_copy_markdown(
    tracker_name: str,
    agg: WindowAggregationResult,
    window: AiCopyWindow,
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

    lines = [
        f"# {tracker_name} 기록",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        *summary_lines,
    ]
    _append_chronological_entry_bullets(lines, agg, {}, "- 기록된 내용이 없습니다.")
    return "\n".join(lines)


def _build_workout_ai_copy_markdown(
    tracker_name: str,
    agg: WindowAggregationResult,
    window: AiCopyWindow,
) -> str:
    payload = summarize_workout_window(agg)
    kpi = payload.kpi
    cardio = payload.cardio_summary

    summary_lines = [
        f"- 운동 일수: {kpi.active_days}일 (주 {kpi.weekly_frequency}회)",
        f"- 근력 운동: 총 {kpi.total_sets}세트 · 총 볼륨 {_format_number_clean(kpi.total_volume_kg)}kg",
    ]
    if payload.body_parts:
        bp_parts = [
            f"{bp.body_part} {bp.sets}세트 ({_format_number_clean(bp.volume_kg)}kg)"
            for bp in payload.body_parts
        ]
        summary_lines.append(f"- 부위별: {', '.join(bp_parts)}")
    if cardio.session_count > 0:
        summary_lines.append(
            f"- 유산소: {cardio.session_count}회 · {format_duration_ko(cardio.total_minutes)} · "
            f"{_format_number_clean(cardio.total_distance_km)}km · {cardio.total_calories_kcal}kcal"
        )
    if kpi.total_mobility_count > 0:
        summary_lines.append(
            f"- 스트레칭/회복: {kpi.total_mobility_count}회 ({format_duration_ko(kpi.total_mobility_minutes)})"
        )
    benchmark_count = sum(
        1
        for day in agg.daily
        for entry in day.entries
        if is_benchmark_entry(entry.code, entry.details)
    )
    if benchmark_count > 0:
        summary_lines.append(f"- 기록 측정: {benchmark_count}건")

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
        _WORKOUT_BULLET_FORMATTERS,
        "- 기록된 운동이 없습니다.",
        default_formatter=_format_custom_workout_bullet,
    )
    return "\n".join(lines)


def _build_diet_ai_copy_markdown(
    tracker_name: str,
    agg: WindowAggregationResult,
    window: AiCopyWindow,
    alcohol_summary: DietAlcoholSummary | None = None,
) -> str:
    resolved_alcohol = alcohol_summary or summarize_alcohol_anchor(
        [], window.end_local.date(), window.end_local.tzinfo or UTC
    )
    payload = summarize_diet_window(agg, resolved_alcohol)
    kpi = payload.kpi

    water_line = f"- 수분: 총 {kpi.total_water_ml:,}ml"
    if (agg.end_date - agg.start_date).days > 0:
        water_line += f" · 일평균 {kpi.avg_daily_water_ml:,}ml"

    summary_lines = [
        f"- 식사·간식: 총 {kpi.total_meals + kpi.total_snacks}건 (식사 {kpi.total_meals}건 · 간식 {kpi.total_snacks}건)",
        water_line,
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
    if payload.drink_types:
        drink_parts = [f"{dt.drink_type} {dt.count}건" for dt in payload.drink_types]
        summary_lines.append(f"- 주종: {', '.join(drink_parts)}")

    lines = [
        f"# {tracker_name} 식단 일지",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        *summary_lines,
    ]
    _append_chronological_entry_bullets(
        lines, agg, _DIET_BULLET_FORMATTERS, "- 기록된 식단이 없습니다."
    )
    return "\n".join(lines)


_CATEGORY_AI_COPY_BUILDERS: dict[str, Callable[[str, WindowAggregationResult, AiCopyWindow], str]] = {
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
) -> str:
    """Build structured Markdown for AI consultation, excluding Active Timers and Member names."""
    agg = aggregate_window_metrics(rows, window.start_local, window.end_local)
    if category == "diet":
        return _build_diet_ai_copy_markdown(tracker_name, agg, window, alcohol_summary)
    category_builder = _CATEGORY_AI_COPY_BUILDERS.get(category)
    if category_builder is not None:
        return category_builder(tracker_name, agg, window)
    age_suffix = format_subject_age_suffix(birth_date, window.end_local.date())
    summary_lines = (
        _build_babycare_summary_lines(agg)
        if category == "babycare"
        else _build_generic_summary_lines(agg)
    )

    lines = [
        f"# {tracker_name} 일과{age_suffix}",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        *summary_lines,
    ]

    has_bullets = False
    for day_metrics in agg.daily:
        bullets: list[tuple[int, str]] = []
        for seg in day_metrics.sleep_segments:
            sleep_label = "밤잠" if seg.is_night else "낮잠"
            sleep_meta = [sleep_label, format_duration_ko(seg.duration_minutes)]
            extra_text = _format_custom_details(seg.extra_details) if seg.extra_details else ""
            if extra_text:
                sleep_meta.append(extra_text)
            line = (
                f"- {_format_hhmm(seg.start_minute)} ~ {_format_hhmm(seg.end_minute)} "
                f"{seg.name} ({', '.join(sleep_meta)})"
            )
            if seg.memo:
                line += f" — {seg.memo}"
            bullets.append((seg.start_minute, line))

        for entry in day_metrics.entries:
            formatter = _NON_SLEEP_FORMATTERS.get(entry.code, _format_generic_bullet)
            body = formatter(entry)
            bullet = f"- {body} — {entry.memo}" if entry.memo else f"- {body}"
            start_min = entry.start_local.hour * 60 + entry.start_local.minute
            bullets.append((start_min, bullet))

        if bullets:
            has_bullets = True
            lines.extend(["", f"## {day_metrics.day.isoformat()}"])
            for _, bullet in sorted(bullets, key=lambda item: item[0]):
                lines.append(bullet)

    if not has_bullets:
        lines.extend(["", "- 기록된 일과가 없습니다."])

    return "\n".join(lines)
