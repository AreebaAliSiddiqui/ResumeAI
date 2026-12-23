"""CSRF protection middleware for cookie-authenticated state-changing requests."""

import secrets

from fastapi import Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})
CSRF_COOKIE_NAME = "csrf_token"
CSRF_HEADER_NAME = "X-CSRF-Token"
SESSION_COOKIE_NAMES = ("better-auth.session_token", "__Secure-better-auth.session_token")


class CsrfMiddleware(BaseHTTPMiddleware):
    """Enforces double-submit CSRF tokens on cookie-authenticated mutations.

    Requests authenticated via ``Authorization: Bearer <token>`` or without a
    session cookie are exempt; cookie-authenticated POST/PUT/PATCH/DELETE calls
    must include an ``X-CSRF-Token`` header matching the ``csrf_token`` cookie.
    """

    def __init__(self, app: ASGIApp) -> None:
        super().__init__(app)

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.method in SAFE_METHODS:
            return await call_next(request)

        auth_header = request.headers.get("Authorization", "")
        if auth_header.lower().startswith("bearer "):
            return await call_next(request)

        has_session_cookie = any(name in request.cookies for name in SESSION_COOKIE_NAMES)
        if not has_session_cookie:
            return await call_next(request)

        cookie_token = request.cookies.get(CSRF_COOKIE_NAME, "")
        header_token = request.headers.get(CSRF_HEADER_NAME, "")
        if (
            not cookie_token
            or not header_token
            or not secrets.compare_digest(cookie_token, header_token)
        ):
            return JSONResponse(
                status_code=403,
                content={"detail": "CSRF token missing or invalid."},
            )

        return await call_next(request)
