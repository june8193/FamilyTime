from datetime import datetime
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session

from app.auth.sessions import require_system_admin
from app.config import Settings, get_settings_from_app
from app.db import get_db
from app.models import Member, OAuthClient
from app.oauth.service import (
    ALLOWED_TOKEN_ENDPOINT_AUTH_METHODS,
    create_preregistered_client,
    delete_preregistered_client,
    list_preregistered_clients,
    register_dcr_client,
    validate_redirect_uris,
)

OAUTH_SCOPES_SUPPORTED = ["mcp:read"]

oauth_discovery_router = APIRouter(tags=["oauth-discovery"])
oauth_router = APIRouter(prefix="/oauth", tags=["oauth"])
oauth_admin_router = APIRouter(prefix="/api/admin/oauth-clients", tags=["admin-oauth-clients"])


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


def _dcr_error(error: str, description: str) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"error": error, "error_description": description},
    )


@oauth_router.post("/register", status_code=status.HTTP_201_CREATED)
def register_dynamic_client(
    payload: DcrRegisterRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> JSONResponse:
    """RFC 7591 Dynamic Client Registration endpoint."""
    client_name = payload.client_name.strip()
    if not client_name or len(client_name) > 120:
        return _dcr_error(
            "invalid_client_metadata",
            "client_name must be between 1 and 120 characters",
        )

    if payload.token_endpoint_auth_method not in ALLOWED_TOKEN_ENDPOINT_AUTH_METHODS:
        return _dcr_error(
            "invalid_client_metadata",
            "Unsupported token_endpoint_auth_method",
        )

    try:
        validated_uris = validate_redirect_uris(payload.redirect_uris)
    except ValueError as exc:
        return _dcr_error("invalid_redirect_uri", str(exc))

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

