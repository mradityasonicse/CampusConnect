"""Central router for version 1 of the CampusConnect API.

Endpoint routers can be registered here as they are implemented. Include this
router in the FastAPI application with ``settings.API_V1_PREFIX`` from
``app.core.config`` to keep the version prefix centralized.
"""

from fastapi import APIRouter

from app.api.v1.endpoints.health import router as health_router


api_router = APIRouter()
api_router.include_router(health_router)
