"""Request identification, timing, safe access logging, and security headers."""

import logging
from time import perf_counter
from uuid import UUID, uuid4

from fastapi import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import settings
from app.core.metrics import request_metrics
from app.middleware.exception_handlers import unexpected_exception_handler

REQUEST_ID_HEADER = b"x-request-id"
PROCESS_TIME_HEADER = b"x-process-time-ms"
SERVER_HEADER = b"server"
CACHE_CONTROL_HEADER = b"cache-control"
_SECURITY_HEADERS = (
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"no-referrer"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
    (b"cross-origin-opener-policy", b"same-origin"),
    (b"cross-origin-resource-policy", b"same-origin"),
    (b"x-permitted-cross-domain-policies", b"none"),
)
_HSTS_HEADER = (
    b"strict-transport-security",
    b"max-age=31536000; includeSubDomains; preload",
)
_PRIVATE_PATH_PREFIXES = (
    "/api/v1/auth",
    "/api/v1/me",
    "/api/v1/registrations",
    "/api/v1/owner",
    "/api/v1/admin",
    "/api/v1/teacher/",
)

request_logger = logging.getLogger("campusconnect.requests")


def _request_id_from_scope(scope: Scope) -> str:
    """Return a canonical incoming UUID or generate a fresh UUIDv4."""

    incoming_id = next(
        (
            value
            for name, value in scope.get("headers", [])
            if name.lower() == REQUEST_ID_HEADER
        ),
        b"",
    )
    if len(incoming_id) == 36:
        try:
            parsed_id = UUID(incoming_id.decode("ascii"))
        except (UnicodeDecodeError, ValueError):
            pass
        else:
            if str(parsed_id).encode("ascii") == incoming_id.lower():
                return str(parsed_id)
    return str(uuid4())


class RequestContextMiddleware:
    """Attach request metadata and safe security headers to HTTP responses.

    ``X-Process-Time-Ms`` reports elapsed milliseconds through response-header
    generation, rounded to three decimal places.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = _request_id_from_scope(scope)
        scope.setdefault("state", {})["request_id"] = request_id
        request_started = perf_counter()
        response_started = False
        status_code = 500
        duration_ms = 0.0

        async def send_with_context(message: Message) -> None:
            nonlocal response_started, status_code, duration_ms

            if message["type"] == "http.response.start":
                response_started = True
                status_code = message["status"]
                duration_ms = (perf_counter() - request_started) * 1000
                is_production = settings.ENVIRONMENT.lower() == "production"
                blocked_headers = {
                    REQUEST_ID_HEADER,
                    PROCESS_TIME_HEADER,
                    SERVER_HEADER,
                    *(header_name for header_name, _ in _SECURITY_HEADERS),
                    _HSTS_HEADER[0],
                }
                existing_headers = [
                    (name, value)
                    for name, value in message.get("headers", [])
                    if name.lower() not in blocked_headers
                ]
                extra_headers: list[tuple[bytes, bytes]] = [
                    (REQUEST_ID_HEADER, request_id.encode("ascii")),
                    *_SECURITY_HEADERS,
                ]
                if is_production:
                    extra_headers.append(_HSTS_HEADER)
                else:
                    extra_headers.append(
                        (PROCESS_TIME_HEADER, f"{duration_ms:.3f}".encode("ascii"))
                    )
                path = scope.get("path", "")
                if any(path.startswith(prefix) for prefix in _PRIVATE_PATH_PREFIXES):
                    existing_headers = [
                        (name, value)
                        for name, value in existing_headers
                        if name.lower() != CACHE_CONTROL_HEADER
                    ]
                    extra_headers.append(
                        (CACHE_CONTROL_HEADER, b"no-store, no-cache, must-revalidate")
                    )
                existing_headers.extend(extra_headers)

                # The context middleware can generate an unexpected-error
                # response itself; preserve CORS access for explicitly allowed
                # origins in that path as well.
                if status_code >= 500:
                    origin = next(
                        (
                            value.decode("latin-1")
                            for name, value in scope.get("headers", [])
                            if name.lower() == b"origin"
                        ),
                        None,
                    )
                    if origin in settings.CORS_ORIGINS:
                        existing_headers.append(
                            (b"access-control-allow-origin", origin.encode("latin-1"))
                        )
                        vary = next(
                            (
                                value
                                for name, value in existing_headers
                                if name.lower() == b"vary"
                            ),
                            None,
                        )
                        if vary is None:
                            existing_headers.append((b"vary", b"Origin"))
                        elif b"origin" not in vary.lower():
                            existing_headers = [
                                (name, value)
                                for name, value in existing_headers
                                if name.lower() != b"vary"
                            ]
                            existing_headers.append((b"vary", vary + b", Origin"))
                        if settings.CORS_ALLOW_CREDENTIALS:
                            existing_headers.append(
                                (b"access-control-allow-credentials", b"true")
                            )

                message = {**message, "headers": existing_headers}

            await send(message)

        try:
            await self.app(scope, receive, send_with_context)
        except Exception as exc:
            if response_started:
                raise
            request = Request(scope, receive=receive)
            error_response = await unexpected_exception_handler(request, exc)
            await error_response(scope, receive, send_with_context)

        if not response_started:
            duration_ms = (perf_counter() - request_started) * 1000
        path = scope.get("path", "")
        method = scope.get("method", "")
        request_metrics.record(method, path, status_code, duration_ms)
        request_logger.info(
            "request_id=%s method=%s path=%s status_code=%d duration_ms=%.3f",
            request_id,
            method,
            path,
            status_code,
            duration_ms,
        )
