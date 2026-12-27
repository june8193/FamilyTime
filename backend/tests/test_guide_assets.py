import json
import struct
from pathlib import Path

from app.config import REPO_ROOT

GUIDE_SCREENSHOT_TABS = ("baby", "diet", "workout", "timer", "aicopy")
GUIDE_SCREENSHOT_THEMES = ("light", "dark")
MAX_SCREENSHOT_BYTES = 250 * 1024
MIN_SCREENSHOT_BYTES = 1024


def _read_png_dimensions(data: bytes) -> tuple[int, int]:
    assert data.startswith(b"\x89PNG\r\n\x1a\n"), "Invalid PNG signature"
    assert data[12:16] == b"IHDR", "Missing IHDR chunk"
    width, height = struct.unpack(">II", data[16:24])
    return width, height


def _read_webp_dimensions(data: bytes) -> tuple[int, int]:
    assert len(data) >= 30, "WebP file too short"
    assert data[:4] == b"RIFF" and data[8:12] == b"WEBP", "Invalid WebP RIFF header"
    declared_size = struct.unpack("<I", data[4:8])[0]
    assert declared_size + 8 == len(data), "WebP RIFF chunk size mismatch"

    chunk_type = data[12:16]
    if chunk_type == b"VP8X":
        width = int.from_bytes(data[24:27], "little") + 1
        height = int.from_bytes(data[27:30], "little") + 1
        return width, height
    if chunk_type == b"VP8 ":
        assert data[23:26] == b"\x9d\x01\x2a", "Invalid VP8 frame start code"
        width = struct.unpack("<H", data[26:28])[0] & 0x3FFF
        height = struct.unpack("<H", data[28:30])[0] & 0x3FFF
        return width, height
    if chunk_type == b"VP8L":
        assert data[20] == 0x2F, "Invalid VP8L signature byte"
        bits = struct.unpack("<I", data[21:25])[0]
        width = (bits & 0x3FFF) + 1
        height = ((bits >> 14) & 0x3FFF) + 1
        return width, height
    raise AssertionError(f"Unsupported WebP chunk type: {chunk_type!r}")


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


def test_guide_screenshots_exist_with_valid_webp_headers_consistent_dimensions_and_budget():
    """All 5 feature tabs have light/dark WebP screenshots with identical mobile portrait size."""
    screenshots_dir = REPO_ROOT / "frontend" / "src" / "guide" / "screenshots"
    dimensions_by_file: dict[str, tuple[int, int]] = {}

    for tab in GUIDE_SCREENSHOT_TABS:
        for theme in GUIDE_SCREENSHOT_THEMES:
            filename = f"{tab}-{theme}.webp"
            path = screenshots_dir / filename
            assert path.is_file(), f"Missing screenshot asset: {filename}"

            data = path.read_bytes()
            assert MIN_SCREENSHOT_BYTES < len(data) <= MAX_SCREENSHOT_BYTES, (
                f"{filename} size {len(data)} bytes outside "
                f"({MIN_SCREENSHOT_BYTES}, {MAX_SCREENSHOT_BYTES}]"
            )
            width, height = _read_webp_dimensions(data)
            assert width > 0 and height > 0 and width < height, (
                f"{filename} must be mobile portrait, got {width}x{height}"
            )
            dimensions_by_file[filename] = (width, height)

    unique_dims = set(dimensions_by_file.values())
    assert len(unique_dims) == 1, f"Inconsistent screenshot dimensions: {dimensions_by_file}"
