import hashlib
import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Member, MemberApiKey, utcnow
from app.oauth.service import authenticate_oauth_access_token

API_KEY_PREFIX = "ft_"
API_KEY_PREFIX_LENGTH = 11


def generate_raw_api_key() -> str:
    """Generate a new opaque API key with the FamilyTime prefix."""
    return f"{API_KEY_PREFIX}{secrets.token_urlsafe(32)}"


def hash_api_key(raw_key: str) -> str:
    """Compute the SHA-256 hex digest of a raw API key."""
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def extract_key_prefix(raw_key: str) -> str:
    """Return the non-secret display prefix of a raw API key."""
    return raw_key[:API_KEY_PREFIX_LENGTH]


def create_member_api_key(db: Session, member: Member, name: str) -> tuple[MemberApiKey, str]:
    """Create and persist a hashed MemberApiKey, returning the model and one-time raw key."""
    raw_key = generate_raw_api_key()
    api_key = MemberApiKey(
        member_id=member.id,
        name=name,
        key_prefix=extract_key_prefix(raw_key),
        key_hash=hash_api_key(raw_key),
        created_at=utcnow(),
    )
    db.add(api_key)
    db.commit()
    db.refresh(api_key)
    return api_key, raw_key


def list_member_api_keys(db: Session, member_id: int) -> list[MemberApiKey]:
    """List all API keys belonging to a specific Member, newest first."""
    return list(
        db.scalars(
            select(MemberApiKey)
            .where(MemberApiKey.member_id == member_id)
            .order_by(MemberApiKey.created_at.desc(), MemberApiKey.id.desc())
        ).all()
    )


def list_all_api_keys(db: Session) -> list[tuple[MemberApiKey, Member]]:
    """List all API keys joined with their owning Member, newest first."""
    rows = db.execute(
        select(MemberApiKey, Member)
        .join(Member, MemberApiKey.member_id == Member.id)
        .order_by(MemberApiKey.created_at.desc(), MemberApiKey.id.desc())
    ).all()
    return [(row[0], row[1]) for row in rows]


def revoke_api_key(db: Session, api_key: MemberApiKey) -> MemberApiKey:
    """Mark an API key as revoked if not already revoked."""
    if api_key.revoked_at is None:
        api_key.revoked_at = utcnow()
        db.commit()
        db.refresh(api_key)
    return api_key


def authenticate_mcp_bearer_token(db: Session, token: str | None) -> Member | None:
    """Authenticate an /mcp Bearer token (ft_ API key or OAuth access token) and update last_used_at."""
    if not token:
        return None
    stripped = token.strip()
    if not stripped:
        return None
    if not stripped.startswith(API_KEY_PREFIX):
        return authenticate_oauth_access_token(db, stripped)

    key_hash = hash_api_key(stripped)
    row = db.execute(
        select(MemberApiKey, Member)
        .join(Member, MemberApiKey.member_id == Member.id)
        .where(MemberApiKey.key_hash == key_hash)
    ).first()
    if row is None:
        return None

    api_key, member = row
    if api_key.revoked_at is not None or not member.is_active:
        return None

    api_key.last_used_at = utcnow()
    db.commit()
    return member


def authenticate_mcp_authorization_header(
    db: Session, authorization: str | None
) -> Member | None:
    """Extract a Bearer token from an Authorization header and authenticate for /mcp."""
    if not authorization:
        return None
    scheme, sep, token = authorization.strip().partition(" ")
    if not sep or scheme.lower() != "bearer":
        return None
    return authenticate_mcp_bearer_token(db, token)

