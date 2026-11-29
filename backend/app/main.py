"""FastAPI application entry point for CampusConnect."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.logging_config import configure_logging
from app.middleware.exception_handlers import register_exception_handlers
from app.middleware.request_context import RequestContextMiddleware


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Initialize application logging during FastAPI startup."""

    configure_logging(settings.LOG_LEVEL)
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.PROJECT_VERSION,
    description=(
        "Backend API for CampusConnect campus information and teacher discovery "
        "platform."
    ),
    openapi_tags=[
        {
            "name": "Health",
            "description": "Health and availability of the CampusConnect API process.",
        }
    ],
    debug=settings.DEBUG,
    lifespan=lifespan,
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)
register_exception_handlers(app)

# Middleware is registered in reverse wrapping order: request context is outer
# to CORS so even CORS preflight responses receive request and security headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=settings.CORS_ALLOW_CREDENTIALS,
    allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID", "X-Process-Time-Ms"],
)
app.add_middleware(RequestContextMiddleware)
