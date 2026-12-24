"""Central application settings loaded from environment variables."""

from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for the CampusConnect API."""

    PROJECT_NAME: str = "CampusConnect API"
    PROJECT_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    CORS_ORIGINS: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
    )
    CORS_ALLOW_CREDENTIALS: bool = False

    # Supabase Auth & JWT Verification
    SUPABASE_URL: str | None = None
    SUPABASE_ANON_KEY: str | None = None
    SUPABASE_JWKS_URL: str | None = None
    SUPABASE_JWT_ISSUER: str | None = None
    SUPABASE_JWT_AUDIENCE: str = "authenticated"
    REQUIRE_PRIVILEGED_MFA: bool = False

    # Direct PostgreSQL over TLS (dedicated least-privilege runtime principals)
    SUPABASE_DATABASE_URL: str | None = None
    SUPABASE_DIRECTORY_DATABASE_URL: str | None = None
    DB_SSL_MODE: (
        Literal["disable", "allow", "prefer", "require", "verify-ca", "verify-full"]
        | None
    ) = None
    DB_SSL_ROOT_CERT: str | None = None
    DB_POOL_MIN_SIZE: int = Field(default=1, ge=1, le=20)
    DB_POOL_MAX_SIZE: int = Field(default=16, ge=1, le=50)
    DB_POOL_ACQUIRE_TIMEOUT_SECONDS: float = Field(default=5.0, ge=0.5, le=30.0)
    DB_STATEMENT_TIMEOUT_MS: int = Field(default=10_000, ge=1000, le=60_000)

    # Auth verification cache (keyed by SHA-256 of JWT, never raw tokens)
    AUTH_USER_CACHE_TTL_SECONDS: int = Field(default=30, ge=0, le=300)
    AUTH_USER_CACHE_MAX_ENTRIES: int = Field(default=4096, ge=64, le=50_000)

    # Singleflight in-memory cache for hot public read endpoints
    PUBLIC_CACHE_MAX_ENTRIES: int = Field(default=2048, ge=64, le=20_000)

    # Public photo storage base URL (object keys are stored in DB, resolved safely here)
    STORAGE_PUBLIC_BASE_URL: str | None = None
    STORAGE_PHOTOS_BUCKET: str = "faculty-photos"

    # Public directory rate limit per IP per minute
    RATE_LIMIT_DIRECTORY_PER_MINUTE: int = Field(default=120, ge=10, le=10_000)
    RATE_LIMIT_MAX_KEYS: int = Field(default=50_000, ge=100, le=500_000)
    TRUST_PROXY_HEADERS: bool = False

    # Optional Upstash Redis REST (free tier: 250 MB / 500k cmds/mo) for
    # distributed rate limiting and L2 cross-instance read caching.
    UPSTASH_REDIS_REST_URL: str | None = None
    UPSTASH_REDIS_REST_TOKEN: str | None = None

    # Optional zero-SDK error alerting (Sentry Free DSN and/or Slack/Discord webhook)
    SENTRY_DSN: str | None = None
    ALERT_WEBHOOK_URL: str | None = None

    # Optional Razorpay webhook signing secret (₹0 monthly fee)
    RAZORPAY_WEBHOOK_SECRET: str | None = None

    # Free-tier transactional email outbox worker (Resend / Brevo)
    EMAIL_PROVIDER: Literal["disabled", "resend", "brevo"] = "disabled"
    EMAIL_API_KEY: str | None = None
    EMAIL_FROM_ADDRESS: str = "no-reply@campusconnect.local"
    EMAIL_FROM_NAME: str = "CampusConnect"
    INTERNAL_WORKER_SECRET: str | None = None

    @field_validator("CORS_ORIGINS")
    @classmethod
    def normalize_cors_origins(cls, origins: list[str]) -> list[str]:
        normalized_origins = [origin.strip().rstrip("/") for origin in origins]
        if not normalized_origins or any(not origin for origin in normalized_origins):
            raise ValueError("CORS_ORIGINS must contain at least one valid origin")
        return normalized_origins

    @model_validator(mode="after")
    def validate_cors_and_supabase_defaults(self) -> "Settings":
        if self.CORS_ALLOW_CREDENTIALS and "*" in self.CORS_ORIGINS:
            raise ValueError("Wildcard CORS origins cannot be used with credentials")
        if self.SUPABASE_URL:
            base = self.SUPABASE_URL.strip().rstrip("/")
            if not self.SUPABASE_JWKS_URL:
                self.SUPABASE_JWKS_URL = f"{base}/auth/v1/.well-known/jwks.json"
            if not self.SUPABASE_JWT_ISSUER:
                self.SUPABASE_JWT_ISSUER = f"{base}/auth/v1"
        if self.DB_POOL_MIN_SIZE > self.DB_POOL_MAX_SIZE:
            raise ValueError("DB_POOL_MIN_SIZE cannot exceed DB_POOL_MAX_SIZE")
        if self.ENVIRONMENT.lower() == "production":
            if self.DEBUG:
                raise ValueError("DEBUG must be false when ENVIRONMENT=production")
            if "*" in self.CORS_ORIGINS:
                raise ValueError("Wildcard CORS origins are forbidden in production")
            if not self.SUPABASE_URL or not self.SUPABASE_DATABASE_URL:
                raise ValueError(
                    "SUPABASE_URL and SUPABASE_DATABASE_URL are required in production"
                )
            if self.DB_SSL_MODE == "disable":
                raise ValueError(
                    "DB_SSL_MODE=disable is forbidden when ENVIRONMENT=production"
                )
            from urllib.parse import parse_qs, urlparse

            for field_name, dsn in (
                ("SUPABASE_DATABASE_URL", self.SUPABASE_DATABASE_URL),
                (
                    "SUPABASE_DIRECTORY_DATABASE_URL",
                    self.SUPABASE_DIRECTORY_DATABASE_URL,
                ),
            ):
                if not dsn:
                    continue
                qs = parse_qs(urlparse(dsn).query)
                dsn_mode = (qs.get("sslmode", [""])[0] or "").strip().lower()
                if dsn_mode == "disable":
                    raise ValueError(
                        f"{field_name} cannot use sslmode=disable in production"
                    )
            # Default privileged MFA enforcement to ON in production unless
            # an operator explicitly opts out temporarily during TOTP rollout.
            if "REQUIRE_PRIVILEGED_MFA" not in self.model_fields_set:
                self.REQUIRE_PRIVILEGED_MFA = True
        return self

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


settings = Settings()
