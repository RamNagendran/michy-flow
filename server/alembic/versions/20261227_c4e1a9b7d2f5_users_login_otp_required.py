"""add users.login_otp_required where b8d2e6f4a1c3 ran before that column was added to it

b8d2e6f4a1c3 was edited after production had already run it, so production never got the
column and every login failed. IF NOT EXISTS keeps this a no-op on databases that already have it.

Revision ID: c4e1a9b7d2f5
Revises: b8d2e6f4a1c3
Create Date: 2026-12-27 12:00:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "c4e1a9b7d2f5"
down_revision: str | None = "b8d2e6f4a1c3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS login_otp_required boolean NOT NULL DEFAULT false")


def downgrade() -> None:
    # b8d2e6f4a1c3's downgrade drops the column; nothing to undo here.
    pass
