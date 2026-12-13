# CampusConnect Database Security Architecture Decision

**Decision date:** 2026-12-07  
**Status:** Owner-approved direction; implementation remains subject to the roadmap and verification gates below.  
**Scope:** Initial single-campus launch. This document records the new decision without replacing or deleting earlier research.

## 1. Executive decision

The owner has approved continuing with Supabase and selecting the strongest practical security controls Supabase supports, rather than keeping the project paused indefinitely while seeking proof of the absolute arbitrary-SQL impersonation guarantee.

**Recommended initial architecture:** keep FastAPI as the sole CampusConnect application API and connect it to Supabase PostgreSQL over TLS using a dedicated, least-privilege application database role with `NOBYPASSRLS`. FastAPI verifies Supabase Auth access tokens, performs application authorization, and sets verified request identity transaction-locally for each protected database transaction. PostgreSQL RLS remains mandatory. Keep the Data API disabled for application-table access initially; public directory access is served by a narrowly scoped FastAPI read path. Do not use a service-role/secret key for routine user-scoped requests.

This selection preserves the existing approved access boundary and avoids adding another paid gateway or enabling a new public API surface. Supabase documents direct PostgreSQL connections and connection pooling; PostgreSQL supports transaction-local settings and RLS. The exact FastAPI-to-RLS identity propagation is an application integration that must be carefully implemented and tested; it is not represented as a Supabase-provided identity-verification feature.

**Security limitation:** this architecture does **not** establish the original absolute guarantee. An attacker who already has arbitrary SQL execution under the shared runtime database role may be able to change transaction-local identity context, invoke granted functions, or otherwise misuse the role’s privileges. `SET LOCAL` limits setting lifetime to a transaction; it does not make the value cryptographically authentic. This residual risk is explicitly accepted for continuing with strongest practical controls, not declared solved. Reduce the probability and scope of SQL execution through safe query construction, narrow data access, role and function restrictions, monitoring, and adversarial testing.

The Supabase Data API using the original user JWT remains a viable alternative for ordinary user-scoped REST operations and is an official Supabase architecture. However, using it for CampusConnect application tables would change the existing approved decision that such access is disabled initially. The owner has expressly said not to enable it without separate approval. It is therefore **not selected for initial implementation** in this decision. Reconsider it only through a separate access-boundary decision that addresses direct-call bypass of FastAPI.

## 2. Owner-approved constraints preserved

- Supabase Auth remains the credential and authentication provider. Application tables do not store passwords, password hashes, refresh tokens, or duplicate credentials.
- FastAPI remains the backend. It verifies JWTs and performs application authorization; client-supplied user IDs and mutable user metadata are not identity or privilege evidence.
- PostgreSQL RLS is mandatory wherever applicable. Runtime roles are least-privileged and must not have `BYPASSRLS`, superuser, or table-owner privileges.
- Service-role/secret credentials stay backend-only and are prohibited for routine user-scoped requests. Do not put them in frontend code, logs, ordinary user request clients, or source control.
- Direct Supabase Data API access to application tables stays disabled initially. Any exception requires separate owner approval. This document does not change dashboard settings.
- One campus initially; campus-scoped administrator authority and audit history remain required. Future multi-campus expansion needs a separate schema decision.
- Teacher registration requires verified email and campus-administrator approval. Initial first-admin provisioning is a one-time owner-controlled bootstrap. No teacher self-approval.
- Public directory access needs no login. Public responses contain only approved/published, active, unsuspended, non-archived profiles and an explicit field allowlist. Teacher email and phone are never public.
- Full Name and Educational Qualifications changes require campus-administrator approval. Previously approved values remain visible while sensitive changes are pending. Other approved non-sensitive fields, including subjects taught, publish directly.
- Suspension and reinstatement are separate, authorized, audited operations. Account closure is normally deactivation/anonymization; hard deletion is exceptional, with retention durations still governed by an approved retention policy.
- AI conversations, usage tracking, embeddings, paid AI services, and related infrastructure remain deferred.
- Legacy Teacher Locator data must never be accessed, inspected, copied, imported, seeded, indexed, matched, migrated, or reused.

## 3. Architecture alternatives considered

| Approach | Strengths | Limitations for CampusConnect | Decision |
|---|---|---|---|
| **A. FastAPI → direct PostgreSQL, transaction-local verified identity, RLS** | Preserves FastAPI-only application surface and current Data API restriction; direct relational queries and transactions; uses Supabase PostgreSQL and documented connection options; no extra gateway fee. | FastAPI holds a database credential. Identity context is mutable by arbitrary SQL running under the same role. The direct FastAPI identity-binding recipe is not a Supabase-authenticated DB principal. Pool discipline and secure SQL construction are essential. | **Selected as the practical initial path**, with explicit residual risk and release gates. |
| **B. FastAPI → Supabase Data API with original user JWT + publishable key** | Supabase officially supports Data API alongside an API server; PostgREST validates the JWT and RLS can use the signed user context. Removes FastAPI’s routine SQL password and delegates API-side pooling. | Requires application-table Data API grants/exposure, contrary to the existing disabled-by-default owner decision unless separately approved. The endpoint is publicly reachable, so users may call it directly and bypass FastAPI business logic. It does not prove resistance to arbitrary SQL inside shared database execution. | **Not selected now.** Potential future option only after separate owner approval and security review. |
| **C. Frontend → Data API** | Standard Supabase two-tier model; simple and low infrastructure cost. | Changes FastAPI-mediated application access, exposes a direct client path, and requires frontend integration and object-by-object RLS security. Not authorized here. | Not selected. |
| **D. Service/secret key for routine FastAPI requests** | Easy access to privileged operations. | Supabase secret keys authorize the `service_role`, which bypasses RLS. The backend would have to recreate every authorization boundary and a compromise would have broad impact. | **Rejected** for routine requests. |
| **E. Separate gateway/proxy or per-user PostgreSQL login roles** | Could add an additional isolation boundary in some deployments. | Adds deployment, maintenance, monitoring, reliability, and likely recurring cost; per-end-user Postgres logins are not established as a simple Supabase Auth mapping for this launch. A shared gateway credential alone relocates the same trust problem. | Not selected for the initial low-cost launch. |

Supabase documents the Data API as both a browser-facing API and a complement to an API server, and documents direct PostgreSQL and pooler options for server backends. [Data REST API](https://supabase.com/docs/guides/api), [Connect to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 4. Recommended request architecture

```mermaid
flowchart LR
  Visitor[Public visitor] -->|HTTPS; no login| API[FastAPI]
  Applicant[Email-verified teacher applicant] -->|Supabase Auth access JWT| API
  Teacher[Approved teacher] -->|Supabase Auth access JWT| API
  Admin[Campus administrator] -->|Supabase Auth access JWT| API
  API -->|verify JWT signature, issuer, audience, expiry, subject| Auth[Supabase Auth signing-key JWKS]
  API -->|parameterized SQL; TLS; dedicated role| DB[(Supabase PostgreSQL)]
  API -->|begin transaction; bind verified subject locally| TX[Transaction context]
  TX --> RLS[Least privilege + RLS + current app role/campus records]
  RLS --> Own[Teacher-owned and campus-scoped rows]
  RLS --> Public[Approved public projection; contact fields excluded]
  API -. no routine service/secret key .-> DB
  DataAPI[Supabase Data API] -. application-table access disabled initially .-> DB
```

### Protected request flow

1. Require HTTPS. Extract one Bearer access token; reject malformed, missing, expired, not-yet-valid, wrong-issuer, wrong-audience, wrong-signature, or wrong-subject tokens.
2. Verify using Supabase's supported asymmetric JWKS flow (or the supported Supabase Auth claim-verification library). Validate the expected project issuer, allowed algorithm, `aud`, `exp`, `nbf` when present, and a non-empty UUID `sub`. Cache JWKS with bounded refresh and unknown-`kid` refresh behavior; account for signing-key rotation and revocation. Never trust decoded but unverified JWT payloads.
3. Resolve the application account and current role/approval/suspension state from trusted application records. Do not make authorization decisions from user-editable Auth metadata. Keep campus-admin permission scoped to the single approved campus and check current database state for revocation-sensitive actions.
4. Start a database transaction. Set the verified subject and only the minimum required verified claims using bound parameters and transaction-local settings. The subject must come only from the verified JWT, never from request JSON, query parameters, path IDs, or a client-controlled header.
5. Execute only parameterized statements through reviewed repository functions. Use database constraints and RLS as defense in depth. Do not accept raw SQL, SQL fragments, identifiers, arbitrary filter expressions, or dynamic table/function names from request data.
6. Commit or roll back within the same transaction scope. On exception, timeout, or cancellation, roll back before the connection can be reused. Never set identity at session scope. Ensure the connection/transaction context is cleared before pool return.
7. Return only a route-specific response schema. Public directory responses must not serialize application-user records, contact information, unpublished profile values, review notes, or audit records.

### Public directory flow

Public browse/search routes accept no account identity. The backend uses a restricted read-only database role or equivalent restricted privilege path to query only an approved public projection. The projection predicate must require publication state `published`, an approved active revision, active campus and account, and no suspension or archive state. Return a fixed allowlist and omit phone/email unconditionally. Keep private tables and unpublished revisions inaccessible to this read role. Rate-limit and monitor public search; do not treat CORS as authorization.

## 5. Authentication, authorization, and account lifecycle

### JWT and Auth controls

- Supabase Auth manages credentials, email verification, login, refresh, and user sessions. FastAPI independently verifies access tokens before protected actions.
- Prefer asymmetric signing keys and public JWKS verification over embedding the legacy shared JWT secret in FastAPI. JWKS public keys verify signatures but cannot mint tokens. Rotation supports overlapping key states; applications must refresh key sets safely and understand cache/revocation behavior. Supabase documents a JWKS endpoint and caching behavior; design incident revocation handling rather than assuming FastAPI caches revoke instantly. [JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys), [Python `get_claims`](https://supabase.com/docs/reference/python/auth-getclaims)
- Validate `iss`, `aud`, signature algorithm/key ID, `exp`, optional `nbf`, and `sub`; reject unknown algorithms and malformed claim types. Do not treat a publishable API key as a user identity or a JWT as current authorization by itself.
- Do not log access tokens, refresh tokens, authorization headers, passwords, or private contact values. Use short-lived tokens per approved Auth configuration and re-check database account/role status for high-impact actions.

### Roles and permissions

Initial application access categories remain public visitor, teacher applicant, approved teacher, and campus administrator. There is no student account/role or separate reviewer role at launch. The database role used by FastAPI is a technical execution principal, not an application user role.

- Teacher applicants may manage only their own registration and permitted submission records; teacher portal actions require email verification and approved registration state as specified by the product flow.
- Approved teachers may manage their own profile; Full Name and Educational Qualifications changes are approval-gated; approved non-sensitive fields and subjects publish directly.
- Campus administrators can approve/reject teacher registration and sensitive profile revisions only for the authorized campus. No-self-approval is enforced using the verified Auth subject compared with the applicant/profile owner. Every decision is audited with actor, target, timestamp, decision, and permitted teacher-visible feedback. Confidential notes are not included in teacher or public projections.
- Role assignment and first-admin bootstrap cannot be self-service. First-admin provisioning is one-time, owner-controlled, auditable, and disabled/removed after use. Recovery or replacement administrators require the same explicit owner-controlled process and audit.
- Keep privileged role changes out of ordinary profile-edit endpoints. Check current role assignment and active status in trusted state, not user metadata or stale JWT role claims alone.

### Deactivation and suspension

- Account deactivation/anonymization disables future login/use and preserves the required relational, approval, and audit history. Restrictive foreign keys can prevent hard deletion of Auth users while application history references them; routine closure must not cascade-delete history.
- A suspended profile stays non-public. Approval of another pending revision never clears suspension. Reinstatement is a separate explicit authorized campus-administrator operation with an audit event.
- Existing access tokens can remain cryptographically valid until expiry or revocation propagation. High-risk writes must check current `app_users` and role/profile states in PostgreSQL; define a short token/session and revocation response policy before production.

## 6. Database access, RLS, roles, and functions

### Runtime role and grants

- Use a dedicated application login role, separate from `postgres`, migrations/owner roles, `service_role`, and operators. Set `NOSUPERUSER`, `NOBYPASSRLS`, and no ownership of application tables. Do not grant membership permitting escalation to an owner, `service_role`, or bypass role.
- Grant only the table/view/function operations required by FastAPI. Separate a public-directory read role from the general application role if it provides a meaningful narrower privilege boundary without complicated credential handling. No public route receives write permissions.
- Keep migrations and administrative maintenance credentials out of the serving process. Use managed secret storage, rotate credentials, and restrict who can view them. Do not disclose or request secrets in source/docs/chat.
- Do not use service/secret keys or `service_role` as identity for routine teachers, applicants, admins, or public reads. Supabase states that secret keys map to `service_role`, which has `BYPASSRLS`. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

### Transaction identity and pooling

Use transaction-scoped identity only, established after FastAPI verifies the token and before any protected SQL. Use parameter binding with a fixed setting name and values. Transaction rollback/commit ends the local setting; do not issue session-level `SET` or `set_config(..., false)`. The connection must not be released while a transaction is open. On error/cancellation, rollback and invalidate/discard a connection if state is uncertain. Test the exact driver and Supabase connection mode.

For a persistent FastAPI backend, Supabase documents direct PostgreSQL connections when network IP support permits; otherwise the shared session pooler is an option. Transaction poolers are intended for short-lived/serverless traffic and have session-state limitations, including that session settings do not survive transactions. Any chosen transaction-local identity must be set inside every transaction and tested in the actual pool mode. Prepared statement behavior, SSL enforcement, connection limits, application pool sizing, and transaction cancellation must follow the chosen driver/pooler documentation. [Connect to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres), [Connection pooling and limits](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits)

**Security boundary statement:** transaction-local settings prevent identity values from leaking across completed transactions when correctly scoped. They do not prevent arbitrary SQL running as the same database role from replacing those settings during its transaction. Therefore parameterized queries, no dynamic SQL, limited grants, safe function design, review, and monitoring reduce compromise likelihood/impact but cannot establish the original absolute guarantee after arbitrary SQL execution.

### RLS policy principles

- Enable and test RLS on protected application tables before granting application access. Use restrictive grants plus RLS; a missing grant and an RLS denial are separate controls.
- Default deny when identity is absent, malformed, inactive, or cannot be resolved. `auth.uid()` is intended for Supabase API JWT context; direct PostgreSQL FastAPI access must define and test its own transaction context semantics rather than assuming Data API behavior automatically applies.
- Teacher policies compare verified subject to the profile/app-user owner. Admin policies require an active campus-admin assignment in trusted rows and the expected campus. At launch, the campus scope is singular but still enforced to preserve integrity and prevent unsafe expansion.
- Approval/rejection writes must check actor is not the teacher/applicant and is authorized for the target campus. Do not expose direct writes to publication/review status columns unless a reviewed database operation enforces valid transitions and audits them atomically.
- Public read authorization applies only to the approved published projection. Never grant public reads to base tables containing contact data, drafts, pending revisions, internal notes, audit, or account details.
- RLS does not protect against superusers, table owners absent `FORCE ROW LEVEL SECURITY`, `BYPASSRLS` roles, or unsafe privileged functions. Review ownership, `FORCE ROW LEVEL SECURITY` where appropriate, function `SECURITY INVOKER/DEFINER`, fixed `search_path`, object qualification, `EXECUTE` grants (including `PUBLIC` defaults), dynamic SQL, and all default privileges. Supabase specifically notes that RLS does not apply to functions as a substitute for function privilege review. [Securing your API](https://supabase.com/docs/guides/api/securing-your-api)

## 7. Key management and privileged operations

- Maintain separate secret classes: public Supabase project URL/publishable key; backend-only database credential; Auth signing private keys (owned by Supabase, never copied to application config); and any future exceptional service key. The publishable key is not a secret and does not confer a user identity.
- Prefer FastAPI verification against asymmetric public JWKS. Do not place signing private keys or legacy JWT secrets in the app. Document JWKS cache refresh, unknown-key retry, rotation overlap, revoked-key response, clock skew bounds, and incident response.
- Store database credentials in the backend hosting secret manager/environment. Restrict access, redact from logs, rotate, and separate runtime and migration identities.
- Routine campus-admin actions use the admin's verified identity plus normal RLS and campus authorization. If a future operation truly needs elevated access, design it as a narrow, separately authenticated, audited, non-user-scoped operation; it must not become a blanket service-role client.
- First-admin bootstrap is one-time and owner-controlled. No public endpoint, reusable bootstrap token, default administrator, or self-assignment path. Disable bootstrap after success and record an audit event.

## 8. Security risks and residual risk register

| Risk | Practical mitigation | Residual limitation |
|---|---|---|
| SQL injection or arbitrary SQL under shared runtime role | Parameterized queries; no user-provided SQL/identifiers; narrow repository layer; no unsafe dynamic SQL; low grants; review and adversarial tests; alert on suspicious SQL/errors. | If arbitrary SQL is achieved, the attacker may change transaction-local identity context or invoke granted functions. **Original absolute guarantee remains NOT DEMONSTRATED.** |
| FastAPI compromise or database credential theft | Least-privilege role; no `BYPASSRLS`; secret manager; network/TLS controls; rotate credentials; reduce query and table grants; isolate deployment. | A compromised backend process can use its runtime DB permissions and may impersonate request context. RLS limits scope only if its identity context remains trustworthy. |
| JWT theft/replay | TLS, short-lived access tokens, secure client storage, avoid logs, revocation and account-state checks for sensitive operations. | A stolen valid JWT may be used until expiration/revocation is observed. |
| Stale role/approval claims | Keep role and approval state in protected rows; check current state in DB on sensitive operations. | Caching and token/session revocation introduce bounded delay; define acceptable window. |
| Unsafe RLS grants, view, or function | Explicit grants, fail-closed RLS, dedicated schemas, restrictive default privileges, no broad `PUBLIC EXECUTE`, security review. | Misconfiguration can expose data despite correct API-level checks. |
| Admin/bootstrap privilege escalation | One-time owner-controlled bootstrap, no self-assignment, campus-scoped authorization, no-self-approval, append-only audit. | Owner/operator compromise remains a high-impact trust risk; recovery procedure and operator controls need review. |
| Public directory disclosure or scraping | Allowlisted projection, predicate on publication state/account/campus/suspension, no contact values, rate limits, abuse monitoring. | Public data can be copied by visitors; rate limits do not make public information confidential. |
| Pool identity leakage | Transaction-local context, mandatory transaction wrappers, rollback on all exits, cancellation tests, pool reuse tests, discard uncertain connections. | Driver/pooler bugs or incorrect code can leak context; actual mode must be tested. |
| Auth account deletion vs preserved history | Deactivate/anonymize routinely; exceptional controlled deletion with restrictive-FK impact review and retention policy. | No retention duration is established; hard deletion can be blocked by preserved history. |
| Supabase/API/platform changes | Pin and monitor relevant platform settings/versions, re-check official docs and dashboard defaults at implementation/release. | Managed platform behavior can evolve; dashboards and settings are not verified by this documentation-only task. |

### Explicit treatment of the original guarantee

The original requirement is retained as a security objective and test threat model. This architecture does **not** claim to achieve it. In particular, a malicious SQL statement executing under the same shared runtime role can potentially set a transaction-local custom GUC that RLS reads, or call a function permitted to that role. RLS is an authorization control against callers constrained to the intended identity channel; it is not an independent cryptographic boundary once that channel is writable by the compromised database execution role.

The owner has approved proceeding with the strongest practical Supabase-supported controls despite this evidence limitation. That approval changes the project decision to proceed; it does not turn `NOT DEMONSTRATED` into `PASS`, nor waive safe SQL, least privilege, RLS, or adversarial validation requirements. Any future design that claims to satisfy the absolute property must provide separate technical proof and owner review.

## 9. Required security verification before production

All tests below are release gates. They are future implementation work; none were run for this document.

### Authentication and account tests

- Reject missing, malformed, tampered, expired, not-yet-valid, wrong-issuer, wrong-audience, wrong-algorithm, unknown-key, and wrong-subject JWTs.
- Verify current and overlapping signing keys; test JWKS cache refresh after rotation and a revoked signing key. Confirm no token or key is logged.
- Verify unverified claims, client-supplied user IDs, mutable user metadata, and spoofed admin claims never grant authority.
- Test unverified email, deactivated applicant/teacher/admin, removed admin role, suspended profile, and archived profile behavior including an already-issued token.

### Database/RLS authorization tests

- Run as actual runtime roles; prove no runtime role is superuser, table owner, or `BYPASSRLS`; check memberships and `SET ROLE` paths.
- Missing/empty/malformed transaction identity fails closed. Teacher A cannot read/write Teacher B's private rows, revisions, contact details, favorites, or notifications.
- Applicant cannot access approved-teacher/admin functions; teacher cannot alter roles, approvals, publication state, campus scope, or audit history.
- Admin cannot review own registration or sensitive revision; admin cannot act outside the authorized campus. Revoked/inactive admin cannot continue decisions.
- Public visitor can read only approved published projection fields. Confirm no phone/email, drafts, pending/rejected values, internal reviewer notes, audit events, or app-user details in responses, errors, exports, and search filters.
- Test every exposed view/function and direct connection grant independently. Test `SECURITY DEFINER` owner, fixed `search_path`, function grants, dynamic SQL, and default `PUBLIC EXECUTE` denial where applicable.
- Test teacher workflow: approval-gated full name/qualifications preserve old approved values while pending; rejection preserves old values; non-sensitive fields and subjects publish directly; suspension persists across revision approval; reinstatement is separate and audited.
- Test role assignment cannot be self-assigned, role changes are audited, registration approval is email-verified and one-time, and first-admin bootstrap cannot be reused.
- Test account deactivation/anonymization preserves required review/audit records; exceptional hard deletion fails safely or follows the separately approved controlled procedure.

### SQL injection, pooling, and recovery tests

- Fuzz/attack query parameters, sort fields, filters, search strings, JSON fields, and identifiers; verify no SQL fragment reaches query construction.
- Attempt identity replacement by changing transaction-local settings, switching roles, invoking all granted functions, and querying another user's RLS rows. Record expected outcome honestly. If identity replacement succeeds, that is a confirmed residual exploit path and must be reported; do not relabel it a pass for the original guarantee.
- Reuse the same pooled connection sequentially across User A, User B, anonymous request, failed request, exception, timeout, cancellation, rollback, and retry. Verify each transaction begins with its own context and no prior identity survives.
- Verify transaction mode behavior if chosen, prepared statement settings, SSL-required behavior, pool bounds, and exhaustion/backpressure at expected load.
- Test audit event atomicity, append-only review history, failure rollback, backup restore, and key/database-credential rotation procedures before production.

## 10. Revised Phase 5 roadmap

The previous research documents remain intact as historical investigations. This roadmap supersedes their **pause/hold recommendation for project sequencing** only to the extent that the owner has explicitly approved continuing with strongest practical controls. It does not claim that any implementation or gate has already passed.

| Step | Work | Verification / exit condition |
|---|---|---|
| **5.3.2.1 — Freeze implementation contract** | Reconcile schema/readiness with this decision; record exact runtime roles, direct-DB access mode, transaction identity contract, public read-role/projection, first-admin bootstrap, and residual-risk acceptance. | Owner confirms the direct-Postgres path and risk statement; no Data API table access enabled. All open technical contracts are either resolved or explicitly tracked. |
| **5.3.2.2 — Local schema migration draft** | Draft ordered local-only migrations for the approved core schema, constraints, role/grant foundations, RLS-disabled-by-default exposure posture, and review/audit invariants. | Static review confirms no legacy data, no secrets, no accidental object exposure, and no remote access. Do not apply to hosted project. |
| **5.3.2.3 — Local role and RLS design validation** | Implement only after the migration draft is authorized; use test identities and fixture data created for CampusConnect, never legacy records. | Automated tests cover grants, policy matrix, campus checks, no-self-approval, public projection, and default deny. Runtime role is non-owner and `NOBYPASSRLS`. |
| **5.3.2.4 — Auth and identity propagation implementation** | Add FastAPI JWT verification and a transaction-scoped DB dependency; add pool rollback/cancellation cleanup. | Token-validation and connection-reuse suites pass; SQL is parameterized; no user-supplied identity is trusted. Document residual arbitrary-SQL context spoofing. |
| **5.3.2.5 — Core domain workflows** | Build app-user provisioning, teacher registration/email verification/admin approval, profile revision approvals, direct non-sensitive edits, role operations, deactivation, and audited suspension/reinstatement. | Workflow and authorization tests pass, including concurrency and audit atomicity. No teacher self-approval or self-role assignment. |
| **5.3.2.6 — Public directory** | Implement FastAPI anonymous browse/search on restricted read-only access, allowlisted fields, approved-state predicate, rate limits, and privacy-safe logs. | Anonymous API tests prove all non-public states and contact/account/review fields are inaccessible. |
| **5.3.2.7 — Security review and cost/load check** | Run adversarial test matrix, review grants/functions/default privileges and dashboard exposure settings, measure expected peak load, and complete restore/credential rotation drill. | Independent review records pass/fail/residuals; owner accepts production residual-risk statement; projected plan and hosting costs are reviewed. |
| **5.3.2.8 — Hosted deployment approval and controlled rollout** | Only after all preceding gates, use owner-controlled deployment credentials and dashboard checks; apply reviewed migrations in a separately authorized task. | Backups, rollback, least-privilege grants, RLS, no Data API application-table exposure, and monitoring are verified before any production data use. |

The future configurable sensitive-field Admin Portal, multi-campus membership, student accounts/roles, AI infrastructure, and optional feedback/notification/analytics tables remain deferred unless separately approved and designed.

## 11. Exact next implementation step

**Next step: 5.3.2.1 — Freeze the implementation contract.** Create a narrowly scoped follow-up task to reconcile the existing requirements/readiness checklist with this selected direct-PostgreSQL architecture, specify the transaction-scoped identity contract and exact least-privilege roles, preserve Data API application-table access as disabled, and record the arbitrary-SQL residual risk without claiming it is solved. This should be completed before drafting migrations. No migration, SQL, table, policy, application change, Supabase setting change, or database connection is authorized by this decision document itself.

## 12. Assumptions and open items

- The owner-approved hosted target is CampusConnect-India in Mumbai; this task did not access it or verify its actual settings, PostgreSQL version, grants, signing-key state, Data API exposure, pooler mode, or backup configuration.
- FastAPI hosting topology (persistent VM/container vs serverless), IPv4/IPv6 reachability, database network allowlisting, and actual connection mode must be confirmed before choosing direct connection vs session pooler vs transaction pooler.
- Define the exact set of transaction-local claims required by policies; prefer a verified subject identifier and resolve role/campus from current protected records. Do not rely on role claims from arbitrary user-editable metadata.
- Decide and document whether a separate read-only public DB role is operationally worthwhile, including credential isolation and pool sizing.
- Define Auth user provisioning/retry behavior, registration state synchronization, and recovery from partial Auth/database failures.
- Define exact session/token revocation response windows for deactivation and role removal.
- Retention duration, exceptional hard-delete procedure, public rate thresholds, admin recovery, and production backup/restore objectives remain open where not approved elsewhere.
- The owner must separately approve any future enabling of Data API access to application tables. This decision does not imply or provide that approval.
- The threat model does not claim defense against compromised Supabase project owner credentials, PostgreSQL superuser, compromised FastAPI host, or arbitrary SQL already executing under the shared runtime role. These events still need response/containment plans.

## 13. Sources and evidence basis

### Project documents reviewed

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

### Official technical references

- Supabase [Data REST API](https://supabase.com/docs/guides/api) — two-tier or API-server use.
- Supabase [Securing your API](https://supabase.com/docs/guides/api/securing-your-api) — schema exposure, grants, RLS, default privileges, Data API disablement, function and pre-request controls.
- Supabase [Connect to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres) and [Connection pooling and limits](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits) — direct and pooled connectivity and transaction-mode limitations.
- Supabase [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) — RLS semantics, bypass roles, views, and functions.
- Supabase [API keys](https://supabase.com/docs/guides/getting-started/api-keys) — publishable vs secret keys and `service_role`/`BYPASSRLS` implications.
- Supabase [JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys), [JWTs](https://supabase.com/docs/guides/auth/jwts), and Python [`get_claims`](https://supabase.com/docs/reference/python/auth-getclaims) — key discovery, token claims verification, and rotation.
- PostgreSQL [RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html), [configuration settings](https://www.postgresql.org/docs/17/config-setting.html), [SET ROLE](https://www.postgresql.org/docs/17/sql-set-role.html), and [CREATE FUNCTION](https://www.postgresql.org/docs/17/sql-createfunction.html) — role/RLS/function behavior and mutable settings.

Official documentation supports the component capabilities described above. It does not establish that transaction-local identity context is unforgeable after arbitrary SQL execution under the shared FastAPI database role; this remains an explicit limitation.

## 13.1 Later owner-approved lifecycle and risk amendment

This section records decisions approved after the original architecture decision; they supplement and supersede any conflicting open questions above. They do not establish implementation or close technical risks.

- Initial teacher registration approval covers the initial Full Name and Educational Qualifications and creates the initial public profile snapshot without a second publication approval. Subsequent changes to those two fields require review; non-sensitive changes publish directly.
- Teacher and campus-admin responsibilities may coexist. An administrator may not approve their own registration or profile change.
- Campus administrators may suspend/archive profiles with a required reason and audited history; reinstatement remains separate.
- Separate private teacher phone and email are collected and never public. Their approved use purposes and access matrix remain OPEN.
- Only the project owner may appoint/revoke additional campus administrators after bootstrap. First-admin bootstrap is one-time, owner-controlled, atomic and audited; two-person approval is not required. The precise owner-only operation, attribution and recovery procedure remain implementation questions.
- Exact public directory allowlist: Full Name, Photo, Designation, Department, Educational Qualifications, Subjects, Biography. Phone, email and room/building/location are excluded. Photo storage and delivery remain OPEN.
- Routine closure deactivates/anonymizes and unpublishes the account/profile while retaining permitted approval/audit history. Exceptional hard deletion requires project-owner approval. Retention duration and treatment of identifying immutable snapshots remain OPEN. Restrictive foreign keys intentionally prevent casual deletion.
- Owner accepts proceeding while the arbitrary-SQL identity-impersonation risk remains. This is **NOT DEMONSTRATED** and is not resolved by RLS, JWT verification, or transaction-local identity context.

The local draft now includes registration initial fields, differentiated revision kinds, owner role-authorization attestations, reason-bearing profile state history, and explicit campus/owner attribution in sensitive review events. It remains a draft; immutability, atomic transitions, administrator authorization, owner-only role writes, anonymization, merge concurrency and RLS have not been implemented or verified. Do not apply the drafts or open runtime grants on the strength of these structural additions alone.

## 14. Scope confirmation

- This is a new documentation decision; prior research documents are preserved and not overwritten.
- No SQL, migration, table, function, policy, role, database connection, Supabase dashboard setting, application code, frontend file, package, or test was created or changed.
- No legacy Teacher Locator data was accessed or used.
- No Git commit or push was made.
- The recommended next step is contract finalization; database implementation has not started as part of this task.
# Phase 5.4 remediation amendment — current controls and blockers

This amendment supersedes prior unresolved product wording, but does not claim unimplemented controls are complete.

- The `platform_admin` catalog role is unassignable and grants no application permissions at launch. Owner-only bootstrap/appointment/revocation stays unavailable until a safe operator authentication/recovery mechanism is reviewed; campus administrators cannot manage admin roles.
- Private phone/email are optional and application reads are denied to every role at launch. Public response/search/log/export/error paths must exclude them.
- Full Name and nonblank Educational Qualifications are required for initial publication. Only later changes to those fields require review. Subjects and other approved non-sensitive fields publish directly. Pending/rejected sensitive requests preserve the previous public revision.
- Public directory uses exactly the approved seven fields; search is Full Name, Designation, Department and Subjects; order is Full Name A–Z. Public eligibility checks active campus/account, published state and approved current revision, and excludes suspended/archived profiles.
- Photo uploads must remain private until an eligible owner explicitly publishes the selected asset. No storage bucket or hosted setting is created by the local drafts.
- Archive is terminal. Suspension reinstatement is explicit, reason-bearing and auditable. Profile approval cannot clear suspension.
- `auth.users` references use RESTRICT. Deactivation/anonymization preserves necessary history; retention durations/legal holds remain OPEN and no automated purge is permitted.
- Local SQL drafts now include the FK-order repair, action-bound role authorization references, append-only history triggers, revision immutability and profile-state guards. These are structural protections, not identity authentication. The lockdown migration still has no policies or grants; access remains closed.
- Shared-role arbitrary-SQL identity impersonation remains **NOT DEMONSTRATED**. No RLS policy may be opened solely to make application tests pass while identity propagation is unresolved.

