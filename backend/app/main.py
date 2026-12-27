import asyncio
import contextlib
import html
import secrets
import time
import traceback
from collections.abc import Generator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from sqlalchemy import inspect, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.auth.admin_router import admin_router
from app.auth.api_keys_router import api_keys_router
from app.auth.dev_router import dev_auth_router
from app.auth.rate_limit import IpRateLimiter, extract_client_ip
from app.auth.router import auth_router
from app.backup import daily_backup_loop
from app.client_errors_router import client_errors_router
from app.config import REPO_ROOT, Settings
from app.db import create_db_engine, get_db, resolve_sqlite_file_path
from app.entries import entries_router, events_router, timers_router
from app.entries.sse import init_sse_broker
from app.logging_admin_router import logging_admin_router
from app.logging_config import (
    LoggingManager,
    emit_structured_log,
    load_runtime_log_config,
    request_id_ctx,
    resolve_request_id,
    should_log_http_response,
)
from app.mcp import McpStreamableHttpEndpoint, create_mcp_server
from app.migrations import run_startup_migrations_with_backup
from app.models import Member
from app.notices import notices_router
from app.oauth import (
    oauth_admin_connections_router,
    oauth_admin_router,
    oauth_connections_router,
    oauth_discovery_router,
    oauth_router,
)
from app.presets import presets_router
from app.routine_rules import routine_rules_router
from app.stats import stats_router
from app.trackers import trackers_router
from app.workout_muscle_groups import workout_muscle_groups_router
from app.workout_routines import workout_routines_router


def bootstrap_initial_admins(db: Session, emails: list[str]) -> None:
    """Ensure INITIAL_ADMIN_EMAILS exist as active, protected System Admins."""
    if not emails:
        return
    for email in emails:
        existing = db.scalar(select(Member).where(Member.email == email))
        if existing is None:
            db.add(
                Member(
                    email=email,
                    display_name=email.split("@", 1)[0],
                    is_active=True,
                    is_system_admin=True,
                    is_initial_admin=True,
                )
            )
        else:
            existing.is_active = True
            existing.is_system_admin = True
            existing.is_initial_admin = True
    db.commit()


_NO_CACHE_FILES = frozenset({"index.html", "version.json", "manifest.webmanifest", "robots.txt"})
_NO_CACHE_HEADERS = {"Cache-Control": "no-cache"}
_GUIDE_HTML_PATHS = frozenset({"guide", "guide/", "guide/index.html"})
_GUIDE_HTML_HEADERS = {
    **_NO_CACHE_HEADERS,
    "X-Robots-Tag": "noindex, nofollow",
}
_IMMUTABLE_ASSET_HEADERS = {"Cache-Control": "public, max-age=31536000, immutable"}


def _spa_cache_headers(rel_path: str) -> dict[str, str] | None:
    if rel_path in _NO_CACHE_FILES:
        return _NO_CACHE_HEADERS
    if rel_path.startswith("assets/"):
        return _IMMUTABLE_ASSET_HEADERS
    return None


def _register_spa_routes(app: FastAPI, dist_dir: Path, public_base_url: str = "") -> None:
    """Serve built SPA static assets, public /guide HTML, and index.html fallback."""
    dist_root = dist_dir.resolve()
    index_html = dist_root / "index.html"
    guide_html = dist_root / "guide" / "index.html"
    normalized_base_url = public_base_url.strip().rstrip("/")
    if not index_html.is_file():
        return

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> Response:
        if full_path in ("api", "auth", "mcp", "oauth", ".well-known") or full_path.startswith(
            ("api/", "auth/", "mcp/", "oauth/", ".well-known/")
        ):
            raise HTTPException(status_code=404, detail="Not Found")

        if full_path in _GUIDE_HTML_PATHS and guide_html.is_file():
            if normalized_base_url:
                escaped_og_image = html.escape(f"{normalized_base_url}/og-guide.png", quote=True)
                content = guide_html.read_text(encoding="utf-8").replace(
                    'content="/og-guide.png"',
                    f'content="{escaped_og_image}"',
                )
                return HTMLResponse(content=content, headers=_GUIDE_HTML_HEADERS)
            return FileResponse(guide_html, headers=_GUIDE_HTML_HEADERS)

        if full_path:
            candidate = (dist_root / full_path).resolve()
            if candidate.is_relative_to(dist_root) and candidate.is_file():
                rel_path = candidate.relative_to(dist_root).as_posix()
                return FileResponse(candidate, headers=_spa_cache_headers(rel_path))

        return FileResponse(index_html, headers=_NO_CACHE_HEADERS)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    resolved_settings = settings or Settings()
    runtime_cfg = load_runtime_log_config(resolved_settings.logging_config_path)
    effective_log_dir = Path(runtime_cfg.log_dir) if runtime_cfg is not None else resolved_settings.log_dir
    effective_retention_days = (
        runtime_cfg.retention_days if runtime_cfg is not None else resolved_settings.log_retention_days
    )
    effective_last_ack = runtime_cfg.last_acknowledged_at if runtime_cfg is not None else None
    logging_manager = LoggingManager(
        log_dir=effective_log_dir,
        retention_days=effective_retention_days,
        default_log_dir=REPO_ROOT / "data" / "logs",
        app_env=resolved_settings.app_env,
        config_path=resolved_settings.logging_config_path,
        last_acknowledged_at=effective_last_ack,
    )
    engine = create_db_engine(resolved_settings.database_url)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    mcp_server = create_mcp_server()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        run_startup_migrations_with_backup(
            database_url=resolved_settings.database_url,
            backup_dir=resolved_settings.backup_dir,
            max_count=resolved_settings.backup_max_count,
        )
        if inspect(engine).has_table("members"):
            with session_factory() as db:
                bootstrap_initial_admins(db, resolved_settings.parsed_initial_admin_emails())

        backup_task: asyncio.Task[None] | None = None
        db_file = resolve_sqlite_file_path(resolved_settings.database_url)
        if db_file is not None:
            backup_task = asyncio.create_task(
                daily_backup_loop(
                    source_db_path=db_file,
                    backup_dir=resolved_settings.backup_dir,
                    schedule_time=resolved_settings.backup_schedule_time,
                    max_count=resolved_settings.backup_max_count,
                )
            )
        emit_structured_log(
            level="INFO",
            source="ops",
            message=f"Server started (env={resolved_settings.app_env})",
        )
        try:
            async with mcp_server.session_manager.run():
                yield
        finally:
            if backup_task is not None:
                backup_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await backup_task
            emit_structured_log(
                level="INFO",
                source="ops",
                message="Server shutting down",
            )
            logging_manager.close()
            engine.dispose()

    app = FastAPI(title="FamilyTime", lifespan=lifespan)
    init_sse_broker(app)
    app.state.settings = resolved_settings
    app.state.db_session_factory = session_factory
    app.state.logging_manager = logging_manager
    app.state.oauth_state_secret = (
        resolved_settings.oauth_state_secret or secrets.token_urlsafe(32)
    )
    rate_limiter = IpRateLimiter(
        max_requests=resolved_settings.auth_rate_limit_max_requests,
        window_seconds=resolved_settings.auth_rate_limit_window_seconds,
    )
    oauth_rate_limiter = IpRateLimiter(
        max_requests=resolved_settings.auth_rate_limit_max_requests,
        window_seconds=resolved_settings.auth_rate_limit_window_seconds,
    )
    mcp_auth_rate_limiter = IpRateLimiter(
        max_requests=resolved_settings.auth_rate_limit_max_requests,
        window_seconds=resolved_settings.auth_rate_limit_window_seconds,
    )
    client_error_rate_limiter = IpRateLimiter(
        max_requests=resolved_settings.client_error_rate_limit_max_requests,
        window_seconds=resolved_settings.client_error_rate_limit_window_seconds,
    )

    def _enforce_ip_rate_limit(
        request: Request,
        limiter: IpRateLimiter,
        window_seconds: int,
        detail: str,
    ) -> JSONResponse | None:
        if limiter.allow(extract_client_ip(request)):
            return None
        return JSONResponse(
            status_code=429,
            content={"detail": detail},
            headers={"Retry-After": str(window_seconds)},
        )

    @app.middleware("http")
    async def rate_limit_middleware(request: Request, call_next):
        limited: JSONResponse | None = None
        if request.url.path.startswith("/auth/"):
            limited = _enforce_ip_rate_limit(
                request,
                rate_limiter,
                resolved_settings.auth_rate_limit_window_seconds,
                "Too many authentication requests",
            )
        elif request.url.path.startswith("/oauth/"):
            limited = _enforce_ip_rate_limit(
                request,
                oauth_rate_limiter,
                resolved_settings.auth_rate_limit_window_seconds,
                "Too many OAuth requests",
            )
        elif request.url.path == "/api/client-errors" and request.method == "POST":
            limited = _enforce_ip_rate_limit(
                request,
                client_error_rate_limiter,
                resolved_settings.client_error_rate_limit_window_seconds,
                "Too many client error reports",
            )
        if limited is not None:
            return limited
        return await call_next(request)

    @app.middleware("http")
    async def request_logging_middleware(request: Request, call_next):
        request_id = resolve_request_id(request.headers.get("X-Request-ID"))
        request.state.request_id = request_id
        token = request_id_ctx.set(request_id)
        start = time.perf_counter()
        log_level: str | None = None
        log_message = ""
        status_code = 500
        error_type: str | None = None
        tb_text: str | None = None

        try:
            response = await call_next(request)
        except Exception as exc:  # noqa: BLE001
            log_level = "ERROR"
            log_message = f"Unhandled exception on {request.method} {request.url.path}: {exc}"
            error_type = type(exc).__name__
            tb_text = traceback.format_exc()
            response = JSONResponse(
                status_code=500,
                content={"detail": "Internal Server Error"},
            )
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)

        response.headers["X-Request-ID"] = request_id
        if log_level is None:
            status_code = response.status_code
            log_level = should_log_http_response(
                request.url.path,
                status_code,
                duration_ms,
                resolved_settings.slow_request_threshold_ms,
            )
            if log_level is not None:
                log_message = (
                    f"Slow request: {request.method} {request.url.path} ({duration_ms}ms)"
                    if status_code < 400
                    else f"HTTP {status_code} on {request.method} {request.url.path}"
                )

        if log_level is not None:
            emit_structured_log(
                level=log_level,
                source="backend",
                message=log_message,
                request_id=request_id,
                member_id=getattr(request.state, "member_id", None),
                path=request.url.path,
                method=request.method,
                status_code=status_code,
                duration_ms=duration_ms,
                error_type=error_type,
                traceback=tb_text,
            )

        request_id_ctx.reset(token)
        return response

    def _get_db_session() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _get_db_session

    @app.get("/api/health")
    def health_check(db: Annotated[Session, Depends(get_db)]) -> dict[str, str]:
        db.execute(text("SELECT 1"))
        return {"status": "ok", "database": "ok"}

    app.include_router(auth_router)
    app.include_router(oauth_discovery_router)
    app.include_router(oauth_router)
    app.include_router(oauth_admin_router)
    app.include_router(oauth_admin_connections_router)
    app.include_router(oauth_connections_router)
    app.include_router(api_keys_router)
    app.include_router(admin_router)
    app.include_router(logging_admin_router)
    app.include_router(client_errors_router)
    app.include_router(trackers_router)
    app.include_router(entries_router)
    app.include_router(timers_router)
    app.include_router(events_router)
    app.include_router(presets_router)
    app.include_router(notices_router)
    app.include_router(routine_rules_router)
    app.include_router(workout_muscle_groups_router)
    app.include_router(workout_routines_router)
    app.include_router(stats_router)
    if resolved_settings.app_env == "development" and resolved_settings.dev_auth_bypass:
        app.include_router(dev_auth_router)

    mcp_endpoint = McpStreamableHttpEndpoint(
        mcp_server=mcp_server,
        auth_rate_limiter=mcp_auth_rate_limiter,
        rate_limit_window_seconds=resolved_settings.auth_rate_limit_window_seconds,
    )
    for mcp_path in ("/mcp", "/mcp/"):
        app.add_route(
            mcp_path,
            mcp_endpoint,
            methods=["GET", "POST", "DELETE"],
            include_in_schema=False,
        )

    _register_spa_routes(
        app,
        resolved_settings.frontend_dist_dir,
        public_base_url=resolved_settings.public_base_url,
    )

    return app


app = create_app()
