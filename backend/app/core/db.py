"""Pure-Python bounded TLS PostgreSQL pools and transaction-local RLS identity."""

import json
import logging
import ssl
import time
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from functools import partial
from pathlib import Path
from queue import Empty, Full, LifoQueue
from threading import BoundedSemaphore, Lock
from typing import Any, Protocol
from urllib.parse import parse_qs, unquote, urlparse
from uuid import UUID

import anyio
import pg8000.dbapi
from fastapi import HTTPException, Request, status

from app.core.config import settings

logger = logging.getLogger("campusconnect.db")

_IDLE_PING_THRESHOLD_SECONDS = 60.0


class AsyncDBResult(Protocol):
    """Protocol for query result rows."""

    async def fetchone(self) -> dict[str, Any] | None: ...
    async def fetchall(self) -> list[dict[str, Any]]: ...


class AsyncDBConnection(Protocol):
    """Protocol for a transaction-scoped database connection."""

    async def execute(
        self, sql: str, params: Sequence[Any] | None = None
    ) -> AsyncDBResult: ...


class DatabaseManager(Protocol):
    """Protocol for acquiring scoped PostgreSQL transactions."""

    async def startup(self) -> None: ...
    async def shutdown(self) -> None: ...

    @asynccontextmanager
    def directory_transaction(self) -> AsyncIterator[AsyncDBConnection]: ...

    @asynccontextmanager
    def runtime_transaction(
        self, actor_id: UUID | None
    ) -> AsyncIterator[AsyncDBConnection]: ...


class _SyncCursorResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows
        self._index = 0

    async def fetchone(self) -> dict[str, Any] | None:
        if self._index >= len(self._rows):
            return None
        row = self._rows[self._index]
        self._index += 1
        return row

    async def fetchall(self) -> list[dict[str, Any]]:
        remaining = self._rows[self._index :]
        self._index = len(self._rows)
        return remaining


class _Pg8000AsyncConnection:
    """Async facade over a single pg8000 DB-API connection."""

    def __init__(self, raw_conn: pg8000.dbapi.Connection) -> None:
        self._conn = raw_conn

    def _exec_sync(
        self, sql: str, params: Sequence[Any] | None = None
    ) -> list[dict[str, Any]]:
        cursor = self._conn.cursor()
        try:
            cursor.execute(sql, tuple(params) if params is not None else ())
            if cursor.description is None:
                return []
            columns = [desc[0] for desc in cursor.description]
            return [dict(zip(columns, row, strict=True)) for row in cursor.fetchall()]
        finally:
            cursor.close()

    async def execute(
        self, sql: str, params: Sequence[Any] | None = None
    ) -> AsyncDBResult:
        rows = await anyio.to_thread.run_sync(self._exec_sync, sql, params)
        return _SyncCursorResult(rows)


_VALID_SSL_MODES = frozenset(
    {"disable", "allow", "prefer", "require", "verify-ca", "verify-full"}
)


def _resolve_dsn_tls(dsn: str) -> tuple[str, str | None]:
    """Resolve effective PostgreSQL sslmode and sslrootcert from DSN + settings."""
    qs = parse_qs(urlparse(dsn).query)
    dsn_mode = (qs.get("sslmode", [""])[0] or "").strip().lower()
    dsn_cert = (qs.get("sslrootcert", [""])[0] or "").strip() or None
    sslrootcert = settings.DB_SSL_ROOT_CERT or dsn_cert
    if settings.DB_SSL_MODE:
        sslmode = settings.DB_SSL_MODE.lower()
    elif dsn_mode:
        sslmode = dsn_mode
    elif sslrootcert:
        # Fail tighter when an explicit CA bundle is configured.
        sslmode = "verify-full"
    else:
        sslmode = "require"
    return sslmode, sslrootcert


def _build_ssl_context(sslmode: str, sslrootcert: str | None = None) -> ssl.SSLContext | None:
    """Build a TLS context matching PostgreSQL libpq sslmode semantics.

    Rejects unknown modes and missing CA files instead of silently downgrading.
    """
    mode = (sslmode or "require").strip().lower()
    if mode not in _VALID_SSL_MODES:
        raise ValueError(
            f"Unsupported PostgreSQL sslmode '{sslmode}'. "
            f"Expected one of: {', '.join(sorted(_VALID_SSL_MODES))}."
        )
    if mode == "disable":
        return None
    if mode in {"allow", "prefer", "require"} and not sslrootcert:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx
    cafile: str | None = None
    if sslrootcert and sslrootcert.lower() != "system":
        cert_path = Path(sslrootcert).expanduser()
        if not cert_path.is_file():
            raise ValueError(
                f"PostgreSQL sslrootcert file does not exist: {cert_path}"
            )
        cafile = str(cert_path)
    ctx = ssl.create_default_context(cafile=cafile)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.verify_mode = ssl.CERT_REQUIRED
    ctx.check_hostname = mode != "verify-ca"
    return ctx


def _connect_pg8000(dsn: str) -> pg8000.dbapi.Connection:
    parsed = urlparse(dsn)
    if parsed.scheme not in {"postgres", "postgresql"}:
        raise ValueError("Database URL must use postgres:// or postgresql:// scheme")
    sslmode, sslrootcert = _resolve_dsn_tls(dsn)
    if settings.ENVIRONMENT.lower() == "production":
        if sslmode == "disable":
            raise ValueError("PostgreSQL TLS cannot be disabled in production")
        if sslmode not in {"verify-full", "verify-ca"} and not sslrootcert:
            logger.warning(
                "PostgreSQL TLS is using unverified sslmode=%s without sslrootcert. "
                "Set DB_SSL_ROOT_CERT to your Supabase CA certificate and "
                "DB_SSL_MODE=verify-full to prevent MITM attacks.",
                sslmode,
            )
    ssl_ctx = _build_ssl_context(sslmode, sslrootcert=sslrootcert)
    return pg8000.dbapi.connect(
        user=unquote(parsed.username or ""),
        password=unquote(parsed.password or ""),
        host=parsed.hostname or "localhost",
        port=parsed.port or 5432,
        database=parsed.path.lstrip("/") or "postgres",
        ssl_context=ssl_ctx,
        timeout=10,
    )


class _PooledConn:
    __slots__ = ("conn", "last_used")

    def __init__(self, conn: pg8000.dbapi.Connection) -> None:
        self.conn = conn
        self.last_used = time.monotonic()


class _BoundedPgPool:
    """Thread-safe strictly bounded pool of pg8000 TLS connections.

    Enforces ``max_size`` with a ``BoundedSemaphore`` and acquire timeout so
    sudden traffic spikes fail fast with HTTP 503 instead of exhausting
    PostgreSQL connection slots.
    """

    def __init__(
        self,
        name: str,
        dsn: str,
        min_size: int,
        max_size: int,
        acquire_timeout: float,
    ) -> None:
        self._name = name
        self._dsn = dsn
        self._min_size = min_size
        self._max_size = max_size
        self._acquire_timeout = acquire_timeout
        self._semaphore = BoundedSemaphore(value=max_size)
        self._idle: LifoQueue[_PooledConn] = LifoQueue(maxsize=max_size)
        self._stats_lock = Lock()
        self._in_use = 0
        self._created = 0

    def _is_alive(self, conn: pg8000.dbapi.Connection) -> bool:
        try:
            cur = conn.cursor()
            try:
                cur.execute("SELECT 1")
                cur.fetchone()
            finally:
                cur.close()
            conn.rollback()
            return True
        except (pg8000.dbapi.Error, OSError):
            return False

    def _close_quietly(self, conn: pg8000.dbapi.Connection) -> None:
        try:
            conn.close()
        except (pg8000.dbapi.Error, OSError) as exc:
            logger.debug("Ignoring connection close failure (%s)", type(exc).__name__)

    def warm(self) -> None:
        for _ in range(self._min_size):
            pooled = _PooledConn(_connect_pg8000(self._dsn))
            self._idle.put(pooled)
            with self._stats_lock:
                self._created += 1

    def acquire(self) -> pg8000.dbapi.Connection:
        if not self._semaphore.acquire(timeout=self._acquire_timeout):
            logger.warning("Database pool '%s' saturated (max=%d)", self._name, self._max_size)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database is busy. Please retry shortly.",
                headers={"Retry-After": "1"},
            )
        try:
            while True:
                try:
                    pooled = self._idle.get_nowait()
                except Empty:
                    conn = _connect_pg8000(self._dsn)
                    with self._stats_lock:
                        self._created += 1
                        self._in_use += 1
                    return conn

                idle_for = time.monotonic() - pooled.last_used
                if idle_for >= _IDLE_PING_THRESHOLD_SECONDS and not self._is_alive(pooled.conn):
                    self._close_quietly(pooled.conn)
                    continue
                with self._stats_lock:
                    self._in_use += 1
                return pooled.conn
        except BaseException:
            self._semaphore.release()
            raise

    def release(self, conn: pg8000.dbapi.Connection, *, broken: bool = False) -> None:
        try:
            if broken:
                self._close_quietly(conn)
            else:
                pooled = _PooledConn(conn)
                try:
                    self._idle.put_nowait(pooled)
                except Full:
                    self._close_quietly(conn)
        finally:
            with self._stats_lock:
                if self._in_use > 0:
                    self._in_use -= 1
            self._semaphore.release()

    def close_all(self) -> None:
        while True:
            try:
                pooled = self._idle.get_nowait()
            except Empty:
                break
            self._close_quietly(pooled.conn)

    def stats(self) -> dict[str, int]:
        with self._stats_lock:
            return {
                "max_size": self._max_size,
                "in_use": self._in_use,
                "idle": self._idle.qsize(),
                "total_created": self._created,
            }


def _begin_and_configure(
    raw_conn: pg8000.dbapi.Connection,
    *,
    read_only: bool,
    statement_timeout_ms: int,
    claims_json: str | None = None,
) -> None:
    cur = raw_conn.cursor()
    try:
        cur.execute("BEGIN")
        if read_only:
            cur.execute("SET TRANSACTION READ ONLY")
        if claims_json is not None:
            cur.execute(
                "SELECT set_config('statement_timeout', %s, true), "
                "set_config('request.jwt.claims', %s, true)",
                (str(statement_timeout_ms), claims_json),
            )
        else:
            cur.execute(
                "SELECT set_config('statement_timeout', %s, true)",
                (str(statement_timeout_ms),),
            )
    finally:
        cur.close()


class PostgresDatabaseManager:
    """Manages least-privilege bounded pools for directory reads and runtime operations."""

    def __init__(self) -> None:
        self._runtime_pool: _BoundedPgPool | None = None
        self._directory_pool: _BoundedPgPool | None = None

    async def startup(self) -> None:
        if settings.SUPABASE_DATABASE_URL:
            self._runtime_pool = _BoundedPgPool(
                "runtime",
                settings.SUPABASE_DATABASE_URL,
                settings.DB_POOL_MIN_SIZE,
                settings.DB_POOL_MAX_SIZE,
                settings.DB_POOL_ACQUIRE_TIMEOUT_SECONDS,
            )
            await anyio.to_thread.run_sync(self._runtime_pool.warm)
            logger.info(
                "Initialized bounded runtime PostgreSQL pool (max=%d).",
                settings.DB_POOL_MAX_SIZE,
            )

        directory_dsn = (
            settings.SUPABASE_DIRECTORY_DATABASE_URL or settings.SUPABASE_DATABASE_URL
        )
        if directory_dsn:
            self._directory_pool = _BoundedPgPool(
                "directory",
                directory_dsn,
                settings.DB_POOL_MIN_SIZE,
                settings.DB_POOL_MAX_SIZE,
                settings.DB_POOL_ACQUIRE_TIMEOUT_SECONDS,
            )
            await anyio.to_thread.run_sync(self._directory_pool.warm)
            logger.info(
                "Initialized bounded directory reader PostgreSQL pool (max=%d).",
                settings.DB_POOL_MAX_SIZE,
            )

    async def shutdown(self) -> None:
        if self._directory_pool is not None:
            await anyio.to_thread.run_sync(self._directory_pool.close_all)
            self._directory_pool = None
        if self._runtime_pool is not None:
            await anyio.to_thread.run_sync(self._runtime_pool.close_all)
            self._runtime_pool = None

    async def _acquire_and_begin(
        self,
        pool: _BoundedPgPool,
        *,
        read_only: bool,
        claims_json: str | None = None,
    ) -> pg8000.dbapi.Connection:
        """Acquire a connection and start a configured transaction, retrying once if stale."""
        for attempt in range(2):
            raw_conn = await anyio.to_thread.run_sync(pool.acquire)
            try:
                await anyio.to_thread.run_sync(
                    partial(
                        _begin_and_configure,
                        raw_conn,
                        read_only=read_only,
                        statement_timeout_ms=settings.DB_STATEMENT_TIMEOUT_MS,
                        claims_json=claims_json,
                    )
                )
                return raw_conn
            except (pg8000.dbapi.Error, OSError) as exc:
                logger.warning(
                    "Connection start failed (attempt=%d, %s); discarding.",
                    attempt + 1,
                    type(exc).__name__,
                )
                await anyio.to_thread.run_sync(partial(pool.release, raw_conn, broken=True))
                if attempt == 1:
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail="Database connection temporarily unavailable.",
                        headers={"Retry-After": "1"},
                    ) from exc
        raise AssertionError("unreachable")

    @asynccontextmanager
    async def directory_transaction(self) -> AsyncIterator[AsyncDBConnection]:
        """Acquire a read-only transaction using the directory reader principal."""

        if self._directory_pool is None:
            await self.startup()
        if self._directory_pool is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connection is not configured.",
            )

        raw_conn = await self._acquire_and_begin(self._directory_pool, read_only=True)
        conn = _Pg8000AsyncConnection(raw_conn)
        broken = False
        try:
            yield conn
            await anyio.to_thread.run_sync(raw_conn.commit)
        except Exception:
            try:
                await anyio.to_thread.run_sync(raw_conn.rollback)
            except (pg8000.dbapi.Error, OSError) as rollback_exc:
                logger.warning("Rollback failed (%s)", type(rollback_exc).__name__)
                broken = True
            raise
        finally:
            await anyio.to_thread.run_sync(
                partial(self._directory_pool.release, raw_conn, broken=broken)
            )

    @asynccontextmanager
    async def runtime_transaction(
        self, actor_id: UUID | None
    ) -> AsyncIterator[AsyncDBConnection]:
        """Acquire an explicit transaction with transaction-local verified subject."""

        if self._runtime_pool is None:
            await self.startup()
        if self._runtime_pool is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connection is not configured.",
            )

        claims_json = json.dumps({"sub": str(actor_id)}) if actor_id else ""
        raw_conn = await self._acquire_and_begin(
            self._runtime_pool, read_only=False, claims_json=claims_json
        )
        conn = _Pg8000AsyncConnection(raw_conn)
        broken = False
        try:
            yield conn
            await anyio.to_thread.run_sync(raw_conn.commit)
        except Exception:
            try:
                await anyio.to_thread.run_sync(raw_conn.rollback)
            except (pg8000.dbapi.Error, OSError) as rollback_exc:
                logger.warning("Rollback failed (%s)", type(rollback_exc).__name__)
                broken = True
            raise
        finally:
            await anyio.to_thread.run_sync(
                partial(self._runtime_pool.release, raw_conn, broken=broken)
            )

    async def ping(self) -> bool:
        """Verify live read connectivity to PostgreSQL."""
        if self._directory_pool is None:
            return False
        async with self.directory_transaction() as conn:
            cur = await conn.execute("SELECT 1 AS ok")
            row = await cur.fetchone()
            return bool(row and row.get("ok") == 1)

    def pool_stats(self) -> dict[str, dict[str, int]]:
        stats: dict[str, dict[str, int]] = {}
        if self._runtime_pool is not None:
            stats["runtime"] = self._runtime_pool.stats()
        if self._directory_pool is not None:
            stats["directory"] = self._directory_pool.stats()
        return stats


_default_db_manager = PostgresDatabaseManager()


def get_db_manager(request: Request) -> DatabaseManager:
    """Resolve the active DatabaseManager (overridable in app.state or tests)."""

    manager = getattr(request.app.state, "db_manager", None)
    if manager is not None:
        return manager
    return _default_db_manager
