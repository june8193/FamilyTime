from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.trackers.schemas import ActivityColorLiteral


class WorkoutMuscleGroupCreateRequest(BaseModel):
    """Request body for creating a WorkoutMuscleGroup."""

    name: str = Field(min_length=1, max_length=40)
    color: ActivityColorLiteral | None = None


class WorkoutMuscleGroupUpdateRequest(BaseModel):
    """Request body for updating a WorkoutMuscleGroup."""

    name: str | None = Field(default=None, min_length=1, max_length=40)
    color: ActivityColorLiteral | None = None


class WorkoutMuscleGroupReorderRequest(BaseModel):
    """Request body for reordering WorkoutMuscleGroups on a Tracker."""

    muscle_group_ids: list[int]


class WorkoutMuscleGroupResponse(BaseModel):
    """Public representation of a WorkoutMuscleGroup."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tracker_id: int
    name: str
    color: ActivityColorLiteral | None = None
    display_order: int
    created_at: datetime
    updated_at: datetime
