"""Tests for the API health check endpoint."""

from fastapi.testclient import TestClient

from app.main import app


def test_health_endpoint_returns_expected_response() -> None:
    client = TestClient(app)

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "service": "CampusConnect API",
    }


def test_health_endpoint_is_in_openapi_schema() -> None:
    schema = app.openapi()

    assert "/api/v1/health" in schema["paths"]
    assert "get" in schema["paths"]["/api/v1/health"]
