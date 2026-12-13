# CampusConnect database implementation readiness review

**Review stage:** Phase 5, Step 5.3.1 — final schema readiness review
**Decision:** **HOLD Step 5.3.2 migration generation** until the remaining owner decisions and implementation contracts below are resolved and recorded.
**Scope:** Review of `backend/docs/database-requirements.md` and the checked-in local Supabase configuration. This is a review artifact, not a schema or migration.

## 1. Review summary

The plan describes 14 core tables and supports the approved one-campus initial launch, public student portal and teacher directory, one-time teacher-registration approval, direct publication of approved non-sensitive edits, approval-gated Full Name/Educational Qualifications changes, preservation of previous approved public values while sensitive changes are pending, append-only review history, campus constraints, and legacy-data exclusion. Supabase Auth owns credentials.

The owner has approved the account closure/deletion policy, suspension reinstatement rule, FastAPI-mediated access model, and initial restriction of direct Supabase Data API access. These choices remove the former business/security blockers, but they still require precise implementation contracts before migrations: Auth-user deletion must respect restrictive history references; verified JWT identity must be safely bound to each PostgreSQL transaction; and privileges, schema exposure, and RLS must be verified before access is permitted. Trusted `app_users` provisioning, lock-safe revision numbering and subject-count enforcement, shared `updated_at` behavior, and index support for the stated directory sort and some restrictive foreign keys also need implementation decisions.

No decision has been inferred from the Mumbai project name or from the local configuration. The stated hosted target is **CampusConnect-India, Mumbai (`ap-south-1`)**; this review did not connect to it or verify its project reference or settings. The Tokyo project was not contacted or modified.

## 2. Scope and validation

- Read the complete 580-line `backend/docs/database-requirements.md`, including all 21 proposed table descriptions, lifecycle, RLS matrix, assumptions, conflicts, and ER diagram.
- Inspected local `supabase/config.jsonc`, generated `supabase/.gitignore`, and generated `.temp` state. No hosted link is configured.
- Supabase CLI version: **3.5.0**. Read-only `supabase config validate` succeeded: `valid=true`, `complete=true`, no errors or warnings, `remotes=[]`, seven environment-dependent unknown values.
- The local config declares `project_id: campusconnect` (a local project slug), `db.major_version: 17`, `api.enabled: true`, API schemas `public` and `graphql_public`, and default seed settings enabled with `./seed.sql`. No seed file or migration SQL exists. The `auto_expose_new_tables` setting is commented out locally.
- No `supabase start`, database connection, hosted login/link, SQL execution, migration, reset, or schema command was run. No database or frontend files were changed. The approved requirements document remains unchanged.

The config's commented `auto_expose_new_tables` option needs careful treatment. Its comment describes a permissive fresh-local default, while Supabase documents a rollout of opt-in table exposure for hosted projects; the actual hosted setting depends on project configuration/creation timing. Confirm the Mumbai project's setting directly in the owner-controlled dashboard before exposing tables. Regardless of that setting, plan explicit grants and RLS together. See [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api) and the [Data API exposure change](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).

## Owner-Approved Decisions

The following five decisions were explicitly approved by the project owner. They are design constraints for later implementation; this document does not change the approved schema requirements.

1. **APPROVED — Account closure and deletion.** Routine closure deactivates and anonymizes the account. Approval history and audit records are retained under a separately approved retention policy; no duration is assumed here. Hard deletion is exceptional and controlled. Because restrictive foreign keys preserve profile, revision, review, and audit history, deleting `auth.users` may fail while dependent application rows remain. The eventual controlled procedure must account for that consequence and must not silently cascade away preserved history.
2. **APPROVED — Suspended-profile reinstatement.** Approving a pending revision never clears suspension. Approval and reinstatement are separate operations. Only an authorized administrator may explicitly reinstate a profile, and both operations must create auditable records.
3. **APPROVED — Authentication and database identity.** Supabase Auth authenticates users; FastAPI verifies access-token JWTs. FastAPI must securely propagate verified identity and the required authorization context to PostgreSQL for each transaction, where RLS enforces user and campus access. Frontend-supplied user IDs are not identity evidence. The concrete propagation mechanism remains subject to security review and must not be invented or implemented using unsafe client-controlled state.
4. **APPROVED — Data API access.** Initially, application-table access is mediated by FastAPI; direct Supabase Data API access to application tables is disabled. Service-role credentials remain backend-only and must never reach frontend code. Any future direct-access exception requires explicit security review.
5. **APPROVED — Schema exposure and privileges.** Restrict exposed schemas; review default privileges and grants; avoid unnecessary `anon` or `authenticated` table privileges; enable and test RLS before permitting application access. Verify these controls in the owner-controlled dashboard and deployment configuration before exposure. This approval does not assert that the hosted project was inspected or changed.

## 3. Core table implementation checklist

The 14 core tables counted by the approved plan are the following. “Dependency / key contract” summarizes implementation order and the constraint that must be carried into the migration design.

| Ready | Core table | Dependency / key contract |
|---|---|---|
| [ ] | `campuses` | Root scope; unique slug; active state; referenced with restrictive deletes. One-campus initial launch is approved; decide who can create/deactivate the campus row. |
| [ ] | `app_users` | `id` must equal `auth.users.id`; no credential duplication. Requires a trusted Auth-to-app-user provisioning and account closure/deletion rule. |
| [ ] | `app_roles` | Controlled role-key catalog; seed only the approved keys and keep them consistent with the role-key check constraint. |
| [ ] | `user_role_assignments` | FK to user, role, optional campus and required actor; separate partial uniqueness for global versus campus-scoped active grants; grants/revokes audited atomically. |
| [ ] | `departments` | Campus parent FK, campus/name expression uniqueness, `(id,campus_id)` candidate key for composite references. |
| [ ] | `designations` | Campus parent FK, campus/name expression uniqueness, `(id,campus_id)` candidate key. Distinct from authorization roles. |
| [ ] | `subjects` | Campus FK; optional same-campus department composite FK; campus/name and optional code uniqueness; candidate key. |
| [ ] | `buildings` | Campus FK; coordinate and pair-null checks; campus/name uniqueness; candidate key. |
| [ ] | `rooms` | Repeated `campus_id`; `(building_id,campus_id)` must reference the same-campus building; unique building/room code; candidate key. |
| [ ] | `teacher_profiles` | One per app user; campus FK; publication state distinct from revision review state; published pointer must target an approved revision of this profile. |
| [ ] | `teacher_profile_revisions` | One profile/campus composite FK; unique revision number per profile; owner/submitted-by composite FK; one combined active row in draft **or** pending review; same-campus taxonomy/location FKs. |
| [ ] | `teacher_revision_subjects` | Composite campus FKs to revision and subject; composite PK; at most one primary; joins immutable after submission. |
| [ ] | `profile_review_events` | Exactly one or zero terminal decision per revision (`UNIQUE(revision_id)`); records the deciding campus administrator; actor must differ from teacher and hold authority for that campus. No reviewer role/assignment/account required. |
| [ ] | `admin_audit_events` | Append-only record for role changes, publication administration and taxonomy changes; required for privileged operations; polymorphic `entity_id` is not itself FK-enforced. |

Optional or deferred tables are `teacher_favorites`, `feedback_reports`, `notifications`, `ai_conversations`, `ai_messages`, `ai_usage_events`, and `search_events`. Keep these out of initial schema migrations unless their product, privacy, access, and retention decisions are separately approved.

## 4. Relationship and constraint checklist

### Keys and relationships

- [ ] Confirm `auth.users.id → app_users.id` and define how exceptional Auth-user hard deletion interacts with retained application history (see remaining risk R1 below); routine deactivation/anonymization is approved.
- [ ] Preserve one teacher profile per `app_users` account in the one-campus initial launch; decide whether one user may have multiple teacher profiles within that campus. No multi-campus membership is included initially; future expansion requires separate schema approval.
- [ ] Create campuses before all campus-owned taxonomy, locations, role assignments and profiles.
- [ ] Enforce same-campus references with composite candidate keys/FKs for department, designation, subject, building, room, profile, revision and revision-subject relationships. RLS checks are supplementary, not a replacement for these FKs.
- [ ] Create the teacher profile/revision relationship without a window where an invalid published pointer can be written. The proposed pointer FK is cyclic: defer its addition until both tables and the `(profile_id,id)` candidate key exist; make it deferrable as designed.
- [ ] Preserve history with `RESTRICT` on submitted revisions, review events, taxonomy and published-pointer references. Hard-delete/anonymization behavior must agree with this policy.
- [ ] For optional tables, confirm whether cascade or `SET NULL` deletes meet the retention and erasure policies before implementing them.

### Uniques and checks

- [ ] Enforce one active role assignment with both exact predicates: `(user_id,role_key,campus_id)` where `revoked_at IS NULL AND campus_id IS NOT NULL`, and `(user_id,role_key)` where `revoked_at IS NULL AND campus_id IS NULL`.
- [ ] Initial role scope: `teacher` and `campus_admin` campus-scoped; `platform_admin` unassignable with no launch permissions. Authenticated student accounts/roles and a dedicated reviewer role are DEFERRED. Public student access uses the public visitor category and requires no account. Do not imply a reviewer role is required.
- [ ] Enforce `assigned_by <> user_id` and a trusted grant/revoke path; add a same-transaction audit record. Define out-of-band first-platform-admin bootstrap.
- [ ] Enforce active/revoked assignment field coherence (`revoked_at` and `revoked_by` both NULL or both non-NULL).
- [ ] Enforce exactly one combined active revision per profile: a single row whose review status is `draft` **or** `pending_review`; do not use separate uniqueness that permits one of each.
- [ ] Enforce state/status allowlists, required timestamps and reasons, nonempty/length checks, coordinate ranges/pairing, primary-subject uniqueness, and review-message length rules.
- [ ] Enforce `teacher_message` as the required teacher-visible text for rejection/changes-request decisions; keep `internal_notes` optional and restricted. RLS alone is not column security.
- [ ] Make subject-count limits concurrency-safe: serialize edits/insert checks by locking the parent draft revision (or an equivalent trusted operation) so parallel inserts cannot exceed the intended maximum.
- [ ] Define normalization/collation behavior for `lower(btrim(name))` expression uniqueness and use the same expression for lookup.
- [ ] Define `current_revision_no`: whether it is last-assigned or next-to-assign; increment it atomically under a profile lock, with `(profile_id,revision_no)` uniqueness as the final guard.

## 5. Index checklist

The plan’s principal indexes are appropriate starting points, subject to query-plan verification:

- [ ] PK/unique indexes for IDs, campus slug, one profile per user, role assignments, campus/name and optional campus/code uniqueness, `(profile_id,revision_no)`, composite candidate keys, and one review event per revision.
- [ ] Role authorization indexes for active user assignments and campus/role lookups using the exact active predicates.
- [ ] Active public-directory profile index on campus/publication state; published pointer and revision key for the approved-row join.
- [ ] Pending review queue index by submission time/profile; campus-filter join through teacher profile and authorized campus administrator assignment. “Review” names the duty, not a separate role.
- [ ] Subject search reverse index `(subject_id,revision_id)` and PK `(revision_id,subject_id)`.
- [ ] Owner/time/status indexes for any optional favorites, reports, notifications, AI and search tables only if those features are approved.

**Index gaps to resolve during query design:** the public directory is described as ordered by approved teacher name, but the proposed `teacher_profiles(campus_id,publication_state,updated_at)` index cannot satisfy sorting on a name stored in a revision. Choose and measure a query/projection strategy before claiming this index supports the sort. Also assess indexes for restrictive revision FKs `(department_id,campus_id)`, `(designation_id,campus_id)`, and `(office_room_id,campus_id)` so taxonomy/location deletion checks do not scan revisions. PostgreSQL does not automatically create indexes on referencing FK columns. Validate the final index set with representative `EXPLAIN (ANALYZE, BUFFERS)` after an authorized local database exists; none was run in this review.

## 6. Publication, revision and audit lifecycle checklist

- [ ] Keep `teacher_profiles.publication_state` (`unpublished`, `published`, `suspended`, `archived`) independent from each revision’s `review_status` (`draft`, `pending_review`, `changes_requested`, `rejected`, `approved`).
- [ ] Public student portal and teacher directory require no login. Public teacher visibility must use a narrow allowlisted projection and require published state, active campus/account, and a same-profile/same-campus approved revision; exclude phone/email, account details, drafts, pending/rejected revisions, review notes, and audit data. Rate limiting/abuse controls are required; thresholds remain OPEN.
- [ ] One combined active revision: owner edits draft; submission locks it and changes it to pending review; no separate draft can coexist while pending. Registration requires email verification and one campus-admin approval before teacher-portal access. After that, there is no second routine whole-profile publication approval.
- [ ] Full Name and Educational Qualifications changes require campus-admin approval; previous approved values remain public while pending and rejection preserves them. Approved non-sensitive fields, including subjects taught, publish directly; unclassified fields remain OPEN.
- [ ] Rejection and changes requested are distinct terminal outcomes for that immutable submission. Resubmission creates a new draft linked with `supersedes_revision_id` and a higher revision number.
- [ ] Approval moves the published pointer atomically while retaining the prior approved snapshot and event. Rejected or changes-requested submissions must not change the existing published pointer.
- [ ] Enforce the owner-approved suspension rule: approving a revision must never clear `suspended`; approval may advance the published-revision pointer while preserving suspension. Reinstatement is a separate explicit operation by an authorized administrator, with its own audit event.
- [ ] Enforce draft-only owner updates and submitted content/subject immutability with table grants plus triggers/trusted transition functions; prevent status-field forgery and submitted-row deletion.
- [ ] Make review events append-only in privileges and trigger behavior. Unique `revision_id` means one terminal event per submitted revision; do not plan multiple review rounds on the same immutable revision.
- [ ] Separate teacher-visible `teacher_message` from confidential internal decision notes readable only by authorized campus administrators; these notes must not appear in teacher APIs, directory projections, logs or generic serialization.
- [ ] Record suspension/reinstatement/archive, role changes and other privileged actions in append-only audit events in the same transaction as the action.
- [ ] Define `updated_at` behavior for every table (shared trigger or trusted transaction); a default of `now()` alone does not maintain it on updates.

## 7. RLS and authorization implementation checklist

- [ ] Implement the owner-approved access path: FastAPI mediates application access, verifies Supabase JWTs, and securely binds verified identity/context to each PostgreSQL transaction; RLS enforces user and campus access. The concrete propagation mechanism is still a security design decision. Do not use frontend-provided user IDs or trust arbitrary session variables.
- [ ] Do not rely on client-writable `user_metadata`. Verify JWTs and derive `auth.uid()`/role claims only from a trusted token path. Do not trust arbitrary client-set session variables.
- [ ] Treat service-role credentials as RLS-bypassing privileged access. Keep them backend-only; if any privileged route uses them, reproduce authorization and audit checks in the trusted backend transaction. Never place them in frontend variables.
- [ ] Before exposing any table, enable RLS, grant only the necessary table/column/function privileges, and install the relevant policies in the same controlled deployment boundary. Verify default privileges for tables, sequences and functions, not just table RLS.
- [ ] Before application access, verify in the owner-controlled Mumbai dashboard that application tables are not exposed through the Data API, exposed schemas are restricted, and default privileges/grants do not grant unnecessary `anon` or `authenticated` access. The local config cannot establish the hosted state. Keep direct Data API access disabled initially.
- [ ] Enable and validate RLS and least-privilege grants before FastAPI can access application tables; test policies through the selected backend transaction path. Do not treat RLS enablement by itself as proof of access safety.
- [ ] For every request, FastAPI must validate JWT signature, issuer, audience, expiry and other required claims using the approved Supabase verification configuration; reject invalid/expired tokens and derive identity only from the verified subject. Never accept a frontend-supplied user ID as identity.
- [ ] Bind the verified identity and minimum authorization context to the same PostgreSQL transaction that performs the protected query. Select a reviewed mechanism that prevents callers from forging or retaining another user's context; scope it transaction-locally and clear/reset it on completion and error. Do not implement an arbitrary session variable as a trust boundary.
- [ ] Define transaction/connection-pool handling before coding: acquire a connection, establish trusted identity context, perform all authorization-sensitive statements in one transaction, then commit/rollback and reset/release safely. Prevent identity context from leaking across pooled requests; validate behavior under transaction pooling if that mode is used. Do not assume connection-level session state survives or is safe across poolers.
- [ ] Ensure the database role used by FastAPI is least-privileged and does not silently bypass RLS. Any privileged/bypass role requires a separate reviewed path with equivalent backend authorization and audit controls; secrets stay server-side.
- [ ] Use hardened, narrowly granted authorization helpers (`SECURITY DEFINER` only where justified, fixed `search_path`, no dynamic user SQL); avoid recursive role-table RLS.
- [ ] Enforce no-self-approval and active campus-scoped campus-admin authority for registration and sensitive profile decisions in the database transition function, not just the API. Global platform-admin role alone is not a campus review grant.
- [ ] Teacher policies: own profile; portal access only after email verification and campus-admin registration approval; permitted edits according to approved sensitive-field rules; no status/pointer mutation; read teacher feedback but not internal notes. Campus-admin decision policies: authorized campus only; cannot approve self. Anonymous policy: only approved public projection, no base workflow rows.
- [ ] Verify all cross-campus and direct-ID paths, suspension, pending edits, guessed UUIDs, role self-assignment, audit inserts, function execute grants and column-level internal-decision-note behavior.
- [ ] Since direct Data API access is disabled initially, ensure application reads/writes use FastAPI pagination limits (currently documented cap 100). Revisit Supabase `api.max_rows` only if a future direct-access exception is explicitly approved.

## 8. Remaining implementation risks

| ID / priority | Finding | Required resolution before implementation |
|---|---|---|
| R1 — High | Auth-user hard deletion conflicts with the restrictive foreign keys that preserve teacher profiles and history. Routine closure/anonymization is approved, but the controlled exceptional hard-delete behavior still needs a coherent procedure. | Preserve the approved closure policy. Define which dependent rows are retained, anonymized, or eligible for deletion; align FK actions and the exceptional procedure without inventing retention durations. |
| R2 — Resolved by owner approval | Approval while suspended must never reinstate a profile; reinstatement is a distinct explicit, authorized and audited action. | Implement approval and reinstatement as separate atomic operations; approval may advance the approved revision pointer while keeping publication state suspended. |
| R3 — High | The approved architecture requires FastAPI JWT verification and per-transaction PostgreSQL identity propagation, but the safe concrete mechanism and database role are not selected. | Security-review the mechanism, claim/context contract, transaction boundaries, RLS helper behavior, and least-privilege role before implementing; never trust request-supplied IDs or untrusted session context. |
| R4 — High / dashboard gate | Owner approved direct application-table Data API access disabled initially, restricted schemas, least privilege and tested RLS. Actual hosted dashboard/default grants remain unverified because no hosted access was performed. | Owner must manually verify hosted exposure, schemas, default privileges and grants before any application access is allowed. |
| R5 — High | Trusted `app_users` provisioning is unspecified (Auth trigger versus backend transaction), and failure/duplicate/disabled-user behavior is undefined. | Decide who creates/synchronizes the profile row and what happens on Auth disable/deletion before FK and signup behavior are implemented. |
| R6 — High | `supabase/config.jsonc` enables seed processing and references `./seed.sql`, but no seed file exists. The dataset must start clean and no legacy source is allowed. | Keep seed behavior disabled/empty until a separate, approved new-data seed policy exists. Do not create legacy data or a seed file in this step. |
| R7 — High | Current local config says Postgres major version 17; hosted target version was not verified because the hosted project was not accessed. | Owner confirms target database major version manually in the dashboard before local compatibility testing or migration generation. |
| R8 — Resolved / remaining details OPEN | One-campus initial launch is approved. Student authentication/roles and a separate reviewer role are DEFERRED. | Keep initial access categories to public visitor, teacher applicant, approved teacher, and campus administrator. No student account is required for public student access. Require a separate approved schema decision before multi-campus expansion or adding deferred roles. |
| R9 — Medium | `current_revision_no`, `updated_at`, subject-count trigger locking and initial administrator bootstrap have rules but not a single executable enforcement contract. | Specify and review these operations as transaction-level invariants before writing migration functions/triggers. |
| R10 — Medium | Public-name ordering and restrictive taxonomy/location FK lookup indexes are not fully covered by the proposed index list. | Confirm directory query shape and FK child indexes with query plans; avoid adding speculative indexes before workload evidence. |
| R11 — Medium | Review-event uniqueness permits one terminal decision per revision, not multiple decision passes on the same submission. | Treat immutable resubmission as the only route after `changes_requested`, as the current design assumes; campus administrators are the authorized decision actors and no separate reviewer role/assignment is required. |
| R12 — Medium | Campus-project identity remains unverified: local `project_id=campusconnect` is a slug, not the hosted project reference. No remote is linked. | Before any future link, owner manually verifies the target ref is CampusConnect-India in Mumbai and preserves the original Tokyo project. Never infer the ref from the local slug. |

## 9. Remaining owner decisions and verification gates before Step 5.3.2

The five decisions in **Owner-Approved Decisions** are settled and must not be reopened as undecided. The following items still need owner input, security design, or manual verification; this review does not invent answers:

1. **Retention implementation:** The account closure policy is approved, but retention durations and the exceptional hard-delete eligibility/procedure remain unset. Approve the retention policy separately; no duration is assumed here.
2. **JWT-to-PostgreSQL mechanism:** The architecture is approved (Supabase Auth, FastAPI JWT verification/authorization, transaction-bound identity, PostgreSQL RLS, least-privilege non-BYPASSRLS role, backend-only service role, and pool isolation), but the concrete secure propagation mechanism and threat model require technical security review before implementation. A custom setting alone is not sufficient proof of identity.
3. **Hosted security settings:** Manually verify the Mumbai project's exposed schemas, Data API application-table exposure status, default privileges, grants, and RLS posture in the owner-controlled dashboard before allowing application access. This task did not access the hosted project.
4. **Identity and roles:** How is `app_users` provisioned from `auth.users`? Are initial roles composable? Who grants campus admin/platform admin, and how is the first campus administrator bootstrapped? Authenticated student roles and a separate reviewer role are DEFERRED, not open launch-role choices.
5. **Campus model:** One-campus initial launch is approved. Who owns campus and academic catalog changes? Any future multi-campus membership or expansion requires separate schema approval.
6. **Review governance:** Campus administrators are the approved authority for registration and sensitive profile decisions within their campus. What separation-of-duties, appeal, and sanitized rejection-message rules apply? Who qualifies as an authorized administrator for explicit reinstatement?
7. **Teacher profile contract:** Final required fields, contact visibility, biography limits, optional room visibility, subject-count limit, public language/accessibility fields and verification process.
8. **Privacy and retention details:** Besides the approved account closure policy, define backup and review-note retention, report moderation, consent, notification policy, and access logging. Retention periods require explicit approval.
9. **Hosted target confirmation:** Manually verify the CampusConnect-India Mumbai project reference/region and PostgreSQL version in the owner-controlled dashboard before any future link. Keep Tokyo untouched. No credentials or project secrets should be shared in chat.
10. **Optional features:** Decide whether favorites, feedback, notifications, usage telemetry, or search analytics belong in the initial schema; otherwise keep them deferred. Paid AI and related infrastructure/database objects are deferred; future AI requires documented cost analysis and explicit approval.

## 10. Recommended migration order (planning only)

This is a dependency order, not a set of migration files or SQL statements. Create no optional/deferred tables until approved.

1. Resolve remaining owner decisions above; manually confirm hosted target/version and verify Data API exposure/default privileges. Set deployment gates so no table is exposed and no application access is permitted before least-privilege grants and tested RLS are reviewed.
2. Foundation: `campuses`, `app_roles`, `app_users` with the selected Auth-provisioning strategy. Establish common timestamp and audit conventions.
3. Catalog/location: `departments`, `designations`, `buildings`, `subjects` (after departments), then `rooms` (after buildings), with candidate keys and campus-composite FKs included from creation.
4. Administrative controls: `admin_audit_events`, then `user_role_assignments`; role grant/revoke operations must be audited atomically and use the agreed bootstrap process.
5. Teacher anchor and history: `teacher_profiles`, then `teacher_profile_revisions`. Add the published-revision composite FK only after both tables/candidate keys exist; use the agreed deferred/cycle-safe constraint design.
6. Revision relationships: `teacher_revision_subjects` and `profile_review_events`, with same-campus composite keys, one-active-revision uniqueness, one-review-event-per-revision uniqueness, and immutable history rules.
7. Add the required transaction functions/triggers/checks for app-user provisioning, `updated_at`, revision numbering, draft edit lock, subject-count serialization, status transitions, no-self-approval, campus-administrator authorization/scope, publication pointer consistency, role auditing and audit immutability.
8. Apply RLS, table/column/function grants, helper-function permissions and the public teacher projection before any application access. Verify disabled direct Data API exposure and hosted dashboard settings; keep undecided access closed.
9. After owner-approved migrations exist in a later authorized step, validate constraints, RLS and query plans locally against synthetic/new-only fixtures. Do not seed or reuse Teacher Locator data.

## 11. Explicit scope confirmations

- **No legacy Teacher Locator records, credentials, IDs, profiles, sample data, API logic, or AI-derived content may be imported, copied, seeded, indexed, matched, or reused.** The dataset begins clean.
- **No SQL or migration files were created; no tables were created; no database commands or connections were used; the hosted Mumbai database was not accessed or modified.** The Tokyo project was not accessed or deleted.
- No backend application code, frontend files, or `backend/docs/database-requirements.md` content was changed by this review. Step 5.3.2 has not started.
# Phase 5.4 remediation amendment — readiness remains blocked

The following owner decisions are now settled and must not remain listed as OPEN: private phone/email are optional and denied to all application roles at launch; Full Name and nonblank Educational Qualifications are required before initial publication; `platform_admin` is unassignable with no app permissions; archive is terminal; reinstatement from suspension is explicit, reason-bearing and audited; directory search fields are Name/Designation/Department/Subjects with Name A–Z ordering; photo uploads stay private until owner publication. Retention durations/legal holds remain OPEN.

Static draft changes repair the registration-result FK ordering, bind role authorization references to their action, mark platform-admin unassignable, add qualification requirements and add append-only/revision/state integrity triggers. The lockdown still has RLS enabled/forced with no policies or runtime grants. No application role may read or write application tables at this point.

Bootstrap, admin appointment/revocation, Auth/JWT verification, database identity propagation, transaction pooling, RLS policies, public directory data access, private photo storage, anonymization, and actual runtime-role catalog verification are **NOT IMPLEMENTED or NOT VERIFIED**. Do not mark these complete based on static tests. The owner/operator identity boundary is unresolved, so privileged operations remain unavailable. The arbitrary-SQL guarantee remains **NOT DEMONSTRATED**.

