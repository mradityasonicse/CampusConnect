# CampusConnect Database Implementation Contract

**Phase:** 5, Step 5.3.2.1 — Freeze the Database Implementation Contract  
**Status:** Frozen for the initial implementation path, subject to the open items and verification gates below.  
**Target:** Initial single-campus CampusConnect launch on Supabase PostgreSQL with FastAPI.  
**Scope:** Normative implementation contract for subsequent local migration and application tasks. This document does not create or apply a schema.

## 1. Contract summary

CampusConnect will use Supabase Auth for credentials and user authentication, FastAPI as the sole application API, and Supabase PostgreSQL for application data. For application data access, FastAPI connects directly to PostgreSQL over TLS using a dedicated, least-privilege runtime login role. FastAPI verifies each access JWT, establishes the verified subject in transaction-local PostgreSQL request context, and PostgreSQL RLS and constraints enforce data access and integrity. Application-table access through the Supabase Data API remains disabled initially. Anonymous teacher-directory requests are served through a constrained, read-only FastAPI database path.

This contract chooses transaction-local claim context as the practical implementation mechanism. It is not cryptographically protected from SQL running under the same role. The original arbitrary-SQL impersonation guarantee remains **NOT DEMONSTRATED**. Continue implementation with strong preventive controls, record this residual risk, and do not claim the guarantee has passed.

## 2. Decisions frozen by this contract

The following are frozen for the initial launch:

1. **Platform and API:** Supabase Auth + Supabase PostgreSQL; FastAPI remains the only CampusConnect application API.
2. **User identity:** Supabase Auth owns credentials. `app_users.id` references the same UUID as `auth.users.id`. No password, password hash, refresh token, or duplicate credential is stored in application tables.
3. **JWT validation:** FastAPI verifies Supabase access JWTs using the configured project issuer and asymmetric JWKS keys (or the official supported Supabase claim-verification implementation). Unverified token payloads are never trusted.
4. **Database path:** FastAPI uses direct PostgreSQL protocol over TLS, not routine Supabase Data API calls. Actual connection endpoint/pooler is chosen after FastAPI hosting and network topology are known. Migrations use a separate owner-controlled path and identity.
5. **Identity context:** Each authenticated request's database work runs in one explicit transaction. After token verification, FastAPI writes only the verified Auth subject into `request.jwt.claims` using transaction-local scope, then performs protected queries. The intended JSON is a minimal claims object containing `sub`; policy helpers must not depend on user-editable metadata. No session-level identity state is allowed.
6. **RLS identity:** RLS uses Supabase's `auth.uid()` (or a reviewed equivalent that reads the transaction-local verified `sub`) to identify the application user. Policies resolve active account, registration, role, campus and profile state from protected database records, not from client input or user-editable JWT metadata.
7. **Runtime principal:** Application requests use a dedicated non-owner login role with no superuser, `BYPASSRLS`, table ownership, schema/role administration, or escalation membership. Runtime RLS policies and grants target only the minimum intended runtime role(s). The application does not switch into `postgres`, `service_role`, or another bypass role.
8. **Public directory:** Public access is unauthenticated at the product/API layer but is mediated by a FastAPI route and a database read-only principal with only the minimum safe read privileges. It can return only an allowlisted projection of approved, published, active, unsuspended and non-archived profiles. Teacher email and phone are never public.
9. **Data API:** No application-table Data API access is enabled by this contract. Any future access requires a separate owner decision and an independent review of direct-call bypass, grants, exposed schemas, RLS, functions and rate controls.
10. **Privileged keys:** Supabase secret/service-role keys are never used for routine user-scoped reads or writes. They are not part of the normal request path. Any future exceptional privileged operation needs its own approved design.
11. **Product authorization:** The four initial access categories are public visitor, teacher applicant, approved teacher and campus administrator. Student accounts/roles and a separate reviewer role are deferred.
12. **Teacher lifecycle:** Registration requires Auth email verification and campus-admin approval. After registration approval, teachers manage and publish profiles without routine publication approval. Only Full Name and Educational Qualifications changes require approval initially; prior approved values remain public while pending. Other approved non-sensitive fields, including subjects taught, publish directly.
13. **Administration:** Campus administrators decide teacher registration and sensitive profile changes only for their authorized campus. No self-approval, role self-assignment or unscoped administrator action. Decisions and role changes are auditable. First-admin bootstrap is one-time and owner-controlled.
14. **Account lifecycle:** Routine closure is deactivation/anonymization. Hard deletion is exceptional and controlled; no retention duration is invented. Suspension and reinstatement are separate audited operations.
15. **Legacy data and deferred work:** No legacy Teacher Locator data is accessed or reused. AI infrastructure and paid AI features remain deferred.

## 3. Database connection architecture

```mermaid
flowchart LR
  Visitor[Public visitor] -->|HTTPS; no login| API[FastAPI]
  User[Teacher applicant or approved teacher] -->|Supabase Auth JWT| API
  Admin[Campus administrator] -->|Supabase Auth JWT| API
  API -->|verify JWT with issuer and JWKS| AUTH[Supabase Auth]
  API -->|TLS; authenticated pool; dedicated role| DB[(Supabase PostgreSQL)]
  API -->|BEGIN; transaction-local verified sub| TX[request.jwt.claims]
  TX --> RLS[RLS + grants + constraints]
  RLS --> UserData[Own rows and authorized campus operations]
  RLS --> PublicData[Approved public projection only]
  Directory[Anonymous directory route] -->|separate read-only pool/role| DB
  DataAPI[Supabase Data API] -. application table access disabled initially .-> DB
```

### Connection contract

- The FastAPI process connects only from a trusted server environment. Require TLS certificate/hostname validation; do not allow plaintext fallback.
- Use the Supabase connection mode appropriate to the eventual backend host. Supabase recommends direct connections for persistent backends where network/IP support allows; a session pooler is an IPv4-compatible alternative. Transaction pooling is a possible short-transaction option but has session-state and driver limitations. The deployment target is not yet selected, so the exact endpoint remains open.
- Keep application-level pool sizes bounded and sized against Supabase connection limits and peak concurrency, not the approximate daily-user count alone. Do not add dedicated paid infrastructure before measurements justify it.
- Keep distinct pools and credentials for authenticated application operations and anonymous directory reads if the separate read principal is retained after privilege review. Do not let an anonymous handler borrow the broader runtime pool by accident.
- Never expose a PostgreSQL connection string, database password, or database host to frontend code.

## 4. Database principals and privilege boundaries

Use separate database identities for separate trust purposes:

| Principal | Purpose | Must not have |
|---|---|---|
| `campusconnect_runtime` (illustrative name) | FastAPI authenticated application reads/writes subject to RLS | Superuser, `BYPASSRLS`, app-table ownership, DDL, role management, `TRUNCATE`, broad default grants, membership in privileged roles, migrations, or service-role access |
| `campusconnect_directory_reader` (illustrative name) | FastAPI anonymous directory query path | Writes, private contact columns, applicant/revision/review/audit/user rows, DDL, `BYPASSRLS`, table ownership, role escalation |
| Migration/owner principal | Human- or deployment-controlled schema migration work only | Runtime use, request-serving credentials, frontend access, ordinary user identity |
| Supabase `service_role` / secret API key | No routine use in initial application path | Any ordinary teacher, applicant, admin or public request |

Names above are contract labels, not created database roles. The migration task must choose final role names and verify supported grants against the hosted Supabase version without using the owner or `postgres` principal at runtime.

- Grant only the exact operations needed by each route/repository. RLS does not provide SQL privileges; grants and RLS must both permit the intended operation.
- Runtime roles must not own protected tables. Review PostgreSQL table-owner behavior and use `FORCE ROW LEVEL SECURITY` where appropriate to prevent owner bypass on protected objects.
- Do not grant broad `EXECUTE` on functions or default privileges to `PUBLIC`, `anon`, or `authenticated`. Do not grant `CREATE` on exposed schemas to application principals.
- Do not allow user requests to execute arbitrary SQL or choose SQL identifiers, schema names, function names, sort fragments, or predicates.
- Do not use role membership/`SET ROLE` as a substitute for end-user identity. The DB principal is a shared technical execution principal; the user subject is supplied in transaction-local claim context and checked by RLS.

## 5. Transaction-scoped identity propagation

### Required transaction sequence

1. FastAPI completes JWT validation before opening a protected database transaction.
2. Acquire a connection from the appropriate pool and explicitly begin one database transaction.
3. Set `request.jwt.claims` to a compact JSON object containing only the verified Auth `sub`, using parameter binding and PostgreSQL transaction-local scope (`set_config` local mode). No client-supplied identity or unverified JWT claims are copied.
4. Execute all authorization-sensitive SQL for the operation on that same connection and transaction. RLS obtains the subject through `auth.uid()`; policies resolve active permissions and state from protected application rows.
5. Commit only after all writes, constraints, and audit events succeed. Any exception, authorization failure, timeout, cancellation or failed statement causes rollback before connection release.
6. Return the connection only after the transaction is closed. If transaction state or rollback is uncertain, invalidate/discard the connection rather than returning it to the pool.

No session-level `SET`, persistent custom setting, connection-level user cache, or identity reuse across transactions is permitted. For a public request, use only the directory read principal and no authenticated subject; do not place a user ID supplied by the caller into claim context.

This contract follows the transaction-local claims concept documented by Supabase's server PostgreSQL middleware, but it is a FastAPI implementation adaptation, not a claim that Supabase supplies a Python identity boundary. [Supabase `withPostgresClient`](https://supabase.com/docs/reference/server/middleware-withpostgresclient)

### Security statement

The setting is mutable by SQL executing with the runtime role. Transaction-local scope prevents normal pool leakage when transaction lifecycle is correct; it does not prove identity authenticity against an attacker who already has arbitrary SQL under that role. The required arbitrary-SQL impersonation guarantee remains **NOT DEMONSTRATED**. Parameterized queries, no raw SQL paths, restricted grants, function review and monitoring lower the likelihood and impact of SQL compromise but do not convert the GUC into an unforgeable credential.

## 6. FastAPI authentication and authorization responsibilities

FastAPI is responsible for:

- Requiring HTTPS and parsing a single Bearer access token for protected routes.
- Verifying token signature, approved algorithm, `kid`, expected issuer, audience, expiry, not-before when present, and a valid UUID subject. Fail closed for missing/invalid claims, unavailable verification material when safe validation cannot be completed, or unknown signing keys after controlled JWKS refresh.
- Using asymmetric public JWKS verification or a supported Supabase claim-verification API. No JWT signing secret/private key is stored in CampusConnect. Refresh JWKS safely for key rotation; define bounded cache and emergency revocation behavior.
- Resolving current `app_users` status, email verification, registration approval, active campus-admin assignment and profile status from trusted state. Do not authorize based on client-supplied IDs, user-editable Auth metadata, or stale role claims alone.
- Applying route-level validation and authorization before queries, while relying on database RLS and constraints as an independent enforcement layer.
- Using parameterized SQL/repository functions only. The frontend cannot select the database identity, transaction setting, DB role or authorization context.
- Returning route-specific schemas and redacting tokens, credentials, private email/phone, internal reviewer notes and restricted audit data from logs and responses.
- Mapping authentication failure to 401, authorization denial to 403 (or safe not-found behavior where enumeration matters), and never returning database internals or SQL errors.

Supabase Auth remains authoritative for credential state. The exact backend source of truth for confirming email verification and synchronizing an Auth user to `app_users` must be resolved during provisioning design; an unverified claim alone is not sufficient evidence if Auth state is not represented in it.

## 7. RLS and data authorization contract

- Enable RLS on all protected tables before runtime access is granted. Begin with default-deny policies. No policy is a substitute for a SQL grant review.
- Policies use the verified transaction subject and trusted rows. A missing or malformed subject resolves to no user and must deny protected user operations.
- Teachers can access only their own records. Applicants have only the registration/status access needed before approval. An approved teacher receives portal permissions only after email verification and campus-administrator registration approval.
- Campus-admin policies require a currently active campus-admin assignment and target campus match. Campus ID in a request is a selector, not proof of authority. The initial single-campus model still enforces campus keys/FKs and scope checks.
- No teacher can approve their own registration or sensitive revision. The actor/owner comparison and campus check must be enforced in the database write boundary as well as FastAPI. Decision writes and audit/review events must commit atomically.
- Teachers cannot directly modify role assignments, publication/suspension state, review decisions, review history, or audit rows. Submitted sensitive changes are immutable. Review events are append-only. Internal reviewer notes are never returned in teacher-facing or public projections.
- RLS policy tests must run with the exact runtime principals, not a superuser, table owner, migration principal or service role.
- Views use invoker semantics where appropriate and are reviewed for underlying table grants/RLS. Every function is reviewed separately: RLS does not automatically constrain function execution. A `SECURITY DEFINER` function requires narrow ownership/rights, fixed safe `search_path`, schema-qualified references, carefully validated inputs, explicit minimal `EXECUTE` grants, and adversarial testing. Avoid dynamic SQL and caller-selected actor IDs.

## 8. Access matrix

| Capability | Public visitor | Teacher applicant | Approved teacher | Campus administrator |
|---|---|---|---|---|
| Browse/search directory | Yes, no login; allowlisted published projection only | Same public surface | Same public surface | Same public surface |
| Read/write own registration | No | Own registration/status only, email-verification rules apply | Own approved account/profile | Only administrative functions within campus authority |
| Teacher portal/profile management | No | Not until verified and registration approved, except registration flow | Own profile; non-sensitive updates direct; sensitive fields approval-gated | No impersonated teacher editing; administer review decisions only |
| Approve registration/sensitive profile change | No | No | No; self-approval prohibited | Yes, only for authorized campus and never self |
| Read phone/email | Never public | Own contact only where needed and authorized | Own contact only | Restricted administrative purpose only; never public |
| Read internal reviewer notes/audit | No | No | No | Only authorized administrative access; audit records remain restricted |
| Assign privileged roles | No | No | No | No self-assignment; controlled role-management operation, audited and separately authorized |

Initial launch has no authenticated student role and no separate reviewer role. Campus administrators perform review duties. Optional report/feedback permissions remain unapproved until separately decided.

## 9. Public directory and privacy

Anonymous FastAPI routes can list/search only profiles satisfying all current predicates: publication state is `published`; active revision is approved; campus and account are active; profile is not suspended or archived. The route reads a database projection or equivalent restricted query, not unrestricted profile rows.

- Explicitly enumerate public response fields; never use `SELECT *` or serialize an ORM object wholesale.
- Never include phone numbers or email addresses, even for otherwise public teacher profiles.
- Exclude account details, Auth identifiers, draft/pending/rejected revision data, unpublished sensitive values, teacher-visible review feedback, confidential internal reviewer notes, administrative audit records, and private registration values.
- A pending sensitive change never replaces the last approved public values. Rejected sensitive values remain private and do not overwrite published values.
- Public data is intentionally internet-accessible and may be copied. Apply practical rate limits, pagination bounds, abuse monitoring, and privacy-preserving logs; CORS is not access control.
- Data API application-table access remains disabled. The presence of a public FastAPI endpoint does not authorize public Supabase table grants.

## 10. Teacher approval, profile updates and administration

### Registration and profile change flow

1. Supabase Auth creates the account and handles email confirmation; no password is copied to CampusConnect tables.
2. Until both email verification and campus-admin registration approval are established, the account remains an applicant without teacher-portal access.
3. Authorized campus administrator approves/rejects registration. The decision includes actor, target, timestamp, outcome and required feedback/audit data; self-approval is forbidden.
4. After approval, the teacher may create/manage/publish a profile without a second routine publication approval.
5. Full Name and Educational Qualifications edits go through a submitted, immutable approval revision. The existing approved public values remain visible while pending. Only an authorized campus administrator other than the teacher may approve/reject; decision and audit history are append-only.
6. Non-sensitive approved fields—including designation, department, employment information, subjects taught, description, photograph and teaching interests—publish directly. Subject edits must still satisfy campus-consistent FKs and taxonomy validity.
7. Unclassified future fields remain open until explicitly classified; they do not default automatically to non-sensitive.

The publication/suspension state of a profile remains separate from review status of an individual revision. Approval of a revision never implicitly reinstates a suspended profile. Reinstatement is an explicit, separately authorized, campus-scoped, audited action.

### First-admin bootstrap and ongoing admin permissions

- Exactly one first-admin bootstrap mechanism is permitted for initial setup: owner-controlled, one-time, out-of-band provisioning. No signup path can self-assign campus-admin privileges; no reusable public bootstrap endpoint/token.
- Bootstrap is disabled after successful use. Record actor/operator, target Auth user, timestamp, reason and outcome. The exact operator identity representation, recovery procedure and execution mechanism remain open for the implementation plan; do not fill them with a public endpoint or routine service-role handler.
- Later admin assignments and revocations require a separately authorized operation, explicit actor distinct from the target, campus scope, and append-only audit record. Administrators cannot approve across campuses, even though launch is single-campus.
- No separate reviewer account/role exists for initial launch. Campus administrators conduct registration and sensitive-change review.

## 11. Connection pool and transaction lifecycle

Required invariants:

- Every protected operation begins its own transaction and sets identity inside it before protected queries.
- No overlapping coroutines/tasks share one connection or transaction. A connection is exclusively checked out for the unit of work.
- Success commits; any failure, cancellation, timeout or rejected authorization rolls back. Connection release happens only after transaction closure.
- Retry restarts the whole transaction and context establishment. Retry only operations that are safe/idempotent or protected by idempotency keys.
- No identity setting persists at session scope. A connection with uncertain state is closed/discarded.
- Pool size and Supabase connection mode are configured from expected peak concurrency, connection limits and backend topology. Add metrics for checked-out count, wait time, transaction duration, rollback, timeout, pool exhaustion and connection invalidation without recording identity tokens.
- If transaction-mode pooling is selected, driver prepared-statement settings and transaction-only session state are verified. Do not rely on session affinity or state across transactions.
- Test A→B→anonymous→A reuse on the same physical connection across success, rollback, exception, cancellation and retry. The only acceptable pool result is no identity state carried over.

## 12. Secrets and credentials

- Frontend may contain only the Supabase project URL and publishable key if needed for Auth flows; both are public identifiers, not authorization evidence.
- FastAPI holds the runtime DB password and any Auth API configuration in a host-provided secret manager/environment. No credentials in repository, `.env.example`, logs, response bodies, test snapshots or documentation.
- Migration credentials are separate from runtime credentials, unavailable to request-serving processes, and limited to deployment operators/workflow.
- No service-role/secret key for routine requests. If later required for a specific exceptional operation, isolate it in a narrowly scoped component, apply independent authorization/audit, and obtain explicit owner/security approval.
- Supabase Auth signing private keys remain with Supabase. FastAPI receives only public JWKS keys. Configure key rotation monitoring, bounded JWKS caching, forced refresh for unknown `kid`, incident key revocation procedures, and clock synchronization.
- Rotate database credentials after personnel/hosting changes or suspected exposure; document restart and rollback steps. Never send credentials to the project owner through chat as a debugging method.

## 13. Deactivation, retention and hard deletion

- Routine closure deactivates the application account and anonymizes approved identifying fields where required. Preserve approval, review and audit history subject to a separately approved retention policy.
- Deactivation must stop portal use and remove the profile from public visibility. Existing JWT signature validity does not imply authorization; current app-user/profile/role state must be checked in protected writes and public predicates.
- Restrictive FKs may prevent deleting `auth.users` while `app_users`, teacher profile, revisions, review events or audit actors reference it. Do not cascade-delete preserved history to make Auth deletion succeed.
- Hard deletion is exceptional and follows an owner-controlled, audited process that addresses dependencies, legal/retention requirements, backup copies and restoration behavior. Retention duration and exact deletion/anonymization fields remain open.
- Profile suspension is separate from account deactivation and from revision approval. Approval does not clear suspension; administrator reinstatement is explicit and audited.

## 14. Security testing and release gates

No production deployment until the following suites pass against the exact DB roles, pool mode and FastAPI integration:

### JWT/authentication

- Reject missing/malformed/tampered/expired/not-yet-valid JWTs, incorrect issuer/audience, disallowed algorithm, unknown `kid` after safe JWKS refresh, invalid subject, and unverified email.
- Verify overlapping signing-key rotation, cache refresh, revoked-key incident behavior and clock skew. Ensure no tokens/secrets reach logs or metrics.
- Verify client-supplied subject, campus, role, approval state and Auth user metadata cannot grant access.

### RLS and roles

- Verify role attributes, memberships, ownership, grants, schema privileges, default privileges, function execute grants and no path to owner/superuser/`BYPASSRLS`/service role.
- Missing/empty context fails closed. Teacher A cannot access teacher B; applicant cannot enter teacher portal before verification and approval; inactive/revoked users/admins lose access according to the documented revocation window.
- Campus admin cannot act outside campus or approve self; teachers cannot self-assign roles, change publication/review state, or mutate audit history.
- Public directory returns only currently eligible profiles and allowlisted fields; prove phone/email, account details, drafts, pending/rejected values, internal notes and audit rows are absent from direct responses, searches, errors and exports.
- Validate valid/invalid revision transitions, immutable submissions, one terminal decision, selective sensitive approval, preservation of previous approved values, subjects direct publication, no auto-reinstatement, and separate audited reinstatement.
- Audit/review history append-only behavior, transaction atomicity, role change audit, and one-time bootstrap disablement.

### SQL injection, identity spoofing and pool safety

- Fuzz search/filter/sort/body fields and test SQL injection; no user string becomes executable SQL or an identifier.
- As the runtime role, attempt `set_config`/`SET LOCAL` identity substitution, role changes, function execution and victim-row access. Record the result accurately. Under this selected contract, if arbitrary SQL can alter the claim setting, it is a confirmed residual exploit—not a pass of the original guarantee.
- Reuse one physical pooled connection across different users and anonymous calls after success, rollback, exception, cancellation, timeout and retry; prove no identity remains after transaction close.
- Verify statement timeout, cancellation cleanup, pool exhaustion behavior, TLS validation, and backup/restore plus credential-rotation procedure.
- Independently review all views, functions, `SECURITY DEFINER` ownership/search path, `PUBLIC EXECUTE`, and SQL grants. No unaudited function may become an alternate authorization path.

## 15. Frozen versus open implementation details

### Frozen

- Supabase Auth, FastAPI, direct PostgreSQL application access, RLS, least privilege, no routine service role, and Data API application tables disabled.
- JWT verification responsibility and required claims checks.
- Transaction-local `request.jwt.claims` with verified `sub`, RLS user identification, and strict transaction/pool lifecycle.
- Separate migration and runtime privilege boundaries; directory is read-only and allowlisted.
- All product rules listed in Sections 2, 8, 9 and 10.
- Arbitrary-SQL identity guarantee remains NOT DEMONSTRATED and must not be claimed as satisfied.

### Open; resolve in the relevant implementation substep

- FastAPI host type, network IP capability, selected Supabase direct/session/transaction endpoint, driver and pool sizing.
- Exact final database role names, login provisioning, role grants, RLS policy syntax, function/view inventory, and whether a separate directory pool is operationally justified.
- Auth-to-`app_users` provisioning/retry/synchronization and authoritative email-confirmation check.
- Owner-only admin appointment/revocation mechanism, bootstrap operator identity, action-to-role event binding, and atomic recovery procedure.
- Revision concurrency/merge behavior for simultaneous sensitive and non-sensitive edits; lock strategy and treatment of resubmission/supersession under a changing field policy.
- Exact response schemas for the approved public allowlist and handling of photograph storage/object authorization.
- Session/token expiry and deactivation/role-revocation propagation window.
- Retention periods, hard-deletion procedure, backup/restore objective, public rate-limit thresholds, and peak concurrency profile.
- Production acceptance/sign-off for the explicitly documented residual arbitrary-SQL risk. The owner authorized proceeding with practical controls; this does not assert the guarantee was passed or eliminated.
- Any future application-table Data API access requires separate owner approval and security review.

## 16. Consistency and implementation status

This contract is consistent with the approved one-campus launch, public unauthenticated directory, Auth email verification and administrator approval, post-registration teacher self-management, two sensitive fields, direct non-sensitive/subject publication, contact privacy, campus-scoped admin decisions, no-self-approval, one-time owner-controlled bootstrap, RLS, least privilege, no routine service role, and initial Data API application-table restriction.

The one deliberate limitation is explicit rather than contradictory: verified FastAPI identity is propagated through mutable transaction-local context, while the former absolute resistance to arbitrary SQL impersonation remains **NOT DEMONSTRATED**. RLS and the approved practical controls remain mandatory despite that limitation.

This is a contract, not implementation evidence. Later local migration drafts are tracked in the schema migration review; they remain unexecuted. This contract work did not change application code, tests, Supabase settings, or remote database state.

## 17. Owner-approved lifecycle amendment

The decisions below were approved after this contract's initial issue. They supersede any older OPEN wording in this file. They do not waive the technical prerequisites or grant access.

- Registration approval also approves the applicant's initial Full Name and Educational Qualifications. In one atomic decision it creates the teacher role/profile and initial public snapshot; there is no second routine profile-publication approval. Initial qualification requiredness remains OPEN.
- A person may hold teacher and campus-admin roles at once, but may not review/approve their own application or profile change. Review authorization must be campus-scoped and auditable.
- Campus administrators may suspend/archive profiles; both require a reason and append-only history. Reinstatement remains a separate explicit action.
- Separate contact phone/email are collected privately. They are never public or copied from Auth email. Read purposes/permissions remain OPEN and must default-deny until approved.
- Only the project owner appoints/revokes additional campus administrators after the first bootstrap. Bootstrap is one-time, owner-controlled, atomic, and audited; two-person approval is not required. The precise operator identity, write boundary, and failure/recovery mechanics remain OPEN implementation prerequisites.
- Exact public allowlist: Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. Contact phone/email and all room/building/location data are excluded. The photo storage/delivery mechanism remains OPEN.
- Routine account closure is deactivation/anonymization and public unpublication with retained approval/audit history; exceptional hard deletion requires project-owner approval. Retention periods and erasure treatment for immutable revision snapshots remain OPEN. Restrictive FKs prevent casual Auth deletion and require an explicit retention/anonymization procedure.
- Owner accepts continuing with the residual arbitrary-SQL risk. This does not solve it: transaction-local identity may be changed under arbitrary SQL using the shared role. The original impersonation guarantee remains **NOT DEMONSTRATED**.

### Migration draft alignment and implementation blockers

The current local draft distinguishes `registration_initial`, `direct_publication`, `sensitive_change_request`, and `sensitive_merge_publication` revisions. Its partial unique index covers a single draft OR pending sensitive-change request per profile. Submitted requests must become immutable; review events must be append-only. The draft includes registration review events, separate private contacts, owner authorization events, reason-bearing profile state events, campus/owner columns on profile review events, no-self checks, and a distinct RLS-locked status table list. These are schema intentions only: neither immutability nor role-authorized state transitions are proven by static DDL.

Before any grants, RLS policies, functions, or execution, a reviewed follow-up must resolve event-action binding for owner-only role grants/revocations, strict admin-role validation at the database write boundary, approval/publication atomicity, submitted-row immutability, event append-only enforcement, sensitive merge concurrency, account anonymization vs retained snapshots, and the exact protected contact access purposes. Keep all tables without runtime grants/policies until the authorization boundary has passed adversarial tests.

## 18. Exact next Phase 5 step

**Next:** a separately scoped schema/migration consistency review of the revised local drafts, followed only by explicit owner review. The drafts exist but are not executable approvals. No database or RLS implementation step may proceed until listed lifecycle, role-event, privacy, and test prerequisites are resolved. The residual arbitrary-SQL impersonation guarantee remains NOT DEMONSTRATED.

## 19. Source documents

Read before authoring this contract:

- `backend/docs/database-security-architecture-decision.md`
- `backend/docs/database-requirements.md`
- `backend/docs/database-implementation-readiness.md`
- `backend/docs/database-security-governance-decisions.md`
- `backend/docs/database-identity-and-rls-security-design.md`
- `backend/docs/database-supabase-data-api-architecture-review.md`
- `backend/docs/database-complete-security-architecture-research.md`
- `backend/docs/database-strong-identity-final-decision-framework.md`
- `backend/docs/database-identity-mechanism-deep-review.md`
- `backend/docs/database-strong-identity-boundary-architecture-review.md`
- `backend/docs/database-strong-identity-boundary-comparative-research.md`
- `backend/docs/database-strong-identity-boundary-verification-addendum.md`
- `backend/docs/supabase-strong-identity-support-inquiry.md`
- `backend/docs/api-standards.md`

Official implementation references are linked in the decision and research documents, including Supabase [JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [PostgreSQL connectivity](https://supabase.com/docs/guides/database/connecting-to-postgres), [pooling](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits), and [`withPostgresClient`](https://supabase.com/docs/reference/server/middleware-withpostgresclient).

# Phase 5.4 remediation amendment — current implementation gate

This amendment supersedes conflicting earlier wording in this contract. It records owner-approved launch decisions and the status of local draft work; it does not authorize hosted changes.

- Initial launch has 19 draft application tables (listed in `database-requirements.md` §“Phase 5.4 remediation amendment”). The earlier 14-table count is historical.
- `app_users.id` references `auth.users.id ON DELETE RESTRICT`. Close/deactivate and anonymize; do not cascade away approval or audit history. Retention durations/legal holds remain **OPEN** and automatic purging is prohibited until approved.
- Initial required values: Full Name and Educational Qualifications; the latter must be nonblank before initial approval/publication. Private phone/email are optional and all application reads are denied initially.
- `platform_admin` may remain in the catalog only as unassignable with no application permissions. Initial roles are teacher and campus administrator. Project-owner-only administrator bootstrap, appointment and revocation remain unavailable until a safe operator boundary and recovery are established; campus administrators cannot grant/revoke admin roles.
- Photo upload must stage privately and publish only the selected eligible owner asset; no storage bucket/policy is created here. Public images require MIME, size and dimension validation and random non-sensitive object identifiers. Paid image transformations are not a dependency.
- Directory fields are exactly Full Name, Photo, Designation, Department, Educational Qualifications, Subjects and Biography. Search is restricted to Name, Designation, Department and Subjects; sort Name A–Z. Eligibility also requires active campus/account, published profile, current approved revision, and no suspension/archive.
- Submitted revisions and review/audit/state history are protected by draft migration triggers. These structural protections do not authenticate the trigger caller. Sensitive-change approval, profile transitions and owner role changes remain inaccessible under the zero-grant/no-policy lockdown until transaction identity, authority, event atomicity and runtime-role design are reviewed.
- Archived profiles are terminal. Reinstatement from suspension is an explicit, reason-bearing and audited action; approval of a revision never reinstates a profile.
- RLS remains enabled/forced. The lockdown draft still deliberately has no policies or runtime grants. Do not add permissive policies to make routes/tests pass while the identity boundary is unresolved.
- Arbitrary SQL under a shared runtime credential may forge mutable transaction identity; the absolute identity guarantee remains **NOT DEMONSTRATED**.

