import re
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import TrackerRole

TrackerCategoryLiteral = Literal["babycare"]
ActivityColorLiteral = Literal[
    "indigo",
    "sky",
    "amber",
    "orange",
    "emerald",
    "teal",
    "rose",
    "red",
    "cyan",
    "violet",
    "olive",
    "slate",
    "yellow",
    "brown",
    "pink",
]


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
    night_sleep_start: str = "18:00"
    night_sleep_end: str = "05:00"


class SubjectWithTrackersResponse(BaseModel):
    """Subject paired with its accessible Trackers for the current Member."""

    id: int
    name: str
    birth_date: date | None
    trackers: list[TrackerSummaryResponse]


class TrackerMemberCreateRequest(BaseModel):
    """Request body for assigning a Tracker Role to a Member."""

    member_id: int
    role: TrackerRole


class TrackerCreateRequest(BaseModel):
    """Request body for creating a Tracker under a Subject."""

    subject_id: int
    category: TrackerCategoryLiteral = "babycare"
    name: str = Field(min_length=1, max_length=120)
    members: list[TrackerMemberCreateRequest] = Field(default_factory=list)

    @field_validator("members")
    @classmethod
    def _unique_member_ids(
        cls, v: list[TrackerMemberCreateRequest]
    ) -> list[TrackerMemberCreateRequest]:
        seen: set[int] = set()
        for item in v:
            if item.member_id in seen:
                raise ValueError(f"Duplicate member_id: {item.member_id}")
            seen.add(item.member_id)
        return v


class TrackerUpdateRequest(BaseModel):
    """Request body for updating Tracker settings."""

    name: str = Field(min_length=1, max_length=120)


_HHMM_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class TrackerSleepSettingsUpdateRequest(BaseModel):
    """Request body for updating a Tracker's night sleep classification window."""

    night_sleep_start: str
    night_sleep_end: str

    @field_validator("night_sleep_start", "night_sleep_end")
    @classmethod
    def _validate_hhmm(cls, v: str) -> str:
        if not _HHMM_PATTERN.fullmatch(v):
            raise ValueError("time must be in HH:MM format (00:00-23:59)")
        return v

    @model_validator(mode="after")
    def _validate_distinct(self) -> "TrackerSleepSettingsUpdateRequest":
        if self.night_sleep_start == self.night_sleep_end:
            raise ValueError("night_sleep_start and night_sleep_end must differ")
        return self


class CustomFieldDefinition(BaseModel):
    """Schema definition for a single field on a custom Activity Type."""

    key: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=80)
    type: Literal["number", "text", "select", "boolean"]
    required: bool = False
    unit: str | None = Field(default=None, max_length=24)
    options: list[str] | None = None
    display_mode: Literal["chip", "dropdown"] | None = None

    @field_validator("key")
    @classmethod
    def _validate_key(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped or not re.fullmatch(r"[a-zA-Z0-9_]+", stripped):
            raise ValueError("Field key must contain only letters, digits, and underscores")
        return stripped

    @field_validator("label")
    @classmethod
    def _validate_label(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Field label must not be blank")
        return stripped

    @model_validator(mode="after")
    def _validate_type_specific(self) -> "CustomFieldDefinition":
        if self.type == "number":
            self.unit = self.unit.strip() if self.unit else None
            if self.unit == "":
                self.unit = None
        else:
            self.unit = None

        if self.type == "select":
            raw_opts = self.options or []
            cleaned: list[str] = []
            seen: set[str] = set()
            for opt in raw_opts:
                s = opt.strip()
                if s and s not in seen:
                    cleaned.append(s)
                    seen.add(s)
            if not cleaned:
                raise ValueError("Select field must have at least one non-blank option")
            self.options = cleaned
            self.display_mode = self.display_mode or "chip"
        else:
            self.options = None
            self.display_mode = None

        return self


def _validate_unique_field_keys(
    fields: list[CustomFieldDefinition],
) -> list[CustomFieldDefinition]:
    seen: set[str] = set()
    for field in fields:
        if field.key in seen:
            raise ValueError(f"Duplicate field key: {field.key}")
        seen.add(field.key)
    return fields


class CustomActivityTypeCreateRequest(BaseModel):
    """Request body for creating a custom Activity Type on a Tracker."""

    name: str = Field(min_length=1, max_length=120)
    supports_timer: bool = False
    color: ActivityColorLiteral | None = None
    field_schema: list[CustomFieldDefinition] = Field(default_factory=list, max_length=30)

    @field_validator("field_schema")
    @classmethod
    def _unique_keys(cls, v: list[CustomFieldDefinition]) -> list[CustomFieldDefinition]:
        return _validate_unique_field_keys(v)


class CustomActivityTypeUpdateRequest(BaseModel):
    """Request body for updating or deactivating a custom Activity Type."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    supports_timer: bool | None = None
    is_active: bool | None = None
    color: ActivityColorLiteral | None = None
    field_schema: list[CustomFieldDefinition] | None = Field(default=None, max_length=30)

    @field_validator("field_schema")
    @classmethod
    def _unique_keys(cls, v: list[CustomFieldDefinition] | None) -> list[CustomFieldDefinition] | None:
        if v is None:
            return None
        return _validate_unique_field_keys(v)


class ActivityTypeColorsUpdateRequest(BaseModel):
    """Request body for updating representative and subtype colors of an Activity Type."""

    color: ActivityColorLiteral | None = None
    subtype_colors: dict[str, ActivityColorLiteral | None] | None = None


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
    is_active: bool
    display_order: int
    color: ActivityColorLiteral | None = None
    subtype_colors: dict[str, ActivityColorLiteral] = Field(default_factory=dict)
    field_schema: dict[str, Any] | list[dict[str, Any]] | None


class TrackerResponse(BaseModel):
    """Tracker with Subject summary and current Member's role."""

    id: int
    subject_id: int
    category: str
    name: str
    my_role: TrackerRole
    night_sleep_start: str = "18:00"
    night_sleep_end: str = "05:00"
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


class TrackerMemberUpdateRequest(BaseModel):
    """Request body for updating a Member's Tracker Role."""

    role: TrackerRole


class MemberDirectoryResponse(BaseModel):
    """Active family Member directory item for Tracker Role assignment."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str
