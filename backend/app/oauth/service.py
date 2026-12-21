import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import delete, exists, select
from sqlalchemy.orm import Session

from app.auth.oauth import sign_signed_payload, verify_signed_payload
from app.models import Member, OAuthAuthorizationCode, OAuthClient, OAuthGrant, ensure_utc, utcnow

OAUTH_SCOPES_SUPPORTED = ("mcp:read",)
OAUTH_CSRF_TTL_SECONDS = 600
OAUTH_AUTH_CODE_TTL_MINUTES = 5
ALLOWED_TOKEN_ENDPOINT_AUTH_METHODS = frozenset(
    {"none", "client_secret_post", "client_secret_basic"}
)
ALLOWED_LOCAL_HTTP_HOSTS = frozenset({"localhost", "127.0.0.1"})
_PKCE_CHALLENGE_RE = re.compile(r"^[A-Za-z0-9_-]{43,128}$")


class AuthorizeValidationError(ValueError):
    """OAuth 2.1 authorization request validation error."""

    def __init__(self, error: str, description: str) -> None:
        super().__init__(description)
        self.error = error
        self.description = description


@dataclass(frozen=True)
class ValidatedAuthorizeRequest:
    """Validated OAuth 2.1 authorization request parameters."""

    client: OAuthClient
    redirect_uri: str
    code_challenge: str
    scope: str
    resource: str | None
    state: str | None


def hash_oauth_secret(raw_value: str) -> str:
    """Compute SHA-256 hex digest for an OAuth client_secret, code, or token."""
    return hashlib.sha256(raw_value.encode("utf-8")).hexdigest()


def is_allowed_redirect_uri(uri: str) -> bool:
    """Return True if uri is a valid HTTPS URI or http://localhost / http://127.0.0.1 URI."""
    if not uri or any(ch.isspace() for ch in uri):
        return False
    parsed = urlsplit(uri)
    if parsed.fragment:
        return False
    if parsed.scheme == "https":
        return bool(parsed.hostname)
    if parsed.scheme == "http":
        return parsed.hostname in ALLOWED_LOCAL_HTTP_HOSTS
    return False


def validate_redirect_uris(uris: list[str]) -> list[str]:
    """Validate and normalize a non-empty list of OAuth redirect URIs."""
    if not uris:
        raise ValueError("redirect_uris must not be empty")
    cleaned: list[str] = []
    for raw in uris:
        uri = raw.strip()
        if not is_allowed_redirect_uri(uri):
            raise ValueError(f"Disallowed redirect_uri: {raw}")
        if uri not in cleaned:
            cleaned.append(uri)
    return cleaned


def cleanup_expired_dcr_clients(db: Session, now: datetime | None = None) -> int:
    """Delete expired DCR clients that have no associated OAuthGrant."""
    current = now or utcnow()
    has_grant = exists(select(OAuthGrant.id).where(OAuthGrant.client_id == OAuthClient.id))
    result = db.execute(
        delete(OAuthClient).where(
            OAuthClient.registration_type == "dcr",
            OAuthClient.expires_at.is_not(None),
            OAuthClient.expires_at <= current,
            ~has_grant,
        )
    )
    db.commit()
    return int(result.rowcount or 0)


def register_dcr_client(
    db: Session,
    *,
    client_name: str,
    redirect_uris: list[str],
    token_endpoint_auth_method: str,
    ttl_hours: int,
) -> tuple[OAuthClient, str | None]:
    """Create and persist a dynamically registered OAuthClient."""
    now = utcnow()
    cleanup_expired_dcr_clients(db, now=now)

    raw_secret: str | None = None
    secret_hash: str | None = None
    if token_endpoint_auth_method != "none":
        raw_secret = f"ft_sec_{secrets.token_urlsafe(32)}"
        secret_hash = hash_oauth_secret(raw_secret)

    client = OAuthClient(
        client_id=f"ft_dcr_{secrets.token_urlsafe(16)}",
        client_secret_hash=secret_hash,
        client_name=client_name,
        redirect_uris=redirect_uris,
        registration_type="dcr",
        token_endpoint_auth_method=token_endpoint_auth_method,
        created_at=now,
        expires_at=now + timedelta(hours=ttl_hours),
    )
    db.add(client)
    db.commit()
    db.refresh(client)
    return client, raw_secret


def create_preregistered_client(
    db: Session,
    *,
    admin: "Member",
    client_name: str,
    redirect_uris: list[str],
) -> tuple[OAuthClient, str]:
    """Create and persist a System Admin pre-registered OAuthClient with hashed secret."""
    raw_secret = f"ft_sec_{secrets.token_urlsafe(32)}"
    client = OAuthClient(
        client_id=f"ft_app_{secrets.token_urlsafe(16)}",
        client_secret_hash=hash_oauth_secret(raw_secret),
        client_name=client_name,
        redirect_uris=redirect_uris,
        registration_type="pre_registered",
        token_endpoint_auth_method="client_secret_post",
        created_by_member_id=admin.id,
        created_at=utcnow(),
        expires_at=None,
    )
    db.add(client)
    db.commit()
    db.refresh(client)
    return client, raw_secret


def list_preregistered_clients(db: Session) -> list[OAuthClient]:
    """List all System Admin pre-registered OAuthClients, newest first."""
    return list(
        db.scalars(
            select(OAuthClient)
            .where(OAuthClient.registration_type == "pre_registered")
            .order_by(OAuthClient.created_at.desc(), OAuthClient.id.desc())
        ).all()
    )


def delete_preregistered_client(db: Session, client_db_id: int) -> bool:
    """Delete a pre-registered OAuthClient by primary key; return False if not found."""
    client = db.scalar(
        select(OAuthClient).where(
            OAuthClient.id == client_db_id,
            OAuthClient.registration_type == "pre_registered",
        )
    )
    if client is None:
        return False
    db.delete(client)
    db.commit()
    return True


def get_active_oauth_client(db: Session, client_id: str) -> OAuthClient | None:
    """Return an active OAuthClient by client_id, excluding expired DCR clients."""
    if not client_id:
        return None
    client = db.scalar(select(OAuthClient).where(OAuthClient.client_id == client_id))
    if client is None:
        return None
    if (
        client.registration_type == "dcr"
        and client.expires_at is not None
        and ensure_utc(client.expires_at) <= utcnow()
    ):
        return None
    return client


def validate_authorize_params(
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
    expected_resource: str,
) -> ValidatedAuthorizeRequest:
    """Validate OAuth 2.1 authorization request parameters (PKCE S256, redirect_uri, resource)."""
    client = get_active_oauth_client(db, client_id)
    if client is None:
        raise AuthorizeValidationError("invalid_client", "Unknown or expired client_id")

    if not redirect_uri or redirect_uri not in client.redirect_uris:
        raise AuthorizeValidationError("invalid_request", "redirect_uri does not match client")

    if response_type != "code":
        raise AuthorizeValidationError("unsupported_response_type", "response_type must be code")

    if code_challenge_method != "S256":
        raise AuthorizeValidationError("invalid_request", "code_challenge_method must be S256")

    if not code_challenge or not _PKCE_CHALLENGE_RE.fullmatch(code_challenge):
        raise AuthorizeValidationError("invalid_request", "Invalid PKCE code_challenge")

    raw_scope = (scope or "").strip()
    if not raw_scope:
        normalized_scope = "mcp:read"
    else:
        requested_scopes = raw_scope.split()
        if any(s not in OAUTH_SCOPES_SUPPORTED for s in requested_scopes):
            raise AuthorizeValidationError("invalid_scope", "Unsupported scope requested")
        normalized_scope = " ".join(dict.fromkeys(requested_scopes))

    normalized_resource: str | None = None
    if resource and resource.strip():
        candidate = resource.strip()
        if candidate.rstrip("/") != expected_resource.rstrip("/"):
            raise AuthorizeValidationError("invalid_target", "resource does not match server")
        normalized_resource = expected_resource

    normalized_state = state if state else None
    return ValidatedAuthorizeRequest(
        client=client,
        redirect_uri=redirect_uri,
        code_challenge=code_challenge,
        scope=normalized_scope,
        resource=normalized_resource,
        state=normalized_state,
    )


def sign_consent_csrf_token(*, member_id: int, secret: str) -> str:
    """Generate an HMAC-signed CSRF token bound to a Member ID."""
    return sign_signed_payload(
        {"member_id": member_id, "nonce": secrets.token_urlsafe(16)},
        secret=secret,
        ttl_seconds=OAUTH_CSRF_TTL_SECONDS,
    )


def verify_consent_csrf_token(
    *,
    form_token: str,
    cookie_token: str | None,
    member_id: int,
    secret: str,
) -> bool:
    """Verify double-submit CSRF cookie + HMAC signature + Member binding."""
    if not form_token or not cookie_token:
        return False
    if not hmac.compare_digest(form_token, cookie_token):
        return False
    data = verify_signed_payload(form_token, secret=secret)
    if data is None:
        return False
    raw_member_id = data.get("member_id")
    if not isinstance(raw_member_id, int):
        return False
    return raw_member_id == member_id


def create_authorization_code(
    db: Session,
    *,
    validated: ValidatedAuthorizeRequest,
    member: Member,
) -> str:
    """Create and persist a one-time, 5-minute SHA-256 hashed OAuth authorization code."""
    now = utcnow()
    raw_code = f"ft_code_{secrets.token_urlsafe(32)}"
    record = OAuthAuthorizationCode(
        code_hash=hash_oauth_secret(raw_code),
        client_id=validated.client.id,
        member_id=member.id,
        redirect_uri=validated.redirect_uri,
        code_challenge=validated.code_challenge,
        code_challenge_method="S256",
        scope=validated.scope,
        resource=validated.resource,
        expires_at=now + timedelta(minutes=OAUTH_AUTH_CODE_TTL_MINUTES),
        created_at=now,
    )
    db.add(record)
    db.commit()
    return raw_code


def build_authorize_redirect_url(redirect_uri: str, params: dict[str, str]) -> str:
    """Append OAuth response parameters to a validated redirect_uri."""
    parsed = urlsplit(redirect_uri)
    merged_query = parse_qsl(parsed.query, keep_blank_values=True)
    merged_query.extend(params.items())
    return urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, urlencode(merged_query), parsed.fragment)
    )

