from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models import TrackerRole

TrackerCategoryLiteral = Literal["babycare"]


class SubjectCreateRequest(BaseModel):
    """Request body for creating a Subject."""

    name: str = Field(min_length=1, max_length=120)
    birth_date: date | None = None


class SubjectUpdateRequest(BaseModel):
    """Request body for updating a Subject."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    birth_date: date | None = None


class SubjectSummaryResponse(BaseModel):
    """Basic Subject information embedded in Tracker responses."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    birth_date: date | None


class TrackerSummaryResponse(BaseModel):
    """Tracker summary with the current Member's role."""

    id: int
    subject_id: int
    category: str
    name: str
    my_role: TrackerRole


class SubjectWithTrackersResponse(BaseModel):
    """Subject paired with its accessible Trackers for the current Member."""

    id: int
    name: str
    birth_date: date | None
    trackers: list[TrackerSummaryResponse]


class TrackerCreateRequest(BaseModel):
    """Request body for creating a Tracker under a Subject."""

    subject_id: int
    category: TrackerCategoryLiteral = "babycare"
    name: str = Field(min_length=1, max_length=120)


class TrackerUpdateRequest(BaseModel):
    """Request body for updating Tracker settings."""

    name: str = Field(min_length=1, max_length=120)


class ActivityTypeResponse(BaseModel):
    """Public representation of a built-in or custom Activity Type."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tracker_id: int | None
    category: str
    code: str
    name: str
    source_type: str
    supports_timer: bool
    display_order: int
    field_schema: dict[str, Any] | list[dict[str, Any]] | None


class TrackerResponse(BaseModel):
    """Tracker with Subject summary and current Member's role."""

    id: int
    subject_id: int
    category: str
    name: str
    my_role: TrackerRole
    subject: SubjectSummaryResponse
    created_at: datetime
    updated_at: datetime


class TrackerDetailResponse(TrackerResponse):
    """Detailed Tracker payload including available Activity Types."""

    activity_types: list[ActivityTypeResponse]


class TrackerMemberResponse(BaseModel):
    """Member's Tracker Role assignment on a Tracker."""

    member_id: int
    email: str
    display_name: str
    role: TrackerRole


class TrackerMemberCreateRequest(BaseModel):
    """Request body for assigning a Tracker Role to a Member."""

    member_id: int
    role: TrackerRole


class TrackerMemberUpdateRequest(BaseModel):
    """Request body for updating a Member's Tracker Role."""

    role: TrackerRole


class MemberDirectoryResponse(BaseModel):
    """Active family Member directory item for Tracker Role assignment."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str
