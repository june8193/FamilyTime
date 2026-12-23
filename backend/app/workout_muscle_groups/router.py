from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import Member, Tracker, TrackerCategory, WorkoutMuscleGroup
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access
from app.workout_muscle_groups.schemas import (
    WorkoutMuscleGroupCreateRequest,
    WorkoutMuscleGroupReorderRequest,
    WorkoutMuscleGroupResponse,
    WorkoutMuscleGroupUpdateRequest,
)

workout_muscle_groups_router = APIRouter(
    prefix="/api/trackers/{tracker_id}/muscle-groups",
    tags=["workout-muscle-groups"],
)


def _ensure_workout_tracker(tracker: Tracker) -> None:
    if tracker.category != TrackerCategory.WORKOUT:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Muscle groups are only supported on workout Trackers",
        )


def _require_workout_editor(db: Session, tracker_id: int, current_member: Member) -> Tracker:
    access = get_tracker_access(
        db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES
    )
    _ensure_workout_tracker(access.tracker)
    return access.tracker


def _require_non_blank_name(name: str) -> str:
    stripped = name.strip()
    if not stripped:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Muscle group name must not be blank",
        )
    return stripped


def _ensure_unique_name(
    db: Session, tracker_id: int, name: str, *, exclude_id: int | None = None
) -> None:
    stmt = select(WorkoutMuscleGroup.id).where(
        WorkoutMuscleGroup.tracker_id == tracker_id,
        WorkoutMuscleGroup.name == name,
    )
    if exclude_id is not None:
        stmt = stmt.where(WorkoutMuscleGroup.id != exclude_id)
    if db.scalar(stmt) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Muscle group with this name already exists in this Tracker",
        )


def _get_muscle_group_or_404(
    db: Session, tracker_id: int, muscle_group_id: int
) -> WorkoutMuscleGroup:
    group = db.scalar(
        select(WorkoutMuscleGroup).where(
            WorkoutMuscleGroup.id == muscle_group_id,
            WorkoutMuscleGroup.tracker_id == tracker_id,
        )
    )
    if group is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Muscle group not found"
        )
    return group


def _list_tracker_muscle_groups(db: Session, tracker_id: int) -> list[WorkoutMuscleGroup]:
    return list(
        db.scalars(
            select(WorkoutMuscleGroup)
            .where(WorkoutMuscleGroup.tracker_id == tracker_id)
            .order_by(WorkoutMuscleGroup.display_order.asc(), WorkoutMuscleGroup.id.asc())
        )
    )


def _publish_muscle_groups_update(
    broker: TrackerEventBroker,
    tracker_id: int,
    reason: str,
    muscle_group_id: int | None = None,
) -> None:
    payload: dict[str, int | str] = {"tracker_id": tracker_id, "reason": reason}
    if muscle_group_id is not None:
        payload["muscle_group_id"] = muscle_group_id
    broker.publish(tracker_id, "muscle_groups_updated", payload)


@workout_muscle_groups_router.get("", response_model=list[WorkoutMuscleGroupResponse])
def list_muscle_groups(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> list[WorkoutMuscleGroup]:
    """List muscle groups for a workout Tracker ordered by (display_order, id)."""
    access = get_tracker_access(db, tracker_id, current_member)
    _ensure_workout_tracker(access.tracker)
    return _list_tracker_muscle_groups(db, tracker_id)


@workout_muscle_groups_router.post(
    "", response_model=WorkoutMuscleGroupResponse, status_code=status.HTTP_201_CREATED
)
def create_muscle_group(
    tracker_id: int,
    payload: WorkoutMuscleGroupCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> WorkoutMuscleGroup:
    """Create a muscle group for a workout Tracker (Editor or Owner only)."""
    _require_workout_editor(db, tracker_id, current_member)
    name = _require_non_blank_name(payload.name)
    _ensure_unique_name(db, tracker_id, name)

    max_order = db.scalar(
        select(func.max(WorkoutMuscleGroup.display_order)).where(
            WorkoutMuscleGroup.tracker_id == tracker_id
        )
    )
    next_order = 0 if max_order is None else max_order + 1

    group = WorkoutMuscleGroup(
        tracker_id=tracker_id,
        name=name,
        color=payload.color,
        display_order=next_order,
    )
    db.add(group)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Muscle group with this name already exists in this Tracker",
        ) from exc
    db.refresh(group)
    _publish_muscle_groups_update(broker, tracker_id, "muscle_group_created", group.id)
    return group


@workout_muscle_groups_router.put("/reorder", response_model=list[WorkoutMuscleGroupResponse])
def reorder_muscle_groups(
    tracker_id: int,
    payload: WorkoutMuscleGroupReorderRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> list[WorkoutMuscleGroup]:
    """Reorder all muscle groups for a workout Tracker (Editor or Owner only)."""
    _require_workout_editor(db, tracker_id, current_member)

    existing_groups = _list_tracker_muscle_groups(db, tracker_id)
    existing_by_id = {g.id: g for g in existing_groups}
    if len(payload.muscle_group_ids) != len(set(payload.muscle_group_ids)) or set(
        payload.muscle_group_ids
    ) != set(existing_by_id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="muscle_group_ids must match the exact set of muscle groups for this Tracker",
        )

    for order, group_id in enumerate(payload.muscle_group_ids):
        existing_by_id[group_id].display_order = order

    db.commit()
    _publish_muscle_groups_update(broker, tracker_id, "muscle_groups_reordered")
    return _list_tracker_muscle_groups(db, tracker_id)


@workout_muscle_groups_router.patch(
    "/{muscle_group_id}", response_model=WorkoutMuscleGroupResponse
)
def update_muscle_group(
    tracker_id: int,
    muscle_group_id: int,
    payload: WorkoutMuscleGroupUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> WorkoutMuscleGroup:
    """Update a muscle group's name or color (Editor or Owner only)."""
    _require_workout_editor(db, tracker_id, current_member)
    group = _get_muscle_group_or_404(db, tracker_id, muscle_group_id)

    if "name" in payload.model_fields_set:
        if payload.name is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Muscle group name must not be blank",
            )
        name = _require_non_blank_name(payload.name)
        _ensure_unique_name(db, tracker_id, name, exclude_id=group.id)
        group.name = name

    if "color" in payload.model_fields_set:
        group.color = payload.color

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Muscle group with this name already exists in this Tracker",
        ) from exc
    db.refresh(group)
    _publish_muscle_groups_update(broker, tracker_id, "muscle_group_updated", group.id)
    return group


@workout_muscle_groups_router.delete(
    "/{muscle_group_id}", status_code=status.HTTP_204_NO_CONTENT
)
def delete_muscle_group(
    tracker_id: int,
    muscle_group_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> Response:
    """Delete a muscle group; linked Activity Types become unassigned (NULL) (Editor or Owner only)."""
    _require_workout_editor(db, tracker_id, current_member)
    group = _get_muscle_group_or_404(db, tracker_id, muscle_group_id)

    db.delete(group)
    db.commit()
    _publish_muscle_groups_update(broker, tracker_id, "muscle_group_deleted", muscle_group_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
