"""Schemas for public teacher timetables, teacher timetable editor, and admin oversight."""

from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.directory import TaxonomyItemPublicOut
from app.schemas.portal import RoomOptionOut

DayOfWeek = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
TimetableEntryType = Literal[
    "lecture", "lab", "tutorial", "office_hour", "free_period", "break", "other"
]
TimetableExceptionType = Literal["holiday", "cancelled", "substitution", "rescheduled"]


class BuildingOptionOut(BaseModel):
    """Safe building choice for teacher timetable editor (no address/coordinates)."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    name: str
    code: str | None = None
    is_active: bool


class PublicTimetableExceptionOut(BaseModel):
    """Allowlisted public timetable exception (cancellation, holiday, substitution)."""

    model_config = ConfigDict(extra="forbid")

    exception_id: UUID
    entry_id: UUID
    exception_date: date
    exception_type: TimetableExceptionType
    replacement_building_name: str | None = None
    replacement_building_code: str | None = None
    replacement_room_code: str | None = None
    replacement_room_public_label: str | None = None
    replacement_start_time: time | None = None
    replacement_end_time: time | None = None
    public_note: str | None = None


class PublicTimetableSlotOut(BaseModel):
    """Allowlisted public timetable slot including timetable-linked building and room."""

    model_config = ConfigDict(extra="forbid")

    entry_id: UUID
    day_of_week: DayOfWeek
    start_time: time
    end_time: time
    entry_type: TimetableEntryType
    subject_name: str | None = None
    class_course: str | None = None
    class_section: str | None = None
    building_name: str | None = None
    building_code: str | None = None
    room_code: str | None = None
    room_public_label: str | None = None
    room_type: Literal["classroom", "lab", "office", "other"] | None = None
    effective_from: date | None = None
    effective_until: date | None = None
    needs_location_review: bool = False
    exceptions: list[PublicTimetableExceptionOut] = Field(default_factory=list)
    updated_at: datetime


class TeacherFreeTimeLocationOut(BaseModel):
    """Public building/cabin location where a teacher sits in free time."""

    model_config = ConfigDict(extra="forbid")

    building_name: str | None = None
    building_code: str | None = None
    room_code: str | None = None
    room_label: str | None = None
    floor_label: str | None = None
    hours_note: str | None = None


class PublicTeacherTimetableOut(BaseModel):
    """Allowlisted public weekly timetable response for any approved active teacher."""

    model_config = ConfigDict(extra="forbid")

    teacher_id: UUID
    teacher_full_name: str
    campus_id: UUID
    campus_slug: str
    campus_name: str
    campus_timezone: str
    operating_days: list[DayOfWeek] = Field(
        default_factory=lambda: ["mon", "tue", "wed", "thu", "fri", "sat"]
    )
    timetable_version: int = 0
    last_updated_at: datetime | None = None
    has_published_timetable: bool = False
    free_time_location: TeacherFreeTimeLocationOut | None = None
    slots: list[PublicTimetableSlotOut] = Field(default_factory=list)


class TimetableConflictWarning(BaseModel):
    """Room-sharing operational warning across a campus."""

    model_config = ConfigDict(extra="forbid")

    entry_id: UUID
    day_of_week: DayOfWeek
    start_time: time
    end_time: time
    building_name: str
    room_code: str
    other_teacher_name: str
    other_entry_id: UUID
    message: str


class TeacherTimetableEntryOut(BaseModel):
    """Full teacher-owned timetable slot including drafts and internal notes."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    profile_id: UUID
    campus_id: UUID
    day_of_week: DayOfWeek
    start_time: time
    end_time: time
    entry_type: TimetableEntryType
    subject_id: UUID | None = None
    subject_name: str | None = None
    subject_label: str | None = None
    class_course: str | None = None
    class_section: str | None = None
    building_id: UUID | None = None
    building_name: str | None = None
    building_code: str | None = None
    room_id: UUID | None = None
    room_code: str | None = None
    room_public_label: str | None = None
    room_type: Literal["classroom", "lab", "office", "other"] | None = None
    effective_from: date | None = None
    effective_until: date | None = None
    status: Literal["draft", "published"]
    needs_location_review: bool = False
    internal_notes: str | None = None
    entry_version: int
    exceptions: list[PublicTimetableExceptionOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class TimetableAuditEventOut(BaseModel):
    """Read-only timetable change audit record."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    actor_user_id: UUID
    timetable_entry_id: UUID | None = None
    action: str
    timetable_version: int
    before_data: dict[str, object] | None = None
    after_data: dict[str, object] | None = None
    occurred_at: datetime


class TeacherTimetablePortalOut(BaseModel):
    """Teacher portal timetable workspace bundle."""

    model_config = ConfigDict(extra="forbid")

    profile_id: UUID
    campus_id: UUID
    campus_name: str
    campus_timezone: str
    operating_days: list[DayOfWeek] = Field(
        default_factory=lambda: ["mon", "tue", "wed", "thu", "fri", "sat"]
    )
    timetable_version: int
    last_updated_at: datetime | None = None
    entries: list[TeacherTimetableEntryOut] = Field(default_factory=list)
    room_conflicts: list[TimetableConflictWarning] = Field(default_factory=list)
    available_buildings: list[BuildingOptionOut] = Field(default_factory=list)
    available_rooms: list[RoomOptionOut] = Field(default_factory=list)
    available_subjects: list[TaxonomyItemPublicOut] = Field(default_factory=list)
    audit_history: list[TimetableAuditEventOut] = Field(default_factory=list)


class TimetableEntryUpsertRequest(BaseModel):
    """Create or update a teacher timetable slot."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    day_of_week: DayOfWeek
    start_time: time
    end_time: time
    entry_type: TimetableEntryType = "lecture"
    subject_id: UUID | None = None
    subject_label: str | None = Field(default=None, min_length=1, max_length=200)
    class_course: str | None = Field(default=None, min_length=1, max_length=200)
    class_section: str | None = Field(default=None, min_length=1, max_length=100)
    building_id: UUID | None = None
    room_id: UUID | None = None
    effective_from: date | None = None
    effective_until: date | None = None
    status: Literal["draft", "published"] = "published"
    internal_notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def validate_slot(self) -> "TimetableEntryUpsertRequest":
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        if (
            self.effective_from is not None
            and self.effective_until is not None
            and self.effective_until < self.effective_from
        ):
            raise ValueError("effective_until must be on or after effective_from")
        if (self.building_id is None) != (self.room_id is None):
            raise ValueError("building_id and room_id must both be provided together")
        if self.entry_type not in {"free_period", "break"}:
            if self.building_id is None or self.room_id is None:
                raise ValueError("Scheduled teaching slots require a building and room")
            if self.subject_id is None and not self.subject_label:
                raise ValueError("Scheduled teaching slots require a subject")
            if not self.class_course:
                raise ValueError("Scheduled teaching slots require class/course")
        return self


class TimetableExceptionCreateRequest(BaseModel):
    """Create a holiday, cancellation, substitution, or one-off reschedule exception."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    exception_date: date
    exception_type: TimetableExceptionType
    replacement_building_id: UUID | None = None
    replacement_room_id: UUID | None = None
    replacement_start_time: time | None = None
    replacement_end_time: time | None = None
    public_note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def validate_exception(self) -> "TimetableExceptionCreateRequest":
        if (self.replacement_building_id is None) != (self.replacement_room_id is None):
            raise ValueError(
                "replacement_building_id and replacement_room_id must both be provided"
            )
        if (self.replacement_start_time is None) != (self.replacement_end_time is None):
            raise ValueError(
                "replacement_start_time and replacement_end_time must both be provided"
            )
        if (
            self.replacement_start_time is not None
            and self.replacement_end_time is not None
            and self.replacement_end_time <= self.replacement_start_time
        ):
            raise ValueError("replacement_end_time must be after replacement_start_time")
        return self


class AdminTeacherTimetableSummary(BaseModel):
    """Admin oversight view of a teacher's timetable (read-only oversight)."""

    model_config = ConfigDict(extra="forbid")

    profile_id: UUID
    teacher_full_name: str
    publication_state: str
    timetable_version: int
    last_updated_at: datetime | None = None
    published_count: int
    draft_count: int
    needs_location_review_count: int
    slots: list[TeacherTimetableEntryOut] = Field(default_factory=list)


class AdminTimetableOverviewOut(BaseModel):
    """Campus-wide timetable oversight bundle for campus administrators."""

    model_config = ConfigDict(extra="forbid")

    campus_id: UUID
    campus_name: str
    campus_timezone: str
    operating_days: list[DayOfWeek]
    teacher_timetables: list[AdminTeacherTimetableSummary]
    room_conflicts: list[TimetableConflictWarning]


class PublicCampusScheduleTeacherOut(BaseModel):
    """Public teacher reference for the campus timetables selector hub."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    full_name: str
    department: str | None = None
    designation: str | None = None
    published_slot_count: int = 0


class PublicCampusScheduleSlotOut(BaseModel):
    """Allowlisted campus-wide class or free-period slot (zero private PII)."""

    model_config = ConfigDict(extra="forbid")

    entry_id: UUID
    teacher_id: UUID
    teacher_full_name: str
    department: str | None = None
    day_of_week: DayOfWeek
    start_time: time
    end_time: time
    entry_type: TimetableEntryType
    subject_name: str | None = None
    class_course: str | None = None
    class_section: str | None = None
    building_name: str | None = None
    building_code: str | None = None
    room_code: str | None = None
    room_public_label: str | None = None
    room_type: Literal["classroom", "lab", "office", "other"] | None = None


class PublicCampusTimetableOverviewOut(BaseModel):
    """Public campus-wide daily classes & free-slots overview (no login required)."""

    model_config = ConfigDict(extra="forbid")

    campus_id: UUID
    campus_slug: str
    campus_name: str
    campus_timezone: str
    operating_days: list[DayOfWeek]
    selected_day: DayOfWeek
    teachers: list[PublicCampusScheduleTeacherOut] = Field(default_factory=list)
    classes: list[PublicCampusScheduleSlotOut] = Field(default_factory=list)
    free_slots: list[PublicCampusScheduleSlotOut] = Field(default_factory=list)

