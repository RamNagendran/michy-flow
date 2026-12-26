from httpx import AsyncClient
from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import AuditLog
from tests.conftest import PHONE, bearer, login, require_login_code, signup, sms_code

EMAIL = "priya@example.com"
NEW = "a-brand-new-password"


async def _forgot(client: AsyncClient, email: str = EMAIL):
    return await client.post("/auth/password/forgot", json={"email": email})


async def _reset(client: AsyncClient, email_otp: str, phone_otp: str, email: str = EMAIL):
    body = {"email": email, "email_otp": email_otp, "phone_otp": phone_otp, "new_password": NEW}
    return await client.post("/auth/password/reset", json=body)


def _reset_mail_code(outbox: list[dict]) -> str:
    mail = next(m for m in reversed(outbox) if "password reset code" in m["subject"])
    return mail["subject"].split(" ", 1)[0]


async def test_reset_with_both_codes(
    client: AsyncClient, outbox: list[dict], sms_outbox: list[dict]
) -> None:
    data = await signup(client)
    sms_outbox.clear()
    res = await _forgot(client)
    assert res.status_code == 202
    assert sms_outbox[-1]["to"] == PHONE
    res = await _reset(client, _reset_mail_code(outbox), sms_code())
    assert res.status_code == 204, res.text
    # Every old session is signed out, the owner is told, and the new password works.
    assert (await client.get("/auth/me", headers=bearer(data["access_token"]))).status_code == 401
    assert outbox[-1]["subject"] == "Your Michy Group of Companies password was changed"
    old = await client.post(
        "/auth/login", json={"email": EMAIL, "password": "correct-horse-battery"}
    )
    assert old.status_code == 401
    assert await login(client, EMAIL, NEW)
    async with SessionLocal() as db:
        actions = (await db.scalars(select(AuditLog.action))).all()
    assert "password_reset_code_sent" in actions and "password_reset_by_codes" in actions


async def test_one_code_is_not_enough(client: AsyncClient, outbox: list[dict]) -> None:
    await signup(client)
    await _forgot(client)
    mail_code, sms = _reset_mail_code(outbox), sms_code()
    wrong = lambda c: "000000" if c != "000000" else "111111"  # noqa: E731
    assert (await _reset(client, mail_code, wrong(sms))).status_code == 400
    assert (await _reset(client, wrong(mail_code), sms)).status_code == 400
    assert (await _reset(client, mail_code, sms)).status_code == 204


async def test_unknown_email_gets_the_same_answer(
    client: AsyncClient, outbox: list[dict], sms_outbox: list[dict]
) -> None:
    await signup(client)
    outbox.clear()
    sms_outbox.clear()
    known, unknown = await _forgot(client), await _forgot(client, "ghost@example.com")
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert [m["to"] for m in outbox] == [EMAIL]
    # Asking again too soon is also answered the same, and sends nothing new.
    again = await _forgot(client)
    assert again.status_code == 202 and len(outbox) == 1 and len(sms_outbox) == 1
    bad = await _reset(client, "123456", "123456", email="ghost@example.com")
    assert bad.status_code == 400


async def test_login_code_cannot_reset_password(client: AsyncClient, outbox: list[dict]) -> None:
    data = await signup(client)
    await require_login_code(client, data["access_token"], data["user"]["id"])
    await _forgot(client)
    mail_code = _reset_mail_code(outbox)
    # A login code sent after the reset code is for another purpose.
    await client.post("/auth/login", json={"email": EMAIL, "password": "correct-horse-battery"})
    login_code = sms_code()
    res = await _reset(client, mail_code, login_code)
    assert res.status_code == 400


async def test_deactivated_user_cannot_reset(client: AsyncClient, outbox: list[dict]) -> None:
    from sqlalchemy import update

    from app.models import User

    await signup(client)
    async with SessionLocal() as db:
        await db.execute(update(User).values(is_active=False))
        await db.commit()
    outbox.clear()
    assert (await _forgot(client)).status_code == 202
    assert outbox == []
