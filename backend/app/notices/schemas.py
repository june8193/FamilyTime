from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator

MAX_NOTICES_PER_TRACKER = 20
MAX_NOTICE_CONTENT_LENGTH = 300

NoticeLevel = Literal["normal", "warn"]


class _NoticeContentValidatorMixin(BaseModel):
    """Shared content normalization and length validation for Notice payloads."""

    @field_validator("content", check_fields=False)
    @classmethod
    def _validate_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("content must not be blank")
        if len(stripped) > MAX_NOTICE_CONTENT_LENGTH:
            raise ValueError(f"content must be at most {MAX_NOTICE_CONTENT_LENGTH} characters")
        return stripped


class NoticeCreateRequest(_NoticeContentValidatorMixin):
    """Request body for creating a TrackerNotice."""

    content: str
    level: NoticeLevel = "normal"


class NoticeUpdateRequest(_NoticeContentValidatorMixin):
    """Request body for partially updating a TrackerNotice."""

    content: str | None = None
    level: NoticeLevel | None = None


class NoticeReorderRequest(BaseModel):
    """Request body for reordering all notices of a Tracker."""

    notice_ids: list[int]


class NoticeResponse(BaseModel):
    """Public representation of a TrackerNotice."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tracker_id: int
    content: str
    level: NoticeLevel
    display_order: int
    created_by: int | None
    updated_by: int | None
    created_at: datetime
    updated_at: datetime
