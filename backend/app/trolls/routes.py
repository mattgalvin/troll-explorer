"""Adding trolls from albums, and reading them. Owner only."""

import logging
import secrets

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.sessions import CurrentSession, Database
from app.lightroom.routes import LibraryDep
from app.trolls import rules
from app.trolls.models import Troll
from app.trolls.schemas import (
    AlbumSummary,
    Duplicate,
    DuplicateQuery,
    NewTroll,
    TrollDetail,
    VisitDetail,
    VisitPhoto,
)
from app.visits.models import DRAFT, Photo, Visit

router = APIRouter(tags=["trolls"])
logger = logging.getLogger(__name__)


def albums_in_use(db: Session, user_id: int) -> dict[str, int]:
    """Album ID to troll ID, for every album that has a visit."""
    rows = db.execute(select(Visit.album_id, Visit.troll_id).where(Visit.user_id == user_id))
    return {album: troll for album, troll in rows}


def _detail(troll: Troll) -> TrollDetail:
    return TrollDetail.model_validate(
        {
            **{
                field: getattr(troll, field)
                for field in TrollDetail.model_fields
                if field != "visits"
            },
            "visits": [
                VisitDetail(
                    id=visit.public_id,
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
                        )
                        for p in visit.photos
                    ],
                )
                for visit in troll.visits
            ],
        }
    )


@router.get("/api/trolls/used-albums")
def used_albums(session: CurrentSession, db: Database) -> dict[str, int]:
    return albums_in_use(db, session.user_id)


@router.get("/api/lightroom/albums/{album_id}/summary")
async def album_summary(
    session: CurrentSession, db: Database, library: LibraryDep, album_id: str
) -> AlbumSummary:
    album = await library.album(session.user_id, album_id)
    photos = await library.all_photos(session.user_id, album_id)
    location = rules.median_location(photos)
    return AlbumSummary(
        id=album.id,
        name=album.name,
        visit_date=rules.earliest_date(photos),
        latitude=location[0] if location else None,
        longitude=location[1] if location else None,
        photos=[p.photo for p in photos],
        troll_id=albums_in_use(db, session.user_id).get(album_id),
    )


@router.post("/api/trolls/duplicate-check")
def duplicate_check(
    query: DuplicateQuery, session: CurrentSession, db: Database
) -> list[Duplicate]:
    found = []
    for troll in db.scalars(select(Troll).where(Troll.user_id == session.user_id)):
        match = rules.compare(
            query.name,
            (query.latitude, query.longitude),
            troll.name,
            (troll.latitude, troll.longitude),
        )
        if match:
            found.append(Duplicate(id=troll.id, name=troll.name, **vars(match)))
    return sorted(found, key=lambda d: d.distance_metres)


@router.post(
    "/api/trolls/with-visit",
    status_code=status.HTTP_201_CREATED,
    response_model=TrollDetail,
)
async def add_troll(
    new: NewTroll, request: Request, session: CurrentSession, db: Database, library: LibraryDep
) -> TrollDetail | JSONResponse:
    """Create the troll, its draft visit and the photo references, or nothing at all."""
    user_id = session.user_id
    await library.album(user_id, new.album_id)
    # Photo details come from Lightroom, never from the browser
    catalog_id, in_album = await library.all_photos_in_catalog(user_id, new.album_id)
    available = {p.photo.id: p for p in in_album}
    if any(photo_id not in available for photo_id in new.photo_ids):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "A selected photo is no longer in the album. Reload the album and try again.",
        )
    cover = new.cover_photo_id or next(iter(new.photo_ids), None)

    # Held from the check to the commit, so one album cannot be saved twice at once
    async with request.app.state.save_lock:
        if existing := albums_in_use(db, user_id).get(new.album_id):
            return JSONResponse(
                {
                    "code": "album_in_use",
                    "detail": "This album already belongs to a troll.",
                    "troll_id": existing,
                },
                status_code=status.HTTP_409_CONFLICT,
            )
        visit = Visit(
            user_id=user_id,
            public_id=secrets.token_urlsafe(12),
            album_id=new.album_id,
            visit_date=new.visit_date,
            title=new.title,
            story=new.story,
            state=DRAFT,
            photos=[
                Photo(
                    public_id=secrets.token_urlsafe(12),
                    catalog_id=catalog_id,
                    asset_id=photo_id,
                    position=position,
                    is_cover=photo_id == cover,
                    captured_at=available[photo_id].photo.captured_at,
                    latitude=available[photo_id].latitude,
                    longitude=available[photo_id].longitude,
                    width=available[photo_id].photo.width,
                    height=available[photo_id].photo.height,
                )
                for position, photo_id in enumerate(new.photo_ids)
            ],
        )
        troll = Troll(
            user_id=user_id,
            visits=[visit],
            **new.model_dump(
                include={
                    "name",
                    "latitude",
                    "longitude",
                    "description",
                    "country",
                    "region",
                    "year_built",
                    "official_url",
                    "status",
                }
            ),
        )
        db.add(troll)
        db.commit()
    logger.info("Troll added")
    return _detail(troll)


@router.get("/api/trolls/{troll_id}")
def read_troll(troll_id: int, session: CurrentSession, db: Database) -> TrollDetail:
    troll = db.scalar(select(Troll).where(Troll.id == troll_id, Troll.user_id == session.user_id))
    if troll is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Troll not found")
    return _detail(troll)
