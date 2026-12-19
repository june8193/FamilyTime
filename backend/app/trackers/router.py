import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.activity_types import (
    get_tracker_activity_type,
    resolve_activity_type_spec,
    tracker_activity_types_filter,
)
from app.activity_types import (
    list_tracker_activity_types as query_tracker_activity_types,
)
from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import (
    ActivityType,
    Member,
    Subject,
    Tracker,
    TrackerActivityColorOverride,
    TrackerMembership,
    TrackerRole,
)
from app.trackers.rbac import EDITOR_TRACKER_ROLES, OWNER_TRACKER_ROLES, get_tracker_access
from app.trackers.schemas import (
    ActivityTypeColorsUpdateRequest,
    ActivityTypeResponse,
    CustomActivityTypeCreateRequest,
    CustomActivityTypeUpdateRequest,
    MemberDirectoryResponse,
    SubjectCreateRequest,
    SubjectSummaryResponse,
    SubjectUpdateRequest,
    SubjectWithTrackersResponse,
    TrackerCreateRequest,
    TrackerDetailResponse,
    TrackerMemberCreateRequest,
    TrackerMemberResponse,
    TrackerMemberUpdateRequest,
    TrackerResponse,
    TrackerSleepSettingsUpdateRequest,
    TrackerSummaryResponse,
    TrackerUpdateRequest,
)

trackers_router = APIRouter(prefix="/api", tags=["trackers"])


def _require_non_blank(value: str, field_label: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"{field_label} must not be blank",
        )
    return stripped


def _to_tracker_response(
    tracker: Tracker, subject: Subject, role: str
) -> TrackerResponse:
    return TrackerResponse(
        id=tracker.id,
        subject_id=tracker.subject_id,
        category=tracker.category,
        name=tracker.name,
        my_role=TrackerRole(role),
        night_sleep_start=tracker.night_sleep_start,
        night_sleep_end=tracker.night_sleep_end,
        subject=SubjectSummaryResponse.model_validate(subject),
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
    db: Session, tracker_id: int, activity_types: list[ActivityType]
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
        merged_subtypes = subtype_colors.get(at.id, {})
        responses.append(
            base.model_copy(update={"color": merged_color, "subtype_colors": merged_subtypes})
        )
    return responses


def _require_subject_owner(db: Session, subject_id: int, member: Member) -> Subject:
    subject = db.scalar(select(Subject).where(Subject.id == subject_id))
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    roles = list(
        db.scalars(
            select(TrackerMembership.role)
            .join(Tracker, Tracker.id == TrackerMembership.tracker_id)
            .where(Tracker.subject_id == subject_id, TrackerMembership.member_id == member.id)
        )
    )
    if roles:
        if TrackerRole.OWNER.value not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Owner role required for this Subject",
            )
        return subject

    tracker_count = db.scalar(
        select(func.count()).select_from(Tracker).where(Tracker.subject_id == subject_id)
    )
    if tracker_count == 0 and (subject.created_by == member.id or member.is_system_admin):
        return subject

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")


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


@trackers_router.get("/subjects", response_model=list[SubjectWithTrackersResponse])
def list_subjects(
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[SubjectWithTrackersResponse]:
    """List Subjects that contain at least one Tracker accessible to the current Member."""
    rows = db.execute(
        select(Subject, Tracker, TrackerMembership.role)
        .join(Tracker, Tracker.subject_id == Subject.id)
        .join(TrackerMembership, TrackerMembership.tracker_id == Tracker.id)
        .where(TrackerMembership.member_id == current_member.id)
        .order_by(Subject.id.asc(), Tracker.id.asc())
    ).all()

    grouped: dict[int, SubjectWithTrackersResponse] = {}
    for subject, tracker, role in rows:
        entry = grouped.get(subject.id)
        if entry is None:
            entry = SubjectWithTrackersResponse(
                id=subject.id,
                name=subject.name,
                birth_date=subject.birth_date,
                trackers=[],
            )
            grouped[subject.id] = entry
        entry.trackers.append(
            TrackerSummaryResponse(
                id=tracker.id,
                subject_id=tracker.subject_id,
                category=tracker.category,
                name=tracker.name,
                my_role=TrackerRole(role),
                night_sleep_start=tracker.night_sleep_start,
                night_sleep_end=tracker.night_sleep_end,
            )
        )
    return list(grouped.values())


@trackers_router.post(
    "/subjects", response_model=SubjectSummaryResponse, status_code=status.HTTP_201_CREATED
)
def create_subject(
    payload: SubjectCreateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> SubjectSummaryResponse:
    """Create a new Subject with an optional birth_date."""
    name = _require_non_blank(payload.name, "Subject name")
    subject = Subject(name=name, birth_date=payload.birth_date, created_by=current_member.id)
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return SubjectSummaryResponse.model_validate(subject)


@trackers_router.patch("/subjects/{subject_id}", response_model=SubjectSummaryResponse)
def update_subject(
    subject_id: int,
    payload: SubjectUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> SubjectSummaryResponse:
    """Update a Subject's name or birth_date (Owner only)."""
    subject = _require_subject_owner(db, subject_id, current_member)
    if "name" in payload.model_fields_set and payload.name is not None:
        subject.name = _require_non_blank(payload.name, "Subject name")
    if "birth_date" in payload.model_fields_set:
        subject.birth_date = payload.birth_date
    db.commit()
    db.refresh(subject)
    return SubjectSummaryResponse.model_validate(subject)


@trackers_router.get("/trackers", response_model=list[TrackerResponse])
def list_trackers(
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[TrackerResponse]:
    """List all Trackers where the current Member holds a Tracker Role."""
    rows = db.execute(
        select(Tracker, Subject, TrackerMembership.role)
        .join(Subject, Subject.id == Tracker.subject_id)
        .join(TrackerMembership, TrackerMembership.tracker_id == Tracker.id)
        .where(TrackerMembership.member_id == current_member.id)
        .order_by(Tracker.id.asc())
    ).all()

    return [_to_tracker_response(tracker, subject, role) for tracker, subject, role in rows]


@trackers_router.post(
    "/trackers", response_model=TrackerResponse, status_code=status.HTTP_201_CREATED
)
def create_tracker(
    payload: TrackerCreateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerResponse:
    """Create a Tracker under a Subject and assign the creator as Owner."""
    subject = _require_subject_owner(db, payload.subject_id, current_member)
    name = _require_non_blank(payload.name, "Tracker name")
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

    tracker = Tracker(subject_id=subject.id, category=payload.category, name=name)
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
    db.commit()
    db.refresh(tracker)

    return _to_tracker_response(tracker, subject, TrackerRole.OWNER.value)


@trackers_router.get("/trackers/{tracker_id}", response_model=TrackerDetailResponse)
def get_tracker(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerDetailResponse:
    """Retrieve a single accessible Tracker with its Subject and Activity Types."""
    access = get_tracker_access(db, tracker_id, current_member)
    activity_types = query_tracker_activity_types(db, access.tracker)
    return TrackerDetailResponse(
        id=access.tracker.id,
        subject_id=access.tracker.subject_id,
        category=access.tracker.category,
        name=access.tracker.name,
        my_role=TrackerRole(access.membership.role),
        night_sleep_start=access.tracker.night_sleep_start,
        night_sleep_end=access.tracker.night_sleep_end,
        subject=SubjectSummaryResponse.model_validate(access.tracker.subject),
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
    return _to_tracker_response(access.tracker, access.tracker.subject, access.membership.role)


@trackers_router.patch("/trackers/{tracker_id}", response_model=TrackerResponse)
def update_tracker(
    tracker_id: int,
    payload: TrackerUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> TrackerResponse:
    """Update Tracker settings (Owner only)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=OWNER_TRACKER_ROLES)
    access.tracker.name = _require_non_blank(payload.name, "Tracker name")
    db.commit()
    db.refresh(access.tracker)
    return _to_tracker_response(access.tracker, access.tracker.subject, access.membership.role)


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


def _get_editable_custom_activity_type(
    db: Session, tracker: Tracker, activity_type_id: int
) -> ActivityType:
    activity_type = get_tracker_activity_type(
        db, tracker, activity_type_id, active_only=False
    )
    if activity_type is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Activity Type not found"
        )
    if activity_type.source_type == "built-in" or activity_type.tracker_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Built-in Activity Types cannot be modified or deleted",
        )
    return activity_type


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
        display_order=next_order,
        color=payload.color,
        field_schema=[field.model_dump() for field in payload.field_schema],
    )
    db.add(activity_type)
    db.commit()
    db.refresh(activity_type)
    return ActivityTypeResponse.model_validate(activity_type)


@trackers_router.patch(
    "/trackers/{tracker_id}/activity-types/{activity_type_id}",
    response_model=ActivityTypeResponse,
)
def update_custom_activity_type(
    tracker_id: int,
    activity_type_id: int,
    payload: CustomActivityTypeUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> ActivityTypeResponse:
    """Update a custom Activity Type on a Tracker (Owner or Editor, built-in blocked)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    activity_type = _get_editable_custom_activity_type(db, access.tracker, activity_type_id)

    if "name" in payload.model_fields_set and payload.name is not None:
        activity_type.name = _require_non_blank(payload.name, "Activity Type name")
    if "supports_timer" in payload.model_fields_set and payload.supports_timer is not None:
        activity_type.supports_timer = payload.supports_timer
    if "is_active" in payload.model_fields_set and payload.is_active is not None:
        activity_type.is_active = payload.is_active
    if "color" in payload.model_fields_set:
        activity_type.color = payload.color
    if "field_schema" in payload.model_fields_set and payload.field_schema is not None:
        activity_type.field_schema = [field.model_dump() for field in payload.field_schema]

    db.commit()
    db.refresh(activity_type)
    return ActivityTypeResponse.model_validate(activity_type)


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
    activity_type = get_tracker_activity_type(
        db, access.tracker, activity_type_id, active_only=False
    )
    if activity_type is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Activity Type not found"
        )

    is_builtin = activity_type.source_type == "built-in" or activity_type.tracker_id is None

    if "subtype_colors" in payload.model_fields_set:
        if payload.subtype_colors is None:
            db.execute(
                delete(TrackerActivityColorOverride).where(
                    TrackerActivityColorOverride.tracker_id == access.tracker.id,
                    TrackerActivityColorOverride.activity_type_id == activity_type.id,
                    TrackerActivityColorOverride.subtype_key != "",
                )
            )
        else:
            allowed_subtypes = resolve_activity_type_spec(
                activity_type
            ).allowed_subtype_color_keys()
            invalid_keys = [k for k in payload.subtype_colors if k not in allowed_subtypes]
            if invalid_keys:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Unsupported subtype keys for {activity_type.code}: {', '.join(invalid_keys)}",
                )
            for subtype_key, color_val in payload.subtype_colors.items():
                _set_color_override(
                    db, access.tracker.id, activity_type.id, subtype_key, color_val
                )

    if "color" in payload.model_fields_set:
        if is_builtin:
            _set_color_override(db, access.tracker.id, activity_type.id, "", payload.color)
        else:
            activity_type.color = payload.color

    db.commit()
    db.refresh(activity_type)
    return _to_activity_type_responses(db, access.tracker.id, [activity_type])[0]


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
