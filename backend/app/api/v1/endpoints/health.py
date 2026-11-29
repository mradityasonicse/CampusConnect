"""Health check endpoint for the CampusConnect API."""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.config import settings
from app.schemas.errors import APIErrorResponse


class HealthResponse(BaseModel):
    """Response returned when the API is accepting requests."""

    status: Literal["healthy"] = Field(description="Indicates the API process is responding.")
    service: str = Field(description="Configured name of this API service.")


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
