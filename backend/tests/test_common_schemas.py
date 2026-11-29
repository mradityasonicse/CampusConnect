"""Validation tests for reusable API schemas."""

import pytest
from pydantic import ValidationError

from app.schemas.errors import APIErrorResponse
from app.schemas.pagination import PaginationMetadata, PaginationParams


def test_pagination_params_defaults() -> None:
    params = PaginationParams()

    assert params.page == 1
    assert params.page_size == 20


@pytest.mark.parametrize("page", [0, -1])
def test_pagination_params_reject_invalid_page(page: int) -> None:
    with pytest.raises(ValidationError):
        PaginationParams(page=page)


@pytest.mark.parametrize("page_size", [0, -1, 101])
def test_pagination_params_reject_invalid_page_size(page_size: int) -> None:
    with pytest.raises(ValidationError):
        PaginationParams(page_size=page_size)


def test_pagination_params_accepts_maximum_page_size() -> None:
    assert PaginationParams(page_size=100).page_size == 100


def test_pagination_metadata_accepts_consistent_values() -> None:
    metadata = PaginationMetadata(
        page=2,
        page_size=20,
        total=45,
        total_pages=3,
        has_next=True,
        has_previous=True,
    )

    assert metadata.total_pages == 3


@pytest.mark.parametrize(
    "changes",
    [
        {"page": 0},
        {"page_size": 101},
        {"total": -1},
        {"total_pages": 4},
        {"has_next": False},
        {"has_previous": False},
    ],
)
def test_pagination_metadata_rejects_invalid_values(changes: dict[str, object]) -> None:
    values: dict[str, object] = {
        "page": 2,
        "page_size": 20,
        "total": 45,
        "total_pages": 3,
        "has_next": True,
        "has_previous": True,
    }
    values.update(changes)

    with pytest.raises(ValidationError):
        PaginationMetadata.model_validate(values)


def test_api_error_response_accepts_application_or_validation_details() -> None:
    application_error = APIErrorResponse(
        error_code="TEACHER_NOT_FOUND",
        message="The requested teacher was not found.",
    )
    validation_error = APIErrorResponse(
        error_code="VALIDATION_ERROR",
        message="One or more request fields are invalid.",
        details=[{"loc": ["query", "page"], "msg": "Input should be >= 1"}],
    )

    assert application_error.details is None
    assert validation_error.details[0]["loc"] == ["query", "page"]


@pytest.mark.parametrize(
    "values",
    [
        {"error_code": " ", "message": "A message"},
        {"error_code": "ERROR", "message": "  "},
        {"error_code": "ERROR", "message": "A message", "details": "invalid"},
    ],
)
def test_api_error_response_rejects_invalid_values(values: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        APIErrorResponse.model_validate(values)
