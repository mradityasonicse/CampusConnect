# CampusConnect Phase 5.4 — Final Database Schema Review

**Review date:** 2026-12-08  
**Scope:** Static review of local database planning documents, Supabase CLI configuration, and two unexecuted migration drafts.  
**Overall readiness:** **FAIL — NOT READY FOR PHASE 5.5 implementation.**  
**Execution status:** No SQL was executed, no database was connected to or modified, and no runtime security behavior was tested.

## 1. Executive summary

The repository contains two sequential local migration drafts with 19 application tables. The lockdown draft enables and forces RLS on all 19 tables, revokes listed API/runtime privileges, and creates no RLS policies or runtime grants. That is a fail-closed structural state, not a working authorization system.

**Critical migration defect:** `20261207000100_campusconnect_core_schema.sql` attempts to add `teacher_registration_result_revision_fk` referencing `teacher_profile_revisions` before that table is created. PostgreSQL cannot create the referenced relation at that point. The migration is therefore not ready to apply and no static text review can establish that it will execute successfully.

Additional high-priority gaps concern owner-authorized administrator changes, role/action binding, profile transition enforcement, selective sensitive-field merging, append-only histories, and account anonymization. The structures describe parts of these requirements but do not enforce them. The public directory has no view/projection or application endpoint; the approved allowlist is documented but not implemented. Private contact access purposes remain open, so access must stay denied.

The original shared-role arbitrary-SQL impersonation guarantee remains **NOT DEMONSTRATED**. The owner accepted proceeding with the residual risk; that acceptance does not resolve it.

## 2. Files inspected and repository state

### Requested and related files

- `supabase/migrations/20261207000100_campusconnect_core_schema.sql`
- `supabase/migrations/20261207000200_campusconnect_rls_lockdown.sql`
- `supabase/config.jsonc`
- `backend/docs/database-authorization-and-lifecycle-specification.md`
- `backend/docs/database-implementation-contract.md`
- `backend/docs/database-security-architecture-decision.md`
- `backend/docs/database-schema-migration-review.md`
- `backend/docs/database-requirements.md`
- `backend/docs/database-security-governance-decisions.md`
- `backend/docs/database-identity-and-rls-security-design.md`
- `backend/docs/database-implementation-readiness.md`
- `backend/docs/database-supabase-data-api-architecture-review.md`
- `backend/docs/api-standards.md`
- `backend/app/core/config.py`, `backend/.env.example`, and `docs/supabase-local-development.md`
- Repository root/read-only Git status and current branch

### Configuration and implementation observations

- Branch: `main`. The initial Git status showed pre-existing modified `.gitignore` and numerous untracked planning documents, `docs/`, and `supabase/`. These were preserved. No commit or push was made.
- Exactly two `.sql` files exist under `supabase/migrations/`; there is no other migration history file in that directory.
- The requested `supabase/config.toml` is absent. The repository instead has `supabase/config.jsonc`, consistent with the existing local-development note for this environment. That config enables the local API and lists only `public` and `graphql_public` as exposed schemas; `campus_private` is not listed. This is local configuration evidence only, not evidence about the hosted project.
- `supabase/config.jsonc` has database major version 17 and migrations enabled. Its seed section is enabled and points at `./seed.sql`, but `supabase/seed.sql` is absent. This is a configuration inconsistency to resolve before a future local reset; no reset was attempted. The migration itself seeds only three role-catalog rows, not user or campus records.
- The local Data API is enabled for its configured exposed schemas, but `campus_private` is not exposed and the migrations revoke grants from `anon`, `authenticated`, and `service_role`. No public directory view is present. Hosted API/schema/grant settings were not inspected.
- Backend settings contain general FastAPI configuration only. There is no database URL, database driver/dependency, Supabase Auth/JWT integration, or database connection implementation in the inspected backend configuration. API standards state that only the health endpoint is implemented and authentication is planned.
- This review did not access, inspect, query, or use any legacy Teacher Locator records or derived data.

### Cross-document consistency findings

- The earlier `database-requirements.md` still lists the original 14-table inventory and does not consistently reflect the five later structural additions (`admin_role_authorization_events`, registration application/review events, private contacts, and profile state events) as a single approved implementation inventory.
- `database-requirements.md` describes `app_users.id → auth.users.id` with `ON DELETE CASCADE`, while the current migration and implementation contract use `ON DELETE RESTRICT` to preserve history. The latter matches the approved retention direction, but the planning document needs reconciliation before migrations are frozen.
- Older sections of `database-requirements.md` and `database-security-architecture-decision.md` still present resolved owner decisions as open (whether registration approval covers initial sensitive values, who may suspend/archive, whether a person may combine teacher/admin responsibilities, exact public fields, and contact collection). Later amendments clarify them, but stale questions leave contradictory source text.
- `database-requirements.md` describes transaction-local identity as “non-forgeable”/asks how to satisfy that property, while the approved architecture accepts the mutable-context residual risk and marks the original guarantee **NOT DEMONSTRATED**. The requirement and older security prose must be reconciled without removing RLS or other controls.
- The requirements document lists `platform_admin` among initial roles. The approved launch access categories do not define a platform-admin product permission model. The SQL marks it assignable and permits global assignment. Resolve whether it is deferred/unassignable at launch or obtain an explicit authority decision before adding policy/grants.
- The migration review and lifecycle/contract amendments contain later owner decisions and correctly call several enforcement details open; however, the SQL’s forward FK ordering defect was not recorded until this Phase 5.4 review.

These conflicts are documentation/authorization blockers, not grounds to reinterpret owner-approved decisions. Reconcile them before freezing implementation contracts or writing policies.

## 3. Application table inventory and table-by-table audit

All 19 tables are in `campus_private`. Sensitivity and permissions below are the intended classifications from the owner decisions and planning documents; actual role grants and policies do not exist yet.

| Table | Purpose / workflow and principal | Data class | Schema and integrity review | Index coverage and status |
|---|---|---|---|---|
| `campuses` | Campus scope and active flag; owner/deployment-managed reference data | Internal | UUID PK; name, slug, timezone, active flag, created/updated timestamps. Slug unique; text length/normalized slug checks. No singleton constraint enforces exactly one campus at launch; no IANA timezone validation. Deletion is restricted by references. | PK, unique slug. **PASS WITH CONDITIONS** — schema is campus-ready; seed/one-campus operational process is absent. |
| `app_users` | Application account linked 1:1 to `auth.users`; used for account and role authorization | Confidential | Auth UUID PK/FK `ON DELETE RESTRICT`; display name; `active/suspended/closed`; timestamps and closure/anonymization timestamps. Closed state requires placeholder display name and timestamps. It does not erase contact values or historical revision values, disable roles, or unpublish a profile by itself. | PK only; no status index. **PASS WITH CONDITIONS** — credentials are not duplicated, but closure is only representable, not an atomic anonymization workflow. |
| `app_roles` | Controlled role catalog | Restricted | Text PK/check permits `teacher`, `campus_admin`, `platform_admin`; includes description and `is_assignable`. Three role labels are inserted. `is_assignable` is not enforced by a role-assignment constraint/operation; `platform_admin` semantics are not defined for launch. | PK. **FAIL for authorization readiness** — global `platform_admin` remains assignable in the draft despite no approved launch permission model for it. |
| `user_role_assignments` | Grants/revocation history for teacher, campus-admin, and platform-admin roles | Restricted | UUID PK; user, role, optional campus, assigned/revoked actors/times, owner-event refs and reason. Checks disallow self-assigning actor, constrain campus/global scope, and require owner event refs for campus-admin assignment/revocation. FKs do **not** require grant refs to use `initial_bootstrap`/`appoint_campus_admin` or revocation refs to use `revoke_campus_admin`; normal assignment to a campus-admin can point at any action. No immutable event or owner authentication mechanism exists. | Exact partial unique indexes for active campus/global role scope, plus active user and campus-role indexes. **FAIL for privilege readiness** until action binding, owner-only path, role authorization, and immutability are enforced. |
| `admin_role_authorization_events` | Owner bootstrap, appointment and revocation attestations | Highly restricted | UUID PK; action, target, campus, fixed campus-admin role, operator reference, reason, timestamp, request ID. Unique partial index permits one `initial_bootstrap` event row but does not prove one successful bootstrap assignment, owner identity, successful outcome, or atomic role change. Event action is not part of the role-assignment FK. | Partial unique bootstrap action; target/time and campus/time. **FAIL for owner authorization** — event rows alone do not prove that only the project owner authorized corresponding role changes. |
| `departments` | Campus taxonomy referenced by revisions | Public catalog fields only through approved projection; admin-managed writes | UUID PK; campus, name, optional code/description, active flag, timestamps. Campus/name normalized uniqueness, partial campus/code uniqueness, `(id,campus_id)` candidate key; delete restricted. | Unique expression name/code and campus-active index. **PASS WITH CONDITIONS** — same-campus relations supported; no access policy. |
| `designations` | Campus designation taxonomy referenced by revisions | Public catalog fields only through approved projection; admin-managed writes | UUID PK; campus, name, optional code, active flag, timestamps. Same-campus candidate key and normalized uniqueness; delete restricted. | Unique expression name/code and campus-active index. **PASS WITH CONDITIONS** — no policy and no active-designation enforcement on revision writes. |
| `subjects` | Canonical campus subjects, optionally department-linked | Public catalog fields only through approved projection; admin-managed writes | UUID PK; campus, optional department, name, code, description, active flag, timestamps. Composite department/campus FK and candidate key; delete restricted. FK does not enforce that the referenced department remains active. | Unique expression name/code and campus/department/active index. **PASS WITH CONDITIONS** — same-campus relation exists; active taxonomy and limits require write-boundary validation. |
| `buildings` | Campus places and coordinates | Internal; all locations excluded from public directory | UUID PK; campus, name/code/address, paired latitude/longitude, active flag, timestamps. Coordinate range and pair checks; same-campus candidate key; delete restricted. | Normalized name/code uniqueness and campus-active lookup. **PASS WITH CONDITIONS** — address/coordinates need purpose/access policy and no public projection. |
| `rooms` | Room/location catalog under a campus building | Confidential/internal; never public | UUID PK; campus/building, room code, floor/public labels, active flag, timestamps. Unique building/room code and composite building/campus FK. `public_label` could invite accidental exposure; no public path currently exists. | Building/active index. **PASS WITH CONDITIONS** — FK prevents cross-campus building mismatch. |
| `teacher_registration_applications` | Email verification, applicant workflow, and submitted initial sensitive values | Confidential | UUID PK; Auth-linked user and campus; status, email verification/submission timestamps, initial full name and nullable qualifications, superseding application and timestamps. Partial unique active application per user; superseding FK matches same user/campus. Check allows pending-approval/terminal states only with timestamps but does not prove current Auth verification or correspond to a decision event. Self-link/cycle and state-transition checks are absent. | Active unique, campus pending queue, user history. **PASS WITH CONDITIONS** — owner initial-value decision is represented, not enforced atomically. |
| `teacher_registration_review_events` | Registration approval/rejection history; actor and feedback | Restricted; internal notes confidential | UUID PK; application/applicant/campus/admin, decision, teacher message/internal notes, time/request, result profile/revision. Unique application event and no-self check. Application FK ties applicant/campus, but there is no FK proving administrator has campus-admin authority. Result profile/revision is not tied to the same application owner/campus. The migration also contains a fatal forward reference described in §4. | Unique application; administrator/time and campus/time. **FAIL** — invalid creation ordering plus missing actor authorization and result lineage. |
| `teacher_profiles` | Profile anchor, public pointer, publication/suspension/archive state | Confidential workflow metadata | UUID PK; unique Auth/app user; campus; registration application; publication state; published revision pointer; current revision counter; timestamps; suspension/archive timestamps and reasons. Checks require reason/time consistency for suspension/archive and prevent both simultaneously. Registration FK matches user/campus but does not require approved application. Pointer FK only checks same profile, not revision kind/status/campus approval. State changes are not coupled to a history event. | Campus/state and partial campus/updated lookup for published rows. **FAIL for publication integrity** pending transition enforcement and pointer eligibility guard. |
| `teacher_profile_state_events` | Suspend, reinstate and archive history | Restricted audit/security data | UUID PK; profile/campus, actor, action/reason/time/request. Composite profile/campus FK. Suspend/archive require reason; reinstatement reason optional. Does not itself authorize actor, ensure state consistency with the profile, or enforce append-only behavior. | Profile/time and actor/time. **PASS WITH CONDITIONS** — record shape is useful; authorization/atomicity/immutability absent. |
| `teacher_profile_revisions` | Full snapshots for initial registration, direct publication, sensitive requests, merged publication | Confidential; candidate sensitive values never public | UUID PK; profile/campus/revision number, submitter/time, revision kind/status, base pointer, sensitive-field array, supersession, name/qualifications/biography/employment/interests/photo key/room/department/designation. Checks constrain kind/status, lengths, and sensitive field names; composite FKs enforce profile/campus and taxonomy/room campus. They do not compare direct snapshots with base values, restrict pending candidate to sensitive changes, validate base is current/published, forbid self/cycles, or prevent edits after submission. | Unique profile/version and profile/id; active sensitive draft-or-pending partial unique; pending queue and history. **FAIL for publication integrity** — key enforcement is application-proposed only. |
| `teacher_revision_subjects` | Normalized subject links per profile version | Confidential until revision is public | Composite PK `(revision_id,subject_id)`; revision/campus and subject/campus FKs; primary-subject flag. Same-campus integrity enforced; no check that subject is active or parent revision editable/current/public; joins remain mutable by SQL owner. | One-primary partial unique and reverse subject index. **PASS WITH CONDITIONS** — campus consistency good, lifecycle and active-taxonomy enforcement absent. |
| `profile_review_events` | Sensitive revision decision, teacher-facing feedback, confidential notes | Restricted; internal notes highly confidential | UUID PK; profile/campus/revision; reviewer and profile owner; decision, `teacher_message`, `internal_notes`, time/correlation. `UNIQUE(revision_id)` and no-self check; composite FKs enforce matching profile/campus. No FK/constraint ensures revision is a pending sensitive request or reviewer is active campus admin; no result merged-revision reference; no append-only enforcement. | Unique revision; profile/time, actor/time, campus/time. **FAIL for decision readiness** until transition authorization, result lineage, and immutability are enforced. |
| `teacher_private_contacts` | Separate private phone/email for approved administrative purposes | Confidential personal data | Profile PK, campus, optional contact email/phone, timestamps; profile/campus FK and basic lengths. No purpose field, access log, consent/state, or approved access matrix. Values are not in revision columns, which is a useful structural separation. | Profile PK only. **PASS WITH CONDITIONS** — no public exposure by schema path, but permissions must remain denied until purposes are approved. |
| `admin_audit_events` | Admin/role/review/profile/account/taxonomy audit records | Restricted audit data; JSON may contain PII | UUID PK; nullable actor/campus with `ON DELETE SET NULL`, action/entity enums-by-check, entity ID/time/request, object JSON before/after, optional reason. Preserves row but deletion nulls actor/campus attribution. JSON/object checks do not prevent credentials/contact/internal notes or oversized payloads. No append-only enforcement or required-reason check by action. | Time, actor/time, entity/time, campus/time. **FAIL for audit assurance** until append-only, payload allowlist, actor attribution and atomic event writing are defined. |

### Table count and optional features

The 19 tables are listed above. Favorites, reports/feedback, notifications, AI conversations/messages/usage, embeddings, and search analytics are absent from the migrations. AI infrastructure remains deferred. The public directory is not a database table or view yet.

## 4. Relationship, constraint, and migration findings

### Critical ordering defect

At lines 369–372 of the core migration, an `ALTER TABLE teacher_registration_review_events` adds an FK to `teacher_profile_revisions(id)`. The referenced table is declared later, beginning at line 400. That `ALTER TABLE` cannot succeed in this order. The migration needs a separately reviewed ordering correction before any use. This report does not edit the migration.

### Other integrity findings

- **Registration results:** a later composite FK links a result profile and revision, but does not bind that pair to the application’s applicant and campus. An approval event could therefore be associated with a different profile unless a trusted transition enforces the match.
- **Registration state:** application status, review event, teacher role, profile, initial revision, pointer and audit event are not transactionally coupled by constraints/triggers/functions. A status can disagree with the existence/result of an event.
- **Review authority:** review event FKs establish identities, not that the actor holds an active campus-admin assignment for the event’s campus. No-self checks are useful but insufficient alone.
- **Role event binding:** composite role-event FKs validate target/campus/role, but omit `action`. Bootstrap/appoint/revoke attestations are interchangeable as grant/revoke references. There is no owner identity authentication at the database boundary.
- **Initial campus scope:** records carry campus IDs and composite FKs correctly for subjects, departments, designations, rooms, profiles, revisions, review events, and role assignments. The database does not enforce a one-campus singleton; this should remain a deployment/owner-controlled data rule until expansion is separately approved.
- **Published pointer:** profile→revision FK enforces same-profile identity, but not approved/publication revision kind, status, campus, active campus/account, or non-suspended state. Future public reads must apply all checks; future writes need a stronger transition boundary.
- **Revision lineage:** base and superseding FKs enforce same-profile references only. They do not require a base to be the current published version, prevent self-reference/cycles, validate a superseded row is terminal, or represent exact changed values as a patch.
- **Selective direct publication:** `changed_sensitive_fields` is checked against the two approved field names, but a `direct_publication` full snapshot can still change `full_name` or qualifications while its array is empty. Conversely a sensitive request is a full snapshot, so unrelated fields can be stale. A trusted merge/version protocol is essential.
- **Merge audit:** `profile_review_events` points to the reviewed revision but not to the resulting merged publication revision. The audit trail cannot identify the exact resulting snapshot from schema relations alone.
- **Subjects:** composite FKs correctly prevent cross-campus subject associations. They do not ensure subject active state, enforce subject-join immutability, or prevent changing subject rows for a submitted/public revision.
- **Anonymization:** `app_users` closed-state check sets a placeholder display name and timestamps, but no constraint or operation clears private contact rows, removes public eligibility, revokes roles, or handles identifying revision/application/history values. Restrictive FKs preserve history but make Auth hard deletion fail until a separately approved procedure handles dependencies.
- **Audit retention:** review/state/role rows generally use restrictive FKs. `admin_audit_events.actor_user_id` and `campus_id` use `SET NULL`, which preserves rows but loses direct attribution/scope when referenced accounts/campuses are deleted. Define how owner operator references and retained audit attribution survive exceptional deletion.
- **Reason integrity:** suspension/archive state fields and state-event reasons are required by checks. The separate generic admin audit `reason` remains optional; the system has no enforced requirement that the state event and admin audit event are both inserted atomically.
- **Database types:** there are no PostgreSQL enum types; statuses/actions are `text` plus `CHECK`. This is a valid choice but requires coordinated check migrations for future values. UUIDs use `gen_random_uuid()`, timestamps are `timestamptz`, and JSONB is limited to audit snapshots.

## 5. Profile revision and public publication audit

**Status: FAIL for implementation readiness; PASS WITH CONDITIONS for modeling direction.**

The intended lifecycle is sound at a conceptual level:

1. Registration approval covers initial Full Name and Qualifications and should atomically create the teacher role, profile, initial public snapshot, review event and audit event.
2. Later Full Name/Qualifications changes create a separate pending sensitive request; the old published pointer remains current.
3. Non-sensitive changes, including subjects, publish directly without routine admin approval.
4. Approval must merge only approved sensitive values into the latest public snapshot; rejection/changes-requested leaves the pointer untouched.
5. Suspension/archive remains a separate state axis; approval must never reinstate a suspended profile.

The current schema does **not** safely enforce these semantics. It has a `base_published_revision_id`, changed-field names and a single active sensitive-request partial index, but no row-lock/version transition, no compare-and-swap condition, no database rule preventing sensitive values in direct-published snapshots, no immutable submitted rows, no relationship from review event to merged output, and no atomic decision/pointer/audit boundary. Mixed edits and stale sensitive conflicts are not represented as an enforced transaction protocol. Rejected/resubmitted lineage is only a generic same-profile FK.

**Required before implementation:** specify a transaction-safe transition design, correct the DDL order, enforce actual field diffs against the approved field policy, keep one combined active draft-or-pending sensitive request, record resulting revision lineage, and test concurrent edits/reviews under the actual intended roles. No policies or grants should be added before this work.

## 6. Public/private data separation

**Approved public allowlist:** Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. No additional profile fields are authorized for public output.

- Phone and email are separate in `teacher_private_contacts`; neither is present in the profile revision row. No public view/projection exists. A future public query must explicitly select the seven allowed data items and must not use `SELECT *`, broad ORM serialization, or joins that surface private fields.
- Room/building/location fields are stored in revisions/taxonomy but are excluded from public output. Local Data API config excludes `campus_private`; this is a local config fact only.
- Profile photo is represented as an object key, not a secure publication URL. Storage bucket, upload validation, malware/content checks, object access, cache invalidation, and deletion are unresolved. Do not expose object keys blindly.
- Contact data is collected by owner decision, but purposes and read permissions are unresolved. It must remain inaccessible except for the minimum separately approved path; no frontend hiding is sufficient.
- Audit JSON may duplicate personal data if populated indiscriminately. Use an allowlist/minimization rule; never record credentials, tokens, private contact or confidential reviewer notes without explicit necessity/authorization.

## 7. Administrator authorization audit

**Status: FAIL for launch authorization enforcement.**

The owner-approved policy is: campus administrators may review teacher registration and sensitive changes in their campus; one person may be both teacher and campus administrator but may never review their own application/change; only the project owner may appoint or revoke campus admins after one-time owner-controlled bootstrap. Bootstrap is one operation, atomic and auditable; two-person approval is not required.

The draft has useful role scopes, a no-self-assignment actor check, no-self-approval checks on both review event types, owner event references and a unique initial-bootstrap event index. These do **not** prove:

- That the owner, rather than a runtime caller, authorized an event.
- That a grant references only bootstrap/appointment actions or a revocation only a revocation action.
- That every assignment/revocation has exactly one matching immutable authorization/audit event.
- That campus admins have authority for the target campus at decision time.
- That the reviewer actor remains attributable after account lifecycle operations.
- That the first-admin authorization and assignment commit atomically or have a safe recovery path.

The `platform_admin` role is accepted by the schema and marked assignable but has no owner-approved initial-launch permission model. Do not give it broad capabilities by implication. Before implementation, either explicitly exclude it from active initial launch grants (and enforce that restriction) or obtain a separate owner decision describing its authority.

## 8. Audit, history, and account lifecycle

Registration and profile review tables have uniqueness and no-self constraints, and the state-event table requires suspend/archive reasons. However, **append-only is not enforced**: there are no immutable triggers, no transition functions, and no runtime grants/policies specifying insert-only behavior. The role-assignment table is mutable; append-only-in-effect depends on application discipline not yet implemented. `admin_audit_events` is mutable absent later privileges/triggers. Every significant state mutation needs same-transaction history and tests using the exact runtime principal.

Routine account closure is approved as deactivation/anonymization. Exceptional hard deletion requires project-owner approval. Retention periods are not set. Restrictive references intentionally preserve history and can prevent deleting an Auth user; `SET NULL` on generic audit actor/campus fields preserves rows but weakens attribution. A documented, approved anonymization/retention design must address historical names/qualifications and private contacts before production.

## 9. RLS, grants, and permission readiness

| Check | Result | Evidence / consequence |
|---|---|---|
| Application table count | **19** | Listed in §3. |
| RLS enabled for all tables | **PASS (static)** | 19 `ENABLE ROW LEVEL SECURITY` statements; set matches table names. |
| FORCE RLS for all tables | **PASS (static)** | 19 matching `FORCE ROW LEVEL SECURITY` statements. Runtime effects are **NOT VERIFIED**. |
| Policies | **NOT IMPLEMENTED** | Zero `CREATE POLICY` statements. |
| Runtime table grants | **NOT IMPLEMENTED** | Zero `GRANT` statements; runtime roles cannot use application tables as drafted. |
| Revocation/default privileges | **PASS WITH CONDITIONS (static)** | Revokes `PUBLIC`, `anon`, `authenticated`, `service_role`, and two named runtime roles; default revokes are scoped to objects created by `postgres`. Role memberships, pre-existing grants, ownership and hosted catalog state are unverified. |
| `BYPASSRLS` / superuser role flags | **PASS (DDL intent only)** | Both created runtime login roles declare `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOINHERIT`, `NOREPLICATION`, `NOBYPASSRLS`. Actual flags, role membership, ownership, and Supabase permission to create them are **NOT VERIFIED**. |
| Schema/API exposure | **PASS (local config only)** | `campus_private` is absent from local `config.jsonc` `api.schemas`; remote configuration not inspected. |
| Public directory | **NOT IMPLEMENTED** | No view/table grants/route. No direct Data API app-table access is enabled for the private schema in local config. |

An RLS-enabled table without a policy is not a usable application authorization system. Conversely, future policies alone do not grant access; grants, ownership, helper functions, view semantics, and exact roles must be reviewed together. No SECURITY DEFINER function exists in the drafts.

## 10. Migration safety and consistency

- **Ordering:** the forward FK defect in §4 makes the first migration fail when it reaches the premature `ALTER TABLE`.
- **Dependencies:** `auth.users`, Supabase roles (`anon`, `authenticated`, `service_role`), and the execution/ownership role `postgres` are assumed to exist. Confirm the target Supabase migration context and role capabilities in a separate authorized review; they were not tested.
- **Idempotency:** migrations are versioned, non-idempotent DDL (`CREATE ROLE/SCHEMA/TABLE/INDEX`, inserts, and constraints). This is normal only when the migration ledger is authoritative and migrations are applied exactly once; do not rerun manually.
- **Role collisions/credentials:** login roles have no password in source. Name collision preflight and out-of-band credential creation/rotation are required. `CREATE ROLE` and ownership behavior on the target Supabase project remain unverified.
- **API roles:** revokes assume Supabase predefined roles. The local schema excludes `campus_private`, but hosted exposure and grants are not known.
- **Seed config:** the local config's enabled seed path points to absent `supabase/seed.sql`; resolve before any local reset and ensure no user/campus seed is introduced.
- **Migration history:** Git and file inspection show two draft filenames, but no migration was executed; remote migration history is not queried. Do not infer application state from files.
- **Destructive statements:** no `DROP` statement was found. Rollback is not included and must be separately reviewed; restrictive FKs make casual drops/deletions unsafe.
- **Duplicate objects:** no duplicate `CREATE TABLE` names were found. Composite/unique candidate keys generally support declared FKs; execution has not verified SQL syntax.
- **Data seeds:** no user/campus rows are inserted. Three controlled role labels are inserted; `platform_admin` is the unresolved role above.
- **Legacy exclusion:** no legacy records/data are included or seeded; no legacy Teacher Locator data was accessed in this review.

## 11. Performance and scalability

For approximately 1,000 daily users, the normalized B-tree/index approach is a reasonable low-cost starting point. No partitioning, read replica, vector search, paid search service, or analytics system is justified by the stated load alone.

**Covered adequately in draft:** registration queue/user history, pending review queue, profile history, subject reverse lookup, campus/active taxonomy, role lookups, and audit time/actor/entity/campus histories. Primary and unique keys cover identities and common joins. No contact values are indexed.

**Needs workload-specific validation:**

- The exact name/search ordering and filtering are not finalized. Current published ordering uses `(campus_id, updated_at DESC)`, not name. There are no name/department/designation/subject search indexes or full-text index. Select an index after choosing search semantics and measuring real query plans.
- Directory subjects likely require an aggregate/join from published revision to subject links and subject catalog. Use one bounded query or well-controlled batch loading to avoid N+1 behavior; no endpoint/query exists to evaluate.
- `teacher_profiles.current_revision_no` and revision row numbering need an atomic sequence/lock strategy under concurrent writes.
- A 1,000 daily-user estimate does not establish peak concurrency. Pool size, statement timeouts and rate limits require measured load; start with bounded page sizes and existing API max page size 100.
- Some FKs reference columns already indexed by PK/unique indexes; PostgreSQL does not automatically index every referencing FK. Additional indexes should follow actual delete/join/queue workloads, not be added indiscriminately.

**Performance status:** **PASS WITH CONDITIONS** for a modest initial normalized schema; **NOT VERIFIED** for actual search latency, query plans, pool sizing or concurrency.

## 12. Security risk register

| ID / severity | Description and affected components | Impact | Existing mitigation | Remaining exposure / next action | Owner approval? | Blocks Phase 5.5? |
|---|---|---|---|---|---|---|
| R1 — CRITICAL | Invalid forward FK reference in core migration; registration review/revisions | Migration application fails before schema completion | Files are marked draft and unexecuted | Correct ordering in a separately reviewed draft and perform authorized isolated syntax validation before use | No new product decision | **Yes** |
| R2 — CRITICAL | Shared runtime identity context can be changed under arbitrary SQL; RLS identity | Cross-user impersonation/data access after SQL compromise | Parameterized queries, least privilege, RLS, transaction-local context planned | Accepted residual; do not claim solved. Keep **NOT DEMONSTRATED** and document release acceptance/containment | Owner already accepts proceeding; no approval resolves guarantee | **Yes for security sign-off; risk remains** |
| R3 — HIGH | Owner auth event not bound to event action/role assignment; admin role tables | Unauthorized admin grant/revoke or failed bootstrap recovery | Owner event table; partial unique bootstrap event; no runtime grants | Define owner-only trusted operation, action-specific FK/constraints, atomicity/idempotency/recovery, attribution, tests | Mechanism is technical; owner policy approved | **Yes** |
| R4 — HIGH | Reviewer/admin campus authority not FK/policy enforced; registration/profile review | Cross-campus or unauthorized decisions; self-review via alternate paths despite basic checks | No-self constraints; campus identifiers/FKs; RLS closed | Enforce active campus-admin relationship and applicant/profile owner comparison in trusted transition and RLS | No new decision | **Yes** |
| R5 — HIGH | Submitted revisions/events are mutable; review event lacks merged output link | History tampering, pending/public value leakage, inability to prove reviewed output | Unique review event per revision; no grants/policies | Implement insert-only histories, immutable submitted content, transition guards, output lineage, direct-DML denial | No new decision | **Yes** |
| R6 — HIGH | Direct full-snapshot write may alter sensitive fields; stale request may overwrite later fields | Unapproved name/qualification publication or loss of unrelated newer data | `changed_sensitive_fields`, base pointer, partial one-active-request index | Verify field diffs against base; implement split/mixed-edit protocol, row lock/version check, merge only approved values, stale conflict | Required behavior approved | **Yes** |
| R7 — HIGH | No public projection; contact/location/photo boundary | Accidental exposure of private contact/location or candidate values | Separate contact table; local API excludes private schema; owner allowlist | Create and test explicit seven-field projection; enforce public visibility and cache invalidation; resolve photo delivery | Photo mechanism and contact purpose owner decision open | **Yes** |
| R8 — HIGH | Account closure does not atomically anonymize all related data | Former teacher identity/contact remains in public/history or role remains active | Closed/anonymized columns; FK RESTRICT | Define field-level anonymization, deactivation/unpublish/revoke, retained-history strategy and exceptional deletion/backup process | Retention duration and deletion policy owner approval required | **Yes** |
| R9 — HIGH | Audit trail mutable or loses actor/campus on deletion; possible PII in JSON | Accountability failure or sensitive-data leakage | Dedicated audit table/indexes; restrictive FKs on many history tables | Append-only controls, payload allowlist, actor retention strategy, action/reason validation and same-transaction writes | Retention policy owner approval required | **Yes** |
| R10 — MEDIUM | `platform_admin` remains assignable with undefined launch powers | Overbroad global privilege path | Description says it alone does not confer campus review authority | Define role scope or prevent launch assignment; no implicit permission from global role | Owner decision if role intended at launch | **Yes until permission is constrained** |
| R11 — MEDIUM | Local seed config enabled but referenced file absent | Future local reset may fail or seed behavior is unclear | No seed file present; only migration role catalog insert | Resolve path/disable seed setting through separate approved configuration task; verify no user/campus data | Owner/developer confirmation | **Yes before local reset workflow** |
| R12 — MEDIUM | Search indexes and public-query plan not chosen | Slow directory search or inefficient joins | B-tree and subject reverse indexes; modest load target | Define search semantics, measure plans and add only justified indexes | No, technical | No, but blocks performance sign-off |
| R13 — MEDIUM | Auth verification and application-user provisioning are not implemented | Forged/stale verification state or inconsistent signup status | Auth is source-of-truth in planning docs; timestamp field and contract | Implement verified Auth lookup/sync and fail-closed outage/revocation tests | No new product decision | **Yes** |
| R14 — MEDIUM | Local Supabase config is not evidence of hosted schema/grants | Production could expose or grant more than local design | Local `campus_private` unexposed; explicit revokes in draft | Owner-controlled dashboard/catalog verification before production access; no hosted project access during this review | Owner/operator action | **Yes before production** |

## 13. Unresolved decisions

### Already approved — do not ask again

- One-campus initial launch; Supabase Auth credentials; FastAPI JWT verification and application authorization; dedicated least-privilege runtime role, TLS, transaction-local identity, mandatory RLS, no `BYPASSRLS`, no routine service role, and initial application-table Data API restriction.
- Email-verified teacher registration; campus-admin approval; initial registration approval covers initial Full Name and Educational Qualifications; no second routine publication approval.
- Later Full Name and Educational Qualifications changes require review; prior approved public values remain visible while pending/rejected; non-sensitive changes including subjects publish directly.
- Public directory allows exactly Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. Phone/email/location are never public.
- Teachers cannot review their own application or profile changes; teacher/admin dual roles are permitted.
- Campus administrators can suspend/archive with reason and history; reinstatement is separate.
- Only project owner appoints/revokes additional campus admins after a one-time atomic, auditable first bootstrap; no two-person approval.
- Account closure is anonymization/deactivation; hard deletion is exceptional and owner-approved; preserve history. AI is deferred; legacy data is excluded.
- Owner accepts proceeding while arbitrary-SQL impersonation remains **NOT DEMONSTRATED**.

### Owner decisions still needed

1. Approved purposes and access rules for private teacher phone/email.
2. Retention periods and deletion/anonymization rules, including identifying values in immutable revisions and backups.
3. Photo storage, upload validation, public object delivery and removal.
4. Whether initial qualifications and contact fields may be blank; existing DDL makes qualifications/contact nullable but does not encode a product decision.
5. Whether `platform_admin` is needed at launch and, if so, its exact authority; do not rely on it implicitly.

### Safe implementation-team decisions / technical contracts

- Correct migration object ordering and validate the SQL in an isolated local environment only under a future authorized validation task.
- Design owner-only authenticated role-grant/revoke boundary and bind each event action to the corresponding role transition; define recovery/rotation without public bootstrap secrets.
- Enforce review authority and campus scope, including admin/teacher dual-role no-self checks.
- Specify immutable revision transitions, mixed-edit splitting, actual changed-field verification, idempotency, optimistic version/row-lock strategy and merge lineage.
- Specify safe audit payload minimization, append-only enforcement and atomicity.
- Specify Auth-to-app-user provisioning/current verification, account deactivation and role revocation consistency.
- Resolve config seed path before any future local reset; verify hosted settings only under separate owner authorization.
- Choose search query/index strategy from actual requirements and measurements; set pool/page/rate limits from workload.

## 14. Critical issues to correct before Phase 5.5

1. Fix the forward FK ordering defect and review every DDL dependency/order. Keep the migration unexecuted until separately authorized.
2. Decide private contact purposes, retention/anonymization treatment and photo delivery. Until then keep private-contact access closed and avoid creating a public photo path.
3. Design and verify owner-only bootstrap/admin appointment/revocation, action-specific event binding, atomicity, one-time enforcement and recovery.
4. Define authorization transitions for registration, profile review, suspension/archive/reinstatement, role changes and account closure; make cross-campus/no-self constraints effective at the database boundary.
5. Add immutable/append-only enforcement and ensure review decisions reference the exact resulting merged revision. Prevent direct publication from changing sensitive fields; define stale concurrent update behavior.
6. Keep RLS and grants fail-closed; draft policy/grant changes only after role/ownership/function design and tests are specified. The current state is structurally locked down but unusable.
7. Resolve `platform_admin` launch role and local seed config path.
8. Validate the database draft with a local, isolated PostgreSQL/Supabase environment only after explicit authorization; test exact runtime roles, policies, grants, connection reuse, data privacy, and workflows. Never infer successful runtime security from static checks.

## 15. Recommended Phase 5.5 implementation order (future work only)

This is a proposed order, not authorization to begin Phase 5.5:

1. Close owner decisions above and freeze technical transitions, field map, event lineage, roles, and retention.
2. Repair/review migration DDL ordering, constraints, role-event action binding, revision constraints, audit lineage and account-state rules; resolve seed config mismatch.
3. Perform offline/static SQL review, then (only when authorized) apply to an isolated local database, capture catalog state and rollback behavior; never target hosted Supabase as part of local validation.
4. Design privilege/grant and RLS matrix by table/operation, including anonymous projection only, teacher ownership, applicant state, active campus-admin scope, no-self actions, append-only records and private contacts.
5. Implement narrowly scoped authorization transitions/functions only with reviewed owner/search-path/execute/RLS semantics; otherwise use an equally reviewed backend transaction boundary. Keep service role out of routine user operations.
6. Implement FastAPI Auth JWT verification, Auth-user provisioning/verification synchronization, identity transaction lifecycle and connection-pool cleanup.
7. Add adversarial tests as detailed in §16; require all permission, lifecycle, privacy, concurrency and logging tests to pass before production.
8. Verify hosted schema exposure, roles, grants, ownership, `BYPASSRLS`, default privileges, backup/retention and key rotation through owner-controlled operations before deployment approval.

## 16. Validation requirements and final readiness

### Checks performed for this report

- Read repository/configuration and the listed local SQL/database documentation.
- Counted the tables in the core draft and compared their names with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` statements: **19/19 matched**.
- Static scan found **0 `CREATE POLICY` statements** and **0 `GRANT` statements** in the two migrations.
- Confirmed migration directory contains exactly two sequential draft filenames and no `supabase/seed.sql` file.
- Confirmed only the controlled `app_roles` catalog insert exists; no campus/user seed statements were present.
- Reviewed the FK reference order and found the forward reference called out in §4.
- Inspected local config schema exposure; did not inspect remote configuration.

### Not performed

- No SQL parser, PostgreSQL server, Supabase local stack, migration, database, network connection, RLS execution, API call, load test, or runtime security test was used.
- No claim is made that the migrations parse, apply, or behave correctly in PostgreSQL.
- No remote Supabase/dashboard state was accessed or changed.

### Required security tests before production

- Exact role/catalog tests: owner vs migration vs runtime roles; no `BYPASSRLS`, superuser, owner, inherited bypass or `SET ROLE` path; verify schema/table/sequence/function grants and default privileges.
- RLS default-deny tests for missing/malformed identity, unauthenticated visitor, applicant, teacher, dual-role teacher/admin, inactive campus/account, and admin from wrong campus.
- Forged identity/GUC and SQL injection tests; report arbitrary-SQL impersonation as **NOT DEMONSTRATED** if mutable context can be replaced.
- Pool reuse across user A, user B, anonymous requests, success, rollback, exception, cancellation, timeout and retry; prove no transaction identity leaks.
- No-self-approval, owner-only role appointment/revocation, one-time bootstrap, failed bootstrap recovery and action/event binding tests.
- Registration approval atomicity and no self approval; Auth verification recheck, email-change, Auth outage, deactivation and issued-token behavior.
- Revision tests for draft ownership, submitted immutability, one active draft-or-pending request, direct publication unable to mutate sensitive fields, mixed updates, stale conflicts, merge preserving unrelated fields, rejected values remaining private, and exact resulting revision audit linkage.
- State transition tests for suspend/archive reason-required, state/audit atomicity, explicit reinstatement, and no auto-reinstatement on revision approval.
- Public projection tests asserting only the seven approved fields and excluding contact details, room/location, account IDs, review messages/notes, all candidate revisions and audit values across list/search/detail/error/export/cache paths.
- Private contact access negative tests before policy decision and least-privilege positive tests after owner-approved purpose rules.
- History/deletion/anonymization tests proving audit/review history retention and no PII leakage into generic audit JSON.
- Index/query-plan and pagination checks at realistic volumes; N+1 query check, bounded page size, cache invalidation and rate-limit/abuse tests.

### Final readiness assessment

| Area | Status |
|---|---|
| Owner-approved product decisions reflected in design direction | **PASS WITH CONDITIONS** |
| Table coverage and same-campus relational modeling | **PASS WITH CONDITIONS** |
| Core migration application order | **FAIL** — forward FK reference |
| Publication/revision lifecycle enforcement | **NOT IMPLEMENTED** |
| Admin authorization and owner-only role changes | **NOT IMPLEMENTED** |
| Append-only audit/review history | **NOT IMPLEMENTED** |
| RLS table flags | **PASS (static only)** |
| RLS policies and runtime grants | **NOT IMPLEMENTED** |
| Public/private separation | **PASS WITH CONDITIONS** — table separation/local schema exposure; no public projection or contact policy |
| Performance for 1,000 daily users | **PASS WITH CONDITIONS** — index direction is modest; query plans unmeasured |
| Runtime SQL validity/security | **NOT VERIFIED** |
| Arbitrary-SQL identity-impersonation resistance | **NOT DEMONSTRATED** |
| Readiness to proceed to Phase 5.5 implementation | **FAIL — do not start until §14 blockers are addressed and this report is reviewed/approved** |

**Final result:** Phase 5.4 review complete. The draft is not ready for Phase 5.5 implementation. Stop here and wait for owner review and approval.

## Appendix A. Exact column inventory

Types and defaults below are transcribed from the two local SQL drafts. `NULL` indicates nullable; `NOT NULL` is explicit or implied by a primary key. Checks/foreign keys are summarized in Appendix B. This is static transcription, not proof of PostgreSQL execution.

| Table | Columns, PostgreSQL types, nullability/default |
|---|---|
| `campuses` | `id uuid PK DEFAULT gen_random_uuid()`; `name text NOT NULL`; `slug text NOT NULL`; `timezone text NOT NULL`; `is_active boolean NOT NULL DEFAULT true`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `app_users` | `id uuid PK/FK NOT NULL`; `display_name text NOT NULL`; `account_status text NOT NULL DEFAULT 'active'`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`; `closed_at timestamptz NULL`; `anonymized_at timestamptz NULL`. |
| `app_roles` | `role_key text PK NOT NULL`; `description text NOT NULL`; `is_assignable boolean NOT NULL DEFAULT true`; `created_at timestamptz NOT NULL DEFAULT now()`. |
| `admin_role_authorization_events` | `id uuid PK DEFAULT gen_random_uuid()`; `action text NOT NULL`; `target_user_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `role_key text NOT NULL DEFAULT 'campus_admin'`; `owner_operator_reference text NOT NULL`; `reason text NOT NULL`; `authorized_at timestamptz NOT NULL DEFAULT now()`; `request_id uuid NULL`. |
| `user_role_assignments` | `id uuid PK DEFAULT gen_random_uuid()`; `user_id uuid NOT NULL`; `role_key text NOT NULL`; `campus_id uuid NULL`; `assigned_by uuid NULL`; `grant_authorization_event_id uuid NULL`; `assigned_at timestamptz NOT NULL DEFAULT now()`; `revoked_at timestamptz NULL`; `revoked_by uuid NULL`; `revocation_authorization_event_id uuid NULL`; `assignment_reason text NOT NULL`. |
| `departments` | `id uuid PK DEFAULT gen_random_uuid()`; `campus_id uuid NOT NULL`; `name text NOT NULL`; `code text NULL`; `description text NULL`; `is_active boolean NOT NULL DEFAULT true`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `designations` | `id uuid PK DEFAULT gen_random_uuid()`; `campus_id uuid NOT NULL`; `name text NOT NULL`; `code text NULL`; `is_active boolean NOT NULL DEFAULT true`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `subjects` | `id uuid PK DEFAULT gen_random_uuid()`; `campus_id uuid NOT NULL`; `department_id uuid NULL`; `name text NOT NULL`; `code text NULL`; `description text NULL`; `is_active boolean NOT NULL DEFAULT true`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `buildings` | `id uuid PK DEFAULT gen_random_uuid()`; `campus_id uuid NOT NULL`; `name text NOT NULL`; `code text NULL`; `address text NULL`; `latitude numeric(9,6) NULL`; `longitude numeric(9,6) NULL`; `is_active boolean NOT NULL DEFAULT true`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `rooms` | `id uuid PK DEFAULT gen_random_uuid()`; `campus_id uuid NOT NULL`; `building_id uuid NOT NULL`; `room_code text NOT NULL`; `floor_label text NULL`; `public_label text NULL`; `is_active boolean NOT NULL DEFAULT true`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `teacher_registration_applications` | `id uuid PK DEFAULT gen_random_uuid()`; `user_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `status text NOT NULL`; `email_verified_at timestamptz NULL`; `submitted_at timestamptz NULL`; `initial_full_name text NOT NULL`; `initial_educational_qualifications text NULL`; `supersedes_application_id uuid NULL`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `teacher_registration_review_events` | `id uuid PK DEFAULT gen_random_uuid()`; `application_id uuid NOT NULL`; `applicant_user_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `administrator_user_id uuid NOT NULL`; `decision text NOT NULL`; `teacher_message text NULL`; `internal_notes text NULL`; `reviewed_at timestamptz NOT NULL DEFAULT now()`; `request_id uuid NULL`; `resulting_profile_id uuid NULL`; `resulting_revision_id uuid NULL`. |
| `teacher_profiles` | `id uuid PK DEFAULT gen_random_uuid()`; `user_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `registration_application_id uuid NOT NULL`; `publication_state text NOT NULL DEFAULT 'unpublished'`; `published_revision_id uuid NULL`; `current_revision_no integer NOT NULL DEFAULT 0`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`; `suspended_at timestamptz NULL`; `suspension_reason text NULL`; `archived_at timestamptz NULL`; `archive_reason text NULL`. |
| `teacher_profile_state_events` | `id uuid PK DEFAULT gen_random_uuid()`; `profile_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `actor_user_id uuid NOT NULL`; `action text NOT NULL`; `reason text NULL` (required by check for suspend/archive); `occurred_at timestamptz NOT NULL DEFAULT now()`; `request_id uuid NULL`. |
| `teacher_profile_revisions` | `id uuid PK DEFAULT gen_random_uuid()`; `profile_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `revision_no integer NOT NULL`; `submitted_by uuid NULL`; `submitted_at timestamptz NULL`; `revision_kind text NOT NULL`; `review_status text NOT NULL`; `base_published_revision_id uuid NULL`; `changed_sensitive_fields text[] NOT NULL DEFAULT ARRAY[]::text[]`; `supersedes_revision_id uuid NULL`; `full_name text NOT NULL`; `educational_qualifications text NULL`; `biography text NULL`; `employment_information text NULL`; `teaching_interests text NULL`; `profile_photo_object_key text NULL`; `office_room_id uuid NULL`; `department_id uuid NULL`; `designation_id uuid NULL`; `created_at timestamptz NOT NULL DEFAULT now()`. |
| `teacher_revision_subjects` | `revision_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `subject_id uuid NOT NULL`; `is_primary boolean NOT NULL DEFAULT false`; `created_at timestamptz NOT NULL DEFAULT now()`; composite PK `(revision_id, subject_id)`. |
| `profile_review_events` | `id uuid PK DEFAULT gen_random_uuid()`; `profile_id uuid NOT NULL`; `campus_id uuid NOT NULL`; `revision_id uuid NOT NULL`; `reviewer_user_id uuid NOT NULL`; `profile_owner_user_id uuid NOT NULL`; `decision text NOT NULL`; `teacher_message text NULL` (required by check for reject/changes-requested); `internal_notes text NULL`; `reviewed_at timestamptz NOT NULL DEFAULT now()`; `correlation_id uuid NULL`. |
| `teacher_private_contacts` | `profile_id uuid PK NOT NULL`; `campus_id uuid NOT NULL`; `contact_email text NULL`; `contact_phone text NULL`; `created_at timestamptz NOT NULL DEFAULT now()`; `updated_at timestamptz NOT NULL DEFAULT now()`. |
| `admin_audit_events` | `id uuid PK DEFAULT gen_random_uuid()`; `actor_user_id uuid NULL`; `campus_id uuid NULL`; `action text NOT NULL`; `entity_type text NOT NULL`; `entity_id uuid NULL`; `occurred_at timestamptz NOT NULL DEFAULT now()`; `request_id uuid NULL`; `before_data jsonb NULL`; `after_data jsonb NULL`; `reason text NULL`. |

## Appendix B. Constraint, foreign-key, and index inventory

This inventory groups the named rules by table; inline primary/foreign keys are also included. It is intended to make static review findings auditable and does not substitute for a PostgreSQL parser.

| Table | Keys, checks, uniqueness, and indexes in the draft |
|---|---|
| `campuses` | UUID PK; slug unique; name/slug length and normalized-slug checks. |
| `app_users` | PK/FK to `auth.users(id)` with `ON DELETE RESTRICT`; status check; closed timestamp/anonymized/display-name consistency checks. |
| `app_roles` | PK and constrained role-key set; description length; seed of the three catalog roles. |
| `admin_role_authorization_events` | Target user/campus restrictive FKs; role fixed to campus_admin; action and operator/reason length checks; unique `(id,target,campus,role)`; partial unique index on `action` for `initial_bootstrap`; target/time and campus/time indexes. |
| `user_role_assignments` | Restrictive user/role/campus/actor FKs; no self-assigning actor; role-dependent grant/revoke checks; campus/global scope check; composite authorization-event FKs; partial unique indexes on `(user_id,role_key,campus_id)` where `revoked_at IS NULL AND campus_id IS NOT NULL` and `(user_id,role_key)` where `revoked_at IS NULL AND campus_id IS NULL`; active-user and active-campus/role indexes. |
| `departments` | Campus FK; unique `(id,campus_id)`; normalized per-campus unique name, partial per-campus unique non-null code, active-campus index. |
| `designations` | Same campus FK/candidate-key/name/code/active index pattern as departments. |
| `subjects` | Campus FK; composite department/campus FK; unique `(id,campus_id)`; normalized per-campus unique name, partial code unique, campus/department/active index. |
| `buildings` | Campus FK; unique `(id,campus_id)`; latitude/longitude range and paired-nullness checks; normalized name/code uniqueness and active-campus index. |
| `rooms` | Campus FK; unique `(id,campus_id)` and `(building_id,room_code)`; composite building/campus FK; building/active index. |
| `teacher_registration_applications` | User/campus FKs; unique `(id,user,campus)` and `(id,campus)`; status/verification timestamp check; same-user/campus supersedes FK; partial one-active-application unique index; campus queue and user history indexes. |
| `teacher_registration_review_events` | Unique application decision; composite application/user/campus FK; no-self check; approved/rejected result-shape and teacher-message checks; internal-note length check; admin/time and campus/time indexes. **Forward FK at lines 369–372 is ordered before its target table and is a migration blocker.** |
| `teacher_profiles` | Unique user and registration application; unique `(id,user)` and `(id,campus)`; composite registration owner/campus FK; publication pointer shape check; suspension/archive reason/time/state alignment and mutual exclusion checks; campus/state and partial published-order indexes; deferred same-profile published-revision FK. |
| `teacher_profile_state_events` | Actor FK; action/reason check; composite profile/campus FK; profile/time and actor/time indexes. No append-only/actor-role rule. |
| `teacher_profile_revisions` | Unique `(profile,revision_no)`, `(profile,id)`, `(id,campus)`; kind/status, submitter/time, changed-sensitive-fields subset, base-version shape, name/qualification/biography/photo lengths; profile/owner/campus/base/supersedes and taxonomy/room composite FKs; one active sensitive draft-or-pending unique index; pending queue and profile-history indexes. |
| `teacher_revision_subjects` | Composite PK; composite revision/campus and subject/campus FKs; partial one-primary-subject unique index; reverse subject index. |
| `profile_review_events` | Unique `revision_id`; composite profile/revision, profile/campus, revision/campus, profile-owner FKs; no-self check; decision-specific teacher feedback and internal-note length checks; profile/time, actor/time and campus/time indexes. |
| `teacher_private_contacts` | Profile PK; composite profile/campus FK; optional contact format-length checks; no contact indexes. |
| `admin_audit_events` | Actor/campus FKs with `ON DELETE SET NULL`; constrained action/entity values; JSON object checks; reason length check; occurred, actor/time, entity/time, campus/time indexes. |


