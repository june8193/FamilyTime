import warnings
from collections.abc import Generator
from contextlib import contextmanager
from datetime import datetime
from typing import Annotated, Any

from fastapi import HTTPException
from mcp.server import MCPServer
from mcp.server.mcpserver import Context
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field, ValidationError
from pydantic.json_schema import PydanticJsonSchemaWarning

from app.mcp.context import (
    READ_ONLY_TOOL_ANNOTATIONS,
    WRITE_TOOL_ANNOTATIONS,
    TrackerIdParam,
    open_mcp_member_session,
    open_mcp_sse_broker,
    require_mcp_tracker_access,
)
from app.models import ActivityFilters, utcnow
from app.routine_rules.schemas import (
    RoutineRuleAnchor,
    RoutineRuleCreateRequest,
    RoutineRuleIntent,
    RoutineRuleTargetUnit,
    RoutineRuleType,
    RoutineRuleUpdateRequest,
)
from app.routine_rules.service import (
    create_routine_rule_record,
    delete_routine_rule_record,
    ensure_future_expiration,
    ensure_temporary_routine_rule,
    get_routine_rule_or_404,
    list_routine_rules_for_tracker,
    serialize_routine_rule_with_status,
    set_routine_rule_dismissed,
    update_routine_rule_record,
)
from app.trackers.rbac import EDITOR_TRACKER_ROLES


class _UnsetType:
    """Sentinel distinguishing omitted MCP update arguments from explicit null."""

    def __repr__(self) -> str:
        return "UNSET"


_UNSET: Any = _UnsetType()

RuleIdParam = Annotated[
    int,
    Field(description="Target Routine Rule ID (discover via list_routine_rules or get_tracker_detail)."),
]
MessageParam = Annotated[
    str | None,
    Field(description="Optional guide message shown to Members (up to 160 characters; null clears)."),
]
TargetCountParam = Annotated[
    int | None,
    Field(description="Target count (1-99) for 'count_interval' or 'daily_goal' (null clears)."),
]
AnchorParam = Annotated[
    RoutineRuleAnchor | None,
    Field(
        description="Elapsed reference anchor ('start' or 'end_or_start') for 'elapsed_interval' (null clears)."
    ),
]
MinMinutesParam = Annotated[
    int | None,
    Field(description="Minimum elapsed minutes (1-2880) for 'elapsed_interval' (null clears)."),
]
MaxMinutesParam = Annotated[
    int | None,
    Field(
        description=(
            "Optional maximum elapsed minutes (> min_minutes, <= 2880) for 'elapsed_interval' (null clears)."
        )
    ),
]
ActiveWindowStartParam = Annotated[
    str | None,
    Field(
        description="Optional active window start time in HH:MM format (requires active_window_end; null clears)."
    ),
]
ActiveWindowEndParam = Annotated[
    str | None,
    Field(
        description="Optional active window end time in HH:MM format (requires active_window_start; null clears)."
    ),
]
DailyStartParam = Annotated[
    str | None,
    Field(description="Daily window start time in HH:MM format for 'daily_window' (null clears)."),
]
DailyEndParam = Annotated[
    str | None,
    Field(description="Daily window end time in HH:MM format for 'daily_window' (null clears)."),
]
MaxConsecutiveDaysParam = Annotated[
    int | None,
    Field(description="Maximum consecutive days (1-90) for 'consecutive_days' (null clears)."),
]
RestDaysParam = Annotated[
    int | None,
    Field(description="Required rest days (1-90) for 'consecutive_days' (null clears)."),
]
TargetUnitParam = Annotated[
    RoutineRuleTargetUnit | None,
    Field(description="Goal unit ('sets' or 'entries') for 'daily_goal' (null clears)."),
]
ActivatedDateParam = Annotated[
    str | None,
    Field(description="Optional activated local date (YYYY-MM-DD) for 'daily_goal' (null clears)."),
]


@contextmanager
def _translate_tool_errors() -> Generator[None, None, None]:
    """Translate HTTP, validation, and domain errors into MCP ToolError responses."""
    try:
        yield
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from exc
    except ValidationError as exc:
        messages = "; ".join(err.get("msg", str(err)) for err in exc.errors())
        raise ToolError(messages) from exc
    except ValueError as exc:
        raise ToolError(str(exc)) from exc


def register_routine_rule_tools(server: MCPServer) -> None:
    """Register RoutineRule inspection and mutation MCP tools on the given MCPServer."""

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def list_routine_rules(
        tracker_id: TrackerIdParam,
        ctx: Context,
    ) -> dict[str, Any]:
        """List all Routine Rules for a Tracker including dismissed, expiration, temporary, and expired status."""
        with _translate_tool_errors(), open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(db, tracker_id, member)
            now = utcnow()
            rules = list_routine_rules_for_tracker(db, access.tracker.id)
            return {
                "routine_rules": [
                    serialize_routine_rule_with_status(rule, now=now) for rule in rules
                ]
            }

    @server.tool(annotations=WRITE_TOOL_ANNOTATIONS)
    def create_temporary_routine_guide(
        tracker_id: TrackerIdParam,
        ctx: Context,
        name: Annotated[str, Field(description="Short rule title (1-80 characters).")],
        intent: Annotated[
            RoutineRuleIntent,
            Field(description="Guidance intent: 'recommended' or 'restricted'."),
        ],
        expires_at: Annotated[
            datetime,
            Field(
                description=(
                    "Required future expiration timestamp in ISO-8601 format "
                    "(UTC or offset-aware; naive timestamps are treated as UTC)."
                )
            ),
        ],
        rule_type: Annotated[
            RoutineRuleType,
            Field(
                description=(
                    "Rule type (default: 'temporary_guide'). Also supports existing rule types "
                    "('elapsed_interval', 'daily_window', 'count_interval', 'consecutive_days', 'daily_goal') "
                    "when paired with their required fields."
                )
            ),
        ] = "temporary_guide",
        message: MessageParam = None,
        source_activity_type_ids: Annotated[
            list[int] | None,
            Field(description="Source Activity Type IDs (must be empty for 'temporary_guide')."),
        ] = None,
        source_activity_filters: Annotated[
            ActivityFilters | None,
            Field(description="Optional field filters keyed by source Activity Type ID string."),
        ] = None,
        target_activity_type_ids: Annotated[
            list[int] | None,
            Field(description="Target Activity Type IDs (must be empty for 'temporary_guide')."),
        ] = None,
        target_activity_filters: Annotated[
            ActivityFilters | None,
            Field(description="Optional field filters keyed by target Activity Type ID string."),
        ] = None,
        target_count: TargetCountParam = None,
        anchor: AnchorParam = None,
        min_minutes: MinMinutesParam = None,
        max_minutes: MaxMinutesParam = None,
        active_window_start: ActiveWindowStartParam = None,
        active_window_end: ActiveWindowEndParam = None,
        daily_start: DailyStartParam = None,
        daily_end: DailyEndParam = None,
        max_consecutive_days: MaxConsecutiveDaysParam = None,
        rest_days: RestDaysParam = None,
        target_unit: TargetUnitParam = None,
        activated_date: ActivatedDateParam = None,
        is_enabled: Annotated[
            bool,
            Field(description="Whether the temporary rule is immediately enabled (default: true)."),
        ] = True,
    ) -> dict[str, Any]:
        """Create a temporary routine guide or temporary rule (expires_at required; Owner/Editor only)."""
        with _translate_tool_errors(), open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(
                db, tracker_id, member, allowed_roles=EDITOR_TRACKER_ROLES
            )
            now = utcnow()
            normalized_expires_at = ensure_future_expiration(expires_at, now=now)
            payload = RoutineRuleCreateRequest(
                name=name,
                intent=intent,
                rule_type=rule_type,
                source_activity_type_ids=source_activity_type_ids or [],
                source_activity_filters=source_activity_filters or {},
                target_activity_type_ids=target_activity_type_ids or [],
                target_activity_filters=target_activity_filters or {},
                target_count=target_count,
                anchor=anchor,
                min_minutes=min_minutes,
                max_minutes=max_minutes,
                active_window_start=active_window_start,
                active_window_end=active_window_end,
                daily_start=daily_start,
                daily_end=daily_end,
                max_consecutive_days=max_consecutive_days,
                rest_days=rest_days,
                target_unit=target_unit,
                activated_date=activated_date,
                expires_at=normalized_expires_at,
                message=message,
                is_enabled=is_enabled,
            )
            broker = open_mcp_sse_broker(ctx)
            rule = create_routine_rule_record(
                db, access.tracker, payload, member.id, broker, now=now
            )
            return serialize_routine_rule_with_status(rule, now=now)

    # _UNSET sentinel preserves omitted vs explicit null semantics for PATCH-style updates;
    # Pydantic excludes non-serializable defaults from JSON Schema, keeping the schema clean.
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", PydanticJsonSchemaWarning)

        @server.tool(annotations=WRITE_TOOL_ANNOTATIONS)
        def update_temporary_routine_guide(
            tracker_id: TrackerIdParam,
            rule_id: RuleIdParam,
            ctx: Context,
            name: Annotated[
                str,
                Field(description="Updated short rule title (1-80 characters; cannot be null)."),
            ] = _UNSET,
            intent: Annotated[
                RoutineRuleIntent,
                Field(
                    description="Updated guidance intent: 'recommended' or 'restricted' (cannot be null)."
                ),
            ] = _UNSET,
            rule_type: Annotated[
                RoutineRuleType,
                Field(description="Updated rule type (cannot be null)."),
            ] = _UNSET,
            expires_at: Annotated[
                datetime,
                Field(
                    description=(
                        "Updated future expiration timestamp in ISO-8601 format "
                        "(cannot be null or in the past)."
                    )
                ),
            ] = _UNSET,
            message: MessageParam = _UNSET,
            source_activity_type_ids: Annotated[
                list[int],
                Field(description="Updated source Activity Type IDs (cannot be null)."),
            ] = _UNSET,
            source_activity_filters: Annotated[
                ActivityFilters,
                Field(description="Updated source Activity Type filters (cannot be null)."),
            ] = _UNSET,
            target_activity_type_ids: Annotated[
                list[int],
                Field(description="Updated target Activity Type IDs (cannot be null)."),
            ] = _UNSET,
            target_activity_filters: Annotated[
                ActivityFilters,
                Field(description="Updated target Activity Type filters (cannot be null)."),
            ] = _UNSET,
            target_count: TargetCountParam = _UNSET,
            anchor: AnchorParam = _UNSET,
            min_minutes: MinMinutesParam = _UNSET,
            max_minutes: MaxMinutesParam = _UNSET,
            active_window_start: ActiveWindowStartParam = _UNSET,
            active_window_end: ActiveWindowEndParam = _UNSET,
            daily_start: DailyStartParam = _UNSET,
            daily_end: DailyEndParam = _UNSET,
            max_consecutive_days: MaxConsecutiveDaysParam = _UNSET,
            rest_days: RestDaysParam = _UNSET,
            target_unit: TargetUnitParam = _UNSET,
            activated_date: ActivatedDateParam = _UNSET,
            is_enabled: Annotated[
                bool,
                Field(description="Updated enabled flag (cannot be null)."),
            ] = _UNSET,
        ) -> dict[str, Any]:
            """Update a temporary routine rule (expires_at must remain set and in the future; permanent rules blocked; explicit null clears nullable fields; Owner/Editor only)."""
            with _translate_tool_errors(), open_mcp_member_session(ctx) as (db, member):
                access = require_mcp_tracker_access(
                    db, tracker_id, member, allowed_roles=EDITOR_TRACKER_ROLES
                )
                rule = get_routine_rule_or_404(db, access.tracker.id, rule_id)
                ensure_temporary_routine_rule(rule)

                now = utcnow()
                raw_updates: dict[str, Any] = {
                    "name": name,
                    "intent": intent,
                    "rule_type": rule_type,
                    "message": message,
                    "source_activity_type_ids": source_activity_type_ids,
                    "source_activity_filters": source_activity_filters,
                    "target_activity_type_ids": target_activity_type_ids,
                    "target_activity_filters": target_activity_filters,
                    "target_count": target_count,
                    "anchor": anchor,
                    "min_minutes": min_minutes,
                    "max_minutes": max_minutes,
                    "active_window_start": active_window_start,
                    "active_window_end": active_window_end,
                    "daily_start": daily_start,
                    "daily_end": daily_end,
                    "max_consecutive_days": max_consecutive_days,
                    "rest_days": rest_days,
                    "target_unit": target_unit,
                    "activated_date": activated_date,
                    "is_enabled": is_enabled,
                }
                updates = {k: v for k, v in raw_updates.items() if v is not _UNSET}
                if expires_at is not _UNSET:
                    updates["expires_at"] = ensure_future_expiration(expires_at, now=now)

                payload = RoutineRuleUpdateRequest(**updates)
                broker = open_mcp_sse_broker(ctx)
                updated = update_routine_rule_record(
                    db, access.tracker, rule, payload, member.id, broker, now=now
                )
                return serialize_routine_rule_with_status(updated, now=now)

    @server.tool(annotations=WRITE_TOOL_ANNOTATIONS)
    def delete_temporary_routine_guide(
        tracker_id: TrackerIdParam,
        rule_id: RuleIdParam,
        ctx: Context,
    ) -> dict[str, Any]:
        """Delete a temporary routine rule (permanent rules blocked; Owner/Editor only)."""
        with _translate_tool_errors(), open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(
                db, tracker_id, member, allowed_roles=EDITOR_TRACKER_ROLES
            )
            rule = get_routine_rule_or_404(db, access.tracker.id, rule_id)
            ensure_temporary_routine_rule(rule)
            broker = open_mcp_sse_broker(ctx)
            delete_routine_rule_record(db, access.tracker.id, rule, broker)
            return {"deleted": True, "rule_id": rule_id, "tracker_id": access.tracker.id}

    def _toggle_dismissed(
        tracker_id: int,
        rule_id: int,
        ctx: Context,
        *,
        dismissed: bool,
    ) -> dict[str, Any]:
        with _translate_tool_errors(), open_mcp_member_session(ctx) as (db, member):
            access = require_mcp_tracker_access(
                db, tracker_id, member, allowed_roles=EDITOR_TRACKER_ROLES
            )
            broker = open_mcp_sse_broker(ctx)
            rule = set_routine_rule_dismissed(
                db,
                access.tracker.id,
                rule_id,
                member.id,
                broker,
                dismissed=dismissed,
            )
            return serialize_routine_rule_with_status(rule, now=utcnow())

    @server.tool(annotations=WRITE_TOOL_ANNOTATIONS)
    def dismiss_routine_rule(
        tracker_id: TrackerIdParam,
        rule_id: RuleIdParam,
        ctx: Context,
    ) -> dict[str, Any]:
        """Dismiss a permanent or temporary routine rule for the current cycle only (Owner/Editor only)."""
        return _toggle_dismissed(tracker_id, rule_id, ctx, dismissed=True)

    @server.tool(annotations=WRITE_TOOL_ANNOTATIONS)
    def restore_routine_rule(
        tracker_id: TrackerIdParam,
        rule_id: RuleIdParam,
        ctx: Context,
    ) -> dict[str, Any]:
        """Restore a dismissed permanent or temporary routine rule for the current cycle (Owner/Editor only)."""
        return _toggle_dismissed(tracker_id, rule_id, ctx, dismissed=False)
