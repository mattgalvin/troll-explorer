"""Turning stored records into the public types, one field at a time."""

from app.auth.models import User
from app.public.schemas import (
    GalleryEntry,
    MapEntry,
    PublicImage,
    PublicPhoto,
    PublicTroll,
    PublicVisit,
)
from app.trolls.models import Troll
from app.visits.models import Visit


def cover_view(visit: Visit) -> PublicImage | None:
    photo = next((p for p in visit.photos if p.is_cover), None)
    if photo is None:
        return None
    return PublicImage(id=photo.public_id, width=photo.width, height=photo.height)


def gallery_entry(troll: Troll, visit: Visit) -> GalleryEntry:
    return GalleryEntry(
        id=visit.public_id,
        visit_date=visit.visit_date,
        title=visit.title,
        troll_name=troll.name,
        country=troll.country,
        region=troll.region,
        cover=cover_view(visit),
    )


def map_entry(troll: Troll, visit: Visit) -> MapEntry:
    return MapEntry(
        id=troll.public_id,
        name=troll.name,
        latitude=troll.latitude,
        longitude=troll.longitude,
        visit_id=visit.public_id,
        visit_date=visit.visit_date,
        cover=cover_view(visit),
    )


def visit_view(troll: Troll, visit: Visit, owner: User) -> PublicVisit:
    return PublicVisit(
        id=visit.public_id,
        visit_date=visit.visit_date,
        title=visit.title,
        story=visit.story,
        author=owner.display_name,
        troll=PublicTroll(
            id=troll.public_id,
            name=troll.name,
            latitude=troll.latitude,
            longitude=troll.longitude,
            description=troll.description,
            country=troll.country,
            region=troll.region,
            year_built=troll.year_built,
            official_url=troll.official_url,
            status=troll.status,
        ),
        photos=[
            PublicPhoto(
                id=p.public_id,
                caption=p.caption,
                is_cover=p.is_cover,
                width=p.width,
                height=p.height,
                latitude=p.latitude,
                longitude=p.longitude,
            )
            for p in visit.photos
        ],
    )
