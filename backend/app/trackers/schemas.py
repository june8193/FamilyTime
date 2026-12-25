import re
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import TrackerCategory, TrackerRole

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


class TrackerMemberCreateRequest(BaseModel):
    """Request body for assigning a Tracker Role to a Member."""

    member_id: int
    role: TrackerRole


class TrackerCreateRequest(BaseModel):
    """Request body for creating a Tracker."""

    category: TrackerCategory = TrackerCategory.BABYCARE
    name: str = Field(min_length=1, max_length=120)
    birth_date: date | None = None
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

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=120)
    birth_date: date | None = None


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


class TrackerElapsedSummarySettingsUpdateRequest(BaseModel):
    """Request body for updating a Tracker's elapsed summary banner keys."""

    elapsed_summary_keys: list[str] | None

    @field_validator("elapsed_summary_keys")
    @classmethod
    def _validate_and_dedupe_keys(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        deduped: list[str] = []
        seen: set[str] = set()
        for raw in v:
            key = raw.strip()
            if not key:
                raise ValueError("elapsed_summary_keys must not contain blank strings")
            if key not in seen:
                seen.add(key)
                deduped.append(key)
        return deduped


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


class WorkoutTemplateFields(BaseModel):
    """Toggle configuration for built-in workout template fields on a custom Activity Type."""

    model_config = ConfigDict(extra="forbid")

    sets: bool = False
    reps: bool = False
    duration_seconds: bool = False
    side: bool = False
    memo: bool = True


class CustomActivityTypeCreateRequest(BaseModel):
    """Request body for creating a custom Activity Type on a Tracker."""

    name: str = Field(min_length=1, max_length=120)
    supports_timer: bool = False
    copy_previous_entry: bool | None = None
    standalone: bool = False
    template_fields: WorkoutTemplateFields | None = None
    color: ActivityColorLiteral | None = None
    muscle_group_id: int | None = None
    field_schema: list[CustomFieldDefinition] = Field(default_factory=list, max_length=30)

    @field_validator("field_schema")
    @classmethod
    def _unique_keys(cls, v: list[CustomFieldDefinition]) -> list[CustomFieldDefinition]:
        return _validate_unique_field_keys(v)


class ActivityTypeUpdateRequest(BaseModel):
    """Request body for updating a built-in override or custom Activity Type."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    supports_timer: bool | None = None
    is_active: bool | None = None
    copy_previous_entry: bool | None = None
    standalone: bool | None = None
    template_fields: WorkoutTemplateFields | None = None
    color: ActivityColorLiteral | None = None
    subtype_colors: dict[str, ActivityColorLiteral | None] | None = None
    muscle_group_id: int | None = None
    field_schema: list[CustomFieldDefinition] | None = Field(default=None, max_length=30)
    core_field_options: dict[str, list[str]] | None = None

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
    copy_previous_entry: bool = False
    standalone: bool = False
    template_fields: WorkoutTemplateFields | None = None
    display_order: int
    color: ActivityColorLiteral | None = None
    subtype_colors: dict[str, ActivityColorLiteral] = Field(default_factory=dict)
    muscle_group_id: int | None = None
    field_schema: dict[str, Any] | list[dict[str, Any]] | None
    core_field_options: dict[str, list[str]] | None = None


class TrackerResponse(BaseModel):
    """Tracker with current Member's role."""

    id: int
    category: TrackerCategory
    name: str
    birth_date: date | None = None
    my_role: TrackerRole
    night_sleep_start: str = "18:00"
    night_sleep_end: str = "05:00"
    elapsed_summary_keys: list[str] | None = None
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
