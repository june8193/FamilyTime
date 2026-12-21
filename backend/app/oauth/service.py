import hashlib
import secrets
from datetime import datetime, timedelta
from urllib.parse import urlsplit

from sqlalchemy import delete, exists, select
from sqlalchemy.orm import Session

from app.models import Member, OAuthClient, OAuthGrant, utcnow

ALLOWED_TOKEN_ENDPOINT_AUTH_METHODS = frozenset(
    {"none", "client_secret_post", "client_secret_basic"}
)
ALLOWED_LOCAL_HTTP_HOSTS = frozenset({"localhost", "127.0.0.1"})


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

