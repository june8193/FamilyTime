import json
from datetime import UTC, date, datetime
from pathlib import Path
from typing import NamedTuple

from pydantic import ValidationError

from app.logging_config import ROTATED_LOG_RE, LogEvent, LogLevel, LogSource


class _IndexedLogEvent(NamedTuple):
    ts: datetime
    seq: int
    event: LogEvent


def parse_utc_timestamp(ts: str) -> datetime | None:
    """Parse an ISO-8601 timestamp string into a UTC-aware datetime."""
    try:
        dt = datetime.fromisoformat(ts)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _list_log_files(log_dir: Path) -> list[Path]:
    """Return rotated app.log.YYYY-MM-DD files (oldest->newest) followed by active app.log."""
    if not log_dir.is_dir():
        return []
    rotated: list[tuple[date, Path]] = []
    for entry in log_dir.iterdir():
        if not entry.is_file():
            continue
        m = ROTATED_LOG_RE.match(entry.name)
        if not m:
            continue
        try:
            rotated.append((date.fromisoformat(m.group(1)), entry))
        except ValueError:
            continue
    rotated.sort(key=lambda item: (item[0], item[1].name))
    files = [path for _, path in rotated]
    active = log_dir / "app.log"
    if active.is_file():
        files.append(active)
    return files


def read_log_events(log_dir: Path) -> list[_IndexedLogEvent]:
    """Read and parse all valid LogEvent entries from active and rotated log files."""
    events: list[_IndexedLogEvent] = []
    seq = 0
    for path in _list_log_files(log_dir):
        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
        for line in lines:
            stripped = line.strip()
            if not stripped:
                continue
            try:
                raw = json.loads(stripped)
                event = LogEvent.model_validate(raw)
            except (json.JSONDecodeError, ValidationError):
                continue
            dt = parse_utc_timestamp(event.ts)
            if dt is None:
                continue
            events.append(_IndexedLogEvent(ts=dt, seq=seq, event=event))
            seq += 1
    return events


def query_log_events(
    log_dir: Path,
    *,
    level: LogLevel | None = None,
    source: LogSource | None = None,
    target_date: date | None = None,
    request_id: str | None = None,
    keyword: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[LogEvent], int]:
    """Filter and paginate log events in reverse chronological order."""
    kw_lower = keyword.strip().lower() if keyword else None
    matched: list[_IndexedLogEvent] = []

    for item in read_log_events(log_dir):
        if level is not None and item.event.level != level:
            continue
        if source is not None and item.event.source != source:
            continue
        if target_date is not None and item.ts.date() != target_date:
            continue
        if request_id is not None and item.event.request_id != request_id:
            continue
        if kw_lower:
            haystack = " ".join(
                part
                for part in (
                    item.event.message,
                    item.event.path,
                    item.event.error_type,
                    item.event.traceback,
                    item.event.request_id,
                    item.event.error_id,
                )
                if part
            ).lower()
            if kw_lower not in haystack:
                continue
        matched.append(item)

    matched.sort(key=lambda item: (item.ts, item.seq), reverse=True)
    total = len(matched)
    page = [item.event for item in matched[offset : offset + limit]]
    return page, total


def count_unacknowledged_errors(
    log_dir: Path, last_acknowledged_at: datetime | None
) -> int:
    """Count ERROR events occurring strictly after last_acknowledged_at."""
    count = 0
    for item in read_log_events(log_dir):
        if item.event.level != "ERROR":
            continue
        if last_acknowledged_at is None or item.ts > last_acknowledged_at:
            count += 1
    return count
