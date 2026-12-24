"""Schemas for multi-tenant SaaS campus onboarding and plan quotas."""

import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

PlanTier = Literal["free", "starter", "growth", "enterprise"]
SubscriptionStatus = Literal[
    "trialing", "active", "past_due", "grace_readonly", "suspended"
]

_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$")
_HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


class OwnerCampusTenantOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    name: str
    slug: str
    timezone: str
    is_active: bool
    plan_tier: PlanTier = "free"
    subscription_status: SubscriptionStatus = "active"
    max_teachers: int = 50
    max_admins: int = 3
    trial_ends_at: datetime | None = None
    brand_color: str = "#173f32"
    billing_contact_email: str | None = None
    teacher_count: int = 0
    admin_count: int = 0
    created_at: datetime


class OwnerCampusCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=200)
    slug: str = Field(min_length=3, max_length=64)
    timezone: str = Field(default="Asia/Kolkata", min_length=2, max_length=100)
    plan_tier: PlanTier = "starter"
    subscription_status: SubscriptionStatus = "trialing"
    max_teachers: int = Field(default=150, ge=1, le=10_000)
    max_admins: int = Field(default=5, ge=1, le=100)
    trial_days: int | None = Field(default=30, ge=1, le=365)
    brand_color: str = "#173f32"
    billing_contact_email: str | None = Field(default=None, max_length=320)

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str) -> str:
        norm = value.strip().lower()
        if not _SLUG_RE.match(norm):
            raise ValueError(
                "Slug must be 3-64 chars: lowercase letters, digits, and hyphens."
            )
        return norm

    @field_validator("brand_color")
    @classmethod
    def validate_brand_color(cls, value: str) -> str:
        norm = value.strip()
        if not _HEX_COLOR_RE.match(norm):
            raise ValueError("Brand color must be a 6-digit hex code (e.g. #173f32).")
        return norm.lower()


class OwnerCampusPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=2, max_length=200)
    is_active: bool | None = None
    plan_tier: PlanTier | None = None
    subscription_status: SubscriptionStatus | None = None
    max_teachers: int | None = Field(default=None, ge=1, le=10_000)
    max_admins: int | None = Field(default=None, ge=1, le=100)
    brand_color: str | None = None
    billing_contact_email: str | None = Field(default=None, max_length=320)

    @field_validator("brand_color")
    @classmethod
    def validate_brand_color(cls, value: str | None) -> str | None:
        if value is None:
            return None
        norm = value.strip()
        if not _HEX_COLOR_RE.match(norm):
            raise ValueError("Brand color must be a 6-digit hex code (e.g. #173f32).")
        return norm.lower()
