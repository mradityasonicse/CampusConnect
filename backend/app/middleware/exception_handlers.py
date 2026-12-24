"""Central FastAPI exception handlers for standardized API errors."""

import logging
import traceback
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.error_reporting import default_error_reporter
from app.schemas.errors import APIErrorResponse

logger = logging.getLogger("campusconnect.exceptions")


_HTTP_ERROR_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    408: "REQUEST_TIMEOUT",
    409: "CONFLICT",
    410: "GONE",
    413: "PAYLOAD_TOO_LARGE",
    415: "UNSUPPORTED_MEDIA_TYPE",
    422: "UNPROCESSABLE_ENTITY",
    429: "TOO_MANY_REQUESTS",
    500: "INTERNAL_SERVER_ERROR",
    502: "BAD_GATEWAY",
    503: "SERVICE_UNAVAILABLE",
    504: "GATEWAY_TIMEOUT",
}

_HTTP_MESSAGES = {
    400: "The request is invalid.",
    401: "Authentication is required.",
    403: "You do not have permission to perform this action.",
    404: "The requested resource was not found.",
    405: "The request method is not allowed for this resource.",
    408: "The request timed out.",
    409: "The request conflicts with the current resource state.",
    410: "The requested resource is no longer available.",
    413: "The request payload is too large.",
    415: "The request media type is not supported.",
    422: "The request could not be processed.",
    429: "Too many requests. Please try again later.",
    500: "An unexpected error occurred.",
    502: "An upstream service returned an invalid response.",
    503: "The service is temporarily unavailable.",
    504: "An upstream service timed out.",
}


def _error_response(
    *,
    status_code: int,
    error_code: str,
    message: str,
    details: dict[str, Any] | list[dict[str, Any]] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    payload = APIErrorResponse(
        error_code=error_code,
        message=message,
        details=details,
    )
    return JSONResponse(
        status_code=status_code,
        content=payload.model_dump(mode="json"),
        headers=headers,
    )


async def http_exception_handler(
    request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    """Return an HTTP error using the shared API error response shape."""

    del request  # The request is part of FastAPI's exception-handler interface.
    error_code = _HTTP_ERROR_CODES.get(exc.status_code, "HTTP_ERROR")
    message = _HTTP_MESSAGES.get(
        exc.status_code, f"The request failed with HTTP status {exc.status_code}."
    )
    details: dict[str, Any] | list[dict[str, Any]] | None = None

    if isinstance(exc.detail, str) and exc.detail.strip():
        try:
            default_detail = HTTPStatus(exc.status_code).phrase
        except ValueError:
            default_detail = None
        if exc.detail.strip() != default_detail:
            message = exc.detail.strip()
    elif isinstance(exc.detail, dict):
        structured_detail = jsonable_encoder(exc.detail)
        detail_message = structured_detail.get("message")
        if isinstance(detail_message, str) and detail_message.strip():
            message = detail_message.strip()
            remaining_details = {
                key: value for key, value in structured_detail.items() if key != "message"
            }
            details = remaining_details or None
        else:
            details = {"detail": structured_detail}
    elif exc.detail is not None:
        details = {"detail": jsonable_encoder(exc.detail)}

    return _error_response(
        status_code=exc.status_code,
        error_code=error_code,
        message=message,
        details=details,
        headers=exc.headers,
    )


async def request_validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Return safe, useful validation details without echoing submitted input."""

    del request
    details = [
        {
            "location": jsonable_encoder(error.get("loc", ())),
            "message": error.get("msg", "Invalid value."),
            "type": error.get("type", "value_error"),
        }
        for error in exc.errors()
    ]
    return _error_response(
        status_code=422,
        error_code="VALIDATION_ERROR",
        message="Request validation failed.",
        details=details,
    )


async def unexpected_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return a generic server error without exposing exception internals."""

    # Include stack frames for internal diagnosis while omitting the exception
    # message and source lines, which may contain credentials or other secrets.
    frames = traceback.extract_tb(exc.__traceback__)
    formatted_frames = "\n".join(
        f'  File "{frame.filename}", line {frame.lineno}, in {frame.name}'
        for frame in frames
    )
    logger.error(
        "Unhandled application exception (%s):\n%s",
        type(exc).__name__,
        formatted_frames,
    )
    reporter = getattr(request.app.state, "error_reporter", default_error_reporter)
    request_id = getattr(request.state, "request_id", None)
    try:
        await reporter.capture_exception(
            exc,
            method=request.method,
            path=request.url.path,
            request_id=str(request_id) if request_id else None,
        )
    except Exception:
        logger.warning("Unexpected failure while sending error alert.")
    return _error_response(
        status_code=500,
        error_code="INTERNAL_SERVER_ERROR",
        message="An unexpected error occurred.",
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Register the common HTTP, validation, and unexpected error handlers."""

    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(
        RequestValidationError, request_validation_exception_handler
    )
    app.add_exception_handler(Exception, unexpected_exception_handler)
