"""FastAPI application entry point for CampusConnect."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.db import _default_db_manager
from app.core.logging_config import configure_logging
from app.core.redis_rest import default_redis_client
from app.core.security import _default_verifier
from app.middleware.exception_handlers import register_exception_handlers
from app.middleware.request_context import RequestContextMiddleware


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Initialize logging, PostgreSQL pools, and shared auth HTTP clients."""

    configure_logging(settings.LOG_LEVEL)
    if (
        settings.ENVIRONMENT.lower() == "production"
        and not settings.REQUIRE_PRIVILEGED_MFA
    ):
        logging.getLogger("campusconnect.security").critical(
            "REQUIRE_PRIVILEGED_MFA is explicitly disabled in production; "
            "re-enable after Owner/Admin TOTP enrollment."
        )
    db_manager = getattr(application.state, "db_manager", _default_db_manager)
    await db_manager.startup()
    try:
        yield
    finally:
        await default_redis_client.shutdown()
        await _default_verifier.shutdown()
        await db_manager.shutdown()


_is_production = settings.ENVIRONMENT.lower() == "production"

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.PROJECT_VERSION,
    description=(
        "Backend API for CampusConnect campus information and teacher discovery "
        "platform."
    ),
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
    openapi_tags=[
        {
            "name": "Health",
            "description": "Health and availability of the CampusConnect API process.",
        },
        {
            "name": "Catalog",
            "description": "Active campuses and public directory filter taxonomies.",
        },
        {
            "name": "Teachers",
            "description": "Allowlisted public faculty directory and profile details.",
        },
        {
            "name": "Authentication",
            "description": "Authenticated user provisioning, account details, and closure.",
        },
        {
            "name": "Teacher Registration",
            "description": "Email-verified teacher onboarding applications.",
        },
        {
            "name": "Teacher Portal",
            "description": "Teacher self-service profile editing, visibility, and sensitive requests.",
        },
        {
            "name": "Administration",
            "description": "Campus administrator review queues, lifecycle controls, taxonomy, and audit.",
        },
        {
            "name": "Owner Governance",
            "description": "Three-owner roster, 2/3 campus admin voting, and unanimous owner governance.",
        },
    ],
    debug=settings.DEBUG,
    lifespan=lifespan,
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)
register_exception_handlers(app)

# Middleware is registered in reverse wrapping order: request context is outer
# to CORS so even CORS preflight responses receive request and security headers.
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=settings.CORS_ALLOW_CREDENTIALS,
    allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID"]
    if _is_production
    else ["X-Request-ID", "X-Process-Time-Ms"],
)
app.add_middleware(RequestContextMiddleware)
