"""The owner's order of trolls.

Revision ID: 0007
Revises: 0006
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("trolls", sa.Column("position", sa.Integer, nullable=True))
    trolls = sa.table(
        "trolls",
        sa.column("id", sa.Integer),
        sa.column("user_id", sa.Integer),
        sa.column("name", sa.String),
        sa.column("position", sa.Integer),
    )
    visits = sa.table(
        "visits",
        sa.column("id", sa.Integer),
        sa.column("troll_id", sa.Integer),
        sa.column("visit_date", sa.Date),
    )
    connection = op.get_bind()
    latest: dict[int, tuple[object, int]] = {}  # each troll's newest visit
    for visit in connection.execute(sa.select(visits).order_by(visits.c.visit_date, visits.c.id)):
        latest[visit.troll_id] = (visit.visit_date, visit.id)

    owners: dict[int, list[sa.Row[tuple[int, int, str, int]]]] = {}
    for troll in connection.execute(sa.select(trolls)):
        owners.setdefault(troll.user_id, []).append(troll)
    for owned in owners.values():
        # Newest visit first, as the gallery was until now; then the unvisited by name
        visited = sorted(
            (t for t in owned if t.id in latest), key=lambda t: latest[t.id], reverse=True
        )
        unvisited = sorted(
            (t for t in owned if t.id not in latest), key=lambda t: (t.name.casefold(), t.id)
        )
        for position, troll in enumerate(visited + unvisited):
            connection.execute(
                trolls.update().where(trolls.c.id == troll.id).values(position=position)
            )
    # SQLite can only change a column by rebuilding the table
    with op.batch_alter_table("trolls") as batch:
        batch.alter_column("position", existing_type=sa.Integer, nullable=False)


def downgrade() -> None:
    with op.batch_alter_table("trolls") as batch:
        batch.drop_column("position")
