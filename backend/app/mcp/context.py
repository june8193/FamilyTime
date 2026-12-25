from collections.abc import Generator
from contextlib import contextmanager
from typing import Annotated, Any

from fastapi import FastAPI, HTTPException, Request
from mcp.server.mcpserver import Context
from mcp.types import ToolAnnotations
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import Member, TrackerRole
from app.trackers.rbac import TrackerAccess, get_tracker_access

READ_ONLY_TOOL_ANNOTATIONS = ToolAnnotations(readOnlyHint=True)
WRITE_TOOL_ANNOTATIONS = ToolAnnotations(readOnlyHint=False)

TrackerIdParam = Annotated[
    int,
    Field(description="Target Tracker ID (discover via list_trackers)."),
]
TzOffsetParam = Annotated[
    int,
    Field(
        description=(
            "Fallback UTC offset in minutes when time_zone is omitted "
            "(default: 540 for KST UTC+9)."
        )
    ),
]
TimeZoneParam = Annotated[
    str | None,
    Field(
        description=(
            "IANA timezone name (e.g., 'Asia/Seoul'); takes precedence over "
            "tz_offset_minutes when provided."
        )
    ),
]


@contextmanager
def open_app_db_session(app: FastAPI) -> Generator[Session, None, None]:
    """Open a DB session honoring FastAPI dependency_overrides[get_db] for tests."""
    provider = app.dependency_overrides.get(get_db)
    if provider is None:
        session_factory = getattr(app.state, "db_session_factory", None)
        if session_factory is None:
            raise RuntimeError("Database session factory is not configured on app.state")
        db = session_factory()
        try:
            yield db
        finally:
            db.close()
        return

    provided = provider()
    if isinstance(provided, Generator):
        try:
            db = next(provided)
            yield db
        finally:
            provided.close()
    else:
        yield provided


def _require_http_request(ctx: Context) -> Request:
    """Extract and validate the FastAPI Request from an MCP Context."""
    request = ctx.request_context.request
    if not isinstance(request, Request):
        raise TypeError("HTTP request context is required")
    return request


@contextmanager
def open_mcp_member_session(ctx: Context) -> Generator[tuple[Session, Member], None, None]:
    """Open a DB session and load the authenticated active Member for an MCP tool call."""
    request = _require_http_request(ctx)
    member_id = getattr(request.state, "member_id", None)
    if member_id is None:
        raise ValueError("Authenticated Member is required")
    with open_app_db_session(request.app) as db:
        member = db.scalar(
            select(Member).where(Member.id == member_id, Member.is_active.is_(True))
        )
        if member is None:
            raise ValueError("Authenticated Member is inactive or not found")
        yield db, member


def open_mcp_sse_broker(ctx: Context) -> TrackerEventBroker:
    """Return the app-scoped TrackerEventBroker for broadcasting SSE updates from MCP tools."""
    return get_sse_broker(_require_http_request(ctx))


def require_mcp_tracker_access(
    db: Session,
    tracker_id: int,
    member: Member,
    *,
    allowed_roles: frozenset[TrackerRole] | None = None,
) -> TrackerAccess:
    """Verify Member has sufficient Tracker Role access, raising ValueError on denial."""
    try:
        return get_tracker_access(db, tracker_id, member, allowed_roles=allowed_roles)
    except HTTPException as exc:
        raise ValueError(str(exc.detail)) from exc


@contextmanager
def open_mcp_admin_app_state(ctx: Context) -> Generator[Any, None, None]:
    """Verify an active System Admin Member for the MCP call and yield FastAPI app.state."""
    with open_mcp_member_session(ctx) as (_db, member):
        if not member.is_system_admin:
            raise ValueError("System Admin privileges required")
        yield _require_http_request(ctx).app.state
