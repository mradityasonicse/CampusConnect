"""Central router for version 1 of the CampusConnect API."""

from fastapi import APIRouter

from app.api.v1.endpoints.admin import router as admin_router
from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.billing import router as billing_router
from app.api.v1.endpoints.directory import router as directory_router
from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.internal import router as internal_router
from app.api.v1.endpoints.owner import router as owner_router
from app.api.v1.endpoints.registrations import router as registrations_router
from app.api.v1.endpoints.teacher_portal import router as teacher_portal_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(directory_router)
api_router.include_router(auth_router)
api_router.include_router(registrations_router)
api_router.include_router(teacher_portal_router)
api_router.include_router(admin_router)
api_router.include_router(owner_router)
api_router.include_router(internal_router)
api_router.include_router(billing_router)
