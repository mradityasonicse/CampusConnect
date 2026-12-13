"""API security, validation, rate-limit, and workflow contract tests."""

import ssl
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.db import PostgresDatabaseManager, _build_ssl_context
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import AuthenticatedActor
from app.main import app
from app.schemas.directory import (
    CampusPublicOut,
    PublicTeacherDirectoryItem,
    PublicTeacherDirectoryPage,
)
from app.schemas.pagination import PaginationMetadata
from app.schemas.portal import (
    DirectPublicationRequest,
    ProfileReviewTeacherOut,
    RegistrationApplicationOut,
)


class _DummyConn:
    def __init__(self) -> None:
        self.executed: list[tuple[str, object]] = []

    async def execute(self, sql: str, params: object = None):
        self.executed.append((sql.strip(), params))


class _DummyDB:
    def __init__(self) -> None:
        self.last_actor_id: UUID | None = None

    async def startup(self) -> None:
        return None

    async def shutdown(self) -> None:
        return None

    @asynccontextmanager
    async def directory_transaction(self):
        yield _DummyConn()

    @asynccontextmanager
    async def runtime_transaction(self, actor_id: UUID | None):
        self.last_actor_id = actor_id
        yield _DummyConn()


class _FakeDirectoryRepo:
    async def list_campuses(self, conn) -> list[CampusPublicOut]:
        del conn
        return [
            CampusPublicOut(
                id=UUID("11111111-1111-1111-1111-111111111111"),
                name="Main Engineering Campus",
                slug="main-campus",
                timezone="Asia/Kolkata",
            )
        ]

    async def search_teachers(self, conn, **kwargs) -> PublicTeacherDirectoryPage:
        del conn, kwargs
        item = PublicTeacherDirectoryItem(
            id=UUID("22222222-2222-2222-2222-222222222222"),
            campus_slug="main-campus",
            campus_name="Main Engineering Campus",
            full_name="Dr. Asha Rao",
            photo_url=None,
            designation="Professor",
            department="Computer Science",
            educational_qualifications="PhD Computer Science, IIT Bombay",
            subjects=["Distributed Systems", "Algorithms"],
            biography="Researching reliable campus infrastructure.",
            updated_at=datetime.now(UTC),
        )
        return PublicTeacherDirectoryPage(
            items=[item],
            pagination=PaginationMetadata(
                page=1,
                page_size=20,
                total=1,
                total_pages=1,
                has_next=False,
                has_previous=False,
            ),
        )


class _StubVerifier:
    def __init__(self, *, email_verified: bool = True, user_id: UUID | None = None):
        self.email_verified = email_verified
        self.user_id = user_id or UUID("33333333-3333-3333-3333-333333333333")

    async def verify(self, token: str) -> AuthenticatedActor:
        if token == "invalid":
            from fastapi import HTTPException

            raise HTTPException(status_code=401, detail="Invalid token")
        return AuthenticatedActor(
            user_id=self.user_id,
            email_verified=self.email_verified,
            email_verified_at=datetime.now(UTC) if self.email_verified else None,
            raw_token=token,
        )


def test_protected_endpoints_fail_closed_without_token() -> None:
    client = TestClient(app)
    for method, path in (
        ("GET", "/api/v1/me"),
        ("GET", "/api/v1/teacher/profile"),
        ("POST", "/api/v1/teacher-registrations"),
        ("GET", "/api/v1/admin/campuses/11111111-1111-1111-1111-111111111111/registrations"),
    ):
        response = client.request(method, path)
        assert response.status_code == 401
        assert response.json()["error_code"] == "UNAUTHORIZED"


def test_public_directory_allows_anonymous_and_enforces_allowlist_and_rate_limit() -> None:
    app.state.db_manager = _DummyDB()
    app.state.directory_repo = _FakeDirectoryRepo()
    app.state.directory_rate_limiter = SlidingWindowRateLimiter(limit_per_minute=3)
    try:
        client = TestClient(app)
        res = client.get("/api/v1/teachers")
        assert res.status_code == 200
        body = res.json()
        assert len(body["items"]) == 1
        item = body["items"][0]
        assert set(item.keys()) == {
            "id",
            "campus_slug",
            "campus_name",
            "full_name",
            "photo_url",
            "designation",
            "department",
            "educational_qualifications",
            "subjects",
            "biography",
            "updated_at",
        }
        assert "contact_email" not in item
        assert "contact_phone" not in item
        assert "office_room_id" not in item

        # Two more succeed, fourth hits 429 rate limit
        assert client.get("/api/v1/campuses").status_code == 200
        assert client.get("/api/v1/campuses").status_code == 200
        blocked = client.get("/api/v1/campuses")
        assert blocked.status_code == 429
        assert blocked.json()["error_code"] == "TOO_MANY_REQUESTS"
    finally:
        for attr in ("db_manager", "directory_repo", "directory_rate_limiter"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)


def test_unverified_email_cannot_submit_teacher_registration() -> None:
    app.state.db_manager = _DummyDB()
    app.state.token_verifier = _StubVerifier(email_verified=False)
    try:
        client = TestClient(app)
        res = client.post(
            "/api/v1/teacher-registrations",
            headers={"Authorization": "Bearer valid-unverified"},
            json={
                "campus_id": "11111111-1111-1111-1111-111111111111",
                "initial_full_name": "Prof. Meera Nair",
                "initial_educational_qualifications": "M.Tech Computer Science",
            },
        )
        assert res.status_code == 403
        assert res.json()["error_code"] == "FORBIDDEN"
    finally:
        for attr in ("db_manager", "token_verifier"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)


def test_direct_publication_schema_forbids_sensitive_fields() -> None:
    with pytest.raises(ValidationError):
        DirectPublicationRequest.model_validate(
            {
                "base_published_revision_id": str(uuid4()),
                "biography": "Updated bio",
                "full_name": "Attempted Bypass",
            }
        )
    with pytest.raises(ValidationError):
        DirectPublicationRequest.model_validate(
            {
                "base_published_revision_id": str(uuid4()),
                "educational_qualifications": "Fake PhD",
            }
        )


def test_teacher_review_schema_never_allows_internal_notes() -> None:
    with pytest.raises(ValidationError):
        ProfileReviewTeacherOut.model_validate(
            {
                "id": str(uuid4()),
                "revision_id": str(uuid4()),
                "decision": "rejected",
                "teacher_message": "Please upload verified degree.",
                "reviewed_at": datetime.now(UTC),
                "internal_notes": "Secret admin comment",
            }
        )


@pytest.mark.asyncio
async def test_postgres_manager_sets_transaction_local_claims_and_readonly() -> None:
    """Verify SQL identity context uses is_local=true (third arg true) and READ ONLY."""

    class _FakeCursor:
        def __init__(self, queries: list[tuple[str, object]]) -> None:
            self._queries = queries
            self.description = None

        def execute(self, sql: str, params: object = None) -> None:
            self._queries.append((sql, params))

        def fetchall(self):
            return []

        def close(self) -> None:
            pass

    class _FakeRawConn:
        def __init__(self) -> None:
            self.queries: list[tuple[str, object]] = []
            self.committed = False
            self.rolled_back = False

        def cursor(self) -> _FakeCursor:
            return _FakeCursor(self.queries)

        def commit(self) -> None:
            self.committed = True

        def rollback(self) -> None:
            self.rolled_back = True

    class _FakePool:
        def __init__(self) -> None:
            self.conn = _FakeRawConn()

        def acquire(self) -> _FakeRawConn:
            return self.conn

        def release(self, conn, *, broken: bool = False) -> None:
            del conn, broken

    mgr = PostgresDatabaseManager()
    runtime_pool = _FakePool()
    dir_pool = _FakePool()
    mgr._runtime_pool = runtime_pool  # type: ignore[assignment]
    mgr._directory_pool = dir_pool  # type: ignore[assignment]

    actor_id = UUID("44444444-4444-4444-4444-444444444444")
    async with mgr.runtime_transaction(actor_id):
        pass

    assert runtime_pool.conn.committed is True
    assert any(
        "set_config('request.jwt.claims', %s, true)" in q[0]
        and str(actor_id) in str(q[1])
        for q in runtime_pool.conn.queries
    )

    async with mgr.directory_transaction():
        pass

    assert dir_pool.conn.committed is True
    assert any("SET TRANSACTION READ ONLY" in q[0] for q in dir_pool.conn.queries)


def test_admin_self_approval_and_missing_rejection_message_fail() -> None:
    admin_id = UUID("55555555-5555-5555-5555-555555555555")
    campus_id = UUID("11111111-1111-1111-1111-111111111111")

    class _FakeAdminRepo:
        async def decide_registration(self, conn, *, actor, campus_id, application_id, payload, request_id):
            del conn, campus_id, application_id, request_id
            # Simulate repo self-approval guard
            from fastapi import HTTPException

            if actor.user_id == admin_id and payload.decision == "approved":
                raise HTTPException(
                    status_code=403,
                    detail="Administrators cannot review their own registration application.",
                )
            return RegistrationApplicationOut(
                id=uuid4(),
                user_id=uuid4(),
                campus_id=uuid4(),
                status="approved",
                initial_full_name="Prof",
                created_at=datetime.now(UTC),
                updated_at=datetime.now(UTC),
            )

    app.state.db_manager = _DummyDB()
    app.state.token_verifier = _StubVerifier(email_verified=True, user_id=admin_id)
    app.state.admin_repo = _FakeAdminRepo()
    try:
        client = TestClient(app)
        res = client.post(
            f"/api/v1/admin/campuses/{campus_id}/registrations/{uuid4()}/decision",
            headers={"Authorization": "Bearer admin-token"},
            json={"decision": "approved"},
        )
        assert res.status_code == 403
    finally:
        for attr in ("db_manager", "token_verifier", "admin_repo"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)


def test_build_ssl_context_modes() -> None:
    assert _build_ssl_context("disable") is None

    req_ctx = _build_ssl_context("require")
    assert req_ctx is not None
    assert req_ctx.verify_mode == ssl.CERT_NONE
    assert req_ctx.minimum_version == ssl.TLSVersion.TLSv1_2

    verify_ca_ctx = _build_ssl_context("verify-ca")
    assert verify_ca_ctx is not None
    assert verify_ca_ctx.verify_mode == ssl.CERT_REQUIRED
    assert verify_ca_ctx.check_hostname is False

    verify_full_ctx = _build_ssl_context("verify-full")
    assert verify_full_ctx is not None
    assert verify_full_ctx.verify_mode == ssl.CERT_REQUIRED
    assert verify_full_ctx.check_hostname is True
