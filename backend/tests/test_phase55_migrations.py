"""Static contract checks for Phase 5.5 additive RLS, grants, and view migrations."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
M_RLS = ROOT / "supabase/migrations/20261213000100_campusconnect_phase55_rls_and_grants.sql"
M_VIEWS = ROOT / "supabase/migrations/20261213000200_campusconnect_phase55_transitions_and_views.sql"


def test_phase55_migrations_never_grant_to_public_api_roles() -> None:
    for path in (M_RLS, M_VIEWS):
        sql = path.read_text(encoding="utf-8")
        grant_lines = [
            line.strip()
            for line in sql.splitlines()
            if re.match(r"^\s*GRANT\b", line, re.IGNORECASE)
        ]
        assert grant_lines, f"Expected explicit GRANT statements in {path.name}"
        for line in grant_lines:
            assert not re.search(
                r"\bTO\b.*\b(PUBLIC|anon|authenticated|service_role)\b",
                line,
                re.IGNORECASE,
            ), f"Forbidden role grant in {path.name}: {line}"


def test_directory_reader_only_gets_allowlisted_views() -> None:
    rls_sql = M_RLS.read_text(encoding="utf-8")
    views_sql = M_VIEWS.read_text(encoding="utf-8")

    # Directory reader must have zero base-table grants in the table RLS migration
    assert not re.search(
        r"GRANT\s+(SELECT|INSERT|UPDATE|DELETE)\b.*\bTO\b.*\bcampusconnect_directory_reader\b",
        rls_sql,
        re.IGNORECASE,
    )

    # Directory reader view must enforce security_barrier and exclude private fields
    assert "CREATE OR REPLACE VIEW campus_private.public_teacher_directory" in views_sql
    assert "WITH (security_barrier = true)" in views_sql
    for excluded in ("contact_email", "contact_phone", "office_room_id", "internal_notes"):
        assert excluded not in views_sql


def test_admin_role_authorization_events_stay_locked_down() -> None:
    rls_sql = M_RLS.read_text(encoding="utf-8")
    assert not re.search(
        r"GRANT\b.*admin_role_authorization_events", rls_sql, re.IGNORECASE
    )
    assert not re.search(
        r"CREATE\s+POLICY\b.*admin_role_authorization_events",
        rls_sql,
        re.IGNORECASE,
    )


def test_private_contacts_rls_is_owner_only() -> None:
    rls_sql = M_RLS.read_text(encoding="utf-8")
    policies = re.findall(
        r"CREATE POLICY\s+teacher_private_contacts_.*?;\s*",
        rls_sql,
        re.DOTALL,
    )
    assert len(policies) == 3
    for policy in policies:
        assert "owns_teacher_profile(profile_id)" in policy
        assert "is_active_campus_admin" not in policy


def test_sensitive_integrity_and_merged_lineage_are_enforced() -> None:
    views_sql = M_VIEWS.read_text(encoding="utf-8")
    assert "guard_revision_sensitive_field_integrity" in views_sql
    assert "direct_publication cannot alter sensitive fields" in views_sql
    assert "resulting_merged_revision_id" in views_sql
    assert "require_profile_review_merged_lineage" in views_sql
    assert "owner_bootstrap_campus_admin" in views_sql
