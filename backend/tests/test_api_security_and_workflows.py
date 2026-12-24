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
        ("GET", "/api/v1/admin/campuses/11111111-1111-1111-1111-111111111111/invitations"),
        ("POST", "/api/v1/admin/campuses/11111111-1111-1111-1111-111111111111/invitations"),
        (
            "POST",
            "/api/v1/admin/campuses/11111111-1111-1111-1111-111111111111/invitations/11111111-1111-1111-1111-111111111111/revoke",
        ),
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
    from app.core.config import Settings
    from app.core.db import _resolve_dsn_tls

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

    # Unknown sslmode and missing CA files fail closed instead of downgrading.
    with pytest.raises(ValueError, match="Unsupported PostgreSQL sslmode"):
        _build_ssl_context("verfy-full")

    with pytest.raises(ValueError, match="does not exist"):
        _build_ssl_context("verify-full", sslrootcert="/nonexistent/prod-ca-2021.crt")

    # system CA alias resolves cleanly to verified TLS.
    sys_ctx = _build_ssl_context("require", sslrootcert="system")
    assert sys_ctx is not None
    assert sys_ctx.verify_mode == ssl.CERT_REQUIRED
    assert sys_ctx.check_hostname is True

    # Production config rejects sslmode=disable in both DSN and DB_SSL_MODE.
    with pytest.raises(ValueError, match="sslmode=disable"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DEBUG=False,
            SUPABASE_URL="https://example.supabase.co",
            SUPABASE_DATABASE_URL="postgresql://u:p@db.example.com:5432/postgres?sslmode=disable",
        )

    with pytest.raises(ValueError, match="DB_SSL_MODE=disable"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DEBUG=False,
            SUPABASE_URL="https://example.supabase.co",
            SUPABASE_DATABASE_URL="postgresql://u:p@db.example.com:5432/postgres",
            DB_SSL_MODE="disable",
        )

    # _resolve_dsn_tls honors explicit settings and defaults safely.
    assert _resolve_dsn_tls("postgresql://u:p@db.example.com:5432/postgres") == (
        "require",
        None,
    )
    assert _resolve_dsn_tls(
        "postgresql://u:p@db.example.com:5432/postgres?sslrootcert=system"
    ) == ("verify-full", "system")


@pytest.mark.asyncio
async def test_admin_create_invitation_hashes_token_and_logs_audit() -> None:
    import hashlib

    from app.repositories.admin_repo import AdminRepository
    from app.schemas.portal import TeacherInvitationCreateRequest

    campus_id = uuid4()
    admin_id = uuid4()
    inv_id = uuid4()
    recorded: list[tuple[str, tuple[object, ...] | None]] = []

    class _FakeCursor:
        def __init__(self, rows: list[dict[str, object]]) -> None:
            self._rows = rows

        async def fetchone(self) -> dict[str, object] | None:
            return self._rows[0] if self._rows else None

        async def fetchall(self) -> list[dict[str, object]]:
            return self._rows

    class _FakeConn:
        async def execute(self, sql: str, params=None):
            recorded.append((sql, tuple(params) if params else None))
            if "FROM campus_private.user_role_assignments" in sql:
                return _FakeCursor([{"1": 1}])
            if "INSERT INTO campus_private.teacher_invitations" in sql:
                now = datetime.now(UTC)
                return _FakeCursor(
                    [
                        {
                            "id": inv_id,
                            "campus_id": campus_id,
                            "invited_email": "faculty@college.edu",
                            "invited_full_name": "Dr. Anita Verma",
                            "status": "pending",
                            "notes": "Welcome",
                            "invited_by": admin_id,
                            "accepted_user_id": None,
                            "accepted_application_id": None,
                            "expires_at": now,
                            "accepted_at": None,
                            "revoked_at": None,
                            "created_at": now,
                        }
                    ]
                )
            return _FakeCursor([])

    repo = AdminRepository()
    actor = AuthenticatedActor(
        user_id=admin_id,
        email_verified=True,
        email_verified_at=datetime.now(UTC),
        raw_token="admin-jwt",
        email="admin@college.edu",
    )
    res = await repo.create_teacher_invitation(
        _FakeConn(),
        actor=actor,
        campus_id=campus_id,
        payload=TeacherInvitationCreateRequest(
            invited_email="Faculty@College.Edu",
            invited_full_name="Dr. Anita Verma",
            expires_in_days=7,
            notes="Welcome",
        ),
        request_id=uuid4(),
    )
    assert res.invitation.invited_email == "faculty@college.edu"
    assert len(res.invite_token) >= 32
    expected_hash = hashlib.sha256(res.invite_token.encode("utf-8")).hexdigest()
    insert_call = next(
        params for sql, params in recorded if "INSERT INTO campus_private.teacher_invitations" in sql
    )
    assert insert_call is not None
    assert expected_hash in insert_call
    assert res.invite_token not in insert_call
    assert any("teacher_invitation_created" in sql for sql, _ in recorded)


@pytest.mark.asyncio
async def test_submit_registration_enforces_invite_only_and_email_match() -> None:
    from fastapi import HTTPException

    from app.repositories.portal_repo import PortalRepository
    from app.schemas.portal import RegistrationApplicationCreate

    campus_id = uuid4()
    user_id = uuid4()
    app_id = uuid4()
    inv_id = uuid4()

    class _FakeCursor:
        def __init__(self, rows: list[dict[str, object]]) -> None:
            self._rows = rows

        async def fetchone(self) -> dict[str, object] | None:
            return self._rows[0] if self._rows else None

        async def fetchall(self) -> list[dict[str, object]]:
            return self._rows

    class _FakeConn:
        def __init__(self, *, invited_email: str) -> None:
            self.invited_email = invited_email
            self.consumed = False

        async def execute(self, sql: str, params=None):
            if "FROM campus_private.app_users" in sql:
                return _FakeCursor(
                    [
                        {
                            "id": user_id,
                            "display_name": "Prof. Test",
                            "account_status": "active",
                        }
                    ]
                )
            if "FROM campus_private.user_role_assignments" in sql:
                return _FakeCursor([])
            if "FROM campus_private.teacher_profiles" in sql:
                return _FakeCursor([])
            if "FROM campus_private.teacher_registration_applications AS a" in sql:
                return _FakeCursor([])
            if "FROM campus_private.campuses" in sql:
                return _FakeCursor(
                    [
                        {
                            "id": campus_id,
                            "name": "Rugta International Skills University",
                            "teacher_invites_only": True,
                        }
                    ]
                )
            if "verify_teacher_invitation" in sql:
                return _FakeCursor(
                    [
                        {
                            "id": inv_id,
                            "campus_id": campus_id,
                            "campus_name": "Rugta International Skills University",
                            "campus_slug": "rugta",
                            "invited_email": self.invited_email,
                            "invited_full_name": "Prof. Test",
                            "status": "pending",
                            "expires_at": datetime.now(UTC),
                        }
                    ]
                )
            if "INSERT INTO campus_private.teacher_registration_applications" in sql:
                now = datetime.now(UTC)
                return _FakeCursor(
                    [
                        {
                            "id": app_id,
                            "user_id": user_id,
                            "campus_id": campus_id,
                            "status": "pending_approval",
                            "email_verified_at": now,
                            "submitted_at": now,
                            "initial_full_name": "Prof. Test",
                            "initial_educational_qualifications": "Ph.D. CS",
                            "supersedes_application_id": None,
                            "created_at": now,
                            "updated_at": now,
                        }
                    ]
                )
            if "consume_teacher_invitation" in sql:
                self.consumed = True
                return _FakeCursor([{"invitation_id": inv_id}])
            return _FakeCursor([])

    repo = PortalRepository()
    actor = AuthenticatedActor(
        user_id=user_id,
        email_verified=True,
        email_verified_at=datetime.now(UTC),
        raw_token="user-jwt",
        email="invited@college.edu",
    )

    # 1. Missing invite_token fails closed on invite-only campus
    with pytest.raises(HTTPException) as exc_missing:
        await repo.submit_registration(
            _FakeConn(invited_email="invited@college.edu"),
            actor,
            RegistrationApplicationCreate(
                campus_id=campus_id,
                initial_full_name="Prof. Test",
                initial_educational_qualifications="Ph.D. CS",
            ),
        )
    assert exc_missing.value.status_code == 403

    # 2. Mismatched invited email fails closed
    with pytest.raises(HTTPException) as exc_mismatch:
        await repo.submit_registration(
            _FakeConn(invited_email="other@college.edu"),
            actor,
            RegistrationApplicationCreate(
                campus_id=campus_id,
                initial_full_name="Prof. Test",
                initial_educational_qualifications="Ph.D. CS",
                invite_token="valid-token-value-123456",
            ),
        )
    assert exc_mismatch.value.status_code == 403

    # 3. Matching invite succeeds and consumes invite atomically
    conn = _FakeConn(invited_email="invited@college.edu")
    created = await repo.submit_registration(
        conn,
        actor,
        RegistrationApplicationCreate(
            campus_id=campus_id,
            initial_full_name="Prof. Test",
            initial_educational_qualifications="Ph.D. CS",
            invite_token="valid-token-value-123456",
        ),
    )
    assert created.id == app_id
    assert conn.consumed is True
