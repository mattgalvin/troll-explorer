"""Failures the API reports to the browser. Messages are safe to show and to log."""


class LightroomError(Exception):
    status = 502
    code = "lightroom_unavailable"
    message = "Lightroom is not responding. Try again shortly."

    def __init__(self, detail: str = "", retry_after: int | None = None) -> None:
        super().__init__(detail or self.message)
        self.retry_after = retry_after


class Unavailable(LightroomError):
    pass


class NotConnected(LightroomError):
    status = 409
    code = "lightroom_not_connected"
    message = "Connect your Lightroom account first."


class Lapsed(LightroomError):
    status = 409
    code = "lightroom_lapsed"
    message = "Lightroom authorisation has lapsed. Reconnect your account."


class RateLimited(LightroomError):
    status = 429
    code = "lightroom_rate_limited"
    message = "Lightroom is limiting requests. Wait a moment and try again."


class NotFound(LightroomError):
    status = 404
    code = "lightroom_not_found"
    message = "That item is no longer available in Lightroom."
