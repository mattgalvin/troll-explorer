from datetime import date

import pytest

from app.lightroom.library import AlbumPhoto, Photo, to_album_photo
from app.trolls import rules


def photo(captured: str | None = None, at: tuple[float, float] | None = None) -> AlbumPhoto:
    lat, lon = at or (None, None)
    return AlbumPhoto(Photo("p", captured, None, None, at is not None), lat, lon)


def test_earliest_date_ignores_missing_and_unreadable_dates() -> None:
    photos = [
        photo("2026-05-03T09:00:00"),
        photo(None),
        photo("nonsense"),
        photo("2026-05-01T23:59:59-07:00"),
    ]
    assert rules.earliest_date(photos) == date(2026, 5, 1)
    assert rules.earliest_date([photo()]) is None
    assert rules.earliest_date([]) is None


def test_median_location_ignores_outliers_and_unlocated_photos() -> None:
    photos = [
        photo(at=(55.0, 12.0)),
        photo(at=(55.002, 12.004)),
        photo(at=(10.0, -80.0)),  # taken somewhere else entirely
        photo(),
    ]
    assert rules.median_location(photos) == (55.0, 12.0)
    assert rules.median_location(photos[:2]) == (55.001, 12.002)
    assert rules.median_location([photo()]) is None


@pytest.mark.parametrize(
    "location",
    [{}, {"latitude": 55.0}, {"latitude": "55", "longitude": 12}, {"latitude": 95, "longitude": 1}],
)
def test_unusable_locations_are_ignored(location: dict[str, object]) -> None:
    found = to_album_photo({"asset": {"id": "a", "payload": {"location": location}}})
    assert found and found.latitude is None and not found.photo.has_location


def test_distance() -> None:
    assert rules.distance_metres((0, 0), (0, 1)) == pytest.approx(111_195, abs=1)
    assert rules.distance_metres((55, 12), (55, 12)) == 0


def test_duplicates_by_distance_or_name() -> None:
    here = (55.0, 12.0)
    near = rules.compare("Pete", here, "Sallie", (55.002, 12.0))  # about 222 m
    assert near and near.nearby and not near.similar_name
    assert rules.compare("Pete", here, "Sallie", (55.003, 12.0)) is None  # about 334 m
    named = rules.compare("The Grandmother Tree", here, "grandmother tree!", (1, 1))
    assert named and named.similar_name and not named.nearby
    assert rules.compare("Little Sallie", here, "Big Pete", (1, 1)) is None
    assert rules.compare("!!!", here, "???", (1, 1)) is None
