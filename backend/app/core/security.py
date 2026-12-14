"""Supabase JWT verification and authoritative Auth user inspection."""

import logging
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

import httpx
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError, PyJWKClient

from app.core.config import settings

logger = logging.getLogger("campusconnect.security")

_bearer_scheme = HTTPBearer(auto_error=False)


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


class TokenVerifier(Protocol):
    """Protocol for verifying bearer tokens and confirming email verification."""

    async def verify(self, token: str) -> AuthenticatedActor:
        """Verify an access token and return the verified actor."""


class SupabaseTokenVerifier:
    """Verifies Supabase asymmetric JWTs via JWKS and validates Auth state."""

    def __init__(self) -> None:
        self._jwk_client: PyJWKClient | None = None
        self._jwks_url: str | None = None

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

    async def verify(self, token: str) -> AuthenticatedActor:
        if not settings.SUPABASE_JWKS_URL or not settings.SUPABASE_JWT_ISSUER:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication verification is not configured.",
            )

        try:
            signing_key = self._get_jwk_client().get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256", "RS256", "EdDSA"],
                audience=settings.SUPABASE_JWT_AUDIENCE,
                issuer=settings.SUPABASE_JWT_ISSUER,
                options={"require": ["exp", "sub", "iss", "aud"]},
            )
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
        amr_mfa = False
        if isinstance(raw_amr, list):
            for entry in raw_amr:
                method = (
                    entry.get("method")
                    if isinstance(entry, dict)
                    else entry
                    if isinstance(entry, str)
                    else None
                )
                if isinstance(method, str) and method.lower() in {"totp", "webauthn", "mfa"}:
                    amr_mfa = True
                    break
        mfa_verified = aal == "aal2" or amr_mfa
        return AuthenticatedActor(
            user_id=user_id,
            email_verified=email_verified,
            email_verified_at=email_verified_at,
            raw_token=token,
            email=email,
            aal=aal,
            mfa_verified=mfa_verified,
        )

    async def _fetch_auth_verification(
        self, token: str, payload: dict[str, object]
    ) -> tuple[bool, datetime | None, str | None]:
        """Confirm email verification directly with Supabase Auth when available.

        Never relies on user-editable user_metadata claims.
        """
        raw_jwt_email = payload.get("email")
        fallback_email = (
            raw_jwt_email.strip().lower()
            if isinstance(raw_jwt_email, str) and raw_jwt_email.strip()
            else None
        )

        if settings.SUPABASE_URL and settings.SUPABASE_ANON_KEY:
            url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user"
            headers = {
                "Authorization": f"Bearer {token}",
                "apikey": settings.SUPABASE_ANON_KEY,
            }
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    response = await client.get(url, headers=headers)
                if response.status_code == 401:
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Session has been revoked or expired.",
                        headers={"WWW-Authenticate": "Bearer"},
                    )
                if response.status_code == 200:
                    data = response.json()
                    raw_email = data.get("email")
                    auth_email = (
                        raw_email.strip().lower()
                        if isinstance(raw_email, str) and raw_email.strip()
                        else fallback_email
                    )
                    confirmed_raw = data.get("email_confirmed_at") or data.get(
                        "confirmed_at"
                    )
                    if isinstance(confirmed_raw, str) and confirmed_raw.strip():
                        parsed = datetime.fromisoformat(
                            confirmed_raw
                        )
                        return True, parsed, auth_email
                    return False, None, auth_email
            except HTTPException:
                raise
            except httpx.HTTPError as exc:
                logger.warning("Supabase Auth user check failed (%s)", type(exc).__name__)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Authentication service could not be reached.",
                ) from exc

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
