import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.oauth import (
    OAUTH_STATE_TTL_SECONDS,
    GoogleOAuthClient,
    build_google_auth_url,
    generate_pkce_pair,
    get_google_oauth_client,
    sanitize_next_path,
    sign_oauth_state,
    verify_oauth_state_payload,
)
from app.auth.rate_limit import extract_client_ip
from app.auth.sessions import (
    MemberResponse,
    clear_session_cookie,
    create_db_session,
    get_current_member,
    set_session_cookie,
)
from app.config import Settings, get_settings_from_app
from app.db import get_db
from app.models import AuthAccessLog, AuthSession, Member

OAUTH_STATE_COOKIE = "familytime_oauth_state"

UNAUTHORIZED_HTML = """<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>접근 제한 - FamilyTime</title>
</head>
<body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;margin:0;">
  <main style="max-width:24rem;padding:2rem;background:#fff;border:1px solid #e2e8f0;border-radius:1rem;text-align:center;">
    <h1 style="font-size:1.25rem;margin:0 0 0.5rem;">FamilyTime</h1>
    <p style="font-size:0.95rem;color:#b91c1c;margin:0 0 1rem;">등록되지 않은 가족 계정입니다</p>
    <a href="/" style="font-size:0.875rem;color:#334155;">로그인 화면으로 돌아가기</a>
  </main>
</body>
</html>"""

auth_router = APIRouter()


@auth_router.get("/auth/google/login")
def google_login(
    request: Request,
    settings: Annotated[Settings, Depends(get_settings_from_app)],
    next: str | None = None,
) -> RedirectResponse:
    """Start Google OAuth 2.0 Authorization Code + PKCE redirect flow."""
    state = secrets.token_urlsafe(32)
    code_verifier, code_challenge = generate_pkce_pair()
    signed_state = sign_oauth_state(
        state=state,
        code_verifier=code_verifier,
        secret=request.app.state.oauth_state_secret,
        next_path=sanitize_next_path(next),
    )
    auth_url = build_google_auth_url(
        client_id=settings.google_client_id,
        redirect_uri=settings.google_redirect_uri,
        state=state,
        code_challenge=code_challenge,
    )
    response = RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)
    response.set_cookie(
        key=OAUTH_STATE_COOKIE,
        value=signed_state,
        max_age=OAUTH_STATE_TTL_SECONDS,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/auth/google",
    )
    return response


@auth_router.get("/auth/google/callback")
def google_callback(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings_from_app)],
    oauth_client: Annotated[GoogleOAuthClient, Depends(get_google_oauth_client)],
    code: str | None = None,
    state: str | None = None,
) -> Response:
    """Verify OAuth state, exchange PKCE code, enforce whitelist, and issue DB session."""
    cookie_token = request.cookies.get(OAUTH_STATE_COOKIE)
    if not code or not state or not cookie_token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OAuth state")

    state_payload = verify_oauth_state_payload(
        token=cookie_token,
        expected_state=state,
        secret=request.app.state.oauth_state_secret,
    )
    if state_payload is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OAuth state")
    code_verifier, next_path = state_payload

    user_info = oauth_client.exchange_code_for_userinfo(
        code=code,
        code_verifier=code_verifier,
        redirect_uri=settings.google_redirect_uri,
    )
    normalized_email = user_info.email.strip().lower()
    if not normalized_email or not user_info.email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verified email is required",
        )

    member = db.scalar(select(Member).where(Member.email == normalized_email))
    if member is None or not member.is_active:
        db.add(
            AuthAccessLog(
                email=normalized_email,
                ip_address=extract_client_ip(request),
            )
        )
        db.commit()
        blocked = HTMLResponse(content=UNAUTHORIZED_HTML, status_code=status.HTTP_403_FORBIDDEN)
        blocked.delete_cookie(key=OAUTH_STATE_COOKIE, path="/auth/google")
        return blocked

    auth_session = create_db_session(db, member, ttl_days=settings.session_ttl_days)
    redirect = RedirectResponse(url=sanitize_next_path(next_path), status_code=status.HTTP_302_FOUND)
    redirect.delete_cookie(key=OAUTH_STATE_COOKIE, path="/auth/google")
    set_session_cookie(redirect, auth_session.id, settings)
    return redirect


@auth_router.post("/auth/logout")
def logout(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings_from_app)],
) -> dict[str, str]:
    """Delete the current DB session and clear the session cookie."""
    session_id = request.cookies.get(settings.session_cookie_name)
    if session_id:
        auth_session = db.scalar(select(AuthSession).where(AuthSession.id == session_id))
        if auth_session is not None:
            db.delete(auth_session)
            db.commit()
    clear_session_cookie(response, settings)
    return {"status": "ok"}


@auth_router.get("/api/me", response_model=MemberResponse)
def get_me(member: Annotated[Member, Depends(get_current_member)]) -> MemberResponse:
    """Return the authenticated Member profile."""
    return MemberResponse.model_validate(member)
