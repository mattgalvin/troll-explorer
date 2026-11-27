"""What the owner's browser sends and receives. Public pages use their own types."""

from datetime import date
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, BeforeValidator, Field, field_validator, model_validator

from app.lightroom.library import Photo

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


class NewTroll(BaseModel):
    """A troll and its first visit, created together from one album."""

    album_id: Identifier
    name: Name
    latitude: Latitude
    longitude: Longitude
    description: Description = None
    country: ShortText = None
    region: Region = None
    year_built: Annotated[int, Field(ge=1900, le=2100)] | None = None
    official_url: Url = None
    status: TrollStatus = "unknown"
    visit_date: date
    title: Title = None
    story: Story = None
    photo_ids: Annotated[list[Identifier], Field(max_length=MAX_PHOTOS)] = []
    cover_photo_id: Identifier | None = None

    @field_validator("official_url")
    @classmethod
    def web_address(cls, value: str | None) -> str | None:
        if value is not None:
            parts = urlsplit(value)
            if parts.scheme not in ("http", "https") or not parts.netloc:
                raise ValueError("Enter a web address starting with http:// or https://")
        return value

    @model_validator(mode="after")
    def consistent_photos(self) -> "NewTroll":
        if len(set(self.photo_ids)) != len(self.photo_ids):
            raise ValueError("A photo is selected twice")
        if self.cover_photo_id and self.cover_photo_id not in self.photo_ids:
            raise ValueError("The cover must be one of the selected photos")
        return self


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


class AlbumSummary(BaseModel):
    """Everything the review screen needs, read from the whole album."""

    id: str
    name: str
    visit_date: date | None
    latitude: float | None
    longitude: float | None
    photos: list[Photo]
    troll_id: int | None  # set when a troll already uses this album


class VisitPhoto(BaseModel):
    id: str
    asset_id: str
    is_cover: bool
    captured_at: str | None


class VisitDetail(BaseModel):
    id: str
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
