"""Explicitly allowlisted public teacher-directory response models."""

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator


class PublicTeacherDirectoryEntry(BaseModel):
    """Only the seven owner-approved public teacher profile fields."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    full_name: str = Field(min_length=1, max_length=200)
    photo_url: AnyHttpUrl | None = None
    designation: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=200)
    educational_qualifications: str = Field(min_length=1, max_length=10_000)
    subjects: list[str] = Field(default_factory=list, max_length=20)
    biography: str | None = Field(default=None, max_length=10_000)

    @field_validator("full_name", "educational_qualifications")
    @classmethod
    def reject_blank_required_public_values(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("value must not be blank")
        return value

    @field_validator("subjects")
    @classmethod
    def validate_subject_labels(cls, values: list[str]) -> list[str]:
        cleaned = [value.strip() for value in values]
        if any(not value for value in cleaned):
            raise ValueError("subject labels must not be blank")
        return cleaned

