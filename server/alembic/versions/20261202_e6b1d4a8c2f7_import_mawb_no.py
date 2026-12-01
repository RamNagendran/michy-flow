"""import purchases: MAWB number from the Bill of Entry

Revision ID: e6b1d4a8c2f7
Revises: d4f2b8c1e6a9
Create Date: 2026-12-02 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "e6b1d4a8c2f7"
down_revision: str | None = "d4f2b8c1e6a9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("purchases", sa.Column("mawb_no", sa.String(30)))


def downgrade() -> None:
    op.drop_column("purchases", "mawb_no")
