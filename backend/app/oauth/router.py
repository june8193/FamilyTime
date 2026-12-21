import html
from datetime import datetime
from typing import Annotated
from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, Depends, Form, HTTPException, Request, status
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session

from app.auth.oauth import sanitize_next_path
from app.auth.sessions import get_current_member, get_optional_member, require_system_admin
from app.config import Settings, get_settings_from_app
from app.db import get_db
from app.models import Member, OAuthClient, OAuthGrant
from app.oauth.service import (
    ALLOWED_TOKEN_ENDPOINT_AUTH_METHODS,
    OAUTH_CSRF_TTL_SECONDS,
    OAUTH_SCOPES_SUPPORTED,
    AuthorizeValidationError,
    OAuthTokenError,
    ValidatedAuthorizeRequest,
    admin_revoke_oauth_grant,
    authenticate_oauth_client,
    build_authorize_redirect_url,
    create_authorization_code,
    create_preregistered_client,
    delete_preregistered_client,
    exchange_authorization_code,
    list_all_oauth_grants,
    list_member_oauth_grants,
    list_preregistered_clients,
    register_dcr_client,
    revoke_member_oauth_grant,
    revoke_oauth_token,
    rotate_refresh_token,
    sign_consent_csrf_token,
    validate_authorize_params,
    validate_redirect_uris,
    verify_consent_csrf_token,
)

OAUTH_CSRF_COOKIE = "familytime_oauth_csrf"

oauth_discovery_router = APIRouter(tags=["oauth-discovery"])
oauth_router = APIRouter(prefix="/oauth", tags=["oauth"])
oauth_admin_router = APIRouter(prefix="/api/admin/oauth-clients", tags=["admin-oauth-clients"])
oauth_connections_router = APIRouter(prefix="/api/oauth-connections", tags=["oauth-connections"])
oauth_admin_connections_router = APIRouter(
    prefix="/api/admin/oauth-connections", tags=["admin-oauth-connections"]
)


def resolve_public_base_url(request: Request, settings: Settings) -> str:
    """Resolve the public origin URL for OAuth discovery and resource metadata."""
    configured = settings.public_base_url.strip().rstrip("/")
    if configured:
        return configured

    forwarded_host = request.headers.get("x-forwarded-host", "").split(",", 1)[0].strip()
    if forwarded_host:
        forwarded_proto = (
            request.headers.get("x-forwarded-proto", "").split(",", 1)[0].strip()
            or request.url.scheme
            or "https"
        )
        return f"{forwarded_proto}://{forwarded_host}".rstrip("/")

    redirect_uri = settings.google_redirect_uri.strip()
    if redirect_uri:
        parsed = urlsplit(redirect_uri)
        if parsed.scheme and parsed.netloc:
            return f"{parsed.scheme}://{parsed.netloc}"

    return str(request.base_url).rstrip("/")


@oauth_discovery_router.get("/.well-known/oauth-protected-resource")
def oauth_protected_resource_metadata(request: Request) -> dict[str, object]:
    """Return RFC 9728 OAuth 2.0 Protected Resource Metadata for /mcp."""
    base_url = resolve_public_base_url(request, get_settings_from_app(request))
    return {
        "resource": f"{base_url}/mcp",
        "authorization_servers": [base_url],
        "bearer_methods_supported": ["header"],
        "scopes_supported": list(OAUTH_SCOPES_SUPPORTED),
        "resource_name": "FamilyTime MCP",
    }


@oauth_discovery_router.get("/.well-known/oauth-authorization-server")
def oauth_authorization_server_metadata(request: Request) -> dict[str, object]:
    """Return RFC 8414 OAuth 2.0 Authorization Server Metadata."""
    base_url = resolve_public_base_url(request, get_settings_from_app(request))
    return {
        "issuer": base_url,
        "authorization_endpoint": f"{base_url}/oauth/authorize",
        "token_endpoint": f"{base_url}/oauth/token",
        "registration_endpoint": f"{base_url}/oauth/register",
        "revocation_endpoint": f"{base_url}/oauth/revoke",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": [
            "none",
            "client_secret_post",
            "client_secret_basic",
        ],
        "scopes_supported": list(OAUTH_SCOPES_SUPPORTED),
    }


class DcrRegisterRequest(BaseModel):
    """RFC 7591 Dynamic Client Registration request payload."""

    client_name: str = "MCP Client"
    redirect_uris: list[str] = Field(default_factory=list)
    token_endpoint_auth_method: str = "none"
    grant_types: list[str] = Field(default_factory=lambda: ["authorization_code", "refresh_token"])
    response_types: list[str] = Field(default_factory=lambda: ["code"])
    scope: str = "mcp:read"


def _oauth_error(
    error: str,
    description: str,
    *,
    status_code: int = status.HTTP_400_BAD_REQUEST,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": error, "error_description": description},
        headers=headers,
    )


def _token_error_response(exc: OAuthTokenError) -> JSONResponse:
    headers = {"WWW-Authenticate": "Basic"} if exc.include_www_authenticate_basic else None
    return _oauth_error(
        exc.error,
        exc.description,
        status_code=exc.status_code,
        headers=headers,
    )


def _validate_authorize_or_error(
    request: Request,
    db: Session,
    *,
    client_id: str,
    redirect_uri: str,
    response_type: str,
    code_challenge: str,
    code_challenge_method: str,
    scope: str | None,
    resource: str | None,
    state: str | None,
) -> tuple[Settings, ValidatedAuthorizeRequest | JSONResponse]:
    settings = get_settings_from_app(request)
    base_url = resolve_public_base_url(request, settings)
    try:
        validated = validate_authorize_params(
            db,
            client_id=client_id,
            redirect_uri=redirect_uri,
            response_type=response_type,
            code_challenge=code_challenge,
            code_challenge_method=code_challenge_method,
            scope=scope,
            resource=resource,
            state=state,
            expected_resource=f"{base_url}/mcp",
        )
    except AuthorizeValidationError as exc:
        return settings, _oauth_error(exc.error, exc.description)
    return settings, validated


def _render_consent_html(
    *,
    validated: ValidatedAuthorizeRequest,
    member: Member,
    csrf_token: str,
) -> str:
    client_name = html.escape(validated.client.client_name)
    redirect_host = html.escape(urlsplit(validated.redirect_uri).netloc)
    member_label = html.escape(f"{member.display_name} ({member.email})")
    scope_text = html.escape(validated.scope)

    hidden_fields = "\n".join(
        f'<input type="hidden" name="{name}" value="{html.escape(val, quote=True)}" />'
        for name, val in (
            ("csrf_token", csrf_token),
            ("client_id", validated.client.client_id),
            ("redirect_uri", validated.redirect_uri),
            ("response_type", "code"),
            ("code_challenge", validated.code_challenge),
            ("code_challenge_method", "S256"),
            ("scope", validated.scope),
            ("state", validated.state or ""),
            ("resource", validated.resource or ""),
        )
    )
    return (
        '<!doctype html><html lang="ko"><head><meta charset="utf-8" />'
        '<meta name="viewport" content="width=device-width, initial-scale=1" />'
        "<title>MCP 접근 권한 동의 - FamilyTime</title></head>"
        '<body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;'
        'align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;margin:0;padding:1rem;">'
        '<main style="max-width:28rem;width:100%;padding:2rem;background:#fff;'
        'border:1px solid #e2e8f0;border-radius:1rem;box-shadow:0 4px 16px rgba(15,23,42,0.06);">'
        '<h1 style="font-size:1.2rem;margin:0 0 0.75rem;">FamilyTime MCP 연결 요청</h1>'
        f'<p style="margin:0 0 1rem;color:#334155;"><strong>{client_name}</strong> 앱이 '
        f"<strong>{member_label}</strong> 계정의 FamilyTime MCP 데이터에 접근하려고 합니다.</p>"
        '<div style="background:#f1f5f9;border-radius:0.75rem;padding:1rem;margin-bottom:1rem;font-size:0.9rem;">'
        f'<div style="margin-bottom:0.5rem;"><strong>리디렉션 대상:</strong> <code>{redirect_host}</code></div>'
        f'<div style="margin-bottom:0.5rem;"><strong>요청 권한 범위:</strong> <code>{scope_text}</code></div>'
        '<div style="color:#475569;">허용된 트래커의 기록·타이머·통계·운영 로그를 읽기 전용으로 조회합니다.</div>'
        "</div>"
        '<form method="post" action="/oauth/authorize">'
        f"{hidden_fields}"
        '<div style="display:flex;gap:0.75rem;">'
        '<button type="submit" name="decision" value="deny" '
        'style="flex:1;padding:0.7rem 1rem;border:1px solid #cbd5e1;border-radius:0.5rem;'
        'background:#fff;color:#334155;font-weight:600;cursor:pointer;">거절</button>'
        '<button type="submit" name="decision" value="approve" '
        'style="flex:1;padding:0.7rem 1rem;border:none;border-radius:0.5rem;'
        'background:#0f172a;color:#fff;font-weight:600;cursor:pointer;">승인</button>'
        "</div></form></main></body></html>"
    )


@oauth_router.get("/authorize")
def authorize_get(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    client_id: str = "",
    redirect_uri: str = "",
    response_type: str = "",
    code_challenge: str = "",
    code_challenge_method: str = "",
    scope: str | None = None,
    state: str | None = None,
    resource: str | None = None,
) -> Response:
    """Validate OAuth 2.1 authorization request and render consent screen."""
    settings, validated_or_err = _validate_authorize_or_error(
        request,
        db,
        client_id=client_id,
        redirect_uri=redirect_uri,
        response_type=response_type,
        code_challenge=code_challenge,
        code_challenge_method=code_challenge_method,
        scope=scope,
        resource=resource,
        state=state,
    )
    if isinstance(validated_or_err, JSONResponse):
        return validated_or_err
    validated = validated_or_err

    member = get_optional_member(request, db, settings)
    if member is None:
        raw_next = f"/oauth/authorize?{request.url.query}" if request.url.query else "/oauth/authorize"
        safe_next = sanitize_next_path(raw_next)
        login_path = (
            "/auth/dev/login"
            if settings.app_env == "development" and settings.dev_auth_bypass
            else "/auth/google/login"
        )
        return RedirectResponse(
            url=f"{login_path}?{urlencode({'next': safe_next})}",
            status_code=status.HTTP_302_FOUND,
        )

    csrf_token = sign_consent_csrf_token(
        member_id=member.id,
        secret=request.app.state.oauth_state_secret,
    )
    response = HTMLResponse(
        content=_render_consent_html(validated=validated, member=member, csrf_token=csrf_token),
        status_code=status.HTTP_200_OK,
        headers={"Cache-Control": "no-store"},
    )
    response.set_cookie(
        key=OAUTH_CSRF_COOKIE,
        value=csrf_token,
        max_age=OAUTH_CSRF_TTL_SECONDS,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/oauth/authorize",
    )
    return response


@oauth_router.post("/authorize")
def authorize_post(
    request: Request,
    member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
    csrf_token: Annotated[str, Form()] = "",
    decision: Annotated[str, Form()] = "",
    client_id: Annotated[str, Form()] = "",
    redirect_uri: Annotated[str, Form()] = "",
    response_type: Annotated[str, Form()] = "",
    code_challenge: Annotated[str, Form()] = "",
    code_challenge_method: Annotated[str, Form()] = "",
    scope: Annotated[str | None, Form()] = None,
    state: Annotated[str | None, Form()] = None,
    resource: Annotated[str | None, Form()] = None,
) -> Response:
    """Handle OAuth 2.1 consent approval or denial with CSRF verification."""
    if not verify_consent_csrf_token(
        form_token=csrf_token,
        cookie_token=request.cookies.get(OAUTH_CSRF_COOKIE),
        member_id=member.id,
        secret=request.app.state.oauth_state_secret,
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")

    _, validated_or_err = _validate_authorize_or_error(
        request,
        db,
        client_id=client_id,
        redirect_uri=redirect_uri,
        response_type=response_type,
        code_challenge=code_challenge,
        code_challenge_method=code_challenge_method,
        scope=scope,
        resource=resource,
        state=state,
    )
    if isinstance(validated_or_err, JSONResponse):
        return validated_or_err
    validated = validated_or_err

    if decision not in ("approve", "deny"):
        return _oauth_error("invalid_request", "Unsupported consent decision")

    if decision == "deny":
        redirect_params: dict[str, str] = {"error": "access_denied"}
    else:
        raw_code = create_authorization_code(db, validated=validated, member=member)
        redirect_params = {"code": raw_code}

    if validated.state:
        redirect_params["state"] = validated.state

    target_url = build_authorize_redirect_url(validated.redirect_uri, redirect_params)
    redirect = RedirectResponse(url=target_url, status_code=status.HTTP_302_FOUND)
    redirect.delete_cookie(key=OAUTH_CSRF_COOKIE, path="/oauth/authorize")
    return redirect


@oauth_router.post("/token")
def token_endpoint(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    grant_type: Annotated[str, Form()] = "",
    code: Annotated[str, Form()] = "",
    redirect_uri: Annotated[str, Form()] = "",
    refresh_token: Annotated[str, Form()] = "",
    client_id: Annotated[str | None, Form()] = None,
    client_secret: Annotated[str | None, Form()] = None,
    code_verifier: Annotated[str, Form()] = "",
) -> JSONResponse:
    """OAuth 2.1 token endpoint supporting authorization_code and refresh_token grants."""
    try:
        client = authenticate_oauth_client(
            db,
            client_id=client_id,
            client_secret=client_secret,
            authorization=request.headers.get("authorization"),
        )
        if grant_type == "authorization_code":
            token_pair = exchange_authorization_code(
                db,
                client=client,
                code=code,
                redirect_uri=redirect_uri,
                code_verifier=code_verifier,
            )
        elif grant_type == "refresh_token":
            token_pair = rotate_refresh_token(
                db,
                client=client,
                refresh_token=refresh_token,
            )
        else:
            raise OAuthTokenError(
                "unsupported_grant_type",
                "grant_type must be authorization_code or refresh_token",
            )
    except OAuthTokenError as exc:
        return _token_error_response(exc)

    return JSONResponse(
        status_code=status.HTTP_200_OK,
        content={
            "access_token": token_pair.access_token,
            "token_type": token_pair.token_type,
            "expires_in": token_pair.expires_in,
            "refresh_token": token_pair.refresh_token,
            "scope": token_pair.scope,
        },
        headers={"Cache-Control": "no-store", "Pragma": "no-cache"},
    )


@oauth_router.post("/revoke")
def revoke_endpoint(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    token: Annotated[str, Form()] = "",
    token_type_hint: Annotated[str | None, Form()] = None,
    client_id: Annotated[str | None, Form()] = None,
    client_secret: Annotated[str | None, Form()] = None,
) -> Response:
    """RFC 7009 OAuth 2.1 token revocation endpoint."""
    authorization = request.headers.get("authorization")
    try:
        client = None
        if authorization or client_id or client_secret:
            client = authenticate_oauth_client(
                db,
                client_id=client_id,
                client_secret=client_secret,
                authorization=authorization,
            )
        revoke_oauth_token(
            db,
            token=token,
            token_type_hint=token_type_hint,
            client=client,
        )
    except OAuthTokenError as exc:
        return _token_error_response(exc)

    return Response(status_code=status.HTTP_200_OK)


@oauth_router.post("/register", status_code=status.HTTP_201_CREATED)
def register_dynamic_client(
    payload: DcrRegisterRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> JSONResponse:
    """RFC 7591 Dynamic Client Registration endpoint."""
    client_name = payload.client_name.strip()
    if not client_name or len(client_name) > 120:
        return _oauth_error(
            "invalid_client_metadata",
            "client_name must be between 1 and 120 characters",
        )

    if payload.token_endpoint_auth_method not in ALLOWED_TOKEN_ENDPOINT_AUTH_METHODS:
        return _oauth_error(
            "invalid_client_metadata",
            "Unsupported token_endpoint_auth_method",
        )

    try:
        validated_uris = validate_redirect_uris(payload.redirect_uris)
    except ValueError as exc:
        return _oauth_error("invalid_redirect_uri", str(exc))

    settings = get_settings_from_app(request)
    client, raw_secret = register_dcr_client(
        db,
        client_name=client_name,
        redirect_uris=validated_uris,
        token_endpoint_auth_method=payload.token_endpoint_auth_method,
        ttl_hours=settings.oauth_dcr_ttl_hours,
    )

    body: dict[str, object] = {
        "client_id": client.client_id,
        "client_id_issued_at": int(client.created_at.timestamp()),
        "client_name": client.client_name,
        "redirect_uris": client.redirect_uris,
        "token_endpoint_auth_method": client.token_endpoint_auth_method,
        "grant_types": payload.grant_types,
        "response_types": payload.response_types,
        "scope": payload.scope,
    }
    if raw_secret is not None:
        body["client_secret"] = raw_secret
        body["client_secret_expires_at"] = 0

    return JSONResponse(status_code=status.HTTP_201_CREATED, content=body)


class CreateAdminOAuthClientRequest(BaseModel):
    """Payload for System Admin to pre-register an OAuth client."""

    client_name: str
    redirect_uris: list[str]

    @field_validator("client_name")
    @classmethod
    def validate_client_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("client_name must not be empty")
        if len(stripped) > 120:
            raise ValueError("client_name must be at most 120 characters")
        return stripped

    @field_validator("redirect_uris")
    @classmethod
    def validate_uris(cls, value: list[str]) -> list[str]:
        return validate_redirect_uris(value)


class AdminOAuthClientResponse(BaseModel):
    """Public metadata for a pre-registered OAuth client (never includes secret or hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    client_id: str
    client_name: str
    redirect_uris: list[str]
    created_by_member_id: int | None
    created_at: datetime


class CreateAdminOAuthClientResponse(AdminOAuthClientResponse):
    """One-time response when creating a pre-registered OAuth client, including raw secret."""

    client_secret: str


@oauth_admin_router.get("", response_model=list[AdminOAuthClientResponse])
def list_admin_oauth_clients(
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[OAuthClient]:
    """List all System Admin pre-registered OAuth clients."""
    return list_preregistered_clients(db)


@oauth_admin_router.post(
    "",
    response_model=CreateAdminOAuthClientResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_oauth_client(
    payload: CreateAdminOAuthClientRequest,
    admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> CreateAdminOAuthClientResponse:
    """Pre-register a confidential OAuth client and return its one-time client_secret."""
    client, raw_secret = create_preregistered_client(
        db,
        admin=admin,
        client_name=payload.client_name,
        redirect_uris=payload.redirect_uris,
    )
    return CreateAdminOAuthClientResponse(
        id=client.id,
        client_id=client.client_id,
        client_name=client.client_name,
        redirect_uris=client.redirect_uris,
        created_by_member_id=client.created_by_member_id,
        created_at=client.created_at,
        client_secret=raw_secret,
    )


@oauth_admin_router.delete("/{client_db_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_oauth_client(
    client_db_id: int,
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    """Delete a System Admin pre-registered OAuth client."""
    if not delete_preregistered_client(db, client_db_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="OAuth client not found",
        )


class MemberOAuthConnectionResponse(BaseModel):
    """OAuth connection metadata visible to the owning Member."""

    id: int
    client_id: str
    client_name: str
    registration_type: str
    scope: str
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


def _to_member_connection_response(
    grant: OAuthGrant, client: OAuthClient
) -> MemberOAuthConnectionResponse:
    return MemberOAuthConnectionResponse(
        id=grant.id,
        client_id=client.client_id,
        client_name=client.client_name,
        registration_type=client.registration_type,
        scope=grant.scope,
        created_at=grant.created_at,
        last_used_at=grant.last_used_at,
        revoked_at=grant.revoked_at,
    )


@oauth_connections_router.get("", response_model=list[MemberOAuthConnectionResponse])
def list_my_oauth_connections(
    member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[MemberOAuthConnectionResponse]:
    """List all OAuth connections approved by the current Member."""
    rows = list_member_oauth_grants(db, member.id)
    return [_to_member_connection_response(grant, client) for grant, client in rows]


@oauth_connections_router.post(
    "/{grant_id}/revoke", response_model=MemberOAuthConnectionResponse
)
def revoke_my_oauth_connection(
    grant_id: int,
    member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> MemberOAuthConnectionResponse:
    """Immediately revoke an OAuth connection owned by the current Member."""
    row = revoke_member_oauth_grant(db, member.id, grant_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="OAuth connection not found",
        )
    grant, client = row
    return _to_member_connection_response(grant, client)


class AdminOAuthConnectionResponse(MemberOAuthConnectionResponse):
    """OAuth connection metadata for System Admin overview and force-revocation."""

    member_id: int
    member_email: str
    member_display_name: str
    member_is_active: bool


def _to_admin_connection_response(
    grant: OAuthGrant, client: OAuthClient, member: Member
) -> AdminOAuthConnectionResponse:
    return AdminOAuthConnectionResponse(
        id=grant.id,
        client_id=client.client_id,
        client_name=client.client_name,
        registration_type=client.registration_type,
        scope=grant.scope,
        created_at=grant.created_at,
        last_used_at=grant.last_used_at,
        revoked_at=grant.revoked_at,
        member_id=member.id,
        member_email=member.email,
        member_display_name=member.display_name,
        member_is_active=member.is_active,
    )


@oauth_admin_connections_router.get("", response_model=list[AdminOAuthConnectionResponse])
def admin_list_oauth_connections(
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[AdminOAuthConnectionResponse]:
    """List all OAuth connections across all family Members."""
    rows = list_all_oauth_grants(db)
    return [_to_admin_connection_response(grant, client, member) for grant, client, member in rows]


@oauth_admin_connections_router.post(
    "/{grant_id}/revoke", response_model=AdminOAuthConnectionResponse
)
def admin_revoke_oauth_connection(
    grant_id: int,
    _admin: Annotated[Member, Depends(require_system_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> AdminOAuthConnectionResponse:
    """Force-revoke any Member's OAuth connection."""
    row = admin_revoke_oauth_grant(db, grant_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="OAuth connection not found",
        )
    grant, client, member = row
    return _to_admin_connection_response(grant, client, member)

