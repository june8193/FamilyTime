import re
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.activity_types.spec import WorkoutBenchmarkUnit
from app.trackers.schemas import ActivityColorLiteral

MAX_WORKOUT_ROUTINES_PER_TRACKER = 50
MAX_ITEMS_PER_WORKOUT_ROUTINE = 30

WorkoutRoutineType = Literal["regular", "benchmark"]
WorkoutRoutineGoalType = Literal["none", "reps", "sets", "seconds", "minutes", "count"]

_DATE_KEY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def validate_date_key(value: str) -> str:
    """Validate a YYYY-MM-DD calendar date string."""
    if not _DATE_KEY_RE.fullmatch(value):
        raise ValueError("activated_date must be in YYYY-MM-DD format")
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("activated_date must be a valid calendar date") from exc
    return value


ActivatedDate = Annotated[str, AfterValidator(validate_date_key)]


def _strip_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


class _WorkoutRoutineFieldsMixin(BaseModel):
    """Shared field validators for WorkoutRoutine create and update requests."""

    @field_validator("name", check_fields=False)
    @classmethod
    def _validate_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        if not stripped:
            raise ValueError("name must not be blank")
        return stripped

    @field_validator("memo", check_fields=False)
    @classmethod
    def _normalize_memo(cls, v: str | None) -> str | None:
        return _strip_optional_text(v)


class WorkoutRoutineItemInput(BaseModel):
    """Input payload for a single Activity Type or Muscle Group placement in a WorkoutRoutine."""

    model_config = ConfigDict(extra="forbid")

    activity_type_id: int | None = Field(default=None, gt=0)
    muscle_group_id: int | None = Field(default=None, gt=0)
    goal_type: WorkoutRoutineGoalType | None = None
    goal_value: int | None = Field(default=None, ge=1, le=100000)
    goal_per_side: bool = False
    metric_unit: WorkoutBenchmarkUnit | None = None
    note: str | None = Field(default=None, max_length=160)

    @field_validator("note")
    @classmethod
    def _normalize_note(cls, v: str | None) -> str | None:
        return _strip_optional_text(v)

    @model_validator(mode="after")
    def _validate_target_xor(self) -> "WorkoutRoutineItemInput":
        has_activity = self.activity_type_id is not None
        has_muscle_group = self.muscle_group_id is not None
        if has_activity == has_muscle_group:
            raise ValueError(
                "Exactly one of activity_type_id or muscle_group_id must be set"
            )
        return self


def validate_items_for_routine_type(
    routine_type: WorkoutRoutineType, items: list[WorkoutRoutineItemInput]
) -> None:
    """Validate routine items against the routine_type ('regular' vs 'benchmark')."""
    for idx, item in enumerate(items):
        if routine_type == "regular":
            if item.metric_unit is not None:
                raise ValueError(
                    f"Item {idx + 1}: regular routine items must not set metric_unit"
                )
            effective_goal_type = item.goal_type or "none"
            if effective_goal_type == "none":
                if item.goal_value is not None:
                    raise ValueError(
                        f"Item {idx + 1}: goal_value must be null when goal_type is 'none'"
                    )
                if item.goal_per_side:
                    raise ValueError(
                        f"Item {idx + 1}: goal_per_side cannot be true when goal_type is 'none'"
                    )
            elif item.goal_value is None or item.goal_value < 1:
                raise ValueError(
                    f"Item {idx + 1}: goal_value must be a positive integer for goal_type '{effective_goal_type}'"
                )
            if item.goal_per_side and item.muscle_group_id is not None:
                raise ValueError(
                    f"Item {idx + 1}: goal_per_side is not supported for muscle group targets"
                )
        else:
            if item.muscle_group_id is not None or item.activity_type_id is None:
                raise ValueError(
                    f"Item {idx + 1}: benchmark routine items only support activity_type_id"
                )
            if item.goal_type is not None or item.goal_value is not None:
                raise ValueError(
                    f"Item {idx + 1}: benchmark routine items must not set goal_type or goal_value"
                )
            if item.goal_per_side:
                raise ValueError(
                    f"Item {idx + 1}: benchmark routine items must not set goal_per_side"
                )
            if item.metric_unit is None:
                raise ValueError(
                    f"Item {idx + 1}: benchmark routine items require metric_unit"
                )


class WorkoutRoutineCreateRequest(_WorkoutRoutineFieldsMixin):
    """Request body for creating a WorkoutRoutine."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    routine_type: WorkoutRoutineType
    color: ActivityColorLiteral | None = None
    memo: str | None = Field(default=None, max_length=500)
    activated_date: ActivatedDate | None = None
    items: list[WorkoutRoutineItemInput] = Field(
        default_factory=list, max_length=MAX_ITEMS_PER_WORKOUT_ROUTINE
    )

    @model_validator(mode="after")
    def _validate_items(self) -> "WorkoutRoutineCreateRequest":
        validate_items_for_routine_type(self.routine_type, self.items)
        return self


class WorkoutRoutineUpdateRequest(_WorkoutRoutineFieldsMixin):
    """Request body for partially updating a WorkoutRoutine and optionally replacing its items."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=80)
    routine_type: WorkoutRoutineType | None = None
    color: ActivityColorLiteral | None = None
    memo: str | None = Field(default=None, max_length=500)
    activated_date: ActivatedDate | None = None
    items: list[WorkoutRoutineItemInput] | None = Field(
        default=None, max_length=MAX_ITEMS_PER_WORKOUT_ROUTINE
    )


class WorkoutRoutineReorderRequest(BaseModel):
    """Request body for reordering all WorkoutRoutines on a Tracker."""

    model_config = ConfigDict(extra="forbid")

    routine_ids: list[int]


class WorkoutRoutineActivateRequest(BaseModel):
    """Optional request body for activating a WorkoutRoutine for a date."""

    model_config = ConfigDict(extra="forbid")

    activated_date: ActivatedDate | None = None


class WorkoutRoutineItemResponse(BaseModel):
    """Serialized WorkoutRoutineItem."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    routine_id: int
    activity_type_id: int | None
    muscle_group_id: int | None
    goal_type: WorkoutRoutineGoalType | None
    goal_value: int | None
    goal_per_side: bool
    metric_unit: WorkoutBenchmarkUnit | None
    note: str | None
    display_order: int


class WorkoutRoutineResponse(BaseModel):
    """Serialized WorkoutRoutine with ordered items."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tracker_id: int
    name: str
    routine_type: WorkoutRoutineType
    color: ActivityColorLiteral | None
    memo: str | None
    display_order: int
    activated_date: str | None
    items: list[WorkoutRoutineItemResponse]
    created_by: int | None
    updated_by: int | None
    created_at: datetime
    updated_at: datetime
