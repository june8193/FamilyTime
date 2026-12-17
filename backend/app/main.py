from collections.abc import Generator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings
from app.db import create_db_engine, get_db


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
        yield
        engine.dispose()

    app = FastAPI(title="FamilyTime", lifespan=lifespan)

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

    _register_spa_routes(app, resolved_settings.frontend_dist_dir)

    return app


app = create_app()
