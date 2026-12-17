import asyncio
import contextlib
import secrets
from collections.abc import Generator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import inspect, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.auth.admin_router import admin_router
from app.auth.dev_router import dev_auth_router
from app.auth.rate_limit import IpRateLimiter, extract_client_ip
from app.auth.router import auth_router
from app.backup import daily_backup_loop
from app.config import Settings
from app.db import create_db_engine, get_db, resolve_sqlite_file_path
from app.entries import entries_router, events_router, timers_router
from app.entries.sse import init_sse_broker
from app.migrations import run_startup_migrations_with_backup
from app.models import Member
from app.presets import presets_router
from app.stats import stats_router
from app.trackers import trackers_router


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


def _register_spa_routes(app: FastAPI, dist_dir: Path) -> None:
    """Serve built SPA static assets and index.html fallback without shadowing /api or /auth."""
    dist_root = dist_dir.resolve()
    index_html = dist_root / "index.html"
    if not index_html.is_file():
        return

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path in ("api", "auth") or full_path.startswith(("api/", "auth/")):
            raise HTTPException(status_code=404, detail="Not Found")

        if full_path:
            candidate = (dist_root / full_path).resolve()
            if candidate.is_relative_to(dist_root) and candidate.is_file():
                return FileResponse(candidate)

        return FileResponse(index_html)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    resolved_settings = settings or Settings()
    engine = create_db_engine(resolved_settings.database_url)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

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
        try:
            yield
        finally:
            if backup_task is not None:
                backup_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await backup_task
            engine.dispose()

    app = FastAPI(title="FamilyTime", lifespan=lifespan)
    init_sse_broker(app)
    app.state.settings = resolved_settings
    app.state.oauth_state_secret = (
        resolved_settings.oauth_state_secret or secrets.token_urlsafe(32)
    )
    rate_limiter = IpRateLimiter(
        max_requests=resolved_settings.auth_rate_limit_max_requests,
        window_seconds=resolved_settings.auth_rate_limit_window_seconds,
    )

    @app.middleware("http")
    async def auth_rate_limit_middleware(request: Request, call_next):
        if request.url.path.startswith("/auth/"):
            client_ip = extract_client_ip(request)
            if not rate_limiter.allow(client_ip):
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many authentication requests"},
                    headers={"Retry-After": str(resolved_settings.auth_rate_limit_window_seconds)},
                )
        return await call_next(request)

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
    app.include_router(admin_router)
    app.include_router(trackers_router)
    app.include_router(entries_router)
    app.include_router(timers_router)
    app.include_router(events_router)
    app.include_router(presets_router)
    app.include_router(stats_router)
    if resolved_settings.app_env == "development" and resolved_settings.dev_auth_bypass:
        app.include_router(dev_auth_router)

    _register_spa_routes(app, resolved_settings.frontend_dist_dir)

    return app


app = create_app()
