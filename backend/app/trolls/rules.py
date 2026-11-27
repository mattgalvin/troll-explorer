"""Prefill calculations and duplicate matching. Pure functions."""

import math
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from difflib import SequenceMatcher
from statistics import median

from app.lightroom.library import AlbumPhoto

DUPLICATE_METRES = 250
SIMILAR_NAME = 0.85
EARTH_RADIUS_METRES = 6_371_000


def capture_day(captured_at: str | None) -> date | None:
    try:
        return date.fromisoformat((captured_at or "")[:10])
    except ValueError:
        return None


def earliest_date(photos: Iterable[AlbumPhoto]) -> date | None:
    days = [day for p in photos if (day := capture_day(p.photo.captured_at))]
    return min(days, default=None)


def median_location(photos: Iterable[AlbumPhoto]) -> tuple[float, float] | None:
    """Median latitude and longitude, which ignores a few photos taken elsewhere.

    Wrap-around at longitude 180 is not handled.
    """
    points = [
        (p.latitude, p.longitude)
        for p in photos
        if p.latitude is not None and p.longitude is not None
    ]
    if not points:
        return None
    return (
        round(median(lat for lat, _ in points), 6),
        round(median(lon for _, lon in points), 6),
    )


def distance_metres(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_METRES * math.asin(min(1.0, math.sqrt(h)))


def _plain(name: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", "", name.casefold()).split())


def similar_names(a: str, b: str) -> bool:
    first, second = _plain(a), _plain(b)
    if not first or not second:
        return False
    return SequenceMatcher(None, first, second).ratio() >= SIMILAR_NAME


@dataclass(frozen=True)
class Match:
    distance_metres: int
    nearby: bool
    similar_name: bool


def compare(
    name: str, point: tuple[float, float], other_name: str, other: tuple[float, float]
) -> Match | None:
    distance = distance_metres(point, other)
    nearby, similar = distance <= DUPLICATE_METRES, similar_names(name, other_name)
    if not (nearby or similar):
        return None
    return Match(distance_metres=round(distance), nearby=nearby, similar_name=similar)
