# CampusConnect Supabase Data API Architecture Review

**Review date:** 2026-12-07  
**Scope:** Research and documentation only. No database, Supabase project, frontend, or application code was changed.  
**Decision:** The Supabase Data API is a credible lower-cost alternative to FastAPI's shared direct PostgreSQL credential, but it does **not yet prove** the exact arbitrary-SQL security requirement. Keep database implementation paused pending the acceptance checks in this review.

## Executive recommendation

The strongest practical candidate to investigate is to keep FastAPI as CampusConnect's application API, but have it call Supabase's built-in PostgREST Data API using the **original user's verified Supabase Auth access token**. FastAPI should use only the public/publishable project key as the `apikey`; it must not use a database password, a service-role/secret key, or an admin client for routine user operations. The request's signed user JWT is the authorization identity that Supabase validates and uses for PostgreSQL RLS. This removes the shared PostgreSQL credential from the ordinary FastAPI request path, avoids building a new database gateway, and uses Supabase components already included with the project.

However, this architecture changes the approved initial restriction that direct Supabase Data API access to application tables is disabled. PostgREST is a public HTTP endpoint. A publishable key is public by design. If a signed-in user's JWT and the required grants are available to a browser, the user can attempt direct Data API calls and bypass FastAPI's non-database business logic. Keeping the current frontend unchanged does not technically prevent those calls. A backend-only pre-request gate or an owner-approved change to the API access boundary would be needed to preserve FastAPI as the only application entry point.

Most importantly, the Data API/RLS pattern is a supported protection against ordinary untrusted API clients; it is **not documented as surviving arbitrary SQL execution inside PostgreSQL under a shared role**. RLS uses request identity claims, and any SQL function that can run arbitrary or unsafe SQL creates a separate threat. Therefore the Data API pattern **does not currently demonstrate the mandatory requirement under its strict literal interpretation**. It can remove the app-held shared SQL credential and the arbitrary-SQL attack path from normal FastAPI data operations, which is a meaningful architectural risk reduction, but that is removal of the attack precondition rather than proof that a shared SQL identity remains safe after arbitrary SQL is obtained.

**Recommendation:** Do not resume migrations or database implementation yet. Ask Supabase to confirm the exact FastAPI-to-Data-API identity flow and assess whether eliminating all CampusConnect-held shared SQL credentials and arbitrary SQL interfaces is acceptable evidence for the owner's requirement. Before approving implementation, prove that (a) FastAPI has no direct database credential or `service_role` path for user-scoped work, (b) no exposed function permits arbitrary SQL or identity alteration, (c) RLS and grants fail closed, and (d) direct Data API access is either intentionally approved or effectively blocked without weakening RLS. If the requirement insists on resisting an attacker who already has arbitrary SQL execution within the shared PostgREST database execution context, the proposed Data API design remains **NOT APPROVED** unless Supabase provides specific supported guarantees and an adversarial test confirms them.

## Owner-approved constraints and existing conflict

The following existing requirements remain in force:

- Supabase Auth owns credentials. FastAPI verifies Supabase JWTs and manages application authorization.
- PostgreSQL RLS is mandatory. Application access must be least-privileged; no application identity may have `BYPASSRLS`.
- Service-role/secret credentials are backend-only and must not become the routine identity for a teacher, applicant, or campus administrator.
- Public student-directory reads require no login, but public teacher data is allowlisted. Teacher phone numbers and email addresses are never public.
- Teacher registration requires email verification and campus-administrator approval. Campus administrators decide within their campus, decisions are audited, and teachers cannot approve themselves.
- No legacy Teacher Locator data may be inspected, accessed, imported, copied, seeded, indexed, matched, migrated, or reused.
- No paid/recurring service may be introduced without owner approval. AI and its infrastructure remain deferred.
- A strict SQL-compromise requirement applies: arbitrary SQL under a shared application database credential must not allow impersonation or unauthorized RLS access merely by changing a transaction-local setting or calling a function.

**Existing approved access decision:** Initial application-table access is mediated through FastAPI, and direct Supabase Data API access to application tables is disabled initially. This review does not reverse that approval. The architecture investigated here would require enabling a narrowly defined Data API surface for FastAPI and possibly adding a server-only request gate. That is a real policy change and requires owner approval before implementation or hosted configuration changes.

## What Supabase officially supports

### Data API, Auth, and RLS

**Verified from current official documentation:** Supabase's Data API is a PostgREST REST API generated from database schemas. It is designed both for direct client use and as a complement to a separate API server. Supabase documents the `apikey` as identifying the project/client and the Supabase Auth bearer JWT as identifying the signed-in user. Table grants determine whether `anon`, `authenticated`, or another API role can reach an object; RLS then restricts rows. `auth.uid()` and `auth.jwt()` are supported RLS helpers for Auth requests. [Data REST API](https://supabase.com/docs/guides/api), [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), [API keys](https://supabase.com/docs/guides/getting-started/api-keys)

For the proposed FastAPI path, each request should carry:

- `apikey: <project publishable key>` — identifies the project; it is not a secret and is not the user's identity.
- `Authorization: Bearer <the original user's Supabase access token>` — the signed token whose verified subject/claims PostgreSQL RLS is intended to use.

FastAPI should verify the JWT itself before processing protected routes, then pass the same token downstream without replacing its subject, role, or claims. The Data API also validates the JWT for its request. Do not put an API key in the bearer header. Do not use a long-lived service-role/secret key as the Authorization identity. New publishable/secret API keys are the current direction; Supabase says the legacy `anon` and `service_role` keys are being deprecated in early 2027. Verify current key status again before implementation. [JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys), [API keys](https://supabase.com/docs/guides/getting-started/api-keys)

### Schema exposure and grants

The Data API does not make every database object safe by default. Supabase documents a combination of schema exposure, SQL grants, and RLS. RLS alone is insufficient: a role must first have SQL privileges, and exposed objects without RLS or equivalent controls may be accessible. Supabase has rolled out opt-in exposure for new tables/functions, but existing grants can remain; inspect actual project settings and default privileges before use. A dedicated exposed API schema can narrow the API surface, while private/internal schemas stay unexposed. [Securing your API](https://supabase.com/docs/guides/api/securing-your-api), [Data API exposure change](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)

### Elevated keys and functions

Supabase documents secret keys as elevated and says they authorize the `service_role`, which has `BYPASSRLS`. The legacy `service_role` key likewise bypasses RLS. Never use either as ordinary FastAPI request identity. Admin operations should use the campus administrator's original JWT and database-enforced campus authorization wherever possible. Any exceptional privileged workflow would need a separate approved design and audit boundary. [API keys](https://supabase.com/docs/guides/getting-started/api-keys)

RLS does not automatically secure a callable function. Supabase advises reviewing function execute grants and `SECURITY DEFINER` behavior. For this architecture, exposed functions must be few, purpose-specific, and incapable of arbitrary SQL; avoid dynamic SQL, caller-selected actor IDs, or unreviewed definer rights. If a function must use `SECURITY DEFINER`, its owner, fixed `search_path`, input validation, execute grants, row-security behavior, and audit behavior require focused review and adversarial testing. [Securing your API](https://supabase.com/docs/guides/api/securing-your-api)

## Architecture comparison

| Design | Identity presented to RLS | SQL surface and compromise effect | Pooling | Cost and complexity | Result |
|---|---|---|---|---|---|
| **Current FastAPI → direct PostgreSQL** | FastAPI verifies JWT, then must propagate identity using transaction context or another mechanism. | One shared PostgreSQL credential backs application requests. If arbitrary SQL executes as that credential and RLS trusts a mutable transaction setting, the caller may change the identity context. This is the unresolved failure from the prior identity review. | FastAPI and/or Supabase pooler reuse connections; transaction binding and reset correctness are critical. | Efficient direct SQL and fewer HTTP hops, but requires solving a difficult identity boundary and connection-pool contract. | **NOT APPROVED** under the mandatory SQL-compromise requirement. |
| **Frontend → Data API directly** | Supabase Auth JWT is verified by Supabase's API path; RLS uses the signed user's claims. | No application DB password in the frontend. REST operations are structured rather than arbitrary SQL, but clients can bypass FastAPI business validation. Exposed RPC functions and bad grants/RLS remain risks. | Supabase manages API-side database connections. | Lowest infrastructure complexity/cost. Requires frontend integration and contradicts FastAPI-only mediation; no frontend changes are authorized here. | Standard supported pattern for suitable apps, but not selected for CampusConnect and not proof against arbitrary SQL inside a DB function. |
| **FastAPI → Data API using user's JWT** | FastAPI verifies user token, then forwards it as the Data API bearer token; Supabase validates and provides claims to RLS. | Removes the app-held shared PostgreSQL password from ordinary request handling. PostgREST limits calls to exposed REST/RPC objects. If a callable database function permits arbitrary SQL or identity-claim mutation, the strict threat is not proven safe. | Supabase API handles its pool. FastAPI may pool HTTP connections, but must isolate Authorization headers per request to avoid token bleed. | Reuses existing FastAPI and built-in Supabase service; no separate gateway/DB proxy. Adds an HTTP hop and API schema/grant/RLS work. | **PROPOSED candidate.** Best balance if constraints are proven; strict guarantee remains NOT DEMONSTRATED. |
| **FastAPI → Data API with secret/service-role key** | Elevated project role, not the end-user identity. | Bypasses RLS or grants elevated access. Backend code must recreate every access check; SQL or endpoint compromise can expose many users. | API-side pool, but privilege is broad regardless of pooling. | Simple to call, but unacceptable security tradeoff for routine user requests. | **REJECTED** for routine access. |
| **Custom gateway or new proxy** | Depends on how gateway authenticates and conveys user identity. | If gateway uses a shared database credential and writes a mutable GUC, it relocates rather than solves impersonation. | Adds another stateful service/pool boundary. | Ongoing deployment, monitoring, availability, and likely cost. | No advantage over built-in Data API unless a separate identity proof is established; not recommended now. |

## Proposed target architecture (not approved for implementation)

```mermaid
flowchart LR
  B[Browser / existing frontend] -->|Supabase Auth access token| F[FastAPI application API]
  F -->|1. Verify JWT; authorize route| F
  F -->|apikey: publishable key\nAuthorization: original user JWT| D[Supabase Data API / PostgREST]
  D -->|verified Auth claims and API role| R[PostgreSQL grants and RLS]
  R --> T[(CampusConnect tables and narrow API views)]
  F -.->|No direct DB password or service-role for user-scoped requests| X[No direct application SQL connection]
```

1. The browser continues to call the existing FastAPI endpoints. This proposal does not ask for frontend changes.
2. FastAPI validates the Supabase JWT signature, issuer, audience, expiry/not-before, and subject before acting. It derives the user only from the verified token; it ignores user IDs supplied in request bodies, query parameters, cookies, or mutable user metadata.
3. For user-scoped database access, FastAPI calls the Data API with the publishable API key and the **same original user access token** in `Authorization`. Do not mint a replacement token or substitute an administrator/service token.
4. FastAPI must not have a PostgreSQL connection string/password in its normal application runtime. It must not use Supabase's secret/service-role credential for teacher, applicant, or campus-admin requests. This removes the current shared SQL credential from the API request path.
5. RLS re-checks the signed-in user's ownership and active account state. Campus-admin operations verify a current campus-scoped admin assignment in trusted database rows and prevent self-approval. Avoid relying only on role claims that may be stale until token expiry.
6. Public directory reads use an explicit, narrow projection of approved active profiles. The projection excludes contact data, drafts, pending/rejected revisions, internal notes, audit data, and account details. If implemented as a view, use the supported `security_invoker` mode for RLS behavior where available and verify underlying grants.
7. Use explicit pagination, select only required columns, add response schemas and rate limits in FastAPI, and ensure server HTTP pooling never carries one user's Authorization header into another request.

This is an architecture proposal only. It does not authorize enabling the hosted Data API, adding grants/RLS policies/functions, changing frontend behavior, or beginning Step 5.3.2.

## Direct Data API access and keeping FastAPI in control

Supabase's built-in API is an HTTP endpoint, not a private in-process database library. The publishable key is intentionally public. If application table/view grants and RLS allow `authenticated` requests, a user who has a valid access token can attempt requests against the Data API directly even if CampusConnect's own frontend never calls that endpoint. Browser CORS restrictions do not prevent command-line or server-side requests. Therefore the API schema and RLS must remain secure if FastAPI is bypassed.

There are two possible policy directions; neither is approved by this document:

1. **Accept direct user Data API access as an intentional path.** This would change the existing FastAPI-only/Data-API-disabled decision and require an owner-approved access-model update. FastAPI could still serve business workflows, but database-level authorization and validation must be correct independently of it.
2. **Keep FastAPI as the only intended entry point.** Supabase documents a Data API pre-request function capable of examining request headers and checking additional API keys. A server-only high-entropy request credential could be added to FastAPI-to-Data-API requests; the pre-request check would reject requests without it. This is a possible containment layer, not a replacement for RLS or user JWT validation. It adds a database function/secret lifecycle, `SECURITY DEFINER` review, logging and rotation requirements. Supabase's documentation examples do not prove this pattern against CampusConnect's arbitrary-SQL threat, so a proof-of-concept and security review would be mandatory. Do not use the project secret/service-role key as this gate. [Supabase pre-request checks](https://supabase.com/docs/guides/api/securing-your-api)

If neither an owner-approved public Data API path nor a defensible FastAPI-only gate is acceptable, leave the Data API disabled and keep database implementation paused. Do not silently bypass the existing access restriction.

## Security analysis

### JWT verification

- Supabase Auth is the source of end-user credentials. FastAPI must validate the incoming JWT before processing a protected route; Supabase's Data API separately validates the bearer JWT. Verify allowed signing algorithm, signature using trusted project JWKS/keys, issuer, audience, `exp`, `nbf` where present, and a valid `sub`. Reject unknown/invalid keys and malformed claims. Never accept user identity from a request field or user-editable metadata.
- Key rotation and emergency revocation have caching implications for FastAPI's verifier. Use a controlled JWKS cache and define how urgent revocation is handled. Do not copy private signing material into PostgreSQL or application data.
- Forward only the validated original access token as a bearer token. Do not log it, persist it, include it in URLs, or forward refresh tokens. Make HTTP client headers request-scoped; do not mutate a shared global Supabase client session between concurrent users.
- Account suspension or role revocation may not immediately invalidate an already-issued access token. Sensitive RLS checks should consult current application account/role state in PostgreSQL rather than trust stale user-editable metadata. Define acceptable token/session revocation delay before launch.

### RLS and table grants

- Enable RLS on every exposed table. Grant only operations and columns actually needed. An RLS policy is not a substitute for revoking broad table or function privileges.
- Use `authenticated` and `anon` as API roles, plus `auth.uid()`/verified claims for the subject. Fail closed when claims are missing. Do not create a policy that grants all rows when `auth.uid()` is null.
- Teacher policies must match the verified subject to the profile owner. Applicants remain restricted until email verification and one-time campus-admin registration approval. Campus-admin decision policies must check active campus-scoped authorization from authoritative database state and prohibit self-approval.
- Public/anonymous read must be a narrow allowlist only. Teacher email and phone must never be returned. Protect pending sensitive values and internal reviewer notes even if the API client changes filters or selects additional columns.
- PostgreSQL RLS is row-level, not a full column-confidentiality mechanism. Use safe projections, column privileges, response schemas, and private/non-exposed schemas as appropriate. Avoid `SELECT *` in public or teacher-facing routes.
- Composite same-campus foreign keys remain required for relational integrity. RLS alone cannot prevent inconsistent campus references introduced by a privileged or buggy write path.

### Service-role and administrative operations

- Never use `service_role`/secret key for routine data queries. It bypasses RLS; do not assume that setting `apikey` to a publishable key while using an elevated bearer token preserves user RLS.
- Campus-admin approval and rejection should travel with that administrator's own JWT, and RLS/database transition checks must confirm campus scope, target pending state, no self-approval, and same-transaction audit history.
- First administrator bootstrap and emergency recovery remain separate owner-controlled privileged procedures. They must not be made available through public RPC or normal teacher endpoints.
- If any exceptional privileged service operation is approved, isolate it from normal request clients, require an independent authorization path, narrowly scope the data and action, audit it, and test that no user JWT/session can leak into or replace its credential context.

### Database functions and arbitrary SQL risk

Supabase's REST API accepts structured HTTP operations and exposes only granted objects; it is not a general `psql` endpoint. This sharply reduces the ordinary SQL attack surface. It does not make every RPC or database function safe.

- Do not expose a generic SQL runner, dynamic query endpoint, or function that accepts caller-selected SQL, role, subject, campus, or authorization context.
- Prefer simple, `SECURITY INVOKER` functions with fixed operations. Use bound parameters; prohibit unsafe dynamic SQL. Grant `EXECUTE` only to roles that need each function.
- Avoid `SECURITY DEFINER` unless necessary. If used, fix `search_path`, minimize owner privileges, validate every input and actor against verified request context, avoid caller-controlled identifiers/SQL, audit privileged effects, and test RLS interactions. Function execution must not become a way to select arbitrary user identity.
- The Data API trust model relies on Supabase/PostgREST to authenticate the signed JWT and provide request claims for RLS. The public documentation reviewed describes this supported flow, but does not promise that caller-controlled SQL executing inside a database function cannot alter transaction settings that RLS helpers consult. Thus this architecture does **not** prove resistance after arbitrary SQL has already been obtained within PostgreSQL. Avoid such execution paths and get vendor/security confirmation before treating the stronger requirement as met.

## Mandatory security requirement: explicit assessment

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

**Assessment: NOT DEMONSTRATED under the strict requirement.**

- In the proposed Data API architecture, FastAPI would no longer hold or use a shared PostgreSQL login for ordinary user-scoped operations. A request attacker therefore cannot simply steal that application SQL credential from the normal FastAPI data path, because it does not exist there.
- Supabase's supported Auth+Data API+RLS flow binds API requests to a signed user's JWT and avoids trusting a user ID supplied by the frontend. This is a meaningful protection against normal API callers and removes the particular FastAPI GUC handoff problem.
- The owner requirement is stronger: it asks what happens after arbitrary SQL execution under a shared application database credential has already been achieved. The reviewed Supabase documentation does not guarantee that RLS identity claims remain unalterable under that condition, nor does it certify arbitrary SQL inside an exposed function as safe.
- So the proposal **removes the shared credential from application request handling**, but it does not prove that any shared database execution context is secure once arbitrary SQL runs inside it. We must not describe this as an unconditional pass of the owner's requirement.

For a future approval, either Supabase must confirm that the intended Data API architecture is the accepted way to satisfy the stated threat model because no application SQL credential or arbitrary SQL interface is exposed, with the limitation clearly documented, or an adversarial proof must establish the guarantee on the actual supported stack. If the owner requires the exact post-compromise property even when arbitrary SQL is running inside the shared PostgREST database role, remain **NOT APPROVED** unless Supabase provides a supported, tested boundary that proves it.

## Performance, reliability, and recurring cost

- **Expected recurring-cost advantage:** Supabase's built-in Data API is part of the Supabase platform; this design adds no separate database gateway or proxy subscription. It is likely lower ongoing cost than adding a custom gateway. This does not assert that all Supabase plans, usage, egress, or rate limits are free; check the selected plan before launch.
- **Request path:** FastAPI adds one HTTP call to PostgREST for each logical database operation, so latency is higher than a direct PostgreSQL query. Avoid N+1 calls; use relational selects/batching where appropriate; bound page size; keep FastAPI response contracts stable. Supabase describes the Data API as a thin REST layer executing generated SQL against PostgreSQL.
- **Capacity:** Supabase describes the API as suitable for high-throughput workloads, but 1,000 daily CampusConnect users is not itself a sizing guarantee. Validate peak concurrent requests, query shape, indexes, API limits, and connection pool usage with synthetic load in a later authorized validation step.
- **Reliability:** Data API availability becomes a runtime dependency for FastAPI. Apply timeouts, bounded retries only for idempotent operations, circuit-breaking/backpressure as appropriate, and safe error mapping. Do not silently fall back to a shared direct database connection when the API is unavailable.
- **Operational cost:** JWT verification, token/header isolation, API schema/grants, RLS, rate-limiting, and possible request-key rotation add operational complexity. The pre-request gate, if chosen, is a DB function and secret-management responsibility even though it does not add a separate service.

## Required proof-of-concept and security tests (future work only)

No SQL, tests, migrations, or database connection were created or run for this review. Before implementation is approved, a separately authorized proof must use synthetic CampusConnect-only records and the least-privilege roles:

1. Valid Auth JWT produces only its own RLS-authorized teacher/applicant rows; wrong issuer, audience, signature, expiry, malformed subject, and revoked/unknown key fail safely.
2. FastAPI forwards only the current request's bearer token. Concurrent users on reused HTTP clients cannot inherit each other's Authorization header, and tokens never appear in logs, errors, URLs, or persisted request state.
3. Changing user IDs, campus IDs, filters, embedded relationships, sort clauses, and pagination cannot access another user's or campus's rows.
4. Missing JWT sees only the intentionally public projection; no drafts, pending/rejected values, contact fields, internal notes, role assignments, or audit events are exposed.
5. A teacher cannot approve their own registration/profile change, change review state, grant roles, or mutate a submitted immutable revision. Campus admins cannot decide outside their assigned campus.
6. Role revocation, account deactivation, suspension, and token expiry have measured and acceptable effect times; stale JWT metadata alone cannot preserve privilege.
7. Review every exposed function by role and behavior. Attempt caller-controlled SQL, dynamic SQL injection, direct identity/claim alteration, untrusted `SECURITY DEFINER` invocation, and execution with missing/forged context.
8. If a server-only Data API gate is used, unauthenticated and authenticated direct calls without its secret are blocked; the secret cannot be read from exposed schemas, error messages, logs, function results, or browser bundles; rotation and failure behavior are tested. Also test that the gate never substitutes for RLS.
9. Verify RLS enabled state, object grants, exposed schemas, default privileges, function `EXECUTE`, view security mode, application-role flags, and absence of service-role/DB-password runtime fallback.
10. Measure rate limits, abuse handling, response filtering, query plans, and peak-load behavior under the intended plan. Test public directory privacy and cache invalidation on suspension/reinstatement.

## Required owner decision before any implementation

The technical recommendation is to investigate **FastAPI → Supabase Data API with the original user JWT and publishable key**, without any direct PostgreSQL credential in normal app runtime. But the initial restriction on Data API application-table access is already owner-approved. The owner must approve a documented change before anyone enables that access or builds the server-only API gate. This review does not treat the request to investigate as approval to alter Supabase settings.

The owner does not need to choose SQL implementation details. The security team/engineering work must first return a clear pass/fail against the above acceptance criteria. If the Data API pattern cannot prove the strict arbitrary-SQL boundary, keep the existing **NOT APPROVED** hold and bring back a simpler decision framed as: whether removing all app-held SQL credentials and exposing only a restricted Auth+RLS HTTP interface adequately addresses the risk, or whether the original post-compromise guarantee remains mandatory.

## Sources checked

Official documentation checked on **2026-12-07**:

1. [Supabase Data REST API](https://supabase.com/docs/guides/api) — PostgREST design, two-tier and three-tier usage, API roles and RLS integration.
2. [Supabase Securing your API](https://supabase.com/docs/guides/api/securing-your-api) — grants/RLS, schemas, pre-request checks, custom key checks, function grants and Data API disablement.
3. [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) — `auth.uid()`, JWT helper behavior, RLS requirements and safe views.
4. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) — publishable versus secret keys and `BYPASSRLS` implications.
5. [Supabase JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys) — asymmetric signing, JWKS, key rotation and revocation behavior.
6. [Supabase API key migration guide](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys) — legacy `anon`/`service_role` key migration status.
7. [Data API exposure change](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically) — explicit exposure/grant behavior for new tables.
8. [PostgreSQL 17 parameter settings](https://www.postgresql.org/docs/17/config-setting.html) — many session settings can be changed by ordinary users; setting scope is not identity proof.
9. CampusConnect source documents: `database-strong-identity-final-decision-framework.md`, `database-identity-and-rls-security-design.md`, `database-implementation-readiness.md`, `database-requirements.md`, `database-security-governance-decisions.md`, and `api-standards.md`.

## Scope and completion confirmation

- Only this planning document is created by this task: `backend/docs/database-supabase-data-api-architecture-review.md`.
- No SQL, migrations, tables, policies, functions, roles, tests, database connections, Supabase project changes, package installations, backend application changes, or frontend changes were made.
- No support ticket or external message was submitted.
- No legacy Teacher Locator data was accessed or reused.
- No Git commit or push was made. Step 5.3.2/database implementation has not started.
