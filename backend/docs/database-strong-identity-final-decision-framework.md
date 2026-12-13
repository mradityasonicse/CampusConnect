# CampusConnect Strong Database Identity: Final Decision Framework

**Research date:** 2026-12-06  
**Decision:** **NOT APPROVED** — the mandatory identity boundary is not demonstrated by the verified Supabase capabilities reviewed. Database implementation must remain paused.  
**Scope:** Final targeted vendor-documentation and architecture review. This document does not authorize database implementation.

## Executive summary

FastAPI can verify Supabase Auth tokens before it accepts a request, and PostgreSQL RLS can enforce access based on an identity it trusts. The unresolved part is how that verified identity reaches PostgreSQL without becoming forgeable by an attacker who has arbitrary SQL execution under the shared application database credential.

The public Supabase documentation reviewed does not establish a supported way to assign every ordinary Auth user a distinct PostgreSQL login, nor a supported PostgreSQL 17 facility to verify Supabase's asymmetric user JWT signatures inside the database. The documented Database Token Access feature is public alpha, is intended for project team members, approved OAuth applications and jobs, maps people to existing roles, and does not provide one PostgreSQL role per ordinary application user. A gateway by itself moves the shared-credential risk; it does not remove it.

No candidate can currently be shown to meet the exact owner requirement. The outcome is therefore **NOT APPROVED**, not conditional approval. Do not create tables, migrations, policies, triggers, identity functions, or database connectivity on the assumption that an API-verified identity copied into a GUC is safe. Obtain written Supabase guidance and evidence for a viable boundary, then complete an adversarial proof-of-concept/security review before reconsidering the decision.

## Non-negotiable owner requirement

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

This is the acceptance criterion for the identity architecture. RLS, JWT use, a gateway, transaction-local state, or privileged functions do not satisfy it by name alone. The attacker in scope can execute arbitrary SQL as the shared application role, but is not assumed to control PostgreSQL superuser or Supabase project-owner credentials.

## Existing owner decisions preserved

- **APPROVED:** One-campus initial launch; Next.js with TypeScript App Router and Tailwind; FastAPI; Supabase Auth and PostgreSQL.
- **APPROVED:** Supabase Auth manages credentials; FastAPI verifies Supabase access-token JWTs and manages application authorization. Passwords or authentication credentials are never duplicated in application tables.
- **APPROVED:** PostgreSQL RLS is mandatory. The application DB role is least-privileged and must not have `BYPASSRLS`. Service-role credentials are backend-only and must not become routine application identity. Direct Supabase Data API access to application tables is disabled initially.
- **APPROVED:** No user identity may be taken from an untrusted frontend-supplied ID. Verified identity must be securely bound to each protected PostgreSQL transaction; connection-pool identity leakage must be prevented.
- **APPROVED:** Teachers register with email verification and campus-administrator approval. They cannot approve themselves. Campus-admin decisions are campus-scoped and audited; there is no separate reviewer role at launch. The first campus administrator uses a one-time owner-controlled bootstrap.
- **APPROVED:** Public directory reads need no login and use an explicit allowlist. Phone numbers and email addresses are never public. Public rate limiting and abuse protection are required.
- **APPROVED:** Routine account closure uses deactivation/anonymization; exceptional hard deletion is controlled and no retention duration is invented. Suspension and reinstatement are separate audited operations.
- **APPROVED:** No paid AI services or AI database infrastructure at launch. Future paid services require owner approval. Legacy Teacher Locator data must never be accessed, inspected, copied, imported, seeded, indexed, matched, migrated, or reused.

## Research method and evidence labels

This review reread the five existing identity research/design documents, the database implementation-readiness review, and the security-governance decisions document. It also checked current official Supabase and PostgreSQL documentation on 2026-12-07. The public documentation is evidence of documented product behavior; it is not a support-engineering confirmation for CampusConnect's specific threat model.

Labels used below:

- **Verified fact:** stated in the cited official product or PostgreSQL documentation.
- **Technical inference:** security consequence derived from documented behavior and the defined attacker capability.
- **Unverified:** not established by official public documentation reviewed, or depends on the hosted project's actual version/settings.
- **Proposed:** a possible direction for investigation, not an approved design.

## Current verified findings

### Supabase Auth JWTs

- **Verified fact:** Supabase supports asymmetric JWT signing keys and publishes public verification keys via its JWKS discovery endpoint. The signing-key guide describes key states, rotation, revocation, and cache behavior. Backend components must account for JWKS caching and can continue to trust a revoked key until their own cache is refreshed; Supabase product-side RLS handling is described as having different revocation behavior.
- **Verified fact:** FastAPI can verify a token externally by checking its signature against the trusted project keys and validating issuer, audience, expiry/not-before, and required claim structure. Exact configuration and revocation latency still need implementation decisions.
- **Unverified:** The reviewed Supabase documentation does not provide a supported PostgreSQL 17 implementation that independently verifies ordinary Auth-user ES256/RS256 JWTs and safely tracks key rotation/revocation inside hosted PostgreSQL.
- **Technical inference:** Verifying a JWT in FastAPI does not make a later database context value cryptographically trustworthy if the same database role can arbitrarily change that value. API authentication and the SQL-compromise threat are separate boundaries.

### Database Token Access and per-user database principals

- **Verified fact:** Supabase labels Database Token Access **public alpha**. Its docs describe tokens for project team members, approved OAuth apps and automated jobs; prerequisites include SSL and PostgreSQL 17.6.1.081 or later. It supports direct and shared-pooler connections, not the dedicated pooler.
- **Verified fact:** A member access rule lets a project team member assume an existing PostgreSQL `LOGIN` role. The rule does not create a role/user in PostgreSQL. Multiple people may connect as the same role. Removing a rule or expiring/revoking a token blocks new connections but does not necessarily close already-open direct connections.
- **Technical inference:** This is not documented as a per-ordinary-Auth-user application identity system. It cannot currently be treated as proof that ordinary teachers/applicants/admins receive distinct PostgreSQL principals or that RLS sees their unique Auth identity.
- **Unverified:** Supabase may have a supported roadmap or private engineering-supported mechanism not present in public docs. Ask support; do not assume it exists.

### PostgreSQL functions, settings, and crypto extensions

- **Verified fact:** PostgreSQL documents that many parameters can be set by any user and provides `set_config(..., is_local)` as a transaction-local setting mechanism. Transaction-local scope reduces persistence across transaction boundaries; it does not prove which trusted service supplied the setting.
- **Technical inference:** Under arbitrary SQL execution using the same role, a caller can set a permitted custom transaction setting to another user's identifier or claims. An RLS policy that trusts that value can be impersonated. Transaction-local settings help pool hygiene but do not meet the mandatory authenticity property.
- **Verified fact:** Supabase says `pgjwt` is deprecated on PostgreSQL 17. The reviewed extension API does not establish a maintained Supabase-supported ES256/RS256 Auth token verifier. Supabase says `pgsodium` is pending deprecation and does not recommend its use on the platform. `pgcrypto` cryptographic primitives do not by themselves implement a supported Supabase JWT key-discovery, claim-validation, and rotation contract.
- **Unverified:** No vendor-supported database-side asymmetric Auth-JWT verifier was identified. Absence from public documentation is not proof that no private/managed feature exists; Supabase must confirm.

### Pooling and revocation

- **Verified fact:** Supabase provides direct connections, shared Supavisor pooler modes, and a dedicated pooler with different session and transaction behavior. Transaction poolers reuse database connections among clients and do not preserve all session features.
- **Technical inference:** A design must not rely on connection-level identity surviving safely or on cleanup always succeeding. Per-transaction context is necessary for containment in pooled paths, but not sufficient against an attacker who can set the same context.
- **Unverified:** Exact CampusConnect hosted project PostgreSQL version, pooler settings, plans, and connection limits were not checked; no hosted project was accessed.

## Candidate comparison

| Candidate | How identity reaches RLS | Arbitrary SQL with shared credential | Pooling and revocation | Status against mandatory requirement |
|---|---|---|---|---|
| **A. Per-user PostgreSQL login principals** | Each end-user authenticates to a unique PostgreSQL `LOGIN` identity; policies use the authenticated database principal or an authoritative mapping. | If each user's credential is distinct, the attacker would ordinarily obtain only the compromised principal's authority. But if FastAPI still uses one shared credential, arbitrary SQL can still assert another user through mutable context or a powerful role-switch path. | Individual credentials, Auth lifecycle, role provisioning, rotation, connection churn, and pool identity mapping must be supported. A pool cannot silently multiplex identities while presenting one shared database principal. Revocation must close or invalidate active sessions in a defined way. | **NOT DEMONSTRATED.** PostgreSQL can create login roles as a database capability, but Supabase's public docs do not establish the Auth-user mapping, secure credential lifecycle, or supported per-user pooler contract. Conditional future candidate only if Supabase proves the end-user model and arbitrary SQL cannot cross principals. |
| **D. Independent trusted database gateway** | FastAPI calls a separate gateway; gateway owns the database connection and may set transaction identity or issue approved operations. | A gateway that merely uses one shared database credential relocates the problem. SQL injection or arbitrary SQL in the gateway can change the same identity context, call exposed functions, or operate with the gateway credential's authority. | Adds a service hop and a new connection/pool boundary. Gateway availability, latency, observability, scaling, incident response, and possible recurring cost. Gateway-token revocation does not automatically revoke already-open DB sessions. | **NOT DEMONSTRATED.** Gateway alone is not an identity proof. It would need a database-verifiable assertion or unique DB principal that remains unforgeable under arbitrary SQL at the gateway/shared credential layer. |
| **Hybrid: gateway + independently verified signed identity** | Gateway passes an Auth-user assertion, and PostgreSQL independently verifies its signature and claims before RLS uses it. | Could potentially prevent changing a user ID alone from producing a valid identity, but only if the database verifier validates a cryptographic assertion the attacker cannot mint, and arbitrary SQL cannot invoke a bypassing privileged path or replace verifier inputs. | Adds verifier key distribution, rotation, revocation/cache coordination, gateway and DB pool lifecycle, and version compatibility. Failure behavior must be closed and measured. | **NOT DEMONSTRATED.** No supported Supabase PG17 Auth ES256/RS256 verifier was found in public docs. A custom verifier/key setup is an unsupported or unverified dependency until Supabase confirms it and an independent review validates it. |
| **FastAPI + transaction-local GUC + RLS** | FastAPI verifies JWT, then writes a user/campus value into a transaction-local setting; policies read it. | Arbitrary SQL under the same role can set the same setting to another identity. A function that accepts caller-controlled identity does not repair the trust gap. | Transaction-local cleanup helps prevent state from leaking when connections are reused, provided every path ends/rolls back correctly. Revocation of already-verified claims may lag. | **FAILS.** It does not satisfy the explicit arbitrary-SQL resistance requirement. Do not implement as the strong boundary. |
| **Database Token Access for project team members** | Project team member token is accepted as a database password for a mapped existing role. | The docs do not make ordinary Auth users unique DB principals. If app users share a mapped role/credential, the original identity problem remains. | Public alpha; no dedicated pooler support; existing direct sessions may remain after a rule/token change; role mapping is an admin operation. | **NOT APPLICABLE AS DOCUMENTED.** Useful for human/team or job access patterns, not demonstrated as end-user RLS identity. |

## Threat analysis

### Identity spoofing through settings

1. FastAPI verifies teacher A's JWT.
2. The application sets a transaction-local value such as `app.user_id=A`.
3. An attacker obtains arbitrary SQL under the shared application credential.
4. The attacker changes that setting to teacher B and issues a query.
5. If an RLS policy trusts the setting without a separate database-authenticated proof, it evaluates the query as B.

The short lifetime of `SET LOCAL` prevents cross-request residue after transaction end but does not prevent step 4 inside the attacker's transaction.

### Gateway as a confused deputy

A gateway can reduce direct database access only if its callers cannot make it execute arbitrary SQL or supply untrusted identity assertions. Under the required arbitrary-SQL threat, a gateway using one shared credential remains a deputy whose database authority may be abused. A secure gateway therefore needs a separate identity primitive verified at a boundary the compromised shared credential cannot forge; that primitive has not been established for hosted Supabase PostgreSQL.

### Privileged functions

`SECURITY DEFINER` changes the privileges under which a function executes; it does not automatically authenticate a caller's claimed identity. A function that accepts `user_id` or trusts a caller-set GUC is forgeable at its input boundary. Narrow function grants, fixed `search_path`, no dynamic SQL, strict ownership, and auditing reduce other risks but do not answer whether arbitrary SQL under a shared credential can impersonate another principal. If the attacker can execute all functions available to that role, any callable path must independently establish the actor rather than trust caller-provided identity.

### Signing-key rotation and revocation

External FastAPI JWT verification can follow the Supabase JWKS process, but a database-side verifier would also need a safe source of current and standby public keys, handling of previous/revoked keys, cache limits, issuer/audience/time/subject validation, and fail-closed behavior. Hardcoding a stale public key risks accepting revoked tokens or rejecting new tokens; storing a private signing key or shared signing secret in the database would be worse and is not proposed. No official DB-side process covering these requirements was verified.

### Compromise scope and least privilege

`BYPASSRLS=false` and least privilege remain necessary, but they do not prevent a role from assuming another identity if RLS policies trust a mutable assertion controlled by that same role. Similarly, hiding the service-role key, disabling the Data API, and keeping connection context transaction-local are important controls, but do not alone prove resistance to arbitrary SQL under the shared credential.

## Cost and operational implications

- **Per-user database principals:** likely require identity provisioning, credential/token issuance, rotation/revocation, role lifecycle, pool design and careful connection limits. Supabase public documentation does not establish this end-user facility; cost and plan requirements are **unverified**.
- **Gateway:** adds deployment, monitoring, scaling, incident-response and availability work. A separate managed gateway could add recurring cost, which requires owner approval. Self-hosting still has operational cost and does not automatically solve the identity boundary.
- **Database JWT verification:** adds implementation and key-rotation operations, extension compatibility risk, cache/revocation semantics, and testing burden. Using a deprecated/pending-deprecation or customer-maintained verifier raises maintenance and reliability risks. Costs are **unverified**.
- **Current FastAPI + GUC model:** simplest and efficient for ordinary RLS patterns, but fails the owner's stronger SQL-compromise property. Operational simplicity cannot substitute for the required security guarantee.
- **Database Token Access:** public alpha; human/job-oriented access controls and role mapping are not evidence of an end-user identity system. Product prerequisites and open-session behavior make it unsuitable as an assumed production basis for the current app.

No numeric cost estimate is asserted because no viable vendor-supported candidate or project plan/pricing configuration has been confirmed. Any recurring third-party cost requires owner approval.

## Recommendation and decision

### Decision: NOT APPROVED

No architecture reviewed can presently demonstrate the full mandatory property using verified, supported Supabase capabilities. Do not select a weaker design merely to continue migration work.

This is not a claim that a secure design is impossible in principle. It is a finding that **the available evidence is insufficient**, and the documented choices do not meet the requirement as currently understood:

- Per-user PostgreSQL roles could potentially create distinct principals, but Supabase Auth-user provisioning, user credential management, pooling, and revocation are unverified.
- A gateway alone relocates shared-credential exposure and is not sufficient.
- A gateway plus DB-side signed-token verification is conceptually stronger, but a supported Supabase PostgreSQL 17 verifier and its rotation/revocation contract were not found.
- FastAPI-verified JWT plus mutable transaction-local context is explicitly insufficient under arbitrary SQL execution by the same DB role.

Therefore **database implementation remains paused**. Do not begin Step 5.3.2, generate migrations, create tables or policies, or introduce a DB identity function based on a GUC. The existing Phase 5 database design documents remain unchanged by this research.

## What may safely proceed while database work is paused

Only work that does not rely on or create the unapproved database identity boundary may proceed under separate project authorization, such as:

- product requirements, API contracts, UI prototypes, or documentation using synthetic examples only;
- non-database frontend work that does not expose private data or claim database-backed authorization is complete;
- FastAPI JWT verification design/review that does not connect to PostgreSQL or imply RLS identity binding is solved;
- support inquiry preparation and review of public vendor documentation.

Do not access or reuse any legacy Teacher Locator data, including for examples, fixtures, indexing, analysis, or migration. Do not implement database-backed teacher operations, RLS policies, SQL functions, migration files, or production access until the identity boundary is approved.

## Unresolved questions and exact approval criteria

### Questions for Supabase (vendor confirmation required)

The prepared inquiry asks Supabase to confirm:

1. Whether ordinary Auth users can each receive unique PostgreSQL login identities with a supported secure Auth-to-role mapping.
2. Whether Database Token Access is limited to team members, approved OAuth applications and jobs, and whether it creates any user-specific DB principal.
3. Whether a supported PostgreSQL 17-compatible component verifies Supabase ES256/RS256 JWTs inside the database with claim checks and rotation/revocation.
4. Whether any supported architecture meets the exact arbitrary-SQL threat model.
5. Whether a gateway can meet it and what database-verifiable identity primitive is required.
6. The actual pooling, active-connection revocation, credential rotation, suspension and role-revocation guarantees.
7. Feature maturity, prerequisites, plan/add-on requirements, costs, and unsupported/deprecated components.
8. Whether Supabase can provide an official reference architecture or written Engineering guidance.

No answer is inferred. No support request has been submitted.

### Evidence required before reconsidering approval

1. Written official Supabase guidance identifying the precise supported architecture and its maturity/limitations.
2. A concrete identity-flow description showing how a verified Auth user becomes a database principal/assertion that cannot be forged by arbitrary SQL under the shared application credential.
3. Documented behavior for connection pooling, transaction isolation, cancellation/rollback, connection reuse, active session revocation, key rotation, account suspension, and role revocation.
4. An adversarial proof-of-concept using the intended hosted-compatible PostgreSQL version and actual least-privilege application role. Tests must attempt arbitrary SQL, identity substitution, direct GUC changes, all executable functions, self-approval, cross-campus access, pooled identity leakage, and revoked/suspended identity use.
5. Independent security review of the proof and of role ownership, grants, `BYPASSRLS`, function execution, schemas, Data API exposure, and RLS.
6. Written owner approval of the resulting architecture and any recurring costs before implementation resumes.

Approval is allowed only if the proof shows that arbitrary SQL under the shared application database credential cannot become another user's identity or RLS-authorized access. If no such proof is available, the outcome remains **NOT APPROVED** and implementation remains paused.

## Next-step procedure after Supabase responds

1. The owner manually submits the prepared message through the authenticated Supabase support channel. It contains no secrets and is not sent by this work.
2. Add Supabase's written answer and any linked official documentation to a future review artifact; classify statements as official support guarantees versus suggestions or workarounds.
3. Re-evaluate candidate scope, feature status, pooler behavior, active revocation, key rotation, and costs against the mandatory requirement. Do not accept a GUC-only or gateway-only answer as proof.
4. If and only if vendor guidance identifies a credible supported approach, design a narrowly scoped adversarial proof-of-concept using synthetic CampusConnect-only data and the intended role/pooler. Do not use production user data or legacy Teacher Locator data.
5. Obtain independent security review and owner approval. Only then may a separate authorized task resume database implementation and Step 5.3.2.
6. If Supabase cannot identify a supported approach, retain the **NOT APPROVED** decision and keep database implementation paused; the owner may consider a separately researched architecture/platform change in a later decision.

## Official sources checked

All links below were checked on **2026-12-06**. Product availability and docs can change; verify again before any future implementation.

1. [Supabase Database Token Access](https://supabase.com/docs/guides/platform/database-token-access) — public alpha stage, eligible token types, prerequisites, connection modes and active-connection limitations.
2. [Supabase Member Access Rules](https://supabase.com/docs/guides/platform/database-token-access/member-access-rules) — member-to-existing-role mapping; a rule does not create a database role; revocation/session caveats.
3. [Supabase JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys) — asymmetric keys, JWKS discovery, rotation, revocation and caching considerations.
4. [Supabase JWTs](https://supabase.com/docs/guides/auth/jwts) — Supabase JWT claims and integration model.
5. [Supabase PostgreSQL Connection Pooling](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits) and [Connect to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres) — direct, shared, and dedicated pooler behavior and mode selection.
6. [Supabase `pgjwt` extension status](https://supabase.com/docs/guides/database/extensions/pgjwt) — deprecated on PostgreSQL 17.
7. [Supabase `pgsodium` status](https://supabase.com/docs/guides/database/extensions/pgsodium) — pending deprecation and not recommended by Supabase for platform use.
8. [Supabase PostgreSQL extensions overview](https://supabase.com/docs/guides/database/extensions) — extension availability/status context.
9. [Supabase `withPostgresClient` middleware](https://supabase.com/docs/reference/server/middleware-withpostgresclient) — server-side transaction-scoped PostgreSQL context pattern; not evidence against arbitrary SQL under the same credential.
10. [Supabase Python `get_claims`](https://supabase.com/docs/reference/python/auth-getclaims) — Auth JWT claims verification in the application layer, not a PostgreSQL identity propagation mechanism.
11. [PostgreSQL 17 parameter settings](https://www.postgresql.org/docs/17/config-setting.html) — many parameters may be set by any user; transaction-local settings are not caller authentication.
12. [PostgreSQL 17 `SET`](https://www.postgresql.org/docs/17/sql-set.html) — semantics and transaction scope for `SET LOCAL`.

## Scope confirmation

- Exactly these two new planning documents are intended: this decision framework and `backend/docs/supabase-strong-identity-support-inquiry.md`.
- Existing research and planning documents are source material and remain unchanged.
- No SQL, migrations, tables, functions, roles, policies, triggers, packages, application code, frontend files, or Supabase settings were created or changed.
- No hosted Supabase connection was made and no support request or external message was submitted.
- No legacy Teacher Locator data was accessed or reused.
- No Git commit or push was made. Step 5.3.2 has not started.
