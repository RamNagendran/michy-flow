"""Login with an SMS code, and forgot password with a mail code plus an SMS code.

Login is two steps: POST /auth/login checks the password and returns a short-lived ticket
(no session yet) while the SMS code goes out; POST /auth/login/verify trades ticket + code for
the session. Forgot password always answers the same, so it never reveals who has an account."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.phone import mask_mobile
from app.core.rate_limit import limiter
from app.schemas.user import (
    ForgotPasswordRequest,
    LoginChallenge,
    LoginRequest,
    LoginSendCode,
    LoginVerify,
    ResetPasswordRequest,
    SignupOtpResponse,
    TokenResponse,
)
from app.services import (
    auth_service,
    email_service,
    email_templates,
    login_service,
    otp_service,
    password_reset_service,
    sms_service,
)

router = APIRouter(prefix="/auth", tags=["auth"])

_INVALID_CREDENTIALS = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password"
)
_TICKET_EXPIRED = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED, detail="Login timed out. Please sign in again."
)
_PHONE_REQUIRED = HTTPException(
    status_code=status.HTTP_400_BAD_REQUEST, detail="Enter your mobile number to get the code"
)
_WRONG_CODE = HTTPException(
    status_code=status.HTTP_400_BAD_REQUEST, detail="Wrong or expired code. Ask for a new code."
)


def _too_soon(exc: otp_service.OtpCooldownError) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Please wait {exc.wait_seconds} seconds before asking for a new code",
    )


def _challenge(ticket: str, phone: str | None) -> LoginChallenge:
    return LoginChallenge(
        ticket=ticket,
        needs_phone=phone is None,
        phone_masked=mask_mobile(phone) if phone else None,
        expires_in_minutes=otp_service.OTP_MINUTES,
        resend_after_seconds=otp_service.RESEND_SECONDS,
    )


@router.post("/login", response_model=LoginChallenge)
@limiter.limit("5/minute")
async def login(
    request: Request,
    data: LoginRequest,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> LoginChallenge:
    """Step 1: email + password. People without the SMS code turned on are signed in here.
    For the rest, the SMS code goes out at once when a mobile is on file."""
    try:
        user = await auth_service.check_password(db, data.email, data.password, request)
    except auth_service.InvalidCredentialsError as exc:
        raise _INVALID_CREDENTIALS from exc
    # People made before mobile numbers must add and verify one first, whatever the setting.
    if user.phone and not user.login_otp_required:
        user = await login_service.sign_in_without_code(db, user, request)
        return LoginChallenge(session=await auth_service.issue_tokens(db, user))
    ticket = login_service.make_ticket(user)
    if not user.phone:
        return _challenge(ticket, None)
    try:
        phone, code = await login_service.send_code(db, user, None, request)
        background.add_task(sms_service.send_otp, phone, code)
    except otp_service.OtpCooldownError:
        # A code sent moments ago is still good; the client can resend after the wait.
        pass
    return _challenge(ticket, user.phone)


@router.post("/login/send-code", response_model=LoginChallenge)
@limiter.limit("5/minute;20/hour")
async def login_send_code(
    request: Request,
    data: LoginSendCode,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> LoginChallenge:
    """Resend the code, or (first login without a mobile) send it to the number being added."""
    try:
        user = await login_service.user_from_ticket(db, data.ticket)
        phone, code = await login_service.send_code(db, user, data.phone, request)
    except login_service.LoginTicketError as exc:
        raise _TICKET_EXPIRED from exc
    except login_service.PhoneRequiredError as exc:
        raise _PHONE_REQUIRED from exc
    except otp_service.OtpCooldownError as exc:
        raise _too_soon(exc) from exc
    background.add_task(sms_service.send_otp, phone, code)
    return _challenge(data.ticket, phone)


@router.post("/login/verify", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login_verify(
    request: Request, data: LoginVerify, db: AsyncSession = Depends(get_db)
) -> TokenResponse:
    """Step 2: ticket + SMS code → the session."""
    try:
        user = await login_service.user_from_ticket(db, data.ticket)
        user = await login_service.verify(db, user, data.phone, data.otp, request)
    except login_service.LoginTicketError as exc:
        raise _TICKET_EXPIRED from exc
    except login_service.PhoneRequiredError as exc:
        raise _PHONE_REQUIRED from exc
    except otp_service.InvalidOtpError as exc:
        raise _WRONG_CODE from exc
    return await auth_service.issue_tokens(db, user)


@router.post(
    "/password/forgot", response_model=SignupOtpResponse, status_code=status.HTTP_202_ACCEPTED
)
@limiter.limit("5/hour")
async def forgot_password(
    request: Request,
    data: ForgotPasswordRequest,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> SignupOtpResponse:
    """Mail one code and SMS another, if the account exists. Always the same answer."""
    sent = await password_reset_service.request_codes(db, data.email, request)
    if sent:
        user, email_code, phone_code = sent
        mail = email_templates.reset_otp(user.full_name, email_code, otp_service.OTP_MINUTES)
        background.add_task(email_service.deliver, user.email, *mail)
        background.add_task(sms_service.send_otp, user.phone, phone_code)
    return SignupOtpResponse(
        expires_in_minutes=otp_service.OTP_MINUTES,
        resend_after_seconds=otp_service.RESEND_SECONDS,
    )


@router.post("/password/reset", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("10/hour")
async def reset_password(
    request: Request,
    data: ResetPasswordRequest,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Both codes right → new password, every session signed out, a mail tells the owner."""
    try:
        user = await password_reset_service.reset(
            db, data.email, data.email_otp, data.phone_otp, data.new_password, request
        )
    except otp_service.InvalidOtpError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Wrong or expired codes. Check the mail and SMS, or ask for new codes.",
        ) from exc
    background.add_task(
        email_service.deliver, user.email, *email_templates.password_changed(user.full_name)
    )
