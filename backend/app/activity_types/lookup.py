from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.activity_types.spec import WorkoutTemplateFieldsMap
from app.models import ActivityType, Tracker, TrackerActivityOverride


@dataclass(frozen=True)
class ResolvedActivityType:
    """Effective Activity Type view with per-Tracker overrides merged."""

    id: int
    tracker_id: int | None
    category: str
    code: str
    name: str
    source_type: str
    supports_timer: bool
    is_active: bool
    copy_previous_entry: bool
    standalone: bool
    template_fields: WorkoutTemplateFieldsMap | dict[str, bool] | None
    display_order: int
    color: str | None
    field_schema: dict[str, Any] | list[dict[str, Any]] | None
    muscle_group_id: int | None = None
    core_field_options: dict[str, list[str]] | None = None


def is_builtin_activity_type(activity_type: ActivityType) -> bool:
    """Return True if an ActivityType is a global built-in type."""
    return activity_type.source_type == "built-in" or activity_type.tracker_id is None


def merge_activity_type_with_override(
    activity_type: ActivityType,
    override: TrackerActivityOverride | None,
) -> ResolvedActivityType:
    """Merge a base ActivityType with an optional TrackerActivityOverride."""
    if override is None or not is_builtin_activity_type(activity_type):
        return ResolvedActivityType(
            id=activity_type.id,
            tracker_id=activity_type.tracker_id,
            category=activity_type.category,
            code=activity_type.code,
            name=activity_type.name,
            source_type=activity_type.source_type,
            supports_timer=activity_type.supports_timer,
            is_active=activity_type.is_active,
            copy_previous_entry=activity_type.copy_previous_entry,
            standalone=activity_type.standalone,
            template_fields=activity_type.template_fields,
            display_order=activity_type.display_order,
            color=activity_type.color,
            muscle_group_id=activity_type.muscle_group_id,
            field_schema=activity_type.field_schema,
            core_field_options=None,
        )

    extra_schema = override.extra_field_schema
    return ResolvedActivityType(
        id=activity_type.id,
        tracker_id=activity_type.tracker_id,
        category=activity_type.category,
        code=activity_type.code,
        name=override.name if override.name is not None else activity_type.name,
        source_type=activity_type.source_type,
        supports_timer=(
            override.supports_timer
            if override.supports_timer is not None
            else activity_type.supports_timer
        ),
        is_active=override.is_active if override.is_active is not None else activity_type.is_active,
        copy_previous_entry=(
            override.copy_previous_entry
            if override.copy_previous_entry is not None
            else activity_type.copy_previous_entry
        ),
        standalone=activity_type.standalone,
        template_fields=activity_type.template_fields,
        display_order=activity_type.display_order,
        color=activity_type.color,
        muscle_group_id=activity_type.muscle_group_id,
        field_schema=extra_schema if extra_schema is not None else activity_type.field_schema,
        core_field_options=override.core_field_options,
    )


def load_tracker_activity_overrides(
    db: Session,
    tracker_id: int,
    activity_type_ids: Iterable[int],
) -> dict[int, TrackerActivityOverride]:
    """Load TrackerActivityOverride rows keyed by activity_type_id."""
    ids = set(activity_type_ids)
    if not ids:
        return {}
    rows = db.scalars(
        select(TrackerActivityOverride).where(
            TrackerActivityOverride.tracker_id == tracker_id,
            TrackerActivityOverride.activity_type_id.in_(ids),
        )
    ).all()
    return {ov.activity_type_id: ov for ov in rows}


def get_tracker_activity_override(
    db: Session,
    tracker_id: int,
    activity_type_id: int,
) -> TrackerActivityOverride | None:
    """Fetch a single TrackerActivityOverride row for (tracker_id, activity_type_id)."""
    return db.scalar(
        select(TrackerActivityOverride).where(
            TrackerActivityOverride.tracker_id == tracker_id,
            TrackerActivityOverride.activity_type_id == activity_type_id,
        )
    )


def resolve_activity_type_for_tracker(
    db: Session,
    tracker_id: int,
    activity_type: ActivityType,
) -> ResolvedActivityType:
    """Merge a single ActivityType ORM row with its TrackerActivityOverride if built-in."""
    if not is_builtin_activity_type(activity_type):
        return merge_activity_type_with_override(activity_type, None)
    ov = get_tracker_activity_override(db, tracker_id, activity_type.id)
    return merge_activity_type_with_override(activity_type, ov)


def resolve_entry_activity_types(
    db: Session,
    tracker_id: int,
    rows: list[tuple[Any, ActivityType]],
) -> list[tuple[Any, ResolvedActivityType]]:
    """Batch-merge TrackerActivityOverrides onto (Entry, ActivityType) pairs."""
    if not rows:
        return []
    overrides = load_tracker_activity_overrides(db, tracker_id, [at.id for _, at in rows])
    return [
        (entry, merge_activity_type_with_override(at, overrides.get(at.id)))
        for entry, at in rows
    ]


def tracker_activity_types_filter(tracker: Tracker):
    """Return SQLAlchemy predicate matching built-in or custom Activity Types for a Tracker."""
    return or_(
        (ActivityType.tracker_id.is_(None)) & (ActivityType.category == tracker.category),
        ActivityType.tracker_id == tracker.id,
    )


def list_tracker_activity_types(
    db: Session,
    tracker: Tracker,
    *,
    include_inactive: bool = False,
) -> list[ResolvedActivityType]:
    """List built-in and custom Activity Types belonging to a Tracker with overrides merged."""
    stmt = (
        select(ActivityType)
        .where(tracker_activity_types_filter(tracker))
        .order_by(ActivityType.display_order.asc(), ActivityType.id.asc())
    )
    rows = list(db.scalars(stmt))
    overrides = load_tracker_activity_overrides(db, tracker.id, [at.id for at in rows])
    resolved = [merge_activity_type_with_override(at, overrides.get(at.id)) for at in rows]
    if not include_inactive:
        resolved = [at for at in resolved if at.is_active]
    return resolved


def get_tracker_activity_type(
    db: Session,
    tracker: Tracker,
    activity_type_id: int,
    *,
    active_only: bool = True,
) -> ResolvedActivityType | None:
    """Fetch a single resolved Activity Type within a Tracker's scope, or None if not found."""
    at = db.scalar(
        select(ActivityType).where(
            ActivityType.id == activity_type_id,
            tracker_activity_types_filter(tracker),
        )
    )
    if at is None:
        return None
    resolved = resolve_activity_type_for_tracker(db, tracker.id, at)
    if active_only and not resolved.is_active:
        return None
    return resolved


def require_tracker_activity_type(
    db: Session,
    tracker: Tracker,
    activity_type_id: int,
) -> ResolvedActivityType:
    """Fetch an active resolved Activity Type within a Tracker's scope or raise HTTP 422."""
    activity_type = get_tracker_activity_type(db, tracker, activity_type_id)
    if activity_type is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Activity Type is inactive or does not belong to this Tracker",
        )
    return activity_type


def get_tracker_activity_types_by_ids(
    db: Session,
    tracker: Tracker,
    activity_type_ids: Iterable[int],
    *,
    active_only: bool = True,
) -> dict[int, ResolvedActivityType]:
    """Fetch resolved Activity Types by ID within a Tracker's scope, keyed by ID."""
    requested = set(activity_type_ids)
    if not requested:
        return {}
    rows = list(
        db.scalars(
            select(ActivityType).where(
                ActivityType.id.in_(requested),
                tracker_activity_types_filter(tracker),
            )
        )
    )
    overrides = load_tracker_activity_overrides(db, tracker.id, [at.id for at in rows])
    result: dict[int, ResolvedActivityType] = {}
    for at in rows:
        resolved = merge_activity_type_with_override(at, overrides.get(at.id))
        if active_only and not resolved.is_active:
            continue
        result[resolved.id] = resolved
    return result
