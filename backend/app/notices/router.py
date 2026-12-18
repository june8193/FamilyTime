from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.sessions import get_current_member
from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import Member, TrackerNotice
from app.notices.schemas import (
    MAX_NOTICES_PER_TRACKER,
    NoticeCreateRequest,
    NoticeReorderRequest,
    NoticeResponse,
    NoticeUpdateRequest,
)
from app.trackers.rbac import EDITOR_TRACKER_ROLES, get_tracker_access

notices_router = APIRouter(
    prefix="/api/trackers/{tracker_id}/notices",
    tags=["notices"],
)


def _get_notice_or_404(db: Session, tracker_id: int, notice_id: int) -> TrackerNotice:
    notice = db.scalar(
        select(TrackerNotice).where(
            TrackerNotice.id == notice_id,
            TrackerNotice.tracker_id == tracker_id,
        )
    )
    if notice is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notice not found")
    return notice


def _publish_notices_update(
    broker: TrackerEventBroker,
    tracker_id: int,
    reason: str,
    notice_id: int | None = None,
) -> None:
    payload: dict[str, int | str] = {"tracker_id": tracker_id, "reason": reason}
    if notice_id is not None:
        payload["notice_id"] = notice_id
    broker.publish(tracker_id, "notices_updated", payload)


@notices_router.get("", response_model=list[NoticeResponse])
def list_notices(
    tracker_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
) -> list[TrackerNotice]:
    """List notices for a Tracker ordered by (display_order, id)."""
    get_tracker_access(db, tracker_id, current_member)
    return list(
        db.scalars(
            select(TrackerNotice)
            .where(TrackerNotice.tracker_id == tracker_id)
            .order_by(TrackerNotice.display_order.asc(), TrackerNotice.id.asc())
        )
    )


@notices_router.post(
    "", response_model=NoticeResponse, status_code=status.HTTP_201_CREATED
)
def create_notice(
    tracker_id: int,
    payload: NoticeCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> TrackerNotice:
    """Create a notice for a Tracker (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)

    current_count, max_order = db.execute(
        select(
            func.count(TrackerNotice.id),
            func.max(TrackerNotice.display_order),
        ).where(TrackerNotice.tracker_id == tracker_id)
    ).one()
    if (current_count or 0) >= MAX_NOTICES_PER_TRACKER:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Maximum of {MAX_NOTICES_PER_TRACKER} notices per Tracker reached",
        )
    next_order = 0 if max_order is None else max_order + 1

    notice = TrackerNotice(
        tracker_id=tracker_id,
        content=payload.content,
        level=payload.level,
        display_order=next_order,
        created_by=current_member.id,
        updated_by=current_member.id,
    )
    db.add(notice)
    db.commit()
    db.refresh(notice)
    _publish_notices_update(broker, tracker_id, "created", notice.id)
    return notice


@notices_router.put("/reorder", response_model=list[NoticeResponse])
def reorder_notices(
    tracker_id: int,
    payload: NoticeReorderRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> list[TrackerNotice]:
    """Reorder all notices for a Tracker (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)

    existing_notices = list(
        db.scalars(select(TrackerNotice).where(TrackerNotice.tracker_id == tracker_id))
    )
    existing_by_id = {notice.id: notice for notice in existing_notices}
    if len(payload.notice_ids) != len(set(payload.notice_ids)) or set(payload.notice_ids) != set(
        existing_by_id
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="notice_ids must match the exact set of notices for this Tracker",
        )

    reordered: list[TrackerNotice] = []
    for order, notice_id in enumerate(payload.notice_ids):
        notice = existing_by_id[notice_id]
        notice.display_order = order
        notice.updated_by = current_member.id
        reordered.append(notice)

    db.commit()
    for notice in reordered:
        db.refresh(notice)
    _publish_notices_update(broker, tracker_id, "reordered")
    return reordered


@notices_router.patch("/{notice_id}", response_model=NoticeResponse)
def update_notice(
    tracker_id: int,
    notice_id: int,
    payload: NoticeUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> TrackerNotice:
    """Partially update a notice (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    notice = _get_notice_or_404(db, tracker_id, notice_id)

    updates = payload.model_dump(exclude_unset=True)
    for required_field in ("content", "level"):
        if required_field in updates and updates[required_field] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{required_field} cannot be null",
            )

    for field, value in updates.items():
        setattr(notice, field, value)
    notice.updated_by = current_member.id

    db.commit()
    db.refresh(notice)
    _publish_notices_update(broker, tracker_id, "updated", notice.id)
    return notice


@notices_router.delete("/{notice_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_notice(
    tracker_id: int,
    notice_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_member: Annotated[Member, Depends(get_current_member)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> Response:
    """Delete a notice belonging to a Tracker (Editor or Owner only)."""
    get_tracker_access(db, tracker_id, current_member, allowed_roles=EDITOR_TRACKER_ROLES)
    notice = _get_notice_or_404(db, tracker_id, notice_id)

    db.delete(notice)
    db.commit()
    _publish_notices_update(broker, tracker_id, "deleted", notice_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
