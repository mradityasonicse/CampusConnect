# CampusConnect Complete Database Architecture and Security Research

**Research date:** 2026-12-07  
**Phase status:** Phase 5 database architecture remains **PAUSED**.  
**Implementation-readiness verdict:** **NOT APPROVED**. No reviewed architecture has demonstrated the mandatory arbitrary-SQL identity guarantee.  
**Scope:** Evidence-based architecture research. No SQL, migration, database connection, Supabase setting, application code, frontend code, or test was created or changed.

## 1. Executive summary

CampusConnect has two different security questions that must not be conflated:

1. **Can normal untrusted callers submit SQL or choose another user's identity?** Supabase's built-in Data API, Auth JWT verification, grants, and PostgreSQL RLS are a supported way to prevent ordinary HTTP callers from choosing a victim identity, provided the schema, grants, policies, and functions are configured safely.
2. **If an attacker already has arbitrary SQL execution under a shared database credential, can they impersonate another user?** The documented identity mechanisms reviewed do not prove that they can stop this. Direct FastAPI PostgreSQL access commonly conveys identity through transaction-local settings, which the SQL caller can change. PostgREST's standard pattern also uses a shared database authenticator role, transaction-local JWT claim settings, and `SET LOCAL ROLE`; a caller who already has arbitrary SQL in that execution context can potentially change the claims that RLS reads. Supabase does not document a guarantee that this post-compromise case is prevented.

The best low-cost **candidate** is to retain FastAPI as CampusConnect's API and have it call Supabase's built-in Data API using the original signed-in user's Auth JWT and the public/publishable API key. FastAPI would hold no database password or service-role credential for routine user requests. This removes a shared SQL credential from the normal FastAPI request path and avoids adding a gateway service. It improves the ordinary API threat model, but **it does not satisfy or prove the exact mandatory arbitrary-SQL requirement**. The review explicitly rejects any argument that removing FastAPI's DB password alone proves resistance after SQL compromise.

This candidate also conflicts with an existing approved decision: application-table Data API access is disabled initially and FastAPI mediates application access. The Data API is a public HTTP endpoint; CORS does not stop command-line or server-side clients. A server-only pre-request gate could restrict direct API callers, but it is another database function and secret boundary. It cannot make transaction-local claims tamper-proof after arbitrary SQL has been obtained. Enabling the API or adding such a gate needs owner approval and a security proof; no project setting was changed here.

**Conclusion:** No architecture reviewed earns **APPROVED** or **CONDITIONALLY APPROVED** against the non-negotiable post-compromise requirement. The strict result is **NOT DEMONSTRATED**; the current shared-credential GUC design is **NOT APPROVED**. Keep Phase 5 paused. Do not generate schema migrations or begin database implementation until Supabase's support ticket **SU-584441** receives a substantive technical answer (if any) and a supported architecture passes an adversarial review. No ticket response was present in the repository materials reviewed, and no support request was sent.

## 2. Project context and current status

- **Product:** CampusConnect, initially for one college campus; approximately 1,000 daily users are expected. Daily users are not simultaneous connections or peak request concurrency.
- **Frontend:** Next.js, TypeScript, App Router, Tailwind. Frontend work is separate; this review did not inspect or change frontend source.
- **Backend:** Python FastAPI. Phase 4 provides the application foundation; API standards state that only the health endpoint is implemented. Authentication, teacher APIs, authorization, and database connectivity are not implemented.
- **Database/Auth:** Supabase PostgreSQL and Supabase Auth are the approved technology choices. The local Supabase config and prior readiness review describe PostgreSQL major version 17 locally; hosted-project version, settings, and actual database API exposure were not verified.
- **Data:** The new CampusConnect teacher dataset starts clean. Legacy Teacher Locator data was not accessed or used.
- **Hosting/cost:** Prefer reliable, low-cost existing infrastructure. The repository documents no selected FastAPI production host or verified hosting invoice, so a complete deployment cost cannot be calculated from project materials.
- **Support ticket:** The owner provided reference **SU-584441**. No ticket contents or technical response were found in the project documents reviewed. No external support portal was accessed, and no duplicate ticket was sent.

## 3. Existing owner-approved decisions

These remain authoritative and are not changed by this research:

### Product and data

- One campus at launch; future multi-campus expansion requires a separate schema decision.
- Public visitors can browse/search approved teacher profiles without login. Teacher phone numbers and email addresses are never public. Public data is explicitly allowlisted.
- Teacher registration requires email verification and campus-administrator approval. Campus administrators are the initial authorized decision-makers, campus-scoped and audited. Teachers cannot approve themselves. There is no separate reviewer role at launch.
- After registration approval, teachers manage their own profiles. Full Name and Educational Qualifications changes require approval; prior approved values remain public while those changes are pending. Approved non-sensitive fields, including subjects taught, publish directly. Rejection must preserve the previous approved public values.
- Account closure normally uses deactivation/anonymization; hard deletion is exceptional and controlled. No retention duration is invented. Suspension and reinstatement are separate authorized and audited operations.
- First campus administrator uses a one-time owner-controlled bootstrap.
- Paid AI and AI-related database infrastructure are deferred. Any future paid/recurring feature requires owner approval.
- Legacy Teacher Locator data must never be inspected, accessed, copied, imported, seeded, indexed, matched, migrated, or reused.

### Security

- Supabase Auth owns authentication credentials; never duplicate passwords, password hashes, refresh tokens, or Auth secrets in application tables.
- FastAPI verifies incoming Supabase JWTs and manages application authorization. Never trust request-supplied user IDs or user-editable metadata as identity/privilege evidence.
- PostgreSQL RLS is mandatory. Application access is least-privileged and must not use `BYPASSRLS` or a table-owner/superuser identity for routine operations.
- Service-role/secret keys are backend-only, are not routine end-user identity, and cannot be exposed to the frontend.
- The initial approved architecture says FastAPI mediates application access and direct Data API access to application tables remains disabled. Any exception requires explicit security review.
- Verified identity must be bound to each protected transaction without cross-request pool leakage. The concrete identity mechanism is not approved.
- Do not create public unrestricted administrative RPCs. Privileged operations must be separately authorized, scoped, and audited.

### Mandatory arbitrary-SQL requirement

The exact owner requirement is:

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

This is stronger than normal row authorization and stronger than preventing users from changing an ID in an HTTP request. Removing the credential from a service changes the attack surface; it does not prove that arbitrary SQL under a shared database execution identity is safe.

## 4. Documents reviewed and source-of-truth reconciliation

The following documents were reviewed. The seven primary requested documents were present. Additional relevant identity research files were also present and reviewed. No missing filename was found in the requested list.

1. `backend/docs/database-requirements.md`
2. `backend/docs/database-security-governance-decisions.md`
3. `backend/docs/database-identity-and-rls-security-design.md`
4. `backend/docs/database-strong-identity-final-decision-framework.md`
5. `backend/docs/database-implementation-readiness.md`
6. `backend/docs/database-supabase-data-api-architecture-review.md`
7. `backend/docs/api-standards.md`
8. `backend/docs/database-strong-identity-boundary-comparative-research.md`
9. `backend/docs/database-strong-identity-boundary-architecture-review.md`
10. `backend/docs/database-strong-identity-boundary-verification-addendum.md`
11. `backend/docs/database-identity-mechanism-deep-review.md`
12. `backend/docs/supabase-strong-identity-support-inquiry.md`

The existing decision framework already records **NOT APPROVED** and a database implementation hold. The prior Data API review calls FastAPI-to-Data-API a lower-cost candidate but also says the strict arbitrary-SQL guarantee is not demonstrated. This report resolves the point more explicitly: the candidate removes FastAPI's routine SQL credential but does not satisfy the owner's stated post-compromise property, because the supported PostgREST/RLS pattern still relies on transaction-scoped role/claim context inside a shared database execution service. The existing Data API-disabled owner decision also remains in force. No earlier approval is silently reversed.

The schema and readiness documents describe proposals/checklists, not installed tables or tested policies. API standards document planned Bearer authentication; they explicitly state authentication and domain endpoints are not implemented. No application behavior was inferred from those documents.

## 5. Threat model and security-property distinctions

### In-scope attacker capabilities

The mandatory attacker has arbitrary SQL execution under a shared application/database credential or role used for protected work. Depending on the selected design, that may include direct `SET`/`set_config`, queries permitted to that role, `SET ROLE` where membership grants allow it, and invocation of functions the role can execute. The attacker is not assumed to have PostgreSQL superuser, Supabase organization-owner access, or Auth signing private keys.

### Distinct security properties

| Property | Meaning | Achieved by merely adding Auth JWT + RLS? |
|---|---|---|
| Prevent SQL execution | Use a narrow API and safe queries/functions so untrusted callers cannot submit arbitrary SQL. | Often, for ordinary callers; depends on exposed RPCs and code safety. |
| Limit damage after SQL execution | The compromised SQL role has little privilege, no ownership, no `BYPASSRLS`, and cannot perform broad writes. | Partly; least privilege helps, but it does not authenticate a forged RLS subject. |
| Remove a FastAPI-held shared DB credential | FastAPI sends HTTP requests to Data API instead of opening a DB session. | Yes, if no direct DB fallback or privileged alternate path remains. |
| Resist identity forgery after arbitrary SQL | Attacker can run arbitrary SQL in a shared database execution context and still cannot change the effective RLS subject. | **Not demonstrated.** Mutable GUC claims and role context are part of standard PostgREST patterns. |

Do not treat the first three properties as proof of the fourth.

## 6. Existing schema design assessment

No replacement schema is proposed. The approved plan names 14 core application tables plus Supabase-managed `auth.users`; optional features are deferred as noted.

| Planned entity | Role in architecture | Assessment relevant to access control |
|---|---|---|
| `campuses` | Root of campus scope and location/catalog relationships. | Keep campus identifiers authoritative; user-supplied campus IDs are filters only, never proof of access. |
| `app_users` | Minimal application account linked to `auth.users.id`. | No credentials duplicated. Account state must be checked for active/closed status. Proposed Auth deletion cascade conflicts with retained-history restrictive references and needs a reconciled deletion procedure. |
| `app_roles` | Controlled role catalog. | Initial keys include teacher, campus_admin, platform_admin; student and separate reviewer roles are deferred. Catalog writes are privileged. |
| `user_role_assignments` | Campus/global role grants with grant/revoke attribution. | Partial uniqueness predicates, non-self grant, trusted grant/revoke path, and atomic audit are specified. No role should come from client-editable metadata. |
| `departments` | Campus academic catalog. | Composite same-campus keys support referential integrity. |
| `designations` | Campus title catalog. | Must not be conflated with authorization roles. |
| `subjects` | Campus subject/specialization catalog. | Teacher-subject edits are direct teacher-managed but must remain same-campus and constrained. |
| `buildings` | Campus location parent. | Coordinate and campus constraints support valid location references. |
| `rooms` | Campus/building room details. | Composite FK prevents cross-campus building/profile references; room exposure remains a privacy/safety decision. |
| `teacher_profiles` | Teacher publication/suspension anchor and published-revision pointer. | Publication state is separate from revision review status. Public visibility must require all active/approved conditions, not a single flag. |
| `teacher_profile_revisions` | Draft, submitted, approved/rejected snapshots and lineage. | One combined draft-or-pending revision; submitted revisions immutable; only Full Name and Educational Qualifications are initially sensitive. Selective merge/current-public projection requires detailed transaction/concurrency proof. |
| `teacher_revision_subjects` | Normalized subject relationships for each revision. | Same-campus composite keys, immutable submitted links, and concurrency-safe subject-count rule are required. |
| `profile_review_events` | One terminal review decision per submitted revision. | `UNIQUE(revision_id)`, reviewer/admin actor identity, no-self-approval, campus-scoped authority, teacher-visible `teacher_message`, restricted `internal_notes`, append-only history. |
| `admin_audit_events` | Privileged actions and role-change audit trail. | Append-only, sensitive and restricted. Polymorphic `entity_id` needs event-specific references for integrity. FK `SET NULL` and data-retention choices need implementation review. |

The plan additionally describes optional `teacher_favorites`, `feedback_reports`, `notifications`; deferred AI tables (`ai_conversations`, `ai_messages`, `ai_usage_events`); and deferred `search_events`. They must not be included in launch migrations without their own product/privacy/retention approval. AI is explicitly deferred.

### Relationship and integrity readiness

The plan supports `auth.users.id → app_users.id → teacher_profiles`, campus-scoped role assignments, campus-owned catalog/location records, profile-to-many revisions, revision-to-subject joins, and zero-or-one review event per revision. Composite candidate keys/FKs are intended to keep departments, designations, subjects, buildings, rooms, profiles, and revisions on the same campus. Unique constraints and indexes cover active role assignments, single active revision, revision number, primary subject, and review event uniqueness.

These are sound conceptual foundations, but they are not implemented or verified. Remaining design risks carried forward from the readiness review include: Auth-user hard deletion vs retained history; trusted Auth-to-`app_users` provisioning; lock-safe revision numbering/subject counts; exact sensitive-field merge semantics under concurrent edits; pending approval behavior if a future configurable policy changes; public directory sort/index support; and owner decisions on retention, required fields, room visibility, and bootstrap recovery. Do not infer that the schema itself solves the identity boundary.

## 7. Architecture A — FastAPI directly to PostgreSQL with shared credential

### Normal operating flow

FastAPI verifies the user's Supabase JWT, opens a PostgreSQL transaction through its connection pool, sets a user/campus claim in transaction-local settings, and executes queries as a least-privilege non-owner role. RLS reads the setting/helper and applies row rules. Transaction-local scope is useful for preventing ordinary pooled-connection state from leaking after commit or rollback.

### Threat findings

- PostgreSQL documents that many session parameters can be changed by ordinary users and exposes `set_config` for setting values locally. If the RLS subject comes from a mutable custom claim setting, a caller that can run arbitrary SQL under the same role can replace the subject during its transaction.
- If the shared login is allowed to `SET ROLE` into `authenticated`, a role membership path can expand the roles that SQL can assume. Membership `SET` options must be audited; never grant membership to admin, owner, superuser, or bypass roles to the runtime login.
- RLS is bypassed by superusers and roles with `BYPASSRLS`; table owners normally bypass as well. A non-owner, non-`BYPASSRLS` role is essential but still cannot authenticate a mutable `user_id` GUC.
- Transaction-local settings and rollback/pool reset address cross-request leakage. They do not prove which actor chose the setting. Rollback, timeout, cancellation, retry, connection reuse, and transaction-pool behavior still need tests.
- Parameterized statements, safe ORM usage, SQL allowlists, and avoiding dynamic SQL reduce the chance of arbitrary SQL. They are preventive controls; they do not satisfy the owner's requirement after arbitrary SQL has already been achieved.

**Verdict:** **FAIL / NOT APPROVED** against the mandatory property when RLS trusts a caller-set transaction claim. FastAPI JWT verification + GUC + RLS is not an adequate post-compromise identity boundary. No FastAPI database connection was created or tested in this research.

## 8. Architecture B — FastAPI calls Supabase Data API with original user JWT

### Supported normal request pattern

Supabase documents its Data API as PostgREST and supports use either from a client or alongside an application API server. A conventional FastAPI-mediated request can use a publishable project key in `apikey` and the signed-in user's original Supabase Auth token in `Authorization: Bearer ...`. FastAPI validates the token for its own routes, forwards it unchanged for a user-scoped Data API request, and Supabase's API verifies it and applies its normal Auth/RLS mapping. The key identifies the project; the bearer JWT identifies the Auth user.

This avoids a FastAPI PostgreSQL password and direct SQL connection in the routine request path. It adds an HTTP hop and restricts FastAPI to Data API-exposed schemas, grants, and approved REST/RPC operations. A request-scoped HTTP client/header pattern is required; never store each incoming user's bearer token in mutable global client state shared with concurrent requests.

### What it does and does not solve

- **Helps:** Removes a database password from normal FastAPI request handling. A normal REST caller cannot choose a different `sub` just by changing a URL/body user ID if the JWT is properly verified and RLS uses verified Auth claims.
- **Does not prove:** The shared PostgREST database execution role is invulnerable if arbitrary SQL executes under it. PostgREST documentation describes role selection (`SET LOCAL ROLE`) and request JWT claims in transaction-scoped settings. PostgreSQL permits many settings to be changed by ordinary SQL roles. An attacker who truly has arbitrary SQL in that shared execution context may be able to alter the context RLS reads; the hosted Supabase internals and mitigations for this compromise case are not documented as a guarantee.
- **Does not do:** Preserve a FastAPI-only access path by itself. If the Data API is enabled and an object has `authenticated` grants/policies, any caller with a valid user JWT and publishable key can make direct HTTP calls to that endpoint. The publishable key is intentionally public. CORS does not block curl, scripts, or server-side requests.
- **Requires:** RLS enabled on every exposed table/view; least-privilege grants; explicit column-safe views/projections; a restricted API schema; no broad `SELECT *`; no unsafe RPC; active database role/account checks to avoid stale JWT privilege; rate limits and abuse controls; no service-role/secret key for routine calls.

**Verdict:** A supported and lower-cost candidate for the **ordinary API threat model**, but **NOT DEMONSTRATED** against the exact post-compromise requirement. Removing a FastAPI-held credential is not counted as proof of resilience after arbitrary SQL inside PostgreSQL.

## 9. Architecture C — Data API with a server-only pre-request gate

Supabase documents a PostgREST pre-request function that runs after request-scoped settings are set and before the main REST/RPC query. Documentation describes checking additional API keys, rate limiting, and restricting API objects. A CampusConnect-specific server-only high-entropy request credential could be considered to reject direct browser/client API calls while FastAPI forwards the key plus the user's original JWT.

### Potential benefits

- Adds a request-origin/application-server check without operating a separate gateway VM.
- Could preserve FastAPI as the intended sole path for business operations even if the Data API is enabled to FastAPI.
- The additional key is not the Auth identity. RLS still must use the individual signed JWT and enforce all authorization.

### Risks and unresolved proof

- This requires a database function, safe secret verifier/storage, rotation, logs that redact the header, and strict function execute/ownership controls. Supabase's example pre-request logic uses a `SECURITY DEFINER` function; PostgreSQL requires hardened owner, `search_path`, and selective `EXECUTE` privileges.
- CORS is not the gate. The gate must reject non-FastAPI requests at the server side. The public/publishable key alone cannot provide that distinction.
- The gate proves at most that a request presented a shared server credential. It does not cryptographically bind the Auth user's `sub` to a database principal, and it does not prevent SQL from changing request GUC identity after arbitrary SQL is running.
- Supabase documentation does not prove this exact authenticated-user + FastAPI-only gate against SQL injection, arbitrary SQL, forged request settings, compromised backend secrets, or unsafe definer-function invocation. The exact approach is not built or tested here.
- A gate failure, stale secret, or outage should fail closed; there must be no automatic fallback to direct PostgreSQL or a service-role key.

**Verdict:** Potentially useful as **direct API access containment**, not as a solution to the mandatory arbitrary-SQL identity property. **NOT DEMONSTRATED** until a separate adversarial proof and owner approval. It is not necessary to add a separate hosting service, but it adds database/secret operations.

## 10. Architecture D — Frontend directly calls Data API

This is Supabase's standard two-tier option: the browser sends the public/publishable key and the signed-in user's Auth JWT directly to the Data API; the API validates the JWT and RLS applies. It has the fewest application hops and can avoid backend DB credentials entirely.

Risks for CampusConnect:

- The user can call every table/view/function exposed to that role without going through FastAPI. Any business rule enforced only in FastAPI can be skipped. Therefore all authorization, workflow transitions, immutable revisions, campus scope, privacy, abuse limits, and audit integrity must be enforced at the database/API boundary.
- This conflicts with the existing FastAPI-mediated application access and “Data API disabled initially” approval. Adopting it requires owner approval and would change the interface used by the partner frontend, which is outside this task.
- It still does not establish that an attacker with arbitrary SQL execution under a shared PostgREST database role cannot change the transaction claims used by RLS.

**Verdict:** A documented normal-client architecture, but **not appropriate to select for CampusConnect under the current approved access boundary**, and it does not satisfy the strict arbitrary-SQL guarantee as evidenced here.

## 11. Architecture E — Separate identity gateway or database proxy

A gateway can terminate FastAPI HTTP requests and open the database transaction, but if it uses one shared database login and sets a caller-supplied subject in GUCs, it merely relocates the same vulnerability. SQL injection or arbitrary SQL in the gateway with that credential can manipulate the identity context or invoke overprivileged functions.

A gateway could be stronger only if it introduces a separate, independently validated identity proof that the database trusts and the compromised shared SQL credential cannot forge. No such Supabase-supported, low-cost reference architecture was found in public documentation. A gateway also introduces another deployment, patching, availability, monitoring, incident-response, and connection-pool boundary. For approximately 1,000 daily users, no evidence justifies a standalone paid gateway when the identity property is still unresolved.

**Verdict:** Not recommended by itself. No separate gateway should be added unless it supplies a proven identity boundary that the built-in Data API or a supported Supabase mechanism cannot provide.

## 12. Architecture F — Other supported Supabase/PostgreSQL mechanisms

### Per-user PostgreSQL roles

PostgreSQL supports individual login roles and controlled role memberships. Supabase Database Token Access is documented as public alpha for project team members, approved OAuth applications, and jobs. Member access rules allow people to assume existing login roles; they do not create a distinct DB role for each ordinary `auth.users` person. Public docs do not establish Auth-user credential lifecycle, unique per-user pooling, or prompt revocation for a teacher portal. It is not a confirmed fit.

### Database-side asymmetric Auth JWT verification

Supabase documents JWKS and asymmetric JWT signing for application-side verification. The reviewed public docs do not establish a supported PostgreSQL 17 mechanism that independently validates Auth ES256/RS256 JWT signatures, claim shape, issuer, audience, expiry, rotation, and revocation for arbitrary FastAPI database connections. `pgjwt` is deprecated on Supabase PostgreSQL 17 and is not documented as the required asymmetric JWKS verifier. Supabase says `pgsodium` is pending deprecation and does not recommend its use as a platform design shortcut. No unsupported extension or customer-maintained crypto function is recommended for production.

### Direct PostgreSQL with Supabase's server middleware

Supabase documents a server middleware pattern for Node/Deno that verifies claims, injects them transaction-locally, and switches to `authenticated`/`anon`. This is evidence that the standard Postgres+RLS pathway is supported for normal server requests. It is not a FastAPI/Python implementation contract and does not promise resistance to arbitrary SQL using the same credential. It therefore cannot be treated as an answer to the exact owner requirement.

**Verdict:** No publicly documented Supabase feature found for ordinary Auth users provides a unique database principal or a post-compromise, unforgeable identity assertion under shared arbitrary SQL execution. Vendor ticket confirmation remains important.

## 13. Deep security findings

### JWTs and user identity

- Supabase supports legacy HS256 and newer asymmetric signing-key workflows. For asymmetric signing, FastAPI can verify with project JWKS public keys without holding signing private material.
- FastAPI must validate algorithm allowlist, signature, issuer, audience where configured, expiration, not-before if present, and well-formed subject. Key ID/rotation and cached-key revocation latency must be accounted for. Fail closed for unknown key or invalid claims; never log bearer tokens.
- Use only the verified `sub` as identity. Never trust request body/path/query user IDs, email strings, or user-editable Auth metadata for roles. Prefer current role/account status from database state over stale signed role claims.
- For Data API calls, preserve the original access token as a request-scoped bearer token. Do not create a new JWT with copied user claims. Keep `apikey` and `Authorization` semantics separate. Do not forward refresh tokens.
- Supabase's API validates JWTs for its own request path, but a valid JWT is not a cure for a compromised SQL context if the SQL attacker can replace the claims read by RLS after verification.

### PostgreSQL role switching and GUCs

- PostgREST authenticates signed claims, maps the request to a database role (commonly `anon`/`authenticated`), and uses transaction-scoped request settings. The single database authenticator login is a service mechanism, not an end-user-specific login.
- PostgreSQL documents many session parameters as user-settable; local transaction scope changes duration, not authenticity. GUCs containing a user ID or request claim are values, not cryptographic proof.
- `SET ROLE` can only assume a role allowed through role membership `SET` grants; audit membership chains, `INHERIT`, `SET`, `ADMIN`, and role attributes. Do not grant the runtime credential the ability to assume privileged roles. `SET SESSION AUTHORIZATION` is more privileged and must not be available to an application role.
- RLS applies only after object privileges allow access. It defaults to deny if enabled with no policies, but is bypassed by superuser, `BYPASSRLS`, and normally table owner. RLS does not constrain whole-table operations such as `TRUNCATE` and `REFERENCES`; don't grant them to app/API roles.

### Function and RPC boundary

- Supabase Data API exposes granted functions as RPC. Any function callable by a user is part of the public attack surface even if the frontend never invokes it.
- RLS does not automatically protect function code. A `SECURITY INVOKER` function runs with caller rights; a `SECURITY DEFINER` function runs as owner and can become a confused deputy or bypass RLS. PostgreSQL recommends a safe fixed `search_path`, excluding user-writable schemas, careful handling of `pg_temp`, and revoking default public execute privileges before selective grants.
- Dynamic SQL, caller-controlled identifiers, user ID/campus ID arguments treated as identity, broad return sets, and generic SQL-running functions are prohibited for the planned application API.
- A function that sets identity from an input argument or GUC is not an identity verifier. An unsafe exposed RPC can negate the benefit of the otherwise structured PostgREST surface.
- Review every default privilege: public schema table and function defaults have historically been broad. Supabase's exposure rollout does not necessarily revoke existing grants. Explicitly inspect and revoke as needed before any hosted access is enabled.

### RLS and application authorization

- Public visitor access is a narrow approved projection only. Include only approved, active, published, unsuspended/unarchived teacher data and active campus/account. Never include teacher email/phone, drafts, pending/rejected revisions, internal notes, audits, or account details.
- Teacher/applicant policies match `auth.uid()` to the owner and enforce application-account state and registration approval. Missing user subject must deny private rows; avoid permissive `OR auth.uid() IS NULL` clauses.
- Campus-admin operations re-check active campus-scoped assignments in current database state, reject self-approval, require a valid pending state, and write an immutable audit/review event atomically.
- A policy based on `auth.uid()` uses request claims. This is robust against a normal HTTP client changing an ID parameter because the API validates the JWT; it is not a demonstrated defense against arbitrary SQL that can rewrite the claim context.
- Row-level security does not provide column-level privacy. Use grants/projections/serialized response schemas to protect internal notes and private contact fields.

### Tokens, suspension, and revocation

- A JWT remains valid until expiry unless the verifier/API also performs a revocation or account-state check. Do not assume account suspension instantly invalidates all extant bearer tokens.
- Supabase signing-key documentation describes key rotation and caches; external verifiers can have a bounded stale-key window. Define the acceptable window and verify how the chosen SDK refreshes JWKS.
- Check account status and current campus-admin assignments in database-backed policies/functions. Define whether ban/revocation events terminate existing sessions or only block subsequent API/database actions. No hosted behavior was tested.

## 14. Data API direct-access analysis

### Can a user call it directly?

Yes. The Data API is an internet HTTP REST endpoint. If it is enabled and the user's API role has SQL grants to an exposed object, a caller with a valid Auth JWT and the project publishable key can make a direct HTTP request. The publishable key is intentionally public, so it is not a server-only barrier. A caller can use curl or another server regardless of CORS. FastAPI cannot be made the sole path merely by keeping the frontend code pointed at FastAPI.

### What can be done about it?

1. **Keep Data API disabled / no application grants.** This preserves the approved initial boundary but means FastAPI cannot use this API for application data. Keep the existing database work paused while using a different reviewed route.
2. **Intentionally permit direct authenticated API use.** This is Supabase's common model, but changes the owner-approved access boundary. All business-critical validation and authorization must then live in RLS/database constraints and exposed operations; FastAPI becomes optional orchestration for those data actions. Owner approval is required.
3. **Enable a tightly scoped API surface and use a server-only pre-request gate.** A random server credential can be required in a header and validated before the REST/RPC query. This may block ordinary direct callers while allowing FastAPI, but it adds a secret, function, rotation and privileged-function risk. It cannot be treated as a cryptographic user identity boundary and has not been proven against arbitrary SQL/context manipulation.

If a gate is considered, do not use the `service_role`/secret API key as the gate or request identity. It bypasses RLS. Keep the user JWT as the `Authorization` identity and enforce RLS independently. A gate denial should fail closed. CORS is not a replacement. A gate is not owner-approved or implemented.

## 15. Adversarial scenario assessment

**Evidence standard:** no CampusConnect database or security test exists. “FAIL (design-level)” means the described architecture cannot satisfy the property under the stated attack capability, based on documented mechanisms and technical inference; it does not mean a penetration test was run. “NOT DEMONSTRATED” means needed database objects, grants, policy behavior, or platform details are absent/unverified.

| # | Attack scenario | Result | Expected control / evidence | Remaining limitation |
|---:|---|---|---|---|
| 1 | Teacher A requests Teacher B's private profile. | **NOT DEMONSTRATED** | Planned owner-based RLS using verified subject; the schema and policies are not implemented. Supabase documents Auth/RLS integration. | Requires deployed, tested policies and grants; no test run. |
| 2 | Teacher A changes the user ID in an API request. | **NOT DEMONSTRATED** | FastAPI must ignore supplied IDs; Data API RLS must bind owner to signed `sub`. | No FastAPI auth or RLS exists; direct database path remains unapproved. |
| 3 | Teacher A changes campus ID in a request. | **NOT DEMONSTRATED** | Current campus role lookup plus composite same-campus FKs. | No deployed role assignment/RLS/FKs; request-supplied campus is not proof. |
| 4 | Teacher A approves their own application. | **NOT DEMONSTRATED** | Trusted actor-owner comparison in database decision path; no-self-approval and append-only audit are planned. | No function/constraints/tests deployed; API-only checks are insufficient. |
| 5 | Campus administrator approves a teacher from another campus. | **NOT DEMONSTRATED** | Check active admin role assignment against target profile campus in same transaction. | Single campus is approved for launch, but campus scoping remains a required invariant and no implementation exists. |
| 6 | Suspended account uses an unexpired JWT. | **NOT DEMONSTRATED** | RLS checks current account/profile status; approval cannot clear suspension. | JWT expiration/revocation delay and hosted Auth behavior remain unverified. |
| 7 | Two users make concurrent requests through a reused HTTP client. | **NOT DEMONSTRATED** | Per-request bearer headers/client context; no shared mutable auth state; concurrency tests. | No Data API client code exists. Header/token leakage risk must be tested. |
| 8 | User calls Supabase Data API directly instead of FastAPI. | **FAIL** for strict FastAPI-only routing if Data API grants are enabled without a gate; current approved setting is disabled. | Public publishable key is intentionally visible; CORS does not block non-browser clients. | Hosted exposure state unknown. A server-only pre-request gate is only a proposal and must be proven. |
| 9 | Attacker calls exposed RPC with manipulated inputs. | **NOT DEMONSTRATED** | Expose only narrow functions, validate actor from verified context, restrict EXECUTE, audit effects. | No function inventory/execute grants exist yet; exposed unsafe RPC could bypass application checks. |
| 10 | Attacker changes transaction-local identity settings. | **FAIL (design-level)** where a shared SQL role can execute SQL and RLS trusts those settings. | PostgreSQL documents mutable local settings; PostgREST uses request claim context transaction-locally. | Stronger DB-bound identity proof is not documented; no live attack test performed. |
| 11 | Attacker obtains arbitrary SQL under a shared DB role. | **FAIL / NOT APPROVED** for direct FastAPI shared credential design; **NOT DEMONSTRATED** for Supabase-hosted PostgREST internals. | GUC/role mechanics permit a context-forgery path in the general documented model; no Supabase guarantee for this post-compromise condition was found. | Exact hosted internal grants/protections need Supabase confirmation and adversarial proof. This is the mandatory blocker. |
| 12 | Attacker invokes an unsafe `SECURITY DEFINER` function. | **FAIL** if exposed definer function accepts forgeable identity or has unsafe grants/search path; current project state **NOT DEMONSTRATED**. | PostgreSQL documents definer privilege escalation/search-path hazards and default PUBLIC execute concerns. | No CampusConnect functions exist. Every future definer function requires focused review. |
| 13 | Application accidentally uses an elevated service-role/secret credential. | **FAIL** for that request path: Supabase documents `BYPASSRLS` on the service role. | Owner requires no routine service role and backend-only secrets. | No runtime secrets/config were inspected or used; deployment scanning and isolation remain future gates. |
| 14 | Unauthorized user attempts to retrieve private teacher fields. | **NOT DEMONSTRATED** | Explicit projections/column grants must exclude phone/email/internal notes and nonpublic revision fields. | No API schemas, views, or grants exist; RLS alone is not column privacy. |
| 15 | Revoked campus administrator attempts an operation. | **NOT DEMONSTRATED** | Look up current active role assignment in DB, not only stale JWT app metadata. | Revocation/active-token behavior and query policy are not implemented. |
| 16 | A DB connection is reused across different user requests. | **FAIL** if session-level context is retained; transaction-scoped pattern reduces normal leakage but is untested. | PostgREST docs describe transaction-scoped settings; direct FastAPI pool handling must rollback/reset on all paths. | Transaction scope protects lifetime, not authenticity. Test commit/rollback/error/cancel/retry with actual pooler. |
| 17 | Function executes without valid authenticated context. | **NOT DEMONSTRATED** | Missing/invalid JWT should fail at API; RLS must deny private access when subject is null. | Public projection exception must be narrow; no policies/functions exist. |
| 18 | Attacker attempts cross-campus data access. | **NOT DEMONSTRATED** | Campus-scoped authorization plus composite FKs and RLS; do not rely on campus request param. | No data or policies; all direct-ID and nested relationship paths need tests. |
| 19 | Attacker changes approval/publication state directly. | **NOT DEMONSTRATED** | Restrictive column/table grants and trusted state transitions; append-only events; audit. | No implementation; table writes could be overbroad if default grants are not reviewed. |
| 20 | Attacker edits an immutable submitted revision. | **NOT DEMONSTRATED** | Draft-only edit permission, submitted row/join immutability, append-only review event. | Enforcement triggers/grants/operations are planned only; no test ran. |

No row above is reported as experimentally tested. No pass result is claimed for an unimplemented CampusConnect control.

## 16. Architecture comparison

| Architecture | Identity trust boundary | Shared credential exposure | Arbitrary SQL risk | RLS reliability | Direct API bypass risk | Complexity | Recurring cost | Performance | Security verdict / fit |
|---|---|---|---|---|---|---|---|---|---|
| **A. FastAPI → direct PostgreSQL** | FastAPI-verified JWT copied into DB transaction context. | High: FastAPI holds a shared DB login. | High: SQL caller can alter GUC; role switching/function grants may expand access. | RLS works for valid normal requests if context is authentic, which is the unresolved piece. | None through Data API if kept disabled; API business path still FastAPI. | Medium implementation, high security burden: driver/pooler/transaction/claims. | No separate API fee; existing DB/compute + existing FastAPI host. | Fewest network hops; direct queries efficient. | **NOT APPROVED.** Fails the strict context-forgery property. |
| **B. FastAPI → Data API + original JWT** | Supabase API verifies per-user signed JWT; RLS sees user claims for normal requests. | Low in FastAPI: no DB password if designed without fallback. Supabase's internal PostgREST role remains a separate shared service execution context. | Normal REST surface is constrained; strict arbitrary SQL under shared PostgREST context is not proven safe. Unsafe RPC remains a risk. | Strong documented ordinary Auth/RLS path if grants/policies correct. | Yes, if tables/views are granted; publishable key is public. | Medium; one more HTTP boundary, explicit schema/grants/RLS. | Data API requests included; no gateway charge. Existing Supabase and FastAPI costs remain. | Extra HTTP hop; generated REST query can avoid custom ORM SQL. Avoid N+1. | **Best low-cost candidate for normal request threats; NOT DEMONSTRATED** for mandatory post-compromise threat. Existing disabled-API approval conflicts. |
| **C. FastAPI → Data API + server-only pre-request key** | User JWT remains user identity; extra key indicates trusted backend route. | No FastAPI DB password; adds a shared HTTP gate secret. | Gate can block direct REST entry but does not make DB transaction claims immutable after SQL execution. Pre-request/definer security risks. | Same RLS as B; gate is additive, never replacement. | Potentially reduced if gate works and secret remains private; not proven. | Medium-high due DB function, secret lifecycle, failures/logging. | No separate service needed; adds operational work. | Small per-request check; measure. | **NOT DEMONSTRATED.** Possible access containment, not identity solution. |
| **D. Frontend → Data API directly** | Auth JWT validated by Supabase; RLS protects ordinary user requests. | No FastAPI DB credential for those requests. | Ordinary REST cannot submit arbitrary SQL, but unsafe RPC functions and strict post-compromise scenario remain. | Documented common pattern when grants/RLS are correct. | Direct API is the architecture, so FastAPI controls are bypassed by design. | Low backend complexity; more logic must be DB/RLS-enforced. | Lowest infrastructure cost; no extra gateway. | Fewest hops. | **Not selected:** conflicts with FastAPI-mediated approval and partner frontend scope; strict SQL property unproven. |
| **E. Separate gateway/proxy** | Depends on gateway identity proof. | Usually still holds shared DB credentials; risk moves to gateway. | Arbitrary SQL inside gateway can alter the same mutable context. | Can use RLS but only if assertion is trustworthy. | Depends on route design. | Highest operational complexity and extra failure mode. | Additional hosting/monitoring; amount depends on provider and sizing. | Extra network hop. | **Not recommended by itself.** No evidence justifies it at 1,000 daily users. |
| **F. Per-Auth-user PostgreSQL principals / DB JWT verifier** | Unique database login or independently verified signature could be stronger in principle. | Could reduce shared credential use if truly one principal per user; otherwise not. | Might contain compromise to one user if supported/implemented correctly. | Potentially strong if identity cannot be overridden. | Depends on API exposure. | High lifecycle, key rotation, provisioning and pooling burden. | Unknown; no supported CampusConnect fit/cost verified. | More auth/connection overhead. | **NOT DEMONSTRATED:** Supabase public docs do not establish ordinary Auth-user DB principals or PG17 supported asymmetric Auth-JWT verifier. |

Ranking supported by evidence: B is the lowest incremental-cost and most practical **candidate** for ordinary request security, while A has lower query-path overhead. Neither is the best overall fit under the mandatory property because neither has proven the post-arbitrary-SQL identity guarantee. E adds cost/complexity without solving identity on its own.

## 17. Performance, reliability, and scale

### What is known

- Supabase describes Data API as a thin PostgREST layer over PostgreSQL and states that the API can serve high concurrent request volumes. This is a platform capability statement, not a workload guarantee for this project.
- Supabase pricing currently includes unlimited API request counts on Free/Pro, subject to other usage quotas and platform limits. Data transfer, storage, compute, and plan reliability features are separately relevant.
- Connection pooling reduces the number of database sessions needed for short-lived web requests. Supabase supports direct, shared, and dedicated poolers with different semantics. Transaction-pooling session-state limitations matter for GUC/session-based designs.

### Reasonable architecture expectations (not benchmarked)

- FastAPI→Data API adds one internal HTTP request and JSON serialization relative to a direct DB query. The extra hop should be acceptable for many ordinary page operations, but not assumed free for every search operation.
- Use compound selects/relationships or batched APIs to avoid one REST call per row (N+1). Select only fields needed. Enforce pagination limits (CampusConnect API standards cap at 100), indexes for filters/sorts, and bounded result size.
- 1,000 daily users is not enough information to size concurrency. Peak-hour bursts, search request frequency, payload size, image traffic, and database query patterns must be measured using synthetic records.
- Public directory endpoints need rate limits, abuse detection, cache rules, and invalidation on suspension/unpublish. PostgREST pre-request checks may help only for requests that actually use that API; FastAPI can also rate-limit its own entry points.

### Reliability controls needed later

- FastAPI must use explicit connect/read timeouts and bounded retry only for idempotent operations. Do not retry non-idempotent writes without an idempotency contract.
- Apply backpressure when Data API/database is unavailable; return a safe service error. Do not silently fall back to direct PostgreSQL or service-role credentials.
- Define whether public reads can use cache and how quickly suspension/reinstatement invalidates it.
- Protect bearer tokens from logs, traces, exception dumps, URLs, and shared mutable HTTP client state.
- Run load tests and query-plan checks only in a separately authorized implementation-validation task; none were run in this research.

## 18. Cost comparison

Prices below are official public USD list figures checked 2026-12-07; they do not include taxes, currency conversion, chosen region, actual compute sizing, or existing organization credits. The actual CampusConnect plan/hosting invoice is unknown.

| Component/option | Current cost evidence | CampusConnect implication |
|---|---|---|
| Supabase Data API | Supabase pricing lists unlimited API requests on Free and Pro; no separate Data API per-request charge was listed. | B/C/D do not require a separately hosted API gateway, but compute, storage, egress, and plan features still apply. |
| Supabase Free | $0; 500 MB database, 5 GB egress, two active projects limit, project may pause after a week of inactivity; no automatic backups. | Suitable for development/prototype; poor default for a public production launch with availability and recoverability needs. |
| Supabase Pro | Starts at $25/month; first project included; plan includes 250 GB egress and daily backups with 7-day retention. Compute and excess usage/plan details must be checked for the actual org. | More credible low-cost production baseline if project-owner requirements need no pause and daily backup; not automatically a reliability SLA. |
| Supabase Team | Starts at $599/month; offers additional governance/support and 14-day daily backups. | Not justified solely by 1,000 daily users or Data API choice based on current evidence; may be required for organizational controls the owner needs. |
| FastAPI hosting | The repo/docs do not identify a provider or plan. | Existing cost applies to all FastAPI-preserving options. Cannot calculate total monthly cost here. |
| Direct PostgreSQL vs Data API | No separate API usage cost identified; both use the same Supabase project/database compute and egress model. | Data API adds network/request overhead, not a distinct service subscription according to reviewed price page. |
| Separate gateway/proxy | No chosen vendor or sizing. A Fly.io small shared VM price page lists 256 MB shared-cpu-1x at about $2.02/month, before storage/network/logging and with no claim it is adequate for production. Render's free web services are explicitly not for production and spin down. | A production gateway adds some recurring compute/ops cost; exact amount cannot responsibly be asserted without provider, region, capacity, redundancy, and monitoring requirements. No gateway is recommended now. |
| Monitoring/logging | Supabase Free lists one-day API/database log retention; Pro lists 7-day logs; log drains are paid add-ons. | Keep logs minimal and redact tokens/private fields. Whether longer retention is needed remains a privacy/operations decision. |
| Backup and recovery | Supabase recommends regular export/off-site backups for Free. Pro daily backups are retained 7 days; PITR is an extra paid option shown at $100/month per 7-day retention window. | Recovery requirements may determine plan choice more than Data API vs direct DB. Do not assume Free provides adequate production recovery. |

**Cost classifications:**

- Lowest incremental infrastructure cost while preserving FastAPI: B (built-in Data API) if its access boundary is approved; it adds no separate gateway service.
- Lowest operational complexity: D (direct frontend Data API), but it conflicts with approved FastAPI mediation and makes database controls responsible for all business logic; therefore not selected.
- Lowest complexity among FastAPI-mediated alternatives: A is simpler network-wise, but not secure enough for the mandatory requirement. B adds API-client/header and schema governance complexity.
- Best security evidence for ordinary user requests: Supabase Auth JWT + Data API + correctly configured grants/RLS is well documented.
- Best evidence for the exact arbitrary-SQL requirement: none of the reviewed options.
- Lowest-cost option that is **also proven compliant**: none currently identified.

## 19. Security gaps and implementation blockers

1. **High / blocking:** No demonstrated identity boundary prevents impersonation after arbitrary SQL is achieved under a shared database execution credential/role.
2. **High / policy conflict:** Existing owner approval disables direct application-table Data API access initially. Data API use by FastAPI requires a separately approved access model and controlled exposure.
3. **High:** Public Data API endpoints can be called outside FastAPI if object grants allow; CORS does not enforce a server-only route.
4. **High:** Unsafe exposed RPC or `SECURITY DEFINER` functions may bypass ordinary RLS assumptions or permit claim/actor manipulation.
5. **High:** Actual hosted API exposure, grants/default privileges, role memberships, project PostgreSQL version, pooler mode, and active signing-key configuration are unverified.
6. **High:** Direct database designs use a mutable claim/setting unless a stronger supported mechanism is identified.
7. **Medium-high:** Stale user JWTs and role claims may preserve access after account suspension/role revocation unless current DB state is checked.
8. **Medium:** Teacher selective approval and non-sensitive direct publication need exact concurrency/merge semantics so approved values cannot be overwritten by stale revisions.
9. **Medium:** Auth deletion vs restrictive history references, role bootstrap recovery, retention, public projections, room visibility, query sorting/indexes, and peak capacity still need decisions/testing.
10. **Evidence gap:** The owner-referenced Supabase ticket SU-584441 has no response available in the local project materials reviewed. This report does not invent one.

## 20. Proof-of-concept validation plan (future authorized work only)

This list is a plan, not a claim that tests ran. Any future proof must use a disposable/local compatible Supabase/PostgreSQL environment and synthetic CampusConnect-only data. Do not use hosted production or legacy Teacher Locator records without separate explicit authorization.

### Stage 1 — vendor and platform contract

1. Obtain the actual written answer for ticket SU-584441 through the owner-controlled official support portal; record exact supported versions and limitations.
2. Confirm Supabase's deployed PostgREST version and the actual request identity/role/claim mechanism. Ask specifically whether the `authenticator`/runtime database role can set or replace request JWT GUC claims, set roles, call privileged helpers, or bypass RLS after arbitrary SQL.
3. Confirm whether official support recognizes this arbitrary-SQL threat model and whether any guarantee covers it. A generic “use Auth and RLS” answer is insufficient.
4. Confirm the hosted project's PostgreSQL version, JWT signing algorithm/key states, Data API exposure setting, pooler mode, grants/default privileges, and service-role paths manually in a later authorized dashboard review.

### Stage 2 — architecture-specific adversarial testing

1. Run direct FastAPI DB approach and Data API approach as their exact least-privilege runtime role. Attempt to change subject/role GUCs, call all executable functions, alter request claims, assume roles, query victim rows, and modify protected state.
2. Test FastAPI token verification for invalid signatures, wrong issuer/audience, expired/not-yet-valid tokens, unknown key, key rotation, and stale/revoked keys. Verify no token enters logs or response errors.
3. For Data API, test valid Auth JWT; changed body/path/query IDs; direct HTTP bypass of FastAPI; missing token; custom pre-request key absent/wrong/revoked; and exposed schema/table/function discovery.
4. If a pre-request gate is proposed, test it as an authenticated end user and as an attacker with arbitrary SQL in each reachable function. Verify function owner, fixed trusted `search_path`, private secret verifier, default `PUBLIC EXECUTE`, denial/fail-closed behavior, and rotation.
5. Test account suspension, campus role revocation, teacher self-approval, cross-campus admin attempt, role self-assignment, direct status writes, immutable submitted revisions, internal-note disclosure, and public email/phone exclusion.
6. Alternate concurrent user requests over reused HTTP and DB pool connections. Exercise success, commit, rollback, exception, cancellation, timeout, retry, and pooler transaction mode. Assert identity never leaks and no stale claims survive.
7. Test RLS as `anon`, `authenticated`, exact application role, table owner, and any privileged role. Verify no routine role has `BYPASSRLS`, protected-table ownership, excess grants, or dangerous `SET` membership.
8. Load-test realistic peak concurrency separately from 1,000 daily users; measure API latency, Postgres saturation, query plans, egress, rate-limit behavior, and recovery under API/database outages.

### Stage 3 — release gate

An independent security reviewer must confirm whether the exact requirement passes. A pass requires both (a) official supported architecture evidence and (b) successful adversarial results demonstrating no alternate claim/role/function path to another user's RLS data after the stated compromise. If arbitrary SQL can rewrite the identity context, it fails regardless of ordinary tests passing. Only after a documented pass and owner approval may a later task begin implementation.

## 21. Questions requiring vendor confirmation

Do not ask the owner to decide technical implementation details. Direct these questions to Supabase through the existing ticket/reference:

1. Does the hosted Supabase Data API's shared database execution role use transaction-local request JWT claim settings and role switching in the deployed version? Which DB role is used, and what are its exact membership/`SET ROLE` limits?
2. If an attacker obtains arbitrary SQL execution under that shared API database role, can they alter the request-claim settings that `auth.uid()`/`auth.jwt()` read and access another user's RLS rows? What platform control prevents that?
3. Does Supabase provide a production-supported per-ordinary-Auth-user PostgreSQL principal, or a supported PostgreSQL-side asymmetric verifier for Auth ES256/RS256 tokens? Give version, maturity, key rotation/revocation and pooling details.
4. Is using FastAPI as a backend-for-frontend to call Data API with original user JWT an officially supported pattern? What key/header configuration ensures RLS sees the user's Auth identity without service-role bypass?
5. Can pre-request checks enforce that requests originate only from FastAPI for all applicable authenticated roles, and are those checks guaranteed before every REST/RPC call? Can SQL in a callable function alter the values the check/RLS uses?
6. What does a server-only API key gate protect against, and what security limitations remain under arbitrary SQL or compromised DB role?
7. What are current Data API/PostgREST version, default grant/exposure behavior for this project, supported function/view security controls, and any relevant limits/quotas for the intended plan?
8. What is the supported prompt-revocation behavior for Auth user suspension, campus-role revocation, signing-key revocation, and already-open pooled sessions?
9. Can Supabase provide a documented reference architecture or written security-engineering statement addressing the exact mandatory post-compromise requirement?

No support answer is assumed. No new support request was sent.

## 22. Final recommendation and implementation-readiness verdict

### Clear recommendation

Do **not** start Phase 5 database implementation. The strongest practical low-cost candidate for a normal web threat model is to keep FastAPI and call the built-in Data API using the original verified user's JWT and the publishable API key, without a direct PostgreSQL password or a service-role/secret key in routine user requests. It uses existing Supabase infrastructure and avoids a separate paid gateway.

But under the exact mandatory requirement, that candidate is **NOT DEMONSTRATED**. The built-in PostgREST RLS identity path uses request JWT claims and transaction-scoped role/claim context. Official documentation supports this for normal API requests; it does not establish that arbitrary SQL in the shared database execution context cannot alter the context. Do not claim that FastAPI no longer holding a DB password proves post-compromise safety.

### Explicit answers

1. **Strongest practical candidate:** FastAPI → Supabase Data API with the original Auth JWT and publishable key; a server-only pre-request gate is only a possible access-path restriction, not an identity proof.
2. **Does that satisfy the exact arbitrary-SQL requirement?** **No, not demonstrated.** If interpreted literally after arbitrary SQL is executing within a shared PostgREST database role, the documented claim-setting mechanism is not proven resistant and presents a plausible impersonation path.
3. **Can the shared PostgreSQL credential be eliminated from normal FastAPI requests?** **Yes**, by removing direct DB access and avoiding every DB connection fallback. This lowers normal app credential exposure but is not proof of the mandatory post-compromise property.
4. **Can FastAPI remain the primary application API?** **Yes**, as an HTTP backend-for-frontend that forwards the user's verified JWT. It cannot technically be the only entry point unless direct Data API access is disabled or an independently reviewed server-only gate is effective.
5. **Can direct Data API access be blocked safely?** Supabase documents pre-request checks/additional keys, but their use here is **not demonstrated** against all bypass and arbitrary-SQL paths. CORS is insufficient; the publishable key is public. Existing Data API disabled approval stays in force until owner changes it.
6. **Is a custom gateway necessary?** **No evidence says so.** It adds cost and operations and does not solve identity if it still trusts a shared credential/GUC.
7. **Unresolved security issues:** PostgREST shared-role/GUC threat, unsafe RPC/function boundary, backend-only direct API gate feasibility, session/role revocation, exact hosted grants/version/pooler, service-role separation, and RLS adversarial proof.
8. **Lowest-cost architecture:** Built-in Data API adds no separate API fee and avoids a new gateway, but it is not presently compliant/proven. Lowest-cost compliant option: **none identified**.
9. **What must be proven:** Supabase's written supported design, exact shared-role and claim behavior, adversarial SQL/identity-setting/function tests, direct API bypass test, role/grant audit, key/token revocation, pool isolation, and independent review.
10. **Should Phase 5 remain paused?** **Yes.** Step 5.3.2 and all database implementation remain unstarted.

### Decision labels

- **Data API + Auth + RLS normal request security:** **SUPPORTED / documented**, when configured with correct grants, RLS, and function controls.
- **Data API + FastAPI as the only route:** **PROPOSED / requires access-gate proof and owner approval**; otherwise direct calls can bypass FastAPI.
- **Exact shared-credential arbitrary-SQL impersonation resistance:** **NOT DEMONSTRATED** for any reviewed candidate.
- **Direct FastAPI PostgreSQL + mutable GUC as strong identity:** **NOT APPROVED**.
- **Database implementation readiness:** **NOT APPROVED / HOLD**.

## 23. Sources and evidence register

**Access date for web sources:** 2026-12-07. If a page's update date was displayed, it is noted below. Supabase plan prices and product features can change; re-check before procurement/implementation. Links are official vendor/platform documentation unless marked PostgreSQL/PostgREST.

| Source | URL | Date information | What it establishes | What it does not establish |
|---|---|---|---|---|
| Supabase Data REST API | https://supabase.com/docs/guides/api | Accessed 2026-12-07; page says Supabase Data API uses PostgREST. | Generated REST API, supported alongside an API server, grants/RLS security model, broad Postgres feature surface. | No arbitrary-SQL compromise guarantee; no guarantee FastAPI is the only caller. |
| Supabase Securing your API | https://supabase.com/docs/guides/api/securing-your-api | Updated Nov. 19, 2026; accessed 2026-12-07. | Grants plus RLS, schema exposure, default privileges, Data API off switch, pre-request functions/additional keys, function execution warnings. | Does not prove a pre-request key gate is immune to this project's arbitrary-SQL threat. |
| Supabase Row Level Security | https://supabase.com/docs/guides/database/postgres/row-level-security | Updated Nov. 25, 2026; accessed 2026-12-07. | `auth.uid()`/`auth.jwt()` concepts, null subject behavior, grants, view security, user metadata risks. | Does not claim RLS protects against an attacker who can alter the database request claim context. |
| Supabase API keys | https://supabase.com/docs/guides/getting-started/api-keys | Updated Nov. 18, 2026; accessed 2026-12-07. | Publishable key is public; Auth JWT identifies user; secret/service-role bypasses RLS; key/header roles. | No justification to use a secret key as routine user identity. |
| Supabase JWT Signing Keys | https://supabase.com/docs/guides/auth/signing-keys | Updated Nov. 20, 2026; accessed 2026-12-07. | Asymmetric signing, JWKS, key rotation/revocation states and cache behavior. | Does not provide an in-PostgreSQL Auth JWT verifier. |
| Supabase Data API exposure changelog | https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically | Published Apr. 28, 2026; accessed 2026-12-07. | New table exposure is moving to explicit grants; existing grants remain and need review. | Does not show CampusConnect hosted settings. |
| Supabase pricing | https://supabase.com/pricing | Accessed 2026-12-07; live pricing page. | Current listed plan prices, quotas, pause behavior, backups, egress and support features. | Does not calculate CampusConnect usage or hosting total. |
| Supabase backups | https://supabase.com/docs/guides/platform/backups | Accessed 2026-12-07. | Free-plan backup recommendation and paid plan daily backup retention. | Does not replace an approved backup/restore exercise. |
| Supabase Database Token Access | https://supabase.com/docs/guides/platform/database-token-access | Accessed 2026-12-07; current docs label it public alpha. | Scope, prerequisites, token types, pooler limitations. | Does not create ordinary per-Auth-user DB principals. |
| Supabase Member Access Rules | https://supabase.com/docs/guides/platform/database-token-access/member-access-rules | Accessed 2026-12-07. | Maps project members to existing DB login roles; rules do not create roles; open session caveats. | Not an ordinary end-user Auth mapping. |
| Supabase `pgjwt` | https://supabase.com/docs/guides/database/extensions/pgjwt | Updated Jun. 8, 2026; accessed 2026-12-07. | `pgjwt` is deprecated for PostgreSQL 17. | Not a maintained asymmetric JWKS verifier for the required Auth flow. |
| Supabase `pgsodium` | https://supabase.com/docs/guides/database/extensions/pgsodium | Accessed 2026-12-07; page marks pending deprecation. | Supabase advises against relying on it as a platform architecture. | Crypto primitives are not by themselves Auth JWT verification architecture. |
| Supabase `withPostgresClient` middleware | https://supabase.com/docs/reference/server/middleware-withpostgresclient | Accessed 2026-12-07. | Documented server-side direct PG/RLS pattern for supported JS/Deno API. | Does not provide a FastAPI library or arbitrary-SQL compromise guarantee. |
| Supabase Python `get_claims` | https://supabase.com/docs/reference/python/auth-getclaims | Accessed 2026-12-07. | Application-side JWT claims verification API. | Does not bind a DB transaction identity. |
| PostgREST Authentication, v16 docs | https://docs.postgrest.org/en/stable/references/auth.html | Version 16 docs; accessed 2026-12-07. | JWT role claim leads to DB role switching for a request; role membership needed. | Supabase-hosted exact internal role grants/version are unverified. |
| PostgREST Transactions, v11.2 docs | https://docs.postgrest.org/en/v11/references/transactions.html | Version 11.2 docs; accessed 2026-12-07. | Transaction-scoped request settings/claims and pre-request function timing. | Does not establish Supabase's deployed exact version or post-compromise protection. |
| PostgreSQL 17 parameter settings | https://www.postgresql.org/docs/17/config-setting.html | PostgreSQL 17 docs; accessed 2026-12-07. | Many session settings are settable by users; `set_config` and local setting interface. | Does not by itself document Supabase's service-role grants. |
| PostgreSQL 17 row security | https://www.postgresql.org/docs/17/ddl-rowsecurity.html | PostgreSQL 17 docs; accessed 2026-12-07. | RLS default-deny; owner/superuser/BYPASSRLS behavior. | Does not make a forged identity claim trustworthy. |
| PostgreSQL 17 CREATE FUNCTION | https://www.postgresql.org/docs/17/sql-createfunction.html | PostgreSQL 17 docs; accessed 2026-12-07. | `SECURITY DEFINER` owner privileges, `search_path` hardening, selective execute grants. | No assurance any CampusConnect function is safe until reviewed/tested. |
| PostgreSQL 17 SET ROLE | https://www.postgresql.org/docs/17/sql-set-role.html | PostgreSQL 17 docs; accessed 2026-12-07. | Role switching depends on membership `SET` paths and changes current role. | Hosted Supabase exact memberships remain unverified. |
| Fly.io Resource Pricing (cost example only) | https://www.fly.io/docs/about/pricing/ | Accessed 2026-12-07; live pricing page. | Illustrative small machine list prices for gateway cost discussion. | Not a hosting recommendation or production capacity estimate. |
| Render free deployment limits (cost example only) | https://render.com/docs/free | Accessed 2026-12-07. | Free web services have limits and are not for production. | Does not establish CampusConnect's host. |

### Evidence classifications

- **Officially documented behavior:** Supabase Data API is PostgREST; API keys and Auth JWT have different roles; grants/RLS/schema exposure control API access; service-role bypasses RLS; standard PostgREST performs transaction-scoped role/claim setup; PostgreSQL settings/roles/RLS/function privileges behave as described in PostgreSQL docs.
- **Technical inference:** Arbitrary SQL in a shared role able to set claim GUCs can alter values RLS reads; a pre-request key gate controls entry but does not cryptographically authenticate SQL context after compromise; Data API is not alone proof of strict post-compromise resistance.
- **Not experimentally verified:** No test, local DB, hosted DB, function, policy, API request, pool behavior, pricing usage, or project setting was executed/observed by this review.
- **Vendor confirmation required:** Hosted Supabase's exact role memberships, PostgREST version/configuration, protections against SQL execution inside its shared DB context, and any official guarantee for the mandatory threat model.
- **Support ticket status:** SU-584441 is an owner-provided reference only. No answer was available in local project materials. No second request was submitted.

## 24. Scope confirmation

- Exactly one new document is created: `backend/docs/database-complete-security-architecture-research.md`.
- All existing source documents remain unchanged.
- No SQL, migrations, tables, views, functions, roles, policies, triggers, tests, packages, database connections, or Supabase settings were created or changed.
- No backend application or frontend file was changed. Phase 4 backend behavior remains untouched.
- No legacy Teacher Locator data or repository was accessed or reused.
- No external support request, email, or message was sent. No claim is made that ticket SU-584441 has been answered.
- No Git commit or push was made.
- Phase 5 remains **PAUSED**; Step 5.3.2/database implementation has not started.
