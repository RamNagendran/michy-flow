from datetime import UTC, datetime

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import log_db_conflict
from app.core.security import (
    InvalidTokenError,
    create_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models import Account, User
from app.models.enums import GlobalRole
from app.schemas.user import SignupRequest, TokenResponse
from app.services import audit_service, catalog_service, otp_service
from app.services.access_service import build_user_read
from app.services.otp_service import Purpose


class InvalidCredentialsError(Exception):
    pass


class EmailAlreadyRegisteredError(Exception):
    pass


def normalize_email(email: str) -> str:
    return email.strip().lower()


async def issue_tokens(db: AsyncSession, user: User) -> TokenResponse:
    claims = {
        "user_id": user.id,
        "account_id": user.account_id,
        "token_version": user.token_version,
    }
    return TokenResponse(
        access_token=create_token(**claims, token_type="access"),
        refresh_token=create_token(**claims, token_type="refresh"),
        expires_in=settings.JWT_EXPIRE_HOURS * 3600,
        user=await build_user_read(db, user),
    )


async def get_by_email(db: AsyncSession, email: str) -> User | None:
    """The user who signs in with this email: the active one, else the latest deactivated one."""
    query = select(User).where(User.email == normalize_email(email))
    return await db.scalar(query.order_by(User.is_active.desc(), User.id.desc()).limit(1))


async def email_in_use(db: AsyncSession, email: str) -> bool:
    """An active user has this email. A deactivated user's email may be used again."""
    query = select(User.id).where(User.email == normalize_email(email), User.is_active)
    return await db.scalar(query.limit(1)) is not None


async def request_signup_otp(db: AsyncSession, email: str, phone: str) -> tuple[str, str]:
    """Make the two sign-up codes for an email that has no account yet: one to mail, one to SMS.
    Returns (email code, phone code)."""
    email = normalize_email(email)
    if await email_in_use(db, email):
        raise EmailAlreadyRegisteredError
    email_code, phone_code = await otp_service.issue_many(
        db, (Purpose.SIGNUP_EMAIL, email), (Purpose.SIGNUP_PHONE, phone)
    )
    return email_code, phone_code


async def signup(db: AsyncSession, data: SignupRequest, request: Request | None = None) -> User:
    """Create a new organisation (account) with the signing-up person as its Super Admin.
    Both codes (mail and SMS) must be right; they are used up in the same transaction."""
    email = normalize_email(data.email)
    if await email_in_use(db, email):
        raise EmailAlreadyRegisteredError
    await otp_service.check(db, Purpose.SIGNUP_EMAIL, email, data.email_otp)
    await otp_service.check(db, Purpose.SIGNUP_PHONE, data.phone, data.phone_otp)
    account = Account(name=data.account_name.strip())
    user = User(
        account=account,
        email=email,
        phone=data.phone,
        phone_verified_at=datetime.now(UTC),
        full_name=data.full_name.strip(),
        password_hash=hash_password(data.password),
        global_role=GlobalRole.SUPER_ADMIN,
    )
    db.add(account)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        log_db_conflict(exc, "email_registered")
        raise EmailAlreadyRegisteredError from exc
    await otp_service.consume(db, Purpose.SIGNUP_EMAIL, email)
    await otp_service.consume(db, Purpose.SIGNUP_PHONE, data.phone)
    catalog_service.seed(db, account.id)
    audit_service.record(
        db,
        account_id=account.id,
        actor=user,
        action="signup",
        entity_type="account",
        entity_id=account.id,
        details={"email_verified": True, "phone_verified": True},
        request=request,
    )
    await db.commit()
    await db.refresh(user, ["account", "memberships"])
    return user


async def check_password(
    db: AsyncSession, email: str, password: str, request: Request | None = None
) -> User:
    """First login step. Only checks the password; the login finishes after the SMS code
    (login_service), which is when last_login_at and the "login" log entry are written."""
    user = await get_by_email(db, email)
    # verify_password runs even when the user is missing, so timing doesn't reveal the email.
    password_ok = verify_password(password, user.password_hash if user else None)
    if not user or not password_ok or not user.is_active:
        if user:
            audit_service.record(
                db,
                account_id=user.account_id,
                actor=user,
                action="login_failed",
                entity_type="user",
                entity_id=user.id,
                request=request,
            )
            await db.commit()
        raise InvalidCredentialsError
    return user


async def user_from_refresh_token(db: AsyncSession, refresh_token: str) -> User:
    try:
        payload = decode_token(refresh_token, "refresh")
    except InvalidTokenError as exc:
        raise InvalidCredentialsError from exc
    user = await db.get(User, payload["user_id"])
    if (
        not user
        or not user.is_active
        or user.account_id != payload["account_id"]
        or user.token_version != payload["tv"]
    ):
        raise InvalidCredentialsError
    return user


async def change_password(
    db: AsyncSession,
    user: User,
    current_password: str,
    new_password: str,
    request: Request | None = None,
) -> User:
    """Replace the password and end every other session. The caller issues fresh tokens."""
    if not verify_password(current_password, user.password_hash):
        raise InvalidCredentialsError
    user.password_hash = hash_password(new_password)
    user.must_change_password = False
    user.revoke_sessions()
    audit_service.record(
        db,
        account_id=user.account_id,
        actor=user,
        action="password_changed",
        entity_type="user",
        entity_id=user.id,
        request=request,
    )
    await db.commit()
    await db.refresh(user, ["account", "memberships"])
    return user
