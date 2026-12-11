"""purchases: one supplier bill may carry an entry per grade

An import bill can bring Grade A and Grade C goods in different containers. Each grade is
its own entry, so the duplicate-bill check now includes the grade.

Revision ID: f2a7c9d3b5e1
Revises: e6b1d4a8c2f7
Create Date: 2026-12-11 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f2a7c9d3b5e1"
down_revision: str | None = "e6b1d4a8c2f7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_LIVE = sa.text("deleted_at IS NULL AND status <> 'rejected'")


def upgrade() -> None:
    op.drop_index("uq_purchases_supplier_invoice", table_name="purchases", postgresql_where=_LIVE)
    op.create_index(
        "uq_purchases_supplier_invoice",
        "purchases",
        ["company_id", "supplier_id", sa.literal_column("upper(invoice_no)"), "grade"],
        unique=True,
        postgresql_where=_LIVE,
    )


def downgrade() -> None:
    op.drop_index("uq_purchases_supplier_invoice", table_name="purchases", postgresql_where=_LIVE)
    op.create_index(
        "uq_purchases_supplier_invoice",
        "purchases",
        ["company_id", "supplier_id", sa.literal_column("upper(invoice_no)")],
        unique=True,
        postgresql_where=_LIVE,
    )
