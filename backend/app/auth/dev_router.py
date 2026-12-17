from dataclasses import asdict, dataclass
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.sessions import MemberResponse, create_db_session, set_session_cookie
from app.config import Settings, get_settings_from_app
from app.db import get_db
from app.models import Member


@dataclass(frozen=True)
class DevPersona:
    """Predefined local development test Member persona."""

    key: str
    email: str
    display_name: str
    role_label: str
    is_system_admin: bool


DEV_PERSONAS: tuple[DevPersona, ...] = (
    DevPersona(
        key="owner",
        email="owner@familytime.local",
        display_name="Owner (테스트)",
        role_label="Owner",
        is_system_admin=True,
    ),
    DevPersona(
        key="editor",
        email="editor@familytime.local",
        display_name="Editor (테스트)",
        role_label="Editor",
        is_system_admin=False,
    ),
    DevPersona(
        key="viewer",
        email="viewer@familytime.local",
        display_name="Viewer (테스트)",
        role_label="Viewer",
        is_system_admin=False,
    ),
)

_PERSONA_BY_KEY = {p.key: p for p in DEV_PERSONAS}


class DevLoginRequest(BaseModel):
    """Request body for local dev persona login."""

    persona: str


dev_auth_router = APIRouter(prefix="/auth/dev")


@dev_auth_router.get("/personas")
def list_dev_personas() -> dict[str, list[dict[str, object]]]:
    """List available local development test personas."""
    return {"personas": [asdict(p) for p in DEV_PERSONAS]}


@dev_auth_router.post("/login", response_model=MemberResponse)
def dev_login(
    payload: DevLoginRequest,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings_from_app)],
) -> MemberResponse:
    """Authenticate as a local development test persona via DB session."""
    persona = _PERSONA_BY_KEY.get(payload.persona.strip().lower())
    if persona is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Unknown dev persona",
        )

    member = db.scalar(select(Member).where(Member.email == persona.email))
    if member is None:
        member = Member(
            email=persona.email,
            display_name=persona.display_name,
            is_active=True,
            is_system_admin=persona.is_system_admin,
            is_initial_admin=False,
        )
        db.add(member)
        db.commit()
        db.refresh(member)
    else:
        member.display_name = persona.display_name
        member.is_active = True
        member.is_system_admin = persona.is_system_admin
        db.commit()

    auth_session = create_db_session(db, member, ttl_days=settings.session_ttl_days)
    set_session_cookie(response, auth_session.id, settings)
    return MemberResponse.model_validate(member)
