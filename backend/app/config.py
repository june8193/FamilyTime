from pathlib import Path
from typing import Literal

from fastapi import Request
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    """Application configuration loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "production"] = "development"
    port: int = 8101
    database_url: str = f"sqlite:///{BACKEND_DIR / 'familytime.db'}"
    frontend_dist_dir: Path = REPO_ROOT / "frontend" / "dist"

    initial_admin_emails: str = ""
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8101/auth/google/callback"
    session_cookie_name: str = "familytime_session"
    session_ttl_days: int = 180
    session_cookie_secure: bool = True
    oauth_state_secret: str = ""
    dev_auth_bypass: bool = False
    auth_rate_limit_max_requests: int = 20
    auth_rate_limit_window_seconds: int = 60

    def parsed_initial_admin_emails(self) -> list[str]:
        """Return normalized, deduplicated initial System Admin email addresses."""
        seen: set[str] = set()
        emails: list[str] = []
        for raw in self.initial_admin_emails.split(","):
            normalized = raw.strip().lower()
            if normalized and normalized not in seen:
                seen.add(normalized)
                emails.append(normalized)
        return emails


def get_settings_from_app(request: Request) -> Settings:
    """Retrieve Settings attached to FastAPI app state."""
    return request.app.state.settings
