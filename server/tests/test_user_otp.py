from httpx import AsyncClient
from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import AuditLog, OtpCode
from tests.conftest import bearer, create_user, login, otp_from, signup, sms_code

EMAIL = "ravi@example.com"
PHONE = "9123456780"
BODY = {"email": EMAIL, "phone": PHONE, "full_name": "Ravi Kumar", "global_role": "ceo"}


async def _admin(client: AsyncClient) -> str:
    return (await signup(client))["access_token"]


async def _send(client: AsyncClient, token: str, email: str = EMAIL) -> int:
    res = await client.post(
        "/users/otp",
        json={"email": email, "phone": PHONE, "full_name": "Ravi Kumar"},
        headers=bearer(token),
    )
    return res.status_code


def _codes(outbox: list[dict]) -> dict:
    return {"email_otp": otp_from(outbox, EMAIL), "phone_otp": sms_code(PHONE)}


async def test_codes_then_create_sends_welcome_with_password(
    client: AsyncClient, outbox: list[dict], sms_outbox: list[dict]
) -> None:
    admin = await _admin(client)
    assert await _send(client, admin) == 202
    mail = outbox[-1]
    assert mail["to"] == EMAIL and mail["subject"].endswith("verification code")
    assert sms_outbox[-1]["to"] == PHONE
    # The person is told who is adding them and to which organisation.
    assert "Priya Sundar" in mail["text"] and "Acme Rubbers" in mail["text"]
    codes = _codes(outbox)

    res = await client.post("/users", json={**BODY, **codes}, headers=bearer(admin))
    assert res.status_code == 201, res.text
    assert res.json()["user"]["phone"] == PHONE
    password = res.json()["temporary_password"]
    welcome = outbox[-1]
    assert welcome["subject"] == "Welcome to Acme Rubbers on Michy Group of Companies"
    assert password in welcome["text"]

    async with SessionLocal() as db:
        assert await db.scalar(select(OtpCode)) is None
        actions = (await db.scalars(select(AuditLog.action).order_by(AuditLog.id))).all()
        created = await db.scalar(select(AuditLog).where(AuditLog.action == "user_created"))
    assert "user_code_sent" in actions
    assert created is not None and created.details["phone_verified"] is True
    # Neither the codes nor the password are written to the log.
    for secret in (*codes.values(), password):
        assert secret not in str(created.details)


async def test_wrong_phone_code_rejected(client: AsyncClient, outbox: list[dict]) -> None:
    admin = await _admin(client)
    await _send(client, admin)
    codes = _codes(outbox)
    wrong = "000000" if codes["phone_otp"] != "000000" else "111111"
    res = await client.post(
        "/users", json={**BODY, **codes, "phone_otp": wrong}, headers=bearer(admin)
    )
    assert res.status_code == 400
    assert res.json()["code"] == "invalid_otp"


async def test_signup_code_does_not_work_for_adding_a_person(
    client: AsyncClient, outbox: list[dict]
) -> None:
    admin = await _admin(client)
    # A sign-up code for the same email and mobile is a different purpose.
    await client.post("/auth/signup/otp", json={"email": EMAIL, "phone": PHONE})
    codes = _codes(outbox)
    res = await client.post("/users", json={**BODY, **codes}, headers=bearer(admin))
    assert res.status_code == 400


async def test_no_code_for_existing_user(client: AsyncClient, outbox: list[dict]) -> None:
    admin = await _admin(client)
    await create_user(client, admin, EMAIL, global_role="ceo")
    sent = len(outbox)
    assert await _send(client, admin, "RAVI@example.com") == 409
    assert len(outbox) == sent


async def test_resend_waits_a_minute(client: AsyncClient) -> None:
    admin = await _admin(client)
    assert await _send(client, admin) == 202
    assert await _send(client, admin) == 429


async def test_only_user_managers_can_send_codes(client: AsyncClient) -> None:
    admin = await _admin(client)
    created = await create_user(client, admin, "ceo@example.com", global_role="ceo")
    tokens = await login(client, "ceo@example.com", created["temporary_password"])
    assert await _send(client, tokens["access_token"]) == 403
