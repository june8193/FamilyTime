import html
from dataclasses import asdict, dataclass
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, Response, status
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.oauth import sanitize_next_path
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


def _upsert_dev_persona(db: Session, persona_key: str) -> Member:
    persona = _PERSONA_BY_KEY.get(persona_key.strip().lower())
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
    return member


@dev_auth_router.get("/login", response_class=HTMLResponse)
def dev_login_page(next: str | None = None) -> HTMLResponse:
    """Render local development persona selection page with safe next redirect."""
    safe_next = html.escape(sanitize_next_path(next), quote=True)
    buttons = "\n".join(
        (
            f'<form method="post" action="/auth/dev/login/select" style="margin-bottom:0.5rem;">'
            f'<input type="hidden" name="persona" value="{html.escape(p.key, quote=True)}" />'
            f'<input type="hidden" name="next" value="{safe_next}" />'
            f'<button type="submit" style="width:100%;padding:0.65rem 1rem;border:1px solid #cbd5e1;'
            f'border-radius:0.5rem;background:#fff;cursor:pointer;font-size:0.95rem;">'
            f'{html.escape(p.display_name)} ({html.escape(p.key)})</button></form>'
        )
        for p in DEV_PERSONAS
    )
    body = (
        '<!doctype html><html lang="ko"><head><meta charset="utf-8" />'
        '<meta name="viewport" content="width=device-width, initial-scale=1" />'
        "<title>Dev 로그인 - FamilyTime</title></head>"
        '<body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;'
        'align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;margin:0;">'
        '<main style="max-width:24rem;width:100%;padding:2rem;background:#fff;'
        'border:1px solid #e2e8f0;border-radius:1rem;">'
        '<h1 style="font-size:1.15rem;margin:0 0 1rem;">개발용 계정 선택</h1>'
        f"{buttons}</main></body></html>"
    )
    return HTMLResponse(content=body, status_code=status.HTTP_200_OK, headers={"Cache-Control": "no-store"})


@dev_auth_router.post("/login/select")
def dev_login_select(
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings_from_app)],
    persona: Annotated[str, Form()],
    next: Annotated[str, Form()] = "/",
) -> RedirectResponse:
    """Authenticate as a local development persona via HTML form and redirect to safe next."""
    member = _upsert_dev_persona(db, persona)
    auth_session = create_db_session(db, member, ttl_days=settings.session_ttl_days)
    redirect = RedirectResponse(url=sanitize_next_path(next), status_code=status.HTTP_302_FOUND)
    set_session_cookie(redirect, auth_session.id, settings)
    return redirect


@dev_auth_router.post("/login", response_model=MemberResponse)
def dev_login(
    payload: DevLoginRequest,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings_from_app)],
) -> MemberResponse:
    """Authenticate as a local development test persona via DB session."""
    member = _upsert_dev_persona(db, payload.persona)
    auth_session = create_db_session(db, member, ttl_days=settings.session_ttl_days)
    set_session_cookie(response, auth_session.id, settings)
    return MemberResponse.model_validate(member)
