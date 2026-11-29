"""Standardized error response schema for future API error handling."""

from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class APIErrorResponse(BaseModel):
    """Common error payload for application and request validation errors."""

    model_config = ConfigDict(extra="forbid")

    error_code: NonEmptyText = Field(
        description="Stable machine-readable identifier for the error."
    )
    message: NonEmptyText = Field(description="Human-readable explanation of the error.")
    details: dict[str, Any] | list[dict[str, Any]] | None = Field(
        default=None,
        description="Optional structured application or request validation details.",
    )
