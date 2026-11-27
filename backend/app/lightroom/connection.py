"""The stored Adobe connection: encrypted tokens, refreshed when needed."""

import asyncio
import logging
from datetime import timedelta

import httpx
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import Engine, delete, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import utc_now
from app.lightroom import oauth
from app.lightroom.errors import Lapsed, NotConnected
from app.lightroom.models import CONNECTED, LAPSED, AdobeConnection

REFRESH_MARGIN = timedelta(seconds=60)
logger = logging.getLogger(__name__)


class Connections:
    """One lock serialises every change, so parallel requests share a single refresh.

    The database calls are quick local SQLite work, made directly from async code.
    """

    def __init__(self, engine: Engine, settings: Settings, http: httpx.AsyncClient) -> None:
        self._engine = engine
        self._settings = settings
        self._http = http
        self._lock = asyncio.Lock()

    def cipher(self) -> Fernet:
        return Fernet(self._settings.token_encryption_key.get_secret_value())

    def _find(self, db: Session, user_id: int) -> AdobeConnection | None:
        return db.scalar(select(AdobeConnection).where(AdobeConnection.user_id == user_id))

    def status(self, user_id: int) -> str:
        with Session(self._engine) as db:
            found = self._find(db, user_id)
            return found.status if found else "disconnected"

    async def connect(self, user_id: int, code: str) -> None:
        tokens = await oauth.request_tokens(
            self._http,
            self._settings,
            {
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": self._settings.adobe_redirect_uri,
            },
        )
        if not tokens.refresh_token:
            raise Lapsed("Adobe did not issue a refresh token")
        async with self._lock:
            with Session(self._engine) as db:
                row = self._find(db, user_id) or AdobeConnection(user_id=user_id)
                self._store(row, tokens)
                row.catalog_id = None  # it may be a different Adobe account
                db.add(row)
                db.commit()

    async def disconnect(self, user_id: int) -> None:
        async with self._lock:
            with Session(self._engine) as db:
                db.execute(delete(AdobeConnection).where(AdobeConnection.user_id == user_id))
                db.commit()

    async def access_token(self, user_id: int, rejected: str | None = None) -> str:
        """A usable access token. Pass `rejected` to replace one Adobe has just refused."""
        async with self._lock:
            with Session(self._engine) as db:
                row = self._find(db, user_id)
                if row is None:
                    raise NotConnected()
                if row.status != CONNECTED:
                    raise Lapsed()
                try:
                    current = self._decrypt(row.access_token_enc)
                    refresh = self._decrypt(row.refresh_token_enc)
                except InvalidToken:
                    self._lapse(db, row, "stored tokens cannot be decrypted")
                    raise Lapsed() from None
                fresh = row.access_expires_at - REFRESH_MARGIN > utc_now()
                if fresh and current != rejected:
                    return current
                try:
                    tokens = await oauth.request_tokens(
                        self._http,
                        self._settings,
                        {"grant_type": "refresh_token", "refresh_token": refresh},
                    )
                except Lapsed as error:
                    self._lapse(db, row, str(error))
                    raise
                self._store(row, tokens)
                db.commit()
                return tokens.access_token

    async def mark_lapsed(self, user_id: int) -> None:
        async with self._lock:
            with Session(self._engine) as db:
                if row := self._find(db, user_id):
                    self._lapse(db, row, "Adobe rejected a new access token")

    def catalog_id(self, user_id: int) -> str | None:
        with Session(self._engine) as db:
            row = self._find(db, user_id)
            return row.catalog_id if row else None

    def save_catalog_id(self, user_id: int, catalog_id: str) -> None:
        with Session(self._engine) as db:
            if row := self._find(db, user_id):
                row.catalog_id = catalog_id
                db.commit()

    def _lapse(self, db: Session, row: AdobeConnection, reason: str) -> None:
        logger.warning("Lightroom connection lapsed: %s", reason)
        row.status = LAPSED
        db.commit()

    def _store(self, row: AdobeConnection, tokens: oauth.Tokens) -> None:
        cipher = self.cipher()
        row.access_token_enc = cipher.encrypt(tokens.access_token.encode()).decode()
        if tokens.refresh_token:  # otherwise the previous one stays valid
            row.refresh_token_enc = cipher.encrypt(tokens.refresh_token.encode()).decode()
        row.access_expires_at = tokens.expires_at
        row.status = CONNECTED

    def _decrypt(self, value: str) -> str:
        return self.cipher().decrypt(value.encode()).decode()
