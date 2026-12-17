from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta, tzinfo

from fastapi import HTTPException, status

from app.models import ActivityType, Entry, ensure_utc
from app.stats.engine import (
    DIAPER_FIELD_BY_TYPE,
    NIGHT_SLEEP_VALUES,
    elapsed_minutes,
    split_interval_by_midnight,
)
from app.stats.schemas import AiCopyPreset


@dataclass(frozen=True)
class AiCopyWindow:
    """Resolved local time window and display bounds for AI copy generation."""

    start_local: datetime
    end_local: datetime
    start_label: str
    end_label: str


@dataclass
class _AiCopyAccumulator:
    formula_ml: int = 0
    formula_count: int = 0
    breastfeeding_count: int = 0
    breastfeeding_minutes: int = 0
    baby_food_count: int = 0
    night_sleep_minutes: int = 0
    nap_sleep_minutes: int = 0
    diaper_pee_count: int = 0
    diaper_poop_count: int = 0
    diaper_mixed_count: int = 0
    bullets_by_day: dict[date, list[tuple[int, str]]] = field(
        default_factory=lambda: defaultdict(list)
    )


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
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="start_date and end_date are required for custom preset",
            )
        if start_date > end_date:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="start_date must be less than or equal to end_date",
            )
        if (end_date - start_date).days >= 90:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Date range must not exceed 90 days",
            )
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


def _handle_formula(
    acc: _AiCopyAccumulator, details: dict, start_local: datetime, _end_local: datetime
) -> str:
    amount = int(details.get("amount_ml") or 0)
    acc.formula_count += 1
    acc.formula_ml += amount
    start_str = start_local.strftime("%H:%M")
    return f"{start_str} 분유 {amount}ml" if amount else f"{start_str} 분유"


def _handle_breastfeeding(
    acc: _AiCopyAccumulator, details: dict, start_local: datetime, end_local: datetime
) -> str:
    acc.breastfeeding_count += 1
    duration_min = elapsed_minutes(start_local, end_local)
    acc.breastfeeding_minutes += duration_min
    side = details.get("side")
    meta = [str(side)] if side else []
    start_str = start_local.strftime("%H:%M")
    if duration_min > 0:
        meta.append(format_duration_ko(duration_min))
        time_part = f"{start_str} ~ {end_local.strftime('%H:%M')}"
    else:
        time_part = start_str
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{time_part} 모유수유{suffix}"


def _handle_baby_food(
    acc: _AiCopyAccumulator, details: dict, start_local: datetime, _end_local: datetime
) -> str:
    acc.baby_food_count += 1
    meta: list[str] = []
    if details.get("menu"):
        meta.append(str(details["menu"]))
    if details.get("amount_g"):
        meta.append(f"{int(details['amount_g'])}g")
    suffix = f" ({', '.join(meta)})" if meta else ""
    return f"{start_local.strftime('%H:%M')} 이유식{suffix}"


def _handle_diaper(
    acc: _AiCopyAccumulator, details: dict, start_local: datetime, _end_local: datetime
) -> str:
    dtype = details.get("diaper_type")
    field_name = DIAPER_FIELD_BY_TYPE.get(dtype) if isinstance(dtype, str) else None
    if field_name is not None:
        setattr(acc, field_name, getattr(acc, field_name) + 1)
    start_str = start_local.strftime("%H:%M")
    return f"{start_str} 기저귀 ({dtype})" if dtype else f"{start_str} 기저귀"


_NON_SLEEP_HANDLERS: dict[
    str, Callable[[_AiCopyAccumulator, dict, datetime, datetime], str]
] = {
    "formula": _handle_formula,
    "breastfeeding": _handle_breastfeeding,
    "baby_food": _handle_baby_food,
    "diaper": _handle_diaper,
}


def _format_generic_bullet(
    name: str, details: dict, start_local: datetime, end_local: datetime
) -> str:
    start_str = start_local.strftime("%H:%M")
    duration_min = elapsed_minutes(start_local, end_local)
    detail_text = _format_custom_details(details)
    if duration_min > 0:
        meta = [format_duration_ko(duration_min)]
        if detail_text:
            meta.append(detail_text)
        return f"{start_str} ~ {end_local.strftime('%H:%M')} {name} ({', '.join(meta)})"
    suffix = f" ({detail_text})" if detail_text else ""
    return f"{start_str} {name}{suffix}"


def build_ai_copy_markdown(
    tracker_name: str,
    birth_date: date | None,
    rows: list[tuple[Entry, ActivityType]],
    window: AiCopyWindow,
) -> str:
    """Build structured Markdown for AI consultation, excluding Active Timers and Member names."""
    tz = window.start_local.tzinfo
    win_start_utc = window.start_local.astimezone(UTC)
    win_end_utc = window.end_local.astimezone(UTC)
    acc = _AiCopyAccumulator()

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
            sleep_label = "밤잠" if is_night else "낮잠"
            for seg_date, start_min, end_min, dur in split_interval_by_midnight(
                clamped_start_utc.astimezone(tz), clamped_end_utc.astimezone(tz)
            ):
                if is_night:
                    acc.night_sleep_minutes += dur
                else:
                    acc.nap_sleep_minutes += dur
                line = (
                    f"- {_format_hhmm(start_min)} ~ {_format_hhmm(end_min)} "
                    f"수면 ({sleep_label}, {format_duration_ko(dur)})"
                )
                if memo_clean:
                    line += f" — {memo_clean}"
                acc.bullets_by_day[seg_date].append((start_min, line))
            continue

        if start_utc < win_start_utc or start_utc > win_end_utc:
            continue
        if start_utc == win_end_utc and window.end_local.time() == time.min:
            continue

        handler = _NON_SLEEP_HANDLERS.get(code)
        body = (
            handler(acc, details, start_local, end_local)
            if handler is not None
            else _format_generic_bullet(activity_type.name, details, start_local, end_local)
        )
        bullet = f"- {body} — {memo_clean}" if memo_clean else f"- {body}"
        start_min = start_local.hour * 60 + start_local.minute
        acc.bullets_by_day[start_local.date()].append((start_min, bullet))

    total_sleep = acc.night_sleep_minutes + acc.nap_sleep_minutes
    total_diaper = acc.diaper_pee_count + acc.diaper_poop_count + acc.diaper_mixed_count
    age_suffix = format_subject_age_suffix(birth_date, window.end_local.date())

    lines = [
        f"# {tracker_name} 일과{age_suffix}",
        f"기간: {window.start_label} ~ {window.end_label}",
        "",
        "## 요약",
        (
            f"- 총 분유량: {acc.formula_ml}ml ({acc.formula_count}회) | "
            f"모유수유: {acc.breastfeeding_count}회 ({format_duration_ko(acc.breastfeeding_minutes)}) | "
            f"이유식: {acc.baby_food_count}회"
        ),
        (
            f"- 총 수면시간: {format_duration_ko(total_sleep)} "
            f"(밤잠 {format_duration_ko(acc.night_sleep_minutes)} / "
            f"낮잠 {format_duration_ko(acc.nap_sleep_minutes)})"
        ),
        (
            f"- 기저귀: 총 {total_diaper}회 "
            f"(소변 {acc.diaper_pee_count}, 대변 {acc.diaper_poop_count}, 혼합 {acc.diaper_mixed_count})"
        ),
    ]

    if not acc.bullets_by_day:
        lines.extend(["", "- 기록된 일과가 없습니다."])
    else:
        for day_key in sorted(acc.bullets_by_day):
            lines.extend(["", f"## {day_key.isoformat()}"])
            for _, bullet in sorted(acc.bullets_by_day[day_key], key=lambda item: item[0]):
                lines.append(bullet)

    return "\n".join(lines)
