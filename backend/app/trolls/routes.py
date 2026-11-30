"""Trolls: adding them from albums, reading, changing, ordering and deleting them. Owner only."""

import logging
from dataclasses import asdict

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.auth.sessions import CurrentSession, Database
from app.lightroom.routes import LibraryDep
from app.trolls import rules
from app.trolls.models import Troll
from app.trolls.schemas import (
    AlbumSummary,
    Duplicate,
    DuplicateQuery,
    NewTroll,
    NewVisit,
    SummaryPhoto,
    TrollDetail,
    TrollFields,
    TrollLocation,
    TrollOrder,
    TrollSummary,
)
from app.visits import service
from app.visits.models import Visit

router = APIRouter(tags=["trolls"])
logger = logging.getLogger(__name__)


def find_troll(db: Session, user_id: int, troll_id: int) -> Troll:
    troll = db.scalar(select(Troll).where(Troll.id == troll_id, Troll.user_id == user_id))
    if troll is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Troll not found")
    return troll


def first_position(db: Session, user_id: int) -> int:
    """A position ahead of all the owner's trolls, for a new one."""
    lowest = db.scalar(select(func.min(Troll.position)).where(Troll.user_id == user_id))
    return 0 if lowest is None else lowest - 1


def _detail(troll: Troll) -> TrollDetail:
    fields = {name: getattr(troll, name) for name in TrollFields.model_fields}
    return TrollDetail(
        id=troll.id, **fields, visits=[service.visit_detail(v) for v in troll.visits]
    )


@router.get("/api/trolls/used-albums")
def used_albums(session: CurrentSession, db: Database) -> dict[str, int]:
    return service.albums_in_use(db, session.user_id)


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
        photos=[
            SummaryPhoto(**asdict(p.photo), latitude=p.latitude, longitude=p.longitude)
            for p in photos
        ],
        troll_id=service.albums_in_use(db, session.user_id).get(album_id),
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
    catalog_id, in_album = await library.all_photos_in_catalog(user_id, new.album_id)

    # Held from the check to the commit, so one album cannot be saved twice at once
    async with request.app.state.save_lock:
        if existing := service.albums_in_use(db, user_id).get(new.album_id):
            return service.album_taken(existing)
        troll = Troll(
            user_id=user_id,
            position=first_position(db, user_id),
            visits=[service.new_visit(user_id, new, catalog_id, in_album)],
            **new.model_dump(include=set(TrollFields.model_fields)),
        )
        db.add(troll)
        db.commit()
    logger.info("Troll added")
    return _detail(troll)


@router.post(
    "/api/trolls/{troll_id}/visits",
    status_code=status.HTTP_201_CREATED,
    response_model=TrollDetail,
)
async def add_visit(
    troll_id: int,
    new: NewVisit,
    request: Request,
    session: CurrentSession,
    db: Database,
    library: LibraryDep,
) -> TrollDetail | JSONResponse:
    """A visit for a troll that has none. The troll's own details do not change."""
    user_id = session.user_id
    find_troll(db, user_id, troll_id)
    db.commit()  # release the connection while Lightroom is read
    await library.album(user_id, new.album_id)
    catalog_id, in_album = await library.all_photos_in_catalog(user_id, new.album_id)

    async with request.app.state.save_lock:
        troll = find_troll(db, user_id, troll_id)
        db.refresh(troll, ["visits"])
        # One visit per troll for now; the tables allow more later
        if troll.visits:
            raise HTTPException(status.HTTP_409_CONFLICT, "This troll already has a visit.")
        if existing := service.albums_in_use(db, user_id).get(new.album_id):
            return service.album_taken(existing)
        troll.visits.append(service.new_visit(user_id, new, catalog_id, in_album))
        db.commit()
    logger.info("Visit added")
    return _detail(troll)


@router.get("/api/trolls")
def list_trolls(session: CurrentSession, db: Database) -> list[TrollSummary]:
    trolls = db.scalars(
        select(Troll)
        .where(Troll.user_id == session.user_id)
        .options(selectinload(Troll.visits).selectinload(Visit.photos))
        .order_by(Troll.position, Troll.id)
    )
    return [
        TrollSummary(
            id=t.id,
            name=t.name,
            latitude=t.latitude,
            longitude=t.longitude,
            country=t.country,
            visited=bool(t.visits),
            cover=service.cover(t.visits[-1]) if t.visits else None,
            state=t.visits[-1].state if t.visits else None,
        )
        for t in trolls
    ]


@router.put("/api/trolls/order", status_code=status.HTTP_204_NO_CONTENT)
async def order_trolls(
    order: TrollOrder, request: Request, session: CurrentSession, db: Database
) -> None:
    # Held so that no troll is added or deleted between the check and the commit
    async with request.app.state.save_lock:
        owned = {t.id: t for t in db.scalars(select(Troll).where(Troll.user_id == session.user_id))}
        if sorted(order.troll_ids) != sorted(owned):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "Your trolls have changed since this list was shown. Try again.",
            )
        for position, troll_id in enumerate(order.troll_ids):
            owned[troll_id].position = position
        db.commit()
    logger.info("Trolls reordered")


@router.get("/api/trolls/{troll_id}")
def read_troll(troll_id: int, session: CurrentSession, db: Database) -> TrollDetail:
    return _detail(find_troll(db, session.user_id, troll_id))


@router.patch("/api/trolls/{troll_id}")
def update_troll(
    troll_id: int, change: TrollFields, session: CurrentSession, db: Database
) -> TrollDetail:
    troll = find_troll(db, session.user_id, troll_id)
    for name, value in change.model_dump().items():
        setattr(troll, name, value)
    db.commit()
    return _detail(troll)


@router.put("/api/trolls/{troll_id}/location")
def move_troll(
    troll_id: int, place: TrollLocation, session: CurrentSession, db: Database
) -> TrollDetail:
    """Change only where the troll is, such as to where one of its photos was taken."""
    troll = find_troll(db, session.user_id, troll_id)
    troll.latitude, troll.longitude = place.latitude, place.longitude
    db.commit()
    return _detail(troll)


@router.delete("/api/trolls/{troll_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_troll(
    troll_id: int, request: Request, session: CurrentSession, db: Database
) -> None:
    async with request.app.state.save_lock:
        troll = find_troll(db, session.user_id, troll_id)
        if troll.visits:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Delete this troll's visit before deleting the troll."
            )
        db.delete(troll)
        db.commit()
    logger.info("Troll deleted")
