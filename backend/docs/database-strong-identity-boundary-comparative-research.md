# Strong identity boundary comparative research

**Status:** Research only. No implementation architecture is approved by this document.
**Scope:** Candidate A (per-user PostgreSQL login principals) versus Candidate D (independent trusted database gateway).
**Repository:** `F:\CampusConnect\working\campusconnect`
**Research date:** 2026-12-06
**Related source documents:** `database-requirements.md`, `database-implementation-readiness.md`, `database-security-governance-decisions.md`, `database-identity-and-rls-security-design.md`, `database-identity-mechanism-deep-review.md`, and `database-strong-identity-boundary-architecture-review.md`.

## 1. Executive summary

The hard acceptance criterion is stronger than ordinary RLS or SQL-injection mitigation: arbitrary SQL executed using a shared application database credential must not be able to impersonate another user, select another user's RLS context, or obtain that user's authorized rows merely by changing a transaction setting or calling a database function.

**Finding:** Neither candidate, as currently documented and supported for CampusConnect, has demonstrated that complete property.

- **Candidate A — per-user PostgreSQL login principals:** PostgreSQL can authenticate distinct login roles, and a role authenticated at connection time is a materially stronger identity source than a caller-settable GUC. A design could meet the criterion if every end-user request is authenticated to PostgreSQL as a unique principal, the FastAPI shared credential has no protected-table privileges or path to assume those principals, and pools preserve that authenticated principal without cross-user reuse. However, official Supabase material reviewed does not establish a supported, managed bridge from individual Supabase Auth end users to unique PostgreSQL LOGIN identities and their credential lifecycle. Supabase's current Database Token Access is for project members, approved OAuth apps, and jobs; it does not establish that bridge. Therefore A is a technically plausible PostgreSQL pattern but an unsupported/unproven CampusConnect-on-Supabase design at this point.
- **Candidate D — independent trusted gateway:** Removing all protected-table privileges and database credentials from FastAPI can protect the database from arbitrary SQL confined to FastAPI, provided the gateway independently verifies end-user identity and FastAPI cannot bypass it. But a gateway that executes SQL under one shared database credential recreates the core vulnerability if arbitrary SQL is executed inside the gateway or that credential is compromised. The gateway alone moves the trust boundary; it does not prove the mandatory property for the shared database credential.

**Recommendation:** Do not select either candidate and do not start database implementation on the assumption that either passes. Keep the hard criterion unchanged. Seek platform-specific evidence for a per-end-user authenticated database principal or a materially different architecture where no shared credential with protected-data authority is exposed to the component in the threat model. Any gateway proposal also needs to define whether arbitrary SQL in the gateway is in scope; this research assumes it is, consistent with the hard acceptance criterion.

Confidence is **high** that transaction-local settings, role switching available to a shared credential, or a gateway backed by a shared credential do not satisfy the criterion. Confidence is **medium** that no documented Supabase end-user-to-unique-PostgreSQL-principal mechanism currently exists: the reviewed official documentation does not describe one, but absence from documentation is not proof that no private, partner, or newly released mechanism exists. Hosted project settings and PostgreSQL version were not inspected.

## 2. Mandatory owner security requirement

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

This is a **hard acceptance criterion**, not a general goal. A design does not pass just because it:

- uses `SET LOCAL`, transaction-local GUCs, or a request-claims variable;
- receives a user ID, role, campus, or claims from its caller;
- wraps those values in a function, including `SECURITY DEFINER`;
- enables RLS while RLS trusts a mutable assertion settable by the database credential;
- uses parameterized queries or validates input, when the assumed attacker already has arbitrary SQL execution.

Defense in depth can reduce the chance or impact of an exploit, but it is not proof against the stipulated arbitrary-SQL capability. A trustworthy boundary must bind the authenticated database principal or independently verify a cryptographic assertion through a mechanism the compromised shared credential cannot forge or bypass.

## 3. Threat model and assumptions

### In scope

- Arbitrary SQL execution as the normal shared application DB login, regardless of whether it arises through injection or another SQL execution defect.
- Forged/replaced identity settings and caller-controlled function parameters.
- Attempts to read/update another teacher's data, approve a teacher as an administrator, cross a campus scope, or exploit stale pooled state.
- FastAPI compromise or arbitrary SQL in FastAPI; gateway compromise or arbitrary SQL in the gateway; theft of database credentials; and theft of gateway authentication/signing secrets are considered separately.
- RLS is mandatory, app-facing roles remain least-privilege and `BYPASSRLS`-free, and privileged service-role credentials remain backend-only.

### Owner-approved product and security constraints reflected here

- Supabase Auth owns authentication credentials; FastAPI verifies Supabase access-token JWTs and manages application authorization.
- PostgreSQL RLS is mandatory. Direct public Supabase Data API access to application tables is disabled initially. Any service-role credential is backend-only and is not a normal request identity.
- Initially the product serves one campus. Campus administrators perform registration and sensitive-profile decisions within their authorized campus. Teachers cannot approve their own changes. Public directory projections remain allowlisted and omit phone/email and non-public workflow data.
- Identity must be securely bound to each database transaction and must not leak across pooled connections.

### Assumptions and limits

- No hosted Supabase project was accessed, no credentials were requested, and no database connection or SQL execution was performed.
- No actual project PostgreSQL version, signing-key configuration, pooler settings, plan entitlements, or grants were verified. The Supabase Database Token Access findings below are based on current official documentation, not this project's dashboard.
- “Arbitrary SQL under the shared application database credential” means the attacker can issue SQL as that login, including ordinary `SET`, selecting granted functions, and reading/writing any rows authorized to that principal. It does not automatically mean OS-level control of the database host or Supabase platform.
- A separate stolen user's valid bearer token is a distinct credential-compromise scenario. JWT verification cannot distinguish a stolen bearer token from its legitimate holder; token theft, replay, revocation latency, and session expiry still need controls.

## 4. Candidate A — per-user PostgreSQL login principals

### Proposed shape

Each authenticated CampusConnect user would have a unique PostgreSQL-authenticated principal. PostgreSQL/RLS would derive the end-user identity from the authenticated database role (for example, a stable mapping from `session_user` to `app_users`), while mutable application permissions such as approved-teacher status and campus-admin assignment would be read from protected authorization records. A non-login group role could hold common grants, but users must not be able to `SET ROLE` to another user's principal or a privileged group unless explicitly authorized.

```mermaid
flowchart LR
  U[Teacher / applicant / campus administrator] -->|Supabase Auth login and access token| F[FastAPI]
  F -->|request authenticated as that user's unique PostgreSQL LOGIN| P[Supabase Postgres / pooler]
  P -->|session_user is authenticated principal| M[Protected principal-to-app-user mapping]
  M --> R[RLS policies]
  R --> D[(CampusConnect tables)]
  F -. shared service credential must have no table grants,
       no SET ROLE membership, and no credential-mint path .-> P
```

The identity binding must be concrete. Candidate possibilities would be: (1) user-held database credentials that FastAPI receives and forwards, or (2) a trusted credential broker that accepts a verified Auth identity and issues/retrieves that user's database credential. Neither is established as an official Supabase Auth end-user integration in the reviewed materials. The second creates another security service and may simply move the shared-secret vulnerability unless the broker itself supplies independently authenticated database principals.

### Verified PostgreSQL mechanics

- PostgreSQL roles may have `LOGIN`; a connection authenticates as a role. `session_user` normally identifies the user that initiated the connection. `current_user` is the effective identity for permission checks and can be changed with `SET ROLE` or during `SECURITY DEFINER` execution. Thus `current_user` is not automatically an immutable identity if the login has role membership or executes definer functions. [PostgreSQL 17 system information functions](https://www.postgresql.org/docs/17/functions-info.html), [PostgreSQL 17 `SET ROLE`](https://www.postgresql.org/docs/17/sql-set-role.html)
- A non-superuser can use `SET ROLE` only for roles reachable through membership with the necessary `SET` option. A superuser can select any role. A shared app login must not be a member of user/admin roles, have `CREATEROLE`, or otherwise gain role-management/assumption capability. [PostgreSQL 17 role membership](https://www.postgresql.org/docs/17/role-membership.html)
- `SET SESSION AUTHORIZATION` cannot change an authenticated session to an arbitrary user for an ordinary non-superuser; PostgreSQL restricts that operation. This does not stop a credential that is itself a superuser or can connect as another principal. [PostgreSQL 17 `SET SESSION AUTHORIZATION`](https://www.postgresql.org/docs/17/sql-set-session-authorization.html)
- RLS is additional to SQL grants. Table owners normally bypass RLS (unless forced), as do superusers and `BYPASSRLS` roles. Every request principal therefore must avoid owner/superuser/BYPASSRLS authority. [PostgreSQL 17 row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)

These are PostgreSQL capabilities, not proof that Supabase supports a safe end-user provisioning/broker workflow.

### Supabase support and Auth mapping

**VERIFIED:** Supabase documents custom PostgreSQL roles, direct PostgreSQL connections, and shared pooler connections. Its current Database Token Access feature is public alpha, requires SSL enforcement and hosted PostgreSQL `17.6.1.081` or later, and supports project team members, approved OAuth apps, and automated jobs. It replaces the DB password with a short-lived Supabase platform token, but that token is not a Supabase Auth end-user credential. The same database role can be used by multiple team members; the feature's member access rules authorize project members to connect as existing roles. It also does not work with the dedicated pooler. [Supabase Database Token Access](https://supabase.com/docs/guides/platform/database-token-access), [Supabase Database Token Access feature status](https://supabase.com/features/database-token-access)

**NOT ESTABLISHED:** The cited Supabase docs do not show that a Supabase Auth end user can receive a unique PostgreSQL login, that a JWT subject is automatically bound to `session_user`, or that Auth signup/deactivation provisions/revokes an individual PostgreSQL role and credentials. Database Token Access must not be treated as that mechanism. Supabase's normal JWT/RLS model carries JWT claims into the API/database request context; a direct FastAPI PostgreSQL connection does not automatically become an end-user database login merely because FastAPI verified the JWT.

**Technical possibility versus supported architecture:** PostgreSQL can create a role per user and authenticate distinct roles. That makes A technically possible at the database layer. But application-user provisioning, secure credential issuance/recovery, token rotation, cancellation, revocation, and pooler behavior remain unsupported/unverified for CampusConnect's Supabase Auth identities. Do not create one role per end user on the assumption that role creation itself establishes trustworthy Auth binding.

### Credential, authorization, lifecycle, and pool implications

- **Credential binding:** If FastAPI connects with one common password and then supplies a user name/GUC/role parameter, the database sees the shared login; this is not per-user authentication. The shared credential must not possess grants to protected application tables, user-role membership, role creation, a credential-read path, or a function that turns a caller-selected identity into a principal.
- **User-held credentials:** Forwarding each user's database credential could make `session_user` meaningful but creates a second credential system outside the approved Supabase Auth experience, exposes database connection credentials to the application/client boundary, and needs a supported issuance/recovery/rotation process. No Supabase end-user product support was verified.
- **Broker-issued credentials:** A broker would need independently to validate the Supabase token, bind its `sub` to exactly one DB principal, issue a short-lived credential, enforce user/campus/account status and revoke/expire credentials. If the broker itself logs in using a shared privileged DB credential and merely performs `SET ROLE` or sets a GUC, arbitrary SQL against that credential still defeats the criterion. An independently protected broker is effectively another gateway design and needs its own threat analysis.
- **Authorization freshness:** A unique principal answers “which authenticated database role opened this session,” not “is this user's account still active, teacher-approved, or currently a campus admin?” RLS must check current authorization tables or a short-lived identity token plus fresh-enough authorization data. Account deactivation and admin role revocation do not necessarily terminate existing DB sessions. PostgreSQL/Supabase session termination, connection expiry, transaction checks, and the required revocation delay would need an explicit design and prototype.
- **Pooling:** A backend pool keyed only by the shared app credential loses per-user DB authentication. A pool must authenticate each connection as the correct user or safely partition/check out distinct user-authenticated sessions; it must never switch to another user's role through broadly granted membership. Supabase documents transaction-pool mode as returning a server connection after each transaction and not preserving session state; it documents custom-role usernames for the shared pooler, but does not establish an Auth-user-to-role mapping or all isolation/revocation behavior required here. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
- **Capacity/operations:** With around 1,000 daily users, the count of distinct principals itself is not the primary load risk; peak concurrent sessions, connection limits, per-user pool fragmentation, credential issuance, and revocation are. Keeping a persistent connection pool per user is likely wasteful and risks connection exhaustion; using short-lived authenticated connections increases connection and authentication overhead. The actual impact cannot be sized without peak concurrency, plan, pool mode, and prototype results.
- **Recovery:** Lost or rotated individual credentials must be recoverable without allowing the shared application credential to mint a credential for arbitrary user IDs. Offboarding must disable future authentication and deal with already-open sessions. These workflows have not been designed or verified.

### Does A pass the hard criterion?

**In principle, conditionally:** If the database authenticates each request as a distinct end-user principal; the app's shared credential cannot read protected tables, assume/mint another user's principal, alter role membership, or invoke an identity-changing privileged path; RLS maps only the authenticated principal; and pooler reuse cannot cross principal boundaries, then arbitrary SQL using the shared credential would have no direct user-authorized database authority. Arbitrary SQL running under a legitimate individual user's principal could still access that user's authorized rows, which is a compromise of that identity, not another identity.

**For this Supabase project today: not demonstrated.** No supported Auth-user-to-unique-PostgreSQL-login bridge, credential lifecycle, or pooler contract has been verified. Therefore A is **not accepted as passing**. A small proof of concept would need to use a supported product path, not merely locally created roles and a GUC convention.

## 5. Candidate D — independent trusted database gateway

### Proposed shape

FastAPI would have no PostgreSQL credentials and no database network route or grants that can reach protected application tables. It would authenticate users with Supabase Auth and pass the original bearer token (or an explicitly defined signed assertion) to a separately deployed gateway. The gateway would validate the token independently, derive the subject from validated claims, query current account/campus/role state, enforce operation and campus authorization, and use a narrowly scoped database interface. FastAPI would not be able to choose the effective user by sending a `user_id`, role, or GUC.

```mermaid
flowchart LR
  U[CampusConnect user] -->|Supabase access token| F[FastAPI: no DB credentials or protected-table network path]
  F -->|bearer token + typed operation| G[Independent gateway]
  G -->|independently verify signature / issuer / audience / expiry| A[Supabase Auth JWKS]
  G -->|derive sub; check active account, campus, role and operation| Z[Authorization boundary]
  Z -->|SQL through restricted interface| DB[(Supabase PostgreSQL with RLS)]
  DB --> R[RLS + least-privilege grants]
  G -->|append attributable audit event| DB
```

The gateway's authenticated caller channel must be protected against replay and caller substitution; the gateway should accept the bearer token as the identity proof, not a FastAPI-selected user ID. Any internal service identity between FastAPI and gateway is additional authentication (mTLS or equivalent), not a replacement for end-user validation. Network policy must make direct FastAPI-to-PostgreSQL access impossible, not merely undocumented.

### What D improves

- Arbitrary SQL confined to FastAPI cannot directly query the database if FastAPI has no DB secret, database route, shell/secret-manager permission that can retrieve a DB credential, or alternate Data API access.
- FastAPI cannot impersonate another end user by sending only a forged ID if gateway derives subject from a valid JWT and checks authorization itself.
- A typed interface reduces SQL surface and centralizes authorization/auditing. It is defense in depth; a typed interface is not a proof against arbitrary SQL inside its process.

### What D does not establish

- **Arbitrary SQL in gateway:** If gateway SQL execution occurs under one shared credential with grants to protected tables, an attacker can set a GUC, call an identity function for another subject, query across permitted rows, or otherwise exercise all privileges of that credential. RLS cannot distinguish a legitimate query from attacker-issued SQL when both use the same mutable identity assertion and role. `SECURITY DEFINER` only changes effective role; it does not authenticate a caller-provided subject. It can worsen impact if owned by a privileged role, uses unsafe `search_path`, has broad `EXECUTE` grants, or bypasses RLS.
- **Gateway DB credential compromise:** A stolen shared credential grants the attacker whatever the gateway login can do. If it has protected-table access and policies accept GUC identity, it recreates the original vulnerability directly. Secret-manager storage, network ACLs, rotation, and monitoring lower theft likelihood but do not make that credential identity-specific.
- **Gateway process compromise:** A process-level attacker may access inbound bearer tokens, gateway DB credentials, verifier caches, and authorization logic. If the process can execute arbitrary SQL with a shared privileged credential, it can potentially impersonate all users. Process isolation from FastAPI is a boundary against FastAPI-only compromise, not against gateway compromise.
- **Signing/auth secret compromise:** Avoid introducing a shared signing secret that both FastAPI and the gateway can use to mint arbitrary identities. If the gateway verifies Supabase JWTs using public JWKS keys, compromise of a public key does not enable token signing, but compromise of the gateway or its upstream Auth verification path still matters. If the gateway accepts an internal signed identity assertion, its issuer key must be exclusively protected and the audience, expiry, nonce/replay semantics, rotation, revocation, and authorization freshness must be specified. A compromised issuer can mint victim/admin assertions.
- **RLS identity remains unsolved:** Gateway JWT verification does not make PostgreSQL RLS know the end user unless identity reaches PostgreSQL through a trustworthy database-recognized principal or a separately verifiable assertion. If gateway sets a caller-chosen or mutable GUC with a shared DB role, the mandatory database-level SQL threat is not met.

### Function and privilege boundary risks

A gateway that delegates to database functions is not automatically safe. `SECURITY DEFINER` runs as the function owner; unsafe dynamic SQL, writable schemas in `search_path`, temp-object shadowing, owner/BYPASSRLS behavior, missing row/campus checks, default `PUBLIC EXECUTE`, or granting execution to the shared role can turn it into a privilege-escalation interface. PostgreSQL recommends a safe fixed `search_path` for definer functions and careful EXECUTE privilege management. These controls reduce function risk but do not establish end-user identity if the function trusts a caller-supplied user ID. [PostgreSQL 17 `CREATE FUNCTION`](https://www.postgresql.org/docs/17/sql-createfunction.html)

If the gateway calls such functions with a shared DB login, the arbitrary-SQL criterion still applies to that login. Narrow functions are useful only as defense in depth after the principal and caller authority are independently trustworthy.

### Availability, operations, and costs

- D adds a separately deployed service, deployment pipeline, network boundary, secret distribution, TLS/mTLS, independent JWT verification/key cache, monitoring, incident response, capacity planning, rate limits, retries, and disaster recovery.
- The gateway becomes a critical-path dependency; outage blocks authenticated profile, approval, and administrative operations. Public browsing could be served separately only if the approved public projection and privacy boundary are maintained.
- Horizontal scaling is possible, but scaling increases gateway instances, secrets/config consistency, connection pools, JWKS cache coordination, and observability needs. A typed API and idempotent operations are required for retry safety and audit consistency.
- It likely adds recurring hosting/operations cost. Exact cost cannot be estimated without provider, availability target, request rate, geography, and plan. Supabase Database Token Access does not provide a ready-made end-user gateway.
- A gateway can be appropriate as a defense-in-depth service boundary if explicitly approved, but it is not an exemption from proving the database credential's identity semantics.

### Does D pass the hard criterion?

**For SQL confined to FastAPI:** Potentially, if FastAPI truly possesses no database credential/access path and cannot cause the gateway to execute arbitrary SQL or assert a selected identity. This is a useful compartmentalization property.

**For arbitrary SQL under the gateway's shared DB credential or gateway compromise:** No, unless a second independent mechanism prevents that credential from asserting other users. As specified, D relocates the shared credential and identity assertion into the gateway. It therefore does **not** establish the full criterion. A gateway could combine with A or another validated per-request DB identity mechanism, but that would be a hybrid/materially different architecture and remains unproven here.

## 6. Attack scenario analysis

The table interprets “control” as a design property required for a future implementation, not a control already present in the repository. “Outcome” reflects the current candidates as documented, absent an approved and verified identity bridge.

| Scenario | Candidate A — per-user principals | Candidate D — independent gateway | Evidence, residual risk |
|---|---|---|---|
| 1. Arbitrary SQL under FastAPI shared DB credential | **Fails if shared login has protected grants or role path.** Could be contained only if it has no protected table grants, role membership, credential broker path, or bypass route; requests instead use independently authenticated per-user principals. That complete mechanism is not established. | **FastAPI-only SQL can be blocked** if FastAPI has no DB credential/network/API path. **Gateway DB SQL still fails** if its shared login can access protected rows under a forgeable GUC. | Grants and role membership define SQL authority; gateway isolation only protects at its boundary. [PostgreSQL roles/RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) |
| 2. Change transaction-local identity setting | Per-user-authenticated session can ignore GUC for identity and use protected `session_user` mapping. A shared login with RLS trusting GUC is vulnerable. | Gateway's shared DB login can alter its GUC; if RLS trusts it, vulnerable. | `SET LOCAL` affects lifetime, not authenticity. Supabase's middleware uses transaction-local claims as a documented RLS pattern, but does not claim arbitrary-SQL resistance. [withPostgresClient](https://supabase.com/docs/reference/server/middleware-withpostgresclient) |
| 3. Invoke exposed function with another user's ID | Fails only if function derives actor from the authenticated login and rejects arbitrary target identities; shared login must have no impersonating function. A definer function trusting parameter fails. | FastAPI cannot invoke gateway-only DB functions directly if network/grants isolate it, but arbitrary SQL in the gateway can call them. Any function trusting supplied ID fails. | Definer function runs with owner authority; fixed `search_path` and strict grants are necessary but insufficient for identity. [PostgreSQL CREATE FUNCTION](https://www.postgresql.org/docs/17/sql-createfunction.html) |
| 4. Assume campus-admin identity | A teacher's distinct principal must not have SET membership or credentials to admin principal. Current Supabase Auth-to-role provisioning remains unverified. | Gateway derives validated token subject and checks current campus-admin assignment; caller-supplied role must be ignored. Gateway compromise/shared DB SQL can bypass gateway logic if DB identity is mutable. | Current grants/role table and campus-scoped authorization must be tested; don't trust stale JWT role metadata. |
| 5. Cross campus boundary | RLS checks principal-to-user and current campus assignments; role grants cannot allow switching to another campus admin principal. One-campus launch does not remove tenant-isolation tests. | Gateway checks campus from trusted current DB authorization, not request parameter; RLS independently checks scope. Shared-GUC SQL can forge both identity and campus if policy trusts them. | Campus authorization and scope must be DB-backed/fresh; future campuses need explicit tests. |
| 6. Teacher account deactivated with sessions open | Disabling LOGIN prevents future logins, but existing connections may remain. Need DB-side active-account check per transaction and/or session termination/short connection life. Timing must be specified. | Gateway checks active status on every operation; existing bearer tokens remain usable only if gateway checks fresh account state. Stolen token or gateway DB session can bypass this. | Supabase Database Token Access docs explicitly distinguish token/role changes from existing direct connections and describe pooler behavior; it is a team credential feature, not user-role proof. [Database Token Access](https://supabase.com/docs/guides/platform/database-token-access) |
| 7. Admin role revoked while pooled/reused | Connection identity can still identify the same user, but current admin grant must be checked each transaction. A role's old elevated membership or cached authz must not persist. Pool connections cannot be treated as fresh authorization. | Gateway must query current admin grant or use bounded freshness; connection identity state and transaction context must be reset. Gateway SQL may make itself admin if DB privileges permit. | PostgreSQL `current_user` can change via `SET ROLE`; session identity and effective role differ. [PostgreSQL functions](https://www.postgresql.org/docs/17/functions-info.html) |
| 8. Gateway process compromised | Not directly applicable. If A also uses broker, compromise of that broker may mint/retrieve per-user DB credentials and invalidate isolation. | Attacker can potentially use observed bearer tokens, gateway secrets, and its DB login; arbitrary SQL may access all gateway-authorized data and forge GUCs. | Process isolation is a boundary only against FastAPI compromise. Independent deployment is not equivalent to independent identity proof. |
| 9. Gateway DB credential obtained | Not applicable unless broker uses shared DB credential; then same risk. | Attacker can connect as gateway role and use all its grants/functions. If shared GUC is accepted, user impersonation succeeds. Credential rotation does not undo active sessions automatically. | RLS does not protect against a role with BYPASSRLS/table ownership; a no-BYPASSRLS role may still read rows allowed under forged context. [PostgreSQL RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) |
| 10. Connection reused across users | **Critical:** per-user pool identity must be preserved; no “switch to user” convention. If a physical connection is returned with prior session role/auth state, cross-user exposure is possible. Pooler contract unverified for Auth users. | **Critical:** each gateway transaction must have atomic identity setup/queries/cleanup; a gateway GUC can leak if not transaction-local, but even correctly-local GUC remains forgeable by arbitrary gateway SQL. | Supabase describes transaction-local claims and transaction pool mode limitations; the general per-user principal pool behavior still needs a prototype. [withPostgresClient](https://supabase.com/docs/reference/server/middleware-withpostgresclient), [connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) |

## 7. Detailed comparison matrix

Labels: **V** = verified platform/PostgreSQL documentation; **I** = architectural inference from documented behavior; **U** = unresolved/unverified for this project; **P** = proposed design condition, not owner-approved implementation.

| Dimension | A — per-user PostgreSQL login principals | D — independent trusted gateway |
|---|---|---|
| Arbitrary SQL under FastAPI DB credential | **P/U:** Passes only if shared FastAPI credential has zero protected-data grants and no role/credential path. Supabase end-user login flow not verified. | **I:** FastAPI-only SQL can be contained by removing DB access. Does not protect against arbitrary SQL under gateway credential. |
| User impersonation | **I/U:** Authenticated `session_user` can be a strong principal; Supabase Auth binding and lifecycle not established. | **I:** Gateway can derive identity from verified JWT; DB still sees shared gateway identity unless a further mechanism exists. |
| Campus-admin impersonation | **P:** No role membership to admin login, current campus grant checks, no shared privileged role. | **P:** Gateway ignores caller role and checks current DB grant. Gateway SQL compromise remains high impact. |
| RLS | **V:** PostgreSQL RLS supports policies over database role/session state; table grants and RLS both matter. **P:** Bind policy identity to protected DB principal, not GUC. | **V:** RLS remains available. **U:** RLS identity still requires secure propagation; gateway GUC does not pass hard criterion. |
| Identity verification | **U:** Need supported Auth-user-to-DB-login credential binding. | **P:** Independent JWT verifier can validate signature, issuer, audience, expiry; gateway must derive subject from verified claims. JWT alone does not make PostgreSQL's shared login unique. |
| Authorization enforcement | **P:** RLS reads current app status/role/campus mappings for authenticated principal. | **P:** Gateway authorizes typed operation and RLS independently constrains data. Must avoid caller-selected ID/scope. |
| Supabase Auth compatibility | **U:** No official end-user unique DB-principal bridge found. | **I/P:** Gateway can validate Supabase JWT, but it is an added service; no official Supabase turnkey FastAPI gateway was verified. |
| Supabase support status | **V:** PostgreSQL roles/connections supported; Database Token Access is public alpha for team members/apps/jobs, not end users. **U:** A's product integration unsupported/unverified. | **U:** General microservice design is possible, but not a Supabase-provided identity boundary. Gateway responsibility/support is project-owned. |
| PostgreSQL compatibility | **V:** LOGIN roles, `session_user`, memberships, `SET ROLE`, RLS are native. **I:** Mechanism can establish identity if authenticated connection is per end user and role grants are constrained. | **V/I:** Gateway connects normally; PostgreSQL alone cannot distinguish callers sharing one gateway login unless a trusted identity mechanism is separately implemented. |
| Connection pooling | **U:** Per-user credentials plus transaction/session pool semantics need proof. Partitioned pools may be inefficient; shared credential pool invalidates identity. | **P:** Gateway owns a pool; reset/transaction discipline needed. Connection pooling does not strengthen a forgeable identity GUC. |
| Credential lifecycle | **U/high burden:** Issue, rotate, recover, disable and expire per-user database credentials; prevent shared service from minting arbitrary users. | **P/high burden:** Gateway DB secret, JWT verifier/JWKS cache, internal service auth, rotation, rollback, incident response. One DB secret remains a single high-value identity. |
| Account deactivation/revocation | **U:** Must prevent new auth and revoke active sessions / check account status at each transaction. | **P:** Fresh DB status check per operation plus token expiry/revocation model; DB credential compromise bypasses gateway. |
| Operational complexity | **High (I):** Per-user provisioning, pool isolation, support/recovery workflows, authorization mapping. | **High (I):** New critical service, independent deployment, networking, secrets, HA, monitoring and disaster recovery. |
| Performance/scalability | **U:** Daily users alone do not predict peak concurrent connections. Connection/auth overhead and pool partitioning require measurements. | **I/U:** Adds hop and gateway capacity; can scale horizontally. DB pool remains central bottleneck. |
| Availability/failure modes | **U:** Auth-to-DB credential service or pool failure blocks user requests; revocation inconsistency possible. | **I:** Gateway is a new single critical dependency unless HA; network/token/JWKS/database failure blocks protected operations. |
| Monitoring/auditing | **P:** DB `session_user` can attribute SQL to principal; actor and decision audit still needs application events. Avoid credential values in logs. | **P:** Gateway can log validated subject/operation/correlation ID and write audit event; logs must not contain bearer tokens/secrets. A DB credential alone cannot attribute original caller. |
| Security maintenance | **High (I):** Role lifecycle and group membership errors can silently broaden access. | **High (I):** Gateway code, verifier keys, internal auth, DB grants, network isolation, and shared-secret containment. |
| Hosting/recurring cost | **U:** No additional gateway necessarily, but Auth-to-DB credential service and extra connection capacity may add costs; current Supabase platform support unknown. | **Likely additional cost (I/U):** Separate service and HA/monitoring. Exact amount requires architecture, provider, SLO and workload. Owner approval needed before selecting. |
| Suitability for ~1,000 daily users | **Unknown:** Daily volume does not establish concurrent DB sessions; user count is manageable in principle, but pool and provisioning costs unmeasured. | **Unknown:** A small gateway may handle this traffic but workload, latency, uptime and cost not measured. Neither should be accepted on daily-user count alone. |
| Implementation/testing complexity | **Very high:** Must prove identity binding, grants, role lifecycle, pooled connection separation, account/admin revocation. | **Very high:** Must test both FastAPI isolation and gateway's own SQL/credential compromise, plus independent JWT and DB authorization. |
| Hard criterion result | **Not demonstrated.** Conditionally viable only with supported per-user authentication and no shared-credential path. | **No for full scope.** Improves FastAPI isolation, but shared gateway credential remains impersonable if arbitrary SQL is possible there. |

## 8. Supabase/PostgreSQL compatibility findings

### Officially verified

1. Supabase Postgres accepts ordinary PostgreSQL role/connection concepts; documented connection modes include direct, shared session pooler, and shared transaction pooler. Transaction mode returns server connections to the pool after each transaction and does not preserve session state; the shared pooler documents custom role usernames. [Supabase connect to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)
2. Supabase `withPostgresClient` documents an RLS-scoped direct Postgres pattern that verifies claims through Supabase middleware, begins a transaction, uses transaction-local `request.jwt.claims`, switches to `authenticated`/`anon`, executes, and commits. It runs on Node/Deno with `pg`, not Python/FastAPI, and the documentation does not claim resistance to arbitrary SQL under the same DB credential. It demonstrates compatibility of this conventional pattern, not that it meets CampusConnect's stronger criterion. [Supabase `withPostgresClient`](https://supabase.com/docs/reference/server/middleware-withpostgresclient)
3. Supabase Database Token Access is a public alpha feature preview with hosted version and SSL prerequisites. Tokens are for project team members, approved OAuth apps, and jobs; they act as database passwords for allowed existing roles, can be used with direct/shared pooler (not dedicated pooler), and do not create a role per member. The documentation expressly allows several people to connect as the same role. It is not a Supabase Auth end-user principal service. [Supabase Database Token Access](https://supabase.com/docs/guides/platform/database-token-access)
4. PostgreSQL `session_user` reflects the connection identity (subject to superuser capabilities); `current_user` is effective permission identity and changes with role switching or `SECURITY DEFINER`. Role membership can permit `SET ROLE`. [PostgreSQL system information](https://www.postgresql.org/docs/17/functions-info.html), [`SET ROLE`](https://www.postgresql.org/docs/17/sql-set-role.html), [role membership](https://www.postgresql.org/docs/17/role-membership.html)
5. PostgreSQL RLS defaults to deny when enabled without a policy but does not constrain superusers, `BYPASSRLS` roles, and normally table owners. Explicit grants remain necessary. [PostgreSQL row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)
6. `SECURITY DEFINER` executes as function owner. `search_path`, object ownership and EXECUTE grants are security-critical. These practices do not authenticate values passed by the caller. [PostgreSQL `CREATE FUNCTION`](https://www.postgresql.org/docs/17/sql-createfunction.html)

### Not verified / unresolved

- The actual hosted project PostgreSQL version, pooler configuration, role catalog, exposure settings, grants, current auth signing mode, and plan entitlements.
- PostgreSQL's official documentation index now lists PostgreSQL 19 as current (released November 19, 2026), while Supabase Database Token Access documents a minimum hosted version of PostgreSQL `17.6.1.081`. The project's actual hosted major/minor version was not checked; implementation must verify it rather than assuming PostgreSQL 17 from older local configuration.
- An official Supabase-managed API to map `auth.users.id` to one unique PostgreSQL LOGIN and issue/revoke a corresponding credential for each end user.
- A supported way for FastAPI to obtain short-lived per-user PostgreSQL credentials without a shared authority that can impersonate arbitrary users.
- Whether Supabase pooler supports per-end-user role login at required concurrency with proven no-cross-session identity behavior and predictable immediate role/account revocation.
- Any Supabase-supported database gateway that independently binds an end-user Auth JWT to an immutable PostgreSQL identity while resisting arbitrary SQL under the gateway credential.
- Whether a cryptographic database assertion verifier is supported and maintained on the actual hosted Postgres version; this is not supplied by either A or D as specified.

## 9. Cost and operational impact

| Cost area | Candidate A | Candidate D |
|---|---|---|
| Supabase plan feature | The current Database Token Access preview is not applicable to end users and has PostgreSQL/SSL prerequisites; any separate end-user credential broker/platform capability is unknown. | No turnkey gateway identified; ordinary DB access remains subject to chosen Supabase plan and connection limits. |
| Compute/service | Potential identity/credential broker or auth-to-DB mechanism; extra compute cost unknown. | Separate gateway compute, health checks, logging and deployment; recurring cost likely. |
| Database connections | Per-user authentication and pool partitioning can increase connection churn or consume server connections; requires concurrency model and measurements. | Gateway consolidates connection pooling, but all app traffic adds a hop and centralizes pool demand. |
| Operations | Provision/revoke/recover roles or credentials; support account lockout; audit role membership; monitor sessions. | HA, network controls, secrets, JWKS refresh, deployment, incident response, rate limits, monitoring and DR for a new critical service. |
| Performance | Possible extra connection/auth overhead; pooler fit unverified. | Additional network hop and authorization lookup; can cache only with explicitly accepted freshness/revocation bounds. |
| 1,000 daily users | Not sufficient to estimate. Peak concurrency and request shape dominate. | Not sufficient to estimate. Gateway request/availability SLO and peak rate needed. |

No estimate or platform plan selection is made. Before approval, gather expected peak simultaneous active users and requests/sec, read/write mix, latency objective, required availability, selected region/plan, and cost ceilings. Because the owner has deferred paid AI features but has not approved new gateway spending, any gateway recurring costs require explicit review and approval.

## 10. Unresolved technical questions

1. Does the owner intend the hard criterion to cover arbitrary SQL in every component that holds a protected-data DB credential, including a gateway? This document assumes **yes**; changing it would narrow the threat model and requires explicit owner decision.
2. Does Supabase provide a supported/private path for unique end-user PostgreSQL logins bound to Supabase Auth `sub`, with credential issuance/revocation and pooler semantics? Obtain written current vendor documentation or support confirmation; do not infer from custom Postgres roles or team Database Token Access.
3. How would per-user DB credentials be provisioned without introducing a second user password system or a broker capable of arbitrary impersonation? Is that compatible with the approved Auth-only credentials decision?
4. What transaction/session pool mode and peak concurrency are required, and can any relevant Supabase pooler preserve per-user authenticated identity while preventing backend reuse across users?
5. What revocation time is required for deactivated teachers and removed campus administrators, including existing PostgreSQL sessions, pooler connections, and still-valid Auth access tokens?
6. If a gateway is considered, what exact capability is removed from FastAPI (DB credentials, network route, API route, cloud secret permission), and how is the gateway's own arbitrary SQL/DB credential risk solved rather than relocated?
7. Is an independently verifiable, asymmetric short-lived assertion accepted as an alternative identity boundary? If so, identify a maintained Postgres-compatible verifier and key-rotation/revocation model for the hosted version without putting a long-lived signing secret in the database. This is not established by the present candidates.
8. What level of FastAPI or gateway process compromise is in scope beyond SQL execution? If full process compromise is in scope, tokens present in memory and outbound gateway calls require additional containment.
9. What hosted PostgreSQL version, project plan, connection limits, and pooler modes will be used? No hosted project inspection occurred.

## 11. Minimum acceptance criteria before any implementation

Any future design must produce a written, reviewable answer and evidence for all of these:

1. **Non-forgeable actor:** Show exactly which PostgreSQL-authenticated or cryptographically verified value identifies the end user. Demonstrate that an untrusted request and the shared app credential cannot replace it with another teacher/admin.
2. **No shared-credential bypass:** Enumerate grants and role memberships proving the shared FastAPI credential—and any gateway/worker credential—cannot directly read protected rows, update them, assume user/admin roles, create/alter roles, obtain other user credentials, or invoke an impersonation-capable function.
3. **Arbitrary-SQL adversarial test:** As each shared credential, execute attempts to change GUCs, use `SET ROLE`, `SET SESSION AUTHORIZATION`, call all exposed functions with victim/admin IDs, query protected tables/views, and cross campus scope. Required outcome: no other user's RLS-authorized access.
4. **Connection identity isolation:** Reuse physical connections across alternating users after commit, rollback, exception, cancellation, timeout and client disconnect; prove that no identity, effective role, transaction state, temporary object, or authorization cache leaks.
5. **Revocation:** Show account deactivation and campus-admin revocation behavior for active transactions, idle pooled connections, open direct sessions, and valid-but-old JWTs. Specify and test a maximum revocation delay.
6. **Gateway isolation (if D):** Demonstrate FastAPI cannot reach PostgreSQL, read gateway DB secrets, use Data API as a bypass, or cause arbitrary SQL through a generic gateway endpoint. Independently test gateway-process and gateway-credential compromise. A gateway with a shared DB credential and GUC identity does not pass.
7. **RLS and grants:** Test with exact non-owner runtime roles. Verify RLS enabled, no runtime `BYPASSRLS`, no table ownership, restricted exposed schemas/default privileges, and least privilege. Include anonymous public projection tests, privacy fields, no-self-approval, and campus scopes.
8. **Function safety:** Inventory all functions and views. For any `SECURITY DEFINER`, justify owner, fixed safe `search_path`, fully qualified references, `PUBLIC` EXECUTE revocation, narrow grants, RLS behavior and caller-derived identity. Prove arbitrary SQL callers cannot use them as impersonation or escalation paths.
9. **Operational evidence:** Vendor support statement, exact platform/version/plan compatibility, credential rotation and recovery runbook, monitoring/audit coverage, load test, failure-mode behavior, and recurring cost estimate.
10. **Explicit owner approval:** Owner approves the threat scope, architecture, residual risk, recurring cost, and test evidence before database connectivity, roles, functions, policies, or schema implementation begins.

## 12. Final recommendation and confidence

**No architecture is approved. Neither candidate is currently demonstrated to satisfy the mandatory requirement in the CampusConnect Supabase environment.**

- Candidate A is the stronger theoretical route because PostgreSQL-authenticated `session_user` can distinguish logins independently of a mutable request GUC. It passes only if the app's shared credential is powerless over protected data and the end user is connected through a genuine, supported, unique database-authentication path. That path and its lifecycle/pooling behavior are not documented for Supabase Auth end users in the sources reviewed.
- Candidate D is valuable containment against SQL confined to FastAPI, but a gateway using a shared DB credential does not survive arbitrary SQL or credential compromise inside that gateway. Without a second identity primitive, it relocates rather than removes the vulnerability.
- A hybrid may be worth researching: FastAPI has no DB credential; an independently isolated gateway authenticates each end user to PostgreSQL using a supported unique principal or another independently verified assertion; and RLS remains mandatory. This is **PROPOSED for investigation only**, not a selected design. It still must prove the gateway's own compromise boundary, key/credential lifecycle, and platform support.

**Confidence:** High on the PostgreSQL role/GUC/RLS mechanics and the insufficiency of a shared credential plus mutable identity assertion; medium on the completeness/currentness of Supabase feature documentation and lack of an undocumented end-user principal service. No prototype was built, no vendor support case was opened, and no hosted compatibility was verified.

## 13. References

Accessed 2026-12-06. Official Supabase and PostgreSQL documentation is prioritized. “Establishes” describes what the cited page states; “does not establish” limits the inference.

| Source | Relevant section and what it establishes | Does not establish |
|---|---|---|
| [Supabase — Database Token Access](https://supabase.com/docs/guides/platform/database-token-access) | Feature status/prerequisites, eligible project members/OAuth/apps/jobs, direct/shared-pooler support, allowed roles, token-as-password, and open-connection caveats. | Unique database identities for Supabase Auth end users; a user-to-role map; resistance to arbitrary SQL under a shared DB role. |
| [Supabase — Database Token Access feature](https://supabase.com/features/database-token-access) | Public-alpha status and team-member personal credentials / member access rules. | General end-user credential service or production stability guarantee. |
| [Supabase — Server middleware: `withPostgresClient`](https://supabase.com/docs/reference/server/middleware-withpostgresclient) | A Node/Deno `pg` direct-Postgres pattern with JWT-verified claims and transaction-local context/role for RLS. | FastAPI support or arbitrary-SQL resistance when the SQL login can set the same context. |
| [Supabase — Connect to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres) | Direct and pooler modes; transaction pooler session-state/prepared-statement limitations; custom role connection syntax. | Per-end-user Auth identity provisioning, cross-user user-principal pooling proof, or immediate revocation guarantee for CampusConnect. |
| [PostgreSQL 17 — System Information Functions](https://www.postgresql.org/docs/17/functions-info.html) | Difference between `session_user` and `current_user`; role and definer effects. | Supabase provisioning support or application-level identity mapping. |
| [PostgreSQL 17 — `SET ROLE`](https://www.postgresql.org/docs/17/sql-set-role.html) | Role switching behavior and membership/SET-option requirements. | That a given Supabase role lacks memberships; project grants were not inspected. |
| [PostgreSQL 17 — Role Membership](https://www.postgresql.org/docs/17/role-membership.html) | How inherited and SETtable role memberships grant capabilities. | CampusConnect-specific role design. |
| [PostgreSQL 17 — `SET SESSION AUTHORIZATION`](https://www.postgresql.org/docs/17/sql-set-session-authorization.html) | Session authorization switching constraints and superuser limitation. | Protection from a compromised superuser/credential or all provider-specific paths. |
| [PostgreSQL 17 — Row Security Policies](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) | Default deny, policy behavior, table-owner/superuser/BYPASSRLS exceptions. | That RLS can establish an authentic subject from a caller-controlled setting. |
| [PostgreSQL 17 — `CREATE FUNCTION`](https://www.postgresql.org/docs/17/sql-createfunction.html) | `SECURITY DEFINER` execution model, safe `search_path` and EXECUTE privilege considerations. | That a function authenticates its caller-provided user ID or safely solves identity by itself. |

### Repository documents reviewed

- `backend/docs/database-requirements.md`
- `backend/docs/database-implementation-readiness.md`
- `backend/docs/database-security-governance-decisions.md`
- `backend/docs/database-identity-and-rls-security-design.md`
- `backend/docs/database-identity-mechanism-deep-review.md`
- `backend/docs/database-strong-identity-boundary-architecture-review.md`

The repository documents consistently leave identity propagation, arbitrary-SQL protection, JWT/pooler details and hosted configuration as open technical gates. This research adds no owner approval and does not modify those source documents.

## 14. Scope confirmation

This document is research only. No SQL, migrations, roles, tables, policies, functions, triggers, database connections, Supabase changes, application/frontend code, packages, legacy Teacher Locator data access, commits, or pushes were performed. Phase 5 database implementation has not started.
