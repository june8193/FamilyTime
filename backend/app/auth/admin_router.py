from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth.api_keys import list_all_api_keys, revoke_api_key
from app.auth.sessions import require_system_admin
from app.db import get_db
from app.entries.sse import TrackerEventBroker, get_sse_broker
from app.models import AuthSession, Member, MemberApiKey, utcnow

admin_router = APIRouter(prefix="/api/admin", tags=["admin"])


def _validate_non_empty_name(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError("display_name must not be empty")
    return stripped


class CreateMemberRequest(BaseModel):
    """Payload to whitelist a new family Member."""

    email: str
    display_name: str
    is_system_admin: bool = False

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        local, sep, domain = normalized.partition("@")
        if not sep or not local or "." not in domain or any(ch.isspace() for ch in normalized):
            raise ValueError("Invalid email address")
        return normalized

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str) -> str:
        return _validate_non_empty_name(value)


class UpdateMemberRequest(BaseModel):
    """Payload to update a whitelisted Member's profile or privileges."""

    display_name: str | None = None
    is_active: bool | None = None
    is_system_admin: bool | None = None

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_non_empty_name(value)


class AdminMemberResponse(BaseModel):
    """Detailed Member representation for System Admin whitelist management."""

    id: int
    email: str
    display_name: str
    is_active: bool
    is_system_admin: bool
    is_initial_admin: bool
    active_session_count: int
    created_at: datetime
    updated_at: datetime


def _to_admin_member_response(member: Member, active_session_count: int) -> AdminMemberResponse:
    return AdminMemberResponse(
        id=member.id,
        email=member.email,
        display_name=member.display_name,
        is_active=member.is_active,
        is_system_admin=member.is_system_admin,
        is_initial_admin=member.is_initial_admin,
        active_session_count=active_session_count,
        created_at=member.created_at,
        updated_at=member.updated_at,
    )


@admin_router.get("/members", response_model=list[AdminMemberResponse])
def list_members(
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[AdminMemberResponse]:
    """List all whitelisted family Members with their active session counts."""
    now = utcnow()
    rows = db.execute(
        select(Member, func.count(AuthSession.id))
        .outerjoin(
            AuthSession,
            (AuthSession.member_id == Member.id) & (AuthSession.expires_at > now),
        )
        .group_by(Member.id)
        .order_by(Member.id.asc())
    ).all()
    return [_to_admin_member_response(member, count) for member, count in rows]


@admin_router.post(
    "/members",
    response_model=AdminMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_member(
    payload: CreateMemberRequest,
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> AdminMemberResponse:
    """Add a new family Member to the whitelist."""
    existing = db.scalar(select(Member).where(Member.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Member email already exists",
        )

    member = Member(
        email=payload.email,
        display_name=payload.display_name,
        is_active=True,
        is_system_admin=payload.is_system_admin,
        is_initial_admin=False,
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return _to_admin_member_response(member, 0)


def _get_member_or_404(db: Session, member_id: int) -> Member:
    member = db.scalar(select(Member).where(Member.id == member_id))
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    return member


def _count_active_sessions(db: Session, member_id: int) -> int:
    now = utcnow()
    count = db.scalar(
        select(func.count(AuthSession.id)).where(
            AuthSession.member_id == member_id,
            AuthSession.expires_at > now,
        )
    )
    return int(count or 0)


@admin_router.patch("/members/{member_id}", response_model=AdminMemberResponse)
def update_member(
    member_id: int,
    payload: UpdateMemberRequest,
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> AdminMemberResponse:
    """Update Member display_name, active status, or System Admin privilege."""
    member = _get_member_or_404(db, member_id)

    if member.is_initial_admin and (
        payload.is_active is False or payload.is_system_admin is False
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Initial System Admin cannot be deactivated or demoted",
        )

    if payload.display_name is not None:
        member.display_name = payload.display_name
    if payload.is_active is not None:
        member.is_active = payload.is_active
    if payload.is_system_admin is not None:
        member.is_system_admin = payload.is_system_admin

    db.commit()
    db.refresh(member)
    if payload.is_active is False:
        broker.disconnect_member(member.id)
    return _to_admin_member_response(member, _count_active_sessions(db, member.id))


@admin_router.delete("/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_member(
    member_id: int,
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> Response:
    """Remove a non-initial Member from the family whitelist."""
    member = _get_member_or_404(db, member_id)
    if member.is_initial_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Initial System Admin cannot be deleted",
        )

    db.delete(member)
    db.commit()
    broker.disconnect_member(member_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class RevokeSessionsResponse(BaseModel):
    """Result of revoking all active sessions for a Member."""

    status: str
    revoked_count: int


@admin_router.post(
    "/members/{member_id}/revoke-sessions",
    response_model=RevokeSessionsResponse,
)
def revoke_member_sessions(
    member_id: int,
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
    broker: Annotated[TrackerEventBroker, Depends(get_sse_broker)],
) -> RevokeSessionsResponse:
    """Immediately delete all DB sessions for the specified Member."""
    member = _get_member_or_404(db, member_id)
    result = db.execute(delete(AuthSession).where(AuthSession.member_id == member.id))
    db.commit()
    broker.disconnect_member(member.id)
    return RevokeSessionsResponse(status="ok", revoked_count=int(result.rowcount or 0))


class AdminApiKeyResponse(BaseModel):
    """Member API key metadata for System Admin overview and force-revocation."""

    id: int
    member_id: int
    member_email: str
    member_display_name: str
    member_is_active: bool
    name: str
    key_prefix: str
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


def _to_admin_api_key_response(api_key: MemberApiKey, member: Member) -> AdminApiKeyResponse:
    return AdminApiKeyResponse(
        id=api_key.id,
        member_id=member.id,
        member_email=member.email,
        member_display_name=member.display_name,
        member_is_active=member.is_active,
        name=api_key.name,
        key_prefix=api_key.key_prefix,
        created_at=api_key.created_at,
        last_used_at=api_key.last_used_at,
        revoked_at=api_key.revoked_at,
    )


@admin_router.get("/api-keys", response_model=list[AdminApiKeyResponse])
def admin_list_api_keys(
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[AdminApiKeyResponse]:
    """List all API keys across all family Members."""
    rows = list_all_api_keys(db)
    return [_to_admin_api_key_response(api_key, member) for api_key, member in rows]


@admin_router.post("/api-keys/{key_id}/revoke", response_model=AdminApiKeyResponse)
def admin_revoke_api_key(
    key_id: int,
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> AdminApiKeyResponse:
    """Force-revoke any Member's API key."""
    row = db.execute(
        select(MemberApiKey, Member)
        .join(Member, MemberApiKey.member_id == Member.id)
        .where(MemberApiKey.id == key_id)
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found")
    api_key, member = row
    revoked = revoke_api_key(db, api_key)
    return _to_admin_api_key_response(revoked, member)
