"""Supabase JWT verification with pooled HTTP keep-alive and bounded auth caching."""

import hashlib
import logging
import time
from collections import OrderedDict
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

import anyio
import httpx
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError, PyJWKClient

from app.core.config import settings

logger = logging.getLogger("campusconnect.security")

_bearer_scheme = HTTPBearer(auto_error=False)
_CachedAuthState = tuple[bool, datetime | None, str | None]


@dataclass(frozen=True)
class AuthenticatedActor:
    """Verified Supabase Auth subject extracted from an asymmetric JWT."""

    user_id: UUID
    email_verified: bool
    email_verified_at: datetime | None
    raw_token: str
    email: str | None = None
    aal: str | None = None
    mfa_verified: bool = False
    email_otp_verified: bool = False


class TokenVerifier(Protocol):
    """Protocol for verifying bearer tokens and confirming email verification."""

    async def verify(self, token: str) -> AuthenticatedActor:
        """Verify an access token and return the verified actor."""


class SupabaseTokenVerifier:
    """Verifies Supabase asymmetric JWTs via JWKS and validates Auth state.

    Uses a shared pooled ``httpx.AsyncClient`` (avoiding per-request TLS
    handshakes), offloads blocking JWKS lookups off the event loop, and keeps a
    bounded short-TTL cache keyed by SHA-256 of the token (never raw JWTs).
    """

    def __init__(self) -> None:
        self._jwk_client: PyJWKClient | None = None
        self._jwks_url: str | None = None
        self._http_client: httpx.AsyncClient | None = None
        self._auth_cache: OrderedDict[str, tuple[float, _CachedAuthState]] = OrderedDict()

    def _get_jwk_client(self) -> PyJWKClient:
        if not settings.SUPABASE_JWKS_URL:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication verification is not configured.",
            )
        if self._jwk_client is None or self._jwks_url != settings.SUPABASE_JWKS_URL:
            self._jwks_url = settings.SUPABASE_JWKS_URL
            self._jwk_client = PyJWKClient(self._jwks_url, cache_keys=True, lifespan=300)
        return self._jwk_client

    def _get_http_client(self) -> httpx.AsyncClient:
        if self._http_client is None or self._http_client.is_closed:
            self._http_client = httpx.AsyncClient(
                timeout=httpx.Timeout(connect=3.0, read=5.0, write=5.0, pool=3.0),
                limits=httpx.Limits(
                    max_connections=100,
                    max_keepalive_connections=25,
                    keepalive_expiry=30.0,
                ),
            )
        return self._http_client

    async def shutdown(self) -> None:
        """Close the shared HTTP pool gracefully during app shutdown."""
        if self._http_client is not None and not self._http_client.is_closed:
            await self._http_client.aclose()
        self._http_client = None
        self._auth_cache.clear()

    def _token_cache_key(self, token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def _cache_get(self, cache_key: str) -> _CachedAuthState | None:
        if settings.AUTH_USER_CACHE_TTL_SECONDS <= 0:
            return None
        entry = self._auth_cache.get(cache_key)
        if entry is None:
            return None
        expires_at, state = entry
        if expires_at <= time.monotonic():
            self._auth_cache.pop(cache_key, None)
            return None
        self._auth_cache.move_to_end(cache_key)
        return state

    def _cache_put(
        self, cache_key: str, state: _CachedAuthState, *, token_exp: object
    ) -> None:
        ttl = float(settings.AUTH_USER_CACHE_TTL_SECONDS)
        if ttl <= 0:
            return
        if isinstance(token_exp, (int, float)):
            remaining = float(token_exp) - time.time()
            ttl = min(ttl, remaining)
        if ttl <= 0:
            return
        now = time.monotonic()
        self._auth_cache[cache_key] = (now + ttl, state)
        self._auth_cache.move_to_end(cache_key)
        max_entries = settings.AUTH_USER_CACHE_MAX_ENTRIES
        if len(self._auth_cache) > max_entries:
            expired = [k for k, (exp, _) in self._auth_cache.items() if exp <= now]
            for key in expired:
                self._auth_cache.pop(key, None)
            while len(self._auth_cache) > max_entries:
                self._auth_cache.popitem(last=False)

    def _decode_jwt_sync(self, token: str) -> dict[str, object]:
        signing_key = self._get_jwk_client().get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256", "EdDSA"],
            audience=settings.SUPABASE_JWT_AUDIENCE,
            issuer=settings.SUPABASE_JWT_ISSUER,
            leeway=10,
            options={"require": ["exp", "sub", "iss", "aud"]},
        )

    async def verify(self, token: str) -> AuthenticatedActor:
        if not settings.SUPABASE_JWKS_URL or not settings.SUPABASE_JWT_ISSUER:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication verification is not configured.",
            )

        try:
            payload = await anyio.to_thread.run_sync(self._decode_jwt_sync, token)
            user_id = UUID(str(payload["sub"]))
        except (InvalidTokenError, ValueError, KeyError) as exc:
            logger.warning("JWT verification failed (%s)", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token.",
                headers={"WWW-Authenticate": "Bearer"},
            ) from exc

        email_verified, email_verified_at, email = await self._fetch_auth_verification(
            token, payload
        )
        raw_aal = payload.get("aal")
        aal = raw_aal.strip().lower() if isinstance(raw_aal, str) and raw_aal.strip() else None
        raw_amr = payload.get("amr")
        amr_methods: set[str] = set()
        if isinstance(raw_amr, list):
            for entry in raw_amr:
                method = (
                    entry.get("method")
                    if isinstance(entry, dict)
                    else entry
                    if isinstance(entry, str)
                    else None
                )
                if isinstance(method, str) and method.strip():
                    amr_methods.add(method.strip().lower())
        # Independent MFA (AAL2) strictly requires TOTP/WebAuthn/MFA; Email OTP
        # shares the email reset channel and must never bypass privileged MFA.
        mfa_verified = aal == "aal2" or bool(
            amr_methods & {"totp", "webauthn", "mfa"}
        )
        email_otp_verified = "otp" in amr_methods
        return AuthenticatedActor(
            user_id=user_id,
            email_verified=email_verified,
            email_verified_at=email_verified_at,
            raw_token=token,
            email=email,
            aal=aal,
            mfa_verified=mfa_verified,
            email_otp_verified=email_otp_verified,
        )

    async def _fetch_auth_verification(
        self, token: str, payload: dict[str, object]
    ) -> _CachedAuthState:
        """Confirm email verification directly with Supabase Auth when available.

        Never relies on user-editable user_metadata claims. Fails closed on
        revoked sessions, upstream auth errors, and rate limits.
        """
        raw_jwt_email = payload.get("email")
        fallback_email = (
            raw_jwt_email.strip().lower()
            if isinstance(raw_jwt_email, str) and raw_jwt_email.strip()
            else None
        )

        if settings.SUPABASE_URL and settings.SUPABASE_ANON_KEY:
            cache_key = self._token_cache_key(token)
            cached = self._cache_get(cache_key)
            if cached is not None:
                return cached

            url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user"
            headers = {
                "Authorization": f"Bearer {token}",
                "apikey": settings.SUPABASE_ANON_KEY,
            }
            try:
                client = self._get_http_client()
                response = await client.get(url, headers=headers)
            except httpx.HTTPError as exc:
                logger.warning("Supabase Auth user check failed (%s)", type(exc).__name__)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Authentication service could not be reached.",
                ) from exc

            if response.status_code in {401, 403}:
                self._auth_cache.pop(cache_key, None)
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session has been revoked or expired.",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            if response.status_code == 429:
                logger.warning("Supabase Auth rate-limited /auth/v1/user check")
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Authentication service is busy. Please retry shortly.",
                    headers={"Retry-After": "2"},
                )
            if response.status_code != 200:
                logger.warning(
                    "Unexpected Supabase Auth /auth/v1/user status=%d",
                    response.status_code,
                )
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Authentication service returned an unexpected error.",
                )

            data = response.json()
            raw_email = data.get("email")
            auth_email = (
                raw_email.strip().lower()
                if isinstance(raw_email, str) and raw_email.strip()
                else fallback_email
            )
            confirmed_raw = data.get("email_confirmed_at") or data.get("confirmed_at")
            if isinstance(confirmed_raw, str) and confirmed_raw.strip():
                parsed = datetime.fromisoformat(confirmed_raw)
                result: _CachedAuthState = (True, parsed, auth_email)
            else:
                result = (False, None, auth_email)
            self._cache_put(cache_key, result, token_exp=payload.get("exp"))
            return result

        # Fallback only if Auth REST check is not configured: inspect top-level
        # Auth-issued claim if present, never user_metadata.
        if payload.get("email_verified") is True:
            return True, None, fallback_email
        return False, None, fallback_email


_default_verifier = SupabaseTokenVerifier()


def get_token_verifier(request: Request) -> TokenVerifier:
    """Resolve the active TokenVerifier (overridable in app.state or tests)."""

    verifier = getattr(request.app.state, "token_verifier", None)
    if verifier is not None:
        return verifier
    return _default_verifier


async def get_current_actor(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    verifier: TokenVerifier = Depends(get_token_verifier),
) -> AuthenticatedActor:
    """Require and verify a Bearer JWT for authenticated endpoints."""

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return await verifier.verify(credentials.credentials)
