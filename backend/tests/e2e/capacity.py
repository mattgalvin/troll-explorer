"""Made-up trolls in quantity, written straight to the temporary database."""

import random
from datetime import date, timedelta

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.db import utc_now
from app.trolls.models import Troll
from app.visits.models import PUBLISHED, Photo, Visit
from tests.e2e.lightroom import CATALOG

COUNTRIES = {
    "Denmark": (55.7, 12.5),
    "United States": (39.0, -95.0),
    "Germany": (51.0, 10.0),
    "France": (47.0, 2.0),
    "Belgium": (50.8, 4.4),
    "South Korea": (36.5, 127.9),
    "Australia": (-33.8, 151.0),
    "Chile": (-33.4, -70.6),
}
SENTENCE = "the troll waits quietly by the old trees where we walked in the rain and found"
WORDS = SENTENCE.split()


def _text(chance: random.Random, length: int) -> str:
    words: list[str] = []
    while sum(len(word) + 1 for word in words) < length:
        words.append(chance.choice(WORDS))
    return " ".join(words)[:length]


def fill(db: Session, owner_id: int, trolls: int, photos: int) -> None:
    """Replace everything with `trolls` published visits of `photos` photos each. The text
    is longer than the owner's usually is, and the same on every run."""
    chance = random.Random(1)
    db.execute(delete(Photo))
    db.execute(delete(Visit))
    db.execute(delete(Troll))
    for number in range(trolls):
        country = list(COUNTRIES)[number % len(COUNTRIES)]
        latitude, longitude = COUNTRIES[country]
        latitude += chance.uniform(-3, 3)
        longitude += chance.uniform(-3, 3)
        troll = Troll(
            user_id=owner_id,
            name=f"Troll {number + 1:03} {_text(chance, 18).title()}",
            latitude=latitude,
            longitude=longitude,
            description=_text(chance, 400),
            country=country,
            region=_text(chance, 20).title(),
            year_built=2014 + number % 12,
            official_url="https://example.com/troll",
            status="active",
            position=number,
        )
        troll.visits.append(
            Visit(
                user_id=owner_id,
                public_id=f"capacityvisit{number:05}",
                album_id=f"e2ecapalbum{number:05}",
                visit_date=date(2025, 1, 1) + timedelta(days=number),
                title=_text(chance, 40),
                story=_text(chance, 2000),
                state=PUBLISHED,
                published_at=utc_now(),
                photos=[
                    Photo(
                        public_id=f"capacityphoto{number:05}x{place:03}",
                        catalog_id=CATALOG,
                        asset_id=f"e2easset9{number:05}{place:03}",
                        caption=_text(chance, 80),
                        position=place,
                        is_cover=place == 0,
                        captured_at="2025-05-01T10:00:00",
                        latitude=latitude + place / 10_000,
                        longitude=longitude + place / 10_000,
                        width=640,
                        height=427,
                    )
                    for place in range(photos)
                ],
            )
        )
        db.add(troll)
    db.commit()
