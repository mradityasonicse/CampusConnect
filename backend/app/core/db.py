"""Pure-Python TLS PostgreSQL pools and transaction-local RLS identity."""

import json
import logging
import ssl
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from functools import partial
from queue import Empty, Full, LifoQueue
from typing import Any, Protocol
from urllib.parse import parse_qs, unquote, urlparse
from uuid import UUID

import anyio
import pg8000.dbapi
from fastapi import HTTPException, Request, status

from app.core.config import settings

logger = logging.getLogger("campusconnect.db")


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


def _build_ssl_context(sslmode: str, sslrootcert: str | None = None) -> ssl.SSLContext | None:
    """Build a TLS context matching PostgreSQL libpq sslmode semantics."""
    mode = (sslmode or "require").lower()
    if mode == "disable":
        return None
    if mode in {"allow", "prefer", "require"} and not sslrootcert:
        # Match libpq sslmode=require: enforce TLS 1.2+ transport encryption without
        # rejecting managed Postgres chains (e.g. Supabase pooler root CA).
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx
    ctx = ssl.create_default_context(cafile=sslrootcert or None)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    if mode == "verify-ca":
        ctx.check_hostname = False
    return ctx


def _connect_pg8000(dsn: str) -> pg8000.dbapi.Connection:
    parsed = urlparse(dsn)
    if parsed.scheme not in {"postgres", "postgresql"}:
        raise ValueError("Database URL must use postgres:// or postgresql:// scheme")
    qs = parse_qs(parsed.query)
    sslmode = (qs.get("sslmode", ["require"])[0] or "require").lower()
    sslrootcert = qs.get("sslrootcert", [None])[0]
    ssl_ctx = _build_ssl_context(sslmode, sslrootcert=sslrootcert)
    return pg8000.dbapi.connect(
        user=unquote(parsed.username or ""),
        password=unquote(parsed.password or ""),
        host=parsed.hostname or "localhost",
        port=parsed.port or 5432,
        database=parsed.path.lstrip("/") or "postgres",
        ssl_context=ssl_ctx,
        timeout=15,
    )


class _SimplePgPool:
    """Thread-safe bounded pool of pg8000 TLS connections."""

    def __init__(self, dsn: str, min_size: int, max_size: int) -> None:
        self._dsn = dsn
        self._min_size = min_size
        self._max_size = max_size
        self._idle: LifoQueue[pg8000.dbapi.Connection] = LifoQueue(maxsize=max_size)

    def warm(self) -> None:
        for _ in range(self._min_size):
            self._idle.put(_connect_pg8000(self._dsn))

    def acquire(self) -> pg8000.dbapi.Connection:
        try:
            return self._idle.get_nowait()
        except Empty:
            return _connect_pg8000(self._dsn)

    def _close_quietly(self, conn: pg8000.dbapi.Connection) -> None:
        try:
            conn.close()
        except (pg8000.dbapi.Error, OSError) as exc:
            logger.debug("Ignoring connection close failure (%s)", type(exc).__name__)

    def release(self, conn: pg8000.dbapi.Connection, *, broken: bool = False) -> None:
        if broken:
            self._close_quietly(conn)
            return
        try:
            self._idle.put_nowait(conn)
        except Full:
            self._close_quietly(conn)

    def close_all(self) -> None:
        while True:
            try:
                conn = self._idle.get_nowait()
            except Empty:
                break
            self._close_quietly(conn)


class PostgresDatabaseManager:
    """Manages least-privilege pools for directory reads and runtime operations."""

    def __init__(self) -> None:
        self._runtime_pool: _SimplePgPool | None = None
        self._directory_pool: _SimplePgPool | None = None

    async def startup(self) -> None:
        if settings.SUPABASE_DATABASE_URL:
            self._runtime_pool = _SimplePgPool(
                settings.SUPABASE_DATABASE_URL,
                settings.DB_POOL_MIN_SIZE,
                settings.DB_POOL_MAX_SIZE,
            )
            await anyio.to_thread.run_sync(self._runtime_pool.warm)
            logger.info("Initialized runtime PostgreSQL pool.")

        directory_dsn = (
            settings.SUPABASE_DIRECTORY_DATABASE_URL or settings.SUPABASE_DATABASE_URL
        )
        if directory_dsn:
            self._directory_pool = _SimplePgPool(
                directory_dsn,
                settings.DB_POOL_MIN_SIZE,
                settings.DB_POOL_MAX_SIZE,
            )
            await anyio.to_thread.run_sync(self._directory_pool.warm)
            logger.info("Initialized directory reader PostgreSQL pool.")

    async def shutdown(self) -> None:
        if self._directory_pool is not None:
            await anyio.to_thread.run_sync(self._directory_pool.close_all)
            self._directory_pool = None
        if self._runtime_pool is not None:
            await anyio.to_thread.run_sync(self._runtime_pool.close_all)
            self._runtime_pool = None

    @asynccontextmanager
    async def directory_transaction(self) -> AsyncIterator[AsyncDBConnection]:
        """Acquire a read-only transaction using the directory reader principal."""

        if self._directory_pool is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connection is not configured.",
            )

        raw_conn = await anyio.to_thread.run_sync(self._directory_pool.acquire)
        conn = _Pg8000AsyncConnection(raw_conn)
        broken = False
        try:
            await conn.execute("BEGIN")
            await conn.execute("SET TRANSACTION READ ONLY")
            await conn.execute(
                "SELECT set_config('statement_timeout', %s, true)",
                (str(settings.DB_STATEMENT_TIMEOUT_MS),),
            )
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
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connection is not configured.",
            )

        claims_json = json.dumps({"sub": str(actor_id)}) if actor_id else ""
        raw_conn = await anyio.to_thread.run_sync(self._runtime_pool.acquire)
        conn = _Pg8000AsyncConnection(raw_conn)
        broken = False
        try:
            await conn.execute("BEGIN")
            await conn.execute(
                "SELECT set_config('statement_timeout', %s, true)",
                (str(settings.DB_STATEMENT_TIMEOUT_MS),),
            )
            await conn.execute(
                "SELECT set_config('request.jwt.claims', %s, true)",
                (claims_json,),
            )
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


_default_db_manager = PostgresDatabaseManager()


def get_db_manager(request: Request) -> DatabaseManager:
    """Resolve the active DatabaseManager (overridable in app.state or tests)."""

    manager = getattr(request.app.state, "db_manager", None)
    if manager is not None:
        return manager
    return _default_db_manager
