"""Pydantic schemas for the Project Owner Control Console."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.portal import AdminAuditEventOut
from app.schemas.timetable import DayOfWeek


class OwnerAdminAccountOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    full_name: str
    email: str
    role_key: Literal["owner", "campus_admin", "dept_admin"]
    department_name: str | None = None
    status: Literal["active", "deactivated"]
    mfa_enabled: bool
    permissions: list[str]
    created_at: datetime
    last_active_at: datetime | None = None


class OwnerDepartmentAdminMemberOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    full_name: str
    email: str
    department: str
    designation: str
    is_dept_admin: bool
    status: Literal["active", "suspended", "inactive"]
    free_time_building: str | None = None


class OwnerSystemChangeRequestOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    title: str
    category: Literal[
        "security",
        "policy",
        "access_control",
        "infrastructure",
        "governance",
    ]
    requested_by: str
    impact: Literal["high", "critical", "medium"]
    summary: str
    status: Literal["pending", "approved", "rejected"]
    created_at: datetime
    decided_at: datetime | None = None


class OwnerSystemHealthMetricOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    service: str
    status: Literal["healthy", "degraded", "down"]
    uptime_pct: float
    latency_ms: float
    requests_24h: int
    error_rate_pct: float


class OwnerApiUsagePointOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    endpoint: str
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE"]
    calls_24h: int
    avg_ms: float
    error_pct: float


class OwnerUserGrowthPointOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str
    students: int
    teachers: int
    admins: int
    total: int


class OwnerInstitutionSettingsOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    institution_name: str
    campus_code: str
    support_email: str
    student_portal_open_access: bool
    faculty_invite_only: bool
    admin_redo_window_hours: int
    require_mfa_owner: bool
    require_mfa_admin: bool
    require_mfa_teacher: bool
    session_timeout_minutes: int
    maintenance_mode: bool
    operating_days: list[DayOfWeek]


class OwnerInstitutionSettingsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    institution_name: str | None = Field(default=None, min_length=2, max_length=200)
    campus_code: str | None = Field(default=None, min_length=2, max_length=50)
    support_email: str | None = Field(default=None, max_length=320)
    student_portal_open_access: bool | None = None
    faculty_invite_only: bool | None = None
    admin_redo_window_hours: int | None = Field(default=None, ge=6, le=72)
    require_mfa_owner: bool | None = None
    require_mfa_admin: bool | None = None
    require_mfa_teacher: bool | None = None
    session_timeout_minutes: int | None = Field(default=None, ge=15, le=480)
    maintenance_mode: bool | None = None


class OwnerSystemChangeDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]


class OwnerConsoleDataOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    admin_accounts: list[OwnerAdminAccountOut]
    role_permissions: dict[str, list[str]]
    faculty_and_dept_admins: list[OwnerDepartmentAdminMemberOut]
    system_change_requests: list[OwnerSystemChangeRequestOut]
    system_audit_logs: list[AdminAuditEventOut]
    system_health: list[OwnerSystemHealthMetricOut]
    api_usage: list[OwnerApiUsagePointOut]
    user_growth: dict[Literal["7d", "30d", "90d", "1y"], list[OwnerUserGrowthPointOut]]
    settings: OwnerInstitutionSettingsOut
