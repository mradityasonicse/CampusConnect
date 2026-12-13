"""Static checks for the local-only, fail-closed SQL draft contract.

These checks do not parse or execute SQL and do not verify PostgreSQL runtime
behavior. They guard a few known ordering and least-privilege expectations.
"""

import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CORE = ROOT / "supabase/migrations/20261207000100_campusconnect_core_schema.sql"
LOCKDOWN = ROOT / "supabase/migrations/20261207000200_campusconnect_rls_lockdown.sql"
CONFIG = ROOT / "supabase/config.jsonc"


def test_registration_result_foreign_keys_follow_referenced_tables() -> None:
    sql = CORE.read_text(encoding="utf-8")
    revisions_created = sql.index(
        "CREATE TABLE campus_private.teacher_profile_revisions"
    )
    result_constraints = sql.index(
        "ADD CONSTRAINT teacher_registration_result_profile_owner_campus_fk"
    )

    assert revisions_created < result_constraints
    assert "teacher_registration_result_revision_fk" not in sql
    assert "REFERENCES campus_private.teacher_profile_revisions (profile_id, id)" in sql


def test_admin_role_event_links_bind_the_action_and_target() -> None:
    sql = CORE.read_text(encoding="utf-8")

    assert "UNIQUE (id, target_user_id, campus_id, role_key, action)" in sql
    assert "grant_authorization_action IN ('initial_bootstrap', 'appoint_campus_admin')" in sql
    assert "revocation_authorization_action = 'revoke_campus_admin'" in sql
    assert "REFERENCES campus_private.admin_role_authorization_events" in sql
    assert "('platform_admin', 'Deferred catalog role; not assignable and has no launch permissions.', false)" in sql
    assert "role_key IN ('teacher', 'campus_admin') AND campus_id IS NOT NULL" in sql


def test_initial_publication_requires_educational_qualifications() -> None:
    sql = CORE.read_text(encoding="utf-8")

    assert "teacher_registration_qualifications_required_ck" in sql
    assert "teacher_profile_revisions_initial_required_ck" in sql
    assert "publication requires a current approved revision with qualifications" in sql


def test_history_and_submitted_revision_guards_are_declared() -> None:
    sql = CORE.read_text(encoding="utf-8")

    for trigger in (
        "admin_role_authorization_events_append_only",
        "teacher_registration_review_events_append_only",
        "teacher_profile_state_events_append_only",
        "profile_review_events_append_only",
        "admin_audit_events_append_only",
        "teacher_profile_revision_immutability",
        "teacher_revision_subject_draft_only",
        "profile_review_event_required",
        "teacher_profile_state_transition_guard",
        "registration_review_actor_scope",
        "profile_review_actor_scope",
        "teacher_registration_decision_audit_required",
        "profile_review_audit_required",
        "teacher_profile_state_event_audit_required",
        "admin_role_change_audit_required",
        "campus_admin_last_assignment_required",
    ):
        assert f"CREATE TRIGGER {trigger}" in sql or f"CREATE CONSTRAINT TRIGGER {trigger}" in sql


def test_lockdown_covers_every_core_table_and_stays_fail_closed() -> None:
    core_sql = CORE.read_text(encoding="utf-8")
    lockdown_sql = LOCKDOWN.read_text(encoding="utf-8")
    tables = set(re.findall(r"CREATE TABLE campus_private\.([a-z_]+)", core_sql))
    enabled = set(re.findall(r"ALTER TABLE campus_private\.([a-z_]+) ENABLE ROW LEVEL SECURITY", lockdown_sql))
    forced = set(re.findall(r"ALTER TABLE campus_private\.([a-z_]+) FORCE ROW LEVEL SECURITY", lockdown_sql))

    assert len(tables) == 19
    assert tables == enabled == forced
    assert not re.search(r"^\s*CREATE\s+POLICY\b", lockdown_sql, re.IGNORECASE | re.MULTILINE)
    assert not re.search(r"^\s*GRANT\b", lockdown_sql, re.IGNORECASE | re.MULTILINE)
    assert "NOT APPROVED FOR EXECUTION" in core_sql
    assert "NOT APPROVED FOR EXECUTION" in lockdown_sql


def test_local_seed_loading_is_disabled_until_approved_seed_exists() -> None:
    config = CONFIG.read_text(encoding="utf-8")
    seed_section = re.search(r'"seed"\s*:\s*\{([^}]*)\}', config, re.DOTALL)

    assert seed_section is not None
    assert '"enabled": false' in seed_section.group(1)
    assert '"sql_paths": []' in seed_section.group(1)
    assert not (ROOT / "supabase/seed.sql").exists()

