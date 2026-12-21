import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Annotated, Protocol
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import Depends, HTTPException, status

from app.config import Settings, get_settings_from_app

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
OAUTH_STATE_TTL_SECONDS = 600


@dataclass(frozen=True)
class GoogleUserInfo:
    """Verified identity returned by Google OAuth userinfo endpoint."""

    email: str
    email_verified: bool
    name: str | None = None


class GoogleOAuthClient(Protocol):
    """Boundary interface for exchanging an OAuth authorization code for user info."""

    def exchange_code_for_userinfo(
        self,
        *,
        code: str,
        code_verifier: str,
        redirect_uri: str,
    ) -> GoogleUserInfo: ...


class HttpxGoogleOAuthClient:
    """Production Google OAuth 2.0 HTTP client using httpx."""

    def __init__(self, client_id: str, client_secret: str) -> None:
        self._client_id = client_id
        self._client_secret = client_secret

    def exchange_code_for_userinfo(
        self,
        *,
        code: str,
        code_verifier: str,
        redirect_uri: str,
    ) -> GoogleUserInfo:
        if not self._client_id or not self._client_secret:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Google OAuth is not configured",
            )

        with httpx.Client(timeout=10.0) as http:
            token_res = http.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": self._client_id,
                    "client_secret": self._client_secret,
                    "redirect_uri": redirect_uri,
                    "code_verifier": code_verifier,
                    "grant_type": "authorization_code",
                },
            )
            if token_res.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Failed to exchange Google OAuth code",
                )
            access_token = token_res.json().get("access_token")
            if not access_token:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Missing access token from Google",
                )

            userinfo_res = http.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if userinfo_res.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Failed to fetch Google userinfo",
                )
            payload = userinfo_res.json()
            return GoogleUserInfo(
                email=str(payload.get("email", "")),
                email_verified=bool(payload.get("email_verified", False)),
                name=payload.get("name"),
            )


def get_google_oauth_client(
    settings: Annotated[Settings, Depends(get_settings_from_app)],
) -> GoogleOAuthClient:
    """FastAPI dependency providing the Google OAuth HTTP client."""
    return HttpxGoogleOAuthClient(
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
    )


def generate_pkce_pair() -> tuple[str, str]:
    """Generate (code_verifier, S256 code_challenge) for PKCE."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def build_google_auth_url(
    *,
    client_id: str,
    redirect_uri: str,
    state: str,
    code_challenge: str,
) -> str:
    """Construct the Google OAuth 2.0 authorization redirect URL."""
    query = urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    return f"{GOOGLE_AUTH_URL}?{query}"


def sanitize_next_path(next_url: str | None) -> str:
    """Allow only safe internal relative paths (/ or /oauth/authorize?...); block open redirects."""
    if not next_url:
        return "/"
    if "\\" in next_url or any(ord(ch) < 0x20 or ord(ch) == 0x7F for ch in next_url):
        return "/"
    if not next_url.startswith("/") or next_url.startswith("//"):
        return "/"
    parsed = urlsplit(next_url)
    if parsed.scheme or parsed.netloc:
        return "/"
    if parsed.path not in ("/", "/oauth/authorize"):
        return "/"
    return next_url


def sign_signed_payload(payload_data: dict[str, object], secret: str, ttl_seconds: int) -> str:
    """Serialize, attach expiry, and HMAC-SHA256 sign a JSON payload."""
    body = {**payload_data, "exp": int(time.time()) + ttl_seconds}
    payload = json.dumps(body, separators=(",", ":")).encode("utf-8")
    encoded = base64.urlsafe_b64encode(payload).decode("ascii")
    sig = hmac.new(secret.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{encoded}.{sig}"


def verify_signed_payload(token: str, secret: str) -> dict[str, object] | None:
    """Verify HMAC-SHA256 signature and expiry of a signed JSON payload token."""
    try:
        encoded, sig = token.split(".", 1)
    except ValueError:
        return None
    expected_sig = hmac.new(
        secret.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(encoded.encode("ascii")).decode("utf-8"))
    except (ValueError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict) or int(data.get("exp", 0)) < int(time.time()):
        return None
    return data


def sign_oauth_state(
    state: str,
    code_verifier: str,
    secret: str,
    next_path: str = "/",
) -> str:
    """Serialize and HMAC-sign OAuth state, PKCE code_verifier, and safe next path."""
    return sign_signed_payload(
        {
            "state": state,
            "code_verifier": code_verifier,
            "next": sanitize_next_path(next_path),
        },
        secret=secret,
        ttl_seconds=OAUTH_STATE_TTL_SECONDS,
    )


def verify_oauth_state_payload(token: str, expected_state: str, secret: str) -> tuple[str, str] | None:
    """Verify HMAC signature, expiry, and state match; return (code_verifier, next_path) or None."""
    data = verify_signed_payload(token, secret=secret)
    if data is None:
        return None
    if not hmac.compare_digest(str(data.get("state", "")), expected_state):
        return None
    verifier = data.get("code_verifier")
    if not verifier:
        return None
    raw_next = data.get("next")
    return str(verifier), sanitize_next_path(str(raw_next) if raw_next is not None else None)


def verify_oauth_state(token: str, expected_state: str, secret: str) -> str | None:
    """Verify HMAC signature, expiry, and state match; return code_verifier or None."""
    result = verify_oauth_state_payload(token, expected_state, secret)
    return result[0] if result is not None else None
