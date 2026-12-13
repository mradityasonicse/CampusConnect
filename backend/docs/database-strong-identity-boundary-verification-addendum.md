# Strong identity boundary verification addendum

**Status:** Research-only verification addendum. No identity architecture is approved by this document.
**Repository:** `F:\CampusConnect\working\campusconnect`
**Research checked:** 2026-12-06
**Purpose:** Record a fresh verification of Supabase JWT/key support, PostgreSQL crypto options, the direct-Postgres middleware, and the remaining strong-identity boundary for CampusConnect.

## 1. Executive finding

The owner-approved strong-protection requirement remains unchanged. Current official Supabase documentation still does not show a Supabase-managed bridge that creates a distinct PostgreSQL login for each Supabase Auth end user. Database Token Access remains a public-alpha project/team credential feature, with role mapping to existing database roles rather than one database role per Auth user.

Current Supabase Auth signing-key documentation lists asymmetric **ES256** and **RS256**; **EdDSA is still marked “Coming soon”** as of this research check. Supabase's supported PostgreSQL crypto options do not establish a production-ready in-database verifier for those current algorithms: `pgcrypto` documents HMAC/hash and PGP functions but says PGP signing is unsupported; `pgjwt` remains deprecated on PostgreSQL 17; Supabase marks `pgsodium` pending deprecation and advises against its use. Upstream `pgsodium` has Ed25519 signature primitives, but that does not make it a supported or suitable Supabase JWT verifier.

One additional non-Supabase candidate surfaced: Neon’s `pg_session_jwt` has code/configuration for PostgreSQL 17 and documents JWK-based JWT validation. Its upstream README warns that it is under active development and its API may change. It is not in Supabase’s current documented extension list, and it is not established as supported on hosted Supabase. More critically, its documented JWK configuration uses a client connection startup option (`PGOPTIONS`); PostgreSQL documents that backend-context settings can be supplied in the connection startup packet by any user. Unless the deployment independently pins the verifier key and prevents a shared-credential client from overriding it, this can let a fresh client connection choose its own verification key. Supabase pooler behavior and any server-side override remain unverified. This extension therefore does **not** currently pass the CampusConnect criterion.

Supabase’s official `withPostgresClient` remains a Node/Deno TypeScript direct-Postgres pattern: it installs verified JWT claims into a transaction-local setting and switches to `authenticated`/`anon`, then executes the query in a short transaction. This prevents state from leaking between pooled transactions, but the shared database login can still set mutable transaction context when arbitrary SQL runs under that login. The Python SDK offers `auth.get_claims()` to verify claims against JWKS; this is not an official FastAPI/direct-Postgres RLS middleware equivalent.

**Conclusion:** Neither per-user PostgreSQL principals, an independent shared-credential gateway, nor the current in-database JWT-verification leads are demonstrated as an implementable, Supabase-supported solution to the hard requirement. No architecture is approved. The next step is written vendor confirmation and/or an isolated technical proof that addresses immutable key configuration, identity binding, pooler behavior, and arbitrary SQL under every shared credential.

## 2. Unchanged owner-approved security requirement

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

This is a hard acceptance test. A GUC, `SET LOCAL`, role supplied in a request, `SECURITY DEFINER` wrapper, gateway boundary, or signed claim is not sufficient unless the database-side identity source cannot be forged, replaced, or bypassed by the stipulated attacker. The requirement is not narrowed in this addendum.

## 3. Supabase Database Token Access — verified status

**VERIFIED from current official Supabase documentation (checked 2026-12-06):**

- Database Token Access remains a **public alpha feature preview**.
- Eligible token holders are Supabase project team members, approved OAuth apps, and automated jobs. The token acts as a database password.
- The project must enforce SSL and run hosted Postgres `17.6.1.081` or later.
- It supports direct connections and the shared Supavisor pooler, but **not** the dedicated PgBouncer pooler.
- A member access rule lets a project member assume an already existing login role. It does not create a unique PostgreSQL role/user for that person. Supabase explicitly notes that several team members may connect under the same database role.
- Removing/changing a member access rule, token expiry/revocation, or role expiry blocks new connections but leaves existing direct connections open; those must be terminated separately. Transaction-mode shared-pooler behavior differs and may disconnect clients.

Sources: [Supabase Database Token Access](https://supabase.com/docs/guides/platform/database-token-access), [member access rules](https://supabase.com/docs/guides/platform/database-token-access/member-access-rules), and [feature status](https://supabase.com/features/database-token-access).

**What it does not establish:** This is not a Supabase Auth end-user credential bridge, does not bind `auth.users.id` to a unique `session_user`, and does not provide per-teacher database credential provisioning/recovery. It cannot be used as proof that Candidate A is supported for CampusConnect end users. No project setting was changed or inspected.

## 4. Supabase JWT algorithms and key discovery

**VERIFIED:** Supabase's current [JWT Signing Keys documentation](https://supabase.com/docs/guides/auth/signing-keys), updated 2026-11-20, lists:

| Algorithm | Current documented status | Key type and implication |
|---|---|---|
| ES256 | Supported asymmetric option; recommended over RSA | P-256 public key is discoverable for signature verification. The verifier needs correct JWK parsing and JOSE claim validation. |
| RS256 | Supported asymmetric option | RSA public key is discoverable for verification. |
| EdDSA | “Coming soon” | Not a currently documented Supabase Auth signing option in the checked guide. |
| HS256 | Legacy symmetric option; not recommended for production | Verifier needs the same secret as signer. A database-held/shared HS256 secret is especially unsafe under arbitrary SQL if the attacker can use it to mint a valid token. |

The Auth JWKS endpoint is `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` and contains public keys for asymmetric signing modes. Supabase documents a ten-minute edge cache plus possible additional client-library in-memory caching. Key rotation changes the signing key for new tokens while old keys may remain trusted until explicitly revoked; key revocation and caches affect freshness. The database verifier would need a reliable `kid` selection, allowlisted algorithms, exact issuer/audience/expiry validation, safe JWKS refresh/rotation, fail-closed behavior, and a defined token-revocation model. A public JWKS avoids putting a signing secret in the database, but only if the trusted key source cannot be replaced by the DB caller.

Sources: [JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys), [Supabase JWT guide](https://supabase.com/docs/guides/auth/jwts), [JWT fields](https://supabase.com/docs/guides/auth/jwt-fields).

**Unresolved:** This project’s actual signing algorithm, current/previous keys, issuer/audience, token lifetime, JWKS cache configuration, and revocation requirements were not inspected. They must not be inferred from current documentation.

## 5. PostgreSQL cryptographic extension findings

### `pgcrypto`

**VERIFIED:** PostgreSQL’s [pgcrypto documentation](https://www.postgresql.org/docs/17/pgcrypto.html) includes digest/hash and HMAC functions. HMAC is a symmetric message-authentication code: a database able to verify with the shared secret may also be able to generate a valid MAC. Its PGP section explicitly states **“No support for signing.”** These functions do not provide a maintained JOSE/JWT verifier with Supabase asymmetric JWKS discovery, `kid` rotation, claim validation, revocation behavior, and a protected identity context.

### `pgjwt`

**VERIFIED:** Supabase’s [pgjwt documentation](https://supabase.com/docs/guides/database/extensions/pgjwt), updated 2026-06-08, says the extension is deprecated on Postgres 17; Supabase’s upgrade documentation says it is no longer included in Postgres 17. Its documented token functions accept a shared secret and algorithm. It is not a supported production answer for asymmetric ES256/RS256 verification on the initial Postgres 17 target.

### `pgsodium`

**VERIFIED:** Supabase’s [pgsodium page](https://supabase.com/docs/guides/database/extensions/pgsodium) now labels it pending deprecation and says Supabase does not recommend its use. The upstream [pgsodium project API](https://github.com/michelp/pgsodium/blob/main/README.md) documents Ed25519 public-key signature verification (`crypto_sign_verify_detached`). That establishes a cryptographic primitive upstream; it does **not** establish:

- Supabase support/availability for this CampusConnect hosted project or a stable PostgreSQL 17 runtime contract;
- a JOSE-compatible parser and full Supabase JWT claim-validation path;
- compatibility with current Supabase ES256 or RS256 tokens (Ed25519/EdDSA is a different algorithm family);
- a production key-discovery, rotation, revocation, cache, or failure-handling mechanism.

Since Supabase currently lists EdDSA as coming soon, pgsodium Ed25519 is not even a match for the currently documented Supabase Auth algorithm choices. Do not treat this primitive as a JWT identity boundary.

### Newly surfaced third-party lead: Neon `pg_session_jwt`

**VERIFIED upstream, not a Supabase guarantee:** The [Neon `pg_session_jwt` source](https://github.com/neondatabase/pg_session_jwt) describes a JWT session extension, JWK-based validation, and RLS claim helpers. The current upstream [`Cargo.toml`](https://github.com/neondatabase/pg_session_jwt/blob/main/Cargo.toml) is version `0.5.0`, defaults to the PostgreSQL 17 feature, and includes feature flags for PostgreSQL 17–19. Its README explicitly warns that it is under active development and the API may change. The Supabase extension overview’s current documented list does not include `pg_session_jwt`; no Supabase support/availability or vendor commitment was found. Treat it as an experimental third-party lead, not a supported CampusConnect dependency.

**Key-pinning issue:** The extension README says to initialize `pg_session_jwt.jwk`, including through libpq `PGOPTIONS`/connection options. PostgreSQL 17 documents that a parameter with `backend` context can be set for a session through the connection startup packet by any user; `PGOPTIONS` behaves as connection options. A shared-credential attacker able to make a new connection may therefore be able to select their own public JWK unless a trusted server-side configuration or provider-enforced control prevents override. A self-chosen public key lets the attacker create a corresponding private key and sign a fabricated subject token. The extension’s alternative `request.jwt.claims` fallback is explicitly documented as caller-modifiable and is insecure without a trusted API gateway.

This is a **documented design risk / architectural inference**, not a confirmed exploit against Supabase: the actual extension GUC context in a deployed build, Supavisor forwarding/allowlist behavior, role `SET` privileges, and any server-side override were not tested. The current Supabase extension catalog does not document this extension as installed/supported. Neon-specific release/support claims cannot be transferred to Supabase.

Sources: [pg_session_jwt README](https://github.com/neondatabase/pg_session_jwt), [upstream PostgreSQL 17 build features](https://github.com/neondatabase/pg_session_jwt/blob/main/Cargo.toml), [PostgreSQL parameter setting](https://www.postgresql.org/docs/17/config-setting.html), [PostgreSQL `pg_settings` contexts](https://www.postgresql.org/docs/17/view-pg-settings.html), [PostgreSQL libpq environment variables](https://www.postgresql.org/docs/17/libpq-envars.html), [Supabase extension overview](https://supabase.com/docs/guides/database/extensions).

## 6. Official Supabase middleware and Python support

**VERIFIED:** Supabase [`withPostgresClient`](https://supabase.com/docs/reference/server/middleware-withpostgresclient) is an official `@supabase/server` middleware pattern for Node/Deno with `pg`. It reads claims established by Supabase JWT-verification middleware, runs each query in its own short transaction, sets `request.jwt.claims` transaction-locally, and uses `SET LOCAL ROLE authenticated` or `anon`. It states this avoids claims/role state leaking through a pooled connection. It requires table grants as well as RLS.

**Security interpretation:** Transaction locality limits the lifetime of state and helps prevent accidental cross-request leakage when a connection is reused. It does not make the value cryptographically immutable to SQL executing under the same shared database login. If an attacker has arbitrary SQL under that login, the attacker can set transaction-local claims or call functions that write equivalent context. RLS enforcing those mutable claims cannot distinguish the legitimate API query from attacker SQL. This middleware is therefore evidence of a supported conventional RLS integration pattern, not proof against CampusConnect’s stronger arbitrary-SQL criterion.

**Python/FastAPI:** The official Supabase Python SDK documents [`auth.get_claims()`](https://supabase.com/docs/reference/python/auth-getclaims), which verifies a JWT against the project JWKS (when applicable). Supabase’s Python SDK documentation describes its data access as using the Data API. No official Supabase FastAPI/Python equivalent of `withPostgresClient`—a direct PostgreSQL helper that binds verified claims and role within a transaction—was found during this check. This is a scoped documentation finding, not proof that no third-party implementation exists. A Python JWT verification API does not itself securely propagate identity to direct PostgreSQL/RLS.

## 7. Candidate assessment

### Candidate A — per-user database principals

Still **unverified for Supabase Auth users**. PostgreSQL supports distinct login roles, but Database Token Access is for project members/apps/jobs and can map multiple people to one existing role. No supported provisioning, credential rotation/recovery, Auth account deactivation, or per-user pooler path was found. A would be the strongest conceptual identity boundary only if each request really authenticates to PostgreSQL as a distinct, non-switchable principal and every shared service credential is powerless over protected application data. This condition is not established.

### Candidate D — independent gateway

A gateway with no direct FastAPI DB credentials/network/grants can contain arbitrary SQL **confined to FastAPI**. A gateway using one shared database credential remains vulnerable to arbitrary SQL inside that gateway or theft of that credential if RLS trusts caller-set identity. It moves the trust boundary but does not by itself solve the stated shared-credential threat.

### Hybrid — independent JWT verification at a trusted database boundary

A potentially meaningful hybrid would have a database-verifiable asymmetric assertion with a public key pinned by trusted server/provider configuration, while FastAPI cannot choose or replace the verification key, all relevant JWT claims are verified, and RLS consumes only the verified subject. But current official Supabase sources reviewed do not establish a supported in-database ES256/RS256 verifier for Postgres 17. `pgcrypto`, `pgjwt`, `pgsodium`, and `pg_session_jwt` do not currently satisfy the combination of algorithm support, lifecycle, provider support, immutable key configuration, and arbitrary-SQL threat requirements. A GUC holding the signed token is still not sufficient if the attacker can supply a different verification key or use a fallback mutable claims context.

No architecture is selected or approved.

## 8. Threat-model table

| Attacker action | Required control | Current finding | Result under current documented choices |
|---|---|---|---|
| Arbitrary SQL in FastAPI | FastAPI must have no protected-data DB authority, or the shared login must be unable to set/replace any identity accepted by RLS. | A shared credential + mutable claims GUC is forgeable. D can remove direct DB access only for FastAPI-confined SQL. | **Fail / not demonstrated.** D only isolates this location; the gateway still needs a strong boundary. |
| Arbitrary SQL in gateway | Gateway SQL principal cannot impersonate, select another JWK, bypass RLS, or read protected tables outside the verified actor. | Shared gateway DB credential plus GUC/function identity remains caller-controlled. Third-party JWT verifier key configuration needs immutable pinning. | **Fail / unresolved.** Gateway alone relocates the risk. |
| Forged transaction-local setting | RLS identity must derive from authenticated DB principal or from a token whose signature is checked against an independently pinned key the SQL principal cannot change. | Supabase middleware’s `set_config(..., true)` is transaction-local, not write-protected. pg_session_jwt’s documented startup JWK setting needs Supabase/pooler pinning confirmation; fallback claims are explicitly mutable. | **Fail** for GUC-only propagation; **unproven** for verifier extension. |
| Stolen shared database credential | Credential must not provide access to protected data or allow role/key/identity assumption; alternatively all access must be bound to per-user authentication the stolen credential cannot forge. | Database Token Access is not an end-user identity bridge. A shared direct DB password remains a shared principal. | **Fail** unless no protected grants/path; no current supported configuration demonstrated. |
| Pooled connection reused across users | A DB-authenticated identity must remain tied to the correct connection principal; all request state must be transaction-scoped and cleared on commit/rollback/cancel. | Transaction-local context addresses leakage for normal execution. Per-user principal pooling is undocumented for Supabase Auth users. Even isolated GUCs do not resist arbitrary SQL. | **Partial defense only; full criterion unproven.** |

## 9. Unanswered questions

1. Does Supabase offer a private/preview product path for one unique database login per Auth user, including secure provisioning, rotation, recovery, and revocation? Obtain current written confirmation.
2. Does Supabase support installing and operating Neon `pg_session_jwt` on hosted projects, and is it tested/maintained for the exact hosted PostgreSQL version and pooler? Its absence from the current documented extension list is not a formal vendor denial.
3. Does Supavisor accept or strip client-supplied `pg_session_jwt.jwk` connection parameters? Can an application login set this parameter at startup? Is there an immutable server-side JWK setting that the client cannot override?
4. Could Supabase publish a supported database-side JWT verifier for ES256/RS256 that obtains/rotates public JWKS safely, validates issuer/audience/expiry/`kid`, and exposes claims only after verification?
5. Can a database-side verifier prevent an arbitrary SQL attacker from falling back to `request.jwt.claims`, replacing the token, changing key material, or invoking a function with a spoofed actor?
6. What is the project’s actual hosted Postgres version, enabled extensions, signing algorithm/key state, pooler mode, and relevant settings? This research did not inspect the hosted project.
7. What revocation bound is required for disabled users/admins with open direct connections, pooler backend sessions, or unexpired JWTs?
8. Does the owner intend arbitrary SQL inside every trusted gateway/verifier process to remain in scope? This addendum retains that scope.

## 10. Recommended questions for Supabase Support

Request written answers for the specific hosted project and current platform release:

1. Is there a supported Supabase Auth end-user to unique PostgreSQL `LOGIN` principal mapping for direct FastAPI connections? If so, identify official lifecycle APIs, allowed role model, credential security/recovery, revocation, and supported pooler modes.
2. Is `neondatabase/pg_session_jwt` installed, installable, tested, and supported on hosted Supabase Postgres 17? If not, is a supported alternative available for database-side asymmetric JWT verification?
3. For `pg_session_jwt.jwk`, what setting context and privilege apply in Supabase’s managed build? Can the connecting application role override it through SQL, role/database settings, URI `options`, or `PGOPTIONS` at new-connection time?
4. Does Supavisor forward, reject, or filter `pg_session_jwt.jwk` in startup parameters in both session and transaction modes? Can project owners enforce an immutable verifier key that takes precedence over client startup options?
5. Which signing algorithms may the project’s Auth service issue today (confirm ES256, RS256, legacy HS256, and EdDSA status), and which are supported by Supabase's own PostgreSQL services/extensions on the project's version?
6. Is there an official PG17-compatible database function/extension for validating Supabase JWKS JWTs with rotation and claim checks? What is its documented threat model against SQL running under the application role?
7. Which extensions are supported for the project’s exact compute/version, including lifecycle/deprecation commitments? Does `pgsodium` have any remaining supported JWT-verification use case given its pending deprecation?
8. What exact steps terminate already-open direct and pooled connections after credential, role, or user revocation, and what maximum propagation delay is supported?
9. Can Supabase confirm that direct FastAPI connections do not inherit trusted JWT context unless established by an official API gateway/middleware? What supported Python/FastAPI path is recommended for direct PostgreSQL plus RLS?

## 11. Pass/fail criteria before implementation

**Pass only if all are demonstrated and approved:**

1. The database identity for each request is bound to a verified user and cannot be changed by request parameters, SQL GUCs, caller-supplied IDs, functions, or client-selected verifier keys.
2. The signature verifier accepts only approved algorithms and trusted keys, verifies `kid`, issuer, audience, expiry and required claims, rotates keys fail-closed, and never stores a long-lived signing secret where the shared SQL principal can read/use it to mint identities.
3. Supabase vendor support confirms the exact extension/mechanism, hosted PG version, key configuration, and pooler compatibility; no custom/experimental mechanism is labeled production-ready without explicit exception approval.
4. Arbitrary SQL using each shared credential cannot obtain another user's data or assume teacher/applicant/admin identity. Test direct table reads, RLS helpers, all callable functions, GUC changes, arbitrary target IDs, role changes, and a fresh connection attempt using attacker-selected startup options/JWK.
5. FastAPI cannot bypass a gateway through direct DB credentials, network access, secret manager, Data API, or a generic query endpoint. Gateway arbitrary SQL and credential compromise are tested separately.
6. Pooled-connection reuse is tested across alternating identities after success, error, rollback, cancellation, timeout and disconnect. Revocation behavior is measured for active sessions and explicitly bounded.
7. Tests execute as exact runtime roles with no `BYPASSRLS`, no table ownership, restricted schema grants/default privileges, and enforced RLS; no tests rely on superuser/table-owner behavior.
8. Security review and owner approval explicitly accept the residual threat model and operating cost before any database roles, extensions, functions, policies, or app connectivity are implemented.

**Fail:** Any identity path trusts a mutable GUC, caller-selected user/role/campus, unsigned assertion, attacker-selected JWK, fallback unverified claims, shared signing secret available to SQL, gateway shared credential with RLS keyed by mutable context, or untested connection-pool state.

## 12. Sources and verification status

All web sources below were checked on **2026-12-06**. Official Supabase/PostgreSQL sources are primary for platform guarantees. Upstream Neon/pgsodium references are identified as third-party implementation evidence only.

| Source | Verified facts used | Limitations |
|---|---|---|
| [Supabase Database Token Access](https://supabase.com/docs/guides/platform/database-token-access) and [Member Access Rules](https://supabase.com/docs/guides/platform/database-token-access/member-access-rules) | Alpha status, PostgreSQL minimum, eligible team/app/job principals, existing-role mapping, pooler restriction and open-connection revocation behavior. | Does not cover end-user Supabase Auth identity or this project’s actual settings. |
| [Supabase JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys) and [JWT guide](https://supabase.com/docs/guides/auth/jwts) | ES256/RS256 supported; EdDSA marked coming soon; JWKS discovery, key rotation/cache guidance and legacy HS256 context. | Does not reveal this project's active signing key/algorithm. |
| [Supabase Postgres Extensions Overview](https://supabase.com/docs/guides/database/extensions) and [PostgreSQL 17 pgcrypto reference](https://www.postgresql.org/docs/17/pgcrypto.html) | Supabase lists `pgcrypto` among available extensions; PostgreSQL documents hash/HMAC primitives and no PGP signing support. | Not a full JWT/JOSE/JWKS verifier. |
| [Supabase pgjwt](https://supabase.com/docs/guides/database/extensions/pgjwt) and [Supabase upgrade notes](https://supabase.com/docs/guides/platform/upgrading) | `pgjwt` deprecated/not included for PG17 target. | Does not establish an alternative supported database verifier. |
| [Supabase pgsodium notice](https://supabase.com/docs/guides/database/extensions/pgsodium) | Pending deprecation and Supabase recommendation against use. | Does not enumerate every upstream cryptographic primitive. |
| [pgsodium upstream README](https://github.com/michelp/pgsodium/blob/main/README.md) | Ed25519 detached signature verification primitive exists upstream. | Upstream API is not evidence of Supabase support or JWT compatibility. |
| [Neon pg_session_jwt README](https://github.com/neondatabase/pg_session_jwt) and [`Cargo.toml`](https://github.com/neondatabase/pg_session_jwt/blob/main/Cargo.toml) | JWK-based validation concept; active-development warning; PG17 feature in upstream source; client startup configuration pattern. | Not Supabase docs/support; actual Supabase binary, GUC privilege, pooler filtering, and immutable key pinning unverified. |
| [PostgreSQL 17 parameter settings](https://www.postgresql.org/docs/17/config-setting.html), [`pg_settings`](https://www.postgresql.org/docs/17/view-pg-settings.html), [libpq environment variables](https://www.postgresql.org/docs/17/libpq-envars.html) | Client startup options/`PGOPTIONS` can set backend-context settings for a session. | Actual provider filtering/overrides remain unknown. |
| [Supabase `withPostgresClient`](https://supabase.com/docs/reference/server/middleware-withpostgresclient) | Transaction-local claims, role switching, short transaction, Node/Deno `pg` middleware behavior. | No arbitrary-SQL resistance claim; no FastAPI direct-PG equivalent documented. |
| [Supabase Python `auth.get_claims`](https://supabase.com/docs/reference/python/auth-getclaims) | Python SDK JWT verification through JWKS. | Not a direct-Postgres transaction identity propagation layer. |
| [Supabase Postgres Extensions Overview](https://supabase.com/docs/guides/database/extensions) | Current documented supported extension list and package mechanism. | Hosted project's actual available-extension catalog was not inspected. |

## 13. Scope and implementation confirmation

This addendum is research and documentation only. No database connection, Supabase configuration change, SQL, migration, table, role, function, policy, extension installation, application/frontend code change, package installation, legacy Teacher Locator data access, commit, or push occurred. The four existing research documents were not edited. Database implementation has not started.
