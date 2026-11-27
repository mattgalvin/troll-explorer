"""Short-lived sign-in state and rate limiting, held in memory by the single process."""

import secrets
import threading
import time
from collections import OrderedDict, deque
from dataclasses import dataclass, field

ATTEMPT_SECONDS = 600


@dataclass(frozen=True)
class LoginAttempt:
    state: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    nonce: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    verifier: str = field(default_factory=lambda: secrets.token_urlsafe(64))
    expires: float = field(default_factory=lambda: time.monotonic() + ATTEMPT_SECONDS)


class LoginAttempts:
    """Sign-ins in progress, keyed by a random ID kept in the browser's cookie."""

    def __init__(self, capacity: int = 200) -> None:
        self._attempts: OrderedDict[str, LoginAttempt] = OrderedDict()
        self._capacity = capacity
        self._lock = threading.Lock()

    def start(self) -> tuple[str, LoginAttempt]:
        key, attempt = secrets.token_urlsafe(32), LoginAttempt()
        with self._lock:
            self._attempts[key] = attempt
            while len(self._attempts) > self._capacity:
                self._attempts.popitem(last=False)
        return key, attempt

    def take(self, key: str) -> LoginAttempt | None:
        """Return an attempt once; it cannot be replayed."""
        with self._lock:
            attempt = self._attempts.pop(key, None)
        if attempt is None or attempt.expires < time.monotonic():
            return None
        return attempt


class RateLimiter:
    """Allow `limit` calls per `window` seconds for each client."""

    def __init__(self, limit: int, window: float) -> None:
        self._limit = limit
        self._window = window
        self._calls: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, client: str) -> bool:
        now = time.monotonic()
        with self._lock:
            # Drop idle clients so the table cannot grow without bound
            for key in [k for k, v in self._calls.items() if v[-1] <= now - self._window]:
                del self._calls[key]
            calls = self._calls.setdefault(client, deque())
            while calls and calls[0] <= now - self._window:
                calls.popleft()
            if len(calls) >= self._limit:
                return False
            calls.append(now)
            return True
