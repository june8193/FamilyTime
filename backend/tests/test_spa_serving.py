from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _make_spa_dist(tmp_path: Path) -> Path:
    dist_dir = tmp_path / "dist"
    assets_dir = dist_dir / "assets"
    assets_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html><body>FamilyTime SPA</body></html>", encoding="utf-8")
    (dist_dir / "manifest.webmanifest").write_text('{"name": "FamilyTime"}', encoding="utf-8")
    (dist_dir / "version.json").write_text(
        '{"version": "1.6.1", "buildId": "build-123"}', encoding="utf-8"
    )
    (assets_dir / "app.js").write_text("console.log('app');", encoding="utf-8")
    return dist_dir


def test_spa_fallback_serves_index_and_static_assets(tmp_path: Path):
    """Non-API routes fall back to index.html while existing static files are served directly."""
    dist_dir = _make_spa_dist(tmp_path)
    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=dist_dir,
        )
    )

    with TestClient(app) as client:
        for path in ("/", "/trackers/123", "/index.html"):
            res = client.get(path)
            assert res.status_code == 200
            assert "FamilyTime SPA" in res.text
            assert res.headers.get("cache-control") == "no-cache"

        version_res = client.get("/version.json")
        assert version_res.status_code == 200
        assert version_res.json() == {"version": "1.6.1", "buildId": "build-123"}
        assert version_res.headers.get("cache-control") == "no-cache"

        manifest_res = client.get("/manifest.webmanifest")
        assert manifest_res.status_code == 200
        assert "FamilyTime" in manifest_res.text
        assert manifest_res.headers.get("cache-control") == "no-cache"

        asset_res = client.get("/assets/app.js")
        assert asset_res.status_code == 200
        assert "console.log('app');" in asset_res.text
        assert asset_res.headers.get("cache-control") == "public, max-age=31536000, immutable"


def test_unknown_api_and_auth_paths_return_404_not_spa(tmp_path: Path):
    """Missing /api/* and /auth/* routes must return 404 instead of SPA index.html."""
    dist_dir = _make_spa_dist(tmp_path)
    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=dist_dir,
        )
    )

    with TestClient(app) as client:
        for path in ("/api/nonexistent", "/api", "/auth/nonexistent", "/auth"):
            res = client.get(path)
            assert res.status_code == 404, f"Expected 404 for {path}, got {res.status_code}"
            assert "FamilyTime SPA" not in res.text
