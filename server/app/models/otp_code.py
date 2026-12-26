from datetime import datetime

from sqlalchemy import DateTime, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class OtpCode(Base):
    """The one live code for a (purpose, target) pair, e.g. ("login", "12:9080716503").
    Sending a new code replaces it; using it deletes it. Only a keyed hash of the code is kept."""

    __tablename__ = "otp_codes"
    __table_args__ = (UniqueConstraint("purpose", "target", name="uq_otp_codes_purpose_target"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    # What the code is for (see otp_service.Purpose). A code made for one purpose never works
    # for another.
    purpose: Mapped[str] = mapped_column(String(30))
    # Who it was sent to: an email, a mobile number, or "<user id>:<mobile>".
    target: Mapped[str] = mapped_column(String(340))
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Wrong tries on this code; it stops working after a few.
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    sent_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    # Sends in the current hour window, to cap SMS/mail bombing of one person.
    window_started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    sends_in_window: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
