"""Translate PostgreSQL SQLSTATE errors into safe HTTP exceptions."""

import pg8000.dbapi
from fastapi import HTTPException, status


def _extract_sqlstate(exc: pg8000.dbapi.Error) -> str | None:
    if exc.args and isinstance(exc.args[0], dict):
        code = exc.args[0].get("C")
        if isinstance(code, str):
            return code
    return getattr(exc, "sqlstate", None)


def translate_pg_error(exc: pg8000.dbapi.Error) -> HTTPException:
    """Map PostgreSQL error codes without leaking internal schema details."""

    sqlstate = _extract_sqlstate(exc)
    if sqlstate == "42501":
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to perform this action.",
        )
    if sqlstate == "23505":
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A conflicting record already exists for this operation.",
        )
    if sqlstate in {"23503", "23514", "55000"}:
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The operation violates a business or lifecycle constraint.",
        )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="An unexpected database error occurred.",
    )
