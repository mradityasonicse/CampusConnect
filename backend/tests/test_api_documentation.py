"""Tests for API metadata and generated OpenAPI documentation."""

from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


def test_openapi_metadata_and_health_operation_are_documented() -> None:
    schema = app.openapi()

    assert schema["info"]["title"] == settings.PROJECT_NAME
    assert schema["info"]["version"] == settings.PROJECT_VERSION
    operation = schema["paths"]["/api/v1/health"]["get"]
    assert operation["tags"] == ["Health"]
    assert operation["summary"] == "Check API health"
    assert "does not check databases" in operation["description"]
    assert operation["responses"]["200"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/HealthResponse"
    }
    assert operation["responses"]["500"]["description"].startswith(
        "Unexpected server error"
    )


def test_openapi_includes_health_and_standard_error_schemas() -> None:
    schema = app.openapi()
    schemas = schema["components"]["schemas"]
    health_schema = schemas["HealthResponse"]

    assert health_schema["properties"]["status"]["const"] == "healthy"
    assert set(health_schema["properties"]) == {"status", "service"}
    assert set(schemas["APIErrorResponse"]["properties"]) == {
        "error_code",
        "message",
        "details",
    }
    error_schema = schema["paths"]["/api/v1/health"]["get"]["responses"]["500"]
    assert error_schema["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/APIErrorResponse"
    }


def test_swagger_redoc_and_openapi_routes_are_available() -> None:
    client = TestClient(app)

    docs = client.get("/docs")
    redoc = client.get("/redoc")
    openapi = client.get("/openapi.json")

    assert docs.status_code == 200
    assert "swagger-ui" in docs.text.lower()
    assert redoc.status_code == 200
    assert "redoc" in redoc.text.lower()
    assert openapi.status_code == 200
    assert openapi.json()["paths"].get("/api/v1/health") is not None
