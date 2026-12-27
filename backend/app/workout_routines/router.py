from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.activity_types import get_tracker_activity_types_by_ids
from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import (
    Member,
    Tracker,
    TrackerCategory,
    WorkoutMuscleGroup,
    WorkoutRoutine,
    WorkoutRoutineItem,
)
from app.stats.aggregator import resolve_tz
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access
from app.workout_routines.schemas import (
    MAX_WORKOUT_ROUTINES_PER_TRACKER,
    WorkoutRoutineActivateRequest,
    WorkoutRoutineCreateRequest,
    WorkoutRoutineItemInput,
    WorkoutRoutineReorderRequest,
    WorkoutRoutineResponse,
    WorkoutRoutineType,
    WorkoutRoutineUpdateRequest,
    validate_items_for_routine_type,
)

workout_routines_router = APIRouter(
    prefix="/api/trackers/{tracker_id}/workout-routines",
    tags=["workout-routines"],
)


def _ensure_workout_tracker(tracker: Tracker) -> None:
    if tracker.category != TrackerCategory.WORKOUT:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Workout routines are only supported on workout Trackers",
        )


def _require_workout_editor(db: Session, tracker_id: int, current_member: Member) -> Tracker:
    access = get_tracker_access(
        db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES
    )
    _ensure_workout_tracker(access.tracker)
    return access.tracker


def _validate_item_targets(
    db: Session, tracker: Tracker, items: list[WorkoutRoutineItemInput]
) -> None:
    if not items:
        return
    requested_activities = {
        item.activity_type_id for item in items if item.activity_type_id is not None
    }
    if requested_activities:
        by_id = get_tracker_activity_types_by_ids(db, tracker, requested_activities)
        if set(by_id) != requested_activities:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="One or more Activity Types are inactive or do not belong to this Tracker",
            )
        for idx, item in enumerate(items):
            if item.goal_per_side and item.activity_type_id is not None:
                tpl = by_id[item.activity_type_id].template_fields
                if not isinstance(tpl, dict) or tpl.get("side") is not True:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=(
                            f"Item {idx + 1}: goal_per_side requires an Activity Type with "
                            "template_fields.side enabled"
                        ),
                    )
    requested_muscle_groups = {
        item.muscle_group_id for item in items if item.muscle_group_id is not None
    }
    if requested_muscle_groups:
        found_muscle_groups = set(
            db.scalars(
                select(WorkoutMuscleGroup.id).where(
                    WorkoutMuscleGroup.tracker_id == tracker.id,
                    WorkoutMuscleGroup.id.in_(requested_muscle_groups),
                )
            )
        )
        if found_muscle_groups != requested_muscle_groups:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="One or more muscle groups do not belong to this Tracker",
            )


def _validate_routine_items_or_422(
    routine_type: WorkoutRoutineType, items: list[WorkoutRoutineItemInput]
) -> None:
    try:
        validate_items_for_routine_type(routine_type, items)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def _build_routine_items(
    routine_type: WorkoutRoutineType, items: list[WorkoutRoutineItemInput]
) -> list[WorkoutRoutineItem]:
    built: list[WorkoutRoutineItem] = []
    for order, item in enumerate(items):
        if routine_type == "regular":
            effective_goal_type = item.goal_type or "none"
            built.append(
                WorkoutRoutineItem(
                    activity_type_id=item.activity_type_id,
                    muscle_group_id=item.muscle_group_id,
                    goal_type=effective_goal_type,
                    goal_value=item.goal_value if effective_goal_type != "none" else None,
                    goal_per_side=item.goal_per_side,
                    metric_unit=None,
                    note=item.note,
                    display_order=order,
                )
            )
        else:
            built.append(
                WorkoutRoutineItem(
                    activity_type_id=item.activity_type_id,
                    muscle_group_id=None,
                    goal_type=None,
                    goal_value=None,
                    goal_per_side=False,
                    metric_unit=item.metric_unit,
                    note=item.note,
                    display_order=order,
                )
            )
    return built


def _list_tracker_routines(db: Session, tracker_id: int) -> list[WorkoutRoutine]:
    return list(
        db.scalars(
            select(WorkoutRoutine)
            .options(selectinload(WorkoutRoutine.items))
            .where(WorkoutRoutine.tracker_id == tracker_id)
            .order_by(WorkoutRoutine.display_order.asc(), WorkoutRoutine.id.asc())
        )
    )


def _get_routine_or_404(db: Session, tracker_id: int, routine_id: int) -> WorkoutRoutine:
    routine = db.scalar(
        select(WorkoutRoutine)
        .options(selectinload(WorkoutRoutine.items))
        .where(
            WorkoutRoutine.id == routine_id,
            WorkoutRoutine.tracker_id == tracker_id,
        )
    )
    if routine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Workout routine not found"
        )
    return routine


def _publish_workout_routines_update(
    broker: TrackerEventBroker,
    tracker_id: int,
    reason: str,
    routine_id: int | None = None,
) -> None:
    payload: dict[str, int | str] = {"tracker_id": tracker_id, "reason": reason}
    if routine_id is not None:
        payload["routine_id"] = routine_id
    broker.publish(tracker_id, "workout_routines_updated", payload)


@workout_routines_router.get("", response_model=list[WorkoutRoutineResponse])
def list_workout_routines(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> list[WorkoutRoutine]:
    """List workout routines for a Tracker ordered by (display_order, id)."""
    access = get_tracker_access(db, tracker_id, current_member)
    _ensure_workout_tracker(access.tracker)
    return _list_tracker_routines(db, tracker_id)


@workout_routines_router.post(
    "", response_model=WorkoutRoutineResponse, status_code=status.HTTP_201_CREATED
)
def create_workout_routine(
    tracker_id: int,
    payload: WorkoutRoutineCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> WorkoutRoutine:
    """Create a workout routine for a workout Tracker (Editor or Owner only)."""
    tracker = _require_workout_editor(db, tracker_id, current_member)
    _validate_item_targets(db, tracker, payload.items)

    current_count, max_order = db.execute(
        select(
            func.count(WorkoutRoutine.id),
            func.max(WorkoutRoutine.display_order),
        ).where(WorkoutRoutine.tracker_id == tracker_id)
    ).one()
    if (current_count or 0) >= MAX_WORKOUT_ROUTINES_PER_TRACKER:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Maximum of {MAX_WORKOUT_ROUTINES_PER_TRACKER} workout routines per Tracker reached",
        )
    next_order = 0 if max_order is None else max_order + 1

    routine = WorkoutRoutine(
        tracker_id=tracker_id,
        name=payload.name,
        routine_type=payload.routine_type,
        color=payload.color,
        memo=payload.memo,
        display_order=next_order,
        activated_date=payload.activated_date,
        created_by=current_member.id,
        updated_by=current_member.id,
        items=_build_routine_items(payload.routine_type, payload.items),
    )
    db.add(routine)
    db.commit()
    db.refresh(routine)
    _publish_workout_routines_update(broker, tracker_id, "routine_created", routine.id)
    return _get_routine_or_404(db, tracker_id, routine.id)


@workout_routines_router.put("/reorder", response_model=list[WorkoutRoutineResponse])
def reorder_workout_routines(
    tracker_id: int,
    payload: WorkoutRoutineReorderRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> list[WorkoutRoutine]:
    """Reorder all workout routines for a Tracker (Editor or Owner only)."""
    _require_workout_editor(db, tracker_id, current_member)

    existing_routines = list(
        db.scalars(select(WorkoutRoutine).where(WorkoutRoutine.tracker_id == tracker_id))
    )
    existing_by_id = {routine.id: routine for routine in existing_routines}
    if len(payload.routine_ids) != len(set(payload.routine_ids)) or set(payload.routine_ids) != set(
        existing_by_id
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="routine_ids must match the exact set of workout routines for this Tracker",
        )

    for order, routine_id in enumerate(payload.routine_ids):
        routine = existing_by_id[routine_id]
        routine.display_order = order
        routine.updated_by = current_member.id

    db.commit()
    _publish_workout_routines_update(broker, tracker_id, "routines_reordered")
    return _list_tracker_routines(db, tracker_id)


@workout_routines_router.patch("/{routine_id}", response_model=WorkoutRoutineResponse)
def update_workout_routine(
    tracker_id: int,
    routine_id: int,
    payload: WorkoutRoutineUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> WorkoutRoutine:
    """Partially update a workout routine and optionally replace its items (Editor or Owner only)."""
    tracker = _require_workout_editor(db, tracker_id, current_member)
    routine = _get_routine_or_404(db, tracker_id, routine_id)

    updates = payload.model_dump(exclude_unset=True)
    for required_field in ("name", "routine_type"):
        if required_field in updates and updates[required_field] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{required_field} cannot be null",
            )

    target_type: WorkoutRoutineType = updates.get("routine_type", routine.routine_type)  # type: ignore[assignment]
    if "items" in updates:
        if updates["items"] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="items cannot be null",
            )
        item_inputs = payload.items or []
        _validate_routine_items_or_422(target_type, item_inputs)
        _validate_item_targets(db, tracker, item_inputs)
        routine.items = _build_routine_items(target_type, item_inputs)
    elif "routine_type" in updates and updates["routine_type"] != routine.routine_type:
        existing_inputs = [
            WorkoutRoutineItemInput(
                activity_type_id=item.activity_type_id,
                muscle_group_id=item.muscle_group_id,
                goal_type=item.goal_type,  # type: ignore[arg-type]
                goal_value=item.goal_value,
                goal_per_side=item.goal_per_side,
                metric_unit=item.metric_unit,  # type: ignore[arg-type]
                note=item.note,
            )
            for item in routine.items
        ]
        _validate_routine_items_or_422(target_type, existing_inputs)

    for field in ("name", "routine_type", "color", "memo", "activated_date"):
        if field in updates:
            setattr(routine, field, updates[field])
    routine.updated_by = current_member.id

    db.commit()
    _publish_workout_routines_update(broker, tracker_id, "routine_updated", routine.id)
    return _get_routine_or_404(db, tracker_id, routine.id)


def _set_routine_activated_date(
    db: Session,
    tracker_id: int,
    routine_id: int,
    current_member: Member,
    broker: TrackerEventBroker,
    activated_date: str | None,
    reason: str,
) -> WorkoutRoutine:
    _require_workout_editor(db, tracker_id, current_member)
    routine = _get_routine_or_404(db, tracker_id, routine_id)

    routine.activated_date = activated_date
    routine.updated_by = current_member.id
    db.commit()
    _publish_workout_routines_update(broker, tracker_id, reason, routine.id)
    return _get_routine_or_404(db, tracker_id, routine.id)


@workout_routines_router.post("/{routine_id}/activate", response_model=WorkoutRoutineResponse)
def activate_workout_routine(
    tracker_id: int,
    routine_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    payload: Annotated[WorkoutRoutineActivateRequest | None, Body()] = None,
) -> WorkoutRoutine:
    """Activate a workout routine for today (or an explicit YYYY-MM-DD date) (Editor or Owner only)."""
    target_date = (
        payload.activated_date
        if payload is not None and payload.activated_date is not None
        else datetime.now(resolve_tz()).date().isoformat()
    )
    return _set_routine_activated_date(
        db, tracker_id, routine_id, current_member, broker, target_date, "routine_activated"
    )


@workout_routines_router.post("/{routine_id}/deactivate", response_model=WorkoutRoutineResponse)
def deactivate_workout_routine(
    tracker_id: int,
    routine_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> WorkoutRoutine:
    """Deactivate a workout routine for today (Editor or Owner only)."""
    return _set_routine_activated_date(
        db, tracker_id, routine_id, current_member, broker, None, "routine_deactivated"
    )


@workout_routines_router.delete("/{routine_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workout_routine(
    tracker_id: int,
    routine_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> Response:
    """Delete a workout routine belonging to a Tracker (Editor or Owner only)."""
    _require_workout_editor(db, tracker_id, current_member)
    routine = _get_routine_or_404(db, tracker_id, routine_id)

    db.delete(routine)
    db.commit()
    _publish_workout_routines_update(broker, tracker_id, "routine_deleted", routine_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
