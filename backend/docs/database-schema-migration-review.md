# CampusConnect Local Schema Migration Draft Review

**Phase:** 5, Step 5.3.2.2 — Draft Local-Only Database Schema Migrations  
**Status:** Draft for owner/technical review. **Not approved for execution or application.**  
**Workspace:** `F:\CampusConnect\working\campusconnect`  
**Migration location:** `supabase/migrations/` (the repository had an initialized `supabase/` CLI root but no migrations directory or migration files; this is the standard project-local Supabase CLI migration location).

## 1. Scope and result

Two sequential migration drafts were added. They define the initial relational foundation and a fail-closed RLS/access baseline. They have **not** been executed, applied locally, linked to a hosted project, or applied remotely. No SQL parser, database command, package install, application code change, frontend change, commit, or push was used/performed for this task.

The second migration enables and forces RLS for every application table, revokes access from API roles and the runtime roles, and creates **no policies or runtime grants**. The revised drafts now represent the approved workflows structurally, but do not enforce every transition or authorize access; they are reviewable drafts, not a working application schema and not ready to apply. No user or campus rows are seeded. The only seed values are the three approved role catalog entries. No legacy Teacher Locator data or identifiers are present.

## 2. Draft files

- `supabase/migrations/20261207000100_campusconnect_core_schema.sql` — schemas, least-privilege role shells, initial entity tables, foreign keys, checks, uniqueness and indexes.
- `supabase/migrations/20261207000200_campusconnect_rls_lockdown.sql` — default-privilege revocation, explicit API/runtime revocation, and `ENABLE` + `FORCE ROW LEVEL SECURITY` on all application tables. No policies/grants open access.

The role DDL creates login roles without passwords. Credentials must be provisioned outside source-controlled migration text through a reviewed secure owner/deployment procedure. Before any eventual execution, inspect the target catalog for role-name collisions and verify Supabase permissions/version behavior; do not overwrite or alter an existing role silently.

## 3. Table inventory and purpose

The approved design has 14 core tables. The current draft adds five tables to close schema gaps identified during review, for 19 total:

| Table | Purpose | Classification / access intent |
|---|---|---|
| `campuses` | Campus scope and active state | Internal/public campus metadata; admin-managed |
| `app_users` | Minimal application account linked 1:1 to `auth.users` | Confidential; no credentials or copied Auth email |
| `app_roles` | Controlled role catalog (`teacher`, `campus_admin`, `platform_admin`) | Restricted authorization metadata |
| `user_role_assignments` | Campus-scoped/global grants with actor and revocation history | Restricted; no self-assignment |
| `admin_role_authorization_events` **(added)** | Owner-authorized initial bootstrap and subsequent campus-admin appointment/revocation attestations | Highly restricted; owner-only operation; no runtime write path |
| `departments` | Campus department taxonomy | Public catalog fields only when approved; admin-managed |
| `designations` | Campus designation taxonomy | Public catalog fields only when approved; not an authorization role |
| `subjects` | Campus subject/specialization catalog | Public catalog fields only when approved; admin-managed |
| `buildings` | Campus building location data | Internal until institutional approval |
| `rooms` | Campus/building-consistent rooms | Internal; public room policy remains unapproved |
| `teacher_registration_applications` **(added)** | Email-verification and one-time registration approval state, separate from profile revisions | Confidential; own applicant and campus-admin review path once policies exist |
| `teacher_registration_review_events` **(added)** | Append-only registration decision history with teacher feedback and confidential notes | Restricted; no self-approval; campus-scoped admin access |
| `teacher_profiles` | One profile workflow anchor per approved teacher; publication/suspension/archive axis | Confidential; never public as a base row |
| `teacher_profile_state_events` **(added)** | Reason-bearing suspend/reinstate/archive state history | Restricted, append-only; campus-admin operation |
| `teacher_profile_revisions` | Versioned profile content and per-revision review state | Confidential; sensitive fields protected until approved |
| `teacher_revision_subjects` | Normalized subject associations for a specific revision | Confidential until the referenced revision is public |
| `profile_review_events` | One terminal decision per submitted revision; teacher message separated from internal notes | Restricted/Confidential by column |
| `teacher_private_contacts` **(added)** | Optional administrative contact email/phone, separated from public profile revisions | Confidential; never in public projection; contact email is not copied from Auth email |
| `admin_audit_events` | Append-only accountability for admin/role/profile operations | Restricted; no user/public access |

Favorites, feedback reports, notifications, search events/analytics, AI conversations/messages/usage, and AI infrastructure were not added. They remain optional/deferred pending their approved privacy, retention, product, and cost decisions.

## 4. Relationships, constraints and indexes

### Key relationships and delete behavior

- `app_users.id → auth.users.id` is 1:1 with `ON DELETE RESTRICT`; this intentionally prevents Auth deletion from silently cascading retained decisions/history.
- `app_users → teacher_registration_applications → teacher_registration_review_events`; applications are campus-scoped and a submission has at most one terminal decision event. Resubmission is represented by a new application linked to the prior application.
- `teacher_profiles.user_id` is unique and linked to one approved registration application, user, and campus. A DB constraint cannot currently prove the referenced application is already approved; that requires a reviewed transition guard before access is opened.
- `teacher_profiles → teacher_profile_revisions`; the profile publication pointer references a revision for the same profile through a deferred composite FK. A foreign key alone cannot prove that the target revision is in an approved/publishable status.
- `teacher_profile_revisions → profile_review_events` uses a unique revision ID, preserving at most one terminal review decision per revision.
- `teacher_profile_revisions ↔ subjects` uses `teacher_revision_subjects`, with composite FKs tying both sides to the same campus.
- Departments, designations, subjects, buildings, rooms, profiles and revisions carry campus IDs/candidate keys. Composite FKs prevent cross-campus taxonomy, room, profile, revision and subject relationships.
- `rooms(building_id,campus_id) → buildings(id,campus_id)` prevents a room from belonging to a building in another campus.
- Role assignment actor and revoker use restrictive FKs; role assignments are revoked, not deleted. Audit actor/campus references use `SET NULL` as proposed, preserving audit rows if an account/campus is exceptionally deleted.
- Teacher contacts are separate from revision content. They reference one profile/campus and are not joined into public projections.
- Taxonomy, revisions, review events, registrations, role history and audit history use restrictive deletes. Routine account closure is status change/anonymization, not hard delete.

### Important constraints drafted

- UUID primary keys with `gen_random_uuid()` defaults where appropriate; timestamps use `timestamptz` and `now()` defaults.
- Controlled checks for account status, role keys/scopes, profile publication state, revision review state, application state, review decisions, audit action/entity vocabulary and string lengths.
- Active role uniqueness uses the approved exact predicates:
  - campus-scoped: `revoked_at IS NULL AND campus_id IS NOT NULL` on `(user_id, role_key, campus_id)`;
  - global: `revoked_at IS NULL AND campus_id IS NULL` on `(user_id, role_key)`.
- Role assignment checks require teacher/campus-admin roles to have a campus and platform-admin to be global, disallow `assigned_by = user_id`, and require revocation timestamp/actor to be both null or both populated.
- One active registration application per user (`pending_verification` or `pending_approval`); only verified applications can enter pending approval/terminal decision states.
- Profile has one owner and publication/suspension states remain separate from revision review status. At most one combined draft-or-pending revision per profile.
- Teacher revisions require non-empty full name; subject joins allow at most one primary subject; review rejection/changes-request decisions require nonblank teacher-visible feedback; internal notes are separately length-checked.
- Building coordinates must be in range and both null or both populated.
- No public phone/email columns exist in a teacher profile revision. The separate contact table is not granted to public/API roles.

### Index inventory

- Primary and unique indexes for IDs, campus slugs, user/profile one-to-one relations, profile/revision candidate keys and revision numbers.
- Active role partial unique indexes with the exact predicates above, plus active user and campus/role lookups.
- Per-campus normalized unique taxonomy-name expression indexes `(campus_id, lower(btrim(name)))`; partial campus/code uniques for non-null codes; active campus/category indexes.
- Room `(building_id, room_code)` uniqueness and active-building lookup.
- Partial one-active-registration index; pending registration campus/time queue and user history index.
- Profile campus/publication lookup and published-state ordered lookup.
- Partial one-active-revision index for `draft` or `pending_review`; pending-review queue and profile history indexes.
- Revision subject composite PK, one-primary-subject partial unique index, and reverse subject lookup.
- Unique `profile_review_events(revision_id)`, profile/time and reviewer/time lookup indexes; analogous registration-event reviewer/campus time indexes.
- Audit time, actor/time, entity/time and campus/time indexes.

The drafts avoid adding indexes to private contact values, do not add search/analytics infrastructure, and do not create a full-text/vector index. Directory sort/index needs and locale/collation behavior need representative-data review before production.

## 5. RLS and exposure review

- All 19 application tables have RLS enabled and forced in the second migration. No RLS policies exist yet, so the runtime roles have no application table grants and access remains denied.
- Tables are in `campus_private`, which is not in the repository's currently configured Data API exposed schemas (`public`, `graphql_public`). The migration also revokes schema/table/sequence/function access from `PUBLIC`, `anon`, `authenticated`, and `service_role`; this makes security depend on both unexposed schema and explicit grants, not on exposure configuration alone.
- No public directory view is created. Later access must be FastAPI-mediated and restricted to the exact approved allowlist: Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. Phone/email and all room/building/location data are excluded.
- No runtime grants/policies are included. This is safer than opening partially specified lifecycle policies, but means the migration set is intentionally nonfunctional until a separately reviewed policy/grant migration is drafted.
- No `SECURITY DEFINER` functions, triggers or RLS helper functions are created. This avoids introducing an unreviewed privilege boundary; later lifecycle enforcement must not rely on an unsafe definer function.
- Service-role is neither granted application schema access nor used for routine requests. The runtime roles are `NOBYPASSRLS`, non-superuser and non-owner. Their logins have no password in SQL files.
- The transaction-local subject pattern and its pool cleanup requirements remain as in the implementation contract. The absolute arbitrary-SQL impersonation guarantee remains **NOT DEMONSTRATED**; the migration does not create a stronger identity boundary.

Supabase documents that grants and RLS work together, that RLS is default-deny without a policy, and that function execution must be considered separately. See [Securing your API](https://supabase.com/docs/guides/api/securing-your-api) and [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## 6. Unresolved contract items and migration impact

| Open item from implementation contract / schema review | Blocks table skeleton? | Migration treatment / required follow-up |
|---|---:|---|
| FastAPI host, IPv4/IPv6 and direct/session/transaction connection mode | No | TLS, explicit transactions and transaction-local context are assumed. Choose endpoint and pool settings after host is selected; test driver/pool behavior. |
| Final role names, login password provisioning and hosted role capabilities | No, but blocks access | Draft names are `campusconnect_runtime` and `campusconnect_directory_reader`; migration creates empty-password login roles. Preflight role collision and provision secrets outside SQL. No grants are opened. |
| Auth-to-`app_users` provisioning and authoritative email-verification sync | Blocks registration policies/endpoint | New registration table has `email_verified_at` as a trusted server-confirmed snapshot. Define idempotent source, retry and revocation semantics before opening registration access. Never copy Auth credentials/email into public profile data. |
| Owner-controlled admin bootstrap/appointment/revocation mechanics | **Blocks live campus-admin provisioning** | Owner-only authority, one-time atomic audited bootstrap, and no two-person approval are APPROVED. The migration has owner authorization event structures but not an enforced owner-only operation, action-to-role binding, operator attribution/recovery procedure, or proven atomicity. |
| Immutable direct publication and selective sensitive merge enforcement | **Blocks profile transition policies and production profile writes** | Draft revision kinds distinguish initial-registration, direct-publication, sensitive-request and merged-publication records. Immutable submitted/public rows, atomic selective merge, stale-field conflict, and append-only decisions remain unenforced. |
| Registration approval and initial profile publication | **Blocks registration/profile transition policies** | Approval of initial Full Name and Educational Qualifications is APPROVED. The draft contains both initial values and links review output to profile/revision; the single transaction creating teacher role, profile, initial public revision, pointer, decision and audit still needs a secure transition implementation. |
| Revision concurrency, resubmission, supersession and field policy snapshot | **Blocks revision transition triggers/production** | Composite keys and supersession FK are drafted. Define compare-and-swap/locking and merge semantics, including non-sensitive edits while sensitive values are pending. |
| Public projection and photo delivery | Blocks directory view/read grants | Exact public allowlist is APPROVED: Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. Phone/email and all location data are excluded. The photo storage/delivery implementation and initial qualifications requiredness remain open. |
| Teacher contact collection/purpose and Auth email distinction | No, but blocks contact read policies | A separate private contact row prevents accidental projection. `contact_email` is not populated automatically from `auth.users.email`. Collection is approved; allowed purposes and read permissions remain OPEN and default-deny. |
| Photo storage/access | No | Draft stores only an object key, not image bytes or public URL. Storage bucket, signed/public access, cleanup and publication timing require separate review; no storage settings changed. |
| Subject count cap (example 20) | No | No cap is invented; enforce later only after owner approves a limit. Valid campus subject FKs are drafted. |
| Updated timestamp maintenance | No | Defaults are included; automatic update mechanism is open. Do not permit client-controlled stale timestamps; choose a reviewed application transaction or safe trigger. |
| Retention, exceptional hard deletion, backup and restore | No for FK skeleton; **blocks production deletion procedure** | Restrictive FKs preserve history. No retention period or cascade path is invented. Keep deactivate/anonymize routine. |
| Token expiry and role/deactivation revocation window | No | Enforce current application state in future policies; define acceptable propagation and test before production. |
| Audit payload minimization, bootstrap audit actor and retention | No, but blocks audit write policies | JSON fields are object-only and action/entity vocabulary is constrained. Application code must whitelist snapshots and never record credentials/tokens. Define how owner operator is represented when no app user yet exists. |
| Directory rate limit and expected peak concurrency | No | No runtime path is open. Set limits and pool sizes based on measured load; 1,000 daily users does not define simultaneous connections. |
| Future Data API exposure | No | Explicitly not enabled or granted. Any future exception requires separate owner approval and security review. |
| Original arbitrary-SQL impersonation requirement | **Not solved; remains residual** | Setting remains mutable under arbitrary SQL. Do not treat GUC transaction locality or RLS as proof of authenticity after SQL compromise. |

## 7. Material schema conflicts and risks

1. **Registration workflow was missing.** The approved 14-table inventory had no teacher registration application state or registration decision history even though registration email verification and one-time admin approval are approved. The registration application and decision history tables support the approved initial-value review boundary in draft form, but do not enforce the full lifecycle yet.
2. **Profile lifecycle conflicts with selective approval.** The revised draft distinguishes initial registration, direct publication, sensitive requests, and merged public snapshots. It stores a base version and changed-sensitive-field allowlist. It still lacks enforcement that submitted requests/public snapshots are immutable and that merges/decisions/pointer changes happen atomically with stale-field conflict detection; these block policies and production writes.
3. **Qualifications were missing from the prior revision column inventory.** A nullable `educational_qualifications` field is added to support the owner-approved sensitive field and it is in the exact public allowlist. Whether it may be blank and its display formatting remain open.
4. **Contact data was unsafe by naming/placement.** Prior revisions called contact values `public_email` and `public_phone`, despite the approved never-public rule. The draft excludes those fields from revisions and separates optional private contact values. This is a documentation/schema correction in the draft, not a change to owner privacy policy.
5. **First-admin implementation remains blocked.** One-time owner-controlled bootstrap is approved and owner authorization-event/role-assignment structures are drafted. The schema does not yet bind the event action to assignment/revocation or implement an owner-only atomic mechanism and recovery path. Do not seed or fabricate an admin assignment.
6. **Role login setup is external.** SQL has no password material. Confirm the created roles do not already exist and define secure credential provisioning before a runtime connection. No role grants are opened by these drafts.
7. **Open RLS is deliberately denied.** There are no policies or table grants. This prevents accidental access but also means owner approval alone is not enough to use the schema; the next security-policy draft must address the listed blockers and pass tests.
8. **No production claim for SQL-compromise safety.** A shared runtime role with mutable transaction-local identity can be impersonated after arbitrary SQL execution. The guarantee remains **NOT DEMONSTRATED**.

## 8. Rollback considerations

These drafts do not include destructive rollback SQL. If a later owner-approved local test applies them, rollback must be separately reviewed because:

- Role/schema/table drops can destroy test data and dependent objects.
- Restrictive FKs intentionally prevent casual deletion of account, campus, revision, application, review and audit history.
- Role passwords must be revoked/rotated outside SQL migration text before dropping any role.
- Do not use `CASCADE` as a shortcut; enumerate and review dependencies first.
- Hosted rollback is a separate authorized change requiring backup/restore planning; never infer it from local rollback.

## 9. Verification performed

- Confirmed project root `F:\CampusConnect\working\campusconnect`.
- Confirmed `supabase/` exists, `supabase/migrations/` did not exist, and there were no existing migration files to duplicate.
- Reviewed the database requirements, implementation contract, architecture decision, governance, identity/RLS design, readiness, prior Data API and strong-identity research documents.
- Reviewed current local Supabase configuration read-only: API is enabled and currently lists `public` and `graphql_public` schemas; the migration uses a separate private schema and explicit revokes. No configuration was changed.
- Performed static text inspection of the drafts for file names, tables, RLS statements, policy/grant state, legacy references and the explicit residual-risk statement. No SQL was parsed or run.
- Preserved all pre-existing uncommitted work. The migration drafts and this review document predate this update; this follow-up revises both migration drafts and this review document.

## 10.1 Owner-approved amendment and current draft review

This amendment is authoritative over conflicting earlier wording in this report. The migration files remain DRAFT / NOT APPROVED FOR EXECUTION. The current core migration defines 19 tables and contains no campus or user seed rows (the role catalog has three controlled role labels). The current lockdown migration enables and forces RLS on all 19 tables and deliberately adds no policies or runtime grants.

### Changes incorporated

- Registration application records carry initial Full Name and Educational Qualifications. Registration approval is the approved decision over both initial values and must atomically produce teacher role/profile, initial `registration_initial` public snapshot, pointer, decision event and audit event. Subsequent edits to either sensitive field require approval. Full Name and nonblank Educational Qualifications are required before initial publication; private phone and email are optional.
- Revision kinds distinguish `registration_initial`, `direct_publication`, `sensitive_change_request` and `sensitive_merge_publication`; only sensitive requests use draft/pending/review states. The partial unique index means at most one combined active draft OR pending request per profile. `not_required` distinguishes teacher direct publication from admin approval. Base revision and changed-sensitive field metadata support safe selective merge planning.
- Registration review event records applicant, campus, administrator, teacher-facing message, internal notes and resulting profile/revision. A unique application decision plus a no-self check is drafted. The sensitive review event carries campus and owner identity and a no-self check, and `UNIQUE(revision_id)` allows at most one terminal decision. Admin-role membership/scope authorization and append-only enforcement still require a trusted database write boundary.
- `teacher_profiles` contains suspension/archive reason and time consistency checks; `teacher_profile_state_events` records actor, campus, action, reason and time. State history requires append-only enforcement later.
- `admin_role_authorization_events` records owner-authorized bootstrap/appointment/revocation attestations; a partial unique index allows one initial bootstrap. The separate lock-down migration now includes this table and state-event history. The action-to-assignment binding and an owner-only operation remain unresolved implementation prerequisites.
- `teacher_private_contacts` remains separate; phone and email are not copied from Auth and never enter public projections. Public directory allowlist is exactly Full Name, Photo, Designation, Department, Educational Qualifications, Subjects and Biography. Room/building/location fields are excluded.
- Account closure fields support closed/anonymized account markers and restrictive relationships preserve audit history; a complete atomic anonymization operation and reconciliation of immutable historical snapshots with erasure are not represented yet.
- The owner accepts proceeding with practical Supabase controls despite residual arbitrary-SQL impersonation risk. This remains **NOT DEMONSTRATED** and is not mitigated cryptographically by RLS/JWT checks/transaction-local settings.

### Remaining blockers and unresolved decisions

1. Define approved purposes and access permissions for private teacher contact values; keep all access denied until resolved.
2. Decide retention periods, exact account/profile anonymization, immutable history treatment, exceptional project-owner deletion process and backup handling.
3. Define photo storage bucket, object access, publication/delivery and removal process.
4. Define owner operator identity representation, action-bound grant/revocation schema, owner-only atomic bootstrap/appointment/revocation path and failure/recovery controls. The one-time bootstrap and owner-only appointment authority are approved; only safe implementation mechanics remain open.
5. Implement and adversarially test transition constraints for registration approvals, revision immutability, append-only events, self-review prevention, campus-admin authorization, state changes, concurrent merges and public visibility.
6. Confirm whether initial qualifications and separate contact fields may be blank; no requiredness is invented.
7. Review public directory data minimization and account closure with privacy/legal requirements; no retention duration is assumed.

Static drafting does not demonstrate PostgreSQL syntax validity, runtime behavior, correct authorization, RLS effectiveness, or resistance to arbitrary SQL.

## 10. Required next action

### Phase 5.4 static review amendment

The subsequent static audit in [database-phase-5-4-final-review.md](database-phase-5-4-final-review.md) found a blocking ordering defect: the core draft adds `teacher_registration_result_revision_fk` to `teacher_profile_revisions` before the referenced table is created. The migration has not been executed; correct and re-review this ordering before any authorized local validation. The audit also details lifecycle, owner-role binding, append-only history, anonymization, and RLS/grant gaps that remain implementation blockers. This amendment does not change either SQL draft.

Owner/technical review should now focus on the remaining implementation blockers listed in §10.1: private-contact purposes, retention/anonymization, photo delivery, owner-only role-event binding and recovery, immutable/atomic lifecycle enforcement, and adversarial authorization tests. The approved selective-publication model and first-admin policy must be implemented securely, not reopened as undecided product choices. No local or hosted migration may be applied without a separate explicit approval and task.

**Execution confirmation:** No SQL was executed. No local or remote database was created, connected to, or modified. No Supabase dashboard setting changed. Step 5.3.2.2 produced draft files only; owner approval is required before any execution.
# Phase 5.4 remediation amendment — draft status

This addendum supersedes earlier conflicting conclusions in this review. The two migration files remain unexecuted local drafts.

- The forward `teacher_registration_result_revision_fk` was removed from its pre-revision location. The result references are now created after `teacher_profile_revisions`, and bind result profile to applicant/campus as well as revision to profile.
- Role grant/revoke references now include authorization action. `platform_admin` is unassignable and the assignment scope constraint permits only `teacher` and `campus_admin`.
- Initial approval requires nonblank Educational Qualifications. The core draft includes append-only triggers for review, state, role-authorization and audit history; submitted/published revision immutability; draft-only subject changes; pending-decision event consistency; archived-terminal and valid profile-state guards.
- No trigger is a cryptographic identity boundary. The lockdown migration still creates no RLS policies or runtime grants. All application access, including directory read, remains unavailable until a reviewed identity and operation boundary exists.
- Public directory contract: only Full Name, Photo, Designation, Department, Educational Qualifications, Subjects and Biography; search Name/Designation/Department/Subjects; order Name A–Z. Contact values are optional, private, and all application reads are denied.
- Photo files must be privately staged and published only on explicit eligible owner action. No buckets or hosted storage policies are created. `supabase/config.jsonc` disables the absent seed file; no seed/reset was run.
- The requirements inventory is reconciled to 19 tables; optional features remain absent. `auth.users` deletion is RESTRICT. Routine deactivation/anonymization must preserve required history; exact retention and legal-hold schedules remain OPEN and no purge is implemented.
- Bootstrap, additional administrator appointment and revocation remain unavailable because a safe owner authentication channel has not been established. Project-owner authority is separate from application roles. No campus administrator can appoint/revoke admins.
- The arbitrary-SQL identity impersonation guarantee remains **NOT DEMONSTRATED**. This amendment reports static source changes only; no SQL parser, database or Supabase runtime validation was used.

