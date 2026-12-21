import base64
import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from urllib.parse import parse_qsl, unquote, urlencode, urlsplit, urlunsplit

from sqlalchemy import delete, exists, select, update
from sqlalchemy.orm import Session

from app.auth.oauth import sign_signed_payload, verify_signed_payload
from app.models import (
    Member,
    OAuthAuthorizationCode,
    OAuthClient,
    OAuthGrant,
    OAuthToken,
    ensure_utc,
    utcnow,
)

OAUTH_SCOPES_SUPPORTED = ("mcp:read",)
OAUTH_CSRF_TTL_SECONDS = 600
OAUTH_AUTH_CODE_TTL_MINUTES = 5
OAUTH_ACCESS_TOKEN_TTL_SECONDS = 3600
OAUTH_REFRESH_TOKEN_TTL_DAYS = 180
ALLOWED_TOKEN_ENDPOINT_AUTH_METHODS = frozenset(
    {"none", "client_secret_post", "client_secret_basic"}
)
ALLOWED_LOCAL_HTTP_HOSTS = frozenset({"localhost", "127.0.0.1"})
_PKCE_CHALLENGE_RE = re.compile(r"^[A-Za-z0-9_-]{43,128}$")
_PKCE_VERIFIER_RE = re.compile(r"^[A-Za-z0-9\-._~]{43,128}$")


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


class OAuthTokenError(ValueError):
    """OAuth 2.1 token or revocation endpoint error."""

    def __init__(
        self,
        error: str,
        description: str,
        *,
        status_code: int = 400,
        include_www_authenticate_basic: bool = False,
    ) -> None:
        super().__init__(description)
        self.error = error
        self.description = description
        self.status_code = status_code
        self.include_www_authenticate_basic = include_www_authenticate_basic


@dataclass(frozen=True)
class TokenPairResult:
    """Issued OAuth 2.1 access and refresh token response payload."""

    access_token: str
    token_type: str
    expires_in: int
    refresh_token: str
    scope: str


def _parse_basic_client_credentials(authorization: str | None) -> tuple[str, str] | None:
    if not authorization:
        return None
    scheme, sep, encoded = authorization.strip().partition(" ")
    if not sep or scheme.lower() != "basic":
        return None
    try:
        decoded = base64.b64decode(encoded.strip(), validate=True).decode("utf-8")
    except Exception as exc:
        raise OAuthTokenError(
            "invalid_client",
            "Malformed Basic authorization header",
            status_code=401,
            include_www_authenticate_basic=True,
        ) from exc
    if ":" not in decoded:
        raise OAuthTokenError(
            "invalid_client",
            "Malformed Basic authorization credentials",
            status_code=401,
            include_www_authenticate_basic=True,
        )
    raw_id, raw_secret = decoded.split(":", 1)
    return unquote(raw_id), unquote(raw_secret)


def authenticate_oauth_client(
    db: Session,
    *,
    client_id: str | None,
    client_secret: str | None,
    authorization: str | None,
) -> OAuthClient:
    """Authenticate an OAuth 2.1 client using none, client_secret_post, or client_secret_basic."""
    basic_creds = _parse_basic_client_credentials(authorization)
    form_client_id = (client_id or "").strip()

    if basic_creds is not None and form_client_id and basic_creds[0] != form_client_id:
        raise OAuthTokenError(
            "invalid_client",
            "Conflicting client_id in header and body",
            status_code=401,
            include_www_authenticate_basic=True,
        )

    effective_client_id = basic_creds[0] if basic_creds is not None else form_client_id
    client = get_active_oauth_client(db, effective_client_id)
    if client is None:
        raise OAuthTokenError(
            "invalid_client",
            "Unknown or expired client_id",
            status_code=401,
            include_www_authenticate_basic=basic_creds is not None,
        )

    if client.token_endpoint_auth_method == "none":
        if basic_creds is not None or client_secret:
            raise OAuthTokenError(
                "invalid_client",
                "Public client must not send client_secret",
                status_code=401,
                include_www_authenticate_basic=basic_creds is not None,
            )
        return client

    if client.token_endpoint_auth_method == "client_secret_basic" and basic_creds is None:
        raise OAuthTokenError(
            "invalid_client",
            "Client requires HTTP Basic authentication",
            status_code=401,
            include_www_authenticate_basic=True,
        )

    presented_secret = basic_creds[1] if basic_creds is not None else (client_secret or "")
    if (
        not presented_secret
        or client.client_secret_hash is None
        or not hmac.compare_digest(hash_oauth_secret(presented_secret), client.client_secret_hash)
    ):
        raise OAuthTokenError(
            "invalid_client",
            "Invalid client credentials",
            status_code=401,
            include_www_authenticate_basic=basic_creds is not None,
        )
    return client


def _compute_pkce_s256(code_verifier: str) -> str:
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def _issue_token_pair(db: Session, grant: OAuthGrant, now: datetime) -> TokenPairResult:
    raw_access = f"oat_{secrets.token_urlsafe(32)}"
    raw_refresh = f"ort_{secrets.token_urlsafe(32)}"
    db.add(
        OAuthToken(
            grant_id=grant.id,
            token_type="access",
            token_hash=hash_oauth_secret(raw_access),
            expires_at=now + timedelta(seconds=OAUTH_ACCESS_TOKEN_TTL_SECONDS),
            created_at=now,
        )
    )
    db.add(
        OAuthToken(
            grant_id=grant.id,
            token_type="refresh",
            token_hash=hash_oauth_secret(raw_refresh),
            expires_at=now + timedelta(days=OAUTH_REFRESH_TOKEN_TTL_DAYS),
            created_at=now,
        )
    )
    return TokenPairResult(
        access_token=raw_access,
        token_type="Bearer",
        expires_in=OAUTH_ACCESS_TOKEN_TTL_SECONDS,
        refresh_token=raw_refresh,
        scope=grant.scope,
    )


def exchange_authorization_code(
    db: Session,
    *,
    client: OAuthClient,
    code: str,
    redirect_uri: str,
    code_verifier: str,
) -> TokenPairResult:
    """Exchange a one-time PKCE authorization code for an access/refresh token pair."""
    if not code or not redirect_uri or not code_verifier:
        raise OAuthTokenError("invalid_request", "Missing required authorization_code parameters")
    if not _PKCE_VERIFIER_RE.fullmatch(code_verifier):
        raise OAuthTokenError("invalid_grant", "Invalid PKCE code_verifier format")

    now = utcnow()
    auth_code = db.scalar(
        select(OAuthAuthorizationCode).where(
            OAuthAuthorizationCode.code_hash == hash_oauth_secret(code)
        )
    )
    if auth_code is None:
        raise OAuthTokenError("invalid_grant", "Invalid authorization code")
    if auth_code.used_at is not None:
        raise OAuthTokenError("invalid_grant", "Authorization code has already been used")
    if auth_code.client_id != client.id:
        raise OAuthTokenError("invalid_grant", "Authorization code does not belong to client")
    if ensure_utc(auth_code.expires_at) <= now:
        raise OAuthTokenError("invalid_grant", "Authorization code has expired")
    if redirect_uri != auth_code.redirect_uri:
        raise OAuthTokenError("invalid_grant", "redirect_uri does not match authorization request")

    computed_challenge = _compute_pkce_s256(code_verifier)
    if not hmac.compare_digest(computed_challenge, auth_code.code_challenge):
        raise OAuthTokenError("invalid_grant", "PKCE code_verifier verification failed")

    member = auth_code.member
    if member is None or not member.is_active:
        raise OAuthTokenError("invalid_grant", "Approving Member is inactive")

    auth_code.used_at = now
    grant = OAuthGrant(
        member_id=member.id,
        client_id=client.id,
        scope=auth_code.scope,
        resource=auth_code.resource,
        created_at=now,
        last_used_at=now,
    )
    db.add(grant)
    db.flush()

    result = _issue_token_pair(db, grant, now)
    db.commit()
    return result


def revoke_oauth_grant(db: Session, grant_id: int, now: datetime | None = None) -> None:
    """Revoke an OAuthGrant and all of its non-revoked tokens immediately."""
    current = now or utcnow()
    db.execute(
        update(OAuthGrant)
        .where(OAuthGrant.id == grant_id, OAuthGrant.revoked_at.is_(None))
        .values(revoked_at=current)
    )
    db.execute(
        update(OAuthToken)
        .where(OAuthToken.grant_id == grant_id, OAuthToken.revoked_at.is_(None))
        .values(revoked_at=current)
    )


def list_member_oauth_grants(
    db: Session, member_id: int
) -> list[tuple[OAuthGrant, OAuthClient]]:
    """List OAuthGrants for a specific Member paired with their OAuthClient, newest first."""
    return list(
        db.execute(
            select(OAuthGrant, OAuthClient)
            .join(OAuthClient, OAuthGrant.client_id == OAuthClient.id)
            .where(OAuthGrant.member_id == member_id)
            .order_by(OAuthGrant.created_at.desc(), OAuthGrant.id.desc())
        ).all()
    )


def _commit_grant_revocation(db: Session, grant: OAuthGrant) -> OAuthGrant:
    revoke_oauth_grant(db, grant.id)
    db.commit()
    db.refresh(grant)
    return grant


def revoke_member_oauth_grant(
    db: Session, member_id: int, grant_id: int
) -> tuple[OAuthGrant, OAuthClient] | None:
    """Revoke a Member's own OAuthGrant immediately; return None if not owned or missing."""
    row = db.execute(
        select(OAuthGrant, OAuthClient)
        .join(OAuthClient, OAuthGrant.client_id == OAuthClient.id)
        .where(OAuthGrant.id == grant_id, OAuthGrant.member_id == member_id)
    ).first()
    if row is None:
        return None
    grant, client = row
    return _commit_grant_revocation(db, grant), client


def list_all_oauth_grants(
    db: Session,
) -> list[tuple[OAuthGrant, OAuthClient, Member]]:
    """List all OAuthGrants across all Members for System Admin overview."""
    return list(
        db.execute(
            select(OAuthGrant, OAuthClient, Member)
            .join(OAuthClient, OAuthGrant.client_id == OAuthClient.id)
            .join(Member, OAuthGrant.member_id == Member.id)
            .order_by(OAuthGrant.created_at.desc(), OAuthGrant.id.desc())
        ).all()
    )


def admin_revoke_oauth_grant(
    db: Session, grant_id: int
) -> tuple[OAuthGrant, OAuthClient, Member] | None:
    """Force-revoke any Member's OAuthGrant by primary key; return None if missing."""
    row = db.execute(
        select(OAuthGrant, OAuthClient, Member)
        .join(OAuthClient, OAuthGrant.client_id == OAuthClient.id)
        .join(Member, OAuthGrant.member_id == Member.id)
        .where(OAuthGrant.id == grant_id)
    ).first()
    if row is None:
        return None
    grant, client, member = row
    return _commit_grant_revocation(db, grant), client, member


def rotate_refresh_token(
    db: Session,
    *,
    client: OAuthClient,
    refresh_token: str,
) -> TokenPairResult:
    """Rotate a refresh token with 180-day sliding expiry and reuse detection."""
    if not refresh_token:
        raise OAuthTokenError("invalid_request", "Missing refresh_token")

    now = utcnow()
    token_row = db.scalar(
        select(OAuthToken).where(
            OAuthToken.token_hash == hash_oauth_secret(refresh_token),
            OAuthToken.token_type == "refresh",
        )
    )
    if token_row is None:
        raise OAuthTokenError("invalid_grant", "Invalid refresh_token")

    grant = token_row.grant
    if grant.client_id != client.id:
        raise OAuthTokenError("invalid_grant", "refresh_token does not belong to client")

    if token_row.rotated_at is not None:
        revoke_oauth_grant(db, grant.id, now=now)
        db.commit()
        raise OAuthTokenError(
            "invalid_grant", "Refresh token reuse detected; grant revoked"
        )

    if (
        token_row.revoked_at is not None
        or grant.revoked_at is not None
        or ensure_utc(token_row.expires_at) <= now
    ):
        raise OAuthTokenError("invalid_grant", "Refresh token is expired or revoked")

    member = grant.member
    if member is None or not member.is_active:
        raise OAuthTokenError("invalid_grant", "Approving Member is inactive")

    token_row.rotated_at = now
    grant.last_used_at = now
    result = _issue_token_pair(db, grant, now)
    db.commit()
    return result


def revoke_oauth_token(
    db: Session,
    *,
    token: str,
    token_type_hint: str | None = None,
    client: OAuthClient | None = None,
) -> None:
    """RFC 7009 token revocation: revoke the token's grant and all associated tokens."""
    if not token:
        raise OAuthTokenError("invalid_request", "Missing token")

    token_hash = hash_oauth_secret(token)
    query = select(OAuthToken).where(OAuthToken.token_hash == token_hash)
    if token_type_hint in ("access_token", "refresh_token"):
        mapped_type = "access" if token_type_hint == "access_token" else "refresh"
        token_row = db.scalar(query.where(OAuthToken.token_type == mapped_type))
        if token_row is None:
            token_row = db.scalar(query)
    else:
        token_row = db.scalar(query)

    if token_row is None:
        return

    if client is not None and token_row.grant.client_id != client.id:
        return

    revoke_oauth_grant(db, token_row.grant_id)
    db.commit()


def authenticate_oauth_access_token(db: Session, token: str) -> Member | None:
    """Authenticate an opaque OAuth 2.1 access token for /mcp and update grant last_used_at."""
    if not token:
        return None
    now = utcnow()
    token_row = db.scalar(
        select(OAuthToken).where(
            OAuthToken.token_hash == hash_oauth_secret(token),
            OAuthToken.token_type == "access",
        )
    )
    if token_row is None:
        return None
    if token_row.revoked_at is not None or ensure_utc(token_row.expires_at) <= now:
        return None

    grant = token_row.grant
    if grant.revoked_at is not None:
        return None

    member = grant.member
    if member is None or not member.is_active:
        return None

    grant.last_used_at = now
    db.commit()
    return member

