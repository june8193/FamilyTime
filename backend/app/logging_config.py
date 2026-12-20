import contextvars
import json
import logging
import os
import re
import uuid
from datetime import UTC, date, datetime, timedelta
from logging.handlers import TimedRotatingFileHandler
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

LogLevel = Literal["INFO", "WARNING", "ERROR"]
LogSource = Literal["backend", "frontend", "ops"]

APP_LOGGER_NAME = "familytime"
request_id_ctx: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "familytime_request_id", default=None
)

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_BEARER_RE = re.compile(
    r"(?i)(\bauthorization\s*[:=]\s*bearer\s+|\bbearer\s+)[A-Za-z0-9._~+/-]+=*"
)
_COOKIE_HEADER_RE = re.compile(r"(?i)(\b(?:cookie|set-cookie)\s*[:=]\s*)[^\r\n]+")
_SESSION_COOKIE_RE = re.compile(r"(?i)(familytime_session=)[^\s;,'\"]+")
_SECRET_KV_RE = re.compile(
    r"(?i)(\b(?:client_secret|access_token|refresh_token|id_token|oauth_state_secret|"
    r"password|secret)\b\s*[:=]\s*['\"]?)[^\s'\",}&]+"
)
_QUERY_SECRET_RE = re.compile(r"(?i)([?&](?:token|code|api_key)\s*=\s*)[^\s&'\"#]+")
ROTATED_LOG_RE = re.compile(r"^app\.log\.(\d{4}-\d{2}-\d{2})$")
_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}$")


def resolve_request_id(header_value: str | None) -> str:
    """Safely reuse a valid incoming X-Request-ID header or generate a new UUID4 hex."""
    if header_value is not None:
        candidate = header_value.strip()
        if _SAFE_REQUEST_ID_RE.match(candidate):
            return candidate
    return uuid.uuid4().hex


def should_log_http_response(
    path: str,
    status_code: int,
    duration_ms: float,
    slow_threshold_ms: float,
) -> LogLevel | None:
    """Classify HTTP responses for noise-filtered logging; None means omit."""
    if status_code >= 500:
        return "ERROR"
    if path == "/api/health":
        return None
    is_app_route = path in ("/api", "/auth", "/mcp") or path.startswith(("/api/", "/auth/", "/mcp/"))
    if not is_app_route:
        return None
    if 400 <= status_code < 500:
        return "WARNING"
    if duration_ms > slow_threshold_ms:
        return "WARNING"
    return None


def scrub_pii(text: str) -> str:
    """Redact emails, cookies, Authorization/Bearer tokens, and OAuth/secret values."""
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    cleaned = _BEARER_RE.sub(r"\1[REDACTED]", cleaned)
    cleaned = _COOKIE_HEADER_RE.sub(r"\1[REDACTED]", cleaned)
    cleaned = _SESSION_COOKIE_RE.sub(r"\1[REDACTED]", cleaned)
    cleaned = _SECRET_KV_RE.sub(r"\1[REDACTED]", cleaned)
    cleaned = _QUERY_SECRET_RE.sub(r"\1[REDACTED]", cleaned)
    return cleaned


def format_utc_iso(dt: datetime | None) -> str | None:
    """Format a UTC-aware datetime as an ISO-8601 Z string."""
    if dt is None:
        return None
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


class RuntimeLogConfig(BaseModel):
    """Persisted runtime logging settings stored outside the database."""

    log_dir: str
    retention_days: int = Field(default=30, ge=1)
    last_acknowledged_at: datetime | None = None


def load_runtime_log_config(config_path: Path) -> RuntimeLogConfig | None:
    """Load persisted runtime log configuration if present and valid."""
    if not config_path.is_file():
        return None
    try:
        raw = json.loads(config_path.read_text(encoding="utf-8"))
        return RuntimeLogConfig.model_validate(raw)
    except (OSError, json.JSONDecodeError, ValidationError):
        return None


def save_runtime_log_config(config_path: Path, config: RuntimeLogConfig) -> None:
    """Atomically persist runtime log configuration to JSON."""
    config_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = config_path.with_name(f".{config_path.name}.{uuid.uuid4().hex}.tmp")
    payload = config.model_dump_json(indent=2)
    try:
        tmp_path.write_text(payload, encoding="utf-8")
        os.replace(tmp_path, config_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)


class LogEvent(BaseModel):
    """Standard structured JSONL log event matching spec.md contract."""

    ts: str
    level: LogLevel
    source: LogSource
    message: str
    request_id: str | None = None
    error_id: str | None = None
    member_id: int | None = None
    path: str | None = None
    method: str | None = None
    status_code: int | None = None
    duration_ms: float | None = None
    error_type: str | None = None
    traceback: str | None = None
    client_meta: dict[str, Any] | None = None


def _normalize_level(level_name: str) -> LogLevel:
    upper = level_name.upper()
    if upper in ("ERROR", "CRITICAL"):
        return "ERROR"
    if upper in ("WARNING", "WARN"):
        return "WARNING"
    return "INFO"


class JsonlFormatter(logging.Formatter):
    """Format log records as single-line JSONL conforming to LogEvent."""

    def format(self, record: logging.LogRecord) -> str:
        ts = datetime.fromtimestamp(record.created, tz=UTC).isoformat().replace("+00:00", "Z")
        level = _normalize_level(record.levelname)
        source: LogSource = getattr(record, "log_source", "backend")
        message = scrub_pii(record.getMessage())

        tb_text: str | None = getattr(record, "log_traceback", None)
        if tb_text is None and record.exc_info:
            tb_text = self.formatException(record.exc_info)
        if tb_text is not None:
            tb_text = scrub_pii(tb_text)

        error_type: str | None = getattr(record, "error_type", None)
        if error_type is None and record.exc_info and record.exc_info[0] is not None:
            error_type = record.exc_info[0].__name__
        if error_type is not None:
            error_type = scrub_pii(error_type)

        raw_client_meta: dict[str, Any] | None = getattr(record, "client_meta", None)
        client_meta = (
            {
                k: scrub_pii(v) if isinstance(v, str) else v
                for k, v in raw_client_meta.items()
            }
            if raw_client_meta is not None
            else None
        )

        req_id = getattr(record, "request_id", None)
        if req_id is None:
            req_id = request_id_ctx.get()

        event = LogEvent(
            ts=ts,
            level=level,
            source=source,
            message=message,
            request_id=req_id,
            error_id=getattr(record, "error_id", None),
            member_id=getattr(record, "member_id", None),
            path=getattr(record, "path", None),
            method=getattr(record, "method", None),
            status_code=getattr(record, "status_code", None),
            duration_ms=getattr(record, "duration_ms", None),
            error_type=error_type,
            traceback=tb_text,
            client_meta=client_meta,
        )
        return json.dumps(event.model_dump(), ensure_ascii=False)


class DevConsoleFormatter(logging.Formatter):
    """Format log records as human-readable text for local development console."""

    def format(self, record: logging.LogRecord) -> str:
        ts = datetime.fromtimestamp(record.created, tz=UTC).strftime("%Y-%m-%d %H:%M:%S")
        source = getattr(record, "log_source", "backend")
        req_id = getattr(record, "request_id", None) or request_id_ctx.get()
        req_part = f" [req={req_id}]" if req_id else ""
        msg = scrub_pii(record.getMessage())
        base = f"{ts} {record.levelname:<7} [{source}]{req_part} {msg}"
        if record.exc_info:
            base = f"{base}\n{scrub_pii(self.formatException(record.exc_info))}"
        return base


def prune_rotated_logs(log_dir: Path, retention_days: int, *, today: date | None = None) -> list[Path]:
    """Delete rotated app.log.YYYY-MM-DD files older than or exceeding retention_days."""
    if retention_days < 1 or not log_dir.is_dir():
        return []

    matched: list[tuple[date, Path]] = []
    for entry in log_dir.iterdir():
        if not entry.is_file():
            continue
        m = ROTATED_LOG_RE.match(entry.name)
        if not m:
            continue
        try:
            file_date = date.fromisoformat(m.group(1))
        except ValueError:
            continue
        matched.append((file_date, entry))

    matched.sort(key=lambda item: (item[0], item[1].name))
    ref_today = today or datetime.now(UTC).date()
    cutoff = ref_today - timedelta(days=retention_days)

    to_delete: list[Path] = []
    remaining: list[tuple[date, Path]] = []
    for file_date, path in matched:
        if file_date < cutoff:
            to_delete.append(path)
        else:
            remaining.append((file_date, path))

    excess = len(remaining) - retention_days
    if excess > 0:
        for _, path in remaining[:excess]:
            to_delete.append(path)

    removed: list[Path] = []
    for path in to_delete:
        try:
            path.unlink()
            removed.append(path)
        except OSError:
            pass
    return removed


class _DailyJsonlFileHandler(TimedRotatingFileHandler):
    """TimedRotatingFileHandler that prunes only app.log.YYYY-MM-DD files on rollover."""

    def __init__(self, filename: Path, manager: "LoggingManager") -> None:
        super().__init__(
            filename=str(filename),
            when="midnight",
            interval=1,
            backupCount=0,
            encoding="utf-8",
            utc=True,
        )
        self.suffix = "%Y-%m-%d"
        self.extMatch = re.compile(r"^\d{4}-\d{2}-\d{2}$")
        self._manager = manager

    def doRollover(self) -> None:
        super().doRollover()
        self._manager.prune_old_logs()

    def emit(self, record: logging.LogRecord) -> None:
        try:
            super().emit(record)
        except OSError as exc:
            if self._manager.handle_write_failure(exc):
                self._manager.reemit_record(record)


class LoggingManager:
    """Manage structured JSONL file logging, console formatting, rotation, and fallback."""

    def __init__(
        self,
        log_dir: Path,
        retention_days: int = 30,
        *,
        default_log_dir: Path | None = None,
        app_env: Literal["development", "production"] = "development",
        config_path: Path | None = None,
        last_acknowledged_at: datetime | None = None,
    ) -> None:
        self.retention_days = retention_days
        self.default_log_dir = (default_log_dir or log_dir).resolve()
        self.app_env = app_env
        self.config_path = config_path
        self.configured_log_dir = log_dir.resolve()
        self.active_log_dir = self.configured_log_dir
        self.last_acknowledged_at = last_acknowledged_at
        self.is_fallback = False
        self.fallback_reason: str | None = None

        self.jsonl_formatter = JsonlFormatter()
        self.console_formatter: logging.Formatter = (
            DevConsoleFormatter() if app_env == "development" else self.jsonl_formatter
        )

        self._logger = logging.getLogger(APP_LOGGER_NAME)
        self._logger.setLevel(logging.INFO)
        self._logger.propagate = False

        self._file_handler: TimedRotatingFileHandler | None = None
        self._console_handler = logging.StreamHandler()
        self._console_handler.setFormatter(self.console_formatter)

        self._install_console_handler()
        self._configure_file_handler(self.active_log_dir)

    def _install_console_handler(self) -> None:
        for existing in list(self._logger.handlers):
            self._logger.removeHandler(existing)
            if existing is not self._console_handler:
                existing.close()
        self._logger.addHandler(self._console_handler)

    def _open_file_handler(self, target_dir: Path) -> None:
        target_dir.mkdir(parents=True, exist_ok=True)
        log_path = target_dir / "app.log"
        # Probe writability before attaching handler
        with log_path.open("a", encoding="utf-8"):
            pass
        handler = _DailyJsonlFileHandler(log_path, self)
        handler.setFormatter(self.jsonl_formatter)
        if self._file_handler is not None:
            self._logger.removeHandler(self._file_handler)
            self._file_handler.close()
        self._file_handler = handler
        self._logger.addHandler(handler)

    def _configure_file_handler(self, target_dir: Path) -> None:
        try:
            self._open_file_handler(target_dir)
            self.active_log_dir = target_dir
            self.is_fallback = False
            self.fallback_reason = None
        except OSError as exc:
            self.handle_write_failure(exc, failed_dir=target_dir)

    def handle_write_failure(self, exc: OSError, *, failed_dir: Path | None = None) -> bool:
        """Fall back to default_log_dir on OSError; return True if fallback succeeded."""
        source_dir = failed_dir or self.active_log_dir
        if source_dir == self.default_log_dir:
            self.is_fallback = True
            self.fallback_reason = str(exc)
            return False
        try:
            self._open_file_handler(self.default_log_dir)
        except OSError:
            self.is_fallback = True
            self.fallback_reason = str(exc)
            return False

        self.active_log_dir = self.default_log_dir
        self.is_fallback = True
        self.fallback_reason = str(exc)
        emit_structured_log(
            level="WARNING",
            source="ops",
            message=f"Log directory fallback to {self.default_log_dir} after write failure in {source_dir}: {exc}",
        )
        return True

    def reemit_record(self, record: logging.LogRecord) -> None:
        """Re-emit a LogRecord to the active file handler after fallback."""
        if self._file_handler is not None:
            self._file_handler.emit(record)

    def prune_old_logs(self) -> list[Path]:
        """Prune rotated app.log.YYYY-MM-DD files in the active log directory."""
        return prune_rotated_logs(self.active_log_dir, self.retention_days)

    def to_runtime_config(self) -> RuntimeLogConfig:
        """Build a RuntimeLogConfig snapshot from current manager state."""
        return RuntimeLogConfig(
            log_dir=str(self.configured_log_dir),
            retention_days=self.retention_days,
            last_acknowledged_at=self.last_acknowledged_at,
        )

    def save_config(self) -> None:
        """Persist current runtime configuration if config_path is configured."""
        if self.config_path is not None:
            save_runtime_log_config(self.config_path, self.to_runtime_config())

    def update_settings(
        self,
        log_dir: Path,
        retention_days: int,
        *,
        actor_member_id: int | None = None,
    ) -> None:
        """Validate writability, switch file handler live, and persist settings."""
        target_dir = log_dir.resolve()
        self._open_file_handler(target_dir)
        self.configured_log_dir = target_dir
        self.active_log_dir = target_dir
        self.retention_days = retention_days
        self.is_fallback = False
        self.fallback_reason = None
        self.save_config()
        emit_structured_log(
            level="INFO",
            source="ops",
            message=(
                f"Log settings updated: log_dir={target_dir}, retention_days={retention_days}"
            ),
            member_id=actor_member_id,
        )
        self.flush()

    def acknowledge_errors(self) -> datetime:
        """Advance last_acknowledged_at to now (UTC) and persist runtime config."""
        ack_dt = datetime.now(UTC)
        self.last_acknowledged_at = ack_dt
        self.save_config()
        return ack_dt

    def flush(self) -> None:
        """Flush all active handlers."""
        for handler in self._logger.handlers:
            handler.flush()

    def close(self) -> None:
        """Flush and close file handlers."""
        if self._file_handler is not None:
            self._logger.removeHandler(self._file_handler)
            self._file_handler.close()
            self._file_handler = None
        self._logger.removeHandler(self._console_handler)
        self._console_handler.close()


def emit_structured_log(
    *,
    level: LogLevel,
    source: LogSource,
    message: str,
    request_id: str | None = None,
    error_id: str | None = None,
    member_id: int | None = None,
    path: str | None = None,
    method: str | None = None,
    status_code: int | None = None,
    duration_ms: float | None = None,
    error_type: str | None = None,
    traceback: str | None = None,
    client_meta: dict[str, Any] | None = None,
) -> None:
    """Emit a structured LogEvent to the application logger."""
    py_level = getattr(logging, level, logging.INFO)
    logging.getLogger(APP_LOGGER_NAME).log(
        py_level,
        message,
        extra={
            "log_source": source,
            "request_id": request_id,
            "error_id": error_id,
            "member_id": member_id,
            "path": path,
            "method": method,
            "status_code": status_code,
            "duration_ms": duration_ms,
            "error_type": error_type,
            "log_traceback": traceback,
            "client_meta": client_meta,
        },
    )
