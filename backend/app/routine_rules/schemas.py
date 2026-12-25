import re
from dataclasses import dataclass
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import ActivityFilters, ensure_utc

MAX_ROUTINE_RULES_PER_TRACKER = 30
HHMM_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
DATE_KEY_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")

RoutineRuleIntent = Literal["recommended", "restricted"]
RoutineRuleType = Literal[
    "elapsed_interval",
    "daily_window",
    "count_interval",
    "consecutive_days",
    "daily_goal",
    "temporary_guide",
]
RoutineRuleAnchor = Literal["start", "end_or_start"]
RoutineRuleTargetUnit = Literal["sets", "entries"]


def _validate_hhmm(value: str) -> str:
    if not HHMM_PATTERN.fullmatch(value):
        raise ValueError("time must be in HH:MM format (00:00-23:59)")
    return value


def _validate_date_key(value: str) -> str:
    if not DATE_KEY_PATTERN.fullmatch(value):
        raise ValueError("activated_date must be in YYYY-MM-DD format")
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("activated_date must be a valid calendar date") from exc
    return value


TimeOfDay = Annotated[str, AfterValidator(_validate_hhmm)]
ActivatedDate = Annotated[str, AfterValidator(_validate_date_key)]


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


def _validate_filter_side(
    activity_type_ids: list[int],
    filters: ActivityFilters,
    *,
    rule_type: RoutineRuleType,
    field_name: str,
    ids_name: str,
    require_ids: bool = True,
) -> None:
    if require_ids and not activity_type_ids:
        raise ValueError(f"{rule_type} requires at least one {ids_name}")
    allowed_keys = {str(aid) for aid in activity_type_ids}
    for aid_key, field_map in filters.items():
        if aid_key not in allowed_keys:
            raise ValueError(f"{field_name} keys must belong to {ids_name}")
        for field_key, values in field_map.items():
            if not values or any(not val.strip() for val in values):
                raise ValueError(f"{field_name}[{aid_key}][{field_key}] must not be empty")


def _canonical_filter_sets(
    filters: ActivityFilters,
) -> dict[str, dict[str, frozenset[str]]]:
    return {
        aid_key: {
            field_key: frozenset(values)
            for field_key, values in field_map.items()
            if values
        }
        for aid_key, field_map in filters.items()
        if any(field_map.values())
    }


@dataclass(frozen=True)
class RoutineRuleState:
    """Normalized rule configuration used for cross-field invariant validation."""

    name: str
    intent: RoutineRuleIntent
    rule_type: RoutineRuleType
    source_activity_type_ids: list[int]
    source_activity_filters: ActivityFilters
    target_activity_type_ids: list[int]
    target_activity_filters: ActivityFilters
    target_count: int | None
    anchor: RoutineRuleAnchor | None
    min_minutes: int | None
    max_minutes: int | None
    active_window_start: str | None
    active_window_end: str | None
    daily_start: str | None
    daily_end: str | None
    max_consecutive_days: int | None
    rest_days: int | None
    target_unit: RoutineRuleTargetUnit | None = None
    activated_date: str | None = None
    expires_at: datetime | None = None

    def validate(self) -> None:
        """Enforce cross-field invariants across all RoutineRule types."""
        if not self.name.strip():
            raise ValueError("name must not be blank")

        if self.rule_type == "temporary_guide":
            if self.expires_at is None:
                raise ValueError("temporary_guide requires expires_at")
            if (
                self.source_activity_type_ids
                or self.target_activity_type_ids
                or self.source_activity_filters
                or self.target_activity_filters
            ):
                raise ValueError(
                    "temporary_guide requires empty source and target Activity Type IDs and filters"
                )
            _validate_time_window(
                self.active_window_start,
                self.active_window_end,
                required=False,
                label="active_window",
            )
            if (
                self.anchor is not None
                or self.min_minutes is not None
                or self.max_minutes is not None
                or self.daily_start is not None
                or self.daily_end is not None
                or self.target_count is not None
                or self.max_consecutive_days is not None
                or self.rest_days is not None
                or self.target_unit is not None
                or self.activated_date is not None
            ):
                raise ValueError(
                    "temporary_guide must not set anchor, min_minutes, max_minutes, daily_start, "
                    "daily_end, target_count, max_consecutive_days, rest_days, target_unit, or "
                    "activated_date fields"
                )
            return

        if self.rule_type == "daily_goal":
            if self.intent != "recommended":
                raise ValueError("daily_goal requires intent='recommended'")
            _validate_filter_side(
                self.source_activity_type_ids,
                self.source_activity_filters,
                rule_type=self.rule_type,
                field_name="source_activity_filters",
                ids_name="source_activity_type_ids",
            )
            if self.target_activity_filters:
                raise ValueError("daily_goal requires empty target_activity_filters")
            if self.target_count is None or self.target_count < 1 or self.target_count > 99:
                raise ValueError("daily_goal requires target_count between 1 and 99")
            if self.target_unit not in ("sets", "entries"):
                raise ValueError("daily_goal requires target_unit 'sets' or 'entries'")
            if self.activated_date is not None:
                _validate_date_key(self.activated_date)
            if (
                self.anchor is not None
                or self.min_minutes is not None
                or self.max_minutes is not None
                or self.active_window_start is not None
                or self.active_window_end is not None
                or self.daily_start is not None
                or self.daily_end is not None
                or self.max_consecutive_days is not None
                or self.rest_days is not None
            ):
                raise ValueError(
                    "daily_goal must not set anchor, min_minutes, max_minutes, active_window, "
                    "daily_window, max_consecutive_days, or rest_days fields"
                )
            return

        if self.target_unit is not None or self.activated_date is not None:
            raise ValueError(f"{self.rule_type} must not set target_unit or activated_date")

        if self.rule_type == "consecutive_days":
            if self.intent != "restricted":
                raise ValueError("consecutive_days requires intent='restricted'")
            _validate_filter_side(
                self.source_activity_type_ids,
                self.source_activity_filters,
                rule_type=self.rule_type,
                field_name="source_activity_filters",
                ids_name="source_activity_type_ids",
            )
            if self.target_activity_filters:
                raise ValueError("consecutive_days requires empty target_activity_filters")
            if (
                self.max_consecutive_days is None
                or self.max_consecutive_days < 1
                or self.max_consecutive_days > 90
            ):
                raise ValueError("consecutive_days requires max_consecutive_days between 1 and 90")
            if self.rest_days is None or self.rest_days < 1 or self.rest_days > 90:
                raise ValueError("consecutive_days requires rest_days between 1 and 90")
            if (
                self.target_count is not None
                or self.anchor is not None
                or self.min_minutes is not None
                or self.max_minutes is not None
                or self.active_window_start is not None
                or self.active_window_end is not None
                or self.daily_start is not None
                or self.daily_end is not None
            ):
                raise ValueError(
                    "consecutive_days must not set target_count, anchor, min_minutes, "
                    "max_minutes, active_window, or daily_window fields"
                )
            return

        if self.max_consecutive_days is not None or self.rest_days is not None:
            raise ValueError(f"{self.rule_type} must not set max_consecutive_days or rest_days")

        if self.rule_type == "elapsed_interval":
            _validate_filter_side(
                self.source_activity_type_ids,
                self.source_activity_filters,
                rule_type=self.rule_type,
                field_name="source_activity_filters",
                ids_name="source_activity_type_ids",
            )
            if self.target_activity_filters:
                raise ValueError("elapsed_interval requires empty target_activity_filters")
            if self.target_count is not None:
                raise ValueError("elapsed_interval must not set target_count")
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

        if self.rule_type == "count_interval":
            _validate_filter_side(
                self.source_activity_type_ids,
                self.source_activity_filters,
                rule_type=self.rule_type,
                field_name="source_activity_filters",
                ids_name="source_activity_type_ids",
            )
            _validate_filter_side(
                self.target_activity_type_ids,
                self.target_activity_filters,
                rule_type=self.rule_type,
                field_name="target_activity_filters",
                ids_name="target_activity_type_ids",
            )
            if set(self.source_activity_type_ids) == set(
                self.target_activity_type_ids
            ) and _canonical_filter_sets(self.source_activity_filters) == _canonical_filter_sets(
                self.target_activity_filters
            ):
                raise ValueError(
                    "count_interval source and target conditions must not be identical"
                )
            if self.target_count is None or self.target_count < 1 or self.target_count > 99:
                raise ValueError("count_interval requires target_count between 1 and 99")
            if (
                self.anchor is not None
                or self.min_minutes is not None
                or self.max_minutes is not None
                or self.daily_start is not None
                or self.daily_end is not None
            ):
                raise ValueError(
                    "count_interval must not set anchor, min_minutes, max_minutes, daily_start, or daily_end"
                )
            _validate_time_window(
                self.active_window_start,
                self.active_window_end,
                required=False,
                label="active_window",
            )
            return

        if self.source_activity_type_ids:
            raise ValueError("daily_window requires empty source_activity_type_ids")
        if self.source_activity_filters:
            raise ValueError("daily_window requires empty source_activity_filters")
        _validate_filter_side(
            self.target_activity_type_ids,
            self.target_activity_filters,
            rule_type=self.rule_type,
            field_name="target_activity_filters",
            ids_name="target_activity_type_ids",
            require_ids=False,
        )
        if self.target_count is not None:
            raise ValueError("daily_window must not set target_count")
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

    @field_validator("source_activity_filters", "target_activity_filters", check_fields=False)
    @classmethod
    def _normalize_activity_filters(
        cls, v: ActivityFilters | None
    ) -> ActivityFilters | None:
        if v is None:
            return None
        normalized: dict[str, dict[str, list[str]]] = {}
        for aid_key, field_map in v.items():
            if not field_map:
                continue
            normalized[aid_key] = {
                field_key: list(dict.fromkeys(val.strip() for val in values))
                for field_key, values in field_map.items()
            }
        return normalized

    @field_validator("expires_at", mode="after", check_fields=False)
    @classmethod
    def _ensure_expires_at_utc(cls, v: datetime | None) -> datetime | None:
        return ensure_utc(v) if v is not None else None


class RoutineRuleCreateRequest(_RoutineRuleValidatorsMixin):
    """Request body for creating a RoutineRule."""

    name: str = Field(min_length=1, max_length=80)
    intent: RoutineRuleIntent
    rule_type: RoutineRuleType
    source_activity_type_ids: list[int] = Field(default_factory=list)
    source_activity_filters: ActivityFilters = Field(default_factory=dict)
    target_activity_type_ids: list[int] = Field(default_factory=list)
    target_activity_filters: ActivityFilters = Field(default_factory=dict)
    target_count: int | None = None
    anchor: RoutineRuleAnchor | None = None
    min_minutes: int | None = None
    max_minutes: int | None = None
    active_window_start: TimeOfDay | None = None
    active_window_end: TimeOfDay | None = None
    daily_start: TimeOfDay | None = None
    daily_end: TimeOfDay | None = None
    max_consecutive_days: int | None = None
    rest_days: int | None = None
    target_unit: RoutineRuleTargetUnit | None = None
    activated_date: ActivatedDate | None = None
    expires_at: datetime | None = None
    message: str | None = Field(default=None, max_length=160)
    is_enabled: bool = True

    @model_validator(mode="after")
    def _validate_cross_fields(self) -> "RoutineRuleCreateRequest":
        RoutineRuleState(
            name=self.name,
            intent=self.intent,
            rule_type=self.rule_type,
            source_activity_type_ids=self.source_activity_type_ids,
            source_activity_filters=self.source_activity_filters,
            target_activity_type_ids=self.target_activity_type_ids,
            target_activity_filters=self.target_activity_filters,
            target_count=self.target_count,
            anchor=self.anchor,
            min_minutes=self.min_minutes,
            max_minutes=self.max_minutes,
            active_window_start=self.active_window_start,
            active_window_end=self.active_window_end,
            daily_start=self.daily_start,
            daily_end=self.daily_end,
            max_consecutive_days=self.max_consecutive_days,
            rest_days=self.rest_days,
            target_unit=self.target_unit,
            activated_date=self.activated_date,
            expires_at=self.expires_at,
        ).validate()
        return self


class RoutineRuleUpdateRequest(_RoutineRuleValidatorsMixin):
    """Request body for partially updating a RoutineRule."""

    name: str | None = Field(default=None, min_length=1, max_length=80)
    intent: RoutineRuleIntent | None = None
    rule_type: RoutineRuleType | None = None
    source_activity_type_ids: list[int] | None = None
    source_activity_filters: ActivityFilters | None = None
    target_activity_type_ids: list[int] | None = None
    target_activity_filters: ActivityFilters | None = None
    target_count: int | None = None
    anchor: RoutineRuleAnchor | None = None
    min_minutes: int | None = None
    max_minutes: int | None = None
    active_window_start: TimeOfDay | None = None
    active_window_end: TimeOfDay | None = None
    daily_start: TimeOfDay | None = None
    daily_end: TimeOfDay | None = None
    max_consecutive_days: int | None = None
    rest_days: int | None = None
    target_unit: RoutineRuleTargetUnit | None = None
    activated_date: ActivatedDate | None = None
    expires_at: datetime | None = None
    message: str | None = Field(default=None, max_length=160)
    is_enabled: bool | None = None


class RoutineRuleReorderRequest(BaseModel):
    """Request body for reordering all routine rules of a Tracker."""

    rule_ids: list[int]


class RoutineRuleCleanupResponse(BaseModel):
    """Result summary for bulk deletion of expired temporary routine rules."""

    deleted_count: int


class RoutineRuleResponse(BaseModel):
    """Public representation of a RoutineRule."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tracker_id: int
    name: str
    intent: RoutineRuleIntent
    rule_type: RoutineRuleType
    source_activity_type_ids: list[int]
    source_activity_filters: ActivityFilters
    target_activity_type_ids: list[int]
    target_activity_filters: ActivityFilters
    target_count: int | None
    anchor: RoutineRuleAnchor | None
    min_minutes: int | None
    max_minutes: int | None
    active_window_start: str | None
    active_window_end: str | None
    daily_start: str | None
    daily_end: str | None
    max_consecutive_days: int | None
    rest_days: int | None
    target_unit: RoutineRuleTargetUnit | None
    activated_date: str | None
    dismissed_at: datetime | None
    expires_at: datetime | None
    message: str | None
    is_enabled: bool
    display_order: int
    created_by: int | None
    updated_by: int | None
    created_at: datetime
    updated_at: datetime

    @field_validator("dismissed_at", "expires_at", mode="after")
    @classmethod
    def _ensure_nullable_utc(cls, v: datetime | None) -> datetime | None:
        return ensure_utc(v) if v is not None else None
