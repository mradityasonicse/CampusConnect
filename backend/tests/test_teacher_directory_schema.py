"""Privacy contract tests for the public teacher-directory projection."""

import pytest
from pydantic import ValidationError

from app.schemas.teacher_directory import PublicTeacherDirectoryEntry


def test_public_projection_contains_only_approved_fields() -> None:
    entry = PublicTeacherDirectoryEntry.model_validate(
        {
            "full_name": "Dr. Asha Rao",
            "photo_url": "https://storage.example.test/teacher-photo/opaque-id",
            "designation": "Professor",
            "department": "Physics",
            "educational_qualifications": "PhD Physics",
            "subjects": ["Quantum Mechanics"],
            "biography": "Faculty profile.",
        }
    )

    assert set(entry.model_dump()) == {
        "full_name",
        "photo_url",
        "designation",
        "department",
        "educational_qualifications",
        "subjects",
        "biography",
    }
    assert "phone" not in entry.model_dump()
    assert "email" not in entry.model_dump()


@pytest.mark.parametrize(
    "private_field",
    [
        "phone",
        "email",
        "account_status",
        "internal_notes",
        "office_room_id",
        "pending_revision",
    ],
)
def test_public_projection_rejects_private_or_internal_fields(
    private_field: str,
) -> None:
    values = {
        "full_name": "Dr. Asha Rao",
        "educational_qualifications": "PhD Physics",
        private_field: "must never be serialized",
    }

    with pytest.raises(ValidationError):
        PublicTeacherDirectoryEntry.model_validate(values)


@pytest.mark.parametrize(
    "values",
    [
        {"full_name": " ", "educational_qualifications": "PhD Physics"},
        {"full_name": "Dr. Asha Rao", "educational_qualifications": " "},
        {
            "full_name": "Dr. Asha Rao",
            "educational_qualifications": "PhD Physics",
            "subjects": [" "],
        },
    ],
)
def test_public_projection_rejects_blank_values(values: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        PublicTeacherDirectoryEntry.model_validate(values)

