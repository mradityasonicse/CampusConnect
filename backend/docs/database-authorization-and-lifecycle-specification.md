# CampusConnect Authorization and Account Lifecycle Specification

**Phase:** 5, Step 5.3.2.3 — Finalize Authorization and Account Lifecycle Rules  
**Status:** Product rules marked **APPROVED** below are owner decisions. Database mechanisms marked **PROPOSED** require migration and security review before implementation.  
**Applies to:** Initial single-campus launch.  
**Scope:** Design specification only. No migrations, RLS policies, grants, code, Supabase settings or database changes were made.

## 1. Executive summary

This specification resolves the initial application permission model and proposes explicit registration, profile publication, email-verification, bootstrap, concurrency and account-lifecycle behavior. Supabase Auth remains the credential authority; FastAPI verifies tokens and is the only application API; PostgreSQL RLS remains mandatory. Direct Data API access to application tables stays disabled unless separately approved.

The main technical finding is that profile snapshots and review requests need explicit kinds, immutable published versions, and merge lineage. The local migration drafts have been revised to model initial-registration snapshots, direct-publication snapshots, sensitive-change requests, and merged publication snapshots separately. These remain drafts: database-level transition enforcement and RLS policies are not implemented or verified.

The transaction-local subject context remains mutable by SQL under the shared runtime role. The original arbitrary-SQL impersonation guarantee is **NOT DEMONSTRATED** and is not claimed as satisfied by this specification.

## 2. Owner-approved rules carried forward

- One campus initially; campus ownership and scope are still enforced in the schema and authorization checks.
- Supabase Auth owns credentials; no passwords, password hashes or tokens are copied to application tables.
- FastAPI verifies JWTs and performs application authorization. PostgreSQL RLS and constraints independently restrict protected access.
- Teacher registration requires confirmed email and campus-administrator approval. Teachers cannot approve their own applications.
- After registration approval, teachers can manage/publish profiles without routine whole-profile publication approval.
- Only Full Name and Educational Qualifications (degrees, academic qualifications and certifications) require administrator approval when changed. The previously approved public values stay visible while a change is pending or rejected.
- Other approved profile fields, including subjects taught, publish directly. Unclassified future fields are not automatically non-sensitive.
- Teacher phone numbers and email addresses are never public. Public directory access requires no login and returns only explicitly approved fields from currently eligible profiles.
- Campus administrators decide within their authorized campus; decisions and role changes are auditable. A separate reviewer role is not required.
- First campus administrator creation is one-time and owner-controlled. No user may grant themselves administrator privileges.
- Routine account closure uses deactivation/anonymization; hard deletion is exceptional and controlled. No retention duration is assumed.
- Application-table Data API access remains disabled unless separately approved. Do not use service-role/secret credentials for routine user-scoped requests.
- AI and related infrastructure remain deferred. Legacy Teacher Locator data must never be accessed or reused.

### 2.1 Additional owner-approved decisions incorporated

- **Initial registration:** the one campus-administrator approval covers the applicant's initial Full Name and Educational Qualifications. It creates the teacher entitlement/profile and initial public snapshot atomically; there is no second routine publication review.
- **Dual responsibilities:** one person may be both teacher and campus administrator. The administrator cannot review or decide their own application or profile change.
- **Profile state actions:** authorized campus administrators may suspend or archive profiles. Suspension/archive requires a nonblank reason and an append-only state-history/audit record. Reinstatement remains a separate explicit action.
- **Private contact:** separate teacher phone/email are collected in the private contact table, never copied from Auth email and never public. The complete approved access purposes and resulting role access remain OPEN.
- **Administrator appointment:** only the project owner appoints or revokes additional campus administrators after initial bootstrap. Bootstrap itself is one owner-controlled, atomic, audited, one-time operation; two-person approval is not required.
- **Public field allowlist, exact:** Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. Contact phone/email and room/building/location are excluded.
- **Account closure:** routine closure is anonymization/deactivation while retaining permitted approval and audit history. Exceptional hard deletion requires project-owner approval. Retention periods and the exact erasure treatment for immutable historical snapshots remain OPEN.
- **Residual risk accepted for continuation:** transaction-local identity can be changed after arbitrary SQL execution under the shared runtime role. Owner accepts proceeding with practical controls, but the arbitrary-SQL impersonation guarantee remains **NOT DEMONSTRATED** and unsolved.

## 3. State models

Account, registration, profile publication and individual sensitive-change review are separate state axes. A change in one axis must not implicitly alter another.

### 3.1 Supabase Auth and application account

| State | Meaning | Permitted transition |
|---|---|---|
| `auth_unconfirmed` | Auth identity exists but its current email is not confirmed | Supabase Auth confirmation → `auth_confirmed`; expiry/abandonment is an Auth lifecycle decision |
| `auth_confirmed` | Supabase Auth currently reports a confirmed email | Email change/unconfirmation or owner/admin Auth action can require reverification; application rechecks current Auth state |
| `active` | `app_users.account_status='active'`; account can use permitted CampusConnect routes | Authorized deactivation/suspension action → `suspended` or `closed` |
| `suspended` | Application access denied pending authorized resolution | Explicit authorized reinstatement → `active`, or closure → `closed` |
| `closed` | Deactivated/anonymized application account; no portal access and no public profile | No ordinary user transition. Any reopening requires an explicit authorized recovery procedure |

Auth confirmation is not the same as teacher registration approval. An Auth-confirmed user remains an applicant until the application is approved. A cryptographically valid JWT for a suspended/closed application account does not grant application access.

### 3.2 Teacher registration application

```mermaid
stateDiagram-v2
  [*] --> pending_verification
  pending_verification --> pending_approval: Auth confirms email; server verifies current Auth user
  pending_approval --> approved: authorized campus admin approves; actor is not applicant
  pending_approval --> rejected: authorized campus admin rejects; teacher message required
  rejected --> new_application: applicant resubmits after correcting information
```

- `pending_verification`: no administrator review or teacher-portal access. The applicant may view only own application status and complete Auth verification.
- `pending_approval`: only after FastAPI verifies the current Auth user is the same `sub` and current email confirmation is present. Campus admin can decide for that campus.
- `approved` and `rejected` are terminal for that application row. Reapplication creates a new application linked to the prior application; do not overwrite decision history.
- At most one pending-verification or pending-approval application exists per user at a time.
- A registration approval creates/activates the teacher role and profile entitlement in the same transaction as the review event and audit event. The exact initial profile values are addressed in §4.4.
- Rejection includes teacher-visible feedback; internal reviewer notes remain restricted. No separate reviewer identity/role is needed: the decision actor is the authorized campus administrator.

### 3.3 Profile publication and sensitive review

Profile publication/suspension is separate from change-request review:

| Profile publication state | Meaning | Public? |
|---|---|---:|
| `unpublished` | No initial public snapshot exists | No |
| `published` | Current public version exists and satisfies all visibility predicates | Yes, through allowlisted projection only |
| `suspended` | Administrator has suspended visibility; previous version/history retained | No |
| `archived` | Profile is permanently withdrawn from directory under an authorized action | No |

Sensitive request states:

| State | Meaning | Editable? | Public effect |
|---|---|---:|---|
| `draft` | Owner is preparing an edit | Yes, by owner only | None |
| `pending_review` | Submitted Full Name and/or Educational Qualifications change | No | Current approved public version remains unchanged |
| `approved` | Campus administrator approved the requested sensitive field change | No | A new merged public version is created atomically; profile state remains unchanged |
| `rejected` | Requested sensitive change was declined | No | Existing public values remain unchanged |
| `changes_requested` | Admin asks for correction; this submitted item remains immutable | No | Existing public values remain unchanged; resubmission is a new draft/request |
| `not_required` | Immutable version produced by direct publication of non-sensitive edits | No | May become the current public version immediately if other profile predicates pass |

`not_required` is the draft-schema disposition for direct teacher publication; it must never be described as administrator-approved. The migration includes this state, but its transition and RLS enforcement still require review and tests before access is opened.

### 3.4 Profile lifecycle transitions

| Current condition | Actor/action | Result | Required guard / audit |
|---|---|---|---|
| Verified pending-approval application; no profile | Authorized campus administrator approves registration and its initial Full Name/Qualifications | In one transaction create teacher entitlement, profile, initial `registration_initial` public snapshot, pointer, review event and audit; publish if campus/account are active | Actor is campus-authorized and not applicant; no second routine publication review |
| Published profile; non-sensitive edit | Teacher submits direct edit | New immutable public version becomes current atomically | Owner identity, active account, expected version; audit/publication event recommended |
| Published profile; sensitive edit | Teacher saves draft then submits | Sensitive request becomes immutable `pending_review`; current pointer stays unchanged | Only approved sensitive fields; owner; no competing active sensitive request; base-version recorded |
| Pending sensitive request | Campus admin approves | Append decision; create/point to merged version using latest non-sensitive fields and approved sensitive values | Authorized same-campus actor, not owner; expected field versions; audit; profile not suspended/archived |
| Pending sensitive request | Campus admin rejects | Append decision with teacher message; request terminal | Authorized same-campus actor, not owner; current public pointer unchanged |
| Pending sensitive request | Admin requests changes | Append decision with teacher message; request terminal | Same authorization; owner later creates a new successor request |
| Published profile | Authorized admin suspends | Publication state becomes `suspended`; keep prior version and history | Reason, actor/campus, audit; never implicit from revision decision |
| Suspended profile | Authorized admin reinstates | Return to `published` only if an eligible current approved version exists; otherwise `unpublished` | Explicit action, same-campus authority, reason and audit; never tied automatically to approval |
| Any retained profile | Authorized admin archives | `archived`; public projection suppresses it | Explicit action and audit; preserve history |

Terminal submitted requests and public versions are immutable. A rejected/changes-requested request is never reopened or edited; a teacher creates a new request linked to it. Revisions must have a unique request ID and an idempotency key or equivalent request-level duplicate protection so retries cannot create duplicate decisions.

## 4. Field-level publication rules

| Field/category | Initial classification | Update behavior | Public response |
|---|---|---|---|
| Full Name | **APPROVED sensitive** | Initial value is covered by registration approval. Subsequent changes require campus-admin approval. | Current public snapshot only |
| Educational Qualifications, degrees, academic qualifications, certifications | **APPROVED sensitive** | Initial value is covered by registration approval. Subsequent changes require campus-admin approval. | Current public snapshot only; pending candidate hidden |
| Designation | **APPROVED non-sensitive and public** | Teacher update publishes directly; canonical designation must be active and same-campus | Included in exact allowlist |
| Department | **APPROVED non-sensitive and public** | Direct publication; valid same-campus department required | Included in exact allowlist |
| Employment information | **APPROVED non-sensitive** | Direct publication only for supported fields; do not add unclassified subfields | Excluded from exact public allowlist |
| Subjects taught | **APPROVED non-sensitive** | Add/edit/remove directly; valid active same-campus subjects; no admin review queue | Current version's canonical subject names only |
| Biography/profile description | **APPROVED non-sensitive and public** | Direct publication after length/content validation | Included in exact allowlist |
| Profile photograph | **APPROVED non-sensitive and public** | Upload privately; publish only the eligible owner's selected asset after MIME, size and dimension validation | Private staging is required; storage policy, bucket provisioning and orphan cleanup remain implementation OPEN; no bucket is created here |
| Teaching interests | **APPROVED non-sensitive** | Direct publication | Excluded from exact public allowlist |
| Teacher email and phone | Private contact data; never public | Separate private contact handling; no automatic copy from Auth email. Access only to owner and restricted admin workflow if purpose-approved | **Never included** |
| Room/building details | Not public | Store campus-consistently; access purpose requires separate authorization | Exclude room, building and location from public output |
| Any unclassified field | **OPEN** | Do not add to editable/publishable fields until classified | Excluded by default |

### 4.1 Public visibility predicate

Public directory access requires no login. A row is returned only if all are true at query time:

1. `teacher_profiles.publication_state = 'published'`.
2. The current version pointer refers to a same-profile version whose publication disposition is approved or explicitly `not_required` under the finalized design.
3. The campus and application account are active.
4. The account has approved teacher entitlement and email verification remains valid under the synchronization policy.
5. The profile is not suspended or archived.
6. The response contains only a fixed field allowlist.

Do not use a revision's existence or a pending request as proof of public visibility. Exclude teacher contact values, Auth identifiers, account state, drafts, candidate values, pending/rejected content, teacher messages, internal notes, application/review/audit data. Rate-limit public browsing and avoid logging search text if it can contain personal data.

### 4.2 Direct publication of non-sensitive changes (PROPOSED implementation contract)

To preserve the prior approved public version and immutable history while allowing ordinary edits immediately:

1. The API submits a validated change set. It separates allowed non-sensitive fields from sensitive fields before persistence.
2. A non-sensitive-only edit creates a new immutable public version and updates the current pointer in one transaction. It does not create a `pending_review` item and does not require an administrator decision.
3. A request containing both types is split: non-sensitive values may be published directly; Full Name/Qualifications values go into a separate pending request. The API response reports both outcomes. No pending sensitive value enters the current version.
4. Subjects are direct-published using canonical same-campus subject IDs; submitted historical subject links remain immutable after their version is published.
5. Each direct publication records actor, time, version, changed field names and request correlation in audit/history without storing unnecessary private before/after values.

The revised draft uses revision kinds for immutable public snapshots, direct-publication snapshots, sensitive change requests and merged approval snapshots. It stores a base version and changed-sensitive-field allowlist; database-level transition and merge enforcement remains required.

### 4.3 Concurrency and no lost updates (PROPOSED)

- Add a monotonically increasing profile/public-version number. Each direct edit carries the version it read (optimistic `If-Match`/expected-version contract).
- In one transaction, lock the profile anchor, verify expected version, validate owner/current account/campus, create immutable next version and advance pointer. If the expected version is stale, return a conflict and require reload/reapply; do not silently overwrite.
- A pending sensitive request stores its base version and only the sensitive fields being proposed. Non-sensitive direct updates remain allowed while it is pending and publish as new versions.
- On approval, lock the profile and compare the pending request's base sensitive values/version with the current version. Merge only the requested sensitive fields onto the latest public version, retaining intervening non-sensitive changes. Never replace the entire public snapshot with an older pending snapshot.
- If one of the same sensitive fields has changed since the request's base, do not auto-approve or overwrite. Close as `changes_requested` (or a separately defined conflict outcome) and require a new teacher request against current values.
- Approval event, generated merged version, profile pointer update and audit event are one atomic transaction. Rejection leaves the current pointer untouched.
- Use row locks plus compare-and-swap/version checks. Uniqueness of one active sensitive request per profile prevents duplicate concurrent submissions; retries use idempotency keys.

The precise schema representation of base version, changed fields, and generated merged version needs a migration design review. The existing single-active-revision partial index is not sufficient by itself to define merge behavior.

### 4.4 Registration approval and initial public profile values (APPROVED)

Registration approval is explicitly approved to cover the initial Full Name and Educational Qualifications supplied with the application. In one atomic operation, the authorized campus administrator approves the application and those initial values, creates the teacher entitlement/profile and initial public snapshot, and appends review/audit history. This is not a second publication approval. Subsequent changes to either sensitive field require a separate approval.

## 5. Email verification and account synchronization

### 5.1 Authority and data stored

- Supabase Auth is the source of truth for whether the current email is confirmed and for credential/account state.
- `app_users.id` equals `auth.users.id`. The application database stores no password, token, or Auth email copy.
- A verification timestamp in a registration/application row is a server-observed synchronization marker only; it is not the authority and cannot be set by a client. Do not use `user_metadata`, a URL query flag, or an unverified JWT claim as proof.
- Supabase Auth's user object includes `email_confirmed_at`; its user-management docs distinguish this from user-editable application profile values. FastAPI can retrieve the authenticated user's current Auth object with the user's access token. Confirm the response semantics/version during implementation. [Supabase users](https://supabase.com/docs/guides/auth/users), [Python `get_user`](https://supabase.com/docs/reference/python/auth-getuser)

### 5.2 Proposed synchronization sequence

1. Auth signup creates credentials. FastAPI idempotently creates the minimal `app_users` shell and registration row; the row remains `pending_verification`.
2. Supabase Auth sends confirmation using its configured email provider. Do not enable `pending_approval` based on a browser redirect alone.
3. When the user returns with a token, FastAPI verifies its JWT, then retrieves the current Auth user using that same access token through the Auth user endpoint. Require returned user ID to equal verified `sub` and current `email_confirmed_at` to be non-null.
4. In a transaction, update the server-maintained verification snapshot and move only that user's application to `pending_approval`. Make synchronization idempotent and monotonic only when consistent with current Auth state; on stale state, revert to/retain `pending_verification` and deny approval eligibility.
5. Before campus-admin registration approval, FastAPI rechecks current Auth email confirmation for the target applicant (or uses a documented event/sync contract whose authenticity and freshness have been proven). If Auth cannot be reached or the state is ambiguous, fail closed and keep the application pending.
6. FastAPI never uses the Supabase service-role key for routine user verification. Auth verification uses the user's token. Admin-only Auth management, if ever needed, is a separate privileged operation subject to explicit approval.

### 5.3 Unverified, changed-email, deactivated and deleted Auth users

- Unverified user: may view only own safe registration status and complete verification; cannot enter teacher portal, submit a review-ready application or appear publicly.
- Email address changed or confirmation removed/pending: invalidate the application verification snapshot until current Auth state is confirmed again. Do not disclose old/new email through public APIs.
- CampusConnect deactivation: atomically set application account `closed`/deactivated, remove profile from public visibility, revoke application role assignments as designed, and append audit event. All protected FastAPI routes and RLS checks deny access even if a JWT remains cryptographically valid. Existing JWTs can persist to `exp`; token revocation latency is an OPEN operational limit.
- Auth user deletion: routine deletion is not allowed. `ON DELETE RESTRICT` is retained where approved history depends on `app_users`. A hard-delete request follows the exceptional process and retention/legal review; never cascade-delete review or audit history to force deletion.
- Auth/DB partial failure: do not grant teacher role or expose profile until both current Auth confirmation and database application state are consistent. Provide idempotent reconciliation and a safe retry path; no client can self-write the verification marker.

## 6. First-administrator bootstrap

### Proposed one-time process

1. The project owner authorizes one named target Auth user and one named campus. The target must already exist in Supabase Auth; FastAPI/owner verifies its current email confirmation and UUID.
2. A designated owner-controlled operator uses an out-of-band privileged administration channel protected by the owner's account controls (MFA if enabled). There is no public endpoint, signup flag, client-supplied role field, reusable bootstrap token, or service-role request path exposed to ordinary users.
3. In a single controlled transaction, provision the `app_users` row if necessary, assign `campus_admin` for the selected campus, create a bootstrap/audit record, and mark the one-time bootstrap as consumed. Database uniqueness/one-time state prevents a second first-admin run.
4. Record operator identity/reference, target Auth UUID, campus, timestamp, reason, outcome and correlation ID. Never store a password, access token, service key or raw credential in audit data. External Supabase operator audit records supplement the application audit row; do not invent an application user as the bootstrap actor.
5. After commit, disable the bootstrap mechanism and verify it cannot be run again. Subsequent administrator appointment/revocation uses an explicit owner-authorized administrative process; no teacher or administrator can self-assign.

### Failure and recovery

- Before commit: transaction rollback leaves neither an admin assignment nor a consumed bootstrap marker. The owner reviews the failure and may authorize a retry; each attempt is recorded in the external operator audit channel where available.
- After commit but before confirmation: do not rerun first-admin bootstrap. Verify the existing assignment via owner-controlled read-only inspection. If the target is wrong or access is lost, treat recovery as a separately authorized break-glass operation with a new reason and audit trail.
- Bootstrap state and audit record must be atomic with the assignment. The revised draft has a one-time owner authorization record and supports owner-authorized campus-admin assignments structurally, but action-bound assignment/revocation, owner-only write enforcement and failure recovery are not implemented; no policy/grant may expose these records.
- Do not weaken the no-self-assignment rule globally to solve bootstrap. The one-time owner-controlled operation is the only exception and must be separately distinguishable/audited.

Two-person approval is not required (**APPROVED**). The owner-controlled operator channel, identity reference, owner-only operation and recovery procedure remain technical implementation details to resolve securely; no executable bootstrap credential or mechanism is contained here.

## 7. Authorization matrix

The following matrix specifies initial product permissions. “Own” always means the subject from a FastAPI-verified JWT and database transaction context, not a request-provided UUID. Campus admin permissions are restricted to the single authorized campus; the campus ID never grants authority by itself.

| Entity/action | Anonymous visitor | Unverified applicant | Verified applicant (not approved) | Approved teacher | Deactivated user | Campus administrator |
|---|---|---|---|---|---|---|
| Supabase Auth credentials/session | No account required for public read | Own Auth confirmation/sign-in flow only | Own Auth account/session | Own Auth account/session | No CampusConnect access; Auth token may still exist but is not sufficient | Own Auth account/session |
| `app_users` | No access | Read own safe status only; no role/status write | Read own safe status; no role/status write | Read/update explicitly permitted own display fields; no status/role write | No application read/write | Minimum account metadata needed for authorized campus duties; no credential/Auth email exposure |
| Teacher registration applications | No access | Create/read own pending-verification application; cannot set verified/approved | Read/update allowed own application before submit; submit once verified; cannot decide | Read own historical application; no edits to terminal decisions | No access | Read and approve/reject pending verified applications for own campus; cannot act on own application; append decision/audit |
| Registration review events | No access | No access | Read own teacher-visible decision message only; no internal notes | Read own teacher-visible messages only; no internal notes | No access | Read/write decision only through authorized transition; internal notes restricted; append-only |
| Role catalog/assignments | No access | No enumeration or write | No role assignment/write | Read own effective role only if needed; no role write | No access | Read assignments needed for own-campus authorization; may not self-grant admin; only the project owner may appoint/revoke additional campus admins; exact safe mechanism remains an implementation prerequisite |
| `teacher_profiles` | No base-table access | No profile creation before registration approval | No teacher portal/profile publication before approval | Own profile only; no direct publication/suspension pointer/status write | No access; profile hidden publicly | Read profiles in own campus for administration; suspend/archive with reason and audit; reinstatement separately; no impersonated teacher edit |
| Public directory/projection | Browse/search eligible allowlisted profiles without login | Same public projection | Same public projection | Same public projection plus own authenticated management paths | Public listing omits deactivated/ineligible account's profile | Same public projection |
| Profile versions / revisions | No access to revisions or candidates | No profile revisions | No portal revisions until approved | Own draft editable; submitted sensitive request immutable; direct non-sensitive changes can publish immediately; no own review decision | No access | Read pending review data in own campus; approve/reject/request changes for other users only; cannot edit teacher content as teacher |
| Revision subjects | Read only through public projection when current | No direct access | No direct access | Manage own subject associations directly for active profile; only active same-campus subjects; submitted history immutable | No access | Read for review; taxonomy maintenance separate; no routine rewriting teacher subject choices |
| Private contacts | Never public; no contact endpoint | No access until purposes and permissions are defined | No access until purposes and permissions are defined | No access until purposes and permissions are defined | No access | No access until owner-approved purposes and permissions are defined; then minimum necessary and audited; never public |
| Campus/taxonomy/location | Approved public catalog/location fields only; no room by default | Same public read-only catalog | Same | Same; cannot edit canonical taxonomy | Public safe catalog only | Read/manage authorized campus catalog if permitted; room visibility policy remains closed |
| Profile review events | No access | No access | Own teacher message only after decision | Own teacher message only; never `internal_notes` | No access | Campus-scoped review history; internal notes restricted to authorized admins; append-only |
| `admin_audit_events` | No access | No access | No access | No access | No access | Read only authorized same-campus records; no update/delete; global/bootstrap audit read path remains owner-only/open |
| Role grants/revocations | No | No | No | No | No | Cannot grant self administrator; only designated owner-controlled process or later explicitly authorized role manager; every change audited |
| Deactivation/suspension/reinstatement | No | No | No | Can request closure; cannot reactivate/unsuspend self via profile edit | Cannot access; no self-reactivation | Deactivate accounts/suspend/reinstate profiles only if expressly authorized; separate actions, campus-scoped and audited |
| Optional features (favorites, reports, notifications, analytics, AI) | No extra scope beyond public directory | Deferred unless approved | Deferred unless approved | Deferred unless approved | No access | No permissions presumed; AI remains deferred |

### 7.1 Role caveats

- A public visitor is not an authenticated student. Student accounts and roles remain deferred.
- Teacher applicant status is independent of the Auth user role; a verified applicant still lacks teacher-portal permissions before campus approval.
- Campus administrator authority does not let an admin approve their own profile/application. A platform-admin role alone does not confer campus review authority.
- Campus administrators may suspend or archive a profile with a required reason and auditable history (**APPROVED**). Reinstatement is separate and explicit. Enforcement details remain an implementation prerequisite.
- A person may hold both teacher and campus-admin responsibilities (**APPROVED**). An administrator may never review/approve their own application or profile change; implementation must check actor identity against the applicant/profile owner.

## 8. Database identity, campus scope and privileged handling

### FastAPI identity contract

- FastAPI verifies JWT signature with approved algorithm/JWKS plus issuer, audience, expiry, not-before when present and UUID `sub`.
- It passes only the verified subject in transaction-local `request.jwt.claims` for RLS to resolve through `auth.uid()`. It does not copy user metadata or client-supplied campus/role/approval fields into authorization context.
- Policies resolve current `app_users` state and active role/campus assignment from protected rows. Role claims are not the source of truth.
- A missing subject denies user-scoped operations. Anonymous directory queries use a separate read-only path with no user identity context.

### Transaction invariants

1. Verify token before opening transaction.
2. Begin explicit transaction; bind minimal verified identity via parameterized transaction-local setting before protected SQL.
3. Use one checked-out connection exclusively for the transaction.
4. Execute only repository-generated parameterized SQL; no raw SQL or caller-selected identifiers.
5. Atomically perform validation, mutation, review/audit writes and pointer updates.
6. Commit on full success. Roll back on denial, error, cancellation, timeout or failure; discard connection if state is uncertain.
7. Return no connection with open transaction/session identity. Retry starts a new transaction and context from scratch.

### Campus isolation

Every teacher application/profile/revision/contact and taxonomy relation uses a campus key. Composite FKs enforce same-campus relationships for profile/application, profile/revision, revision/department/designation/room, and revision-subject/subject. RLS verifies active campus-admin assignment and target campus on every decision. Even with one campus, this prevents malformed data and unsafe assumptions in future expansion.

### Actions requiring trusted backend/database boundary

Auth-to-app synchronization; verified registration submission; role assignment/revocation; registration approval/rejection; sensitive-change approval/rejection; public version pointer advancement; suspension/reinstatement/archive; account deactivation/anonymization; audit insertion; and one-time bootstrap. These are not direct user table edits. They must use narrow FastAPI routes plus database constraints/policies and reviewed atomic operations. None may use routine service-role credentials. First-admin bootstrap uses separate owner-controlled out-of-band handling.

### Arbitrary SQL limitation

The runtime role can set a transaction-local GUC. An attacker with arbitrary SQL under that shared role could potentially replace the asserted `sub` and query another user's RLS-authorized rows. RLS, connection-local scope, and JWT verification at FastAPI do not cryptographically prevent that post-compromise action. The absolute arbitrary-SQL guarantee remains **NOT DEMONSTRATED**. Continue least privilege, safe query construction, function restrictions and adversarial testing; report this as residual risk, not a test pass.

## 9. Audit and account lifecycle

### Events that must be recorded

- Teacher registration submitted, verification accepted/invalidated, admin approved/rejected, and resubmitted application.
- Direct publication version created and current version pointer changed; sensitive request submitted, approved, rejected or changes requested.
- Campus-admin role granted/revoked, bootstrap success/failure/recovery; campus/taxonomy change by privileged actor.
- Profile suspended, reinstated or archived; account suspended/deactivated/anonymized; exceptional hard-delete request and execution.
- Any administrative access to private contact details, if the product chooses to permit it.

Audit events record actor (or explicitly external owner-operator reference for bootstrap), target, campus, action, timestamp, request/correlation ID and reason. Prefer changed-field names and version/revision IDs over full before/after JSON. Never record passwords, tokens, service keys, Auth emails/phone numbers, internal credentials, or unnecessary sensitive profile values. Review decisions retain teacher-visible `teacher_message` separately from restricted `internal_notes`.

### Audit visibility and immutability

- Anonymous users, applicants, approved teachers and deactivated users cannot read audit records.
- Campus administrators may read only the minimum audit history for their authorized campus; they cannot update/delete it.
- Bootstrap/global/system events have no current application role authorized to browse them. Keep them in the owner-controlled operator audit channel until an owner approves an auditor/global-audit permission model.
- Application roles cannot update/delete review events or audit events. Append-only behavior requires explicit grants and database enforcement; the current lockdown migrations have no policies/grants and are not yet implementing event-write paths.

### Deactivation, deletion, retention

- Applicant/teacher/admin deactivation disables app access in the database and FastAPI, withdraws public profile visibility, and revokes application permissions. A remaining JWT is not sufficient for access.
- Reinstatement of a closed account is not self-service; requires an explicit approved recovery path. Profile suspension/reinstatement is separate from account status.
- The FK to `auth.users` is restrictive to preserve app history. Hard Auth-user deletion may fail until approved dependency handling is completed. Do not cascade-delete application history as a convenience.
- Retention durations, anonymization fields, audit/revision retention, legal hold, backup retention and exceptional deletion criteria remain **OPEN**. No duration or purge schedule is set in this specification.

## 10. RLS policy design checklist for later work

Before creating any policy or grant, verify each checklist item against every table and view:

### Identity and default denial

- [ ] `campus_private` remains outside Data API exposed schemas and API roles have no schema/table/function grants.
- [ ] Every protected table has RLS enabled and forced; no runtime role is superuser, owner or `BYPASSRLS`.
- [ ] Missing/malformed `sub`, inactive app account, unverified applicant and revoked role all fail closed.
- [ ] No policy trusts a request body ID, campus ID, user-editable metadata or stale role claim.
- [ ] Exact custom runtime roles and grants are checked in the target PostgreSQL version; no `SET ROLE` path reaches owner/bypass/service role.

### Ownership and campus scope

- [ ] Teacher/application owner compares to `auth.uid()` from verified transaction context.
- [ ] Applicants see only their own application/status; no teacher portal access until email verified and registration approved.
- [ ] Campus admin reads/decisions require active campus role and matching target campus.
- [ ] No self-approval for registration or sensitive profile changes; test through direct SQL as runtime role.
- [ ] No self-assignment, role escalation, cross-campus references, or unscoped platform-admin approval.
- [ ] Profile/role state fields cannot be changed directly outside the trusted transition boundary.

### Publication and privacy

- [ ] Public visitor receives only an allowlisted projection and only if every active/publication predicate is true.
- [ ] Phone/email, auth identifiers, app account data, room, drafts, pending/rejected candidate values, `teacher_message`, `internal_notes`, audit data and registration details are absent from public results/errors/search.
- [ ] Sensitive pending/rejected changes preserve the prior public version; non-sensitive direct updates publish immediately without admin review.
- [ ] Concurrent direct updates and sensitive approvals use version/lock checks; no stale snapshot can overwrite newer values.
- [ ] Subject writes verify active subject IDs in the same campus and are immutable once published/submitted as required.

### Review, audit and functions

- [ ] Review decisions and role changes are atomic with append-only review/audit events.
- [ ] Teacher sees `teacher_message` only for their own decision; internal notes are admin-only and never teacher/public projected.
- [ ] Audit rows are immutable for runtime actors; same-campus visibility only; bootstrap/global audit is owner-only until decided.
- [ ] No unreviewed `SECURITY DEFINER`; where one is unavoidable, validate owner rights, `search_path`, schema qualification, `PUBLIC EXECUTE`, input validation, RLS interaction and adversarial behavior.
- [ ] Default privileges for tables, sequences and functions are restrictive; no app table is inadvertently exposed by Supabase Data API.
- [ ] Role grants and RLS are tested using the exact runtime roles and real policy execution path, not `postgres`/service role.

### Pool, account lifecycle and adversarial testing

- [ ] Context is set transaction-locally after JWT validation and before protected queries; rollback/cancellation closes the transaction before pool return.
- [ ] Test alternating user identities and anonymous requests on reused connections after success/error/rollback/timeout/cancellation.
- [ ] Test forged identity settings and record the arbitrary-SQL guarantee as NOT DEMONSTRATED if the shared role can change them.
- [ ] Test stale verification, changed email, unverified Auth user, closed account and revoked administrator with already-issued JWTs.
- [ ] Test one-time bootstrap repeat denial, failed transaction rollback, wrong target, recovery process and audit attribution.
- [ ] Test public response snapshots against contact/email leakage and rejection/pending state leakage.
- [ ] Test FK restrictions and deletion/anonymization behavior without purging preserved review/audit history.

## 11. Decisions and assumptions still requiring owner/technical resolution

The product decisions in the amendment at §15 are APPROVED and are not repeated here as open questions.

### Remaining owner decisions

1. **Private contact access:** Define explicitly approved collection purposes and the exact teacher/admin access matrix. Until approved, deny access beyond any specifically approved self-service path (none is assumed here).
2. **Retention and exceptional deletion:** Set retention periods and approve the exceptional hard-deletion criteria/process, backups/restore treatment, and lawful retention constraints. Do not invent durations.
3. **Initial qualification requiredness:** Decide whether an applicant may submit an empty/null initial Educational Qualifications value; registration approval covers the value submitted.
4. **Contact-field requiredness and closure erasure:** Decide whether separate contact phone/email are optional and precisely when to erase them during account closure.
5. **Photo handling:** Approve storage location, public object-delivery/access method, validation/moderation, replacement and deletion process. The field is public allowlisted; the mechanism is not.
6. **Field presentation:** Confirm display formatting/length/ordering for public qualifications and any photo metadata requirements. The exact field allowlist itself is already approved.

### Remaining technical/security decisions

- Implement immutable state-transition enforcement for submitted requests, published snapshots, append-only review/state/audit events, and revision supersession.
- Implement one atomic registration decision including initial values, teacher role/profile, initial public snapshot, decision event and audit record.
- Bind owner authorization event action (bootstrap/appoint/revoke) to the corresponding role assignment and define a secure owner-only write path, operator attribution, and atomic failure/recovery process. Owner authority, one-time bootstrap and no dual-person requirement are approved; mechanism details remain open.
- Enforce campus-admin authorization and no-self-review at the trusted database write boundary; test same-campus and cross-campus cases, including a teacher who is also an admin.
- Define stale-field conflict handling, idempotency, and atomic locking/version checks for concurrent direct edits and sensitive approval merges.
- Define idempotent `app_users` provisioning and fresh Auth email-confirmation synchronization, email-change invalidation, retry and Auth outage behavior.
- Define RLS helper strategy, restricted directory projection/read grants (when separately authorized), role credentials, pool mode, revocation window, timestamp maintenance, and measured capacity.
- Reconcile immutable identifying historical snapshots with account anonymization and approved retention; restrictive FKs mean Auth-user hard deletion cannot cascade through retained history.
- The owner accepts proceeding with practical controls; the original arbitrary-SQL identity impersonation guarantee remains **NOT DEMONSTRATED**. Do not report it as solved or passed.

## 12. Relationship to the current migration drafts

The two local migration drafts have been updated and remain fail-closed. They provide campus-scoped tables, constraints, indexes, registration records, private contact separation, owner authorization events, reason-bearing profile state history, role shells, and forced RLS. They are not sufficient to implement this specification yet:

- The revised draft models direct publication and sensitive requests distinctly, but does not yet enforce immutable transitions, merge correctness, or authorization at the database boundary.
- The current public pointer FK ensures same-profile relation but cannot ensure current version is public-ready or correctly merged.
- No RLS policies, runtime grants, audit write path, role-assignment path, transition triggers/functions, or public projection exist.
- Bootstrap and owner role-authorization event structures now exist, but their owner-only write boundary and action-to-role binding are not implemented.
- `teacher_registration_applications.email_verified_at` is only a field; no trusted synchronization mechanism is implemented.

The migration drafts remain unexecuted. Do not add RLS policies or runtime grants until the remaining technical blockers and tests are complete.

## 13. Security risks and mitigations

| Risk | Mitigation | Residual / status |
|---|---|---|
| Forged/stale email verification marker | FastAPI validates JWT, fetches current Auth user, matches `id=sub`, checks current `email_confirmed_at`; clients cannot write marker | Auth outage and state-change race require a defined fail-closed retry/revocation window |
| Teacher self-approval | Compare verified actor with applicant/profile owner in FastAPI and DB transition boundary; test alternate paths | GUC can be replaced under arbitrary SQL; absolute guarantee remains **NOT DEMONSTRATED** |
| Self-assigned admin role | No client write; dedicated role operation; `assigned_by<>user_id`; owner-controlled one-time bootstrap state | Bootstrap attribution/recovery design not represented in migration yet |
| Cross-campus data access | Composite campus FKs, role scope rows and active campus-admin RLS checks | Runtime RLS policies are not drafted or tested |
| Old public snapshot overwritten by sensitive approval | Immutable versions; lock and merge only the approved sensitive field patch into latest version; conflict on stale sensitive base | Current draft does not encode this; requires schema revision |
| Private contact leakage | Separate table, no public grants/projection, column-minimized APIs/logs | Collection and exact admin purpose remain OPEN |
| Public directory scraping | Allowlisted fields, bounded pagination, rate limits and monitoring | Public approved data can be copied; thresholds remain OPEN |
| Stolen but valid JWT | TLS, expiry, no token logging, current account/role checks for sensitive writes | Stateless JWT may remain valid to expiry; define revocation bound |
| Audit tampering or overexposure | Append-only events, restricted same-campus reads, no client update/delete, minimize payload | No audit policies or retention period yet |
| Shared DB role compromise | Parameterized SQL, no raw query interfaces, least privilege, no dangerous functions, logging/response controls | Arbitrary SQL may alter transaction-local `sub`; guarantee **NOT DEMONSTRATED** |

## 14. Source and reference notes

Project documents read:

- `backend/docs/database-implementation-contract.md`
- `backend/docs/database-schema-migration-review.md`
- `backend/docs/database-security-architecture-decision.md`
- `backend/docs/database-requirements.md`
- `backend/docs/database-security-governance-decisions.md`
- `backend/docs/database-identity-and-rls-security-design.md`
- `backend/docs/database-implementation-readiness.md`
- `backend/docs/database-supabase-data-api-architecture-review.md`
- `backend/docs/database-complete-security-architecture-research.md`
- `backend/docs/database-identity-mechanism-deep-review.md`
- `backend/docs/database-strong-identity-final-decision-framework.md`
- `backend/docs/database-strong-identity-boundary-architecture-review.md`
- `backend/docs/database-strong-identity-boundary-comparative-research.md`
- `backend/docs/database-strong-identity-boundary-verification-addendum.md`
- `backend/docs/supabase-strong-identity-support-inquiry.md`
- `backend/docs/api-standards.md`
- Both draft files under `supabase/migrations/`.

Current official references consulted for Auth behavior:

- Supabase [Users](https://supabase.com/docs/guides/auth/users) — the Auth user object includes `email_confirmed_at`; Auth identity is distinct from application profile data.
- Supabase [Python `get_user`](https://supabase.com/docs/reference/python/auth-getuser) — retrieves the Auth user associated with an access token.
- Supabase [User management](https://supabase.com/docs/guides/auth/managing-user-data) — Auth schema is not exposed via the generated Data API; access-token validity and deletion behavior require care.
- Supabase [Auth email templates](https://supabase.com/docs/guides/auth/auth-email-templates) — email confirmation flow and provider behavior.

## 15. Owner-approved decision implementation amendment

This section is authoritative if any earlier wording conflicts with it. Product decisions below are **APPROVED**; database enforcement details remain **PROPOSED/OPEN** until reviewed and tested.

### Registration and profile revisions

- Registration approval covers the initial Full Name and Educational Qualifications in the application. The approval event, profile/teacher-role creation, initial `registration_initial` snapshot, publication pointer and audit event must commit atomically. No second routine publication approval is introduced. Full Name and nonblank Educational Qualifications are required before initial publication; private phone and email are optional.
- A user may hold teacher and campus-admin roles simultaneously. Any review actor must differ from the application applicant/profile owner. This must be enforced in the database transition path as well as API authorization; the draft now records applicant/owner and includes no-self checks in review event rows.
- Direct edits to non-sensitive fields and subjects publish immediately by creating a new version. Sensitive requests only contain Full Name and/or Educational Qualifications changes and remain pending/immutable. The last public snapshot remains current until a valid administrator decision; approval creates a new merged snapshot, while rejection/changes-requested leaves the current pointer unchanged. Mixed edits must split publication from the sensitive request. Stale same-field changes must conflict and be rebased, never silently overwrite.
- `teacher_profile_revisions` carries a draft/pending unique partial index only for sensitive-change requests; this expresses at most one active draft OR pending request per profile. A pending request cannot coexist with a separate editable request draft. Rejected/changes-requested submissions are terminal; resubmission creates a successor request linked by `supersedes_revision_id`.
- The draft's event uniqueness allows at most one terminal decision per submitted revision. Review events are append-only by policy/design requirement; actual privilege and transition enforcement is not yet implemented.

### Public projection and contact privacy

The exact public directory allowlist is Full Name, Photo, Designation, Department, Educational Qualifications, Subjects and Biography. Phone, email, account details, room/building/location, drafts, pending/rejected values, teacher-facing decision messages, internal notes, and audit/approval history are never public. The table draft has no phone/email or location in the profile revision itself; `office_room_id` remains internal-only. Photo storage details remain OPEN subject to the approved private-staging/publication requirements.

Separate private contact phone and email are collected and live in `teacher_private_contacts`. They are never joined into the public projection. Owner-approved purposes and the resulting admin/teacher read matrix are not yet defined; until then access must fail closed. Auth email is not copied into these fields.

### Administration, suspension and audit

Only the project owner may appoint/revoke additional campus administrators after initial bootstrap. Bootstrap is one-time, owner-controlled, atomic, and auditable; one owner operation is sufficient, with no two-person approval. The migration has an owner-authorization event table and unique initial-bootstrap marker, but its association between event action and role-assignment grant/revocation, safe owner-only write boundary, operator identity semantics, and failure/recovery procedure require further technical design. No runtime or Data API grants/policies may be added until these are verified.

A campus administrator can suspend or archive a teacher profile within the campus. Both actions require a nonblank reason and an append-only `teacher_profile_state_events` record; the schema draft now stores actor, campus, action, reason and timestamp and aligns profile state/reason columns with the action. Reinstatement is explicit, separately authorized and audited. Actual atomic enforcement and proof of campus-admin authority remain future work.

### Account closure, retention and deletion

Routine closure means deactivation/anonymization, unpublishing the profile and removing private contact values where required, while preserving approval/audit history. Exceptional hard deletion requires project-owner approval. No retention duration is invented. The migration can mark `app_users` closed and use restrictive FKs to preserve history, but it does not yet implement a complete atomic anonymization operation or reconcile immutable historical Full Name/Qualifications snapshots with erasure requests. This is a production blocker until retention/privacy policy and snapshot erasure treatment are approved. `ON DELETE RESTRICT` intentionally prevents routine Auth-user deletion while referenced history exists; deletion would require an explicitly reviewed anonymization/retention procedure rather than cascades.

### Residual security risk

The owner accepts proceeding with the practical Supabase architecture despite the shared-role arbitrary-SQL impersonation risk. This is acceptance to continue, **not** proof or resolution: arbitrary SQL under the runtime role may change transaction-local identity context. The guarantee remains **NOT DEMONSTRATED**. JWT verification, RLS, parameterized access, role restrictions and pool hygiene do not provide cryptographic protection once arbitrary SQL executes under that shared role.

### Remaining implementation decisions

- Approved purposes and read permissions for private phone/email.
- Retention duration, anonymization fields, immutable snapshot erasure treatment, exceptional deletion procedure and backup handling.
- Photo storage bucket, public object delivery, access controls, validation and removal process.
- Bootstrap operator identity representation, role-event/action linkage, owner-only mechanism, atomic failure recovery, and how the owner securely appoints/revokes admins.
- Initial Educational Qualifications requiredness; teacher contact field requiredness; account closure’s exact contact-erasure timing.
- Concurrency rule details for split mixed edits and change-request rebasing; idempotency boundary and immutable event enforcement.
- Static tests and security review for campus consistency, review actor authorization, and profile state transitions before RLS is opened.

## 15. Scope confirmation

- This specification and related local planning files were updated.
- The two local migration drafts were revised; no SQL was executed and no database was changed.
- No RLS policy, runtime grant, trigger, or migration was applied.
- No Supabase project/dashboard/database was accessed or modified.
- No application/frontend code, packages, Git commits or pushes were changed.
- No legacy Teacher Locator data was accessed or reused.
- The arbitrary-SQL impersonation guarantee remains **NOT DEMONSTRATED**.
# Phase 5.4 remediation amendment — owner decisions and enforcement status

This section supersedes earlier OPEN wording for the decisions below. Product choices marked approved are owner-approved; implementation details remain proposals until tested. No routine application permission is implied by this document.

## Owner-approved launch rules

- Full Name is required. Educational Qualifications are required and nonblank before initial registration approval/publication. Private phone and email are optional.
- Private contact data remains separate from public profile revisions. All application-level contact reads are denied at launch; campus administrators receive no default access. No contact values may enter public responses, search, logs, exports or errors.
- Initial active roles are teacher and campus administrator. `platform_admin` is unassignable and has no launch permission; project-owner authority is an out-of-band operator action. Campus administrators cannot appoint or revoke administrators. Bootstrap/recovery remains single-use, owner-controlled and audited.
- Only Full Name and Educational Qualifications require approval after the initial registration approval. Other approved non-sensitive fields, including subjects, can publish directly. Sensitive requests preserve the existing public values while pending or rejected. Resubmission uses a new revision. A submitted/published revision is immutable; draft edits are owner-only and only before submission.
- Archive is terminal. A suspended profile is reinstated only through a separate explicit operation with a recorded reason and audit event. Revision approval cannot remove suspension.
- Public directory output is the approved seven-field allowlist. Search fields are Name, Designation, Department and Subjects; initial sorting is Name A–Z. Public eligibility requires active campus/account, published state and current approved revision, with no suspension/archive.
- Photo files must remain in private staging until published by an eligible profile owner. Validate MIME, size and dimensions, use random identifiers, and deny unauthorized listing/overwrite/deletion. No bucket or hosted setting is created here.
- Preserve approval/review/audit history. Routine closure deactivates and anonymizes; automatic deletion/purge is prohibited until retention schedules and exceptions are approved. Those schedules and legal holds remain **OPEN**.

## Current database enforcement status

The local core draft now contains action-bound administrator event foreign keys, an unassignable `platform_admin` catalog row, required qualification constraints, append-only event triggers, revision immutability checks, draft-only subject mutation checks, revision-decision event consistency and profile state guards. These checks are not caller authentication. The RLS lockdown has no policies or runtime grants, so application operations remain denied. No hosted SQL was executed and trigger behavior has not been runtime-tested.

The database does not yet provide an owner authentication channel, so bootstrap/appointment/revocation is intentionally unavailable. FastAPI has no Auth/DB implementation. Do not authorize decisions based on a caller-supplied UUID or mutable transaction-local identity alone. The arbitrary-SQL impersonation guarantee remains **NOT DEMONSTRATED**.

