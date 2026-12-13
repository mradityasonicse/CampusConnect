# Deep review: database identity mechanisms C and D

**Status:** Technical investigation only. Conclusions distinguish documented capabilities from security judgment. No mechanism is approved by this document.
**Scope:** Option C (database-side validation of signed Supabase JWTs) and Option D (trusted database gateway/function boundary), for FastAPI direct PostgreSQL access with RLS and connection pooling.
**Source-of-truth documents reviewed:** `database-identity-and-rls-security-design.md`, `database-requirements.md`, `database-implementation-readiness.md`, `database-security-governance-decisions.md`.

## Executive finding

The investigation found a currently documented Supabase direct-Postgres pattern: Supabase's `@supabase/server` middleware verifies JWT claims using project JWKS, begins a transaction, sets `request.jwt.claims` transaction-locally, and `SET LOCAL ROLE` to `authenticated` or `anon`; each query is wrapped in its own short transaction. This demonstrates platform compatibility of a transaction-local claims-plus-role pattern with Supabase PostgreSQL and RLS. The documented middleware is Node/Deno TypeScript (`pg`), does not support custom roles in the cited reference, and is not evidence of a supported FastAPI library or of protection against arbitrary SQL executed using the same DB credential. [Supabase `withPostgresClient`](https://supabase.com/docs/reference/server/middleware-withpostgresclient)

Option C is not established as a suitable implementation for this project. The Supabase `pgjwt` extension can parse/verify JWTs using a supplied secret, but the official docs say it is deprecated on PostgreSQL 17. It documents HS256/shared-secret usage, not a complete supported asymmetric JWKS rotation and revocation verifier for this project. The local Supabase config was previously observed as PostgreSQL major 17; the hosted version has not been verified. Do not introduce or rely on `pgjwt` for the initial target. [Supabase `pgjwt`](https://supabase.com/docs/guides/database/extensions/pgjwt)

Option D is viable as an architectural pattern only if it provides a real trust boundary. A function that merely accepts `user_id` or JWT claims from the same SQL role and writes them into a custom GUC is not such a boundary: a SQL-injection or arbitrary-SQL attacker with that role may set the GUC directly, invoke the function for a victim, or issue another query in the same transaction. `SECURITY DEFINER` changes privilege context; it does not authenticate the caller-supplied identity. A narrowly scoped function that independently verifies a JWT with a safely managed asymmetric public key could be defensible in principle, but no supported Supabase/FastAPI ready-made implementation or verified PostgreSQL 17 key-rotation/revocation path was found in the reviewed official docs.

**Conclusion:** Neither C nor D, as currently concretely specified for FastAPI, is sufficiently supported and defensible to select without further owner/security review. Do not force a recommendation. The documented Supabase middleware pattern is a candidate implementation reference, not an approval or drop-in FastAPI solution; its residual arbitrary-SQL trust limitation must be explicitly accepted or mitigated.

## Verified platform capabilities and limits

### Supabase direct PostgreSQL connections

**VERIFIED:** Supabase provides direct PostgreSQL connections and shared/dedicated pooler modes. Supabase recommends direct connections for persistent backends and transaction pooling for workloads with many short-lived connections; transaction mode has limitations such as prepared statements and session state. Supabase notes the application driver's pool is separate from Supabase's pooler. [Connect to Supabase Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)

**VERIFIED:** The Supabase `withPostgresClient` server middleware documents connecting directly to PostgreSQL while retaining RLS: it starts a short transaction per query, injects `ctx.jwtClaims` into `request.jwt.claims` with transaction-local `set_config(..., true)`, then switches role locally to `authenticated` or `anon`. It says the claims came from preceding JWKS-verifying `withSupabase`/`withClaims` middleware and that transaction-local state avoids pooled-connection leakage. It refuses unsupported role claims, including `service_role`, in this middleware. The cited reference is for Node/Deno `pg`; it is not a Python/FastAPI implementation. It shows a supported Supabase platform pattern, not a proof that any caller sharing the DB credential cannot forge GUC state. [withPostgresClient](https://supabase.com/docs/reference/server/middleware-withpostgresclient), [withClaims](https://supabase.com/docs/reference/server/middleware-withclaims)

**VERIFIED:** Supabase's RLS documentation says `auth.uid()` reads the request identity claim and returns NULL when there is no `sub`; policies must fail closed. It warns against using user-editable metadata for authorization and notes JWT metadata can be stale until refresh. It documents `security_invoker` views on PostgreSQL 15+ to preserve underlying RLS semantics. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

### JWT signing keys and database verification

**VERIFIED:** Supabase supports both a legacy shared JWT secret and newer asymmetric JWT signing keys. For asymmetric keys, a JWKS endpoint exposes public verification keys; public keys can verify but cannot mint tokens. Supabase documents key states/rotation and cache timing. Applications that locally cache keys must manage standby-key availability and remove revoked keys; stale local copies can continue trusting a revoked key. Supabase says the legacy secret can be extracted, while private/shared material for the newer signing-key system is not extractable from Supabase. [JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys)

**VERIFIED:** Supabase `pgjwt` provides sign/verify functions using a supplied secret and supports HS256 in the documented examples. Supabase documents it as deprecated for PostgreSQL 17. It does not, in the reviewed reference, establish a supported in-database verifier that fetches/caches asymmetric JWKS, validates key rotation/revocation, and binds claims securely to a FastAPI DB session. Putting a legacy shared secret in the database increases compromise impact; sharing that secret with both Auth and DB verification can enable token minting if exposed. [pgjwt extension](https://supabase.com/docs/guides/database/extensions/pgjwt)

### PostgreSQL role, RLS, and function semantics

**VERIFIED:** PostgreSQL RLS is additional to SQL grants, defaults to deny when enabled with no applicable policy, and is bypassed by superusers and `BYPASSRLS` roles; table owners normally bypass RLS too. A policy does not protect against a role that bypasses it. [PostgreSQL Row Security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)

**VERIFIED:** `SECURITY DEFINER` functions execute with the function owner's privileges. PostgreSQL warns to use a `search_path` that excludes schemas writable by untrusted users, account for `pg_temp`, and revoke default `PUBLIC` EXECUTE then grant selectively. Supabase likewise cautions that definer functions can inherit RLS-bypass privileges from privileged owners. [PostgreSQL CREATE FUNCTION](https://www.postgresql.org/docs/current/sql-createfunction.html), [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Option C — database-side JWT validation

### Potential design

FastAPI verifies the access token as required by the approved architecture, then passes the signed token (or verified assertion) to a database verifier. The database verifies signature, allowed algorithm, issuer, audience, expiry/not-before, subject and role, and only then establishes claims for RLS within the same transaction.

### Security analysis

- If PostgreSQL only reads `request.jwt.claims`, `request.jwt.claim.sub`, or another GUC, it is not validating the signature. A DB client able to set that GUC can assert another `sub` and role.
- If PostgreSQL validates an asymmetric JWT itself, only public verification keys should be needed, avoiding a long-lived signing secret. But key retrieval/cache/rotation/revocation and algorithm support must be implemented correctly. No reviewed official source establishes a built-in Supabase Postgres verifier for arbitrary direct FastAPI connections that handles these requirements automatically.
- `pgjwt` is not a suitable shortcut for the observed PostgreSQL 17 local target: Supabase marks it deprecated there, and the documented HS256-secret model would introduce a sensitive verification secret into the DB. The hosted Postgres version remains unverified.
- Even valid signed JWT claims can contain stale authorization metadata. Use JWT for authenticated subject; re-check mutable campus-admin assignments and account state from DB, or explicitly define acceptable claim staleness/revocation latency.
- If an attacker achieves arbitrary SQL as the shared application role, passing a valid victim token is not the only concern: if the verifier function accepts a token argument and caller may query as that subject, the attacker can replay any stolen valid token within its validity. If the attacker cannot steal a token but can call verifier only with their own token, signature verification constrains subject. However, database grants/role switching and function interfaces must ensure the caller cannot set claims separately or invoke arbitrary protected operations as a verified identity without possession of the token.

### Assessment

**VERIFIED:** JWT cryptographic verification is feasible in application code, and Supabase supports public JWKS for asymmetric keys.
**NOT VERIFIED:** A maintained, supported native Supabase PostgreSQL/FastAPI mechanism for database-side asymmetric JWT verification with safe JWKS rotation/revocation and secure role transition.
**PROPOSED:** Do not select C until a concrete verifier, key lifecycle, supported PostgreSQL 17 compatibility, and arbitrary-SQL threat analysis are reviewed. Do not store a shared signing secret in the DB as a convenience.

## Option D — trusted gateway/function boundary

### Variant D1: gateway injects verified claims (documented Supabase pattern)

Supabase documents `withPostgresClient`: trusted middleware verifies claims via JWKS, then for each query runs a transaction-local claims injection and role switch to `authenticated`/`anon`. This is the strongest concrete direct-Postgres capability found in the official docs and demonstrates RLS-compatible pooling semantics.

**Limitations:** It is a TypeScript/Node/Deno middleware, not a FastAPI/Python primitive. Reimplementing the sequence in FastAPI is possible as ordinary PostgreSQL transaction operations, but reproduces the trust issue: the shared DB credential can generally issue `set_config` itself if it can execute arbitrary SQL. The Supabase doc establishes transaction locality, not resistance to SQL injection by a caller that has the DB credential. The request owner must decide whether normal application SQL injection is in-scope as a principal-compromise threat and what mitigation suffices.

### Variant D2: `SECURITY DEFINER` identity setter or query gateway

A narrow definer function could be designed to set context or perform a bounded operation. Merely hiding `set_config` inside a function does not authenticate `p_user_id`; if the application role can call `set_identity(victim_uuid)`, it can impersonate the victim. Giving callers arbitrary SQL plus a trusted setter creates a confused deputy. A function that accepts a signed token and cryptographically verifies it could do more, but then becomes an Option C verifier plus a privileged execution boundary.

To be defensible, a definer boundary would need all of: non-login/non-owner function owner with only exact required rights; no `BYPASSRLS` unless independently justified; fixed safe `search_path` and qualified object names; `pg_temp` handling; revoke EXECUTE from PUBLIC and selectively grant; strict argument validation; no dynamic SQL; no generic query-string argument; atomic transaction context; explicit RLS behavior; and audit of privileged actions. These controls reduce privilege escalation but do not by themselves prevent SQL injection using an exposed identity assertion function.

### Assessment

**VERIFIED:** Supabase documents a trusted application middleware pattern that performs the identity-context setup itself and uses RLS. PostgreSQL documents safe function hardening practices.
**NOT VERIFIED:** A supported FastAPI/Supabase package that supplies the same semantics, or a SQL-only function boundary that prevents the shared application role from forging identity under arbitrary SQL.
**PROPOSED:** D1 may be evaluated as a FastAPI adaptation if the residual threat is explicitly accepted and compensating controls are approved. D2 should not be considered secure merely because it uses `SECURITY DEFINER`; require independent identity verification or do not use it as an identity boundary.

## Attack scenarios

| Scenario | Option C: database verifier | Option D: gateway/function |
|---|---|---|
| Client supplies victim UUID in HTTP body | Safe only if ignored and DB derives subject from verified token | Safe only if gateway ignores body identity and verified context is used |
| Direct SQL session calls `set_config` with victim claims | Signature validation helps only if RLS verifies signed token itself; GUC-only claim reading is forgeable | D1 shared DB credential may be able to set the same GUC; D2 callable identity setter is forgeable if it trusts caller UUID |
| SQL injection under application DB login | Arbitrary SQL can bypass app-level verifier flow if protected tables trust mutable GUC; a database verifier must run on every query and control role/context securely | Can invoke any granted setter/function and query as victim if context is forgeable; arbitrary SQL must be treated as application-principal compromise |
| Stolen valid JWT | DB verifier accepts it until expiry/revocation; short TTL/revocation strategy matters | Gateway accepts it after normal FastAPI JWT verification; same bearer-token risk |
| Malicious `SECURITY DEFINER` owner/path | Definer may bypass RLS or access secrets; policy relies on a privileged verifier | Definer may become confused deputy; unsafe `search_path`, broad owner rights, PUBLIC EXECUTE exacerbate risk |
| Pool reuse after rollback/error/cancel | Must set and consume claims transaction-locally; verifier must not leave session state | Supabase middleware uses transaction-local setting; FastAPI adaptation must guarantee rollback/cleanup and pooler compatibility |
| Signing key rotation/revocation | Database verifier cache must refresh and reject revoked keys; stale cache accepts old tokens | FastAPI verifies JWKS; gateway context is valid only if FastAPI verification is current and trustworthy |

## Comparison matrix

| Dimension | Option C: DB validates JWT | Option D1: trusted middleware context | Option D2: definer/query gateway |
|---|---|---|---|
| Supabase support evidence | `pgjwt` exists but deprecated on PG17; asymmetric DB verification path not established | Official Supabase Node middleware documents direct PG + transaction-local claims + role switching | PostgreSQL supports definer functions; no identity-safe implementation established |
| FastAPI fit | Requires DB verifier and key lifecycle | Pattern can be ported using DB transaction commands, but official helper is not Python | Custom functions and FastAPI protocol required |
| Identity assertion | Strong if DB independently verifies asymmetric JWT on every protected execution | Verified by trusted FastAPI, then represented as claims; shared DB role may forge through arbitrary SQL | Strong only if function independently verifies token; arbitrary subject argument is not secure |
| SQL injection tolerance | Potentially better only if all protected queries verify signed token and caller cannot change effective role/context; still arbitrary SQL may exploit DB grants | Weak against arbitrary SQL after the shared app DB credential is compromised | Depends on strict constrained interface; generic query gateway is high risk |
| RLS | Yes, if role/grants/policies configured correctly | Yes; documented example switches to `authenticated`/`anon` | Yes in theory, but definer owner can bypass/alter enforcement if misconfigured |
| Key handling | DB needs public JWKS/cache for asymmetric; shared secret is unsafe and undesirable | FastAPI middleware holds public JWKS; DB only receives verified claims | Same as C if function verifies; otherwise gateway trusts app claim |
| Pooling | Transaction-local verifier/context required | Official pattern explicitly transaction-local per query | Must be transaction-local and function-atomic |
| Complexity/operations | High: crypto/JWKS/revocation in DB; extension compatibility concern | Medium-high for FastAPI adaptation; less custom crypto in DB; careful driver/pool handling | High: function ownership, grants, `search_path`, function API, audit and review |
| Performance | Signature verification per query/transaction and key lookup/cache; measure | One short transaction per query; extra role/context setup; measure | Function call/transaction overhead; dynamic/function boundary costs; measure |
| Current decision | Not selected | Candidate only; not approved | Not selected; no generic definer setter |

## Recommendation

**No forced recommendation.** The reviewed material supports the following bounded conclusions:

1. Direct Supabase PostgreSQL plus RLS is supported, and Supabase documents a Node/TypeScript middleware that propagates JWKS-verified claims transaction-locally and switches to RLS roles.
2. That documentation does not prove a FastAPI implementation is protected from arbitrary SQL using the shared DB credential. A custom GUC remains writable by SQL callers who can set it; `SET LOCAL` solves lifetime/leakage, not authenticity.
3. Database-side JWT verification could supply a stronger boundary if it uses asymmetric public keys, validates every relevant claim, handles rotation/revocation, and prevents caller-controlled context/role changes. The reviewed Supabase docs do not establish a supported PG17 implementation. Supabase's documented `pgjwt` is deprecated for PG17 and is not an adequate substitute.
4. A `SECURITY DEFINER` wrapper is not sufficient on its own. It must authenticate assertions or perform only constrained operations; otherwise it is a privilege-escalation/identity-forgery interface.

Therefore, **C and D remain unselected** pending a concrete supported design and explicit security acceptance of the arbitrary-SQL threat. If the owner requires that even arbitrary SQL under the application role cannot impersonate another user, neither the plain GUC pattern nor a UUID-taking function satisfies that requirement. A stronger authenticated DB principal or independently verifiable assertion boundary must be demonstrated before proceeding.

## Remaining uncertainties and owner decisions

1. Is the threat model required to resist arbitrary SQL execution under the shared FastAPI database login, or is that treated as compromise of the backend service principal? What residual risk is acceptable?
2. May the project adopt/supply a TypeScript service component using Supabase's documented `withPostgresClient`, or must the path remain native FastAPI/Python? The initial product architecture specifies FastAPI; changing runtime boundaries requires owner approval.
3. If adapting the documented middleware pattern, what exact DB login role can run `SET LOCAL ROLE authenticated`, and can it also set/replace `request.jwt.claims` directly? Demonstrate least privilege and no `BYPASSRLS` without assuming GUC write protection.
4. Is there an approved PostgreSQL 17-compatible asymmetric JWT verifier with maintained JWKS rotation/revocation support? If proposed, identify maintainer, extension/runtime support, update path, failure mode, and security review evidence.
5. Which JWT signing system, issuer, audience, algorithms, key cache TTL, standby-key rollout, revocation propagation, and token expiration policy apply to the hosted project? No project was accessed to inspect these settings.
6. Which direct connection/pooler mode and Python driver will be used? Confirm transaction-pooling support, prepared statement settings, reset semantics, cancellation behavior, TLS, and pool sizing.
7. What is the approved policy for any `SECURITY DEFINER` function: owner role, RLS behavior, safe `search_path`, execute grants, data scope, and audit semantics?
8. How quickly must teacher/admin role revocation, account closure, and suspension affect already-issued access tokens?
9. Does the existing owner-approved requirement “untrusted clients must never forge identity” include an attacker who achieves SQL injection through FastAPI? This review recommends treating such a compromise as in-scope for impact analysis, not silently assuming it away.

## Implementation prerequisites

- Written owner/security approval of a specific Option C or D implementation and its arbitrary-SQL residual-risk posture; otherwise do not implement identity propagation.
- Proof in a representative test design that the application DB role cannot claim another identity through GUC changes, direct function calls, role switching, or injected SQL—or explicit risk acceptance with compensating controls.
- Verify PostgreSQL major version and supported extensions without connecting as part of this task; PostgreSQL 17 deprecates Supabase `pgjwt`.
- Define issuer/audience/signature verification, public JWKS cache and rotation/revocation behavior; no long-lived shared signing secret in the database.
- Define transaction scope: verify claims in FastAPI, establish context and set role in one transaction, execute only that unit of work, commit/rollback before returning connection, no session-state carryover.
- Use a non-owner least-privilege DB role with `BYPASSRLS=false`; prevent table ownership, role administration, schema/policy changes, and unreviewed function execution.
- Harden any definer function: dedicated owner, narrowly scoped rights, fixed trusted `search_path`, no unsafe dynamic SQL, revoke PUBLIC execute, selectively grant, explicit validation and audit.
- RLS/grant tests must include forged GUC/claims, spoofed subject, direct DB role, SQL injection/arbitrary SQL, missing context, cross-campus IDs, no-self-approval, pool reuse after every failure path, key rotation/revocation, and privilege escalation.
- Confirm owner-approved Data API restriction and public projection design; anonymous directory access must not expose base application tables.

## Sources consulted

- [Supabase `withPostgresClient`: direct PostgreSQL, transaction-local claims and role switching](https://supabase.com/docs/reference/server/middleware-withpostgresclient)
- [Supabase `withClaims`: JWKS verification and claim context](https://supabase.com/docs/reference/server/middleware-withclaims)
- [Supabase JWT signing keys: JWKS, asymmetric keys, rotation and revocation](https://supabase.com/docs/guides/auth/signing-keys)
- [Supabase `pgjwt`: API and PostgreSQL 17 deprecation](https://supabase.com/docs/guides/database/extensions/pgjwt)
- [Supabase PostgreSQL connection modes and pooling](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase RLS: `auth.uid`, grants, views and security-definer considerations](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [PostgreSQL row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [PostgreSQL `CREATE FUNCTION` security guidance](https://www.postgresql.org/docs/current/sql-createfunction.html)

## Scope confirmation

Documentation only. No SQL, migrations, code, tests, database connection, Supabase remote inspection/change, package installation, or Git commit/push occurred. No legacy Teacher Locator data was accessed or used. Database implementation has not started; Step 5.3.2 remains unstarted.
