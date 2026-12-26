"""mobile number on users, optional SMS code at login per user; one table for every kind of OTP

Codes now carry a purpose, so a login code can never be used to reset a password. The old
email_otps rows are short-lived codes, so they are simply dropped.

Revision ID: b8d2e6f4a1c3
Revises: f2a7c9d3b5e1
Create Date: 2026-12-26 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b8d2e6f4a1c3"
down_revision: str | None = "f2a7c9d3b5e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("phone", sa.String(10), nullable=True))
    op.add_column("users", sa.Column("phone_verified_at", sa.DateTime(timezone=True)))
    op.add_column(
        "users",
        sa.Column("login_otp_required", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.create_table(
        "otp_codes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("purpose", sa.String(30), nullable=False),
        sa.Column("target", sa.String(340), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "sent_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "window_started_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("sends_in_window", sa.Integer(), server_default="1", nullable=False),
        sa.UniqueConstraint("purpose", "target", name="uq_otp_codes_purpose_target"),
    )
    op.drop_table("email_otps")


def downgrade() -> None:
    op.create_table(
        "email_otps",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "sent_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("email", name="uq_email_otps_email"),
    )
    op.drop_table("otp_codes")
    op.drop_column("users", "login_otp_required")
    op.drop_column("users", "phone_verified_at")
    op.drop_column("users", "phone")
