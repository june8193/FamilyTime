from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from mcp.server import MCPServer
from mcp.server.mcpserver import Context

from app.entries.ledger import EntryLedger, EntryValidationError
from app.mcp.context import (
    READ_ONLY_TOOL_ANNOTATIONS,
    open_mcp_member_session,
    require_mcp_tracker_access,
)
from app.stats.aggregator import resolve_tz
from app.stats.schemas import AiCopyPreset
from app.stats.service import (
    compute_tracker_stats_for_tracker,
    generate_tracker_ai_copy,
    validate_tz_offset,
)


def register_entry_tools(server: MCPServer) -> None:
    """Register Entry, Active Timer, Stats, and AI Copy MCP tools on the given MCPServer."""

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def list_entries(
        tracker_id: int,
        ctx: Context,
        start_date: date | None = None,
        end_date: date | None = None,
        activity_type_id: int | None = None,
        activity_type_code: str | None = None,
        limit: int = 50,
        cursor: str | None = None,
        tz_offset_minutes: int = 540,
        time_zone: str | None = None,
    ) -> dict[str, Any]:
        """List non-deleted Entries for a Tracker with optional date, activity, and cursor filters."""
        validate_tz_offset(tz_offset_minutes)
        if start_date is not None and end_date is not None and start_date > end_date:
            raise ValueError("start_date must be less than or equal to end_date")

        started_after: datetime | None = None
        started_before: datetime | None = None
        if start_date is not None or end_date is not None or time_zone is not None:
            tz = resolve_tz(tz_offset_minutes, time_zone)
            if start_date is not None:
                started_after = datetime.combine(start_date, time.min, tzinfo=tz).astimezone(UTC)
            if end_date is not None:
                started_before = datetime.combine(
                    end_date + timedelta(days=1), time.min, tzinfo=tz
                ).astimezone(UTC)

        with open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(db, tracker_id, member)
            try:
                result = EntryLedger(db).list_entries(
                    access.tracker.id,
                    limit=limit,
                    cursor=cursor,
                    started_after=started_after,
                    started_before=started_before,
                    activity_type_id=activity_type_id,
                    activity_type_code=activity_type_code,
                )
            except EntryValidationError as exc:
                raise ValueError(str(exc)) from exc
            return result.model_dump(mode="json")

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def list_active_timers(tracker_id: int, ctx: Context) -> dict[str, Any]:
        """List currently running Active Timers for an accessible Tracker."""
        with open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(db, tracker_id, member)
            timers = EntryLedger(db).list_active_timers(access.tracker.id)
            return {"timers": [timer.model_dump(mode="json") for timer in timers]}

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def get_tracker_stats(
        tracker_id: int,
        ctx: Context,
        days: int = 7,
        start_date: date | None = None,
        end_date: date | None = None,
        tz_offset_minutes: int = 540,
        time_zone: str | None = None,
    ) -> dict[str, Any]:
        """Return category-aware aggregated statistics for an accessible Tracker."""
        with open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(db, tracker_id, member)
            stats = compute_tracker_stats_for_tracker(
                db,
                access.tracker,
                days=days,
                start_date=start_date,
                end_date=end_date,
                tz_offset_minutes=tz_offset_minutes,
                time_zone=time_zone,
            )
            return stats.model_dump(mode="json")

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def get_tracker_ai_copy(
        tracker_id: int,
        ctx: Context,
        preset: AiCopyPreset = "last_24h",
        start_date: date | None = None,
        end_date: date | None = None,
        tz_offset_minutes: int = 540,
        now_iso: datetime | None = None,
        time_zone: str | None = None,
    ) -> dict[str, Any]:
        """Generate structured AI Copy Markdown for an accessible Tracker."""
        with open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(db, tracker_id, member)
            ai_copy = generate_tracker_ai_copy(
                db,
                access.tracker,
                preset=preset,
                start_date=start_date,
                end_date=end_date,
                tz_offset_minutes=tz_offset_minutes,
                now_iso=now_iso,
                time_zone=time_zone,
            )
            return ai_copy.model_dump(mode="json")
