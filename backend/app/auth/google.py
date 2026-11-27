"""Google sign-in with OpenID Connect: authorization code flow with PKCE."""

import base64
import hashlib
import secrets
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx
from joserfc import jwt
from joserfc.errors import JoseError
from joserfc.jwk import KeySet

from app.config import Settings

AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = ["https://accounts.google.com", "accounts.google.com"]
TIMEOUT = 15


class SignInError(Exception):
    """Google's answer could not be obtained or trusted. The message is safe to log."""


@dataclass(frozen=True)
class Identity:
    subject: str
    email: str
    email_verified: bool


def authorization_url(settings: Settings, state: str, nonce: str, verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    query = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_redirect_uri,
        "response_type": "code",
        "scope": "openid email",
        "state": state,
        "nonce": nonce,
        "code_challenge": base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii"),
        "code_challenge_method": "S256",
        "prompt": "select_account",
    }
    return f"{AUTHORIZATION_URL}?{urlencode(query)}"


async def fetch_identity(settings: Settings, code: str, nonce: str, verifier: str) -> Identity:
    """Exchange the code, then verify the signature and claims of the ID token."""
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            token_response = await client.post(
                TOKEN_URL,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "code_verifier": verifier,
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret.get_secret_value(),
                    "redirect_uri": settings.google_redirect_uri,
                },
            )
            token_response.raise_for_status()
            keys_response = await client.get(KEYS_URL)
            keys_response.raise_for_status()
        id_token = token_response.json()["id_token"]
        token = jwt.decode(
            id_token, KeySet.import_key_set(keys_response.json()), algorithms=["RS256"]
        )
        jwt.JWTClaimsRegistry(
            leeway=60,
            iss={"essential": True, "values": ISSUERS},
            aud={"essential": True, "value": settings.google_client_id},
            exp={"essential": True},
            sub={"essential": True},
            email={"essential": True},
        ).validate(token.claims)
    except httpx.HTTPError as error:
        raise SignInError(f"Request to Google failed: {type(error).__name__}") from error
    except (JoseError, KeyError, TypeError, ValueError) as error:
        raise SignInError(f"Google's response was rejected: {type(error).__name__}") from error

    claims = token.claims
    if not secrets.compare_digest(str(claims.get("nonce", "")).encode(), nonce.encode()):
        raise SignInError("Google's response was rejected: nonce mismatch")
    return Identity(
        subject=str(claims["sub"]),
        email=str(claims["email"]),
        email_verified=claims.get("email_verified") is True,
    )
