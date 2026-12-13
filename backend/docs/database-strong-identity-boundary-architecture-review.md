# Strong identity boundary architecture review

**Status:** Documentation-only security investigation.
**Conclusion:** **No defensible architecture has been established within the existing shared FastAPI-to-PostgreSQL credential model that proves arbitrary SQL under that credential cannot impersonate another user.** PostgreSQL-authenticated per-user principals could provide a genuine identity boundary in principle, but a secure, supported Supabase Auth end-user-to-PostgreSQL-principal bridge has not been established. Do not start implementation until this is resolved.

## 1. Executive summary

The owner requires protection even if an attacker obtains arbitrary SQL execution using the normal shared application database credential. The attacker must not be able to claim another teacher/applicant/admin identity, switch into another user's authorization context, or obtain their RLS-authorized data.

The core issue is authority: once arbitrary SQL runs under a shared DB login that can access protected tables, the attacker has the same database principal privileges as the application. If RLS derives the user from a GUC such as `request.jwt.claims`, a custom user ID setting, or a function argument that this principal can change, the attacker can impersonate another subject. `SET LOCAL` limits the lifetime of context; it does not authenticate its value. Parameterized SQL and input validation reduce injection likelihood but do not satisfy a threat model that assumes arbitrary SQL already exists.

Official Supabase documentation now describes a direct-Postgres middleware that validates caller claims with JWKS, sets claims transaction-locally, and switches to `authenticated`/`anon`. That is evidence the pattern works with Supabase Postgres/RLS and pooling. The documented helper is for Node/Deno TypeScript and does not demonstrate resistance to arbitrary SQL under the shared database credential; the role/claims are still established on that DB session. Supabase's Database Token Access is also real but is for project/team members and service jobs, and several users can map to the same database role; it is not an end-user Supabase Auth identity bridge.

**Result by candidate:**

- **A. Per-user database-authenticated principal:** strongest candidate in principle. Supabase supports PostgreSQL login roles and direct/pooler connections, but no supported automatic mapping of end-user Supabase Auth identity to unique PostgreSQL authentication credentials was verified. The shared credential must have no application-table access, or it remains a bypass path.
- **B. Restricted database operation interface:** reduces exposed SQL surface, but if arbitrary SQL under the shared credential is assumed, permitted function calls, role switching, or direct table grants can still be abused. Functions trusting caller-supplied IDs do not establish identity. Not sufficient alone.
- **C. DB-verifiable signed assertion:** cryptographic verification could distinguish a signed subject from a caller-set GUC, but the investigation found no maintained, official, PostgreSQL 17-compatible Supabase verifier with complete key rotation/revocation guarantees. `pgjwt` is deprecated on PG17 and is not a fit.
- **D. Separate trusted gateway:** can isolate a constrained SQL interface from the FastAPI process only if it has its own trust boundary and FastAPI's shared DB credential cannot access protected data. If gateway and FastAPI share the same DB credential or the gateway accepts caller-selected identity, the problem remains. A separately deployed gateway changes the approved architecture and may introduce recurring cost.

No candidate is selected. The owner must either approve further platform-specific investigation of per-user DB authentication or explicitly change the requirement/architecture. Do not weaken the requirement by treating a GUC, RLS, parameterization, or a `SECURITY DEFINER` wrapper as sufficient proof.

## 2. Exact owner security requirement

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

The architecture also retains: Supabase Auth credentials; FastAPI JWT verification and application authorization; mandatory PostgreSQL RLS; least-privilege app access with no `BYPASSRLS`; backend-only service-role credentials; direct public application-table Data API disabled initially; one campus; and existing approved product/governance decisions.

## 3. Threat model and attacker capabilities

Assume attacker has SQL execution using the same DB login/credential used by ordinary FastAPI requests. This is stronger than ordinary HTTP input control and may represent SQL injection, an unsafe raw-query endpoint, compromised application code path, or stolen DB credential.

Attacker attempts to:

1. Change `request.jwt.claims`, `request.jwt.claim.sub`, or an application GUC with `SET`, `SET LOCAL`, `set_config`, or equivalent.
2. Call an identity setter or `SECURITY DEFINER` function with another user's UUID or a replayed JWT.
3. `SET ROLE`, use role membership, alter session authorization, or call functions that switch privilege.
4. Query/update application tables directly, bypass API-level filters, or inspect catalogs/grants.
5. Abuse a function's arguments, dynamic SQL, `search_path`, temporary objects, default `PUBLIC EXECUTE`, unsafe view ownership, or confused-deputy behavior.
6. Replay a stolen valid JWT and exploit stale claims after account deactivation, role revocation, suspension, or campus access removal.
7. Exploit pool reuse after commit, rollback, exceptions, cancellation, timeout, or a connection reset failure.
8. Access service-role or owner privileges through a shared secret, function, role membership, or misconfigured runtime path.

Security outcome must be enforced at database authentication/authorization or an independently trusted cryptographic boundary. Application conventions alone do not satisfy the stipulated attack model.

## 4. Candidate A — Separate database-authenticated principals

### A1. Individual PostgreSQL login roles/passwords

```mermaid
flowchart LR
  U[CampusConnect user] --> AUTH[Supabase Auth]
  AUTH --> F[FastAPI verifies JWT]
  F -->|unique DB login for this user| PG[(Supabase PostgreSQL)]
  PG --> RLS[RLS uses authenticated database principal]
  SH[Shared app credential] -. no table grants .-> PG
```

**VERIFIED platform capability:** PostgreSQL roles can have `LOGIN`, passwords, connection limits and memberships. Supabase documents custom roles and direct/shared-pooler connections; the shared pooler accepts custom-role usernames. Postgres `current_user` is tied to the database role selected at connection authentication, not a request UUID. Supabase notes its `authenticator` role is used by the API gateway to validate JWTs then switch roles; that gateway path is not automatically present in a raw FastAPI DB connection. [Supabase roles](https://supabase.com/docs/guides/database/postgres/roles), [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [PostgreSQL 17 role attributes](https://www.postgresql.org/docs/17/role-attributes.html)

**Identity establishment:** Each teacher/admin must authenticate to PostgreSQL as an identity-specific login role (or a database authenticator must verify a token and bind the connection to a principal). RLS checks `current_user` or a non-forgeable mapping from it to `auth.users.id`. The shared FastAPI DB login must have no application table grants, no ability to `SET ROLE` into user roles, and no privileged function that permits arbitrary subject selection.

**Mandatory threat answers:**

- Can arbitrary SQL under the shared application credential impersonate another user? **No only if** the shared role has no path to protected tables/functions, cannot assume user roles, and cannot mint/borrow that user's DB credential. If it retains any application-table privileges, the guarantee is not met.
- Read/modify another user's protected rows? Same conditional answer: direct SQL is denied by grants; identity-specific user connection is authorized by its DB login and RLS.
- Required privileges for attack: any app table grant, role membership/`SET ROLE` capability, credential access, or executable privileged function.
- Enforcing control: PostgreSQL connection authentication plus privilege isolation; RLS provides per-principal row limits. Connection-local GUCs are unnecessary for identity.
- Residual risk: stolen individual DB credentials; FastAPI credential broker compromise; role provisioning errors; superuser/owner misuse; connection pool keyed incorrectly by user; cross-user connection reuse.

**Compatibility and operations:** PostgreSQL supports this generally; Supabase supports custom roles and custom-role pooler usernames. However, project database roles are cluster/database administration objects, while Supabase Auth users are application principals. No official documented mechanism was found that automatically issues per-end-user, short-lived PostgreSQL login credentials derived from Supabase Auth. Storing one DB password per user in the app creates credential provisioning, rotation, revocation, expiry, and secret-storage burdens. Creating a PostgreSQL role for every end user is technically possible but not verified as an intended/scalable Supabase Auth pattern. A conventional connection pool must not reuse a connection authenticated as user A for user B; per-user pools can exhaust connections. Transaction poolers may not retain client identity/role as assumed and require explicit tests.

**Supabase Database Token Access distinction:** Supabase now documents Database Token Access for project members, approved OAuth apps, and automated jobs. It is public alpha, requires database token access to be enabled, SSL, and a minimum hosted Postgres version; it applies to direct and shared-pooler connections, not the dedicated pooler. Crucially, tokens map to existing permitted Postgres roles, and multiple members can connect as the same role; the docs do not describe mapping CampusConnect Auth end users to unique DB principals. It is not evidence that Option A is solved for application users. [Database Token Access](https://supabase.com/docs/guides/platform/database-token-access), [Member access rules](https://supabase.com/docs/guides/platform/database-token-access/member-access-rules)

**Cost/complexity:** No necessarily paid extra service if using native Postgres, but role/password lifecycle, token broker, high connection cardinality and operational support are significant. At ~1,000 daily users, daily active count alone is not the deciding factor; concurrent connection limits and pool behavior matter more. Exact plan limits are project-specific and unverified.

**Assessment:** Strong in principle if unique principals are authenticated by PostgreSQL or a trusted gateway and shared credential is powerless against app data. **Supported end-user bridge not verified.** Requires owner approval and Supabase support confirmation.

## 5. Candidate B — Restricted database operation interface

```mermaid
flowchart LR
  U[User] --> F[FastAPI JWT + authorization]
  F -->|shared DB login; EXECUTE only| FN[Bounded database functions]
  FN --> RLS[RLS / constraints / audit]
  FN --> T[(Application tables)]
```

Remove direct table privileges from the shared application DB role and grant only `EXECUTE` on bounded functions. Functions accept domain inputs and execute constrained operations; do not expose generic SQL, arbitrary table names, arbitrary user IDs, or dynamic predicates.

**Threat result:** The stated attacker has arbitrary SQL under the shared credential, so this measure only protects if the credential cannot perform SQL outside the restricted interface—and the threat itself says the attacker can execute arbitrary SQL using that credential. If `EXECUTE` allows an operation with `p_user_id`, attacker chooses the victim. If function sets a GUC from caller input, same flaw. If role can invoke `SET ROLE` to a more privileged role, direct bypass occurs. A function may check an identity assertion but that assertion must be independently verified, moving the design to Candidate C/D.

`SECURITY DEFINER` makes privilege boundaries sharper, not automatically safer. It executes as the owner; if owner bypasses RLS, every input validation error can become a data breach. PostgreSQL recommends a trusted fixed `search_path`, putting `pg_temp` last, revoking default PUBLIC execute, and granting narrowly. Dynamic SQL, unqualified names, broad results, attacker-controlled identifiers, or error side channels can elevate/expand access. [PostgreSQL CREATE FUNCTION security guidance](https://www.postgresql.org/docs/17/sql-createfunction.html), [Supabase RLS/function considerations](https://supabase.com/docs/guides/database/postgres/row-level-security)

**Attack answers:** With arbitrary SQL and the shared credential still having table `SELECT`/`DML`, yes, impersonation/access is possible through direct GUC/function paths. If table grants are removed, direct access is prevented, but any callable operation remains accessible under whatever identity it trusts. If no trustworthy caller identity exists, user-specific operations cannot safely authorize. The control is database grants and narrowly scoped APIs, but that is attack-surface reduction, not identity proof.

**Cost/complexity:** No external service cost; high function/API maintenance and potential query-by-query overhead. Definer privilege review is ongoing. This is valuable defense in depth but does not satisfy the requirement as stated on its own.

## 6. Candidate C — Cryptographic assertion verified at database boundary

```mermaid
flowchart LR
  U[User] --> AUTH[Supabase Auth signed access JWT]
  AUTH --> F[FastAPI verifies JWT]
  F -->|JWT/identity assertion| V[DB verifier boundary]
  V -->|verify sig, iss, aud, exp, sub, key id| RLS[RLS context derived only after verification]
  RLS --> T[(Protected tables)]
```

**Required property:** Every protected operation must derive subject from a signature-verified assertion and must not allow the caller to bypass verification by setting another GUC, choosing another `current_user`, or calling a function with a fabricated identity. Verifier must validate issuer, audience, allowed algorithms, signature, expiry/not-before, subject, key ID, and any needed token purpose. Mutable roles/campus permissions should be rechecked from current DB state.

**Signing keys:** Supabase supports asymmetric JWT signing keys and a public JWKS endpoint, avoiding putting the private signing key in the database. But a DB verifier needs a maintained PG17-compatible crypto/JWKS implementation, correct cache/revocation behavior, safe network/update path, and fail-closed operation. Supabase's `pgjwt` extension documentation states it is deprecated on PostgreSQL 17 and documents an HMAC secret-based verifier; not suitable evidence for this candidate. [Supabase signing keys](https://supabase.com/docs/guides/auth/signing-keys), [Supabase pgjwt](https://supabase.com/docs/guides/database/extensions/pgjwt)

**Attack answers:** A GUC setter alone lets the attacker claim arbitrary identity. A DB verifier can block forged claims only if protected access always verifies a cryptographic token and no alternative role/table/function path bypasses it. With arbitrary SQL, attacker can potentially pass a stolen/replayed valid JWT or invoke other grants; token validity is not proof that the request's human still has current campus authorization. Stale account/role state requires DB rechecks/revocation strategy. A database function that validates token and then grants broad `SET ROLE authenticated` may still let arbitrary SQL query all data permitted to authenticated plus RLS policies for the victim token; possession/replay of victim JWT is the boundary.

**Support status:** As of research, no maintained, official Supabase PostgreSQL 17/FastAPI component establishing this full design was verified. Do not call the concept unsupported in principle; call the implementation support unverified.

**Cost/complexity:** No required paid API, but significant crypto, key rotation, extension compatibility, cache/revocation, incident-response and performance engineering. In-DB JWKS fetch per query is a reliability and latency hazard; caching introduces revocation staleness. Database outbound network may be unavailable/undesirable. Pinning keys removes network dependency but requires deployment synchronization.

**Assessment:** Potentially genuine cryptographic boundary if implemented and tested correctly; **no approved/verified implementation established**.

## 7. Candidate D — Independent trusted database gateway/proxy

```mermaid
flowchart LR
  U[User] --> F[FastAPI application]
  F -->|typed request + end-user JWT, no DB credentials| G[Isolated trusted DB gateway]
  G -->|verify JWT / authorization; constrain operation| PG[(PostgreSQL with RLS)]
  PG --> DATA[Protected data]
  F -. shared SQL credential removed .-> PG
```

A gateway is meaningful only if it is a separate security principal/process boundary and FastAPI's shared SQL credential has no direct access to protected tables or gateway secrets. It must authenticate the end-user token independently, authorize the requested domain operation, constrain query shapes, use a least-privilege DB role, and audit. A gateway accepting arbitrary SQL or caller-selected `sub` becomes another confused deputy. If the attacker can execute arbitrary SQL under credentials used by the gateway, this is not isolation.

**Threat answers:**

- If FastAPI still holds a DB credential with table grants: attacker can bypass gateway and identity boundary fails.
- If FastAPI has no DB credentials and only calls a typed gateway API: arbitrary SQL in the FastAPI's former DB channel is unavailable; the relevant attacker becomes arbitrary code/requests inside the gateway, which must be separately analyzed. This is an architecture change, not simply a DB function.
- If gateway uses one shared DB credential and a caller-supplied GUC without independent JWT verification, gateway-level SQL injection can forge identity.
- A separate process can protect against compromise of the FastAPI SQL client but does not inherently protect against arbitrary SQL inside that gateway's own SQL principal.

**Operations/cost:** Adds a service to deploy, monitor, patch, scale, secure, and maintain; increases latency and availability dependency. Could be implemented as a self-hosted internal service with no paid third-party API, but compute/operations may still incur cost. Owner explicitly requires approval before new recurring services/infrastructure. Network isolation, mTLS/service authentication, secret custody, rate limits, timeout/retry and incident response need design.

**Assessment:** Can create a real boundary between FastAPI and DB only if shared DB credential is removed and gateway input is constrained/authenticated. Does not solve arbitrary SQL under the gateway DB credential without C/A properties. Requires explicit approval because it changes architecture and operational footprint.

## 8. Comparison matrix

| Candidate | Identity enforced by | Resists arbitrary SQL under current shared app DB credential? | RLS compatible? | Supabase/FastAPI support verified? | Complexity/cost |
|---|---|---|---|---|---|
| A. Per-user PG principals | PostgreSQL connection authentication | **Yes in principle only if** shared credential has no app data privileges and user credentials/principals cannot be assumed | Yes, RLS by `current_user`/role mapping | PG login roles and Supabase custom roles/pooler supported; end-user Auth-to-unique-DB-identity bridge **not verified** | High lifecycle/credential/pool complexity; no required paid service established |
| B. Restricted functions | SQL grants/functions | **No alone**; arbitrary SQL under role plus grants/functions can still abuse caller identity | Yes, but privilege owner/function details critical | PostgreSQL supports functions; security boundary for this case **not verified** | Medium/high function hardening; low direct infrastructure cost |
| C. DB verifies JWT | Cryptographic signature and claim validation at DB | **Potentially**, if every route verifies and no bypass/replay path; implementation not established | Yes | JWKS/keys exist; PG17 verifier + rotation/revocation support for this use **not verified**; pgjwt deprecated PG17 | High crypto/key lifecycle/ops; possible DB performance costs |
| D. Separate trusted gateway | Separate process/service boundary plus authenticated token | **Only if** FastAPI has no DB access and gateway itself protects its DB path | Yes | Requires new internal service; not existing approved FastAPI pattern | Highest ops/availability/cost risk; needs owner approval |

## 9. What is genuine protection vs defense in depth

**Genuine identity-boundary controls:**

- PostgreSQL authenticates a unique end-user principal (or a trusted verifier cryptographically validates an end-user assertion) and protected rows derive identity from that unforgeable fact.
- Shared application credential has no direct table privileges and cannot `SET ROLE`, use credentials, call functions, or access a gateway to become another user.
- RLS enforced under non-owner, non-superuser role with `BYPASSRLS=false`, plus grants and database constraints.

**Defense in depth, not sufficient alone for this requirement:**

- FastAPI JWT validation if arbitrary SQL is already granted under shared credential and DB trusts a caller-set GUC.
- `SET LOCAL` / transaction-local state (prevents context leakage, not spoofing).
- Parameterized queries, validation, ORM use, WAF, monitoring (reduce likelihood/detect, don't prove principal isolation under stipulated attacker).
- RLS alone when identity claim is forgeable or app role bypasses it.
- `SECURITY DEFINER` wrapper that trusts caller-provided user ID/JWT claims.
- Hiding table grants in documentation while shared credential still has them.

## 10. Compatibility and operational considerations

- **FastAPI/Python:** The official Supabase direct-Postgres middleware found is TypeScript/Node/Deno. Python can use PostgreSQL drivers/pools, but an equivalent safe identity integration is not established by that fact. Any implementation must use one transaction per identity context and reset/rollback on all paths.
- **PostgreSQL 17:** PostgreSQL roles and RLS work; Supabase docs mark `pgjwt` deprecated for PG17. Hosted PG version is unverified. Supabase Database Token Access has a minimum hosted version requirement and platform-member semantics; not an end-user login bridge.
- **Pooling:** Transaction pooling can reduce connection count, but transaction-local identity only prevents reuse leakage; it does not authenticate GUC content. A per-user login identity can require per-user pools or authenticated connection negotiation; exact pooler behavior for user-scoped principals must be verified. Do not mix connections across authenticated identities.
- **~1,000 daily users:** Daily user count does not equal concurrent DB sessions. Pool capacity, role count, connection limits, token validation throughput, and queueing matter. Per-user roles are likely manageable in role catalog size alone but credential lifecycle and pooling may dominate. No capacity claim can be made without expected concurrency, deployment topology, and plan limits.
- **Cost:** No paid AI or external auth API is necessary to discuss these designs. A gateway may require additional compute/operations; exact recurring cost is unknown and requires approval. Supabase Database Token Access is a platform member feature preview and does not solve application end-user identity.

## 11. Remaining uncertainties and exact owner decisions

1. Is the threat requirement intended to resist arbitrary SQL specifically under the FastAPI shared DB login (as stated), or arbitrary code execution in FastAPI itself? This review assumes the former and does not weaken it.
2. Will the owner approve investigating per-end-user PostgreSQL authenticated principals, including a supported Auth-to-DB credential/token broker? What credential lifecycle and operational burden is acceptable?
3. May a separately deployed trusted DB gateway be considered? It changes the approved architecture and may add recurring infrastructure cost; explicit owner approval is required before design selection.
4. Does the owner require arbitrary-SQL resistance even inside any gateway process/DB credential, or is a security boundary at the FastAPI-to-gateway boundary sufficient? This changes what “arbitrary SQL under shared credential” covers.
5. Is a PostgreSQL 17-compatible maintained asymmetric JWT verifier acceptable if independently identified and verified? No such Supabase-supported implementation was established in this review.
6. What are expected peak concurrent users/requests, hosting topology, DB connection limits, pooler mode, and latency objectives?
7. Confirm hosted PostgreSQL version and signing-key mode through owner-controlled channels before implementation; this task did not access Supabase.
8. How must account disablement, teacher suspension, campus-admin revocation, and JWT replay/revocation behave for active sessions?

## 12. Implementation prerequisites

- Do not implement GUC-only identity propagation under the shared DB role as satisfying strong protection.
- Select an identity boundary with a written proof against each attacker capability in section 3; obtain owner/security approval.
- If using per-user DB principals, prove the shared app credential has no protected table or role-assumption path and document provisioning, rotation, revocation, pooling, and failure handling.
- If using a verifier, identify supported maintained PG17 crypto/JWKS implementation, key source/cache/rotation/revocation, fail-closed behavior, and replay strategy. Do not use a long-lived signing secret in the DB.
- If using a gateway, remove direct FastAPI DB credentials/table grants; define typed APIs, independent token verification, gateway authentication, segmentation, availability, monitoring, cost, and its own SQL-injection threat model.
- Keep RLS enabled, app role least privilege and `BYPASSRLS=false`; no table-owner/superuser path for requests. Audit privileged campus-admin registration and sensitive-field decisions, no-self-approval, and all role changes.
- Test spoofed subject, GUC replacement, role switch, direct reads/writes, malicious function args, `search_path`/temp object attacks, stolen-token replay, stale authorization, cross-campus IDs, pool reuse after cancellation/rollback, and service-role isolation as the exact runtime identity.
- Confirm Data API application-table access remains disabled initially and public directory is only the allowlisted projection.

## 13. Sources consulted

- [Supabase Postgres Roles](https://supabase.com/docs/guides/database/postgres/roles)
- [Supabase direct connections and poolers](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase Database Token Access](https://supabase.com/docs/guides/platform/database-token-access)
- [Supabase member access rules](https://supabase.com/docs/guides/platform/database-token-access/member-access-rules)
- [Supabase JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)
- [Supabase `pgjwt` and PostgreSQL 17 deprecation](https://supabase.com/docs/guides/database/extensions/pgjwt)
- [Supabase direct-Postgres RLS middleware](https://supabase.com/docs/reference/server/middleware-withpostgresclient)
- [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [PostgreSQL 17 CREATE ROLE](https://www.postgresql.org/docs/17/sql-createrole.html)
- [PostgreSQL 17 role attributes](https://www.postgresql.org/docs/17/role-attributes.html)
- [PostgreSQL 17 Row Security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)
- [PostgreSQL 17 CREATE FUNCTION](https://www.postgresql.org/docs/17/sql-createfunction.html)

## 14. Scope confirmation

This is documentation and research only. No SQL, migrations, roles, functions, policies, code, tests, database connections, remote Supabase changes, package installation, Git commit/push, or legacy data access occurred. Phase 5.3.2 and database implementation have not started.
