import asyncio
import contextlib
import sqlite3
import traceback
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.logging_config import emit_structured_log


def _build_unique_backup_path(backup_dir: Path, prefix: str, now: datetime) -> Path:
    stamp = now.strftime("%Y%m%d_%H%M%S")
    candidate = backup_dir / f"{prefix}_{stamp}.db"
    if not candidate.exists():
        return candidate

    counter = 1
    while True:
        candidate = backup_dir / f"{prefix}_{stamp}_{counter:02d}.db"
        if not candidate.exists():
            return candidate
        counter += 1


def prune_old_backups(backup_dir: Path, max_count: int) -> list[Path]:
    """Delete oldest .db backup files in backup_dir until at most max_count remain."""
    if max_count < 1 or not backup_dir.exists():
        return []

    backup_files = sorted(
        (p for p in backup_dir.glob("*.db") if p.is_file()),
        key=lambda p: (p.stat().st_mtime_ns, p.name),
    )
    excess = len(backup_files) - max_count
    if excess <= 0:
        return []

    removed: list[Path] = []
    for old_file in backup_files[:excess]:
        old_file.unlink()
        removed.append(old_file)
    return removed


def create_sqlite_backup(
    source_db_path: Path,
    backup_dir: Path,
    *,
    prefix: str = "familytime",
    max_count: int | None = None,
) -> Path:
    """Create a WAL-safe SQLite backup using sqlite3.Connection.backup() and prune old backups."""
    try:
        if not source_db_path.is_file():
            raise FileNotFoundError(f"Source SQLite database does not exist: {source_db_path}")

        backup_dir.mkdir(parents=True, exist_ok=True)
        backup_path = _build_unique_backup_path(backup_dir, prefix, datetime.now(UTC))

        src_conn: sqlite3.Connection | None = None
        dst_conn: sqlite3.Connection | None = None
        try:
            src_conn = sqlite3.connect(str(source_db_path), timeout=30.0)
            dst_conn = sqlite3.connect(str(backup_path), timeout=30.0)
            src_conn.backup(dst_conn)
        finally:
            if dst_conn is not None:
                dst_conn.close()
            if src_conn is not None:
                src_conn.close()

        if max_count is not None:
            prune_old_backups(backup_dir, max_count)
    except Exception as exc:
        emit_structured_log(
            level="ERROR",
            source="ops",
            message=f"SQLite backup failed for {source_db_path.name}",
            error_type=type(exc).__name__,
            traceback=traceback.format_exc(),
        )
        raise

    emit_structured_log(
        level="INFO",
        source="ops",
        message=f"SQLite backup completed: {backup_path.name}",
    )
    return backup_path


def compute_next_backup_delay_seconds(
    schedule_time: str,
    now: datetime | None = None,
) -> float:
    """Return seconds from now until the next occurrence of HH:MM (local timezone)."""
    hour_str, minute_str = schedule_time.split(":", 1)
    hour, minute = int(hour_str), int(minute_str)
    current = now if now is not None else datetime.now().astimezone()
    target = current.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if target <= current:
        target += timedelta(days=1)
    return (target - current).total_seconds()


async def daily_backup_loop(
    source_db_path: Path,
    backup_dir: Path,
    schedule_time: str,
    max_count: int,
    *,
    delay_fn: Callable[[str], float] = compute_next_backup_delay_seconds,
) -> None:
    """Run periodic WAL-safe SQLite backups on schedule until cancelled."""
    while True:
        await asyncio.sleep(delay_fn(schedule_time))
        # Error details are logged as an ops ERROR event inside create_sqlite_backup.
        with contextlib.suppress(Exception):
            await asyncio.to_thread(
                create_sqlite_backup,
                source_db_path,
                backup_dir,
                max_count=max_count,
            )
