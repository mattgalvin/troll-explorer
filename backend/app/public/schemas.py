"""What signed-out visitors receive. A field is public only if it is listed here.

Nothing here may carry a Lightroom identifier, an email address, a database number or
anything from a draft.
"""

from datetime import date

from pydantic import BaseModel


class PublicPhoto(BaseModel):
    id: str
    caption: str | None
    is_cover: bool
    width: int | None
    height: int | None
    latitude: float | None
    longitude: float | None


class PublicImage(BaseModel):
    id: str
    width: int | None
    height: int | None


class PublicTroll(BaseModel):
    id: str
    name: str
    latitude: float
    longitude: float
    description: str | None
    country: str | None
    region: str | None
    year_built: int | None
    official_url: str | None
    status: str


class PublicVisit(BaseModel):
    id: str
    visit_date: date
    title: str | None
    story: str | None
    author: str | None  # the owner's chosen display name
    troll: PublicTroll
    photos: list[PublicPhoto]


class GalleryEntry(BaseModel):
    id: str
    visit_date: date
    title: str | None
    troll_name: str
    country: str | None
    region: str | None
    cover: PublicImage | None


class Option(BaseModel):
    id: str
    name: str


class Gallery(BaseModel):
    visits: list[GalleryEntry]
    total: int
    page: int
    pages: int
    countries: list[str]
    trolls: list[Option]


class SiteGalleryEntry(GalleryEntry):
    troll_id: str  # the static site filters in the browser


class SiteGallery(BaseModel):
    """The whole gallery in one file. The static site filters and pages it."""

    visits: list[SiteGalleryEntry]
    countries: list[str]
    trolls: list[Option]


class MapEntry(BaseModel):
    id: str
    name: str
    latitude: float
    longitude: float
    visit_id: str  # the latest published visit
    visit_date: date
    cover: PublicImage | None


class Preview(BaseModel):
    """For the owner only: the public view, plus asset IDs to load a draft's photos."""

    visit: PublicVisit
    state: str
    assets: dict[str, str]
