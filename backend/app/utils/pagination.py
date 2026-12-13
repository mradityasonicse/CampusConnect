"""Shared pagination metadata calculation helper."""

from app.schemas.pagination import PaginationMetadata


def build_pagination_metadata(
    *, page: int, page_size: int, total: int
) -> PaginationMetadata:
    """Compute consistent PaginationMetadata from a query total."""

    total_pages = (total + page_size - 1) // page_size if total > 0 else 0
    return PaginationMetadata(
        page=page,
        page_size=page_size,
        total=total,
        total_pages=total_pages,
        has_next=page < total_pages,
        has_previous=page > 1,
    )
