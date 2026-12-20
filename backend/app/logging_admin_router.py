from datetime import date
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field, field_validator

from app.auth.sessions import require_system_admin
from app.logging_config import (
    LogEvent,
    LoggingManager,
    LogLevel,
    LogSource,
    format_utc_iso,
)
from app.logging_query import count_unacknowledged_errors, query_log_events
from app.models import Member

logging_admin_router = APIRouter(prefix="/api/admin/logs", tags=["admin-logs"])


def get_logging_manager(request: Request) -> LoggingManager:
    """Retrieve the active LoggingManager from FastAPI app state."""
    return request.app.state.logging_manager


class _LogStatusBase(BaseModel):
    """Shared acknowledgement and fallback status fields for Admin log responses."""

    last_acknowledged_at: str | None
    is_fallback: bool
    fallback_reason: str | None


class LogSettingsResponse(_LogStatusBase):
    """Current runtime logging configuration and fallback status."""

    log_dir: str
    active_log_dir: str
    default_log_dir: str
    retention_days: int


class UpdateLogSettingsRequest(BaseModel):
    """Payload for updating runtime log directory and retention days."""

    log_dir: str
    retention_days: int = Field(ge=1)

    @field_validator("log_dir")
    @classmethod
    def validate_absolute_path(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped or not Path(stripped).is_absolute():
            raise ValueError("log_dir must be an absolute path")
        return stripped


def _status_kwargs(manager: LoggingManager) -> dict[str, object]:
    return {
        "last_acknowledged_at": format_utc_iso(manager.last_acknowledged_at),
        "is_fallback": manager.is_fallback,
        "fallback_reason": manager.fallback_reason,
    }


def _to_settings_response(manager: LoggingManager) -> LogSettingsResponse:
    return LogSettingsResponse(
        log_dir=str(manager.configured_log_dir),
        active_log_dir=str(manager.active_log_dir),
        default_log_dir=str(manager.default_log_dir),
        retention_days=manager.retention_days,
        **_status_kwargs(manager),
    )


@logging_admin_router.get("/settings", response_model=LogSettingsResponse)
def get_log_settings(
    _admin: Annotated[Member, Depends(require_system_admin)],
    manager: Annotated[LoggingManager, Depends(get_logging_manager)],
) -> LogSettingsResponse:
    """Return current runtime log settings and fallback status."""
    return _to_settings_response(manager)


@logging_admin_router.put("/settings", response_model=LogSettingsResponse)
def update_log_settings(
    payload: UpdateLogSettingsRequest,
    admin: Annotated[Member, Depends(require_system_admin)],
    manager: Annotated[LoggingManager, Depends(get_logging_manager)],
) -> LogSettingsResponse:
    """Validate target directory writability and switch active log handler without restart."""
    try:
        manager.update_settings(
            Path(payload.log_dir),
            payload.retention_days,
            actor_member_id=admin.id,
        )
    except OSError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Target log directory is not writable: {exc}",
        ) from exc
    return _to_settings_response(manager)


class LogQueryResponse(BaseModel):
    """Paginated list of structured log events."""

    items: list[LogEvent]
    total: int
    limit: int
    offset: int


def build_log_query_response(
    manager: LoggingManager,
    *,
    level: LogLevel | None = None,
    source: LogSource | None = None,
    target_date: date | None = None,
    request_id: str | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> LogQueryResponse:
    """Flush active logs and query structured log events in reverse chronological order."""
    manager.flush()
    items, total = query_log_events(
        manager.active_log_dir,
        level=level,
        source=source,
        target_date=target_date,
        request_id=request_id,
        keyword=q,
        limit=limit,
        offset=offset,
    )
    return LogQueryResponse(items=items, total=total, limit=limit, offset=offset)


@logging_admin_router.get("", response_model=LogQueryResponse)
def query_logs(
    _admin: Annotated[Member, Depends(require_system_admin)],
    manager: Annotated[LoggingManager, Depends(get_logging_manager)],
    level: LogLevel | None = None,
    source: LogSource | None = None,
    target_date: Annotated[date | None, Query(alias="date")] = None,
    request_id: str | None = None,
    q: str | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> LogQueryResponse:
    """Query active and rotated JSONL logs in reverse chronological order."""
    return build_log_query_response(
        manager,
        level=level,
        source=source,
        target_date=target_date,
        request_id=request_id,
        q=q,
        limit=limit,
        offset=offset,
    )


class LogSummaryResponse(_LogStatusBase):
    """Unacknowledged error count and fallback status for Admin badge."""

    unacknowledged_error_count: int


class LogAckResponse(BaseModel):
    """Result of acknowledging all current errors."""

    status: str = "ok"
    last_acknowledged_at: str
    unacknowledged_error_count: int = 0


def build_log_summary_response(manager: LoggingManager) -> LogSummaryResponse:
    """Flush active logs and build unacknowledged error summary with fallback status."""
    manager.flush()
    count = count_unacknowledged_errors(manager.active_log_dir, manager.last_acknowledged_at)
    return LogSummaryResponse(
        unacknowledged_error_count=count,
        **_status_kwargs(manager),
    )


@logging_admin_router.get("/summary", response_model=LogSummaryResponse)
def get_log_summary(
    _admin: Annotated[Member, Depends(require_system_admin)],
    manager: Annotated[LoggingManager, Depends(get_logging_manager)],
) -> LogSummaryResponse:
    """Return count of ERROR events since last_acknowledged_at."""
    return build_log_summary_response(manager)


@logging_admin_router.post("/ack", response_model=LogAckResponse)
def acknowledge_logs(
    _admin: Annotated[Member, Depends(require_system_admin)],
    manager: Annotated[LoggingManager, Depends(get_logging_manager)],
) -> LogAckResponse:
    """Acknowledge all errors up to now and reset unacknowledged count to 0."""
    ack_dt = manager.acknowledge_errors()
    return LogAckResponse(
        status="ok",
        last_acknowledged_at=format_utc_iso(ack_dt) or "",
        unacknowledged_error_count=0,
    )
