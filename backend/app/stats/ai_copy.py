from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta, tzinfo

from app.models import ActivityType, Entry, ensure_utc
from app.stats.aggregator import (
    WindowAggregationResult,
    WindowEntry,
    aggregate_window_metrics,
    elapsed_minutes,
    validate_date_range,
)
from app.stats.schemas import AiCopyPreset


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


def _format_formula_bullet(entry: WindowEntry) -> str:
    amount = int(entry.details.get("amount_ml") or 0)
    start_str = entry.start_local.strftime("%H:%M")
    return f"{start_str} 분유 {amount}ml" if amount else f"{start_str} 분유"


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
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{time_part} 모유수유{suffix}"


def _format_baby_food_bullet(entry: WindowEntry) -> str:
    meta: list[str] = []
    if entry.details.get("menu"):
        meta.append(str(entry.details["menu"]))
    if entry.details.get("amount_g"):
        meta.append(f"{int(entry.details['amount_g'])}g")
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{entry.start_local.strftime('%H:%M')} 이유식{suffix}"


def _format_subtype_bullet(entry: WindowEntry, detail_key: str, label: str) -> str:
    subtype = entry.details.get(detail_key)
    start_str = entry.start_local.strftime("%H:%M")
    return f"{start_str} {label} ({subtype})" if subtype else f"{start_str} {label}"


def _format_diaper_bullet(entry: WindowEntry) -> str:
    return _format_subtype_bullet(entry, "diaper_type", "기저귀")


def _format_bath_bullet(entry: WindowEntry) -> str:
    return _format_subtype_bullet(entry, "bath_type", "목욕")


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


def build_ai_copy_markdown(
    tracker_name: str,
    birth_date: date | None,
    rows: list[tuple[Entry, ActivityType]],
    window: AiCopyWindow,
    category: str = "babycare",
) -> str:
    """Build structured Markdown for AI consultation, excluding Active Timers and Member names."""
    agg = aggregate_window_metrics(rows, window.start_local, window.end_local)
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
            line = (
                f"- {_format_hhmm(seg.start_minute)} ~ {_format_hhmm(seg.end_minute)} "
                f"수면 ({sleep_label}, {format_duration_ko(seg.duration_minutes)})"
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
