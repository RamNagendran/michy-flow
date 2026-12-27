"""Second login step: an SMS code to the person's mobile on every fresh login.

After the password is right the client holds a short-lived login ticket (not a session). The
SMS code is bound to the user and the mobile it went to, so it cannot be used for any other
account, number or purpose. People made before mobile login add their number here: the same
code verifies it, and it is saved only once the code is right."""

from datetime import UTC, datetime

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.phone import mask_mobile
from app.core.security import InvalidTokenError, create_login_ticket, decode_login_ticket
from app.models import User
from app.services import audit_service, otp_service
from app.services.otp_service import Purpose


class LoginTicketError(Exception):
    """The ticket is missing, expired, tampered with, or the user changed since."""


class PhoneRequiredError(Exception):
    """This person has no mobile yet and none was given."""


def make_ticket(user: User) -> str:
    return create_login_ticket(user_id=user.id, token_version=user.token_version)


async def user_from_ticket(db: AsyncSession, ticket: str) -> User:
    try:
        payload = decode_login_ticket(ticket)
    except InvalidTokenError as exc:
        raise LoginTicketError from exc
    user = await db.get(User, payload["user_id"])
    # token_version moves on password change, reset and deactivation, killing open tickets.
    if not user or not user.is_active or user.token_version != payload["tv"]:
        raise LoginTicketError
    return user


def _phone_for(user: User, given: str | None) -> str:
    """The saved mobile always wins; a given one is used only to add a first number."""
    phone = user.phone or given
    if not phone:
        raise PhoneRequiredError
    return phone


def _target(user: User, phone: str) -> str:
    return f"{user.id}:{phone}"


def _log(db: AsyncSession, user: User, action: str, request: Request | None, **details) -> None:
    audit_service.record(
        db,
        account_id=user.account_id,
        actor=user,
        action=action,
        entity_type="user",
        entity_id=user.id,
        details=details or None,
        request=request,
    )


async def sign_in_without_code(
    db: AsyncSession, user: User, request: Request | None = None
) -> User:
    """For people the SMS code is not turned on for: the right password is enough."""
    user.last_login_at = datetime.now(UTC)
    _log(db, user, "login", request, by="password")
    await db.commit()
    await db.refresh(user, ["account", "memberships"])
    return user


async def send_code(
    db: AsyncSession, user: User, given_phone: str | None, request: Request | None = None
) -> tuple[str, str]:
    """Make a login code. Returns (mobile, code) for the caller to SMS after the response.
    Raises otp_service.OtpCooldownError when asked too soon or too often."""
    phone = _phone_for(user, given_phone)
    _log(db, user, "login_code_sent", request, phone=mask_mobile(phone))
    # issue() commits, saving the log row with the code.
    code = await otp_service.issue(db, Purpose.LOGIN, _target(user, phone))
    return phone, code


async def verify(
    db: AsyncSession,
    user: User,
    given_phone: str | None,
    code: str,
    request: Request | None = None,
) -> User:
    """Finish the login. Raises otp_service.InvalidOtpError on a wrong or expired code."""
    phone = _phone_for(user, given_phone)
    target = _target(user, phone)
    try:
        await otp_service.check(db, Purpose.LOGIN, target, code)
    except otp_service.InvalidOtpError:
        _log(db, user, "login_code_failed", request, phone=mask_mobile(phone))
        await db.commit()
        raise
    await otp_service.consume(db, Purpose.LOGIN, target)
    details: dict = {"by": "sms_code"}
    if not user.phone:
        user.phone = phone
        details["mobile_added"] = mask_mobile(phone)
        # Adding the mobile at login turns the SMS code on for them from now on.
        if not user.login_otp_required:
            user.login_otp_required = True
            details["login_code_turned_on"] = True
    # The right code proves this number, also one an admin typed in.
    user.phone_verified_at = datetime.now(UTC)
    user.last_login_at = datetime.now(UTC)
    _log(db, user, "login", request, **details)
    await db.commit()
    await db.refresh(user, ["account", "memberships"])
    return user
