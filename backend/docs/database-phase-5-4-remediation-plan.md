# CampusConnect Phase 5.4 — Database Defect Investigation and Remediation Plan

**Review date:** 2026-12-08  
**Scope:** Read-only review of planning documents, backend configuration, local Supabase CLI configuration, and unexecuted migration drafts.  
**Result:** **NOT READY for Phase 5.5.** This report records findings and a proposed order of work; it does not authorize or implement fixes.

## 1. Executive summary

The two local SQL files are drafts only. Static inspection confirms a blocking forward reference in the core migration: a foreign key to `teacher_profile_revisions` is added before that table exists. The migration must not be applied in its current form.

Other material gaps are incomplete owner-only administrator grant/revoke enforcement; weak role-to-authorization-event binding; lifecycle transitions and audit immutability represented in parts but not enforced; sensitive profile changes not safely merged into a new published snapshot; concurrent profile edits not protected by a compare-and-swap/locking contract; and account closure represented as columns rather than an anonymization operation. The public allowlist is documented but there is no public projection or endpoint. Private contact values are structurally separate, but purpose-based access is unresolved and must stay denied.

The lockdown draft enables and forces RLS on all 19 application tables, while creating no policies and granting no runtime table privileges. This is fail-closed, not a usable application authorization implementation. RLS runtime behavior, database role ownership/membership, target grants, hosted Supabase configuration, and migration execution behavior have not been verified.

The old Phase 5.4 report’s major findings are substantially supported by the source files. Two statements need careful qualification: the missing configured `seed.sql` is a local configuration mismatch whose reset behavior has not been tested, and the `platform_admin` row is an unresolved role-scope/authority decision rather than evidence of an already exploitable path (there are no grants or policies). The role should not be activated until its scope is explicitly settled.

The accepted risk remains: protection from impersonation through arbitrary SQL under a shared application database credential is **NOT DEMONSTRATED**. Continuing with Supabase does not change that statement.

## 2. Scope, method, and repository state

This was static inspection only. No SQL parser, migration runner, tests, database connection, Supabase CLI database command, or hosted project was used. No legacy Teacher Locator records or derived data were accessed.

The workspace root is `F:\CampusConnect\working\campusconnect`, branch `main`. At inspection start, Git showed a pre-existing modified `.gitignore` and pre-existing untracked planning documents/directories, including `backend/docs/`, `docs/`, and `supabase/`. Those changes were preserved. The only project file created by this task is this report.

### Files inspected

- `backend/docs/database-phase-5-4-final-review.md`
- `backend/docs/database-schema-migration-review.md`
- `backend/docs/database-authorization-and-lifecycle-specification.md`
- `backend/docs/database-implementation-contract.md`
- `backend/docs/database-security-architecture-decision.md`
- `backend/docs/database-requirements.md`
- `backend/docs/database-security-governance-decisions.md`
- `backend/docs/database-identity-and-rls-security-design.md`
- `backend/docs/database-implementation-readiness.md`
- `backend/docs/database-supabase-data-api-architecture-review.md`
- `backend/docs/api-standards.md`
- `backend/app/core/config.py` and `backend/.env.example`
- `docs/supabase-local-development.md`
- `supabase/config.jsonc`
- `supabase/migrations/20261207000100_campusconnect_core_schema.sql`
- `supabase/migrations/20261207000200_campusconnect_rls_lockdown.sql`
- Repository root, migration directory, and Git status

The requested `supabase/config.toml` is absent. The repository has `supabase/config.jsonc`, described by the local-development documentation as the CLI-generated configuration. That config exposes `public` and `graphql_public`, not `campus_private`, and does not prove the settings of the hosted project. It enables a seed path `./seed.sql`, but `supabase/seed.sql` is absent. No reset was run, so a reset failure is not established.

The backend configuration has no database connection, Supabase JWT verification, or identity propagation implementation. API standards describe only the health route as implemented and authentication as planned. This is consistent with a planning/draft stage, not runtime evidence.

## 3. Owner-approved decisions and boundaries

The remediation plan treats the following as approved and does not reopen them:

- Initial launch serves one campus; schema relationships remain campus-scoped for integrity.
- Supabase Auth owns credentials. FastAPI verifies access-token JWTs and owns application authorization.
- RLS is mandatory where applicable; application roles must be least-privilege and must not have `BYPASSRLS`.
- Direct Supabase Data API access to application tables is disabled initially; service-role/secret keys remain backend-only and are not for routine user-scoped requests.
- Teacher registration requires email verification and campus administrator approval. Initial approval also approves initial Full Name and Educational Qualifications.
- A person may hold teacher and campus-administrator responsibilities, but may not review their own application/profile change.
- Only the project owner appoints or revokes additional campus administrators. First-admin bootstrap is one owner-controlled operation with audit history; two-person approval is not required.
- Campus administrators may suspend or archive profiles with recorded reasons and audit history.
- Only Full Name and Educational Qualifications require approval when changed. Approved public values remain visible during pending/rejected changes; permitted non-sensitive fields, including subjects, publish directly.
- Public directory allowlist: Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. Teacher phone and email remain private.
- Private contact phone and email are collected for approved administrative purposes; their access purposes/roles are not yet settled.
- Retain approval/audit history, anonymize closed accounts, and allow exceptional hard deletion only with owner approval. Retention durations are not invented here.
- No legacy Teacher Locator records are to be imported, copied, seeded, matched, exposed, or reused.
- AI features and related infrastructure remain deferred.
- Proceed with strongest practical Supabase security while documenting the arbitrary-SQL identity-impersonation residual risk.

## 4. Independent verification of reported defects

“Exact location” below uses file names and SQL line numbers where available. Line numbers refer to the inspected drafts and may shift after an authorized edit.

| Finding | Status | Root cause and practical consequence | Proposed correction and dependency | Owner approval / verification |
|---|---|---|---|---|
| Forward FK ordering | **VERIFIED DEFECT — critical** | Core migration lines 369–372 add `teacher_registration_result_revision_fk` to `teacher_profile_revisions`; that table starts at line 400. PostgreSQL cannot resolve a relation that has not been created. The migration stops before completing. | Remove the premature FK and add one correctly scoped composite FK after both relations and candidate keys exist; review duplicate/single-column FK intent. Blocker for every later migration check. | No business approval needed for ordering repair; migration edit requires explicit implementation authorization. Verify ordering and run only a separately authorized local parser/migration validation later; do not run against hosted DB. |
| Admin appointment/revocation authority | **VERIFIED DEFECT** | `admin_role_authorization_events` and `user_role_assignments` record data but do not implement the owner-only operation. FK linkage omits the event action, allowing conceptual grant/revoke records to be cross-linked incorrectly. Ordinary row constraints cannot establish that a caller is the owner. | One narrowly scoped owner-controlled bootstrap and appointment/revocation boundary; bind assignment changes to the matching event action/target/scope; deny direct runtime writes; write event, assignment, audit atomically. Requires identity/privilege design first. | Approved authority is owner-only; concrete operational owner authorization/recovery mechanism remains technical design requiring review. Verify actor cannot self-appoint, campus admin cannot appoint/revoke admins, event/action linkage, atomic rollback, repeated bootstrap rejection. |
| First-admin bootstrap and recovery | **PARTIALLY IMPLEMENTED** | A unique `initial_bootstrap` event constraint can limit one such event row, but it does not prove the event produced exactly one valid active campus-admin assignment, nor that only owner authority created it. An interrupted/uncertain request needs recovery semantics. | Owner-run one-time operation, atomically creating bootstrap event, assignment, and audit. Disable bootstrap after committed success. On uncertain client outcome, query authoritative state before retrying; recovery is owner-authorized and audited, not a resettable public endpoint. | Owner decisions are approved; exact owner authentication channel and recovery runbook remain **OPEN**. Verify single success under retry/concurrency and failure rollback. |
| Revision immutability | **VERIFIED DEFECT** | Draft/status constraints describe valid values but do not prohibit content edits after submission or updates/deletes to historical rows. Subject-link mutability also needs parent-state enforcement. | Enforce state-aware writes in database privileges plus narrowly scoped transaction/function boundary or trigger; submitted content and join rows immutable; no update/delete to review history. Consider immutable content rows and separate state/event records. | Technical decision; exact implementation requires security review. Verify direct UPDATE/DELETE attempts are denied for submitted/published history and draft owner edits work. |
| Append-only review/audit/state history | **VERIFIED DEFECT** | Review, profile-state, and admin audit rows have history-shaped schemas/indexes, but no append-only trigger/privilege boundary exists in the drafts. `admin_audit_events` can also lose actor/campus lineage via `ON DELETE SET NULL`; JSON fields can carry sensitive payloads. | Revoke UPDATE/DELETE from runtime roles and enforce append-only behavior; constrain/allowlist payloads and redact secrets/contacts; record events in the same transaction as state changes. Define actor attribution under anonymization. | Retention/anonymization policy needs owner approval for duration and attribution strategy. Test mutation denial, transaction atomicity, payload validation, and retention behavior. |
| Atomic lifecycle transitions | **VERIFIED DEFECT** | State columns and event tables exist, but DDL does not guarantee every state change has a matching event/audit entry or that event insertion and state mutation are atomic. | Use a restricted operation boundary/transaction that checks pre-state, actor authority and campus, updates state and inserts event/audit together; reject invalid transitions. Avoid public direct writes. | Technical decision. Verify each transition and forced failure rollback; no silent suspension removal. |
| Sensitive change approval/merge | **VERIFIED DEFECT** | Revision fields include `changed_sensitive_fields`, `base_published_revision_id`, review state and revision kind. Constraints do not prove the declared diff matches actual values, prevent `direct_publication` from changing sensitive data, or produce a coherent merged published snapshot on approval. | Compare submitted sensitive values to a locked/current approved base; allow only approved allowlisted fields; approval must create/publish a merged revision atomically and preserve unrelated/newer non-sensitive values. Rejection leaves published pointer unchanged. | Approved field policy; implementation mechanics are technical. Verify manipulated `changed_sensitive_fields`, stale bases, reject path, and publication output. |
| Concurrent updates | **VERIFIED DEFECT** | Revision numbering/unique indexes and a base pointer do not by themselves prevent two edits from silently winning or sensitive approval overwriting newer direct changes. | Serialize per-profile publication with row lock or optimistic expected revision/version compare-and-swap; return conflict on stale base; recompute/merge against current approved state. | Technical decision. Test simultaneous direct edits, concurrent sensitive approval/edit and retry behavior. |
| Account anonymization/deactivation | **VERIFIED DEFECT** | `app_users` status/closure timestamps/checks represent closed state but do not clear private contacts, deactivate roles, suppress public visibility, scrub historical revision data or coordinate audit preservation. `auth.users` FK is `RESTRICT` in migration/contract but requirements says `CASCADE`. | Define one explicit deactivation/anonymization operation: disable access/revoke assignments, suppress or detach publication, remove/scrub approved private values under approved retention policy, preserve decision/audit history as approved, and prevent login/session reuse. Use `RESTRICT`, not cascading history destruction, unless owner approves otherwise. | Exact fields scrubbed, retention durations, historical PII handling and actor attribution require owner approval. Verify closed accounts cannot authenticate/appear publicly and retained history matches approved policy. |
| Public/private data separation | **PARTIALLY IMPLEMENTED** | Private contact table is separate and public fields are allowlisted in docs. There is no public projection/view/API; no Data API policy/grants. Revisions include fields such as `employment_information` and location references that must not leak. | Create an explicit allowlisted backend response/projection; filter publication state, approved current revision, active campus/account, non-suspended/non-archived profile; never serialize full rows or contact/account/review data. Keep `campus_private` unexposed. | Public access and exact allowlist approved. Verify anonymous response schema and negative assertions for phone/email, account, internal notes, pending data, location. |
| Private contact authorization | **OWNER DECISION REQUIRED** | `teacher_private_contacts` is separate, but no purpose-based access controls, reason requirement, or access audit exists. Allowing arbitrary admin reads would exceed approved purpose. | Deny all contact reads by default until owner defines purpose, eligible roles, necessity/reason capture, audit and disclosure response. Add field-level controls and access audit only after decisions. | Owner must decide purposes/roles/reason/audit. Verify unauthorized access denied and every approved read attributable. |
| Photo storage and delivery | **OWNER DECISION REQUIRED** for policy; storage itself **NOT IMPLEMENTED** | Schema stores an object key only. Database RLS does not govern object retrieval. A public bucket makes any object URL publicly retrievable; private buckets need authorized reads or signed URLs, which complicate anonymous public directory delivery. | Since approved profile photos are public, a bounded public-delivery design is practical: strict MIME/size/dimension validation, non-sensitive UUID object keys, limited authenticated owner upload/replace, no broad listing/overwrite/delete, and only expose the approved object key. Prefer pre-sized uploads to avoid paid transformations. Consider private staging only if the approval/publication process can safely publish atomically. | Owner approval needed for public bucket/original image handling, upload/removal rules and retention. Verify unauthorized writes, public URL only for approved assets, content validation and orphan cleanup. |
| RLS and permission readiness | **NOT IMPLEMENTED** (RLS activation itself statically present) | Lockdown migration has `ENABLE` + `FORCE ROW LEVEL SECURITY` for all 19 tables, but zero policies and zero grants. Thus the draft is deny-by-default/unusable; it does not implement intended public reads or user writes. | Keep fail-closed posture. Only after schema and authorization are frozen, add least-privilege schema/table/function grants and explicit policies; test as real runtime roles. Maintain backend-only access to private schema and no Data API app access. | Policy matrix is approved in principle; individual policy rules and identity propagation security review required. Verify anon/teacher/admin paths, missing identity and cross-campus isolation. |
| Role ownership and membership | **NOT VERIFIED** | Migration creates two LOGIN roles with `NOBYPASSRLS`; no role memberships or grants appear. Source cannot prove actual Supabase role ownership, membership, effective privileges or role collision state. Login roles have no credentials in source. | Provision/verify dedicated runtime roles out-of-band; confirm no ownership of protected tables, no privileged memberships, no `BYPASSRLS`, no `SET ROLE` escalation; secure credentials separately. Do not use service role for routine user requests. | Technical/operator verification required against the project only under separate authorization. Inspect effective privileges/membership before enabling app access. |
| Role/action binding | **VERIFIED DEFECT** | Authorization event FK tuple omits action; event table accepts action labels but cross-reference does not assert a grant points to a grant event or revocation to revoke event. | Bind exact event identity/action/target/role/campus to assignment lifecycle, ideally with an immutable event FK and constrained operation; ensure an active assignment cannot be manufactured via arbitrary runtime DML. | No new business approval; verify wrong-action links and direct insert attempts fail. |
| Migration order and dependency | **VERIFIED DEFECT** | Two versioned, non-idempotent draft migrations exist. Core migration ordering is broken; lockdown depends on all core tables. Supabase/Auth roles/schema must pre-exist and migration execution role needs sufficient privileges. | Repair core dependency order first, reconcile docs/schema, then verify clean local replay in a disposable local environment only after explicit execution authorization. Never rerun a non-idempotent migration manually against an uncertain state. | Execution is outside this investigation and requires separate owner approval. |
| Seed configuration | **NOT A DEFECT (but configuration mismatch)** | `supabase/config.jsonc` seed is enabled and names `./seed.sql`; file is absent. No reset was run, so failure is not proven. Role-catalog rows are inserted by migration; no campus/user seed exists. | Before a future local reset workflow, either add an intentionally safe seed file or disable/configure the seed path through an authorized change. Do not seed users, campus records or legacy data implicitly. | Developer/owner confirmation before local reset; verify CLI configuration and seed list without executing reset. |
| Planning-document conflicts | **VERIFIED DEFECT — documentation** | Requirements inventory and owner amendments are not reconciled with the 19-table draft; `app_users.auth.users` delete action differs (`CASCADE` vs `RESTRICT`); older open questions conflict with later approved decisions; identity prose sometimes implies non-forgeability. | Reconcile requirements, schema review, lifecycle/contract/security decision documents to the current owner-approved decisions and actual draft. Mark open technical mechanisms as OPEN. | Documentation correction needs no new product decision except items specifically listed in §8. |
| Required fields/nullability | **OWNER DECISION REQUIRED** | `full_name` is non-empty; educational qualifications, private phone/email and many profile fields are nullable. Nullable design does not settle whether application or public profile can be approved/published without them. | Preserve private contact non-public. Do not invent mandatory qualification/contact values. Add lifecycle validation appropriate to owner-approved minimums after deciding; avoid schema NOT NULL until requirement is explicit. | Owner approval required for qualifications/contact minimums and whether each is a registration/publication prerequisite. |
| `platform_admin` role | **OWNER DECISION REQUIRED** | The draft seeds `teacher`, `campus_admin`, `platform_admin`; `platform_admin` is globally assignable, but no launch permission model exists and only owner may appoint/revoke campus admins. No policy currently activates it. | Recommended default: omit active assignment/use at initial launch; represent project-owner authority as an out-of-band, tightly controlled operator action. If retained in catalog for future extensibility, make it unassignable and grant no app permission until separately approved. | Owner decision required before role seed/grant/policy freeze. Do not infer broad powers. |
| Performance/indexing | **TECHNICAL DECISION** | Existing indexes cover common FK/history/publication lookups and 1,000 daily users is modest. Published order index is by `updated_at`, while directory search semantics and sort are unspecified; no search-specific index exists. | Keep current modest indexes initially. Define exact search/sort and measure query plans before adding trigram/full-text indexes; avoid N+1 query patterns and paginate. Add FK-side indexes where missing after query review. | No owner approval for ordinary index tuning; owner needed only for product search behavior. Test representative query plans and load at expected peak, not daily average alone. |

### Important findings that were overstated or need qualification

- **RLS lockdown:** `ENABLE`/`FORCE` RLS without policies or grants is not evidence of a bad or bypassed policy design. It is deliberately fail-closed and **not implementation-ready**. No policy behavior is testable yet.
- **Seed file:** a configured but absent `seed.sql` is a local config mismatch. A reset was not run; do not report a confirmed reset error.
- **`platform_admin`:** a globally assignable catalog role is an unresolved governance hazard, but with no policies/grants it is not a demonstrated privilege escalation. Scope/use must be decided before activation.
- **Single campus:** lack of a singleton constraint is not by itself a defect; a one-campus deployment can seed one campus operationally. Whether to enforce a singleton in DDL is a reversible design choice and must not complicate multi-campus-ready keys without need.
- **No policies/grants:** their absence means no working app access, but is not permission to add permissive policies early. They are later implementation work after the identity boundary and authorization rules are reviewed.
- Static review cannot establish migration parse success beyond clear ordering errors, Supabase owner privileges, RLS runtime behavior, storage policies, performance, or remote project configuration.

## 5. Proposed table inventory and relationship findings

The core migration contains **19 tables**, while earlier requirements document older inventories and additional optional concepts. The 19-table draft inventory is:

1. `campuses` — campus scope/reference.
2. `app_users` — one-to-one application record keyed to `auth.users`; no password storage.
3. `app_roles` — controlled role catalog.
4. `admin_role_authorization_events` — owner-authorized admin role decisions.
5. `user_role_assignments` — current/revoked role assignments.
6. `departments` — campus taxonomy.
7. `designations` — campus taxonomy.
8. `subjects` — campus subject catalog.
9. `buildings` — campus location reference.
10. `rooms` — building/campus location reference.
11. `teacher_registration_applications` — teacher onboarding request.
12. `teacher_registration_review_events` — registration decision history.
13. `teacher_profiles` — profile owner, campus and publication/suspension state.
14. `teacher_profile_state_events` — suspend/reinstate/archive history.
15. `teacher_profile_revisions` — versioned profile content and review lifecycle.
16. `teacher_revision_subjects` — revision-to-subject relation.
17. `profile_review_events` — one decision event per submitted revision.
18. `teacher_private_contacts` — private phone/email outside public profile values.
19. `admin_audit_events` — administrative/security audit trail.

Favorites, user feedback/reports, notifications, AI conversations/messages/usage, and analytics/search history appear in older planning material but are not in this migration draft. AI remains deferred. Other optional tables should be added only for a justified, owner-approved feature with retention/privacy and RLS requirements. Do not accidentally include them in the initial schema.

### Relationships and integrity

- `app_users.id` is intended to equal `auth.users.id`; credentials remain exclusively in Supabase Auth. Prefer `RESTRICT` on the FK so Auth deletion cannot cascade away historical attribution; resolve the conflicting requirements document wording.
- Campus-scoped composite keys/FKs are used broadly for department, designation, subject, building/room, profile, revision, and subject joins. Preserve them; they prevent cross-campus references even if service validation fails.
- Teacher registration application/review events connect to teacher user and campus. Ensure the reviewed result profile and revision belong to the same applicant and campus and only follow a successful eligible decision.
- Profile published pointer and revision base/supersession pointers need same-profile FKs, but pointer validity (approved, correct revision kind, currently active) needs operation-level enforcement beyond ordinary FK constraints.
- `teacher_revision_subjects` appropriately models many-to-many subjects, but subject rows must be same-campus and edits must obey draft/submission mutability. Directly changing subjects remains permitted without admin approval once profile is active and owner authorized.
- `teacher_private_contacts` separation is valuable; no public relation/projection should join or serialize it.
- Restrictive FKs preserve audit/review history but complicate hard deletion. Prefer deactivation/anonymization; document which references block deletion and have an owner-approved archival/pseudonymization sequence before exceptional deletion.
- Review identity fields are audit attribution, not a separate reviewer role/account. Initial review authority is the campus administrator, scoped to the profile/application campus.

## 6. Lifecycle trace: 20 required workflows

The following is the intended safe behavior for later implementation. Where the draft cannot currently enforce it, the gap is explicit. State changes and associated event/audit inserts should commit atomically; any failure rolls back the whole operation. Do not interpret this proposed trace as implemented policy.

| # / workflow | Actor and preconditions | Required records / transition | Authorization, audit and failure behavior |
|---|---|---|---|
| 1. Teacher registration | Applicant has Supabase Auth account; verified email required before approval. | Idempotently synchronize `app_users`; create application in pending-verification/pending-review state as defined by final lifecycle contract. No public profile. | FastAPI verifies JWT; never trust request user ID. Duplicate webhook/retry must not duplicate application. Unverified/stale Auth state cannot approve. |
| 2. Email verification | Applicant completes Supabase Auth verification; FastAPI verifies token and obtains current trusted Auth state. | Mark app/application verification from server-verified state; transition to awaiting admin decision. | Never accept client boolean/claim as persisted verification. Define webhook/API synchronization freshness; rollback/no transition on mismatch. Audit application state transition without logging token. |
| 3. Initial registration approval | Campus admin for same campus; application is verified and pending; actor is not applicant. | Atomically record approval, create/activate teacher role/profile, create initial revision and publish it; initial name and qualifications are included in this approval. | Check active campus-admin assignment inside trusted boundary; no self-approval. Record reviewer, timestamps, decision and audit. Any failed insert leaves application pending. |
| 4. Initial name/qualification approval | Same event as #3, not a second publication review. | Initial approved values become the first public revision. | Validate owner-approved required fields once decided. Never publish phone/email. |
| 5. Initial profile publication | Approved registration only; campus/account active; profile not suspended/archived. | Set publication state/pointer to approved initial revision in same transaction. | Public predicate must require published state, current approved revision, active campus/account and no suspension/archive. Explicit projection only. |
| 6. Direct non-sensitive change | Approved active teacher edits own description/photo/designation/department/employment/interests/subjects or other owner-classified non-sensitive fields. | Create a new immutable published revision or safely update designated non-sensitive state; atomically advance current pointer/version. Subjects use validated same-campus links. | No routine admin approval. Check ownership and expected current version. Write audit/history according to approved event policy. Never include private contact. |
| 7. Sensitive change submission | Approved teacher requests Full Name and/or Educational Qualifications change. | Insert immutable pending revision with exact proposed sensitive diff and base published revision; leave public pointer unchanged. | Owner can edit draft only before submission. Submitted content freezes. Reject unsupported/unclassified field keys. Audit submission. |
| 8. Sensitive approval/rejection | Same-campus active campus admin; actor differs from profile owner; revision pending and base/version still valid. | Approval creates merged immutable publication revision and advances pointer; rejection records decision/message, leaves public pointer unchanged. | One terminal decision per submitted revision; reviewer identity is authorized campus admin, not separate reviewer role. Record event/audit atomically; stale base returns conflict. |
| 9. Concurrent edits | Multiple valid writes/approval race for same profile. | Per-profile serialization or expected-version compare-and-swap; only one update wins, later stale request retries against current revision. | Never last-write-wins silently. Each transaction either fully commits current pointer/event/revision or rolls back. Test actual concurrent execution later. |
| 10. Suspension | Same-campus campus admin; active profile; nonblank reason. | Set publication state suspended and insert state/audit event atomically. Public predicate immediately excludes profile; retain approved revision. | No direct teacher action. Approval of pending revision cannot clear suspension. Failure rolls back status and events together. |
| 11. Reinstatement | Same-campus authorized campus admin; profile suspended. | Explicit reinstatement action sets publication state published/unpublished only according to existing approved revision validity; insert separate event/audit. | Never automatic during revision approval. Actor, scope, timestamp and action are auditable. Whether reinstatement reason is mandatory is not owner-approved. |
| 12. Archiving | Same-campus campus admin; reason required. | Set archived and write event/audit; suppress public profile. | Whether archive is terminal or may be restored is **OPEN**; do not implement a reversible transition without approval. |
| 13. Account deactivation | User self-service closure or authorized operator flow, after confirming exact policy. | Mark app account inactive/closed, revoke active role assignments/sessions as supported, prevent new writes, suppress directory eligibility, preserve history. | Audit; avoid Auth deletion cascade. Exact self-service closure transition and reactivation policy need lifecycle reconciliation. |
| 14. Closure/anonymization | Authorized closure process; retention and field treatment approved. | Scrub/pseudonymize allowed identifiers/private contacts and historical PII as approved; retain approval/audit evidence. | Must not leave private contacts publicly or internally readable by unapproved roles. Record who/when/policy; operation should be idempotent. Retention durations remain owner decision. |
| 15. Exceptional deletion | Project owner approval plus legal/operational basis. | Delete only after a documented retention assessment and approved archival/pseudonymization; restrictive FKs may prevent deletion. | No routine cascade through approval/audit history. Produce audit of request and completion while preserving required history. Any event attribution loss must be explicitly accepted. |
| 16. First-admin bootstrap | Owner authenticates out-of-band; target Supabase Auth user exists and is verified; exactly one campus exists/selected. | Single transaction creates app user if needed, campus-admin assignment, bootstrap authorization event and audit; one-time marker makes repeat fail. | No public/admin API bootstrap, no two-person approval requirement. On failure rollback; on uncertain commit inspect state before retry. Recovery path owner-controlled and audited. |
| 17. Additional admin appointment | Project owner only; target user exists, verified, appropriate, not self if policy requires. | Insert assignment and owner authorization/audit event atomically. | Campus administrators cannot appoint. Must not trust `assigned_by` supplied by frontend; no direct runtime grant table writes. |
| 18. Admin revocation | Project owner only; assignment active. | Revoke assignment and append matching owner action/audit; invalidate effective permissions for subsequent requests. | Prevent revoking event mismatch. Define continuity/recovery if last campus admin is revoked; owner decision/runbook needed. |
| 19. Self-review prevention | Applicant/profile owner is also a campus admin and attempts own decision. | No review event or status change may commit. | Enforce in API and database boundary (`actor <> owner`) and test both registration and sensitive revision paths. Error must not reveal internal notes. |
| 20. Private contact access | No read permitted until owner authorizes purposes/roles/access logging. | Initially no records returned to any application role; changes separately authorized. | Deny by default; never expose through public projection, search, export, logs or error. After approval, enforce purpose/scope and audit every read if required. |

### Lifecycle implementation principles

1. Use one authoritative state transition per operation; avoid independent status/event writes.
2. Lock the application/profile row or compare expected revision/version on every publishing decision.
3. Treat submitted/published revisions and review events as immutable history. A draft is mutable only by its owner.
4. A sensitive approval must merge approved fields against the latest current public revision, not blindly replace it with an old snapshot.
5. Rejection/change-request leaves the existing public pointer unchanged. A new submission references/supersedes prior request without editing its event history.
6. Account status, campus status, profile publication state and revision review state are separate predicates; public access checks all of them.
7. Keep transaction-local identity propagation scoped to a transaction and document the residual that arbitrary SQL under shared runtime credentials could potentially forge mutable context. The original guarantee remains **NOT DEMONSTRATED**.

## 7. Security, privacy, and performance findings

### Authorization and RLS

- All 19 tables have static `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` statements in `20261207000200_campusconnect_rls_lockdown.sql`.
- The same migration has no `CREATE POLICY` and no `GRANT` statements. It revokes privileges for listed API/runtime roles. No runtime access path is ready.
- Do not treat `FORCE ROW LEVEL SECURITY` as protection from superusers or `BYPASSRLS`; runtime principals must be non-owner, non-superuser, no bypass, and have no dangerous role memberships.
- Public directory access should be a narrow allowlisted read path (FastAPI or a reviewed projection only), with the exact visibility predicate in §6. Private contacts, revision drafts, internal reviewer notes, audit, account fields and locations stay excluded.
- Teacher writes are limited to own application/profile and draft/request operations; role assignment, approval, suspension/archive and private contact access require explicit authorized backend boundaries.
- Campus-admin checks must use active role assignment plus same-campus equality, current campus/account status, and no-self-review. UI checks are not security controls.
- Initial app-table Data API access remains disabled. Local config excludes `campus_private`; hosted config was not inspected.

### Roles, JWTs, database identity

- SQL declares `campusconnect_runtime` and `campusconnect_directory_reader` with `NOBYPASSRLS`; this is source-level intent only. Their actual ownership, membership, effective grants, passwords and hosted existence are **NOT VERIFIED**.
- `backend/app/core/config.py` does not yet implement JWT verification or DB connectivity. Supabase JWT signature/issuer/audience/expiry/key rotation must be implemented before authenticated operations.
- Use dedicated role credentials and transaction-scoped identity only within an explicit transaction; connection pool must rollback/reset before reuse. This reduces accidental leakage but does not prove resistance to arbitrary SQL or SQL injection under that shared credential.
- Never use service-role/secret credentials for routine user-scoped operations or expose them to the frontend. Any exceptional privileged operation must be narrowly scoped, separately authorized, minimal, logged and tested.

### Sensitive data and directory

- Private email/phone fields are in `teacher_private_contacts`; public revisions contain an explicit public profile field set. This is a good separation, but deny access until purpose and role authorization are decided.
- Never use broad ORM serialization, `SELECT *`, public table grants, or public joins that may surface internal fields.
- Public profile eligibility must test active campus and app user, `publication_state='published'`, current revision approved, and not suspended/archived. Keep account status and public profile state separate.
- Audit JSON may contain PII, contact values, internal notes, JWTs or secrets unless payload allowlists/redaction are designed. Do not log tokens or raw private data.

### Supabase Storage / photo delivery

The schema stores a photo object key but has no storage bucket or policy definition. Supabase documents that downloads from a **public bucket** are available to anyone with the object URL and bypass Storage access controls; write/list operations still require policies. Private buckets require authorized reads or signed URLs. This aligns public approved teacher photos with public delivery but means an accidentally uploaded/unapproved object at a public URL is public.

**Proposed low-cost direction, not owner-approved:** use bounded, pre-sized public photo assets only after the teacher’s photo field is approved for direct publication; use random UUID object names; restrict upload/replace to the authenticated profile owner and active eligible account; validate MIME, byte size and dimensions; prevent listing and arbitrary overwrite/delete; exclude metadata/private originals. Avoid relying on paid image transformation features for launch. Final bucket visibility, upload lifecycle, moderation/removal and retention require owner approval. Official references: [Storage buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [Storage pricing](https://supabase.com/docs/guides/storage/pricing), [Billing](https://supabase.com/docs/guides/platform/billing-on-supabase), [Image transformations](https://supabase.com/docs/guides/storage/serving/image-transformations), and [Bandwidth](https://supabase.com/docs/guides/storage/serving/bandwidth). Pricing/plan details can change; this review did not access the project or billing console.

### Performance for approximately 1,000 daily users

- Existing FK, campus, status, revision-history, audit-time and publication indexes provide a practical starting point. Daily users do not define peak concurrency; measure real request patterns.
- Use pagination, bounded response sizes, batched subject/taxonomy reads, and avoid N+1. Public directory queries should select only allowlisted fields and filter in SQL.
- Decide name/subject/search semantics and sorting before adding indexes. The current published-order index is by campus/update time, not necessarily name search. Add B-tree indexes for equality/sort and a suitable text/trigram index only when query plans justify it.
- Review indexes for FK columns used in joins/deletes, high-write audit table bloat, and redundant partial indexes. Avoid speculative analytics/event tables at launch.
- Validate `EXPLAIN (ANALYZE, BUFFERS)` and representative concurrent traffic only in an authorized disposable/local environment after schema correction; no such checks occurred here.

## 8. Remaining owner decisions and proposed defaults

These are the actual business/privacy questions still open. Defaults below are recommendations, not approvals.

| Question | Why it matters | Proposed default | Approval needed |
|---|---|---|---|
| Private contact purpose, roles, reason and access audit | Email/phone are sensitive and not public. | Deny all app reads until explicitly authorized; if enabled, allow only specific campus-admin purpose, require reason and audit each access. | **Yes** — purpose, role, reason and audit requirement. |
| Retention durations and closure treatment | Application, contact, revision and audit data may contain PII and legal/academic history. | Keep only minimum records needed; anonymize contact/identity values at closure under an approved schedule; preserve non-identifying decision trail. Do not set durations without approval. | **Yes** — durations, exceptions, retained fields, legal hold process. |
| Required qualifications/private phone/private email | Schema currently allows optional values; requiredness affects registration friction and data quality. | Do not require private contact unless a validated operational purpose exists; require qualifications only if owner confirms publication/approval needs them. | **Yes** — field requiredness and whether approval/publication may proceed blank. |
| Photo storage/public delivery and deletion | Public bucket URLs bypass read RLS and may persist in caches. | Public bucket for approved public asset only, with strict upload controls, pre-sized files and deletion/replacement policy. | **Yes** — bucket model, validation, original retention, moderation, cleanup. |
| `platform_admin` at initial launch | Broad global roles create unnecessary privilege and ambiguous authority. | Do not assign/use at launch. Keep project-owner as out-of-band operator; if catalog row remains, set non-assignable and no app policies. | **Yes** before keeping it assignable, granting it permissions or implementing policies. |
| Last-admin revocation and bootstrap recovery | Poor recovery can lock out administration; weak recovery can re-open bootstrap. | Owner-controlled offline recovery, single use, explicit audit; prevent revoking the last admin without replacement/recovery confirmation. | **Yes** — recovery channel and last-admin operational rule. |
| Archive reversibility / reinstatement reason | Archive may be intended terminal; reinstatement is explicitly separate from approval. | Treat archive as terminal unless owner explicitly permits an audited restore; require a recorded reason for reinstatement as a prudent default. | **Yes** for archive restore semantics and mandatory reinstatement reason. |
| Public directory search and profile visibility | Determines query/index design and response model. | Search only approved allowlisted fields; no private contact, location, hidden revision or account metadata. | Search ranking/sort behavior is **OPEN**; privacy boundary already approved. |
| One-campus enforcement mechanism | Operational seed vs DDL constraint affects future expansion. | Seed exactly one active campus through owner-controlled deployment setup; keep campus FKs and avoid a permanent singleton constraint unless needed. | Owner decision if a hard singleton DB constraint is desired; otherwise technical deployment choice. |

## 9. Consolidated remediation plan

The order below is dependency-aware. “Expected files” describe a later authorized implementation prompt; none besides this report should be edited in the current investigation.

| Order / priority | Work item and proposed correction | Expected files (later task) | Dependencies | Verification | Owner approval |
|---|---|---|---|---|---|
| 1 — P0 | Repair forward FK and ensure every FK/candidate key is created after its referenced relation; reconcile delete behavior. | `supabase/migrations/20261207000100_campusconnect_core_schema.sql`; `backend/docs/database-requirements.md`; `backend/docs/database-schema-migration-review.md` | Freeze table inventory and auth schema assumptions. | Static dependency-order scan; authorized clean local migration replay; catalog FK inspection. | No new product decision; implementation authorization required. |
| 2 — P0 | Reconcile owner-approved requirements vs schema draft; resolve `auth.users` `CASCADE`/`RESTRICT`, 14 vs 19 inventory, identity residual language and stale questions. | `backend/docs/database-requirements.md`, `backend/docs/database-implementation-contract.md`, `backend/docs/database-authorization-and-lifecycle-specification.md`, `backend/docs/database-security-architecture-decision.md`, `backend/docs/database-schema-migration-review.md` | Owner decisions enumerated in §3. | Cross-document contradiction scan and table/constraint mapping. | No reopening approved decisions. |
| 3 — P0 | Design secure initial-admin and subsequent role change boundary; action-bound event FKs; prevent self-assignment; leave platform-admin unassignable pending decision. | Core migration draft; authorization/lifecycle spec; implementation contract; later backend admin-operation modules and security tests. | Identity propagation/security review; owner recovery path. | Tests for unauthorized caller, repeated bootstrap, wrong event action, self-grant, campus-admin grant attempt, concurrency and rollback. | Platform-admin, recovery runbook and final operator mechanism need owner approval. |
| 4 — P0 | Define runtime role ownership/grants and schema boundaries; retain non-BYPASSRLS, no table ownership or escalation memberships; keep app Data API closed. | `20261207000200_campusconnect_rls_lockdown.sql`; implementation contract; `supabase/config.jsonc`; deployment runbook. | Role names/credential provisioning; migration executor role confirmed. | Inspect effective role attributes/memberships/ownership/grants in isolated/authorized target; dashboard schema/API checks before access. | No weakening; hosted/dashboard changes require separate owner authorization. |
| 5 — P0 | Implement RLS policy matrix and minimal grants only after identity boundary is reviewed; separate public directory projection from private tables. | Lockdown migration draft; backend repository/service/API code and tests (later phase); security design docs. | Steps 1–4, public schema contract, JWT/transaction identity design. | Anonymous public allowlist tests; teacher own-row tests; campus admin scope; missing/forged identity; no-self-approval; cross-campus denial; privilege escalation. | Policy specifics are technical/security review; no Data API exception without separate approval. |
| 6 — P1 | Enforce state transitions, atomic status/event/audit writes, suspension/reinstatement separation, required reasons and transition checks. | Core migration draft and later focused migration if already applied; lifecycle spec; backend transaction operations/tests. | P0 schema order; role boundary. | State-machine tests including invalid transitions and rollback; pending approval never clears suspension; audit exact actor/time/reason. | Archive reversibility/reinstatement reason need owner decision. |
| 7 — P1 | Enforce immutable revisions and append-only review/audit/state events; correct role/action and lifecycle invariants. | Core migration draft or follow-on migration; lockdown grants/policies; lifecycle spec; tests. | P0 schema and operations boundary. | UPDATE/DELETE denial for submitted/published/review history; draft owner edit only; append events. | Retention and audit payload policy approval. |
| 8 — P1 | Build selective sensitive-field merge plus optimistic concurrency/row locking; keep current approved public data stable during pending/rejected request. | Migration draft; backend profile/revision service; API schemas; tests; lifecycle specification. | Immutable revisions and transition boundary; current-field classification. | Race tests; stale base conflict; changed-field tampering; sensitive/non-sensitive mixed update; public pointer unchanged on rejection. | Sensitive fields already approved; behavior is technical. |
| 9 — P1 | Separate/secure public vs private data: exact projection, private contact default deny, closed/suspended filtering, safe errors/logging. | Backend public response/service tests; eventual database view only if separately approved; RLS; privacy docs. | P0 RLS and profile lifecycle. | Contract tests for exact allowlist; negative tests for email/phone, notes, drafts, account and room/location; contact read denies. | Contact purposes and authorized roles require owner approval. |
| 10 — P1 | Define deactivation/anonymization and restrictive deletion sequence; preserve required audit/approval history. | Lifecycle spec; core/follow-on migration only if necessary; later account service/tests; retention runbook. | Owner retention decisions; audit payload policy. | Closed account excluded from public/authenticated access; anonymization idempotence; FK restriction behavior; retained data review. | Retention, scrub fields, legal hold and deletion exception require owner approval. |
| 11 — P1 | Decide and implement photo object flow; avoid implicit public leakage of unapproved images. | Future `supabase/config.jsonc`/storage policy file or authorized dashboard runbook; backend upload path/API if needed; tests. | Field publication semantics and bucket decision. | Unauthorized write/list/delete denied; approved public image can load; limits/MIME validated; no transformation dependency. | Public delivery, original handling, moderation, retention. |
| 12 — P1 | Verify actual target role/table ownership, default privileges, exposed schemas, Data API settings and migration executor assumptions. | Deployment/runbook docs; only approved Supabase dashboard config if separately authorized. | Before any access enablement. | Dashboard/catalog checklist, evidence captured without secrets, no app schema exposure, no service role frontend. | Hosted project access/config changes need explicit approval. |
| 13 — P2 | Resolve seed config mismatch without introducing user/campus/legacy data. | `supabase/config.jsonc`; optionally a safe minimal `supabase/seed.sql`; local-dev documentation. | Agree local reset behavior. | CLI config validation/read-only config inspection; verify seed list and content. No reset absent approval. | Owner/developer confirmation before reset workflow. |
| 14 — P2 | Finalize search/index choices based on real query contract and ensure FK index coverage. | Core migration draft or follow-on; public query implementation; performance notes. | Public search/sort choices and representative query. | Explain plans and realistic load profile; regression on write overhead. | Product search behavior owner decision if it affects results. |
| 15 — Gate | Security and release-readiness validation; document residual risk acceptance and rollback/restore procedure. | Security test suite, deployment docs, architecture/decision record, migration review. | All prior P0/P1 items. | All §11 tests pass on disposable/approved environment; restore and rollback practiced; no unresolved P0; hosted settings verified. | Owner signs off residual risk and production launch. |

### Suggested execution sequence

1. Obtain decisions in §8; freeze launch role and private-contact behavior.
2. Reconcile documents and table inventory before changing SQL.
3. Repair core migration dependency order and validate the clean draft locally only after approval.
4. Specify role ownership/grants and identity propagation in light of the documented arbitrary-SQL limitation.
5. Implement authorization boundary and lifecycle operation design, then RLS/grants in fail-closed increments.
6. Add security tests before enabling any application route; public reads require exact projection and negative data-leak tests.
7. Implement anonymization/contact/photo policy after owner decisions; verify storage separately from PostgreSQL RLS.
8. Validate configuration/seed behavior and local workflow; inspect hosted settings only under separate explicit authorization.
9. Obtain owner review before Phase 5.5 or any migration application.

## 10. Validation strategy for the later implementation

### Static and schema checks

- Migration dependency ordering and complete references; no duplicate migration/version.
- Fresh local migration replay in a disposable environment only when separately authorized; inspect catalog for exact constraints, indexes, RLS flags, policies, grants, owners and role memberships.
- Verify `campus_private` is not exposed to Supabase Data API and no application-table grants exist for `anon`, `authenticated` or `service_role` unless separately approved.
- Verify all protected tables use RLS and FORCE where appropriate; runtime roles are neither owners nor `BYPASSRLS` and cannot assume privileged roles.
- Verify composite campus FKs, unique active role predicates, profile pointer same-profile constraints, review uniqueness and valid role/event scope.
- Verify no seed contains user/campus/legacy teacher data; if seed remains enabled, target file exists and has explicitly approved contents.

### Required security/lifecycle tests

- Missing, expired, wrong-issuer/audience, bad-signature and stale-revoked JWTs rejected; key rotation supported; secrets/tokens never logged.
- Forged client user/campus/role IDs and identity-context values cannot authorize requests through supported API paths; document that arbitrary SQL remains **NOT DEMONSTRATED**.
- Pooled connection reuse after success, exception, rollback, timeout and cancellation never carries user/campus context into the next transaction.
- Anonymous user sees only current approved allowlisted directory fields and only active/public profiles; cannot see contact, drafts, pending/rejected values, internal notes, audit/account data or locations.
- Teacher A cannot read/change Teacher B’s private rows, application, contacts, draft or profile; cannot submit an admin decision or assign roles.
- Campus admin can review only own campus, cannot review self, cannot appoint/revoke admins, and cannot read contacts until explicitly allowed.
- Cross-campus FK insert, role scope, review, subject, building/room, department and designation attempts fail.
- Bootstrap succeeds once only; unauthorized/repeated/self bootstrap fails; failure is atomic; uncertain outcome recovery does not create duplicate admins.
- Submitted revisions and review/state/audit events cannot be modified or deleted; one decision maximum; valid decision transitions only.
- Pending/rejected sensitive changes leave published pointer/value unchanged; approval merges with current base; concurrent stale writes conflict instead of overwrite; approval does not reinstate suspended profile.
- Deactivated/closed account cannot authenticate, mutate, or appear public; retention/anonymization leaves only owner-approved history.
- Photo object upload, overwrite, enumeration and deletion restrictions; public GET only for intended approved assets; MIME/size bounds; no private original leakage.
- Role escalation, `SET ROLE`, function EXECUTE grants, SECURITY DEFINER ownership/search_path and runtime catalog membership are tested if such functions/roles are introduced.
- Representative directory query plan, pagination, bounded joins and peak-concurrency profile for initial traffic.

No tests were run in this investigation.

## 11. Risks that remain after the proposed remediation

1. **Arbitrary-SQL identity impersonation — NOT DEMONSTRATED.** Mutable transaction context under a shared role is not a cryptographic identity boundary against arbitrary SQL execution. Parameterized queries, narrow database functions, RLS, least privilege and injection prevention reduce exposure but do not establish the absolute guarantee.
2. **Hosted state unknown.** No hosted project was inspected. Actual schema exposure, database role membership, privileges, passwords, JWT configuration, storage settings and migration state remain unknown.
3. **JWT/auth freshness.** Revoked/deactivated tokens and Auth-to-application synchronization may have propagation delay; define freshness and fail-closed behavior.
4. **Storage public URL persistence.** Public objects can be copied/cached. Deleting or replacing a public photo cannot guarantee recall of existing copies.
5. **Human/admin compromise.** A compromised campus-admin account can approve harmful teacher content within scope; owner-controlled admin recovery and MFA/session controls need deployment decisions.
6. **Retention/privacy.** Historical revisions and audit JSON may retain personal data; owner must approve retention and anonymization requirements before production.
7. **Low daily users do not define peak load.** Pool sizing, database tier and search indexes need observed/estimated peak workload; do not over-engineer or assume daily count is concurrency.
8. **Migration execution uncertainty.** Drafts are non-idempotent and target-role privileges unverified. A partial/uncertain application requires catalog inspection and a documented recovery path, not blind rerun.

## 12. Phase 5.5 readiness conditions

Do not start database implementation or claim readiness until:

- The forward FK and all migration dependency ordering defects are corrected in an approved draft.
- The documents agree on table inventory, FK delete behavior, roles, lifecycle and approved decisions.
- Owner decisions in §8 are recorded; `platform_admin` is absent/unassignable or has explicitly approved scope.
- Owner-only first-admin bootstrap and later admin appointment/revocation have an auditable, non-self-service authorization boundary and recovery runbook.
- Submitted revision/event immutability, sensitive merge, concurrency and atomic transitions are designed and tested.
- Public projection is exact allowlist; private contacts are denied until separately approved; photo storage policy is approved.
- Runtime role ownership, grants, memberships, schema exposure and no-BYPASSRLS properties are verified in the intended environment.
- RLS policies and grants are explicitly implemented and tested for anonymous, applicant, teacher and campus-admin paths; app-table Data API access remains disabled unless separately approved.
- JWT verification and transaction/pool identity handling are implemented and tested, with arbitrary-SQL limitation explicitly retained.
- Deactivation/anonymization and retention requirements are approved and operationally verifiable.
- Seed configuration is resolved and contains no user/campus/legacy records unless separately authorized; no legacy Teacher Locator data is used.
- Security tests in §10 pass, recovery/rollback is rehearsed, and owner reviews the residual risk before any hosted change.

**Status:** Phase 5.4 investigation and remediation planning only. Phase 5.5 has not started.

## 13. Work performed and safety confirmation

- Created only `backend/docs/database-phase-5-4-remediation-plan.md`.
- No existing project file was modified by this task; pre-existing `.gitignore` modification and untracked files were preserved.
- No SQL was executed; no migration was applied or deployed.
- No database connection was made; no Supabase project/dashboard was accessed or changed.
- No legacy Teacher Locator data was accessed, inspected, imported, copied, seeded, indexed or reused.
- No packages were installed; no tests or runtime DB checks were run.
- No Git commit or push occurred.
- Phase 5.5 has not started.
- Arbitrary-SQL identity impersonation resistance remains **NOT DEMONSTRATED**.

Stop here for owner review and approval before implementation.
