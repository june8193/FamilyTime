from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class EntryCreateRequest(BaseModel):
    """Request body for creating an Entry."""

    activity_type_id: int
    started_at: datetime
    ended_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] = Field(default_factory=dict)


class EntryUpdateRequest(BaseModel):
    """Request body for updating an Entry (LWW)."""

    started_at: datetime | None = None
    ended_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] | None = None


class TimerStartRequest(BaseModel):
    """Request body for starting an Active Timer."""

    activity_type_id: int
    started_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] = Field(default_factory=dict)


class TimerStopRequest(BaseModel):
    """Request body for stopping an Active Timer."""

    ended_at: datetime | None = None
    started_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] | None = None


class TimerUpdateRequest(BaseModel):
    """Request body for editing an Active Timer."""

    started_at: datetime | None = None
    memo: str | None = Field(default=None, max_length=2000)
    details: dict[str, Any] | None = None


class EntryResponse(BaseModel):
    """Public representation of an Entry with author display names."""

    id: int
    tracker_id: int
    activity_type_id: int
    activity_type_code: str
    activity_type_name: str
    started_at: datetime
    ended_at: datetime | None
    memo: str | None
    details: dict[str, Any]
    created_by: int | None
    created_by_name: str | None
    updated_by: int | None
    updated_by_name: str | None
    deleted_at: datetime | None
    deleted_by: int | None
    deleted_by_name: str | None
    created_at: datetime
    updated_at: datetime


class LatestEntryTemplate(BaseModel):
    """Latest non-deleted Entry details and memo filtered to the current ActivityTypeSpec."""

    details: dict[str, Any] = Field(default_factory=dict)
    memo: str | None = None


class EntryPrefillResponse(BaseModel):
    """Prefill hints derived from recent Entries in a Tracker."""

    breastfeeding_last_side: Literal["좌", "우"] | None = None
    formula_last_amount_ml: int | None = None
    water_last_amount_ml: int | None = None
    latest_by_activity: dict[int, LatestEntryTemplate] = Field(default_factory=dict)


class EntryListResponse(BaseModel):
    """Keyset-paginated list of Entries."""

    items: list[EntryResponse]
    next_cursor: str | None = None
    has_more: bool
