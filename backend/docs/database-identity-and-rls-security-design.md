# CampusConnect database identity and RLS security design

**Status:** Design investigation only. Recommendations are **PROPOSED** and do not implement or silently approve a new mechanism.
**Applies to:** Initial one-campus launch; public visitor, teacher applicant, approved teacher, campus administrator.
**Sources:** `database-requirements.md`, `database-implementation-readiness.md`, and `database-security-governance-decisions.md`.

## Executive summary

The approved architecture is Supabase Auth for credentials, FastAPI JWT verification and application authorization, PostgreSQL RLS, a least-privilege application DB role without `BYPASSRLS`, backend-only service-role credentials, disabled direct public Data API access to application tables, transaction-bound verified identity, and no identity leakage through pooled connections.

**PROPOSED recommendation:** Treat FastAPI as the only authenticated application gateway. Validate each access token, then use a deliberately designed trusted database boundary to bind its verified subject to one transaction. RLS should read that transaction identity and re-check mutable campus/role grants from database tables. Do not rely on a caller-settable PostgreSQL setting as proof of identity. A viable design needs a mechanism that prevents untrusted database callers from asserting arbitrary identities; a custom GUC by itself does not do that. The precise mechanism and threat model require security review and owner approval before implementation.

For public directory reads, expose only a narrow allowlisted projection. It must include only records meeting approved publication conditions and exclude phone/email, account details, drafts, pending/rejected revisions, internal notes, and audit data. This read surface does not enable public base-table access.

## Approved architecture boundary

These are owner-approved constraints, not new proposals:

- Supabase Auth owns authentication credentials; application tables never store passwords or duplicate tokens.
- FastAPI verifies Supabase access-token JWTs and makes application authorization decisions.
- PostgreSQL RLS is mandatory for protected data. The application role is least-privileged and has `BYPASSRLS` disabled.
- Supabase service-role credentials stay backend-only and are not the default application DB identity.
- Direct public Supabase Data API access to application tables is disabled initially.
- Verified identity is propagated securely into each PostgreSQL transaction; untrusted clients cannot forge it and pooled connections cannot leak it.
- Public directory access is anonymous through an explicitly allowlisted projection. Administrative and teacher management operations require authentication.
- Campus administrators perform registration and sensitive-change decisions only within their campus; no-self-approval and auditability are mandatory.

## Architecture diagram

```mermaid
flowchart LR
  V[Public visitor] -->|anonymous browse/search| P[FastAPI public directory route]
  T[Teacher applicant or approved teacher] -->|Bearer access token| F[FastAPI]
  A[Campus administrator] -->|Bearer access token| F
  F -->|verify signature, iss, aud, exp, claims| AUTH[Supabase Auth JWKS / signing keys]
  F -->|begin transaction; trusted transaction-local identity| DB[(PostgreSQL)]
  DB --> RLS[RLS policies]
  RLS -->|subject from trusted transaction context; roles/campus rechecked| GR[app_users + role assignments]
  RLS -->|approved published allowlist only| PROJ[Public teacher projection]
  F -->|narrow public read| PROJ
  API[Supabase Data API] -. application tables not directly exposed initially .-> DB
  SR[Service role: exceptional backend-only operations] -. isolated, reviewed, audited .-> DB
```

## JWT verification in FastAPI

**PROPOSED verification requirements:**

1. Parse bearer tokens using a maintained JWT library selected during implementation. Reject malformed tokens and ambiguous/multiple authorization credentials.
2. Verify the cryptographic signature, not just decode claims. Use the expected algorithm/key type and reject algorithm confusion or `none`. Select keys from the trusted Supabase project JWKS/key configuration; cache keys safely and refresh on key rotation or unknown `kid` with bounded behavior.
3. Validate exact issuer for the configured project and expected audience (normally the access-token audience, commonly `authenticated`, but confirm the project/token contract). Require valid subject (`sub`) and the claims needed by application authorization.
4. Enforce `exp` and `nbf` with only a small explicitly approved clock-skew allowance. Validate `iat`/token age if adopted by policy. Reject expired, not-yet-valid, wrong-issuer, wrong-audience, wrong-project, invalid-signature, and revoked/disabled-user tokens as determined by the chosen revocation strategy.
5. Derive the user UUID only from verified `sub`; never trust request body/path/query/header user IDs or user-editable `user_metadata` as the principal or authorization source.
6. Do not use long-lived embedded roles/campus claims as the sole source of rapidly revocable privileges. Prefer authoritative active role assignment checks in PostgreSQL or define bounded claim staleness and revocation behavior.
7. Fail closed if verification keys/configuration cannot be trusted. Never log access tokens, refresh tokens, signing secrets, or sensitive claim payloads. Keep project signing secrets out of source control and frontend bundles.

Supabase has used different signing configurations across projects and generations; the project’s actual signing-key mode must be established by the owner during implementation. This document makes no claim about the hosted project configuration. See [Supabase JWTs](https://supabase.com/docs/guides/auth/jwts) and [Supabase Auth server-side validation](https://supabase.com/docs/guides/auth/server-side/creating-a-client?queryGroups=framework&framework=fastapi).

## Identity propagation alternatives

### Option A — Transaction-local identity setting (GUC)

**Description:** FastAPI starts a transaction and writes the verified subject/claims to a transaction-local PostgreSQL setting. RLS helper policies read the setting.

**Advantages:** Works naturally with transaction pooling when set and consumed inside one transaction; avoids creating a database role per user; simple to reason about under normal application query behavior.

**Risks:** A custom setting is not inherently authenticated. Any SQL actor able to execute `SET`/`set_config` for the same setting can generally assert another user. If a broad SQL injection permits arbitrary statements under the application role, the attacker may forge context and read/write as another identity. `SET LOCAL` prevents session residue after transaction end but does not validate who set the value.

**Trust condition:** Acceptable only if a trusted boundary prevents arbitrary callers from choosing the context and the threat model covers SQL injection, arbitrary SQL, callable functions, role grants, and pooler semantics. The owner explicitly requires that untrusted clients cannot forge identity. Do not treat a bare custom GUC as meeting this condition.

### Option B — User-scoped PostgreSQL login role

**Description:** Each application identity connects using a database identity that PostgreSQL can authenticate independently (for example, a distinct database role/credential or an externally verified identity mapping).

**Advantages:** Database `current_user` is not an arbitrary request parameter; RLS can base identity on an authenticated DB principal.

**Risks:** Per-user database credentials/roles are operationally expensive, complicate provisioning/revocation/rotation, and may not fit managed connection poolers. Shared application credentials reintroduce the identity assertion problem. JWT-subject-to-role mapping must be cryptographically/operationally trusted.

**Assessment:** Viable only if a supported Supabase/PostgreSQL deployment pattern authenticates the end user to PostgreSQL without exposing per-user DB credentials. This needs platform validation and owner approval; do not create roles or alter Auth integration in this planning step.

### Option C — Pass a verified Supabase JWT to PostgreSQL and validate it there

**Description:** FastAPI forwards the original verified access token into the database transaction; a trusted database helper validates signature/claims and derives `sub`, or uses a supported Supabase JWT-claim context path.

**Advantages:** Carries signed claims rather than a caller-selected UUID; RLS can use claim-derived identity if verification is correct.

**Risks:** Database-side signature/JWKS validation, key rotation, algorithm handling, token revocation, secret/key exposure, and token size become database concerns. Supabase's `auth.uid()`/claim helpers normally consume JWT claims installed by Supabase's API gateway; direct FastAPI-to-PostgreSQL sessions do not automatically inherit that trusted gateway context. A client-settable claim GUC is forgeable unless a trusted component validates and protects it.

**Assessment:** Do not assume direct database connections receive Supabase gateway-verified claims. Validate any proposed extension against supported platform behavior and operational key rotation before choosing it.

### Option D — Trusted database gateway/function boundary

**Description:** FastAPI calls a narrowly granted database boundary that accepts a verifiable assertion or authenticated context, validates it, and performs or scopes protected work inside a transaction. RLS remains active and independently checks user/campus predicates.

**Advantages:** Can centralize identity establishment and reduce the number of places allowed to set context; can constrain allowed statements/operations.

**Risks:** A `SECURITY DEFINER` or broad function can become a confused deputy or RLS bypass. If the application role can invoke an identity setter with an arbitrary subject, the boundary is not secure. Function ownership, fixed `search_path`, execute grants, argument validation, nested calls, and audit behavior require careful design.

**Assessment:** Potentially viable only with a reviewed proof that the database can verify the assertion or that the identity-setting capability cannot be abused. Do not treat function encapsulation alone as proof.

## Custom PostgreSQL setting: threat model

A transaction-local setting is a lifecycle/scoping tool, not an identity credential. It helps prevent connection-pool leakage; it does not stop spoofing.

**Threat actors and paths:**

- An unauthenticated or authenticated caller supplies another user UUID in request data.
- A SQL injection uses the application DB role to execute a second statement that calls `set_config`/`SET` with a victim UUID, then queries RLS-protected rows.
- A compromised route or unsafe generic query endpoint lets callers choose identity context.
- A database function with excessive privileges trusts its caller-supplied subject.
- A pool/session state leak carries one request’s identity into another request.
- A privileged/service-role connection bypasses RLS and omits equivalent application checks.

**Mitigations required:** parameterized SQL and no string-built SQL; restrict SQL execution surface; no user-selected identity arguments; establish identity through the approved trusted boundary; transaction-local scope; least-privilege role and function grants; RLS plus same-campus FKs; reject missing context; audit privileged transitions; test adversarial SQL/context attempts. Parameterization reduces injection risk but does not make a forgeable identity setting safe if arbitrary SQL is achieved.

Under arbitrary SQL execution as a role that can set the identity context, RLS based only on that context cannot distinguish the attacker from the asserted user. This is a residual risk that must be explicitly accepted or mitigated by selecting an identity mechanism with a stronger trust boundary before implementation.

## Recommended approach

**PROPOSED:** Prefer a trusted transaction-bound identity mechanism with RLS checks, but do not approve a raw custom GUC as the complete solution. Evaluate Option A only if a security review demonstrates that untrusted SQL callers cannot set/override the effective subject (or accepts and narrowly bounds the residual arbitrary-SQL threat). Evaluate Option C or D as alternatives only after validating Supabase support for direct PostgreSQL connections and the signing-key model. Option B is a fallback only if a secure, manageable per-user DB principal mechanism exists.

Across options:

- Use a dedicated non-owner application DB role with least privilege and `BYPASSRLS=false`; do not use superuser/table owner for ordinary requests.
- Keep RLS enabled and grants minimal. Policies should fail closed when identity is absent, malformed, disabled, or unrecognized.
- Load active campus-admin/teacher permissions from trusted database records within the same transaction, or use a separately approved freshness/revocation mechanism.
- Do not grant the application role arbitrary SQL, schema creation, policy alteration, role management, or unrestricted privileged-function execution.
- Keep the direct Supabase Data API application-table path disabled initially. The anonymous directory route is a narrowly scoped projection, not broad `anon` table access.

## Transaction and pool lifecycle

**PROPOSED request lifecycle:**

1. FastAPI extracts the bearer token and fully verifies it before opening a database transaction.
2. Acquire a connection from the approved pool and begin a transaction. Bind verified identity/context through the selected reviewed mechanism within that transaction.
3. Execute authorization-sensitive reads/writes only on that transaction/connection. RLS checks user ownership, active campus authority, workflow state, and no-self-approval; database constraints enforce cross-campus consistency.
4. Commit on success. On SQL error, validation failure after transaction start, timeout, cancellation, or unexpected exception, roll back before releasing the connection. Do not return a connection with an open transaction.
5. Use transaction-local context so commit/rollback clears identity automatically. If any session-level state is unavoidable, reset it explicitly and verify reset behavior under the actual pool mode; do not depend on connection affinity with transaction pooling.
6. Retry only operations known to be safe/idempotent and restart the full transaction/context setup. Never reuse a context value across requests.
7. Log request/correlation IDs and authorization outcomes without logging bearer tokens, private profile values, or internal notes.

Test success and every failure/cancellation/retry path with alternating users on reused connections. Confirm pooler mode, prepared statement behavior, maximum transaction duration, statement timeout, and connection reset semantics with the selected driver/pooler before implementation.

## RLS policy design principles

- **Public approved teacher read:** narrow read-only view/RPC/projection only. Require published state, current pointer to an approved revision, active profile/account/campus, and not suspended/archived. Return only explicitly allowlisted fields; never phone/email, account details, drafts, pending/rejected content, internal notes, or audits. Public directory requires rate limiting and abuse protection.
- **Teacher-owned records:** derive actor from trusted transaction identity; allow access only where record owner matches the verified subject. Teacher applicant has only registration-flow access; teacher portal authorization begins after email verification and campus-admin registration approval. Approved teachers can manage own allowed fields; Full Name/Educational Qualifications changes follow approval workflow; subjects and approved non-sensitive fields publish directly.
- **Campus-admin actions:** require an active campus-admin assignment matching the target profile's campus, actor distinct from teacher, valid workflow state, and atomic audit event. Campus admin approval/rejection covers registration and sensitive changes. A global platform-admin role alone does not imply campus approval authority.
- **Cross-campus isolation:** repeat campus identifiers where required and use composite FKs; RLS checks campus scope on every read/write. Never infer authorization from a caller-supplied campus ID.
- **No self-approval:** compare trusted actor identity to profile owner in the trusted transition boundary and enforce in database constraints/functions/policies as appropriate; API-only checks are insufficient.
- **Sensitive review data:** teacher can see own `teacher_message`; only authorized campus admins can read `internal_notes`; public projection sees neither. Use column-limited grants or sanitized response paths in addition to row RLS.
- **Privileges:** RLS and SQL grants work together. RLS does not grant access by itself. Review views' owner/invoker behavior and function execute grants. Avoid recursive role-policy queries; use narrowly granted hardened helpers if needed.

## Service-role and privileged operations

- Do not use Supabase service role for routine user-scoped reads/writes. It bypasses RLS and must never be sent to browsers, logged, or placed in frontend configuration.
- If an exceptional backend task truly needs service-role privileges, isolate it behind a dedicated internal operation, authenticate/authorize the initiating actor independently, validate campus and target state, record an append-only audit event in the same transaction where possible, and minimize returned data.
- Role grants/revocations, registration decisions, sensitive-field approvals/rejections, suspension/reinstatement, and taxonomy changes use explicit trusted operations. Prevent caller-selected actor IDs, prohibit self-assignment/self-approval, enforce campus scope, and audit actor/action/target/reason/time/correlation.
- Bootstrap is a one-time owner-controlled operation, disabled after success. Its implementation and recovery procedure remain OPEN; this proposal does not select a bootstrap mechanism.
- Operational DB owner/migration credentials are separate from application credentials, stored in secret management, and restricted to approved deployment operators.

## Threat model summary

| Threat | Example | Required defense |
|---|---|---|
| Forged identity | Client submits another UUID or sets a custom subject variable | Verify JWT; derive `sub`; reject client identity; trusted transaction binding; adversarial setting tests |
| SQL injection/arbitrary SQL | Injected statement changes identity context before selecting data | Parameterized queries; narrow query/function surface; identity context not treated as proof; security-reviewed propagation boundary |
| Missing identity | Anonymous request reaches protected query | Fail-closed RLS and explicit public projection only |
| Cross-campus access | Guessed ID or altered campus parameter | Campus-admin assignment check, owner checks, composite FKs, direct-ID negative tests |
| Self-approval | Teacher calls an alternate route/DB function | Trusted actor-owner comparison inside decision boundary; database-level enforcement and audit |
| Pool identity leakage | Reused connection retains prior subject | Transaction-local context; rollback/reset; pooling-mode tests with alternating identities |
| Privilege escalation | App role owns table or has `BYPASSRLS`/broad function execute | Dedicated non-owner role; catalog/grant audit; `BYPASSRLS` verification; test as exact app role |
| Confused deputy | Service-role endpoint skips user authorization | No routine service role; isolated audited exceptional operations with independent authorization |
| Data exposure | Public query selects base rows or `SELECT *` | Explicit allowlist projection; public privacy assertions; no anon base table grant |
| Stale authorization | Revoked campus admin remains authorized through stale JWT claim | Re-check database assignments or approve bounded claim cache/revocation strategy |

## Security test scenarios (future implementation gate)

These are test requirements only; no tests were created or run for this design task.

1. Valid JWT accepted; invalid signature, wrong issuer/audience, expired/not-before token, malformed subject, unknown key, and key-rotation cases rejected correctly.
2. Missing token/context can access only the public allowlisted directory projection; every protected table/function fails closed.
3. Request body/path/query user IDs and user metadata cannot select a victim identity.
4. Attempt to set/override the chosen PostgreSQL identity context directly as the app role; prove denied or document the reviewed trust assumption. Include SQL injection/arbitrary statement simulations.
5. Alternate two user identities on the same reused pooled connection under success, rollback, exception, cancellation, timeout, and retry; assert no context leakage.
6. Teacher applicant cannot use teacher portal before email verification and campus-admin registration approval; approved teacher accesses only own records.
7. Teacher cannot approve self by API, direct function call, guessed revision ID, or role escalation.
8. Campus administrator can decide only within assigned campus; cross-campus guessed IDs, mismatched campus FKs, inactive/revoked assignment, and global platform-admin without campus authority are denied.
9. Sensitive approval/rejection is atomic with append-only event/audit; pending values stay private; public projection continues serving prior approved value.
10. Public query excludes phone/email, account data, draft/pending/rejected revisions, internal notes and audit records; suspended/archived/inactive records disappear promptly, including cached paths.
11. Run tests as the exact least-privilege application role and public role, not table owner/superuser. Verify role flags, ownership, grants, schema exposure, RLS enabled state, and function execute privileges.
12. Privileged service-role operation paths require independent authorization, bounded access, audit evidence, and secret-redaction checks.

## Risks, unresolved questions, and owner approval gates

1. **OPEN — Identity propagation mechanism:** Which option is supported for the actual direct Postgres/pooler setup while preventing untrusted clients or arbitrary SQL callers from forging effective identity?
2. **OPEN — Arbitrary SQL threat:** What residual risk is accepted if the app DB role can set the transaction identity variable? Is a cryptographically verifiable assertion or a more constrained database boundary available and supportable?
3. **OPEN — JWT signing mode and project config:** Which signing algorithms/keys are active for the project, which issuer/audience values are expected, and how are rotations/revocations observed? Verify through owner-controlled configuration at implementation time; no hosted project was accessed here.
4. **OPEN — Token revocation/freshness:** How quickly must account disable and campus-role revocation take effect for already issued JWTs? Which values are read from JWT versus database each request?
5. **OPEN — Pooler/driver:** Which driver and Supabase pooler mode are selected? Confirm transaction context behavior, reset semantics, statement/prepared-statement support, and timeouts.
6. **OPEN — Public read path:** Exact public fields, rate-limit thresholds, abuse response, caching/invalidations, and whether public projection is served through FastAPI or a separately reviewed safe view/RPC. Direct application-table Data API remains disabled initially.
7. **OPEN — Privileged operations:** Exact operation boundaries, audit schema, emergency role recovery, and handling of operational DB owner credentials.
8. **OPEN — Hosted grants/exposure:** Owner must verify deployed schema exposure, default privileges, grants, and RLS configuration before any application access. No hosted state is inferred here.

**Owner approval required:** Select the identity mechanism, accept its threat model, confirm JWT/pooler configuration, and approve the RLS/grant test plan before implementing database connectivity or policies. This is a technical design gate, not an approval to begin implementation.

## Explicit implementation prerequisites

- Owner-approved security design for verified identity propagation and arbitrary-SQL threat.
- Confirmed JWT issuer/audience/signing-key mode, key rotation and revocation behavior.
- Confirmed DB driver/pooler mode and transaction/rollback/reset contract.
- Dedicated application role: non-owner, least-privilege, `BYPASSRLS` false; service-role isolated.
- Reviewed RLS policy/grant matrix, safe public projection, column privacy, and campus-admin decision functions.
- Security tests from the exact runtime roles for spoofing, missing context, pooling, campus isolation, no-self-approval, and privilege escalation.
- Dashboard/deployment verification of disabled direct application-table Data API access and restricted schema/default grants.
- No implementation may begin until the above prerequisites and all remaining owner decisions are resolved or explicitly accepted.

## Scope confirmation

- Documentation/design only. No SQL, migrations, tables, code, tests, package installation, database connection, or hosted Supabase changes were made.
- No legacy Teacher Locator data was accessed, imported, copied, seeded, indexed, or reused.
- Step 5.3.2/database implementation has not started.

## Technical references

- [Supabase JWTs](https://supabase.com/docs/guides/auth/jwts)
- [Supabase server-side Auth validation](https://supabase.com/docs/guides/auth/server-side/creating-a-client?queryGroups=framework&framework=fastapi)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase API security and grants](https://supabase.com/docs/guides/api/securing-your-api)
- [PostgreSQL `SET` and `SET LOCAL`](https://www.postgresql.org/docs/current/sql-set.html)
- [PostgreSQL RLS policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
# Phase 5.4 remediation amendment — deny-by-default implementation status

Current owner-approved privacy and product rules: no application reads of private phone/email; public directory exposes only the approved seven fields, searches Name/Designation/Department/Subjects, and sorts Name A–Z; Full Name and nonblank Educational Qualifications are required before initial publication; photo uploads remain private until explicitly published by an eligible owner; platform-admin has no launch assignment or permission; archive is terminal and suspension reinstatement is explicit, reason-bearing and audited.

The local core draft now includes the ordering repair, action-bound role-event references, unassignable platform-admin catalog state, append-only history triggers, submitted revision immutability, draft-only subject mutation and profile-state/publication guards. These do not establish caller identity or owner authority. The RLS migration intentionally contains zero policies and zero runtime grants. Keep all application paths denied until the identity mechanism and operation authorization are reviewed. The arbitrary-SQL identity impersonation guarantee remains **NOT DEMONSTRATED**.

