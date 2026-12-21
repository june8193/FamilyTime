import re
from pathlib import Path
from typing import Literal

from fastapi import Request
from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
_SCHEDULE_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


class Settings(BaseSettings):
    """Application configuration loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "production"] = "development"
    port: int = 8101
    database_url: str = ""
    frontend_dist_dir: Path = REPO_ROOT / "frontend" / "dist"
    backup_dir: Path = REPO_ROOT / "data" / "backups"
    backup_schedule_time: str = "04:00"
    backup_max_count: int = Field(default=30, ge=1)
    log_dir: Path = REPO_ROOT / "data" / "logs"
    log_retention_days: int = Field(default=30, ge=1)
    logging_config_path: Path = REPO_ROOT / "data" / "logging_config.json"
    slow_request_threshold_ms: float = Field(default=1000.0, gt=0)

    @field_validator("backup_schedule_time")
    @classmethod
    def _validate_backup_schedule_time(cls, value: str) -> str:
        if not _SCHEDULE_TIME_RE.match(value):
            raise ValueError("backup_schedule_time must be in HH:MM 24-hour format (00:00-23:59)")
        return value

    @model_validator(mode="after")
    def _resolve_default_database_url(self) -> "Settings":
        if not self.database_url:
            db_filename = "familytime.db" if self.app_env == "production" else "familytime_dev.db"
            self.database_url = f"sqlite:///{REPO_ROOT / 'data' / db_filename}"
        return self

    initial_admin_emails: str = ""
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8101/auth/google/callback"
    public_base_url: str = ""
    oauth_dcr_ttl_hours: int = Field(default=24, ge=1)
    session_cookie_name: str = "familytime_session"
    session_ttl_days: int = 180
    session_cookie_secure: bool = True
    oauth_state_secret: str = ""
    dev_auth_bypass: bool = False
    auth_rate_limit_max_requests: int = 20
    auth_rate_limit_window_seconds: int = 60
    client_error_rate_limit_max_requests: int = 30
    client_error_rate_limit_window_seconds: int = 60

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
