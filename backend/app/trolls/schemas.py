"""What the owner's browser sends and receives. Public pages use their own types."""

from datetime import date
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, BeforeValidator, Field, field_validator, model_validator

MAX_PHOTOS = 500
TrollStatus = Literal["active", "damaged", "removed", "unknown"]


def _blank_to_none(value: object) -> object:
    return (value.strip() or None) if isinstance(value, str) else value


blank_is_none = BeforeValidator(_blank_to_none)


def _stripped(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


Name = Annotated[str, BeforeValidator(_stripped), Field(min_length=1, max_length=120)]
Latitude = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Longitude = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Identifier = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


# The length limit sits inside the union, so that it is not applied to a missing value
Description = Annotated[Annotated[str, Field(max_length=5000)] | None, blank_is_none]
ShortText = Annotated[Annotated[str, Field(max_length=80)] | None, blank_is_none]
Region = Annotated[Annotated[str, Field(max_length=120)] | None, blank_is_none]
Title = Annotated[Annotated[str, Field(max_length=200)] | None, blank_is_none]
Url = Annotated[Annotated[str, Field(max_length=500)] | None, blank_is_none]
Story = Annotated[Annotated[str, Field(max_length=20000)] | None, blank_is_none]
Caption = Annotated[Annotated[str, Field(max_length=500)] | None, blank_is_none]


class TrollFields(BaseModel):
    """The details of a troll that the owner can set and change."""

    name: Name
    latitude: Latitude
    longitude: Longitude
    description: Description = None
    country: ShortText = None
    region: Region = None
    year_built: Annotated[int, Field(ge=1900, le=2100)] | None = None
    official_url: Url = None
    status: TrollStatus = "unknown"

    @field_validator("official_url")
    @classmethod
    def web_address(cls, value: str | None) -> str | None:
        if value is not None:
            parts = urlsplit(value)
            if parts.scheme not in ("http", "https") or not parts.netloc:
                raise ValueError("Enter a web address starting with http:// or https://")
        return value


class VisitFields(BaseModel):
    visit_date: date
    title: Title = None
    story: Story = None


def _check_selection(ids: list[str], cover: str | None) -> None:
    if len(set(ids)) != len(ids):
        raise ValueError("A photo is selected twice")
    if cover and cover not in ids:
        raise ValueError("The cover must be one of the selected photos")


class NewVisit(VisitFields):
    """A visit made from one album."""

    album_id: Identifier
    photo_ids: Annotated[list[Identifier], Field(max_length=MAX_PHOTOS)] = []
    cover_photo_id: Identifier | None = None

    @model_validator(mode="after")
    def consistent_photos(self) -> "NewVisit":
        _check_selection(self.photo_ids, self.cover_photo_id)
        return self


class NewTroll(NewVisit, TrollFields):
    """A troll and its first visit, created together from one album."""


class PhotoChoice(BaseModel):
    asset_id: Identifier
    caption: Caption = None


class PhotoSelection(BaseModel):
    """A visit's photos, in display order."""

    photos: Annotated[list[PhotoChoice], Field(max_length=MAX_PHOTOS)]
    cover_asset_id: Identifier | None = None

    @model_validator(mode="after")
    def consistent_photos(self) -> "PhotoSelection":
        _check_selection([p.asset_id for p in self.photos], self.cover_asset_id)
        return self


class AlbumChoice(BaseModel):
    album_id: Identifier


class DuplicateQuery(BaseModel):
    name: Name
    latitude: Latitude
    longitude: Longitude


class Duplicate(BaseModel):
    id: int
    name: str
    distance_metres: int
    nearby: bool
    similar_name: bool


class SummaryPhoto(BaseModel):
    """A photo with where it was taken, so the owner can place the troll from it."""

    id: str
    captured_at: str | None
    width: int | None
    height: int | None
    has_location: bool
    latitude: float | None
    longitude: float | None


class TrollLocation(BaseModel):
    latitude: Latitude
    longitude: Longitude


class AlbumSummary(BaseModel):
    """Everything the review screen needs, read from the whole album."""

    id: str
    name: str
    visit_date: date | None
    latitude: float | None
    longitude: float | None
    photos: list[SummaryPhoto]
    troll_id: int | None  # set when a troll already uses this album


class VisitPhoto(BaseModel):
    id: str
    asset_id: str
    is_cover: bool
    captured_at: str | None
    caption: str | None
    available: bool  # false once the photo has gone from Lightroom
    width: int | None
    height: int | None
    latitude: float | None
    longitude: float | None


class VisitDetail(BaseModel):
    id: str
    album_id: str
    visit_date: date
    title: str | None
    story: str | None
    state: str
    photos: list[VisitPhoto]


class TrollDetail(BaseModel):
    id: int
    name: str
    latitude: float
    longitude: float
    description: str | None
    country: str | None
    region: str | None
    year_built: int | None
    official_url: str | None
    status: TrollStatus
    visits: list[VisitDetail]


class Cover(BaseModel):
    asset_id: str
    width: int | None
    height: int | None


class TrollSummary(BaseModel):
    """One troll in the owner's list and on their map."""

    id: int
    name: str
    latitude: float
    longitude: float
    country: str | None
    visited: bool
    cover: Cover | None  # from the latest visit
    state: str | None  # whether the latest visit is published; none without a visit


class TrollOrder(BaseModel):
    """Every one of the owner's trolls, in the order wanted."""

    troll_ids: list[int]


class VisitSummary(BaseModel):
    id: str
    troll_id: int
    troll_name: str
    country: str | None
    visit_date: date
    title: str | None
    state: str
    cover: Cover | None
    photo_count: int


class VisitList(BaseModel):
    visits: list[VisitSummary]
    countries: list[str]  # every country among the owner's visits, for the filter


class VisitPage(VisitDetail):
    troll_id: int
    troll_name: str
    troll_latitude: float
    troll_longitude: float
