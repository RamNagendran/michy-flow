"""Forgot password: a code by mail AND a code by SMS, both needed to set a new password.

Someone holding only the mailbox or only the phone cannot take over the account. The request
step never says whether the email exists (the router always answers the same), and a reset
signs the person out everywhere and tells them by mail."""

import logging

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models import User
from app.services import audit_service, otp_service
from app.services.auth_service import get_by_email, normalize_email
from app.services.otp_service import Purpose

logger = logging.getLogger(__name__)


def _log(db: AsyncSession, user: User, action: str, request: Request | None) -> None:
    audit_service.record(
        db,
        account_id=user.account_id,
        actor=user,
        action=action,
        entity_type="user",
        entity_id=user.id,
        request=request,
    )


async def _resettable(db: AsyncSession, email: str) -> User | None:
    user = await get_by_email(db, email)
    if not user or not user.is_active or not user.phone:
        return None
    return user


async def request_codes(
    db: AsyncSession, email: str, request: Request | None = None
) -> tuple[User, str, str] | None:
    """Returns (user, mail code, SMS code) to send, or None when nothing should be sent: no such
    active user, no mobile on file, or asked too soon. The caller answers the same either way."""
    email = normalize_email(email)
    user = await _resettable(db, email)
    if not user:
        logger.info("Password reset asked for an unknown, inactive or mobile-less account")
        return None
    user_id = user.id
    _log(db, user, "password_reset_code_sent", request)
    try:
        # issue_many() commits, saving the log row with the codes.
        email_code, phone_code = await otp_service.issue_many(
            db, (Purpose.RESET_EMAIL, email), (Purpose.RESET_PHONE, str(user.id))
        )
    except otp_service.OtpCooldownError:
        # Drops the unsent log row too; user is expired after this, so use the saved id.
        await db.rollback()
        logger.info("Password reset codes asked too often for user_id=%s", user_id)
        return None
    return user, email_code, phone_code


async def reset(
    db: AsyncSession,
    email: str,
    email_code: str,
    phone_code: str,
    new_password: str,
    request: Request | None = None,
) -> User:
    """Set the new password. Raises otp_service.InvalidOtpError unless both codes are right
    (also when the account does not exist, so the answer gives nothing away)."""
    email = normalize_email(email)
    user = await _resettable(db, email)
    if not user:
        raise otp_service.InvalidOtpError
    phone_target = str(user.id)
    try:
        await otp_service.check(db, Purpose.RESET_EMAIL, email, email_code)
        await otp_service.check(db, Purpose.RESET_PHONE, phone_target, phone_code)
    except otp_service.InvalidOtpError:
        _log(db, user, "password_reset_failed", request)
        await db.commit()
        raise
    await otp_service.consume(db, Purpose.RESET_EMAIL, email)
    await otp_service.consume(db, Purpose.RESET_PHONE, phone_target)
    user.password_hash = hash_password(new_password)
    user.must_change_password = False
    # Every open session and login ticket stops working at once.
    user.revoke_sessions()
    _log(db, user, "password_reset_by_codes", request)
    await db.commit()
    return user
