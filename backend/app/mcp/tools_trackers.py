from typing import Any

from mcp.server import MCPServer
from mcp.server.mcpserver import Context
from sqlalchemy import select

from app.activity_types import list_tracker_activity_types as query_tracker_activity_types
from app.logging_config import format_utc_iso
from app.mcp.context import (
    READ_ONLY_TOOL_ANNOTATIONS,
    TrackerIdParam,
    open_mcp_member_session,
    require_mcp_tracker_access,
)
from app.models import RoutineRule, Tracker, TrackerMembership, TrackerNotice
from app.notices.schemas import NoticeResponse
from app.routine_rules.schemas import RoutineRuleResponse
from app.trackers.router import _to_activity_type_responses


def _serialize_tracker_summary(tracker: Tracker, role: str) -> dict[str, Any]:
    return {
        "id": tracker.id,
        "name": tracker.name,
        "category": tracker.category,
        "role": role,
        "birth_date": tracker.birth_date.isoformat() if tracker.birth_date else None,
        "night_sleep_start": tracker.night_sleep_start,
        "night_sleep_end": tracker.night_sleep_end,
        "elapsed_summary_keys": tracker.elapsed_summary_keys,
        "created_at": format_utc_iso(tracker.created_at),
        "updated_at": format_utc_iso(tracker.updated_at),
    }


def register_tracker_tools(server: MCPServer) -> None:
    """Register Tracker discovery MCP tools on the given MCPServer."""

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def list_trackers(ctx: Context) -> dict[str, Any]:
        """List all Trackers accessible to the authenticated Member."""
        with open_mcp_member_session(ctx) as (db, member):
            rows = db.execute(
                select(Tracker, TrackerMembership.role)
                .join(TrackerMembership, TrackerMembership.tracker_id == Tracker.id)
                .where(TrackerMembership.member_id == member.id)
                .order_by(Tracker.id.asc())
            ).all()
            return {
                "trackers": [_serialize_tracker_summary(tracker, role) for tracker, role in rows]
            }

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def get_tracker_detail(
        tracker_id: TrackerIdParam,
        ctx: Context,
    ) -> dict[str, Any]:
        """Get detailed metadata, active Activity Types, Notices, and Routine Rules for a Tracker."""
        with open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(db, tracker_id, member)

            activity_types = query_tracker_activity_types(db, access.tracker)
            at_payload = [
                item.model_dump(mode="json")
                for item in _to_activity_type_responses(db, access.tracker.id, activity_types)
            ]
            notices = db.scalars(
                select(TrackerNotice)
                .where(TrackerNotice.tracker_id == access.tracker.id)
                .order_by(TrackerNotice.display_order.asc(), TrackerNotice.id.asc())
            ).all()
            routine_rules = db.scalars(
                select(RoutineRule)
                .where(RoutineRule.tracker_id == access.tracker.id)
                .order_by(RoutineRule.display_order.asc(), RoutineRule.id.asc())
            ).all()

            return {
                **_serialize_tracker_summary(access.tracker, access.membership.role),
                "activity_types": at_payload,
                "notices": [
                    NoticeResponse.model_validate(n).model_dump(mode="json") for n in notices
                ],
                "routine_rules": [
                    RoutineRuleResponse.model_validate(r).model_dump(mode="json")
                    for r in routine_rules
                ],
            }
