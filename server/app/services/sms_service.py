"""Sends OTP SMS through MSG91's Flow API with the DLT-approved template. Runs as a background
task after the response, so a slow or failed send never holds up the request; failures are
logged. The code itself is never logged when a key is set."""

import logging

import httpx

from app.core.config import settings
from app.core.phone import mask_mobile

logger = logging.getLogger("app.sms")

MSG91_FLOW_URL = "https://control.msg91.com/api/v5/flow"


async def send_otp(phone: str, code: str) -> None:
    if not settings.MSG91_AUTH_KEY:
        # Local development without a key: show the code in the log instead.
        logger.warning("SMS not sent (no MSG91_AUTH_KEY) to=%s code=%s", phone, code)
        return
    body = {
        "template_id": settings.MSG91_OTP_TEMPLATE_ID,
        "short_url": "0",
        # "otp" fills ##otp## in the template.
        "recipients": [{"mobiles": f"91{phone}", "otp": code}],
    }
    headers = {"authkey": settings.MSG91_AUTH_KEY, "accept": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.post(MSG91_FLOW_URL, json=body, headers=headers)
        if res.status_code >= 300 or '"type":"error"' in res.text.replace(" ", ""):
            logger.error(
                "MSG91 rejected SMS to=%s status=%s body=%s",
                mask_mobile(phone),
                res.status_code,
                res.text[:300],
            )
        else:
            logger.info("SMS code sent to=%s", mask_mobile(phone))
    except httpx.HTTPError:
        logger.exception("Could not reach MSG91 to send SMS to=%s", mask_mobile(phone))
