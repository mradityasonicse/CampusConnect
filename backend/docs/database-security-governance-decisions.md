# CampusConnect security and governance decision proposal

**Phase:** 5, Step 5.3.1.2 — Security and Governance Decision Finalization
**Status:** Mixed: owner decisions and the security architecture are **APPROVED** where marked; remaining recommendations are **PROPOSED** or **OPEN**.
**Source documents reviewed:** `backend/docs/database-requirements.md` and `backend/docs/database-implementation-readiness.md`
**Scope:** Decision support for the remaining security, governance, privacy, and feature questions. This document does not amend the approved schema plan or authorize implementation.

## Executive summary

The owner has approved a publicly accessible student portal and teacher directory, teacher registration with email verification and one-time campus-admin approval, and a profile workflow where Full Name and Educational Qualifications changes require campus-admin review while other approved fields publish directly. Campus administrators bootstrap once through an owner-controlled process. Supabase Auth, FastAPI JWT verification, transaction-local database identity, least-privilege PostgreSQL access, RLS, and pooled-connection isolation define the approved security architecture. The public field allowlist is approved; implementation of the directory read path, identity propagation verification, retention periods, private-contact access, photo storage, public rate thresholds, and exceptional deletion/bootstrap recovery procedures remain OPEN. AI infrastructure and paid services are excluded at launch.

Do not generate SQL or migrations until remaining owner decisions are recorded and the security design for transaction-local identity has been reviewed. Do not treat any **PROPOSED** item as authorization to create a table, grant, policy, trigger, or endpoint.

## Owner-Approved Decisions

1. **APPROVED — Initial campus model.** Initial launch serves one college campus. Do not add multi-campus membership complexity without a separate approved schema decision. Keep campus consistency and authorization controls clear and secure; any future multi-campus expansion requires its own owner-approved schema review.
2. **APPROVED — Teacher contact privacy.** Phone numbers and email addresses must never be publicly visible. Exclude them from anonymous/public teacher projections and public directory API responses. If collected for administration, restrict access to authorized roles and use a clear purpose. Collection never implies publication consent.
3. **APPROVED — Profile approval authority.** Campus administrators may review and approve teacher submissions for their authorized campus; a separate reviewer role is not required for initial launch. Teachers cannot approve their own profiles. Approval remains campus-scoped and auditable. Campus administrators cannot approve outside their campus. Suspension and reinstatement remain separate authorized and audited operations.
4. **APPROVED — AI and operating costs.** Do not integrate paid AI APIs or paid AI services in the initial launch. Defer AI conversations, messages, usage tracking, embeddings, AI tables, and AI infrastructure; create no AI database objects during Phase 5. Any future AI requires documented cost analysis and explicit owner approval. A genuinely free option may be evaluated later, but no free tier is assumed permanently free or production-sufficient.
5. **APPROVED — Public directory access.** The initial directory is available to anyone on the internet without login for browsing and searching, but only approved published profiles are eligible. Public visibility requires `publication_state='published'`, an approved active revision, active campus and account, and a profile that is neither suspended nor archived. Phone numbers, email addresses, drafts, pending/rejected revisions, internal review notes, audit logs, private contact information, and account details must never appear in public responses. Authentication is required for teacher submissions, profile management, and administrative operations. Campus administrator approval remains campus-scoped and auditable.
6. **APPROVED — Teacher registration and ongoing profile-change workflow.** Teacher registration requires one-time approval by an authorized campus administrator. After approval, the teacher receives teacher-portal access. Teachers can create, manage, and publish profiles without routine publication approval: non-sensitive changes publish directly, while sensitive-field changes wait for campus-admin approval. While such a change is pending, the previously approved public values remain visible; rejection leaves those values unchanged. Every sensitive-change decision is campus-scoped and audited, and teachers cannot approve their own changes. Subjects taught are explicitly approved as directly teacher-managed: teachers may add, edit, and remove their subjects without an administrator queue, and valid subject changes publish immediately while preserving relationship constraints and private-data boundaries. This decision preserves the separation between profile publication state and individual revision review state.
7. **APPROVED — Teacher registration access.** Anyone may submit teacher registration; email verification is required. One authorized campus administrator approval is required before teacher-portal access. After that one-time eligibility gate, teachers manage and publish their profiles without a second routine whole-profile approval.
8. **APPROVED — Student portal access.** The student portal is publicly accessible without login, registration, or verification. Its public data/read surfaces remain subject to explicit projection and privacy restrictions; this does not grant public access to application tables or administrative functions.
9. **APPROVED — Initial administrator bootstrap.** The first campus administrator is established by a one-time, owner-controlled bootstrap process, disabled after successful setup. Exact technical implementation and recovery procedure remain OPEN for security specification.
10. **APPROVED — Authentication and authorization architecture.** Supabase Auth manages credentials; FastAPI verifies Supabase JWTs and manages application authorization. Initial access categories are public visitor, teacher applicant, approved teacher, and campus administrator. PostgreSQL RLS enforces data restrictions. The application database role is least-privilege and must not have `BYPASSRLS`; service-role credentials stay backend-only. Direct public application-table Supabase Data API access is disabled initially.
11. **APPROVED — Transaction identity and pooling security.** FastAPI propagates verified identity securely into PostgreSQL transactions using transaction-local context. Identity must not be forgeable by untrusted clients or leak across pooled requests. The concrete mechanism and threat model require security review before implementation; a custom PostgreSQL setting alone is not proof of identity.
12. **APPROVED — Public directory controls.** Public teacher responses use only an explicitly allowlisted set of fields and require rate limiting and abuse protection. Phone and email remain excluded. Exact allowlist and rate-limit thresholds/implementation remain OPEN.

**APPROVED initial sensitive fields:** Full Name and Educational Qualifications. Educational Qualifications includes relevant degrees, academic qualifications, and certifications.

**APPROVED initial non-sensitive fields:** designation; department; employment information; subjects taught; profile description/biography; profile photograph; teaching interests. These publish directly in the initial launch. Other fields not classified here remain **OPEN**; do not assume an unlisted field is non-sensitive until classified.

**FUTURE FEATURE — configurable Admin Portal field policy:** In a later phase, authorized campus administrators may add supported profile fields to or remove them from the sensitive-field approval list. Configuration changes must be permission-controlled and audited. Only a maintained allowlist of supported profile fields may be configured; never accept arbitrary column names or unsafe client-provided identifiers. A field becoming sensitive affects subsequent changes. Existing pending submissions must retain a stable policy snapshot/version or be safely re-evaluated under an explicit reviewed rule, so configuration changes cannot silently bypass review or alter the meaning of an in-flight decision. This capability is not part of initial launch and must not be implemented now. Later schema/architecture planning should compare a versioned policy catalog and revision-level policy snapshot against the current schema without assuming a design or adding database objects in this step.

These decisions define the initial launch boundary. Future multi-campus support and AI remain possible only through separate, explicit approval; neither is part of initial implementation scope. Public directory reads are the approved anonymous-access exception; application-table Data API access remains disabled initially.

## 1. Auth user provisioning and `app_users` synchronization

**Context:** Supabase Auth owns credentials. `app_users.id` is intended to equal `auth.users.id`; passwords or authentication credentials must not be copied into application tables. Routine closure/deactivation and anonymization are approved. Hard deletion is exceptional, and restrictive foreign keys can prevent deleting Auth users while retained history references their application record.

**Recommended design — PROPOSED**

- Create or synchronize the minimal `app_users` row only through a trusted server/database path after Auth has created the user. Make provisioning idempotent for retries and concurrent events.
- Store only application profile attributes with an established purpose. Keep authorization roles out of mutable Auth user metadata; use controlled role assignments.
- Model closure as a state change and anonymization of approved identifying fields while preserving required relational/history records. Do not delete approval events or audit history as a side effect of routine closure.
- Make Auth deletion a separately authorized exceptional workflow. Before deletion, verify all referencing rows and the approved retention/erasure rules; retain or pseudonymize history as policy requires. Do not weaken restrictive foreign keys or cascade history away merely to make Auth deletion succeed.
- Define handling for provisioning failure, duplicate event delivery, Auth disable/ban, email changes, and orphaned records. Authentication state and application account state must be reconciled through trusted operations.

**Security implications:** A forged provisioning request could create an app identity without an Auth principal; an unsafe sync could overwrite application roles from user-editable metadata. A missing sync could leave valid Auth users without a usable application identity. Deletion cascades can destroy auditability or fail unexpectedly against restrictive foreign keys.

**Owner decisions needed:** Which path provisions `app_users` (trusted database-side Auth event/trigger or FastAPI operation)? Which minimal fields are copied from Auth and which source is authoritative when they change? What Auth-disabled state blocks application access? What evidence and approval authorize exceptional hard deletion?

**Dependencies:** Agree account-state semantics, provisioning retries/atomicity, unique identity mapping, error recovery, audit requirements, FK behavior, and retention policy before implementing Auth hooks or signup flows.

## 2. Initial administrator bootstrap

**Recommended design — PROPOSED**

- Do not allow a user to grant themselves any privileged role, including through signup metadata, profile fields, a public RPC, direct REST access, or a client-writeable table.
- Bootstrap the first platform administrator through a one-time, owner-controlled operational procedure using a verified Auth subject and a trusted administrative database path. Record the actor/source, target, scope, time, and reason in the append-only audit trail.
- Require the bootstrap action to be explicit, limited to the required role, protected against replay, and disabled or unusable after a successful bootstrap. Keep the procedure out of the public API.
- After bootstrap, role changes go through narrowly granted trusted operations that enforce actor authorization, scope, separation of duties, and same-transaction audit recording. Provide a controlled recovery path for loss of all platform administrators.

**Security implications:** A permanent bootstrap secret, self-service flag, or open `SECURITY DEFINER` function is a privilege-escalation path. A database owner/superuser can bypass normal controls, so operational access must be restricted and audited separately.

**Owner decisions needed:** Who performs and attests the first platform-administrator bootstrap? What verification is required? How many platform administrators are required? Who can recover access if all are unavailable? What is the emergency-access and review process? Also decide how the first campus administrator is appointed and verified; do not infer this from the platform bootstrap.

**Dependencies:** Finalize role catalog, actor-vs-target checks, role grant/revoke audit shape, least-privilege operations role, audit retention, and disaster-recovery procedure before enabling privileged role management.

## 3. Global versus campus-scoped roles

**Recommended design — PROPOSED**

- Keep the role catalog separate from campus designations and employment titles. A designation such as “Professor” is not an authorization grant.
- Use campus-scoped assignments for operational roles such as teacher and campus administrator. A separate reviewer role is not required for initial launch; campus administrators may review/approve within their authorized campus. Scope is explicit on each assignment and every authorization check matches that campus.
- Reserve global scope for a minimal platform administrator role. A global role should not implicitly authorize campus review unless the approved policy explicitly grants that capability.
- Reject role/scope combinations that are not explicitly permitted. Retain separate uniqueness rules for active campus and global assignments, revocation fields, and an immutable grant/revoke audit record.
- Treat role assignment as privileged data: no direct client insert/update/delete; trusted grant/revoke operations verify the actor's authority and prohibit self-assignment.

**Security implications:** Treating a campus role as global enables cross-campus access. Treating a global platform role as an automatic reviewer bypasses separation of duties. Role self-grant or assignment through Auth metadata defeats RLS.

**Owner decisions needed:** Confirm initial role keys and their scope; decide whether roles compose; determine who may grant each role; define whether global administrators can perform campus operations and under what explicit authorization. A separate reviewer role is not needed for initial launch. Decide student-role scope before any student role is assigned; if added, this does not itself authorize multi-campus membership.

**Dependencies:** Role/scope matrix, active-assignment uniqueness predicates, role grant/revoke transaction, audit event semantics, RLS helper behavior, and initial admin bootstrap.

## 4. Campus membership and multi-campus users

**Recommended design — PROPOSED**

- Keep campus consistency enforced by composite foreign keys, not only by request validation or RLS.
- For initial launch, serve one college campus and retain the simple campus-scoped profile and role model. Do not add a general multi-campus membership table or complexity now.
- Any future multi-campus service, user membership across campuses, or cross-campus staff authority requires a separate approved schema decision before implementation. Do not infer such support from repeated `campus_id` columns or global platform roles.
- Derive campus access from verified database relationships and active role assignments. Do not accept a campus identifier from a request as proof of membership.

**Security implications:** An omitted membership model can force duplicate accounts or encourage unsafe global access. A user-selected campus filter without membership verification enables IDOR/cross-campus data access. Campus consistency constraints remain necessary even with RLS.

**Owner decisions needed:** The single-campus initial launch is approved. Confirm whether a single account may have multiple teacher profiles within that one campus, which roles require campus scope, how transfers/inactive accounts are handled, and who owns campus creation/deactivation. Treat any multi-campus expansion as a separate future schema decision.

**Dependencies:** These choices affect profile uniqueness, role scope, campus foreign keys, provisioning, reviewer queries, API claims/context, and tenant-isolation tests. Do not infer a membership table from the current campus-scoped role assignment alone.

## 5. Reviewer permissions and no-self-approval

**Recommended design — PROPOSED**

- Grant review/approval authority to campus administrators for their authorized campus. A campus administrator may act only on a pending revision whose profile belongs to that campus; a separate reviewer role is not required for initial launch.
- Enforce reviewer identity, campus scope, pending status, and decision validity inside the trusted database transition operation; API checks alone are insufficient.
- Reject any decision where reviewer identity equals the teacher/profile owner, including indirect or alternate-account paths if the owner adopts a verified identity policy.
- Make a review decision and its append-only `profile_review_events` row atomic. Enforce at most one terminal decision per immutable revision. Require teacher-visible `teacher_message` for rejection/changes-requested outcomes according to the approved schema; keep `internal_notes` reviewer/admin-only and out of teacher/public projections.
- Keep review separate from publication administration. Suspension/reinstatement is handled by explicit authorized administrator actions with separate audit events.
- Re-submission after rejection or changes requested uses a new revision; do not reopen or edit a submitted revision.

**Security implications:** API-only checks can be bypassed by direct SQL paths or a compromised route. Missing campus predicates permit cross-campus review. Returning a row with `internal_notes` to teacher-facing serialization leaks confidential deliberation even if the UI hides it.

**Owner decisions needed:** Campus administrators' authority to approve within their campus is approved, and no separate reviewer role is required initially. Still decide whether a second approver is ever needed for high-risk outcomes, role assignment and separation-of-duties rules, who can suspend/reinstate, and what rejection-message content is appropriate and appealable. Campus administrators must never approve outside their assigned campus; teachers must never approve themselves.

**Dependencies:** Role/scope matrix, secure transaction identity context, RLS policies, privileged transition function, decision constraints, audit events, and positive/negative tests for self-review and cross-campus review.

## 6. Account retention and exceptional hard deletion

**Approved boundary:** Routine account closure uses deactivation and anonymization. Approval history and audit records are retained under a policy whose duration is not yet approved. Hard deletion is exceptional and controlled. Restrictive foreign keys can block deletion of Auth/application identity rows while profile, revision, review, or audit records refer to them.

**Recommended design — PROPOSED**

- Separate account deactivation, identity-field anonymization, and exceptional hard deletion into distinct operations with separate authorization and audit requirements.
- Preserve referential integrity and historical decisions. For records that must remain, retain a non-identifying stable actor reference or an explicitly designed tombstone/anonymized principal; do not silently null or delete reviewer/actor identity.
- Provide a preflight dependency report for exceptional deletion. If retention rules require erasure of specific fields, erase only those fields through an approved process while preserving necessary referential history. Document that restrictive FKs may reject Auth deletion until dependencies are handled.
- Keep retention durations configurable only after owner approval; do not invent durations or imply that backups are immediately erased by row deletion.

**Security implications:** Uncontrolled hard deletion damages audit trails; indefinite identity retention can exceed privacy obligations. Anonymization must prevent re-identification through remaining fields and linked events. Backup copies and logs need separate retention treatment.

**Owner decisions needed:** Retention periods for profile revisions, decisions, audit records, internal notes, reports, and backups; fields to anonymize; exceptional deletion approval roles/evidence; treatment of legal holds and restoration from backups.

**Dependencies:** Legal/privacy review, FK action review, audit model, backup policy, Auth lifecycle handling, and documented operator procedure.

## 7. Teacher profile required and optional fields

**Recommended design — PROPOSED**

- Keep identity/account fields in `app_users` and teacher-specific attributes in versioned `teacher_profile_revisions`. Store credentials only in Supabase Auth.
- Treat registration approval separately from profile publication. A teacher obtains portal access only after one-time campus-admin registration approval. Thereafter no routine publication approval is required for the profile as a whole.
- Initially, only Full Name and Educational Qualifications changes enter a pending approval workflow. Non-sensitive examples (designation, department, employment information, subjects taught, profile description, profile photograph, and teaching interests) publish directly. The exact rule for fields not classified above remains OPEN.
- Sensitive-field edits enter pending review while the current approved public values remain the public source. Approval applies only the reviewed sensitive changes; rejection preserves previous approved values. Avoid bundling unrelated non-sensitive edits into a sensitive approval gate.
- The future configurable field policy is not part of launch. Later design must support only known, supported field identifiers, authorized campus-admin configuration, audit history, and deterministic treatment of pending approvals when policy versions change; do not hardcode the initial two fields as an unchangeable architecture.
- Teachers may add, edit, and remove subjects taught directly without administrator approval; publish those updates immediately while enforcing valid subject foreign keys, campus consistency, and join constraints. Subject changes must not expose private teacher fields.
- Use optimistic concurrency/version checks or an equivalent transaction-safe mechanism for edits and approvals so a stale pending submission cannot overwrite newer approved data. Preserve immutable submitted snapshots and append-only, campus-scoped decision history.
- Require only fields necessary to distinguish and discover an approved teacher. Candidate minimum: display name, campus, and at least one approved subject or specialization. Department/designation requirements should follow authoritative campus data availability.
- Keep office/room, phone, email, biography, languages, accessibility information, external links, and image/avatar optional until the owner defines purpose, consent, validation, and visibility for each. Phone and email are never public. If either contact field is collected for administration, restrict it to authorized roles and exclude it from public projections and directory responses.
- Prefer campus-controlled catalog references for department, designation, subjects, building, and room over free text, while preserving a defined path for “not listed” or catalog correction requests.
- Constrain text length and subject count, normalize search inputs, and avoid collecting personal or sensitive identifiers that are unnecessary for discovery.

**Security implications:** Required public contact details create avoidable exposure. Free-text fields can contain personal data, links, or unsafe markup. PII duplicated across account and revision rows complicates correction and erasure. Optional fields still require access controls and retention rules.

**Owner decisions needed (OPEN):** Name format; verification evidence; whether phone/email are needed for administrative purposes and which roles may access them; biography/subject limits; whether rooms are public; language/accessibility needs; image policy and moderation; classification of unlisted profile fields. Initial sensitive fields and the named non-sensitive examples are settled as stated above. Phone/email publication is prohibited. Subject changes do not require approval; their allowed subject catalog and relationship constraints remain governed by the schema.

**Dependencies:** Form/API validation, revision snapshots, public projection allowlist, data classification, migration constraints, moderation workflow, and field-level privacy tests.

## 8. Privacy and public profile visibility

**Recommended design — PROPOSED**

- Provide anonymous internet browsing/search through a narrow, explicit public projection. A profile is visible only when `publication_state='published'`, its published/active revision is approved and belongs to that profile and campus, the campus and account are active, and the profile is not suspended or archived. All other states are excluded by the read path and RLS.
- For an approved profile with a sensitive change pending, serve the last approved public values. Never project pending sensitive values. Rejection leaves the last approved values unchanged. Non-sensitive teacher edits and teacher-managed subject changes may publish immediately, subject to approved field classification and integrity checks.
- Never include teacher phone or email in anonymous/public profile projections, public directory APIs, or public exports. If collected for administration, keep access narrowly restricted; do not infer consent to publish from collection.
- Pending revisions do not replace the existing approved public snapshot. A suspended or archived profile is not public, regardless of revision state. Approval while suspended never changes suspension; reinstatement is a separate authorized and audited operation.
- Keep unpublished revisions, reviewer identity/notes, role assignments, audit events, favorites, notification destinations, and identifiable analytics private. Exclude `internal_notes` from all teacher-facing responses; expose only `teacher_message` under the intended teacher authorization.
- Use data minimization, explicit column selection, bounded pagination, output encoding, request rate limits, and cache invalidation on approval/suspension/reinstatement. Avoid storing raw search text unless separately justified and approved.
- Keep direct application-table Data API access disabled initially. Public directory access is only through the deliberately limited public projection/read path; it does not authorize broad anonymous table access. FastAPI mediates authenticated submissions, profile management, and administrative operations. Any future direct Data API exception requires explicit security review.

**Security implications:** Broad table grants or `SELECT *` can leak draft fields and confidential notes. Stale cache entries can continue showing a suspended profile. UUID opacity is not authorization. Search/analytics logs can reveal sensitive interests or identity.

**Owner decisions needed (OPEN):** Public fields other than the prohibited phone/email; rate limits and abuse controls; whether profile pages are indexable by search engines; cache/retention policy; access and correction requests; visibility of teacher messages and review metadata. Public internet browsing/search without login is approved. Phone/email are never publicly visible.

**Dependencies:** Approved field classification, RLS and grants, narrowly scoped read model, publication pointer constraints, cache invalidation, API response schemas, and anonymous/teacher/reviewer/admin access tests.

## 9. Suspended profile reinstatement

**Approved rule:** Approval and reinstatement are separate. Approval of a pending revision must never remove suspension. An authorized administrator explicitly performs reinstatement, and both approval and reinstatement are auditable.

**Recommended design — PROPOSED**

- Approval updates the approved-revision pointer and review history while preserving `publication_state='suspended'`.
- Reinstatement is a distinct privileged operation that checks current suspension, actor authorization and campus scope, captures a reason, writes an audit event atomically, and changes publication state only after successful checks.
- Do not allow teachers or profile approvers to reinstate their own profile. Require separation from the profile approval action if reinstatement follows a compliance or safety suspension.
- Treat repeated or stale reinstatement requests idempotently or reject them with an auditable outcome; define concurrency behavior with a row lock/transaction contract during implementation.

**Security implications:** Combining approval and reinstatement can accidentally publish a suspended profile. Missing reason/audit data prevents accountability. A global role check without explicit reinstatement permission may over-authorize.

**Owner decisions needed:** Which authorized administrator role may reinstate? Must a second person approve? Which reasons require additional verification or appeal? What is the teacher notification and evidence process? The approved campus-admin profile-approval authority does not automatically decide suspension/reinstatement authority.

**Dependencies:** Role/scope rules, transaction identity, audit schema, publication transition enforcement, RLS and dedicated negative tests.

## 10. Optional future database features

**Recommended design — PROPOSED**

- Keep favorites, feedback/reports, notifications, and search analytics deferred from the initial core schema until a product use case, access model, retention policy, and owner decision exist. AI conversations, messages, usage tracking, embeddings, AI tables, and infrastructure are explicitly out of initial launch and Phase 5; any future AI requires separate cost analysis and explicit owner approval.
- If favorites are approved, keep them private to the owning user, enforce one favorite per user/profile, and ensure they cannot reveal private profiles.
- If feedback/reports are approved, define authenticated versus anonymous submission, anti-abuse controls, moderation roles, sensitive content handling, and retention before collection.
- If notifications are approved, store minimum delivery metadata and user preferences; keep provider credentials outside the database and restrict destination access.
- Any future AI proposal must first document total and recurring costs, data/provider/region implications, consent, grounding/source policy, quotas, and retention/deletion. Obtain explicit owner approval before building infrastructure or database objects. Do not assume a free tier is durable or production-capable; never use legacy Teacher Locator records or embeddings.
- If search analytics are approved, prefer aggregate counts and short-lived/minimized events; exclude raw query text and identity unless separately approved and justified.

**Security implications:** Optional datasets can introduce sensitive content, abuse, external-provider exposure, retention obligations, and new cross-tenant paths. Their presence increases RLS and deletion complexity even if the feature is not exposed.

**Owner decisions needed:** Which non-AI feature, if any, is needed for launch; data collected; anonymous access; consent; moderation; retention and deletion; analytics aggregation threshold; public/private access expectations. AI is deferred; any future AI requires documented cost analysis and explicit approval.

**Dependencies:** Product requirements, threat/privacy review, data classification, retention approval, RLS policy matrix, indexes based on query patterns, and separate migration approval.

## 11. Approved security architecture and implementation notes

The following architecture is **APPROVED by the owner in the task instructions**. The detailed mechanism and tests below are implementation requirements/proposals, not a claim that code exists.

### JWT verification

- Supabase Auth issues access tokens; FastAPI validates each token before establishing an application identity. Verify signature against the trusted project key/JWKS configuration with safe key rotation and algorithm allowlisting; validate issuer, audience, expiry/not-before, and required subject/claim shape. Reject malformed, expired, wrong-project, wrong-audience, or unverifiable tokens.
- Derive the authenticated subject only from the verified token. Never trust request body, query, path, cookie, or user metadata as an identity source. Do not authorize from user-editable metadata. Define token revocation/ban behavior and maximum acceptable staleness for authorization claims.
- Fail closed if key retrieval/verification cannot be completed safely; use controlled key caching/rotation rather than accepting an unknown key. Avoid logging bearer tokens or sensitive claims.

### Transaction-local PostgreSQL identity

- For each protected unit of work, begin a transaction, establish identity/context only from FastAPI's verified token result using the approved trusted propagation mechanism, execute all authorization-sensitive statements in that transaction, then commit or roll back.
- PostgreSQL RLS must derive its policy subject from context that untrusted clients cannot forge. A custom setting alone is not proof of identity if the same SQL role can set it arbitrarily; the precise mechanism must be threat-modeled and security-reviewed before implementation. Do not invent or assume a safe mechanism here.
- Bind context and query execution atomically. Do not set identity on one connection and issue protected work on another. Context must be transaction-local and cleared automatically at transaction end; exception and cancellation paths must roll back before returning the connection.
- If identity includes roles/campus scopes, derive or re-check them from trusted database state in the transaction. Avoid long-lived JWT role claims becoming stale after role revocation. Limit context to the minimum claims needed.

### Connection-pooling safety

- Use a dedicated least-privilege application DB role with `BYPASSRLS` disabled. It must not own protected tables or have privileges that bypass RLS through ownership, superuser, replication, or unsafe function execution.
- Use transaction-scoped identity propagation compatible with the selected pooler mode. Do not depend on persistent session state when transaction pooling may reassign the backend connection after a transaction.
- On every success, error, timeout, cancellation, and retry path, ensure transaction rollback/commit finishes before the connection is returned. Test with intentionally alternating identities on reused connections and concurrent requests to detect context leakage.
- Do not use service-role credentials as the default application connection. Any exceptional privileged backend path must be isolated, narrowly authorized, audited, and unable to leak credentials to logs or frontend assets.

### Role privileges, schemas, and Data API

- Initially disable direct Supabase Data API access to application tables and do not expose application schemas unnecessarily. Verify actual project exposure settings, grants, default privileges, function execution privileges, and schema usage in the owner-controlled dashboard before permitting access.
- Grant the application role only required schema usage, table operations, sequences, and narrowly scoped function execution. Avoid broad `anon`/`authenticated` application-table grants. RLS is required in addition to least-privilege grants; grants alone do not enforce row scope.
- Ensure protected tables have RLS enabled and applicable policies before the application role can query them. Review `SECURITY DEFINER` functions individually: fixed safe `search_path`, minimal execute grants, no unsafe dynamic SQL, explicit actor/scope checks, and audit behavior.
- Dashboard checks are a deployment gate; this proposal did not access or change any hosted Supabase project.

### RLS and authorization testing

Before release, tests should use synthetic CampusConnect-only records and the actual application role, not an owner/superuser connection that bypasses policies. Required cases include:

- anonymous access sees only the narrow public projection, and only approved, published, active, non-suspended records;
- anonymous browsing/search works without login but returns no drafts, pending/rejected revisions, internal notes, audit logs, private contact data, or account details; publication predicate also requires active campus/account and excludes archived profiles;
- teacher registration remains inaccessible to teacher-portal operations until one-time authorized campus-admin approval; after registration approval, non-sensitive profile edits and subject add/edit/remove operations publish without routine approval;
- sensitive-field submissions require campus-authorized administrator review, cannot be self-approved, preserve the previous approved public values while pending, and leave those values intact on rejection;
- stale/concurrent edit and approval attempts cannot silently replace a newer approved value; submitted review snapshots and decisions remain auditable;
- anonymous/public projection and directory response tests explicitly assert teacher phone and email fields are absent, including when administrative contact values exist;
- teacher can read own private data and edit only own draft; cannot edit submitted revisions, set approval/publication state, read internal notes, or grant roles;
- teacher cannot approve/review self through any API or database path;
- campus administrator can review/approve pending revisions only in the administrator's authorized campus; cannot read another campus queue or approve a non-pending/already-decided revision;
- campus administrator scope is enforced; global platform role does not implicitly grant campus review, and a separate reviewer role is not required for initial launch;
- cross-campus FK mismatches, guessed UUIDs, alternate query paths, and direct table/function calls are denied;
- role self-assignment, actor spoofing, forged transaction identity, stale/revoked role claims, and unauthorized reinstatement are denied;
- `internal_notes` never appear in public, teacher, or generic serialized responses; teacher-visible `teacher_message` follows its access rule; phone/email are absent from public projection and directory responses;
- suspended profile remains hidden after revision approval; only explicit authorized reinstatement can restore visibility and both operations produce audit events;
- alternating authenticated identities on reused pooled connections do not retain or inherit context; rollback, timeout, cancellation, and retry paths also clear context;
- application role has no `BYPASSRLS`, table ownership, excessive grants, or executable unreviewed privileged functions.

## 12. Threats and mitigations

| Threat | Example path | Proposed mitigation |
|---|---|---|
| Identity spoofing | Client sends another user's UUID or fabricates a database context value. | Verify JWT in FastAPI; ignore request-supplied identity; use reviewed transaction-bound context that the application role cannot forge through untrusted inputs. |
| Cross-campus IDOR | Caller changes a profile/revision/campus UUID in a URL or payload. | RLS with trusted user/campus scope plus composite same-campus FKs; test direct-ID access and joins. |
| Privilege escalation | User edits role metadata or grants self reviewer/admin. | Roles stored in controlled assignments; no client write; trusted grant operation prohibits self-assignment and records audit. |
| RLS bypass | Application connects as table owner, superuser, or `BYPASSRLS` role. | Dedicated non-owner least-privilege application role; verify `BYPASSRLS` false and ownership/grants; test using that exact role. |
| Pool context leakage | Pooled connection retains prior identity and serves another request. | Transaction-local propagation, rollback/reset on all paths, pool-mode compatibility tests with alternating identities and concurrency. |
| Confused deputy/service role | Backend endpoint uses service role without repeating authorization. | Do not use service role as default; isolate exceptional privileged operations, re-check authorization, and audit. |
| Review collusion/self-approval | Teacher reviews own profile via alternate route or campus scope omission. | Database transition checks compare verified actor to owner and verify active campus reviewer assignment; define separation-of-duties. |
| Sensitive field leakage | Generic serializer returns internal notes, draft fields, or contact data. | Public projection and explicit response schemas; field-level access; tests that assert sensitive fields absent. |
| Suspension bypass | Approval resets suspended profile to published or stale cache shows it. | Separate approval/reinstatement transitions; atomic audit; cache invalidation; RLS/public visibility predicate tests. |
| Audit/history loss | Cascading deletion removes decisions or role events. | Restrictive references, deactivation/anonymization for routine closure, controlled deletion preflight and explicit retention rules. |
| Token/key compromise | Bearer token logged or stale/incorrect signing key accepted. | Never log tokens; issuer/audience/time validation; trusted key rotation; narrow token lifetime/revocation policy defined by owner. |
| Overexposed Data API | New table receives unintended schema exposure or default grants. | Direct application Data API disabled initially; dashboard verification, explicit grants/default privileges, RLS before access, future exception review. |

## 13. Decisions to record before Step 5.3.2

The owner should respond to the questions in sections 1–10, especially:

1. Auth provisioning source of truth, synchronization fields, and disable/failure behavior.
2. First-admin bootstrap operator, evidence, recovery and emergency process.
3. Role catalog/scope matrix, composability, grant authorities, and student scope. Campus administrators are approved as campus-scoped approvers; a separate reviewer role is unnecessary initially.
4. Single-campus details still open: teacher profile cardinality within the campus, role scopes, inactive-account/transfer handling, and campus ownership. Any multi-campus expansion requires separate schema approval.
5. Campus administrator bootstrap/verification, separate from initial platform-administrator bootstrap.
6. Retention durations and exceptional hard-delete/anonymization rules (including backups).
7. Required teacher fields, administrative need/access for phone/email, verification, and optional field rules. Full Name and Educational Qualifications are the only initially sensitive fields; the named non-sensitive examples publish directly. Classification of unlisted fields remains OPEN. Public phone/email is prohibited.
8. Public directory access without login is approved. Open details: rate limits/abuse controls, indexability, cache policy, and visibility/consent for other fields; phone/email remain excluded from all public projections and directory responses.
9. Which non-AI optional features, if any, are required at launch and their privacy/retention boundaries. AI features and infrastructure are deferred; any future AI requires cost analysis and explicit approval.
10. Security review approval of the concrete JWT-to-PostgreSQL transaction-local identity mechanism and pooler compatibility before any implementation.

## 14. Scope and data-use confirmation

- This is a proposal only except for items explicitly marked **APPROVED** in `Owner-Approved Decisions` and the previously approved security architecture/suspension rule. Remaining recommendations are **PROPOSED** and open items are identified as such.
- `backend/docs/database-requirements.md` and `backend/docs/database-implementation-readiness.md` are source documents and must remain unchanged by this deliverable.
- No SQL, migrations, tables, database connectivity, hosted Supabase access, application code, frontend files, packages, or Git commits are part of this proposal.
- No legacy Teacher Locator data, identifiers, credentials, records, derived content, or embeddings may be imported, copied, seeded, indexed, matched, or reused.
- Step 5.3.2 has not started.
# Phase 5.4 — additional owner-approved launch decisions

The following decisions are owner-approved and supersede any conflicting older OPEN questions in this governance record:

1. **Private teacher contact:** phone and email are optional, kept separate from public profile information, and never public. Deny all application-level reads at initial launch, including campus administrators, until a distinct purpose/access decision is approved. Do not include contacts in search, logs, exports, public responses or errors.
2. **Required profile values:** Full Name is required. Educational Qualifications must be nonblank before initial profile publication. Private phone/email are not required absent a separately approved operational reason.
3. **Retention:** preserve necessary approval, review and audit history; routine closure uses deactivation/anonymization. Do not invent retention durations and do not automatically delete/purge until periods, exceptions and legal-hold rules are approved. Those schedules remain OPEN and are production blockers.
4. **Photo:** upload only by authenticated eligible profile owners; validate MIME, byte size and dimensions; use random non-sensitive identifiers; prevent unauthorized listing/overwrite/deletion. Keep uploads private until the selected photo is published by the eligible owner. No bucket or hosted storage setting is authorized here; avoid paid image transformation dependencies.
5. **`platform_admin`:** do not assign it or grant application permissions at launch. If retained in the catalog, it is unassignable. Project-owner authority is a separately controlled operator action.
6. **Administrator recovery:** owner-controlled, single-use and audited. Prevent accidental loss of the last active campus administrator. Campus administrators cannot appoint or revoke administrators. Do not create public bootstrap/recovery endpoints. Exact operator authentication and recovery procedure remain OPEN; until reviewed, these operations are unavailable.
7. **Archive:** archived profiles are terminal and cannot be restored. Reinstatement from suspension is a separate explicit authorized operation requiring a recorded reason and audit. Approval of a profile revision never reinstates a suspended profile.
8. **Directory:** search only Full Name, Designation, Department and Subjects; sort by Full Name A–Z. Output remains the previously approved seven public fields and the full eligibility predicate. Teacher phone/email, room/location, account data, drafts, review notes, internal metadata and audit data remain excluded.

**Implementation status:** local migration drafts encode selected integrity rules but remain unexecuted. RLS is enabled/forced, with no policies or runtime grants; application access remains deny-by-default. The owner-authorized admin operation remains unavailable pending an operator identity boundary. The original arbitrary-SQL identity guarantee remains **NOT DEMONSTRATED**.

