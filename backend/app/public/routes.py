"""Signed-out access. Every query here is limited to published visits."""

import asyncio
import logging
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import Row, Select, select
from sqlalchemy.orm import Session, selectinload

from app.auth.models import User
from app.db import get_db
from app.lightroom.errors import LightroomError, NotFound
from app.lightroom.library import Size
from app.lightroom.routes import IMAGE_CACHE_SECONDS, LibraryDep
from app.public import views
from app.public.schemas import Gallery, GalleryEntry, MapEntry, Option, PublicVisit
from app.trolls.models import Troll
from app.visits.models import PUBLISHED, Photo, Visit

PAGE_SIZE = 24
logger = logging.getLogger(__name__)

Database = Annotated[Session, Depends(get_db)]


class ImageQueue:
    """Keeps public traffic to part of the Lightroom capacity, so the owner is not starved."""

    def __init__(self, at_once: int = 2, waiting: int = 100) -> None:
        self._slots = asyncio.Semaphore(at_once)
        self._limit = at_once + waiting
        self._held = 0

    @asynccontextmanager
    async def slot(self) -> AsyncIterator[None]:
        if self._held >= self._limit:
            raise _unavailable(status.HTTP_503_SERVICE_UNAVAILABLE)
        self._held += 1
        try:
            async with self._slots:
                yield
        finally:
            self._held -= 1


def _limit(request: Request, limiter: str) -> None:
    client = request.client.host if request.client else "unknown"
    if not getattr(request.app.state, limiter).allow(client):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many requests. Wait a minute and try again.",
            headers={"Retry-After": "60"},
        )


def limit_data(request: Request, response: Response) -> None:
    _limit(request, "public_limiter")
    # Unpublishing must take effect at once
    response.headers["Cache-Control"] = "no-store"


def limit_images(request: Request) -> None:
    _limit(request, "public_image_limiter")


router = APIRouter(prefix="/api/public", tags=["public"])


def _published() -> Select[Visit, Troll]:
    return (
        select(Visit, Troll)
        .join(Troll, Visit.troll_id == Troll.id)
        .where(Visit.state == PUBLISHED)
        .options(selectinload(Visit.photos))
        .order_by(Visit.visit_date.desc(), Visit.id.desc())
    )


def _matching(
    rows: Sequence[Row[Visit, Troll]], country: str | None, troll: str | None
) -> list[Row[Visit, Troll]]:
    return [
        row
        for row in rows
        if (country is None or (row[1].country or "").casefold() == country.casefold())
        and (troll is None or row[1].public_id == troll)
    ]


@router.get("/visits", dependencies=[Depends(limit_data)])
def gallery(
    db: Database,
    country: str | None = None,
    troll: str | None = None,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
) -> Gallery:
    # Filtering in Python is ample for the hundreds of visits expected
    rows = db.execute(_published()).all()
    countries: dict[str, str] = {}
    trolls: dict[str, str] = {}
    for _, found in rows:
        trolls[found.public_id] = found.name
        if found.country:
            countries.setdefault(found.country.casefold(), found.country)
    chosen = _matching(rows, country, troll)
    pages = max(1, -(-len(chosen) // PAGE_SIZE))
    page = min(page, pages)
    return Gallery(
        visits=[
            GalleryEntry(
                id=visit.public_id,
                visit_date=visit.visit_date,
                title=visit.title,
                troll_name=found.name,
                country=found.country,
                region=found.region,
                cover=views.cover_view(visit),
            )
            for visit, found in chosen[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]
        ],
        total=len(chosen),
        page=page,
        pages=pages,
        countries=sorted(countries.values(), key=str.casefold),
        trolls=sorted(
            (Option(id=key, name=name) for key, name in trolls.items()),
            key=lambda option: option.name.casefold(),
        ),
    )


@router.get("/visits/{visit_id}", dependencies=[Depends(limit_data)])
def read_visit(visit_id: str, db: Database) -> PublicVisit:
    row = db.execute(_published().where(Visit.public_id == visit_id)).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Visit not found")
    visit, troll = row
    return views.visit_view(troll, visit, db.get_one(User, visit.user_id))


@router.get("/map", dependencies=[Depends(limit_data)])
def public_map(db: Database) -> list[MapEntry]:
    """Trolls with at least one published visit."""
    found: dict[int, MapEntry] = {}
    for visit, troll in db.execute(_published()).all():  # newest first
        found.setdefault(
            troll.id,
            MapEntry(
                id=troll.public_id,
                name=troll.name,
                latitude=troll.latitude,
                longitude=troll.longitude,
                visit_id=visit.public_id,
                visit_date=visit.visit_date,
                cover=views.cover_view(visit),
            ),
        )
    return sorted(found.values(), key=lambda entry: entry.name.casefold())


def _unavailable(code: int = status.HTTP_404_NOT_FOUND) -> HTTPException:
    # Says nothing about why: visitors learn nothing about the owner's Lightroom account
    return HTTPException(code, "Image unavailable", headers={"Cache-Control": "no-store"})


def _published_photo(db: Session, photo_id: str) -> tuple[int, str, str] | None:
    """Owner, catalog and asset for a photo that is on a published visit right now."""
    row = db.execute(
        select(Visit.user_id, Photo.catalog_id, Photo.asset_id)
        .join(Visit, Photo.visit_id == Visit.id)
        .where(Photo.public_id == photo_id, Visit.state == PUBLISHED)
    ).first()
    db.commit()  # release the connection while Lightroom is read
    return (row[0], row[1], row[2]) if row else None


@router.get(
    "/images/{photo_id}/{size}",
    response_class=Response,
    dependencies=[Depends(limit_images)],
)
async def public_image(
    photo_id: str, size: Size, request: Request, db: Database, library: LibraryDep
) -> Response:
    if _published_photo(db, photo_id) is None:
        raise _unavailable()
    async with request.app.state.public_images.slot():
        # Looked up again: the visit may have been unpublished while this request waited
        found = _published_photo(db, photo_id)
        if found is None:
            raise _unavailable()
        user_id, catalog_id, asset_id = found
        try:
            if catalog_id != await library.catalog_id(user_id):
                raise _unavailable()
            data = await library.image(user_id, asset_id, size)
        except NotFound:
            raise _unavailable() from None
        except LightroomError as error:
            logger.warning("Public image unavailable: %s", error.code)
            raise _unavailable(status.HTTP_503_SERVICE_UNAVAILABLE) from None
    if _published_photo(db, photo_id) is None:
        raise _unavailable()
    return Response(
        data,
        media_type="image/jpeg",
        headers={
            "Cache-Control": f"private, max-age={IMAGE_CACHE_SECONDS}",
            "X-Content-Type-Options": "nosniff",
        },
    )
