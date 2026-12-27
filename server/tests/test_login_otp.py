from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import select, update

from app.core.db import SessionLocal
from app.core.security import create_login_ticket
from app.models import AuditLog, OtpCode, User
from tests.conftest import PHONE, bearer, require_login_code, signup, sms_code

EMAIL, PASSWORD = "priya@example.com", "correct-horse-battery"


async def _signup(client: AsyncClient, email: str = EMAIL) -> dict:
    """Sign up and turn the SMS code at login on for this person."""
    data = await signup(client, email=email)
    await require_login_code(client, data["access_token"], data["user"]["id"])
    return data


async def _start(client: AsyncClient, password: str = PASSWORD) -> dict:
    res = await client.post("/auth/login", json={"email": EMAIL, "password": password})
    assert res.status_code == 200, res.text
    return res.json()


async def _verify(client: AsyncClient, ticket: str, otp: str, **extra: str):
    return await client.post("/auth/login/verify", json={"ticket": ticket, "otp": otp, **extra})


async def test_code_is_off_by_default(client: AsyncClient, sms_outbox: list) -> None:
    await signup(client)
    sms_outbox.clear()
    res = await client.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert res.status_code == 200
    body = res.json()
    assert body["ticket"] is None and sms_outbox == []
    assert body["session"]["user"]["login_otp_required"] is False
    me = await client.get("/auth/me", headers=bearer(body["session"]["access_token"]))
    assert me.status_code == 200 and me.json()["last_login_at"] is not None


async def test_password_alone_gives_no_session(client: AsyncClient, sms_outbox: list) -> None:
    await _signup(client)
    sms_outbox.clear()
    body = await _start(client)
    assert body["session"] is None
    assert body["needs_phone"] is False and body["phone_masked"] == "******3210"
    assert sms_outbox == [{"to": PHONE, "code": sms_outbox[0]["code"]}]
    # The ticket is not a session.
    assert (await client.get("/auth/me", headers=bearer(body["ticket"]))).status_code == 401

    res = await _verify(client, body["ticket"], sms_code())
    assert res.status_code == 200, res.text
    me = await client.get("/auth/me", headers=bearer(res.json()["access_token"]))
    assert me.status_code == 200 and me.json()["last_login_at"] is not None


async def test_code_works_once(client: AsyncClient) -> None:
    await _signup(client)
    ticket = (await _start(client))["ticket"]
    code = sms_code()
    assert (await _verify(client, ticket, code)).status_code == 200
    assert (await _verify(client, ticket, code)).status_code == 400


async def test_wrong_code_locks_after_five_and_is_logged(client: AsyncClient) -> None:
    await _signup(client)
    ticket = (await _start(client))["ticket"]
    code = sms_code()
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        assert (await _verify(client, ticket, wrong)).status_code == 400
    assert (await _verify(client, ticket, code)).status_code == 400
    async with SessionLocal() as db:
        failed = (
            await db.scalars(select(AuditLog).where(AuditLog.action == "login_code_failed"))
        ).all()
    # Five wrong tries, plus the right code tried after the lock.
    assert len(failed) == 6
    assert code not in str([f.details for f in failed])


async def test_expired_code_rejected(client: AsyncClient) -> None:
    await _signup(client)
    ticket = (await _start(client))["ticket"]
    async with SessionLocal() as db:
        await db.execute(update(OtpCode).values(expires_at=OtpCode.expires_at - timedelta(hours=1)))
        await db.commit()
    assert (await _verify(client, ticket, sms_code())).status_code == 400


async def test_bad_or_stale_ticket_rejected(client: AsyncClient) -> None:
    data = await _signup(client)
    ticket = (await _start(client))["ticket"]
    code = sms_code()
    assert (await _verify(client, "garbage", code)).status_code == 401
    # An access token is not a login ticket.
    assert (await _verify(client, data["access_token"], code)).status_code == 401
    # A password change kills open tickets.
    await client.post(
        "/auth/change-password",
        headers=bearer(data["access_token"]),
        json={"current_password": PASSWORD, "new_password": "brand-new-password"},
    )
    assert (await _verify(client, ticket, code)).status_code == 401


async def test_code_is_bound_to_its_user(client: AsyncClient) -> None:
    await _signup(client)
    other = await _signup(client, email="other@example.com")
    ticket = (await _start(client))["ticket"]
    code = sms_code()
    # The other user's ticket cannot use Priya's code.
    other_ticket = create_login_ticket(user_id=other["user"]["id"], token_version=0)
    assert (await _verify(client, other_ticket, code)).status_code == 400
    assert (await _verify(client, ticket, code)).status_code == 200


async def test_resend_waits_a_minute(client: AsyncClient) -> None:
    await _signup(client)
    ticket = (await _start(client))["ticket"]
    res = await client.post("/auth/login/send-code", json={"ticket": ticket})
    assert res.status_code == 429
    async with SessionLocal() as db:
        await db.execute(update(OtpCode).values(sent_at=OtpCode.sent_at - timedelta(minutes=2)))
        await db.commit()
    res = await client.post("/auth/login/send-code", json={"ticket": ticket})
    assert res.status_code == 200
    assert (await _verify(client, ticket, sms_code())).status_code == 200


async def test_old_user_without_mobile_must_add_one(client: AsyncClient, sms_outbox: list) -> None:
    await _signup(client)
    async with SessionLocal() as db:
        await db.execute(update(User).values(phone=None, phone_verified_at=None))
        await db.commit()
    sms_outbox.clear()
    body = await _start(client)
    assert body["needs_phone"] is True and sms_outbox == []
    ticket = body["ticket"]

    res = await client.post("/auth/login/send-code", json={"ticket": ticket})
    assert res.status_code == 400
    res = await client.post(
        "/auth/login/send-code", json={"ticket": ticket, "phone": "+91 90807 16503"}
    )
    assert res.status_code == 200 and res.json()["phone_masked"] == "******6503"
    code = sms_code("9080716503")
    # The code is bound to the number it went to.
    assert (await _verify(client, ticket, code, phone="9123456780")).status_code == 400
    res = await _verify(client, ticket, code, phone="9080716503")
    assert res.status_code == 200
    assert res.json()["user"]["phone"] == "9080716503"
    async with SessionLocal() as db:
        user = await db.scalar(select(User))
    assert user is not None and user.phone_verified_at is not None


async def test_saved_mobile_cannot_be_swapped_at_login(client: AsyncClient) -> None:
    await _signup(client)
    ticket = (await _start(client))["ticket"]
    code = sms_code()
    # A phone sent along is ignored when one is on file: the code still goes to the saved one.
    res = await _verify(client, ticket, code, phone="9123456780")
    assert res.status_code == 200
    assert res.json()["user"]["phone"] == PHONE


async def test_old_user_with_code_off_adds_mobile_and_code_turns_on(
    client: AsyncClient, sms_outbox: list
) -> None:
    await signup(client)  # SMS code off
    async with SessionLocal() as db:
        await db.execute(update(User).values(phone=None, phone_verified_at=None))
        await db.commit()
    body = await _start(client)
    assert body["session"] is None and body["needs_phone"] is True
    await client.post(
        "/auth/login/send-code", json={"ticket": body["ticket"], "phone": "9080716503"}
    )
    res = await _verify(client, body["ticket"], sms_code("9080716503"), phone="9080716503")
    assert res.status_code == 200
    assert res.json()["user"]["login_otp_required"] is True
    # From now on the code is asked every login.
    assert (await _start(client))["session"] is None
