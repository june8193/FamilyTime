import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ValidationError, field_validator

from app.auth.sessions import get_optional_member_id
from app.logging_config import emit_structured_log, resolve_request_id

client_errors_router = APIRouter(prefix="/api/client-errors", tags=["client-errors"])

MAX_CLIENT_ERROR_PAYLOAD_BYTES = 32_768
_TRUNCATION_SUFFIX = "...[truncated]"
_MAX_ERROR_ID_LEN = 64
_MAX_MESSAGE_LEN = 1000
_MAX_ERROR_TYPE_LEN = 200
_MAX_TRACEBACK_LEN = 8000
_MAX_URL_LEN = 1000
_MAX_META_STR_LEN = 128


def _truncate(value: str | None, max_len: int, *, mark_truncated: bool = False) -> str | None:
    if value is None or len(value) <= max_len:
        return value
    if mark_truncated and max_len > len(_TRUNCATION_SUFFIX):
        return value[: max_len - len(_TRUNCATION_SUFFIX)] + _TRUNCATION_SUFFIX
    return value[:max_len]


class ClientMeta(BaseModel):
    """Browser/PWA environment metadata attached to a client error report."""

    url: str | None = None
    app_version: str | None = None
    platform: str | None = None
    is_standalone_pwa: bool | None = None
    online: bool | None = None


class ClientErrorRequest(BaseModel):
    """Payload submitted by the frontend PWA for client-side errors."""

    error_id: str | None = None
    message: str
    error_type: str | None = None
    traceback: str | None = None
    request_id: str | None = None
    client_meta: ClientMeta | None = None

    @field_validator("message")
    @classmethod
    def validate_non_empty_message(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("message must not be empty")
        return stripped


class ClientErrorAcceptedResponse(BaseModel):
    """Acknowledgement returned when a client error is accepted into the log stream."""

    status: str
    error_id: str


def _ensure_within_payload_limit(byte_size: int) -> None:
    if byte_size > MAX_CLIENT_ERROR_PAYLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Client error payload exceeds size limit",
        )


async def _parse_bounded_client_error(request: Request) -> ClientErrorRequest:
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            _ensure_within_payload_limit(int(content_length))
        except ValueError:
            pass

    raw_body = await request.body()
    _ensure_within_payload_limit(len(raw_body))

    try:
        return ClientErrorRequest.model_validate_json(raw_body)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=exc.errors(),
        ) from exc


@client_errors_router.post(
    "",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ClientErrorAcceptedResponse,
)
async def ingest_client_error(
    request: Request,
    member_id: Annotated[int | None, Depends(get_optional_member_id)],
) -> ClientErrorAcceptedResponse:
    """Validate and record a frontend/PWA client error into the structured JSONL log stream."""
    payload = await _parse_bounded_client_error(request)

    raw_error_id = (payload.error_id or "").strip() or f"err-{uuid.uuid4().hex[:12]}"
    error_id = raw_error_id[:_MAX_ERROR_ID_LEN]
    req_id = (
        resolve_request_id(payload.request_id)
        if payload.request_id
        else getattr(request.state, "request_id", None)
    )
    message = _truncate(payload.message, _MAX_MESSAGE_LEN, mark_truncated=True) or ""
    error_type = _truncate(payload.error_type, _MAX_ERROR_TYPE_LEN)
    tb_text = _truncate(payload.traceback, _MAX_TRACEBACK_LEN, mark_truncated=True)

    meta_dict: dict[str, object] | None = None
    if payload.client_meta is not None:
        meta_dict = payload.client_meta.model_dump(exclude_none=True)
        if isinstance(meta_dict.get("url"), str):
            meta_dict["url"] = _truncate(meta_dict["url"], _MAX_URL_LEN)
        for key in ("app_version", "platform"):
            if isinstance(meta_dict.get(key), str):
                meta_dict[key] = _truncate(meta_dict[key], _MAX_META_STR_LEN)

    emit_structured_log(
        level="ERROR",
        source="frontend",
        message=message,
        request_id=req_id,
        error_id=error_id,
        member_id=member_id,
        error_type=error_type,
        traceback=tb_text,
        client_meta=meta_dict,
    )
    return ClientErrorAcceptedResponse(status="accepted", error_id=error_id)
