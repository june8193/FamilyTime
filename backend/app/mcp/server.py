from fastapi import Request
from fastapi.responses import JSONResponse
from mcp.server import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from starlette.types import Receive, Scope, Send

from app.auth.api_keys import authenticate_mcp_authorization_header
from app.auth.rate_limit import IpRateLimiter, extract_client_ip
from app.config import get_settings_from_app
from app.mcp.context import open_app_db_session
from app.mcp.tools_entries import register_entry_tools
from app.mcp.tools_logs import register_log_tools
from app.mcp.tools_routine_rules import register_routine_rule_tools
from app.mcp.tools_trackers import register_tracker_tools
from app.oauth.router import resolve_public_base_url


def create_mcp_server() -> MCPServer:
    """Create and configure the FamilyTime MCPServer with Streamable HTTP transport."""
    server = MCPServer(
        name="FamilyTime",
        instructions=(
            "MCP server for FamilyTime. "
            "Discover accessible Trackers first with list_trackers and get_tracker_detail. "
            "Supports reading Tracker data/rules, managing temporary routine guides (expires_at required), "
            "and dismissing or restoring routine rules for one cycle (Owner/Editor only). "
            "Permanent routine rules (expires_at=null) cannot be updated or deleted via MCP."
        ),
    )
    register_tracker_tools(server)
    register_entry_tools(server)
    register_routine_rule_tools(server)
    register_log_tools(server)
    # Initialize StreamableHTTPSessionManager; DNS rebinding protection is disabled because
    # FamilyTime is served behind reverse proxies and enforces Bearer auth.
    server.streamable_http_app(
        streamable_http_path="/mcp",
        json_response=True,
        stateless_http=False,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )
    return server


class McpStreamableHttpEndpoint:
    """ASGI endpoint enforcing Bearer API Key auth and IP rate-limiting before MCP dispatch."""

    def __init__(
        self,
        mcp_server: MCPServer,
        auth_rate_limiter: IpRateLimiter,
        rate_limit_window_seconds: int,
    ) -> None:
        self._session_manager = mcp_server.session_manager
        self._auth_rate_limiter = auth_rate_limiter
        self._rate_limit_window_seconds = rate_limit_window_seconds

    def _rate_limited_response(self) -> JSONResponse:
        return JSONResponse(
            status_code=429,
            content={"detail": "Too many MCP authentication failures"},
            headers={"Retry-After": str(self._rate_limit_window_seconds)},
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._session_manager.asgi_app(scope, receive, send)
            return

        request = Request(scope)
        client_ip = extract_client_ip(request)
        if self._auth_rate_limiter.is_limited(client_ip):
            await self._rate_limited_response()(scope, receive, send)
            return

        with open_app_db_session(request.app) as db:
            member = authenticate_mcp_authorization_header(
                db, request.headers.get("authorization")
            )
            member_id = member.id if member is not None else None

        if member_id is None:
            if not self._auth_rate_limiter.allow(client_ip):
                response = self._rate_limited_response()
            else:
                base_url = resolve_public_base_url(request, get_settings_from_app(request))
                response = JSONResponse(
                    status_code=401,
                    content={"detail": "Invalid or missing Bearer token"},
                    headers={
                        "WWW-Authenticate": (
                            f'Bearer resource_metadata="{base_url}/.well-known/oauth-protected-resource"'
                        )
                    },
                )
            await response(scope, receive, send)
            return

        state = scope.setdefault("state", {})
        state["member_id"] = member_id
        await self._session_manager.asgi_app(scope, receive, send)
