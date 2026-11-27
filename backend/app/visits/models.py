from datetime import date, datetime

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, Timestamps, UTCDateTime

DRAFT = "draft"
PUBLISHED = "published"


class Photo(Timestamps, Base):
    """A reference to a Lightroom asset. No image data is stored."""

    __tablename__ = "photos"

    id: Mapped[int] = mapped_column(primary_key=True)
    visit_id: Mapped[int] = mapped_column(ForeignKey("visits.id", ondelete="CASCADE"), index=True)
    public_id: Mapped[str] = mapped_column(String(32), unique=True)
    catalog_id: Mapped[str] = mapped_column(String(64))
    asset_id: Mapped[str] = mapped_column(String(64))
    caption: Mapped[str | None] = mapped_column(String(500))
    position: Mapped[int]
    is_cover: Mapped[bool]
    captured_at: Mapped[str | None] = mapped_column(String(40))  # camera time, no reliable zone
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    width: Mapped[int | None]
    height: Mapped[int | None]
    available: Mapped[bool] = mapped_column(default=True)


class Visit(Timestamps, Base):
    """One visit per troll and one troll per album are service rules, not constraints."""

    __tablename__ = "visits"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    troll_id: Mapped[int] = mapped_column(ForeignKey("trolls.id"), index=True)
    public_id: Mapped[str] = mapped_column(String(32), unique=True)
    album_id: Mapped[str] = mapped_column(String(64), index=True)
    visit_date: Mapped[date]
    title: Mapped[str | None] = mapped_column(String(200))
    story: Mapped[str | None] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(16))
    published_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    photos: Mapped[list[Photo]] = relationship(
        order_by=Photo.position, cascade="all, delete-orphan"
    )
