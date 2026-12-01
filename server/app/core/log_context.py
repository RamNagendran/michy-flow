"""Who and what each log line is about.

Every request gets a short reference id. It is sent back in the X-Request-ID header and in
5xx error bodies, so a user can read it out and we can find every log line for that request.
The signed-in user and the company are added to each line once the auth dependencies know them.
"""

import contextvars
import logging
import re
import uuid

# One mutable dict per request: the middleware creates it, auth dependencies fill it in.
# A dict (not separate vars) so values set inside the route are still seen by the middleware.
_context: contextvars.ContextVar[dict[str, str] | None] = contextvars.ContextVar(
    "log_context", default=None
)

_SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{6,64}$")

LOG_FORMAT = (
    "%(asctime)s %(levelname)s %(name)s"
    " [ref=%(request_id)s user=%(user_id)s co=%(company_id)s] %(message)s"
)


def start_request(incoming_id: str | None) -> str:
    """Begin a request's log context. Reuses a proxy's X-Request-ID when it looks safe."""
    request_id = (
        incoming_id if incoming_id and _SAFE_ID.match(incoming_id) else uuid.uuid4().hex[:10]
    )
    _context.set({"request_id": request_id})
    return request_id


def _set(key: str, value: object) -> None:
    ctx = _context.get()
    if ctx is not None:
        ctx[key] = str(value)


def set_user(user_id: int) -> None:
    _set("user_id", user_id)


def set_company(company_id: int) -> None:
    _set("company_id", company_id)


def current(key: str) -> str:
    ctx = _context.get()
    return ctx.get(key, "-") if ctx else "-"


class ContextFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = current("request_id")
        record.user_id = current("user_id")
        record.company_id = current("company_id")
        return True


def setup_logging() -> None:
    logging.basicConfig(level=logging.WARNING, format=LOG_FORMAT)
    for handler in logging.getLogger().handlers:
        handler.addFilter(ContextFilter())
    logging.getLogger("app").setLevel(logging.INFO)
    logging.getLogger("sqlalchemy").setLevel(logging.WARNING)
    # Our own access line (with user and company) replaces uvicorn's.
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
