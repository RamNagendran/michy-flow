from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import select, update

from app.core.db import SessionLocal
from app.models import AuditLog, OtpCode, User
from tests.conftest import otp_from, signup, sms_code

EMAIL = "meena@example.com"
PHONE = "9080716503"
BODY = {
    "account_name": "Meena Rubbers",
    "full_name": "Meena Raj",
    "email": EMAIL,
    "phone": PHONE,
    "password": "correct-horse-battery",
}


async def _ask(client: AsyncClient, email: str = EMAIL, phone: str = PHONE) -> int:
    res = await client.post(
        "/auth/signup/otp", json={"email": email, "phone": phone, "full_name": "Meena Raj"}
    )
    return res.status_code


def _codes(outbox: list[dict]) -> dict:
    return {"email_otp": otp_from(outbox, EMAIL), "phone_otp": sms_code(PHONE)}


async def test_mail_and_sms_codes_then_signup(
    client: AsyncClient, outbox: list[dict], sms_outbox: list[dict]
) -> None:
    assert await _ask(client) == 202
    assert len(outbox) == 1 and len(sms_outbox) == 1
    mail, code = outbox[0], otp_from(outbox, EMAIL)
    assert mail["to"] == EMAIL and code in mail["html"] and "Hi Meena," in mail["text"]
    assert sms_outbox[0]["to"] == PHONE
    # The two codes are made separately.
    assert len(sms_outbox[0]["code"]) == 6

    res = await client.post("/auth/signup", json={**BODY, **_codes(outbox)})
    assert res.status_code == 201, res.text
    assert res.json()["user"]["phone"] == PHONE
    assert outbox[-1]["subject"] == "Welcome to Michy Group of Companies"

    async with SessionLocal() as db:
        # Both codes are used up, the mobile is saved as verified, and the sign-up is logged.
        assert await db.scalar(select(OtpCode)) is None
        user = await db.scalar(select(User))
        assert user is not None and user.phone_verified_at is not None
        log = await db.scalar(select(AuditLog).where(AuditLog.action == "signup"))
        assert log is not None and log.details == {"email_verified": True, "phone_verified": True}


async def test_phone_is_normalized_and_checked(client: AsyncClient, sms_outbox: list) -> None:
    assert await _ask(client, phone="+91 90807 16503") == 202
    assert sms_outbox[-1]["to"] == PHONE
    assert await _ask(client, email="b@example.com", phone="12345") == 422
    assert await _ask(client, email="c@example.com", phone="5080716503") == 422


async def test_both_codes_needed(client: AsyncClient, outbox: list[dict]) -> None:
    await _ask(client)
    codes = _codes(outbox)
    wrong = lambda c: "000000" if c != "000000" else "111111"  # noqa: E731
    for key in ("phone_otp", "email_otp"):
        body = {**BODY, **codes, key: wrong(codes[key])}
        assert (await client.post("/auth/signup", json=body)).status_code == 400
    res = await client.post("/auth/signup", json={**BODY, **codes})
    assert res.status_code == 201


async def test_codes_are_stored_only_as_hash(client: AsyncClient, outbox: list[dict]) -> None:
    await _ask(client)
    codes = _codes(outbox)
    async with SessionLocal() as db:
        rows = (await db.scalars(select(OtpCode))).all()
    assert {r.purpose for r in rows} == {"signup_email", "signup_phone"}
    for row in rows:
        assert codes["email_otp"] not in row.code_hash and codes["phone_otp"] not in row.code_hash


async def test_wrong_code_locks_after_five(client: AsyncClient, outbox: list[dict]) -> None:
    await _ask(client)
    codes = _codes(outbox)
    wrong = "000000" if codes["email_otp"] != "000000" else "111111"
    for _ in range(5):
        res = await client.post("/auth/signup", json={**BODY, **codes, "email_otp": wrong})
        assert res.status_code == 400
    # Even the right code no longer works after five wrong tries.
    res = await client.post("/auth/signup", json={**BODY, **codes})
    assert res.status_code == 400


async def test_expired_code_rejected(client: AsyncClient, outbox: list[dict]) -> None:
    await _ask(client)
    async with SessionLocal() as db:
        await db.execute(update(OtpCode).values(expires_at=OtpCode.expires_at - timedelta(hours=1)))
        await db.commit()
    res = await client.post("/auth/signup", json={**BODY, **_codes(outbox)})
    assert res.status_code == 400


async def test_signup_without_asking_for_codes_rejected(client: AsyncClient) -> None:
    res = await client.post(
        "/auth/signup", json={**BODY, "email_otp": "123456", "phone_otp": "123456"}
    )
    assert res.status_code == 400


async def test_resend_waits_a_minute_and_is_capped_per_hour(client: AsyncClient) -> None:
    assert await _ask(client) == 202
    assert await _ask(client) == 429

    async def _age_last_send() -> None:
        async with SessionLocal() as db:
            await db.execute(update(OtpCode).values(sent_at=OtpCode.sent_at - timedelta(minutes=2)))
            await db.commit()

    for _ in range(4):
        await _age_last_send()
        assert await _ask(client) == 202
    # Five sends in the hour: no more until the hour is over, so nobody can be SMS-bombed.
    await _age_last_send()
    assert await _ask(client) == 429


async def test_no_code_for_registered_email(client: AsyncClient, outbox: list[dict]) -> None:
    await signup(client, email=EMAIL)
    sent = len(outbox)
    assert await _ask(client, "MEENA@example.com") == 409
    assert len(outbox) == sent


async def test_otp_request_closed_with_signup(client: AsyncClient) -> None:
    from app.core.config import settings

    settings.ALLOW_SIGNUP = False
    try:
        assert await _ask(client) == 403
    finally:
        settings.ALLOW_SIGNUP = True
