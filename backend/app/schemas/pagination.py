"""Reusable request and response schemas for paginated API results."""

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PaginationParams(BaseModel):
    """Validated pagination inputs for list and search endpoints."""

    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)


class PaginationMetadata(BaseModel):
    """Pagination details accompanying a paginated response."""

    model_config = ConfigDict(extra="forbid")

    page: int = Field(ge=1)
    page_size: int = Field(ge=1, le=100)
    total: int = Field(ge=0)
    total_pages: int = Field(ge=0)
    has_next: bool
    has_previous: bool

    @model_validator(mode="after")
    def validate_pagination_state(self) -> "PaginationMetadata":
        expected_total_pages = (self.total + self.page_size - 1) // self.page_size
        if self.total_pages != expected_total_pages:
            raise ValueError("total_pages must match total and page_size")

        if self.has_next != (self.page < self.total_pages):
            raise ValueError("has_next must match page and total_pages")

        if self.has_previous != (self.page > 1):
            raise ValueError("has_previous must match page")

        return self
