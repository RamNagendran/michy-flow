"""One-time codes for sign-up, adding a person, login and password reset.

Codes are 6 random digits, stored only as a keyed hash bound to their purpose and target, work
for a few minutes, stop working after a few wrong tries, and are deleted once used. Sends to one
target are spaced out and capped per hour, so nobody can be flooded with SMS or mails."""

import hashlib
import hmac
import secrets
from datetime import timedelta
from enum import StrEnum

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import now
from app.core.config import settings
from app.models import OtpCode

OTP_MINUTES = 10
MAX_ATTEMPTS = 5
RESEND_SECONDS = 60
MAX_SENDS_PER_HOUR = 5


class Purpose(StrEnum):
    SIGNUP_EMAIL = "signup_email"
    SIGNUP_PHONE = "signup_phone"
    MEMBER_EMAIL = "member_email"
    MEMBER_PHONE = "member_phone"
    LOGIN = "login"
    RESET_EMAIL = "reset_email"
    RESET_PHONE = "reset_phone"


class OtpCooldownError(Exception):
    def __init__(self, wait_seconds: int) -> None:
        self.wait_seconds = wait_seconds


class InvalidOtpError(Exception):
    pass


def _hash(purpose: Purpose, target: str, code: str) -> str:
    message = f"{purpose}|{target}|{code}".encode()
    return hmac.new(settings.JWT_SECRET.encode(), message, hashlib.sha256).hexdigest()


def _wait_seconds(db_row: OtpCode) -> int:
    """Seconds until another code may be sent to this target; 0 when it may be sent now."""
    t = now()
    waited = (t - db_row.sent_at).total_seconds()
    if waited < RESEND_SECONDS:
        return int(RESEND_SECONDS - waited) + 1
    window_age = (t - db_row.window_started_at).total_seconds()
    if window_age < 3600 and db_row.sends_in_window >= MAX_SENDS_PER_HOUR:
        return int(3600 - window_age) + 1
    return 0


async def issue(db: AsyncSession, purpose: Purpose, target: str) -> str:
    """Make a new code, replacing any earlier one for the same purpose and target.
    Returns the code to send. Raises OtpCooldownError when asked too soon or too often."""
    current = await db.scalar(
        select(OtpCode).where(OtpCode.purpose == purpose, OtpCode.target == target)
    )
    window_start, sends = now(), 1
    if current:
        if wait := _wait_seconds(current):
            raise OtpCooldownError(wait)
        if (now() - current.window_started_at).total_seconds() < 3600:
            window_start, sends = current.window_started_at, current.sends_in_window + 1
    code = f"{secrets.randbelow(1_000_000):06d}"
    values = {
        "code_hash": _hash(purpose, target, code),
        "expires_at": now() + timedelta(minutes=OTP_MINUTES),
        "attempts": 0,
        "sent_at": now(),
        "window_started_at": window_start,
        "sends_in_window": sends,
    }
    await db.execute(
        insert(OtpCode)
        .values(purpose=purpose, target=target, **values)
        .on_conflict_do_update(constraint="uq_otp_codes_purpose_target", set_=values)
    )
    await db.commit()
    return code


async def issue_many(db: AsyncSession, *wanted: tuple[Purpose, str]) -> list[str]:
    """Issue several codes together (e.g. mail + SMS), or none: the waits are checked first,
    so one code is never replaced while its partner is refused."""
    waits = []
    for purpose, target in wanted:
        row = await db.scalar(
            select(OtpCode).where(OtpCode.purpose == purpose, OtpCode.target == target)
        )
        waits.append(_wait_seconds(row) if row else 0)
    if max(waits, default=0):
        raise OtpCooldownError(max(waits))
    return [await issue(db, purpose, target) for purpose, target in wanted]


async def check(db: AsyncSession, purpose: Purpose, target: str, code: str) -> None:
    """Raise InvalidOtpError unless the code is right. A wrong try is counted and saved at once.
    The caller deletes the code (consume) in the same transaction that uses it."""
    row = await db.scalar(
        select(OtpCode)
        .where(OtpCode.purpose == purpose, OtpCode.target == target)
        .with_for_update()
    )
    if not row or row.expires_at < now() or row.attempts >= MAX_ATTEMPTS:
        raise InvalidOtpError
    if not hmac.compare_digest(row.code_hash, _hash(purpose, target, code)):
        row.attempts += 1
        await db.commit()
        raise InvalidOtpError


async def consume(db: AsyncSession, purpose: Purpose, target: str) -> None:
    await db.execute(delete(OtpCode).where(OtpCode.purpose == purpose, OtpCode.target == target))
