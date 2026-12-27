import json
import struct
from pathlib import Path

from app.config import REPO_ROOT


def _read_png_dimensions(data: bytes) -> tuple[int, int]:
    assert data.startswith(b"\x89PNG\r\n\x1a\n"), "Invalid PNG signature"
    assert data[12:16] == b"IHDR", "Missing IHDR chunk"
    width, height = struct.unpack(">II", data[16:24])
    return width, height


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

    og_path = Path(REPO_ROOT / "frontend" / "public" / "og-guide.png")
    assert _read_png_dimensions(og_path.read_bytes()) == (1200, 630)

    manifest = json.loads(
        (REPO_ROOT / "frontend" / "public" / "manifest.webmanifest").read_text(encoding="utf-8")
    )
    assert manifest["background_color"].upper() == "#FAF8F5"
    assert manifest["theme_color"].upper() == "#FAF8F5"
