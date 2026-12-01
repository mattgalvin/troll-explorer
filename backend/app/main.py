"""Application factory."""

import asyncio
import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response

from app.auth import routes as auth_routes
from app.auth.login import LoginAttempts, RateLimiter
from app.config import Settings, get_settings
from app.db import build_engine
from app.lightroom import routes as lightroom_routes
from app.lightroom.client import LightroomClient, build_http
from app.lightroom.connection import Connections
from app.lightroom.errors import LightroomError
from app.lightroom.library import Library
from app.logs import configure_logging
from app.public import routes as public_routes
from app.routes import system
from app.trolls import routes as troll_routes
from app.visits import routes as visit_routes

logger = logging.getLogger("app.request")

# Sent with every answer: no framing, no guessing of content types, no address passed on
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
}


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    engine = build_engine(settings.database_url)
    http = build_http(settings)
    connections = Connections(engine, settings, http)
    lightroom = LightroomClient(http, connections, settings.adobe_client_id)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await http.aclose()
        engine.dispose()

    app = FastAPI(
        title="Troll Explorer",
        lifespan=lifespan,
        docs_url="/api/docs" if settings.api_docs else None,
        openapi_url="/api/openapi.json",
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.connections = connections
    app.state.library = Library(lightroom, connections)
    app.state.adobe_attempts = LoginAttempts()
    app.state.save_lock = asyncio.Lock()
    app.state.public_limiter = RateLimiter(settings.public_requests_per_minute, 60)
    app.state.public_image_limiter = RateLimiter(settings.public_images_per_minute, 60)
    app.state.public_images = public_routes.ImageQueue()
    app.state.login_attempts = LoginAttempts()
    app.state.sign_in_limiter = RateLimiter(settings.sign_in_attempts_per_minute, 60)

    @app.middleware("http")
    async def log_request(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        started = time.perf_counter()
        response = await call_next(request)
        response.headers.update(SECURITY_HEADERS)
        # Nothing is kept by the browser unless a route says it may be
        response.headers.setdefault("Cache-Control", "no-store")
        logger.info(
            "request",
            extra={
                "method": request.method,
                # The route pattern keeps Lightroom identifiers out of the log; never the query
                "path": getattr(request.scope.get("route"), "path", request.url.path),
                "status": response.status_code,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        return response

    app.include_router(system.router)
    app.include_router(auth_routes.router)
    app.include_router(lightroom_routes.router)
    app.include_router(troll_routes.router)
    app.include_router(visit_routes.router)
    app.include_router(public_routes.router)
    app.add_exception_handler(LightroomError, lightroom_routes.lightroom_error)
    return app
