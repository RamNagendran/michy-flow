"""Excel exports: never for in-charges, and every one is in the audit trail."""

from httpx import AsyncClient

from tests.conftest import bearer
from tests.entry_helpers import team


async def test_exports_are_checked_and_recorded(client: AsyncClient) -> None:
    t = await team(client)
    body = {
        "name": "Purchases",
        "rows": 3,
        "filters": "Grade: A",
        "company_id": t.company["id"],
    }

    async def post(token: str, **extra) -> int:  # noqa: ANN003
        res = await client.post("/exports", json=body | extra, headers=bearer(token))
        return res.status_code

    assert await post(t.operator) == 403
    assert await post(t.operator, company_id=None) == 403
    assert await post(t.manager, company_id=None) == 403
    assert await post(t.manager, company_id=999_999) == 404
    assert await post(t.manager) == 204
    assert await post(t.finance) == 204
    assert await post(t.super_admin, company_id=None) == 204

    res = await client.get("/audit-logs?area=exports", headers=bearer(t.super_admin))
    logs = res.json()["items"]
    assert len(logs) == 3 and {log["action"] for log in logs} == {"exported"}
    assert logs[-1]["details"] == {"name": "Purchases", "rows": 3, "filters": "Grade: A"}
