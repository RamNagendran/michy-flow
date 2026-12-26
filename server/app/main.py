import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import text

from app.core import error_handlers, log_context
from app.core.config import settings
from app.core.db import engine
from app.core.migrations import migrate_to_head
from app.core.rate_limit import limiter
from app.realtime import socket as realtime_socket
from app.routers import (
    analytics,
    audit,
    auth,
    auth_otp,
    catalog,
    companies,
    debit_notes,
    documents,
    entries,
    exports,
    health,
    parties,
    plant,
    stock,
    users,
    wastage,
)
from app.workers import WORKERS, Worker

log_context.setup_logging()

logger = logging.getLogger("app")
access_logger = logging.getLogger("app.access")

# Every API should answer in milliseconds; anything slower is logged.
SLOW_REQUEST_MS = 1000

# Polled every few seconds by Docker; logging it would bury everything else.
QUIET_PATHS = {"/health"}

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    db_ok = False
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        db_ok = True
        logger.info("Database connection OK")
    except Exception:
        # Keep serving so /health can report the problem instead of crash-looping.
        logger.exception("Database connection check failed at startup")

    if db_ok and settings.AUTO_MIGRATE:
        # A failed migration stops startup: serving on a half-updated schema would be worse.
        await migrate_to_head()

    started: list[Worker] = []
    for worker in WORKERS:
        try:
            await worker.start()
            started.append(worker)
            logger.info("Started worker %s", worker.name)
        except Exception:
            logger.exception("Worker %s failed to start", worker.name)

    yield

    for worker in reversed(started):
        try:
            await worker.stop()
        except Exception:
            logger.exception("Worker %s failed to stop cleanly", worker.name)
    await engine.dispose()


def create_app() -> FastAPI:
    docs = settings.is_development
    app = FastAPI(
        title="Michy Flow API",
        lifespan=lifespan,
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )

    app.state.limiter = limiter
    error_handlers.register(app)

    # Starlette runs the last-added middleware first, so CORS wraps everything
    # (429s and errors still carry CORS headers).
    app.add_middleware(SlowAPIMiddleware)

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = log_context.start_request(request.headers.get("x-request-id"))
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            # A bug nobody handled: full traceback to the log, a plain message to the user.
            logger.exception("Unhandled error in %s %s", request.method, request.url.path)
            response = error_handlers.server_error_response(
                500, error_handlers.SERVER_ERROR_MESSAGE, "server_error"
            )
        ms = (time.perf_counter() - started) * 1000
        response.headers["Server-Timing"] = f"app;dur={ms:.0f}"
        response.headers["X-Request-ID"] = request_id
        # One line per request. Never the body or query string (passwords, OTPs).
        if request.url.path not in QUIET_PATHS:
            slow = ms > SLOW_REQUEST_MS
            level = logging.WARNING if slow or response.status_code >= 500 else logging.INFO
            access_logger.log(
                level,
                "%s %s %s %.0f ms%s",
                request.method,
                request.url.path,
                response.status_code,
                ms,
                " (slow)" if slow else "",
            )
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(auth_otp.router)
    app.include_router(catalog.router)
    app.include_router(companies.router)
    app.include_router(users.router)
    app.include_router(audit.router)
    app.include_router(parties.router)
    app.include_router(plant.router)
    app.include_router(entries.router)
    app.include_router(exports.router)
    app.include_router(stock.router)
    app.include_router(documents.router)
    app.include_router(wastage.router)
    app.include_router(wastage.queue_router)
    app.include_router(debit_notes.router)
    app.include_router(analytics.router)
    app.include_router(realtime_socket.router)
    return app


app = create_app()
