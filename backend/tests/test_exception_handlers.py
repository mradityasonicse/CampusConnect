"""Tests for standardized FastAPI exception responses."""

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging_config import configure_logging
from app.main import app
from app.middleware.exception_handlers import register_exception_handlers


@pytest.fixture
def handler_test_app() -> Generator[FastAPI, None, None]:
    test_app = FastAPI()
    register_exception_handlers(test_app)

    @test_app.get("/http-error")
    async def raise_http_error() -> None:
        raise HTTPException(
            status_code=409,
            detail={"message": "The item is already present.", "item_id": "item-7"},
            headers={"X-Error-Source": "test"},
        )

    @test_app.get("/validation")
    async def validation_route(secret: int) -> dict[str, int]:
        return {"secret": secret}

    @test_app.get("/unexpected")
    async def raise_unexpected_error() -> None:
        raise RuntimeError("sensitive internal details")

    yield test_app


def test_nonexistent_route_returns_standardized_404() -> None:
    response = TestClient(app).get("/missing-route")

    assert response.status_code == 404
    assert response.json() == {
        "error_code": "NOT_FOUND",
        "message": "The requested resource was not found.",
        "details": None,
    }


def test_http_exception_preserves_status_details_and_headers(
    handler_test_app: FastAPI,
) -> None:
    response = TestClient(handler_test_app).get("/http-error")

    assert response.status_code == 409
    assert response.headers["X-Error-Source"] == "test"
    assert response.json() == {
        "error_code": "CONFLICT",
        "message": "The item is already present.",
        "details": {"item_id": "item-7"},
    }


def test_request_validation_error_has_safe_structured_details(
    handler_test_app: FastAPI,
) -> None:
    submitted_secret = "highly-sensitive-value"
    response = TestClient(handler_test_app).get(
        "/validation", params={"secret": submitted_secret}
    )
    body = response.json()

    assert response.status_code == 422
    assert body["error_code"] == "VALIDATION_ERROR"
    assert body["message"] == "Request validation failed."
    assert body["details"][0]["location"] == ["query", "secret"]
    assert body["details"][0]["message"]
    assert submitted_secret not in response.text


def test_unexpected_exception_returns_generic_safe_500(
    handler_test_app: FastAPI, tmp_path: Path
) -> None:
    logger = configure_logging(
        log_level="ERROR",
        log_directory=tmp_path,
        logger_name="campusconnect",
    )
    response = TestClient(handler_test_app, raise_server_exceptions=False).get(
        "/unexpected"
    )

    assert response.status_code == 500
    assert response.json() == {
        "error_code": "INTERNAL_SERVER_ERROR",
        "message": "An unexpected error occurred.",
        "details": None,
    }
    assert "sensitive internal details" not in response.text

    for handler in logger.handlers:
        handler.flush()
    log_text = (tmp_path / "campusconnect.log").read_text(encoding="utf-8")
    assert "RuntimeError" in log_text
    assert "raise_unexpected_error" in log_text
    assert "sensitive internal details" not in log_text

    for handler in logger.handlers[:]:
        if getattr(handler, "_campusconnect_configured", False):
            logger.removeHandler(handler)
            handler.close()


def test_production_app_has_central_exception_handlers() -> None:
    assert StarletteHTTPException in app.exception_handlers
    assert any(
        exception_type.__name__ == "RequestValidationError"
        for exception_type in app.exception_handlers
    )
    assert Exception in app.exception_handlers
