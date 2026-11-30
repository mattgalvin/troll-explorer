"""Reading what to export, in one pass over the database."""

from dataclasses import dataclass

from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.auth.models import User
from app.config import Settings
from app.public import queries, views
from app.public.schemas import MapEntry, PublicVisit, SiteGallery, SiteGalleryEntry
from app.routes.system import PublicConfig
from app.trolls.models import Troll
from app.visits.models import PUBLISHED, Visit


@dataclass(frozen=True)
class Source:
    """Where one published photo comes from. Never written to the site."""

    photo_id: str
    user_id: int
    catalog_id: str
    asset_id: str
    description: str  # names the photo to the owner


@dataclass(frozen=True)
class Content:
    gallery: SiteGallery
    map: list[MapEntry]
    visits: list[PublicVisit]
    config: PublicConfig
    sources: list[Source]
    private: frozenset[tuple[str, str]]  # (kind, value) pairs that must not be in the output


def _private_values(db: Session, settings: Settings) -> frozenset[tuple[str, str]]:
    """Identifiers, account details, secrets and draft addresses."""
    found: set[tuple[str, str | None]] = {
        ("owner email", settings.owner_email.strip()),
        ("Google client ID", settings.google_client_id),
        ("Google client secret", settings.google_client_secret.get_secret_value()),
        ("Adobe client ID", settings.adobe_client_id),
        ("Adobe client secret", settings.adobe_client_secret.get_secret_value()),
        ("token encryption key", settings.token_encryption_key.get_secret_value()),
    }
    for user in db.scalars(select(User)):
        found |= {("account email", user.email), ("Google account ID", user.google_sub)}
    public_trolls: set[int] = set()
    for visit in db.scalars(select(Visit)):
        found.add(("Lightroom album ID", visit.album_id))
        if visit.state == PUBLISHED:
            public_trolls.add(visit.troll_id)
        else:
            found.add(("draft visit ID", visit.public_id))
        for photo in visit.photos:
            found |= {
                ("Lightroom catalog ID", photo.catalog_id),
                ("Lightroom asset ID", photo.asset_id),
            }
            if visit.state != PUBLISHED:
                found.add(("draft photo ID", photo.public_id))
    for troll in db.scalars(select(Troll)):
        if troll.id not in public_trolls:
            found.add(("unpublished troll ID", troll.public_id))
    return frozenset((kind, value) for kind, value in found if value)


def read_content(engine: Engine, settings: Settings) -> Content:
    with Session(engine) as db:
        rows = db.execute(queries.published()).all()  # newest first
        countries, trolls = queries.filter_options(rows)
        entries = [
            SiteGalleryEntry(
                **views.gallery_entry(troll, visit).model_dump(), troll_id=troll.public_id
            )
            for visit, troll in rows
        ]
        return Content(
            gallery=SiteGallery(visits=entries, countries=countries, trolls=trolls),
            map=queries.map_entries(rows),
            visits=[
                views.visit_view(troll, visit, db.get_one(User, visit.user_id))
                for visit, troll in rows
            ],
            config=PublicConfig(
                map_tile_url=settings.map_tile_url, map_attribution=settings.map_attribution
            ),
            sources=[
                Source(
                    photo_id=photo.public_id,
                    user_id=visit.user_id,
                    catalog_id=photo.catalog_id,
                    asset_id=photo.asset_id,
                    description=f"photo {number} of {troll.name} ({visit.visit_date})",
                )
                for visit, troll in rows
                for number, photo in enumerate(visit.photos, start=1)
            ],
            private=_private_values(db, settings),
        )
