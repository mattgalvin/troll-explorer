"""What is published, shared by the signed-out routes and the static site export."""

from collections.abc import Sequence

from sqlalchemy import Row, Select, select
from sqlalchemy.orm import selectinload

from app.public import views
from app.public.schemas import MapEntry, Option
from app.trolls.models import Troll
from app.visits.models import PUBLISHED, Visit


def published() -> Select[Visit, Troll]:
    """Published visits with their trolls, newest first."""
    return (
        select(Visit, Troll)
        .join(Troll, Visit.troll_id == Troll.id)
        .where(Visit.state == PUBLISHED)
        .options(selectinload(Visit.photos))
        .order_by(Visit.visit_date.desc(), Visit.id.desc())
    )


def filter_options(rows: Sequence[Row[Visit, Troll]]) -> tuple[list[str], list[Option]]:
    """The countries and trolls the gallery can be filtered by."""
    countries: dict[str, str] = {}
    trolls: dict[str, str] = {}
    for _, troll in rows:
        trolls[troll.public_id] = troll.name
        if troll.country:
            countries.setdefault(troll.country.casefold(), troll.country)
    return (
        sorted(countries.values(), key=str.casefold),
        sorted(
            (Option(id=key, name=name) for key, name in trolls.items()),
            key=lambda option: option.name.casefold(),
        ),
    )


def map_entries(rows: Sequence[Row[Visit, Troll]]) -> list[MapEntry]:
    """One entry for each troll, showing its latest visit. The rows must be newest first."""
    found: dict[int, MapEntry] = {}
    for visit, troll in rows:
        found.setdefault(troll.id, views.map_entry(troll, visit))
    return sorted(found.values(), key=lambda entry: entry.name.casefold())
