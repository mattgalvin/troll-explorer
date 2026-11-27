"""A public identifier for each troll, so that public pages never show sequential numbers.

Revision ID: 0005
Revises: 0004
"""

import secrets
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("trolls", sa.Column("public_id", sa.String(32), nullable=True))
    trolls = sa.table("trolls", sa.column("id", sa.Integer), sa.column("public_id", sa.String))
    connection = op.get_bind()
    for troll_id in connection.execute(sa.select(trolls.c.id)).scalars().all():
        connection.execute(
            trolls.update()
            .where(trolls.c.id == troll_id)
            .values(public_id=secrets.token_urlsafe(12))
        )
    # SQLite can only change a column by rebuilding the table. Foreign keys are switched
    # off for that, or dropping the old table would be refused while visits point to it.
    with op.batch_alter_table("trolls") as batch:
        batch.alter_column("public_id", existing_type=sa.String(32), nullable=False)
        batch.create_unique_constraint("uq_trolls_public_id", ["public_id"])


def downgrade() -> None:
    with op.batch_alter_table("trolls") as batch:
        batch.drop_constraint("uq_trolls_public_id", type_="unique")
        batch.drop_column("public_id")
