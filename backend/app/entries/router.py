import asyncio
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.ledger import (
    ActiveTimerConflict,
    EntryLedger,
    EntryNotDeleted,
    EntryNotFound,
    EntryValidationError,
    InvalidActivityType,
    TimerAlreadyEnded,
    TimerCancelled,
    TimerNotSupported,
)
from app.entries.schemas import (
    EntryCreateRequest,
    EntryListResponse,
    EntryPrefillResponse,
    EntryResponse,
    EntryUpdateRequest,
    TimerStartRequest,
    TimerStopRequest,
    TimerUpdateRequest,
)
from app.entries.sse import TrackerEventBroker, format_sse_event, get_sse_broker
from app.models import Member
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access

entries_router = APIRouter(prefix="/api/trackers/{tracker_id}/entries", tags=["entries"])
timers_router = APIRouter(prefix="/api/trackers/{tracker_id}/timers", tags=["timers"])
events_router = APIRouter(prefix="/api/trackers/{tracker_id}/events", tags=["events"])


@contextmanager
def _translate_ledger_errors() -> Iterator[None]:
    try:
        yield
    except ActiveTimerConflict as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=exc.to_detail(),
        ) from exc
    except TimerAlreadyEnded as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "TIMER_ALREADY_ENDED", "message": str(exc)},
        ) from exc
    except TimerCancelled as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "TIMER_CANCELLED", "message": str(exc)},
        ) from exc
    except EntryNotDeleted as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except EntryNotFound as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidActivityType, EntryValidationError, TimerNotSupported) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def _get_origin_client_id(
    x_client_id: Annotated[str | None, Header(alias="X-Client-Id")] = None,
) -> str | None:
    if x_client_id is None:
        return None
    stripped = x_client_id.strip()
    return stripped or None


def _publish_tracker_update(
    broker: TrackerEventBroker,
    tracker_id: int,
    reason: str,
    entry_id: int,
    origin_client_id: str | None = None,
) -> None:
    broker.publish(
        tracker_id,
        "tracker_updated",
        {
            "tracker_id": tracker_id,
            "reason": reason,
            "entry_id": entry_id,
            "origin_client_id": origin_client_id,
        },
    )


@entries_router.post("", response_model=EntryResponse, status_code=status.HTTP_201_CREATED)
def create_entry(
    tracker_id: int,
    payload: EntryCreateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
) -> EntryResponse:
    """Create a new Entry in a Tracker (Editor or Owner only)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).create_entry(access.tracker, current_member.id, payload)
    _publish_tracker_update(broker, access.tracker.id, "entry_created", entry.id, origin_client_id)
    return entry


@entries_router.get("", response_model=EntryListResponse)
def list_entries(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: Annotated[str | None, Query()] = None,
) -> EntryListResponse:
    """List non-deleted Entries for an accessible Tracker ordered chronologically (newest first)."""
    get_tracker_access(db, tracker_id, current_member)
    with _translate_ledger_errors():
        return EntryLedger(db).list_entries(tracker_id, limit=limit, cursor=cursor)


@entries_router.get("/prefill", response_model=EntryPrefillResponse)
def get_entry_prefill(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> EntryPrefillResponse:
    """Return prefill hints from the latest breastfeeding and formula Entries."""
    get_tracker_access(db, tracker_id, current_member)
    return EntryLedger(db).get_prefill(tracker_id)


@entries_router.patch("/{entry_id}", response_model=EntryResponse)
def update_entry(
    tracker_id: int,
    entry_id: int,
    payload: EntryUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
) -> EntryResponse:
    """Update an Entry's timestamps, details, or memo using LWW (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).update_entry(tracker_id, entry_id, current_member.id, payload)
    _publish_tracker_update(broker, tracker_id, "entry_updated", entry.id, origin_client_id)
    return entry


@entries_router.delete("/{entry_id}", response_model=EntryResponse)
def delete_entry(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
) -> EntryResponse:
    """Soft-delete an Entry by recording deleted_at and deleted_by (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).delete_entry(tracker_id, entry_id, current_member.id)
    _publish_tracker_update(broker, tracker_id, "entry_deleted", entry.id, origin_client_id)
    return entry


@entries_router.post("/{entry_id}/restore", response_model=EntryResponse)
def restore_entry(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
) -> EntryResponse:
    """Restore a soft-deleted Entry (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).restore_entry(tracker_id, entry_id, current_member.id)
    _publish_tracker_update(broker, tracker_id, "entry_restored", entry.id, origin_client_id)
    return entry


@timers_router.get("", response_model=list[EntryResponse])
def list_active_timers(
    tracker_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[EntryResponse]:
    """List currently running Active Timers for a Tracker."""
    get_tracker_access(db, tracker_id, current_member)
    return EntryLedger(db).list_active_timers(tracker_id)


@timers_router.post("/start", response_model=EntryResponse, status_code=status.HTTP_201_CREATED)
def start_timer(
    tracker_id: int,
    payload: TimerStartRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
) -> EntryResponse:
    """Start an Active Timer for a timer-supported Activity Type (Editor or Owner only)."""
    access = get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).start_timer(access.tracker, current_member.id, payload)
    _publish_tracker_update(broker, access.tracker.id, "timer_started", entry.id, origin_client_id)
    return entry


@timers_router.post("/{entry_id}/stop", response_model=EntryResponse)
def stop_timer(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
    payload: TimerStopRequest | None = None,
) -> EntryResponse:
    """Stop an Active Timer, optionally correcting timestamps, details, or memo."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).stop_timer(tracker_id, entry_id, current_member.id, payload)
    _publish_tracker_update(broker, tracker_id, "timer_stopped", entry.id, origin_client_id)
    return entry


@timers_router.patch("/{entry_id}", response_model=EntryResponse)
def update_timer(
    tracker_id: int,
    entry_id: int,
    payload: TimerUpdateRequest,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
) -> EntryResponse:
    """Update an Active Timer's started_at, details, or memo."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).update_timer(tracker_id, entry_id, current_member.id, payload)
    _publish_tracker_update(broker, tracker_id, "timer_updated", entry.id, origin_client_id)
    return entry


@timers_router.delete("/{entry_id}", response_model=EntryResponse)
def cancel_timer(
    tracker_id: int,
    entry_id: int,
    current_member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
    origin_client_id: Annotated[str | None, Depends(_get_origin_client_id)],
) -> EntryResponse:
    """Cancel an Active Timer via Soft Delete so a new timer can be started."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    with _translate_ledger_errors():
        entry = EntryLedger(db).cancel_timer(tracker_id, entry_id, current_member.id)
    _publish_tracker_update(broker, tracker_id, "timer_cancelled", entry.id, origin_client_id)
    return entry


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
