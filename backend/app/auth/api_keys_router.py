from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.api_keys import create_member_api_key, list_member_api_keys, revoke_api_key
from app.auth.sessions import get_current_member
from app.db import get_db
from app.models import Member, MemberApiKey

api_keys_router = APIRouter(prefix="/api/api-keys", tags=["api-keys"])


class CreateApiKeyRequest(BaseModel):
    """Payload to issue a new named API key for the authenticated Member."""

    name: str

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("name must not be empty")
        if len(stripped) > 120:
            raise ValueError("name must be at most 120 characters")
        return stripped


class MemberApiKeyResponse(BaseModel):
    """Public metadata for a Member's API key (never includes raw key or hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    key_prefix: str
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


class CreateMemberApiKeyResponse(MemberApiKeyResponse):
    """One-time response when issuing a new API key, including the raw key."""

    api_key: str


@api_keys_router.get("", response_model=list[MemberApiKeyResponse])
def list_my_api_keys(
    member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> list[MemberApiKey]:
    """List all API keys belonging to the current Member."""
    return list_member_api_keys(db, member.id)


@api_keys_router.post(
    "",
    response_model=CreateMemberApiKeyResponse,
    status_code=status.HTTP_201_CREATED,
)
def issue_api_key(
    payload: CreateApiKeyRequest,
    member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> CreateMemberApiKeyResponse:
    """Issue a new named API key for the current Member."""
    api_key, raw_key = create_member_api_key(db, member, payload.name)
    return CreateMemberApiKeyResponse(
        id=api_key.id,
        name=api_key.name,
        key_prefix=api_key.key_prefix,
        created_at=api_key.created_at,
        last_used_at=api_key.last_used_at,
        revoked_at=api_key.revoked_at,
        api_key=raw_key,
    )


@api_keys_router.post("/{key_id}/revoke", response_model=MemberApiKeyResponse)
def revoke_my_api_key(
    key_id: int,
    member: Annotated[Member, Depends(get_current_member)],
    db: Annotated[Session, Depends(get_db)],
) -> MemberApiKey:
    """Revoke an API key owned by the current Member."""
    api_key = db.scalar(
        select(MemberApiKey).where(
            MemberApiKey.id == key_id,
            MemberApiKey.member_id == member.id,
        )
    )
    if api_key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found")
    return revoke_api_key(db, api_key)
