"""Tests for request context, CORS, and security response middleware."""

import math
from pathlib import Path
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

from app.core.config import Settings
from app.core.logging_config import configure_logging
from app.main import app


def test_request_id_is_generated_and_unique() -> None:
    client = TestClient(app)

    first_response = client.get("/api/v1/health")
    second_response = client.get("/api/v1/health")
    first_id = first_response.headers["X-Request-ID"]
    second_id = second_response.headers["X-Request-ID"]

    assert str(UUID(first_id)) == first_id
    assert str(UUID(second_id)) == second_id
    assert first_id != second_id


def test_valid_incoming_request_id_is_preserved() -> None:
    request_id = str(uuid4())

    response = TestClient(app).get(
        "/api/v1/health", headers={"X-Request-ID": request_id}
    )

    assert response.headers["X-Request-ID"] == request_id


def test_invalid_or_excessive_request_id_is_replaced() -> None:
    client = TestClient(app)
    for invalid_id in ("not-a-uuid", "a" * 500):
        response = client.get("/api/v1/health", headers={"X-Request-ID": invalid_id})
        generated_id = response.headers["X-Request-ID"]

        assert str(UUID(generated_id)) == generated_id
        assert generated_id != invalid_id


def test_request_duration_header_is_a_nonnegative_millisecond_value() -> None:
    response = TestClient(app).get("/api/v1/health")

    duration_ms = float(response.headers["X-Process-Time-Ms"])
    assert math.isfinite(duration_ms)
    assert duration_ms >= 0


def test_safe_request_log_excludes_query_parameters(tmp_path: Path) -> None:
    logger = configure_logging(
        log_directory=tmp_path,
        logger_name="campusconnect",
    )
    sensitive_value = "private-query-value"
    response = TestClient(app).get(
        "/api/v1/health?token=" + sensitive_value,
    )

    for handler in logger.handlers:
        handler.flush()
    log_text = (tmp_path / "campusconnect.log").read_text(encoding="utf-8")

    assert response.status_code == 200
    assert "/api/v1/health" in log_text
    assert "GET" in log_text
    assert response.headers["X-Request-ID"] in log_text
    assert "status_code=200" in log_text
    assert "duration_ms=" in log_text
    assert sensitive_value not in log_text
    assert "?token=" not in log_text

    for handler in logger.handlers[:]:
        if getattr(handler, "_campusconnect_configured", False):
            logger.removeHandler(handler)
            handler.close()


def test_cors_allows_configured_development_origin() -> None:
    response = TestClient(app).get(
        "/api/v1/health", headers={"Origin": "http://localhost:3000"}
    )

    assert response.headers["Access-Control-Allow-Origin"] == "http://localhost:3000"
    assert "Access-Control-Allow-Credentials" not in response.headers


def test_cors_does_not_authorize_unconfigured_origin() -> None:
    response = TestClient(app).get(
        "/api/v1/health", headers={"Origin": "https://unconfigured.example"}
    )

    assert "Access-Control-Allow-Origin" not in response.headers


def test_cors_preflight_has_request_context_and_allows_required_headers() -> None:
    response = TestClient(app).options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers["Access-Control-Allow-Origin"] == "http://localhost:3000"
    assert response.headers["X-Request-ID"]
    assert float(response.headers["X-Process-Time-Ms"]) >= 0
    allowed_headers = response.headers["Access-Control-Allow-Headers"].lower()
    assert "authorization" in allowed_headers
    assert "content-type" in allowed_headers


def test_basic_security_headers_are_present() -> None:
    response = TestClient(app).get("/api/v1/health")

    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"


def test_cors_origins_are_configurable_and_wildcard_credentials_are_rejected() -> None:
    settings = Settings(
        CORS_ORIGINS=["https://campus.example", "https://admin.example"]
    )
    assert settings.CORS_ORIGINS == [
        "https://campus.example",
        "https://admin.example",
    ]

    with pytest.raises(ValidationError):
        Settings(CORS_ORIGINS=["*"], CORS_ALLOW_CREDENTIALS=True)
