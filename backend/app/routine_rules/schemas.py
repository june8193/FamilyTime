import re
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import SourceActivityFilters

MAX_ROUTINE_RULES_PER_TRACKER = 30
HHMM_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

RoutineRuleIntent = Literal["recommended", "restricted"]
RoutineRuleType = Literal["elapsed_interval", "daily_window"]
RoutineRuleAnchor = Literal["start", "end_or_start"]


def _validate_hhmm(value: str) -> str:
    if not HHMM_PATTERN.fullmatch(value):
        raise ValueError("time must be in HH:MM format (00:00-23:59)")
    return value


TimeOfDay = Annotated[str, AfterValidator(_validate_hhmm)]


def _validate_time_window(
    start: str | None,
    end: str | None,
    *,
    required: bool,
    label: str,
) -> None:
    if required and (start is None or end is None):
        raise ValueError(f"{label} requires both start and end")
    if (start is None) != (end is None):
        raise ValueError(f"{label} start and end must both be set or both null")
    if start is not None:
        _validate_hhmm(start)
        _validate_hhmm(end)  # type: ignore[arg-type]
        if start == end:
            raise ValueError(f"{label} start and end must differ")


@dataclass(frozen=True)
class RoutineRuleState:
    """Normalized rule configuration used for cross-field invariant validation."""

    name: str
    rule_type: RoutineRuleType
    source_activity_type_ids: list[int]
    source_activity_filters: SourceActivityFilters
    anchor: RoutineRuleAnchor | None
    min_minutes: int | None
    max_minutes: int | None
    active_window_start: str | None
    active_window_end: str | None
    daily_start: str | None
    daily_end: str | None

    def validate(self) -> None:
        """Enforce cross-field invariants for elapsed_interval and daily_window rules."""
        if not self.name.strip():
            raise ValueError("name must not be blank")

        if self.rule_type == "elapsed_interval":
            if not self.source_activity_type_ids:
                raise ValueError("elapsed_interval requires at least one source_activity_type_ids")
            allowed_source_keys = {str(aid) for aid in self.source_activity_type_ids}
            for aid_key, field_map in self.source_activity_filters.items():
                if aid_key not in allowed_source_keys:
                    raise ValueError(
                        "source_activity_filters keys must belong to source_activity_type_ids"
                    )
                for field_key, values in field_map.items():
                    if not values:
                        raise ValueError(
                            f"source_activity_filters[{aid_key}][{field_key}] must not be empty"
                        )
            if self.anchor is None:
                raise ValueError("elapsed_interval requires anchor")
            if self.min_minutes is None or self.min_minutes < 1 or self.min_minutes > 2880:
                raise ValueError("elapsed_interval requires min_minutes between 1 and 2880")
            if self.max_minutes is not None and (
                self.max_minutes <= self.min_minutes or self.max_minutes > 2880
            ):
                raise ValueError("max_minutes must satisfy min_minutes < max_minutes <= 2880")
            _validate_time_window(
                self.active_window_start,
                self.active_window_end,
                required=False,
                label="active_window",
            )
            if self.daily_start is not None or self.daily_end is not None:
                raise ValueError("elapsed_interval must not set daily_start or daily_end")
            return

        if self.source_activity_type_ids:
            raise ValueError("daily_window requires empty source_activity_type_ids")
        if self.source_activity_filters:
            raise ValueError("daily_window requires empty source_activity_filters")
        _validate_time_window(
            self.daily_start,
            self.daily_end,
            required=True,
            label="daily_window",
        )
        if (
            self.anchor is not None
            or self.min_minutes is not None
            or self.max_minutes is not None
            or self.active_window_start is not None
            or self.active_window_end is not None
        ):
            raise ValueError("daily_window must not set elapsed_interval fields")


class _RoutineRuleValidatorsMixin(BaseModel):
    """Shared field normalization for RoutineRule create and update payloads."""

    @field_validator("name", check_fields=False)
    @classmethod
    def _strip_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        if not stripped:
            raise ValueError("name must not be blank")
        return stripped

    @field_validator("message", check_fields=False)
    @classmethod
    def _strip_message(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip() or None

    @field_validator("source_activity_type_ids", "target_activity_type_ids", check_fields=False)
    @classmethod
    def _dedupe_ids(cls, v: list[int] | None) -> list[int] | None:
        if v is None:
            return None
        return list(dict.fromkeys(v))

    @field_validator("source_activity_filters", check_fields=False)
    @classmethod
    def _normalize_source_activity_filters(
        cls, v: SourceActivityFilters | None
    ) -> SourceActivityFilters | None:
        if v is None:
            return None
        normalized: dict[str, dict[str, list[str]]] = {}
        for aid_key, field_map in v.items():
            if not field_map:
                continue
            normalized[aid_key] = {
                field_key: list(dict.fromkeys(values))
                for field_key, values in field_map.items()
            }
        return normalized


class RoutineRuleCreateRequest(_RoutineRuleValidatorsMixin):
    """Request body for creating a RoutineRule."""

    name: str = Field(min_length=1, max_length=80)
    intent: RoutineRuleIntent
    rule_type: RoutineRuleType
    source_activity_type_ids: list[int] = Field(default_factory=list)
    source_activity_filters: SourceActivityFilters = Field(default_factory=dict)
    target_activity_type_ids: list[int] = Field(default_factory=list)
    anchor: RoutineRuleAnchor | None = None
    min_minutes: int | None = None
    max_minutes: int | None = None
    active_window_start: TimeOfDay | None = None
    active_window_end: TimeOfDay | None = None
    daily_start: TimeOfDay | None = None
    daily_end: TimeOfDay | None = None
    message: str | None = Field(default=None, max_length=160)
    is_enabled: bool = True

    @model_validator(mode="after")
    def _validate_cross_fields(self) -> "RoutineRuleCreateRequest":
        RoutineRuleState(
            name=self.name,
            rule_type=self.rule_type,
            source_activity_type_ids=self.source_activity_type_ids,
            source_activity_filters=self.source_activity_filters,
            anchor=self.anchor,
            min_minutes=self.min_minutes,
            max_minutes=self.max_minutes,
            active_window_start=self.active_window_start,
            active_window_end=self.active_window_end,
            daily_start=self.daily_start,
            daily_end=self.daily_end,
        ).validate()
        return self


class RoutineRuleUpdateRequest(_RoutineRuleValidatorsMixin):
    """Request body for partially updating a RoutineRule."""

    name: str | None = Field(default=None, min_length=1, max_length=80)
    intent: RoutineRuleIntent | None = None
    rule_type: RoutineRuleType | None = None
    source_activity_type_ids: list[int] | None = None
    source_activity_filters: SourceActivityFilters | None = None
    target_activity_type_ids: list[int] | None = None
    anchor: RoutineRuleAnchor | None = None
    min_minutes: int | None = None
    max_minutes: int | None = None
    active_window_start: TimeOfDay | None = None
    active_window_end: TimeOfDay | None = None
    daily_start: TimeOfDay | None = None
    daily_end: TimeOfDay | None = None
    message: str | None = Field(default=None, max_length=160)
    is_enabled: bool | None = None


class RoutineRuleReorderRequest(BaseModel):
    """Request body for reordering all routine rules of a Tracker."""

    rule_ids: list[int]


class RoutineRuleResponse(BaseModel):
    """Public representation of a RoutineRule."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tracker_id: int
    name: str
    intent: RoutineRuleIntent
    rule_type: RoutineRuleType
    source_activity_type_ids: list[int]
    source_activity_filters: SourceActivityFilters
    target_activity_type_ids: list[int]
    anchor: RoutineRuleAnchor | None
    min_minutes: int | None
    max_minutes: int | None
    active_window_start: str | None
    active_window_end: str | None
    daily_start: str | None
    daily_end: str | None
    message: str | None
    is_enabled: bool
    display_order: int
    created_by: int | None
    updated_by: int | None
    created_at: datetime
    updated_at: datetime
