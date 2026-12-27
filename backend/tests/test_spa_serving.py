import json
import struct
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import REPO_ROOT, Settings
from app.main import create_app

_MINIMAL_PNG_1X1 = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _make_spa_dist(tmp_path: Path) -> Path:
    dist_dir = tmp_path / "dist"
    assets_dir = dist_dir / "assets"
    guide_dir = dist_dir / "guide"
    assets_dir.mkdir(parents=True)
    guide_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html><body>FamilyTime SPA</body></html>", encoding="utf-8")
    (dist_dir / "manifest.webmanifest").write_text('{"name": "FamilyTime"}', encoding="utf-8")
    (dist_dir / "version.json").write_text(
        '{"version": "1.6.1", "buildId": "build-123"}', encoding="utf-8"
    )
    (dist_dir / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
    (dist_dir / "og-guide.png").write_bytes(_MINIMAL_PNG_1X1)
    (guide_dir / "index.html").write_text(
        (
            "<!doctype html><html lang=\"ko\"><head>"
            '<meta name="robots" content="noindex, nofollow" />'
            '<meta property="og:title" content="FamilyTime Guide" />'
            '<meta property="og:description" content="Guide description" />'
            '<meta property="og:image" content="/og-guide.png" />'
            '<meta name="twitter:card" content="summary_large_image" />'
            "</head><body>FamilyTime Guide Page</body></html>"
        ),
        encoding="utf-8",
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


def _read_png_dimensions(data: bytes) -> tuple[int, int]:
    assert data.startswith(b"\x89PNG\r\n\x1a\n"), "Invalid PNG signature"
    assert data[12:16] == b"IHDR", "Missing IHDR chunk"
    width, height = struct.unpack(">II", data[16:24])
    return width, height


def test_public_guide_routes_serve_guide_html_without_auth_and_with_noindex_headers(tmp_path: Path):
    """/guide, /guide/, and /guide/index.html return 200 directly with noindex and no-cache headers."""
    dist_dir = _make_spa_dist(tmp_path)
    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=dist_dir,
        )
    )

    with TestClient(app) as client:
        for path in ("/guide", "/guide/", "/guide/index.html"):
            res = client.get(path, follow_redirects=False)
            assert res.status_code == 200, f"Expected 200 for {path}, got {res.status_code}"
            assert "FamilyTime Guide Page" in res.text
            assert "FamilyTime SPA" not in res.text
            assert res.headers.get("cache-control") == "no-cache"
            assert res.headers.get("x-robots-tag") == "noindex, nofollow"

        robots_res = client.get("/robots.txt")
        assert robots_res.status_code == 200
        assert "Disallow: /" in robots_res.text
        assert robots_res.headers.get("cache-control") == "no-cache"

        og_res = client.get("/og-guide.png")
        assert og_res.status_code == 200
        assert og_res.headers.get("content-type") == "image/png"
        assert _read_png_dimensions(og_res.content) == (1, 1)


def test_guide_static_sources_contain_og_meta_robots_valid_png_and_warm_paper_manifest():
    """Committed /guide HTML, robots.txt, 1200x630 PNG OG image, and manifest satisfy the spec."""
    guide_html = (REPO_ROOT / "frontend" / "guide" / "index.html").read_text(encoding="utf-8")
    assert 'property="og:title"' in guide_html
    assert 'property="og:description"' in guide_html
    assert 'property="og:image"' in guide_html
    assert 'name="twitter:card"' in guide_html
    assert 'name="robots" content="noindex, nofollow"' in guide_html

    robots_txt = (REPO_ROOT / "frontend" / "public" / "robots.txt").read_text(encoding="utf-8")
    assert "Disallow: /" in robots_txt

    og_bytes = (REPO_ROOT / "frontend" / "public" / "og-guide.png").read_bytes()
    assert _read_png_dimensions(og_bytes) == (1200, 630)

    manifest = json.loads(
        (REPO_ROOT / "frontend" / "public" / "manifest.webmanifest").read_text(encoding="utf-8")
    )
    assert manifest["background_color"].upper() == "#FAF8F5"
    assert manifest["theme_color"].upper() == "#FAF8F5"
