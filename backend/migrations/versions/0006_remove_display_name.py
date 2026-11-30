"""Remove the public display name, which nothing shows any more.

Revision ID: 0006
Revises: 0005
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("display_name")


def downgrade() -> None:
    # The stored names cannot be brought back
    op.add_column("users", sa.Column("display_name", sa.String(80), nullable=True))
