import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Annotated, Protocol
from urllib.parse import urlencode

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


def sign_oauth_state(state: str, code_verifier: str, secret: str) -> str:
    """Serialize and HMAC-sign OAuth state + PKCE code_verifier for cookie storage."""
    payload = json.dumps(
        {"state": state, "code_verifier": code_verifier, "exp": int(time.time()) + OAUTH_STATE_TTL_SECONDS},
        separators=(",", ":"),
    ).encode("utf-8")
    encoded = base64.urlsafe_b64encode(payload).decode("ascii")
    sig = hmac.new(secret.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{encoded}.{sig}"


def verify_oauth_state(token: str, expected_state: str, secret: str) -> str | None:
    """Verify HMAC signature, expiry, and state match; return code_verifier or None."""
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
    if int(data.get("exp", 0)) < int(time.time()):
        return None
    if not hmac.compare_digest(str(data.get("state", "")), expected_state):
        return None
    verifier = data.get("code_verifier")
    return str(verifier) if verifier else None
