import asyncio
from datetime import datetime
from typing import Annotated, NoReturn

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.schemas import (
    EntryCreateRequest,
    EntryPrefillResponse,
    EntryResponse,
    EntryUpdateRequest,
    TimerStartRequest,
    TimerStopRequest,
    TimerUpdateRequest,
    validate_builtin_entry_payload,
    validate_custom_entry_payload,
)
from app.entries.sse import TrackerEventBroker, format_sse_event, get_sse_broker
from app.models import ActivityType, Entry, Member, Tracker, ensure_utc, utcnow
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access
from app.trackers.router import tracker_activity_types_filter

entries_router = APIRouter(prefix="/api/trackers/{tracker_id}/entries", tags=["entries"])
timers_router = APIRouter(prefix="/api/trackers/{tracker_id}/timers", tags=["timers"])
events_router = APIRouter(prefix="/api/trackers/{tracker_id}/events", tags=["events"])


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


def _validate_time_range(started_at: datetime, ended_at: datetime | None) -> tuple[datetime, datetime | None]:
    norm_start = ensure_utc(started_at)
    norm_end = ensure_utc(ended_at) if ended_at is not None else None
    if norm_end is not None and norm_end < norm_start:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="ended_at must be greater than or equal to started_at",
        )
    return norm_start, norm_end


def _load_member_names(db: Session, entries: list[Entry]) -> dict[int, str]:
    member_ids: set[int] = set()
    for entry in entries:
        for member_id in (entry.created_by, entry.updated_by, entry.deleted_by):
            if member_id is not None:
                member_ids.add(member_id)
    if not member_ids:
        return {}
    rows = db.execute(select(Member.id, Member.display_name).where(Member.id.in_(member_ids))).all()
    return {mid: name for mid, name in rows}


def _validate_entry_payload(
    activity_type: ActivityType, details: dict, memo: str | None
) -> tuple[dict, str | None]:
    try:
        if activity_type.source_type == "custom":
            return validate_custom_entry_payload(activity_type.field_schema, details, memo)
        return validate_builtin_entry_payload(activity_type.code, details, memo)
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def _serialize_entry(db: Session, entry: Entry, activity_type: ActivityType) -> EntryResponse:
    names = _load_member_names(db, [entry])
    return _to_entry_response(entry, activity_type, names)


def _to_entry_response(
    entry: Entry, activity_type: ActivityType, member_names: dict[int, str]
) -> EntryResponse:
    return EntryResponse(
        id=entry.id,
        tracker_id=entry.tracker_id,
        activity_type_id=entry.activity_type_id,
        activity_type_code=activity_type.code,
        activity_type_name=activity_type.name,
        started_at=ensure_utc(entry.started_at),
        ended_at=ensure_utc(entry.ended_at) if entry.ended_at is not None else None,
        memo=entry.memo,
        details=entry.details,
        created_by=entry.created_by,
        created_by_name=member_names.get(entry.created_by) if entry.created_by is not None else None,
        updated_by=entry.updated_by,
        updated_by_name=member_names.get(entry.updated_by) if entry.updated_by is not None else None,
        deleted_at=ensure_utc(entry.deleted_at) if entry.deleted_at is not None else None,
        deleted_by=entry.deleted_by,
        deleted_by_name=member_names.get(entry.deleted_by) if entry.deleted_by is not None else None,
        created_at=ensure_utc(entry.created_at),
        updated_at=ensure_utc(entry.updated_at),
    )


def _raise_active_timer_conflict(
    db: Session, tracker_id: int, activity_type: ActivityType
) -> NoReturn:
    existing = db.scalar(
        select(Entry).where(
            Entry.tracker_id == tracker_id,
            Entry.activity_type_id == activity_type.id,
            Entry.ended_at.is_(None),
            Entry.deleted_at.is_(None),
        )
    )
    if existing is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ACTIVE_TIMER_CONFLICT",
                "message": f"이미 {activity_type.name} 타이머가 진행 중입니다",
                "activity_type_name": activity_type.name,
            },
        )
    creator_name = "가족"
    if existing.created_by is not None:
        member_name = db.scalar(select(Member.display_name).where(Member.id == existing.created_by))
        if member_name:
            creator_name = member_name
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "ACTIVE_TIMER_CONFLICT",
            "message": f"이미 {creator_name}님이 {activity_type.name} 타이머를 진행 중입니다",
            "entry_id": existing.id,
            "started_at": ensure_utc(existing.started_at).isoformat(),
            "display_name": creator_name,
            "activity_type_name": activity_type.name,
        },
    )


def _commit_entry_or_timer_conflict(
    db: Session, tracker_id: int, activity_type: ActivityType
) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        _raise_active_timer_conflict(db, tracker_id, activity_type)


def _publish_tracker_update(
    broker: TrackerEventBroker, tracker_id: int, reason: str, entry_id: int
) -> None:
    broker.publish(
        tracker_id,
        "tracker_updated",
        {"tracker_id": tracker_id, "reason": reason, "entry_id": entry_id},
    )


@entries_router.post("", response_model=EntryResponse, status_code=status.HTTP_201_CREATED)
def create_entry(
    tracker_id: int,
    payload: EntryCreateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> EntryResponse:
    """Create a new Entry in a Tracker (Editor or Owner only)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    activity_type = _resolve_activity_type(db, access.tracker, payload.activity_type_id)
    started_at, ended_at = _validate_time_range(payload.started_at, payload.ended_at)
    if not activity_type.supports_timer and ended_at is None:
        ended_at = started_at

    validated_details, normalized_memo = _validate_entry_payload(
        activity_type, payload.details, payload.memo
    )

    entry = Entry(
        tracker_id=access.tracker.id,
        activity_type_id=activity_type.id,
        started_at=started_at,
        ended_at=ended_at,
        memo=normalized_memo,
        details=validated_details,
        created_by=current_member.id,
        updated_by=current_member.id,
    )
    db.add(entry)
    _commit_entry_or_timer_conflict(db, access.tracker.id, activity_type)
    db.refresh(entry)
    _publish_tracker_update(broker, access.tracker.id, "entry_created", entry.id)

    return _serialize_entry(db, entry, activity_type)


def _get_entry_with_type(
    db: Session, tracker_id: int, entry_id: int, *, include_deleted: bool = False
) -> tuple[Entry, ActivityType]:
    stmt = (
        select(Entry, ActivityType)
        .join(ActivityType, ActivityType.id == Entry.activity_type_id)
        .where(Entry.id == entry_id, Entry.tracker_id == tracker_id)
    )
    if not include_deleted:
        stmt = stmt.where(Entry.deleted_at.is_(None))
    row = db.execute(stmt).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found")
    return row[0], row[1]


@entries_router.get("", response_model=list[EntryResponse])
def list_entries(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[EntryResponse]:
    """List non-deleted Entries for an accessible Tracker ordered chronologically (newest first)."""
    get_tracker_access(db, tracker_id, current_member)
    rows = db.execute(
        select(Entry, ActivityType)
        .join(ActivityType, ActivityType.id == Entry.activity_type_id)
        .where(Entry.tracker_id == tracker_id, Entry.deleted_at.is_(None))
        .order_by(Entry.started_at.desc(), Entry.id.desc())
    ).all()
    entries = [entry for entry, _ in rows]
    names = _load_member_names(db, entries)
    return [_to_entry_response(entry, activity_type, names) for entry, activity_type in rows]


@entries_router.get("/prefill", response_model=EntryPrefillResponse)
def get_entry_prefill(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> EntryPrefillResponse:
    """Return prefill hints from the latest breastfeeding and formula Entries."""
    get_tracker_access(db, tracker_id, current_member)

    def _latest_details(code: str) -> dict | None:
        return db.scalar(
            select(Entry.details)
            .join(ActivityType, ActivityType.id == Entry.activity_type_id)
            .where(
                Entry.tracker_id == tracker_id,
                Entry.deleted_at.is_(None),
                ActivityType.code == code,
            )
            .order_by(Entry.started_at.desc(), Entry.id.desc())
            .limit(1)
        )

    bf_details = _latest_details("breastfeeding")
    formula_rows = db.scalars(
        select(Entry.details)
        .join(ActivityType, ActivityType.id == Entry.activity_type_id)
        .where(
            Entry.tracker_id == tracker_id,
            Entry.deleted_at.is_(None),
            ActivityType.code == "formula",
        )
        .order_by(Entry.started_at.desc(), Entry.id.desc())
        .limit(20)
    ).all()

    last_side = bf_details.get("side") if isinstance(bf_details, dict) else None
    last_ml: int | None = None
    for details in formula_rows:
        if not isinstance(details, dict):
            continue
        candidate = details.get("amount_ml")
        if isinstance(candidate, int) and not isinstance(candidate, bool):
            last_ml = candidate
            break
    return EntryPrefillResponse(
        breastfeeding_last_side=last_side if last_side in ("좌", "우") else None,
        formula_last_amount_ml=last_ml,
    )


@entries_router.patch("/{entry_id}", response_model=EntryResponse)
def update_entry(
    tracker_id: int,
    entry_id: int,
    payload: EntryUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> EntryResponse:
    """Update an Entry's timestamps, details, or memo using LWW (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    entry, activity_type = _get_entry_with_type(db, tracker_id, entry_id)

    next_started = (
        payload.started_at if "started_at" in payload.model_fields_set and payload.started_at is not None else entry.started_at
    )
    if not activity_type.supports_timer and (
        "ended_at" not in payload.model_fields_set or payload.ended_at is None
    ):
        next_ended = next_started
    else:
        next_ended = (
            payload.ended_at if "ended_at" in payload.model_fields_set else entry.ended_at
        )
    started_at, ended_at = _validate_time_range(next_started, next_ended)

    next_details = payload.details if "details" in payload.model_fields_set and payload.details is not None else entry.details
    next_memo = payload.memo if "memo" in payload.model_fields_set else entry.memo

    validated_details, normalized_memo = _validate_entry_payload(
        activity_type, next_details, next_memo
    )

    entry.started_at = started_at
    entry.ended_at = ended_at
    entry.details = validated_details
    entry.memo = normalized_memo
    entry.updated_by = current_member.id
    entry.updated_at = utcnow()
    _commit_entry_or_timer_conflict(db, tracker_id, activity_type)
    db.refresh(entry)
    _publish_tracker_update(broker, tracker_id, "entry_updated", entry.id)

    return _serialize_entry(db, entry, activity_type)


@entries_router.delete("/{entry_id}", response_model=EntryResponse)
def delete_entry(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> EntryResponse:
    """Soft-delete an Entry by recording deleted_at and deleted_by (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    entry, activity_type = _get_entry_with_type(db, tracker_id, entry_id)

    now = utcnow()
    entry.deleted_at = now
    entry.deleted_by = current_member.id
    entry.updated_by = current_member.id
    entry.updated_at = now
    db.commit()
    db.refresh(entry)
    _publish_tracker_update(broker, tracker_id, "entry_deleted", entry.id)

    return _serialize_entry(db, entry, activity_type)


@entries_router.post("/{entry_id}/restore", response_model=EntryResponse)
def restore_entry(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> EntryResponse:
    """Restore a soft-deleted Entry (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    entry, activity_type = _get_entry_with_type(db, tracker_id, entry_id, include_deleted=True)
    if entry.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Entry is not deleted",
        )

    entry.deleted_at = None
    entry.deleted_by = None
    entry.updated_by = current_member.id
    entry.updated_at = utcnow()
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot restore active timer while another timer is already running",
        ) from exc
    db.refresh(entry)
    _publish_tracker_update(broker, tracker_id, "entry_restored", entry.id)

    return _serialize_entry(db, entry, activity_type)


def _get_active_timer_or_error(
    db: Session, tracker_id: int, entry_id: int
) -> tuple[Entry, ActivityType]:
    entry, activity_type = _get_entry_with_type(db, tracker_id, entry_id, include_deleted=True)
    if entry.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "TIMER_CANCELLED", "message": "이미 취소된 타이머입니다"},
        )
    if entry.ended_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "TIMER_ALREADY_ENDED", "message": "이미 종료된 기록입니다"},
        )
    return entry, activity_type


@timers_router.get("", response_model=list[EntryResponse])
def list_active_timers(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[EntryResponse]:
    """List currently running Active Timers for a Tracker."""
    get_tracker_access(db, tracker_id, current_member)
    rows = db.execute(
        select(Entry, ActivityType)
        .join(ActivityType, ActivityType.id == Entry.activity_type_id)
        .where(
            Entry.tracker_id == tracker_id,
            Entry.ended_at.is_(None),
            Entry.deleted_at.is_(None),
        )
        .order_by(Entry.started_at.asc(), Entry.id.asc())
    ).all()
    entries = [entry for entry, _ in rows]
    names = _load_member_names(db, entries)
    return [_to_entry_response(entry, activity_type, names) for entry, activity_type in rows]


@timers_router.post("/start", response_model=EntryResponse, status_code=status.HTTP_201_CREATED)
def start_timer(
    tracker_id: int,
    payload: TimerStartRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> EntryResponse:
    """Start an Active Timer for a timer-supported Activity Type (Editor or Owner only)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    activity_type = _resolve_activity_type(db, access.tracker, payload.activity_type_id)
    if not activity_type.supports_timer:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Activity Type does not support Active Timer",
        )

    started_at = ensure_utc(payload.started_at) if payload.started_at is not None else utcnow()
    validated_details, normalized_memo = _validate_entry_payload(
        activity_type, payload.details, payload.memo
    )

    entry = Entry(
        tracker_id=access.tracker.id,
        activity_type_id=activity_type.id,
        started_at=started_at,
        ended_at=None,
        memo=normalized_memo,
        details=validated_details,
        created_by=current_member.id,
        updated_by=current_member.id,
    )
    db.add(entry)
    _commit_entry_or_timer_conflict(db, access.tracker.id, activity_type)
    db.refresh(entry)
    _publish_tracker_update(broker, access.tracker.id, "timer_started", entry.id)
    return _serialize_entry(db, entry, activity_type)


def _apply_timer_fields(
    entry: Entry,
    activity_type: ActivityType,
    payload: TimerStopRequest | TimerUpdateRequest,
    member_id: int,
    *,
    ended_at: datetime | None = None,
) -> None:
    next_started = (
        payload.started_at
        if "started_at" in payload.model_fields_set and payload.started_at is not None
        else entry.started_at
    )
    started_at, validated_ended = _validate_time_range(next_started, ended_at)
    next_details = (
        payload.details
        if "details" in payload.model_fields_set and payload.details is not None
        else entry.details
    )
    next_memo = payload.memo if "memo" in payload.model_fields_set else entry.memo
    validated_details, normalized_memo = _validate_entry_payload(
        activity_type, next_details, next_memo
    )

    entry.started_at = started_at
    if validated_ended is not None:
        entry.ended_at = validated_ended
    entry.details = validated_details
    entry.memo = normalized_memo
    entry.updated_by = member_id
    entry.updated_at = utcnow()


@timers_router.post("/{entry_id}/stop", response_model=EntryResponse)
def stop_timer(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    payload: TimerStopRequest | None = None,
) -> EntryResponse:
    """Stop an Active Timer, optionally correcting timestamps, details, or memo."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    entry, activity_type = _get_active_timer_or_error(db, tracker_id, entry_id)

    req = payload or TimerStopRequest()
    next_ended = (
        req.ended_at
        if "ended_at" in req.model_fields_set and req.ended_at is not None
        else utcnow()
    )
    _apply_timer_fields(entry, activity_type, req, current_member.id, ended_at=next_ended)
    db.commit()
    db.refresh(entry)
    _publish_tracker_update(broker, tracker_id, "timer_stopped", entry.id)
    return _serialize_entry(db, entry, activity_type)


@timers_router.patch("/{entry_id}", response_model=EntryResponse)
def update_timer(
    tracker_id: int,
    entry_id: int,
    payload: TimerUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> EntryResponse:
    """Update an Active Timer's started_at, details, or memo."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    entry, activity_type = _get_active_timer_or_error(db, tracker_id, entry_id)

    _apply_timer_fields(entry, activity_type, payload, current_member.id)
    db.commit()
    db.refresh(entry)
    _publish_tracker_update(broker, tracker_id, "timer_updated", entry.id)
    return _serialize_entry(db, entry, activity_type)


@timers_router.delete("/{entry_id}", response_model=EntryResponse)
def cancel_timer(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> EntryResponse:
    """Cancel an Active Timer via Soft Delete so a new timer can be started."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    entry, activity_type = _get_active_timer_or_error(db, tracker_id, entry_id)

    now = utcnow()
    entry.deleted_at = now
    entry.deleted_by = current_member.id
    entry.updated_by = current_member.id
    entry.updated_at = now
    db.commit()
    db.refresh(entry)
    _publish_tracker_update(broker, tracker_id, "timer_cancelled", entry.id)
    return _serialize_entry(db, entry, activity_type)


@events_router.get("")
async def stream_tracker_events(
    tracker_id: int,
    request: Request,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> StreamingResponse:
    """Stream real-time Tracker updates over Server-Sent Events (SSE)."""
    get_tracker_access(db, tracker_id, current_member)
    subscriber = broker.subscribe(tracker_id, current_member.id)

    async def event_stream():
        try:
            yield format_sse_event("connected", {"tracker_id": tracker_id})
            while True:
                if await request.is_disconnected():
                    break
                try:
                    item = await asyncio.wait_for(subscriber.queue.get(), timeout=25.0)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if item is None:
                    break
                yield item
        finally:
            broker.unsubscribe(subscriber)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
