import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.activity_types import (
    ResolvedActivityType,
    get_builtin_core_field_keys,
    get_tracker_activity_override,
    is_builtin_activity_type,
    merge_activity_type_with_override,
    resolve_activity_type_for_tracker,
    resolve_activity_type_spec,
    tracker_activity_types_filter,
)
from app.activity_types import (
    list_tracker_activity_types as query_tracker_activity_types,
)
from app.activity_types.spec import (
    WORKOUT_TEMPLATE_DETAIL_KEYS,
    WorkoutTemplateFieldsMap,
    normalize_string_options,
)
from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import (
    ActivityType,
    Entry,
    Member,
    Tracker,
    TrackerActivityColorOverride,
    TrackerActivityOverride,
    TrackerCategory,
    TrackerMembership,
    TrackerRole,
    WorkoutMuscleGroup,
)
from app.trackers.rbac import EDITOR_TRACKER_ROLES, OWNER_TRACKER_ROLES, get_tracker_access
from app.trackers.schemas import (
    ActivityTypeColorsUpdateRequest,
    ActivityTypeResponse,
    ActivityTypeUpdateRequest,
    CustomActivityTypeCreateRequest,
    MemberDirectoryResponse,
    TrackerCreateRequest,
    TrackerDetailResponse,
    TrackerElapsedSummarySettingsUpdateRequest,
    TrackerMemberCreateRequest,
    TrackerMemberResponse,
    TrackerMemberUpdateRequest,
    TrackerResponse,
    TrackerSleepSettingsUpdateRequest,
    TrackerUpdateRequest,
    WorkoutTemplateFields,
)
from app.workout_muscle_groups.seed import seed_default_workout_muscle_groups

trackers_router = APIRouter(prefix="/api", tags=["trackers"])


def _require_non_blank(value: str, field_label: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"{field_label} must not be blank",
        )
    return stripped


def _resolve_babycare_birth_date(category: str, birth_date: date | None) -> date | None:
    if category != TrackerCategory.BABYCARE.value:
        if birth_date is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="birth_date is only supported for babycare trackers",
            )
        return None
    return birth_date


def _to_tracker_response(tracker: Tracker, role: str) -> TrackerResponse:
    return TrackerResponse(
        id=tracker.id,
        category=TrackerCategory(tracker.category),
        name=tracker.name,
        birth_date=tracker.birth_date,
        my_role=TrackerRole(role),
        night_sleep_start=tracker.night_sleep_start,
        night_sleep_end=tracker.night_sleep_end,
        elapsed_summary_keys=tracker.elapsed_summary_keys,
        created_at=tracker.created_at,
        updated_at=tracker.updated_at,
    )


def _to_tracker_member_response(member: Member, role: str) -> TrackerMemberResponse:
    return TrackerMemberResponse(
        member_id=member.id,
        email=member.email,
        display_name=member.display_name,
        role=TrackerRole(role),
    )


def _to_activity_type_responses(
    db: Session, tracker_id: int, activity_types: list[ActivityType | ResolvedActivityType]
) -> list[ActivityTypeResponse]:
    if not activity_types:
        return []
    at_ids = [at.id for at in activity_types]
    overrides = db.scalars(
        select(TrackerActivityColorOverride).where(
            TrackerActivityColorOverride.tracker_id == tracker_id,
            TrackerActivityColorOverride.activity_type_id.in_(at_ids),
        )
    ).all()

    rep_colors: dict[int, str] = {}
    subtype_colors: dict[int, dict[str, str]] = {}
    for ov in overrides:
        if ov.subtype_key == "":
            rep_colors[ov.activity_type_id] = ov.color
        else:
            subtype_colors.setdefault(ov.activity_type_id, {})[ov.subtype_key] = ov.color

    responses: list[ActivityTypeResponse] = []
    for at in activity_types:
        base = ActivityTypeResponse.model_validate(at)
        merged_color = rep_colors.get(at.id, at.color)
        allowed_subtypes = resolve_activity_type_spec(at).allowed_subtype_color_keys()
        raw_subtypes = subtype_colors.get(at.id, {})
        merged_subtypes = (
            {k: v for k, v in raw_subtypes.items() if k in allowed_subtypes}
            if allowed_subtypes
            else {}
        )
        responses.append(
            base.model_copy(update={"color": merged_color, "subtype_colors": merged_subtypes})
        )
    return responses


def _count_tracker_owners(db: Session, tracker_id: int) -> int:
    count = db.scalar(
        select(func.count())
        .select_from(TrackerMembership)
        .where(
            TrackerMembership.tracker_id == tracker_id,
            TrackerMembership.role == TrackerRole.OWNER.value,
        )
    )
    return int(count or 0)


def _ensure_not_last_owner(
    db: Session, tracker_id: int, membership: TrackerMembership, action_verb: str
) -> None:
    if membership.role == TrackerRole.OWNER.value and _count_tracker_owners(db, tracker_id) <= 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot {action_verb} the last Owner of a Tracker",
        )


@trackers_router.get("/members/directory", response_model=list[MemberDirectoryResponse])
def list_member_directory(
    _current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[MemberDirectoryResponse]:
    """List active family Members available for Tracker Role assignment."""
    members = db.scalars(
        select(Member).where(Member.is_active.is_(True)).order_by(Member.id.asc())
    )
    return [MemberDirectoryResponse.model_validate(m) for m in members]


@trackers_router.get("/trackers", response_model=list[TrackerResponse])
def list_trackers(
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[TrackerResponse]:
    """List all Trackers where the current Member holds a Tracker Role."""
    rows = db.execute(
        select(Tracker, TrackerMembership.role)
        .join(TrackerMembership, TrackerMembership.tracker_id == Tracker.id)
        .where(TrackerMembership.member_id == current_member.id)
        .order_by(Tracker.id.asc())
    ).all()

    return [_to_tracker_response(tracker, role) for tracker, role in rows]


@trackers_router.post(
    "/trackers", response_model=TrackerResponse, status_code=status.HTTP_201_CREATED
)
def create_tracker(
    payload: TrackerCreateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerResponse:
    """Create a Tracker and assign the creator as Owner."""
    name = _require_non_blank(payload.name, "Tracker name")
    birth_date = _resolve_babycare_birth_date(payload.category.value, payload.birth_date)
    if any(m.member_id == current_member.id for m in payload.members):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Creator cannot be included in initial members",
        )
    if payload.members:
        requested_ids = {m.member_id for m in payload.members}
        active_ids = set(
            db.scalars(
                select(Member.id).where(
                    Member.id.in_(requested_ids),
                    Member.is_active.is_(True),
                )
            ).all()
        )
        if active_ids != requested_ids:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Member not found",
            )

    tracker = Tracker(
        category=payload.category.value,
        name=name,
        birth_date=birth_date,
    )
    db.add(tracker)
    db.flush()

    membership = TrackerMembership(
        tracker_id=tracker.id,
        member_id=current_member.id,
        role=TrackerRole.OWNER.value,
    )
    db.add(membership)
    for initial_member in payload.members:
        db.add(
            TrackerMembership(
                tracker_id=tracker.id,
                member_id=initial_member.member_id,
                role=initial_member.role.value,
            )
        )
    if payload.category == TrackerCategory.WORKOUT:
        seed_default_workout_muscle_groups(db, tracker.id)
    db.commit()
    db.refresh(tracker)

    return _to_tracker_response(tracker, TrackerRole.OWNER.value)


@trackers_router.get("/trackers/{tracker_id}", response_model=TrackerDetailResponse)
def get_tracker(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerDetailResponse:
    """Retrieve a single accessible Tracker with its Activity Types."""
    access = get_tracker_access(db, tracker_id, current_member)
    activity_types = query_tracker_activity_types(db, access.tracker)
    return TrackerDetailResponse(
        id=access.tracker.id,
        category=TrackerCategory(access.tracker.category),
        name=access.tracker.name,
        birth_date=access.tracker.birth_date,
        my_role=TrackerRole(access.membership.role),
        night_sleep_start=access.tracker.night_sleep_start,
        night_sleep_end=access.tracker.night_sleep_end,
        elapsed_summary_keys=access.tracker.elapsed_summary_keys,
        created_at=access.tracker.created_at,
        updated_at=access.tracker.updated_at,
        activity_types=_to_activity_type_responses(db, access.tracker.id, activity_types),
    )


@trackers_router.patch("/trackers/{tracker_id}/sleep-settings", response_model=TrackerResponse)
def update_tracker_sleep_settings(
    tracker_id: int,
    payload: TrackerSleepSettingsUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerResponse:
    """Update a Tracker's night sleep classification window (Owner or Editor)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    access.tracker.night_sleep_start = payload.night_sleep_start
    access.tracker.night_sleep_end = payload.night_sleep_end
    db.commit()
    db.refresh(access.tracker)
    return _to_tracker_response(access.tracker, access.membership.role)


@trackers_router.patch(
    "/trackers/{tracker_id}/elapsed-summary-settings", response_model=TrackerResponse
)
def update_tracker_elapsed_summary_settings(
    tracker_id: int,
    payload: TrackerElapsedSummarySettingsUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerResponse:
    """Update a Tracker's elapsed summary banner keys (Owner or Editor)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    access.tracker.elapsed_summary_keys = payload.elapsed_summary_keys
    db.commit()
    db.refresh(access.tracker)
    return _to_tracker_response(access.tracker, access.membership.role)


@trackers_router.patch("/trackers/{tracker_id}", response_model=TrackerResponse)
def update_tracker(
    tracker_id: int,
    payload: TrackerUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerResponse:
    """Update Tracker settings (Owner only)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=OWNER_TRACKER_ROLES)
    if "name" in payload.model_fields_set:
        if payload.name is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Tracker name must not be blank",
            )
        access.tracker.name = _require_non_blank(payload.name, "Tracker name")
    if "birth_date" in payload.model_fields_set:
        access.tracker.birth_date = _resolve_babycare_birth_date(
            access.tracker.category, payload.birth_date
        )
    db.commit()
    db.refresh(access.tracker)
    return _to_tracker_response(access.tracker, access.membership.role)


@trackers_router.delete("/trackers/{tracker_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tracker(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    """Delete a Tracker (Owner only)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=OWNER_TRACKER_ROLES)
    db.delete(access.tracker)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@trackers_router.get(
    "/trackers/{tracker_id}/activity-types", response_model=list[ActivityTypeResponse]
)
def list_tracker_activity_types(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    include_inactive: bool = False,
) -> list[ActivityTypeResponse]:
    """List built-in and custom Activity Types for an accessible Tracker."""
    access = get_tracker_access(db, tracker_id, current_member)
    activity_types = query_tracker_activity_types(
        db, access.tracker, include_inactive=include_inactive
    )
    return _to_activity_type_responses(db, access.tracker.id, activity_types)


def _get_tracker_activity_type_orm(
    db: Session, tracker: Tracker, activity_type_id: int
) -> ActivityType:
    activity_type = db.scalar(
        select(ActivityType).where(
            ActivityType.id == activity_type_id,
            tracker_activity_types_filter(tracker),
        )
    )
    if activity_type is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Activity Type not found"
        )
    return activity_type


def _get_editable_custom_activity_type(
    db: Session, tracker: Tracker, activity_type_id: int
) -> ActivityType:
    activity_type = _get_tracker_activity_type_orm(db, tracker, activity_type_id)
    if is_builtin_activity_type(activity_type):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Built-in Activity Types cannot be modified or deleted",
        )
    return activity_type


def _validate_workout_template_fields(
    category: str,
    template_fields: WorkoutTemplateFields | WorkoutTemplateFieldsMap | dict[str, bool] | None,
    field_schema: list[Any] | None,
) -> dict[str, bool] | None:
    if template_fields is None:
        return None
    if category != TrackerCategory.WORKOUT.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="template_fields is only supported for workout trackers",
        )
    tpl = (
        template_fields.model_dump()
        if isinstance(template_fields, WorkoutTemplateFields)
        else dict(template_fields)
    )
    reserved = {key for key in WORKOUT_TEMPLATE_DETAIL_KEYS if tpl.get(key) is True}
    if reserved and field_schema:
        schema_keys = {
            item["key"] if isinstance(item, dict) else item.key
            for item in field_schema
        }
        colliding = sorted(reserved & schema_keys)
        if colliding:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Custom field keys cannot collide with active template_fields: {', '.join(colliding)}",
            )
    return tpl


def _validate_muscle_group_id(
    db: Session, tracker: Tracker, muscle_group_id: int | None
) -> int | None:
    if muscle_group_id is None:
        return None
    if tracker.category != TrackerCategory.WORKOUT.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="muscle_group_id is only supported for workout trackers",
        )
    exists = db.scalar(
        select(WorkoutMuscleGroup.id).where(
            WorkoutMuscleGroup.id == muscle_group_id,
            WorkoutMuscleGroup.tracker_id == tracker.id,
        )
    )
    if exists is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Muscle group not found in this Tracker",
        )
    return muscle_group_id


@trackers_router.post(
    "/trackers/{tracker_id}/activity-types",
    response_model=ActivityTypeResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_custom_activity_type(
    tracker_id: int,
    payload: CustomActivityTypeCreateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> ActivityTypeResponse:
    """Create a custom Activity Type on a Tracker (Owner or Editor)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    name = _require_non_blank(payload.name, "Activity Type name")
    template_fields = _validate_workout_template_fields(
        access.tracker.category, payload.template_fields, payload.field_schema
    )
    muscle_group_id = _validate_muscle_group_id(db, access.tracker, payload.muscle_group_id)
    copy_previous_entry = (
        payload.copy_previous_entry
        if payload.copy_previous_entry is not None
        else (access.tracker.category == TrackerCategory.WORKOUT.value)
    )

    max_order = db.scalar(
        select(func.max(ActivityType.display_order)).where(
            tracker_activity_types_filter(access.tracker)
        )
    )
    next_order = int(max_order or 0) + 1
    code = f"custom_{uuid.uuid4().hex[:12]}"

    activity_type = ActivityType(
        tracker_id=access.tracker.id,
        category=access.tracker.category,
        code=code,
        name=name,
        source_type="custom",
        supports_timer=payload.supports_timer,
        is_active=True,
        copy_previous_entry=copy_previous_entry,
        standalone=payload.standalone,
        template_fields=template_fields,
        display_order=next_order,
        color=payload.color,
        muscle_group_id=muscle_group_id,
        field_schema=[field.model_dump() for field in payload.field_schema],
    )
    db.add(activity_type)
    db.commit()
    db.refresh(activity_type)
    return ActivityTypeResponse.model_validate(activity_type)


def _apply_subtype_colors(
    db: Session,
    tracker_id: int,
    activity_type: ActivityType | ResolvedActivityType,
    subtype_colors_payload: dict[str, str | None] | None,
) -> None:
    if subtype_colors_payload is None:
        db.execute(
            delete(TrackerActivityColorOverride).where(
                TrackerActivityColorOverride.tracker_id == tracker_id,
                TrackerActivityColorOverride.activity_type_id == activity_type.id,
                TrackerActivityColorOverride.subtype_key != "",
            )
        )
        return

    allowed_subtypes = resolve_activity_type_spec(activity_type).allowed_subtype_color_keys()
    invalid_keys = [k for k in subtype_colors_payload if k not in allowed_subtypes]
    if invalid_keys:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unsupported subtype keys for {activity_type.code}: {', '.join(invalid_keys)}",
        )
    for subtype_key, color_val in subtype_colors_payload.items():
        _set_color_override(db, tracker_id, activity_type.id, subtype_key, color_val)


def _apply_color_and_subtype_updates(
    db: Session,
    tracker_id: int,
    activity_type: ActivityType,
    resolved: ResolvedActivityType,
    payload: ActivityTypeUpdateRequest | ActivityTypeColorsUpdateRequest,
    *,
    is_builtin: bool,
) -> None:
    if "subtype_colors" in payload.model_fields_set:
        _apply_subtype_colors(db, tracker_id, resolved, payload.subtype_colors)
    if "color" in payload.model_fields_set:
        if is_builtin:
            _set_color_override(db, tracker_id, activity_type.id, "", payload.color)
        else:
            activity_type.color = payload.color


def _commit_and_serialize_activity_type(
    db: Session, tracker_id: int, activity_type: ActivityType
) -> ActivityTypeResponse:
    db.commit()
    db.refresh(activity_type)
    resolved_after = resolve_activity_type_for_tracker(db, tracker_id, activity_type)
    return _to_activity_type_responses(db, tracker_id, [resolved_after])[0]


def _apply_common_activity_type_fields(
    target: ActivityType | TrackerActivityOverride,
    payload: ActivityTypeUpdateRequest,
) -> None:
    if "name" in payload.model_fields_set and payload.name is not None:
        target.name = _require_non_blank(payload.name, "Activity Type name")
    if "supports_timer" in payload.model_fields_set and payload.supports_timer is not None:
        target.supports_timer = payload.supports_timer
    if "is_active" in payload.model_fields_set and payload.is_active is not None:
        target.is_active = payload.is_active
    if (
        "copy_previous_entry" in payload.model_fields_set
        and payload.copy_previous_entry is not None
    ):
        target.copy_previous_entry = payload.copy_previous_entry


@trackers_router.patch(
    "/trackers/{tracker_id}/activity-types/{activity_type_id}",
    response_model=ActivityTypeResponse,
)
def update_activity_type(
    tracker_id: int,
    activity_type_id: int,
    payload: ActivityTypeUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> ActivityTypeResponse:
    """Update a built-in override or custom Activity Type on a Tracker (Owner or Editor)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    activity_type = _get_tracker_activity_type_orm(db, access.tracker, activity_type_id)

    if "supports_timer" in payload.model_fields_set and payload.supports_timer is False:
        running_timer_id = db.scalar(
            select(Entry.id)
            .where(
                Entry.tracker_id == access.tracker.id,
                Entry.activity_type_id == activity_type.id,
                Entry.ended_at.is_(None),
                Entry.deleted_at.is_(None),
            )
            .limit(1)
        )
        if running_timer_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="진행 중인 타이머가 있어 타이머 기능을 끌 수 없습니다",
            )

    is_builtin = is_builtin_activity_type(activity_type)
    if is_builtin:
        override = get_tracker_activity_override(db, access.tracker.id, activity_type.id)
        if override is None:
            override = TrackerActivityOverride(
                tracker_id=access.tracker.id,
                activity_type_id=activity_type.id,
            )
            db.add(override)

        _apply_common_activity_type_fields(override, payload)
        if "core_field_options" in payload.model_fields_set:
            if payload.core_field_options is None:
                override.core_field_options = None
            else:
                overridable_keys = resolve_activity_type_spec(activity_type).overridable_option_field_keys()
                invalid_keys = sorted(set(payload.core_field_options.keys()) - overridable_keys)
                if invalid_keys:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Core field options cannot be overridden for: {', '.join(invalid_keys)}",
                    )
                override.core_field_options = {
                    field_key: normalize_string_options(raw_opts)
                    for field_key, raw_opts in payload.core_field_options.items()
                }
        if "field_schema" in payload.model_fields_set:
            if payload.field_schema is not None:
                core_keys = get_builtin_core_field_keys(activity_type.code)
                colliding = [field.key for field in payload.field_schema if field.key in core_keys]
                if colliding:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Core built-in field keys cannot be overridden: {', '.join(colliding)}",
                    )
                override.extra_field_schema = [field.model_dump() for field in payload.field_schema]
            else:
                override.extra_field_schema = None

        resolved = merge_activity_type_with_override(activity_type, override)
    else:
        if "core_field_options" in payload.model_fields_set:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="core_field_options is only supported for built-in Activity Types",
            )
        _apply_common_activity_type_fields(activity_type, payload)
        if "standalone" in payload.model_fields_set and payload.standalone is not None:
            activity_type.standalone = payload.standalone
        next_template_fields = (
            payload.template_fields
            if "template_fields" in payload.model_fields_set
            else activity_type.template_fields
        )
        next_field_schema = (
            payload.field_schema
            if "field_schema" in payload.model_fields_set and payload.field_schema is not None
            else activity_type.field_schema
        )
        validated_tpl = _validate_workout_template_fields(
            access.tracker.category, next_template_fields, next_field_schema
        )
        if "template_fields" in payload.model_fields_set:
            activity_type.template_fields = validated_tpl
        if "muscle_group_id" in payload.model_fields_set:
            activity_type.muscle_group_id = _validate_muscle_group_id(
                db, access.tracker, payload.muscle_group_id
            )
        if "field_schema" in payload.model_fields_set and payload.field_schema is not None:
            activity_type.field_schema = [field.model_dump() for field in payload.field_schema]

        resolved = merge_activity_type_with_override(activity_type, None)

    _apply_color_and_subtype_updates(
        db, access.tracker.id, activity_type, resolved, payload, is_builtin=is_builtin
    )
    return _commit_and_serialize_activity_type(db, access.tracker.id, activity_type)


def _set_color_override(
    db: Session,
    tracker_id: int,
    activity_type_id: int,
    subtype_key: str,
    color: str | None,
) -> None:
    existing = db.scalar(
        select(TrackerActivityColorOverride).where(
            TrackerActivityColorOverride.tracker_id == tracker_id,
            TrackerActivityColorOverride.activity_type_id == activity_type_id,
            TrackerActivityColorOverride.subtype_key == subtype_key,
        )
    )
    if color is None:
        if existing is not None:
            db.delete(existing)
        return
    if existing is not None:
        existing.color = color
    else:
        db.add(
            TrackerActivityColorOverride(
                tracker_id=tracker_id,
                activity_type_id=activity_type_id,
                subtype_key=subtype_key,
                color=color,
            )
        )


@trackers_router.patch(
    "/trackers/{tracker_id}/activity-types/{activity_type_id}/colors",
    response_model=ActivityTypeResponse,
)
def update_activity_type_colors(
    tracker_id: int,
    activity_type_id: int,
    payload: ActivityTypeColorsUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> ActivityTypeResponse:
    """Update representative or subtype colors for a built-in or custom Activity Type."""
    access = get_tracker_access(
        db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES
    )
    activity_type = _get_tracker_activity_type_orm(db, access.tracker, activity_type_id)

    is_builtin = is_builtin_activity_type(activity_type)
    resolved = resolve_activity_type_for_tracker(db, access.tracker.id, activity_type)
    _apply_color_and_subtype_updates(
        db, access.tracker.id, activity_type, resolved, payload, is_builtin=is_builtin
    )
    return _commit_and_serialize_activity_type(db, access.tracker.id, activity_type)


@trackers_router.delete(
    "/trackers/{tracker_id}/activity-types/{activity_type_id}",
    response_model=ActivityTypeResponse,
)
def deactivate_custom_activity_type(
    tracker_id: int,
    activity_type_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> ActivityTypeResponse:
    """Deactivate a custom Activity Type so existing Entries remain intact (Owner or Editor)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    activity_type = _get_editable_custom_activity_type(db, access.tracker, activity_type_id)
    activity_type.is_active = False
    db.commit()
    db.refresh(activity_type)
    return ActivityTypeResponse.model_validate(activity_type)


@trackers_router.get("/trackers/{tracker_id}/members", response_model=list[TrackerMemberResponse])
def list_tracker_members(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[TrackerMemberResponse]:
    """List Member role assignments for an accessible Tracker."""
    get_tracker_access(db, tracker_id, current_member)
    rows = db.execute(
        select(TrackerMembership, Member)
        .join(Member, Member.id == TrackerMembership.member_id)
        .where(TrackerMembership.tracker_id == tracker_id)
        .order_by(TrackerMembership.id.asc())
    ).all()
    return [_to_tracker_member_response(member, membership.role) for membership, member in rows]


@trackers_router.post(
    "/trackers/{tracker_id}/members",
    response_model=TrackerMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
def assign_tracker_member(
    tracker_id: int,
    payload: TrackerMemberCreateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerMemberResponse:
    """Assign a Tracker Role to an active Member (Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=OWNER_TRACKER_ROLES)

    target_member = db.scalar(
        select(Member).where(Member.id == payload.member_id, Member.is_active.is_(True))
    )
    if target_member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    existing = db.scalar(
        select(TrackerMembership).where(
            TrackerMembership.tracker_id == tracker_id,
            TrackerMembership.member_id == payload.member_id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Member already has a role on this Tracker",
        )

    membership = TrackerMembership(
        tracker_id=tracker_id,
        member_id=target_member.id,
        role=payload.role.value,
    )
    db.add(membership)
    db.commit()
    return _to_tracker_member_response(target_member, membership.role)


@trackers_router.patch(
    "/trackers/{tracker_id}/members/{member_id}",
    response_model=TrackerMemberResponse,
)
def update_tracker_member_role(
    tracker_id: int,
    member_id: int,
    payload: TrackerMemberUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerMemberResponse:
    """Update a Member's Tracker Role (Owner only, protects last Owner)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=OWNER_TRACKER_ROLES)
    row = db.execute(
        select(TrackerMembership, Member)
        .join(Member, Member.id == TrackerMembership.member_id)
        .where(
            TrackerMembership.tracker_id == tracker_id,
            TrackerMembership.member_id == member_id,
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Tracker membership not found"
        )

    membership, target_member = row
    if payload.role != TrackerRole.OWNER:
        _ensure_not_last_owner(db, tracker_id, membership, "demote")

    membership.role = payload.role.value
    db.commit()
    return _to_tracker_member_response(target_member, membership.role)


@trackers_router.delete(
    "/trackers/{tracker_id}/members/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_tracker_member(
    tracker_id: int,
    member_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> Response:
    """Remove a Member's access from a Tracker (Owner only, protects last Owner)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=OWNER_TRACKER_ROLES)
    membership = db.scalar(
        select(TrackerMembership).where(
            TrackerMembership.tracker_id == tracker_id,
            TrackerMembership.member_id == member_id,
        )
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Tracker membership not found"
        )

    _ensure_not_last_owner(db, tracker_id, membership, "remove")

    db.delete(membership)
    db.commit()
    broker.disconnect_tracker_member(tracker_id, member_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
