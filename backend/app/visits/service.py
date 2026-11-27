"""Rules shared by the routes that create and change visits."""

import secrets

from fastapi import HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.lightroom.library import AlbumPhoto
from app.trolls.schemas import Cover, NewVisit, VisitDetail, VisitPhoto
from app.visits.models import DRAFT, Photo, Visit


def albums_in_use(db: Session, user_id: int) -> dict[str, int]:
    """Album ID to troll ID, for every album that has a visit."""
    rows = db.execute(select(Visit.album_id, Visit.troll_id).where(Visit.user_id == user_id))
    return {album: troll for album, troll in rows}


def album_taken(troll_id: int) -> JSONResponse:
    return JSONResponse(
        {
            "code": "album_in_use",
            "detail": "This album already belongs to a troll.",
            "troll_id": troll_id,
        },
        status_code=status.HTTP_409_CONFLICT,
    )


def not_in_album() -> HTTPException:
    return HTTPException(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        "A selected photo is no longer in the album. Reload the album and try again.",
    )


def new_photo(
    found: AlbumPhoto, catalog_id: str, position: int, is_cover: bool, caption: str | None = None
) -> Photo:
    """A reference built from what Lightroom says, never from the browser."""
    return Photo(
        public_id=secrets.token_urlsafe(12),
        catalog_id=catalog_id,
        asset_id=found.photo.id,
        caption=caption,
        position=position,
        is_cover=is_cover,
        captured_at=found.photo.captured_at,
        latitude=found.latitude,
        longitude=found.longitude,
        width=found.photo.width,
        height=found.photo.height,
    )


def new_visit(user_id: int, new: NewVisit, catalog_id: str, in_album: list[AlbumPhoto]) -> Visit:
    """A draft visit with the selected photos. The first selected is the default cover."""
    available = {p.photo.id: p for p in in_album}
    if any(photo_id not in available for photo_id in new.photo_ids):
        raise not_in_album()
    cover = new.cover_photo_id or next(iter(new.photo_ids), None)
    return Visit(
        user_id=user_id,
        public_id=secrets.token_urlsafe(12),
        album_id=new.album_id,
        visit_date=new.visit_date,
        title=new.title,
        story=new.story,
        state=DRAFT,
        photos=[
            new_photo(available[photo_id], catalog_id, position, photo_id == cover)
            for position, photo_id in enumerate(new.photo_ids)
        ],
    )


def cover(visit: Visit) -> Cover | None:
    """The visit's cover photo, unless it has gone from Lightroom."""
    for p in visit.photos:
        if p.is_cover and p.available:
            return Cover(asset_id=p.asset_id, width=p.width, height=p.height)
    return None


def visit_detail(visit: Visit) -> VisitDetail:
    return VisitDetail(
        id=visit.public_id,
        album_id=visit.album_id,
        visit_date=visit.visit_date,
        title=visit.title,
        story=visit.story,
        state=visit.state,
        photos=[
            VisitPhoto(
                id=p.public_id,
                asset_id=p.asset_id,
                is_cover=p.is_cover,
                captured_at=p.captured_at,
                caption=p.caption,
                available=p.available,
                width=p.width,
                height=p.height,
                latitude=p.latitude,
                longitude=p.longitude,
            )
            for p in visit.photos
        ],
    )
