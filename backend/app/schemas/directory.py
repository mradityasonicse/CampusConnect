"""Schemas for public teacher directory, campuses, and public taxonomy."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.pagination import PaginationMetadata
from app.schemas.teacher_directory import PublicTeacherDirectoryEntry


class CampusPublicOut(BaseModel):
    """Active campus metadata exposed for public discovery and registration."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    name: str
    slug: str
    timezone: str
    teacher_invites_only: bool = True
    operating_days: list[Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]] = Field(
        default_factory=lambda: ["mon", "tue", "wed", "thu", "fri", "sat"]
    )


class TaxonomyItemPublicOut(BaseModel):
    """Public active department, designation, or subject option."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    campus_id: UUID
    name: str
    code: str | None = None
    department_id: UUID | None = None


class PublicTaxonomyCatalogOut(BaseModel):
    """Grouped active public taxonomy for directory filtering."""

    model_config = ConfigDict(extra="forbid")

    campus: CampusPublicOut
    departments: list[TaxonomyItemPublicOut]
    designations: list[TaxonomyItemPublicOut]
    subjects: list[TaxonomyItemPublicOut]


class PublicTeacherDirectoryItem(PublicTeacherDirectoryEntry):
    """Public directory entry paired with an opaque profile identifier."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: UUID
    campus_slug: str
    campus_name: str
    updated_at: datetime


class PublicTeacherDirectoryPage(BaseModel):
    """Paginated response for the public teacher directory."""

    model_config = ConfigDict(extra="forbid")

    items: list[PublicTeacherDirectoryItem] = Field(default_factory=list)
    pagination: PaginationMetadata
