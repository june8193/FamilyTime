from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.models import ActivityType, EntryFieldPreset, Member, Tracker
from app.presets.schemas import (
    MAX_PRESETS_PER_FIELD,
    PresetCreateRequest,
    PresetReorderRequest,
    PresetResponse,
    get_supported_field_types,
    validate_preset_value,
)
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access
from app.trackers.router import tracker_activity_types_filter

presets_router = APIRouter(prefix="/api/trackers/{tracker_id}/presets", tags=["presets"])


def _resolve_activity_type(db: Session, tracker: Tracker, activity_type_id: int) -> ActivityType:
    activity_type = db.scalar(
        select(ActivityType).where(
            ActivityType.id == activity_type_id,
            ActivityType.is_active.is_(True),
            tracker_activity_types_filter(tracker),
        )
    )
    if activity_type is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Activity Type is inactive or does not belong to this Tracker",
        )
    return activity_type


@presets_router.get("", response_model=list[PresetResponse])
def list_presets(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    activity_type_id: Annotated[int | None, Query()] = None,
) -> list[EntryFieldPreset]:
    """List field presets for a Tracker, optionally filtered by Activity Type."""
    get_tracker_access(db, tracker_id, current_member)
    stmt = select(EntryFieldPreset).where(EntryFieldPreset.tracker_id == tracker_id)
    if activity_type_id is not None:
        stmt = stmt.where(EntryFieldPreset.activity_type_id == activity_type_id)
    stmt = stmt.order_by(
        EntryFieldPreset.activity_type_id.asc(),
        EntryFieldPreset.field_key.asc(),
        EntryFieldPreset.display_order.asc(),
        EntryFieldPreset.id.asc(),
    )
    return list(db.scalars(stmt))


@presets_router.post("", response_model=PresetResponse, status_code=status.HTTP_201_CREATED)
def create_preset(
    tracker_id: int,
    payload: PresetCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> EntryFieldPreset:
    """Create a field preset for a Tracker x Activity Type x field_key."""
    access = get_tracker_access(
        db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES
    )
    activity_type = _resolve_activity_type(db, access.tracker, payload.activity_type_id)

    supported_fields = get_supported_field_types(
        activity_type.source_type, activity_type.code, activity_type.field_schema
    )
    kind = supported_fields.get(payload.field_key)
    if kind is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unsupported field_key for this Activity Type: {payload.field_key}",
        )

    try:
        normalized_value = validate_preset_value(kind, payload.value)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    existing = db.scalar(
        select(EntryFieldPreset).where(
            EntryFieldPreset.tracker_id == tracker_id,
            EntryFieldPreset.activity_type_id == activity_type.id,
            EntryFieldPreset.field_key == payload.field_key,
            EntryFieldPreset.value == normalized_value,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Preset already exists for this field",
        )

    current_count, max_order = db.execute(
        select(
            func.count(EntryFieldPreset.id),
            func.max(EntryFieldPreset.display_order),
        ).where(
            EntryFieldPreset.tracker_id == tracker_id,
            EntryFieldPreset.activity_type_id == activity_type.id,
            EntryFieldPreset.field_key == payload.field_key,
        )
    ).one()
    if (current_count or 0) >= MAX_PRESETS_PER_FIELD:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Maximum of {MAX_PRESETS_PER_FIELD} presets per field reached",
        )
    next_order = 0 if max_order is None else max_order + 1

    preset = EntryFieldPreset(
        tracker_id=tracker_id,
        activity_type_id=activity_type.id,
        field_key=payload.field_key,
        value=normalized_value,
        display_order=next_order,
        created_by=current_member.id,
    )
    db.add(preset)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Preset already exists for this field",
        ) from exc
    db.refresh(preset)
    return preset


@presets_router.put("/reorder", response_model=list[PresetResponse])
def reorder_presets(
    tracker_id: int,
    payload: PresetReorderRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> list[EntryFieldPreset]:
    """Reorder all presets for a Tracker x Activity Type x field_key."""
    access = get_tracker_access(
        db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES
    )
    activity_type = _resolve_activity_type(db, access.tracker, payload.activity_type_id)

    supported_fields = get_supported_field_types(
        activity_type.source_type, activity_type.code, activity_type.field_schema
    )
    if payload.field_key not in supported_fields:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unsupported field_key for this Activity Type: {payload.field_key}",
        )

    existing_presets = list(
        db.scalars(
            select(EntryFieldPreset).where(
                EntryFieldPreset.tracker_id == tracker_id,
                EntryFieldPreset.activity_type_id == activity_type.id,
                EntryFieldPreset.field_key == payload.field_key,
            )
        )
    )
    existing_by_id = {preset.id: preset for preset in existing_presets}
    if len(payload.preset_ids) != len(set(payload.preset_ids)) or set(payload.preset_ids) != set(
        existing_by_id
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="preset_ids must match the exact set of presets for this field",
        )

    reordered: list[EntryFieldPreset] = []
    for order, preset_id in enumerate(payload.preset_ids):
        preset = existing_by_id[preset_id]
        preset.display_order = order
        reordered.append(preset)

    db.commit()
    for preset in reordered:
        db.refresh(preset)
    return reordered


@presets_router.delete("/{preset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_preset(
    tracker_id: int,
    preset_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> Response:
    """Delete a field preset belonging to a Tracker."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    preset = db.scalar(
        select(EntryFieldPreset).where(
            EntryFieldPreset.id == preset_id,
            EntryFieldPreset.tracker_id == tracker_id,
        )
    )
    if preset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preset not found")

    db.delete(preset)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
