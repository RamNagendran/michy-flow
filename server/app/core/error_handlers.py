"""Turn every failure into a short, general JSON answer, and log the full story.

Clients never see table or column names, SQL, stack traces, or the values they sent.
The logs get all of it, tagged with the request's reference id (see log_context).
"""

import logging

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import DBAPIError, IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core import log_context
from app.core.errors import AppError, app_error_handler

logger = logging.getLogger("app.errors")

SERVER_ERROR_MESSAGE = "Something went wrong on our side. Please try again."


def _where(request: Request) -> str:
    return f"{request.method} {request.url.path}"


def server_error_response(status_code: int, detail: str, code: str) -> JSONResponse:
    """A 5xx body carries the reference id so the user can quote it to support."""
    ref = log_context.current("request_id")
    return JSONResponse(
        status_code=status_code,
        content={
            "detail": f"{detail} If it keeps happening, tell support this code: {ref}",
            "code": code,
            "ref": ref,
        },
    )


async def _app_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    logger.info("Refused %s: %s %s - %s", _where(request), exc.status_code, exc.code, exc.detail)
    return await app_error_handler(request, exc)


async def _http_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    logger.info("Refused %s: %s - %s", _where(request), exc.status_code, exc.detail)
    return await http_exception_handler(request, exc)  # type: ignore[return-value]


def _field(loc: tuple) -> list[str | int]:
    # Keep only the field path ("body" / "query" is not useful to the user).
    return [part for part in loc if part not in ("body", "query", "path")]


async def _validation_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    # FastAPI's default answer echoes the submitted value ("input") back, passwords included.
    issues = [
        {
            "loc": _field(tuple(e.get("loc", ()))),
            "msg": str(e.get("msg", "Invalid value")),
            "type": e.get("type"),
        }
        for e in exc.errors()
    ]
    summary = "; ".join(f"{'.'.join(map(str, i['loc'])) or 'request'}: {i['type']}" for i in issues)
    logger.info("Invalid input %s: %s", _where(request), summary)
    return JSONResponse(status_code=422, content={"detail": issues, "code": "invalid_input"})


async def _rate_limited(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RateLimitExceeded)
    ip = request.client.host if request.client else "-"
    logger.warning("Rate limit hit %s from %s (%s)", _where(request), ip, exc.detail)
    response = JSONResponse(
        status_code=429,
        content={
            "detail": "Too many attempts. Please wait a minute and try again.",
            "code": "rate_limited",
        },
    )
    limiter = request.app.state.limiter
    return limiter._inject_headers(response, request.state.view_rate_limit)  # type: ignore[no-any-return]


async def _db_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, DBAPIError)
    if isinstance(exc, IntegrityError):
        # exc.orig names the constraint and the clashing key: for the log only.
        logger.warning("Database conflict %s: %s", _where(request), exc.orig)
        return JSONResponse(
            status_code=409,
            content={
                "detail": "This clashes with data already saved. Please refresh and try again.",
                "code": "conflict",
            },
        )
    logger.error("Database error %s", _where(request), exc_info=exc)
    return server_error_response(
        503, "The server is busy right now. Please try again in a minute.", "database_unavailable"
    )


def register(app: FastAPI) -> None:
    app.add_exception_handler(RateLimitExceeded, _rate_limited)
    app.add_exception_handler(DBAPIError, _db_error)
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(StarletteHTTPException, _http_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
