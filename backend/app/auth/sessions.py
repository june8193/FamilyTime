import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings_from_app
from app.db import get_db
from app.models import AuthSession, Member, ensure_utc, utcnow


class MemberResponse(BaseModel):
    """Public profile of an authenticated Member."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str
    is_system_admin: bool


def create_db_session(db: Session, member: Member, ttl_days: int) -> AuthSession:
    """Create and persist a new opaque sliding session for a Member."""
    now = utcnow()
    auth_session = AuthSession(
        id=secrets.token_urlsafe(32),
        member_id=member.id,
        created_at=now,
        last_seen_at=now,
        expires_at=now + timedelta(days=ttl_days),
    )
    db.add(auth_session)
    db.commit()
    db.refresh(auth_session)
    return auth_session


def set_session_cookie(response: Response, session_id: str, settings: Settings) -> None:
    """Attach the HttpOnly; Secure; SameSite=Lax sliding session cookie."""
    response.set_cookie(
        key=settings.session_cookie_name,
        value=session_id,
        max_age=settings.session_ttl_days * 86400,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    """Expire the session cookie on the client."""
    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/",
    )


def _load_session_by_cookie(
    request: Request,
    db: Session,
    settings: Settings,
) -> AuthSession | None:
    session_id = request.cookies.get(settings.session_cookie_name)
    if not session_id:
        return None
    return db.scalar(select(AuthSession).where(AuthSession.id == session_id))


def get_current_member(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings_from_app)],
) -> Member:
    """Authenticate the current Member via DB session cookie with sliding expiration."""
    auth_session = _load_session_by_cookie(request, db, settings)
    if auth_session is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    now = utcnow()
    if ensure_utc(auth_session.expires_at) <= now:
        db.delete(auth_session)
        db.commit()
        clear_session_cookie(response, settings)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

    member = auth_session.member
    if member is None or not member.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Member is inactive")

    auth_session.last_seen_at = now
    auth_session.expires_at = now + timedelta(days=settings.session_ttl_days)
    db.commit()
    set_session_cookie(response, auth_session.id, settings)
    request.state.member_id = member.id
    return member


def require_system_admin(
    member: Annotated[Member, Depends(get_current_member)],
) -> Member:
    """Require an active Member with System Admin privileges."""
    if not member.is_system_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="System Admin privileges required",
        )
    return member


def get_optional_member(
    request: Request,
    db: Session,
    settings: Settings,
) -> Member | None:
    """Return the active Member from the session cookie if valid, else None."""
    auth_session = _load_session_by_cookie(request, db, settings)
    if auth_session is None or ensure_utc(auth_session.expires_at) <= utcnow():
        return None
    member = auth_session.member
    if member is None or not member.is_active:
        return None
    request.state.member_id = member.id
    return member


def get_optional_member_id(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings_from_app)],
) -> int | None:
    """Return the active Member ID from the session cookie if valid, else None."""
    member = get_optional_member(request, db, settings)
    return member.id if member is not None else None
