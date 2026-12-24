"""Health and readiness check endpoints for the CampusConnect API."""

from typing import Literal

import pg8000.dbapi
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.db import DatabaseManager, PostgresDatabaseManager, get_db_manager
from app.schemas.errors import APIErrorResponse


class HealthResponse(BaseModel):
    """Response returned when the API is accepting requests."""

    status: Literal["healthy"] = Field(description="Indicates the API process is responding.")
    service: str = Field(description="Configured name of this API service.")


class ReadinessResponse(BaseModel):
    """Response returned by the database-backed readiness probe."""

    status: Literal["ready", "degraded"]
    service: str
    database_ok: bool
    pools: dict[str, dict[str, int]] = Field(default_factory=dict)


router = APIRouter()


@router.get(
    "/health",
    response_model=HealthResponse,
    tags=["Health"],
    summary="Check API health",
    description=(
        "Confirms that the CampusConnect API process is responding. "
        "This endpoint does not check databases or other external services."
    ),
    response_description="The API process is responding.",
    responses={
        500: {
            "model": APIErrorResponse,
            "description": "Unexpected server error in the standardized API error format.",
        }
    },
)
async def get_health() -> HealthResponse:
    """Report that the API process is responding."""

    return HealthResponse(status="healthy", service=settings.PROJECT_NAME)


@router.get(
    "/health/ready",
    response_model=ReadinessResponse,
    tags=["Health"],
    summary="Check API readiness and database connectivity",
)
async def get_readiness(
    request: Request,
    response: Response,
    db: DatabaseManager = Depends(get_db_manager),
) -> ReadinessResponse:
    """Verify PostgreSQL connectivity and report bounded pool metrics."""

    ok = False
    pools: dict[str, dict[str, int]] = {}
    if isinstance(db, PostgresDatabaseManager):
        try:
            ok = await db.ping()
        except (HTTPException, pg8000.dbapi.Error, OSError):
            ok = False
        pools = db.pool_stats()

    if not ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(
        status="ready" if ok else "degraded",
        service=settings.PROJECT_NAME,
        database_ok=ok,
        pools=pools,
    )
