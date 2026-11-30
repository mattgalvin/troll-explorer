"""Listing, changing and deleting visits and their photos. Owner only."""

import asyncio
import logging
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth.sessions import CurrentSession, Database
from app.db import utc_now
from app.lightroom.library import Library
from app.lightroom.routes import LibraryDep
from app.public import views as public_views
from app.public.schemas import Preview
from app.trolls.models import Troll
from app.trolls.schemas import (
    AlbumChoice,
    PhotoSelection,
    VisitFields,
    VisitList,
    VisitPage,
    VisitSummary,
)
from app.visits import service
from app.visits.models import DRAFT, PUBLISHED, Photo, Visit

router = APIRouter(tags=["visits"])
logger = logging.getLogger(__name__)


def find_visit(db: Session, user_id: int, public_id: str) -> Visit:
    visit = db.scalar(
        select(Visit)
        .where(Visit.public_id == public_id, Visit.user_id == user_id)
        .options(selectinload(Visit.photos))
        .execution_options(populate_existing=True)
    )
    if visit is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Visit not found")
    return visit


def _page(db: Session, visit: Visit) -> VisitPage:
    troll = db.get_one(Troll, visit.troll_id)
    return VisitPage(
        **service.visit_detail(visit).model_dump(),
        troll_id=troll.id,
        troll_name=troll.name,
        troll_latitude=troll.latitude,
        troll_longitude=troll.longitude,
    )


@router.get("/api/visits")
def list_visits(
    session: CurrentSession,
    db: Database,
    sort: Literal["order", "newest", "oldest"] = "order",
    country: str | None = None,
    state: Literal["draft", "published"] | None = None,
) -> VisitList:
    rows = db.execute(
        select(Visit, Troll)
        .join(Troll, Visit.troll_id == Troll.id)
        .where(Visit.user_id == session.user_id)
        .options(selectinload(Visit.photos))
    ).all()
    # Countries are typed by hand, so differences in case are ignored
    countries: dict[str, str] = {}
    for _, troll in rows:
        if troll.country:
            countries.setdefault(troll.country.casefold(), troll.country)
    chosen = [
        (visit, troll)
        for visit, troll in rows
        if (country is None or (troll.country or "").casefold() == country.casefold())
        and (state is None or visit.state == state)
    ]
    chosen.sort(key=lambda row: (row[0].visit_date, row[0].id), reverse=sort != "oldest")
    if sort == "order":  # a troll's own visits stay newest first
        chosen.sort(key=lambda row: (row[1].position, row[1].id))
    return VisitList(
        countries=sorted(countries.values(), key=str.casefold),
        visits=[
            VisitSummary(
                id=visit.public_id,
                troll_id=troll.id,
                troll_name=troll.name,
                country=troll.country,
                visit_date=visit.visit_date,
                title=visit.title,
                state=visit.state,
                cover=service.cover(visit),
                photo_count=len(visit.photos),
            )
            for visit, troll in chosen
        ],
    )


@router.get("/api/visits/{visit_id}")
def read_visit(visit_id: str, session: CurrentSession, db: Database) -> VisitPage:
    return _page(db, find_visit(db, session.user_id, visit_id))


@router.patch("/api/visits/{visit_id}")
def update_visit(
    visit_id: str, change: VisitFields, session: CurrentSession, db: Database
) -> VisitPage:
    visit = find_visit(db, session.user_id, visit_id)
    for name, value in change.model_dump().items():
        setattr(visit, name, value)
    db.commit()
    return _page(db, visit)


@router.delete("/api/visits/{visit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_visit(
    visit_id: str, request: Request, session: CurrentSession, db: Database
) -> None:
    """Remove the visit and its photo references. The troll stays; Lightroom is untouched."""
    async with request.app.state.save_lock:
        db.delete(find_visit(db, session.user_id, visit_id))
        db.commit()
    logger.info("Visit deleted")


def _published_conflict(action: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, f"Unpublish this visit before {action}.")


@router.post("/api/visits/{visit_id}/publish")
async def publish(
    visit_id: str, request: Request, session: CurrentSession, db: Database
) -> VisitPage:
    async with request.app.state.save_lock:
        visit = find_visit(db, session.user_id, visit_id)
        if not visit.photos:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Add at least one photo before publishing."
            )
        if visit.state != PUBLISHED:
            visit.state = PUBLISHED
            visit.published_at = utc_now()
            db.commit()
    logger.info("Visit published")
    return _page(db, visit)


@router.post("/api/visits/{visit_id}/unpublish")
async def unpublish(
    visit_id: str, request: Request, session: CurrentSession, db: Database
) -> VisitPage:
    async with request.app.state.save_lock:
        visit = find_visit(db, session.user_id, visit_id)
        visit.state = DRAFT
        visit.published_at = None
        db.commit()
    logger.info("Visit unpublished")
    return _page(db, visit)


@router.get("/api/visits/{visit_id}/preview")
def preview(visit_id: str, session: CurrentSession, db: Database) -> Preview:
    """The visit exactly as the public will see it, plus where the owner can load its photos."""
    visit = find_visit(db, session.user_id, visit_id)
    return Preview(
        visit=public_views.visit_view(db.get_one(Troll, visit.troll_id), visit),
        state=visit.state,
        assets={p.public_id: p.asset_id for p in visit.photos},
    )


@router.put("/api/visits/{visit_id}/photos")
async def choose_photos(
    visit_id: str,
    selection: PhotoSelection,
    request: Request,
    session: CurrentSession,
    db: Database,
    library: LibraryDep,
) -> VisitPage:
    """Replace the selection. New photos must come from the visit's album; photos already on
    the visit may stay even if they have since left the album."""
    user_id = session.user_id
    async with request.app.state.save_lock:
        visit = find_visit(db, user_id, visit_id)
        if visit.state == PUBLISHED and not selection.photos:
            raise _published_conflict("removing all its photos")
        kept = {p.asset_id: p for p in visit.photos}
        added = [c.asset_id for c in selection.photos if c.asset_id not in kept]
        album_id = visit.album_id
        db.commit()  # release the connection while Lightroom is read

        catalog_id, available = "", {}
        if added:
            catalog_id, in_album = await library.all_photos_in_catalog(user_id, album_id)
            available = {p.photo.id: p for p in in_album}
            if any(asset_id not in available for asset_id in added):
                raise service.not_in_album()

        visit = find_visit(db, user_id, visit_id)
        kept = {p.asset_id: p for p in visit.photos}
        cover = selection.cover_asset_id or next((c.asset_id for c in selection.photos), None)
        photos: list[Photo] = []
        for position, choice in enumerate(selection.photos):
            photo = kept.get(choice.asset_id)
            if photo is None:
                photo = service.new_photo(available[choice.asset_id], catalog_id, position, False)
            photo.position = position
            photo.caption = choice.caption
            photo.is_cover = choice.asset_id == cover
            photos.append(photo)
        visit.photos = photos  # references left out are deleted
        db.commit()
    return _page(db, visit)


@router.put("/api/visits/{visit_id}/album", response_model=VisitPage)
async def change_album(
    visit_id: str,
    choice: AlbumChoice,
    request: Request,
    session: CurrentSession,
    db: Database,
    library: LibraryDep,
) -> VisitPage | JSONResponse:
    """Link the visit to another album, which clears its photos. The browser confirms first."""
    user_id = session.user_id
    find_visit(db, user_id, visit_id)
    db.commit()
    await library.album(user_id, choice.album_id)

    async with request.app.state.save_lock:
        visit = find_visit(db, user_id, visit_id)
        if choice.album_id != visit.album_id:
            if visit.state == PUBLISHED:
                raise _published_conflict("changing its album")
            if existing := service.albums_in_use(db, user_id).get(choice.album_id):
                return service.album_taken(existing)
            visit.album_id = choice.album_id
            visit.photos = []
            db.commit()
    return _page(db, visit)


async def _still_exists(library: Library, user_id: int, photo: Photo, catalog_id: str) -> bool:
    return photo.catalog_id == catalog_id and await library.asset_exists(user_id, photo.asset_id)


@router.post("/api/visits/{visit_id}/check-photos")
async def check_photos(
    visit_id: str, session: CurrentSession, db: Database, library: LibraryDep
) -> VisitPage:
    """Record which photos can still be found in Lightroom.

    Photos listed in the album are known to exist; any others are asked for one by one. A
    failure to reach Lightroom changes nothing.
    """
    user_id = session.user_id
    visit = find_visit(db, user_id, visit_id)
    photos, album_id = list(visit.photos), visit.album_id
    db.commit()

    catalog_id, in_album = await library.album_contents(user_id, album_id)
    listed = {p.photo.id for p in in_album}
    unlisted = [p for p in photos if p.asset_id not in listed or p.catalog_id != catalog_id]
    found = await asyncio.gather(
        *(_still_exists(library, user_id, p, catalog_id) for p in unlisted)
    )
    gone = {p.asset_id for p, exists in zip(unlisted, found, strict=True) if not exists}

    visit = find_visit(db, user_id, visit_id)
    for photo in visit.photos:
        photo.available = photo.asset_id not in gone
    db.commit()
    return _page(db, visit)
