"""Health check and the settings the front end needs."""

import logging

from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

router = APIRouter(prefix="/api", tags=["system"])
logger = logging.getLogger(__name__)


class Health(BaseModel):
    status: str
    database: str


class PublicConfig(BaseModel):
    map_tile_url: str
    map_attribution: str


@router.get("/health", responses={503: {"model": Health}})
def health(request: Request, response: Response) -> Health:
    try:
        with request.app.state.engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logger.exception("Database health check failed")
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return Health(status="error", database="unavailable")
    return Health(status="ok", database="ok")


@router.get("/config")
def public_config(request: Request) -> PublicConfig:
    settings = request.app.state.settings
    return PublicConfig(
        map_tile_url=settings.map_tile_url, map_attribution=settings.map_attribution
    )
