from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import ActivityType, Member, Subject, Tracker, TrackerMembership, TrackerRole
from app.trackers.rbac import OWNER_TRACKER_ROLES, get_tracker_access
from app.trackers.schemas import (
    ActivityTypeResponse,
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


def _list_tracker_activity_types(db: Session, tracker: Tracker) -> list[ActivityType]:
    return list(
        db.scalars(
            select(ActivityType)
            .where(
                or_(
                    (ActivityType.tracker_id.is_(None)) & (ActivityType.category == tracker.category),
                    ActivityType.tracker_id == tracker.id,
                )
            )
            .order_by(ActivityType.display_order.asc(), ActivityType.id.asc())
        )
    )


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

    tracker = Tracker(subject_id=subject.id, category=payload.category, name=name)
    db.add(tracker)
    db.flush()

    membership = TrackerMembership(
        tracker_id=tracker.id,
        member_id=current_member.id,
        role=TrackerRole.OWNER.value,
    )
    db.add(membership)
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
    activity_types = _list_tracker_activity_types(db, access.tracker)
    return TrackerDetailResponse(
        id=access.tracker.id,
        subject_id=access.tracker.subject_id,
        category=access.tracker.category,
        name=access.tracker.name,
        my_role=TrackerRole(access.membership.role),
        subject=SubjectSummaryResponse.model_validate(access.tracker.subject),
        created_at=access.tracker.created_at,
        updated_at=access.tracker.updated_at,
        activity_types=[ActivityTypeResponse.model_validate(at) for at in activity_types],
    )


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
) -> list[ActivityTypeResponse]:
    """List built-in and custom Activity Types for an accessible Tracker."""
    access = get_tracker_access(db, tracker_id, current_member)
    return [
        ActivityTypeResponse.model_validate(at)
        for at in _list_tracker_activity_types(db, access.tracker)
    ]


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
