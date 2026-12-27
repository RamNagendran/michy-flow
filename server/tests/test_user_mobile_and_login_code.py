from httpx import AsyncClient
from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import AuditLog, User
from tests.conftest import bearer, create_user, login_new_user, signup, sms_code


async def _admin_and_user(client: AsyncClient, **extra: object) -> tuple[str, dict]:
    admin = (await signup(client))["access_token"]
    created = await create_user(client, admin, "ravi@example.com", global_role="ceo", **extra)
    return admin, created


async def test_admin_changes_a_mobile_number(client: AsyncClient) -> None:
    admin, created = await _admin_and_user(client)
    user_id = created["user"]["id"]
    res = await client.patch(
        f"/users/{user_id}", json={"phone": "+91 90807 16503"}, headers=bearer(admin)
    )
    assert res.status_code == 200, res.text
    assert res.json()["phone"] == "9080716503"
    async with SessionLocal() as db:
        user = await db.get(User, user_id)
        log = await db.scalar(
            select(AuditLog).where(AuditLog.action == "user_updated").order_by(AuditLog.id.desc())
        )
    # Typed by an admin, so not verified until an SMS code to it is entered right.
    assert user is not None and user.phone_verified_at is None
    assert log is not None and log.details["changes"]["phone"][1] == "******6503"
    assert "9080716503" not in str(log.details)


async def test_bad_mobile_number_rejected(client: AsyncClient) -> None:
    admin, created = await _admin_and_user(client)
    res = await client.patch(
        f"/users/{created['user']['id']}", json={"phone": "12345"}, headers=bearer(admin)
    )
    assert res.status_code == 422


async def test_login_code_can_be_turned_on_when_adding(client: AsyncClient) -> None:
    _, created = await _admin_and_user(client, login_otp_required=True)
    assert created["user"]["login_otp_required"] is True
    res = await client.post(
        "/auth/login",
        json={"email": "ravi@example.com", "password": created["temporary_password"]},
    )
    assert res.json()["session"] is None and res.json()["ticket"]


async def test_login_code_turned_on_and_off_later(client: AsyncClient) -> None:
    admin, created = await _admin_and_user(client)
    token = await login_new_user(client, created)
    assert token
    user_id = created["user"]["id"]
    body = {"email": "ravi@example.com", "password": "a-proper-password"}

    res = await client.patch(
        f"/users/{user_id}", json={"login_otp_required": True}, headers=bearer(admin)
    )
    assert res.status_code == 200 and res.json()["login_otp_required"] is True
    challenge = (await client.post("/auth/login", json=body)).json()
    assert challenge["session"] is None
    code = sms_code(created["user"]["phone"])
    verified = await client.post(
        "/auth/login/verify", json={"ticket": challenge["ticket"], "otp": code}
    )
    assert verified.status_code == 200

    await client.patch(
        f"/users/{user_id}", json={"login_otp_required": False}, headers=bearer(admin)
    )
    assert (await client.post("/auth/login", json=body)).json()["session"] is not None


async def test_code_goes_to_the_new_number_and_verifies_it(client: AsyncClient) -> None:
    admin, created = await _admin_and_user(client, login_otp_required=True)
    user_id = created["user"]["id"]
    await client.patch(f"/users/{user_id}", json={"phone": "9080716503"}, headers=bearer(admin))
    challenge = (
        await client.post(
            "/auth/login",
            json={"email": "ravi@example.com", "password": created["temporary_password"]},
        )
    ).json()
    assert challenge["phone_masked"] == "******6503"
    res = await client.post(
        "/auth/login/verify", json={"ticket": challenge["ticket"], "otp": sms_code("9080716503")}
    )
    assert res.status_code == 200
    async with SessionLocal() as db:
        user = await db.get(User, user_id)
    assert user is not None and user.phone_verified_at is not None


async def test_super_admin_turns_own_code_on_and_off(client: AsyncClient) -> None:
    admin = (await signup(client))["access_token"]
    me = (await client.get("/auth/me", headers=bearer(admin))).json()
    for value in (True, False):
        res = await client.patch(
            f"/users/{me['id']}", json={"login_otp_required": value}, headers=bearer(admin)
        )
        assert res.status_code == 200 and res.json()["login_otp_required"] is value
