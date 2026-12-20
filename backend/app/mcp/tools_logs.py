import datetime as dt
from collections import deque
from pathlib import Path
from typing import Any, Literal

from mcp.server import MCPServer
from mcp.server.mcpserver import Context

from app.logging_admin_router import build_log_query_response, build_log_summary_response
from app.logging_config import LogLevel, LogSource
from app.mcp.context import READ_ONLY_TOOL_ANNOTATIONS, open_mcp_admin_app_state

_PM2_LOG_FILES: dict[str, str] = {
    "out": "pm2-out.log",
    "err": "pm2-err.log",
}
MAX_PM2_TAIL_LINES = 500


def register_log_tools(server: MCPServer) -> None:
    """Register System Admin-only structured log and PM2 log MCP tools."""

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def query_system_logs(
        ctx: Context,
        level: LogLevel | None = None,
        source: LogSource | None = None,
        date: dt.date | None = None,
        request_id: str | None = None,
        q: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> dict[str, Any]:
        """Query structured JSONL server/client logs in reverse chronological order (System Admin only)."""
        if limit < 1 or limit > 200:
            raise ValueError("limit must be between 1 and 200")
        if offset < 0:
            raise ValueError("offset must be greater than or equal to 0")

        with open_mcp_admin_app_state(ctx) as app_state:
            result = build_log_query_response(
                app_state.logging_manager,
                level=level,
                source=source,
                target_date=date,
                request_id=request_id,
                q=q,
                limit=limit,
                offset=offset,
            )
            return result.model_dump(mode="json")

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def get_system_log_summary(ctx: Context) -> dict[str, Any]:
        """Return unacknowledged error count, last acknowledgement time, and fallback status (System Admin only)."""
        with open_mcp_admin_app_state(ctx) as app_state:
            return build_log_summary_response(app_state.logging_manager).model_dump(mode="json")

    @server.tool(annotations=READ_ONLY_TOOL_ANNOTATIONS)
    def read_pm2_logs(
        ctx: Context,
        target: Literal["out", "err"] = "err",
        lines: int = 100,
    ) -> dict[str, Any]:
        """Tail recent lines from whitelisted PM2 log files (pm2-out.log / pm2-err.log, System Admin only)."""
        filename = _PM2_LOG_FILES.get(target)
        if filename is None:
            raise ValueError("target must be 'out' or 'err'")
        if lines < 1 or lines > MAX_PM2_TAIL_LINES:
            raise ValueError(f"lines must be between 1 and {MAX_PM2_TAIL_LINES}")

        with open_mcp_admin_app_state(ctx) as app_state:
            base_dir = Path(app_state.settings.log_dir).resolve()
            log_path = (base_dir / filename).resolve()
            if not log_path.is_relative_to(base_dir) or log_path.name != filename:
                raise ValueError("Invalid PM2 log path")

            if not log_path.is_file():
                return {
                    "target": target,
                    "file_name": filename,
                    "exists": False,
                    "status": "not_found",
                    "lines_requested": lines,
                    "line_count": 0,
                    "lines": [],
                }

            with log_path.open("r", encoding="utf-8", errors="replace") as fh:
                tail_lines = [line.rstrip("\r\n") for line in deque(fh, maxlen=lines)]

            return {
                "target": target,
                "file_name": filename,
                "exists": True,
                "status": "ok",
                "lines_requested": lines,
                "line_count": len(tail_lines),
                "lines": tail_lines,
            }
