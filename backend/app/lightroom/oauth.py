"""Adobe OAuth 2.0 authorization code flow."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from urllib.parse import urlencode

import httpx

from app.config import Settings
from app.db import utc_now
from app.lightroom.errors import Lapsed, Unavailable

AUTHORIZATION_URL = "https://ims-na1.adobelogin.com/ims/authorize/v2"
TOKEN_URL = "https://ims-na1.adobelogin.com/ims/token/v3"
SCOPE = "offline_access,AdobeID,lr_partner_rendition_apis,openid,lr_partner_apis"


@dataclass(frozen=True)
class Tokens:
    access_token: str
    refresh_token: str | None
    expires_at: datetime


def authorization_url(settings: Settings, state: str) -> str:
    query = {
        "client_id": settings.adobe_client_id,
        "redirect_uri": settings.adobe_redirect_uri,
        "response_type": "code",
        "scope": SCOPE,
        "state": state,
    }
    return f"{AUTHORIZATION_URL}?{urlencode(query)}"


async def request_tokens(
    http: httpx.AsyncClient, settings: Settings, grant: dict[str, str]
) -> Tokens:
    """Raises Lapsed if Adobe rejects the grant, Unavailable for anything that may pass."""
    secret = settings.adobe_client_secret.get_secret_value()
    try:
        response = await http.post(
            TOKEN_URL,
            data=grant,
            headers={"x-api-key": settings.adobe_client_id},
            auth=(settings.adobe_client_id, secret),
        )
    except httpx.HTTPError as error:
        raise Unavailable(f"Token request failed: {type(error).__name__}") from error

    try:
        body = response.json()
    except ValueError:
        body = {}
    if response.status_code in (400, 401) and body.get("error") != "invalid_client":
        raise Lapsed(f"Adobe rejected the grant with HTTP {response.status_code}")
    if not response.is_success:
        raise Unavailable(f"Token request failed with HTTP {response.status_code}")
    try:
        lifetime = float(body.get("expires_in", 3600))
        if lifetime > 10_000_000:  # Adobe reports milliseconds on some flows
            lifetime /= 1000
        return Tokens(
            access_token=str(body["access_token"]),
            refresh_token=body.get("refresh_token"),
            expires_at=utc_now() + timedelta(seconds=lifetime),
        )
    except (KeyError, TypeError, ValueError) as error:
        raise Unavailable("Adobe sent an unreadable token response") from error
