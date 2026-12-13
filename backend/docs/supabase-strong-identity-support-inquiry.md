# Supabase Strong Database Identity Support Inquiry

**Prepared:** 2026-12-06  
**Status:** Draft for the project owner to submit. It has not been sent.  
**Purpose:** Obtain authoritative product and engineering guidance about binding ordinary Supabase Auth users to PostgreSQL authorization identities when FastAPI uses a shared application database credential.

## Project overview

CampusConnect is a one-campus college teacher directory. The initial stack is a Next.js TypeScript frontend, a FastAPI backend, Supabase Auth, and Supabase PostgreSQL. Public visitors can search an allowlisted directory without signing in. Teacher applicants must verify email and receive campus-administrator approval before teacher-portal access. Approved teachers manage their profiles; campus administrators approve registration and changes to the initially sensitive fields. Teacher contact details are never public.

The project uses FastAPI as the authenticated application access path. FastAPI verifies Supabase access-token JWTs and applies application authorization. PostgreSQL RLS is mandatory. The application database role must be least-privileged and must not have `BYPASSRLS`. Service-role credentials remain backend-only and are not routine application identity. Direct Supabase Data API access to application tables is disabled initially. The application is expected to use pooled PostgreSQL connections.

## Threat model and mandatory requirement

The boundary under review is a compromise that gives an attacker **arbitrary SQL execution under the shared application database credential**. This can include issuing arbitrary statements permitted to that role, changing ordinary session or transaction settings, and calling functions the role can execute. It does not assume that the attacker has PostgreSQL superuser, Supabase organization-owner access, or control of Supabase Auth signing keys.

The owner's exact, non-negotiable security requirement is:

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

CampusConnect cannot accept an identity design as satisfying this requirement merely because it uses JWTs, RLS, transaction-local settings, stored procedures, a gateway, or connection pooling. The database-side identity assertion must remain trustworthy even under the stated compromise.

## Technical questions for Supabase

Please answer each item directly and distinguish generally available product behavior from alpha, preview, experimental, unsupported, or customer-built patterns.

1. **Auth user to PostgreSQL principal:** Does Supabase provide a supported, production-ready way for every ordinary `auth.users` user to receive a distinct PostgreSQL login/principal, with a secure and authoritative mapping between the Auth UUID and the database principal? Please clarify whether this is different from a project team member receiving a token that may assume an existing role.
2. **Database Token Access scope:** Is Database Token Access usable for ordinary end-user Supabase Auth accounts in an application, or is it limited to project team members, approved OAuth applications, and automated jobs? Does it create per-person PostgreSQL identities, or only authorize a user to connect as an existing PostgreSQL role? What is its present lifecycle/support status?
3. **Database-side JWT verification:** Is there a Supabase-supported PostgreSQL 17-compatible facility that independently verifies the signature of Supabase Auth ES256 or RS256 access tokens inside hosted PostgreSQL, including issuer, audience, expiration/not-before, subject, key ID and rotation/revocation behavior? Please identify the exact supported extension/API and its support status. Is a customer-maintained verifier or copied public key considered supported?
4. **Shared-credential SQL compromise:** Does Supabase recommend a supported architecture that meets the exact requirement above when an attacker can execute arbitrary SQL using one shared application database login? If yes, please provide its threat model and explain why the attacker cannot forge or replace the identity presented to RLS.
5. **Gateway architecture:** Can an independently trusted database gateway preserve this requirement if FastAPI cannot connect to PostgreSQL directly? If so, what database-verifiable identity proof does the gateway provide, how is it bound to one user and one transaction, and how does the design withstand SQL injection or arbitrary SQL execution in the gateway?
6. **Pooling and revocation:** For each relevant supported identity mechanism, what guarantees apply to direct connections, Supavisor shared pooler (session and transaction modes), dedicated pooler, connection reuse, credential rotation, token expiry/revocation, account suspension, role revocation and already-open connections? What action is required to terminate active sessions?
7. **Feature status and prerequisites:** Please classify every recommended component as GA, public alpha/preview, experimental, deprecated, unsupported, or customer-maintained. Include minimum PostgreSQL version, plan/add-on requirements, compatible pooler mode, limitations, operational costs, and any material migration requirements.
8. **Reference architecture:** Can Supabase provide a documented reference architecture, official engineering guidance, or written confirmation that a specific design satisfies this threat model? If no supported architecture meets it, please state that clearly.

## Evidence already reviewed

Official documentation checked on **2026-12-06** indicates:

- Database Token Access is documented as **public alpha** and requires an eligible PostgreSQL version and SSL. The documented connection types are team-member tokens, approved OAuth-app tokens, and automated-job/Vercel resource tokens. Member rules map a team member to roles that already exist; the rules do not create a unique database role per person. It does not work with the dedicated pooler. Revocation prevents new connections but does not itself terminate already-open direct connections.
- Supabase Auth documents asymmetric JWT signing keys and a public JWKS discovery endpoint. This supports external services such as FastAPI verifying JWT signatures; it does not, by itself, establish a supported PostgreSQL verifier.
- Supabase documents `pgjwt` as deprecated on PostgreSQL 17. The reviewed material did not establish a supported PostgreSQL 17 verifier for Supabase Auth ES256/RS256 tokens. Supabase marks `pgsodium` as pending deprecation and advises against its use on the platform; cryptographic primitives alone do not constitute a supported Auth-JWT verification design.
- PostgreSQL allows ordinary users to set many session parameters; transaction-local scope limits how long state lasts but does not authenticate who set it. A value read from a custom setting therefore cannot be treated as a signed identity assertion against arbitrary SQL under the same credential.
- Supabase's documented `withPostgresClient` JWT-context helper is a TypeScript server middleware approach using transaction-scoped context. Transaction scoping helps contain state across pooled requests, but the documentation reviewed does not claim protection from arbitrary SQL execution by the same database credential.

These are interpretations of public product documentation, not a written Supabase support answer. The current hosted project/version/settings have not been inspected for this inquiry.

## Ready-to-copy support message

**Subject:** Supported PostgreSQL identity boundary for ordinary Supabase Auth users and pooled FastAPI access

Hello Supabase Support/Engineering,

We are designing CampusConnect, a one-campus application using Supabase Auth, Supabase PostgreSQL, and a FastAPI backend. FastAPI verifies Supabase access-token JWTs and performs application authorization. Authenticated application queries use a shared, least-privilege PostgreSQL credential with `BYPASSRLS` disabled, and PostgreSQL RLS is mandatory. The application is expected to use connection pooling. Direct Supabase Data API access to application tables is disabled initially; service-role credentials are backend-only and are not the routine application identity.

Our threat model includes an attacker obtaining arbitrary SQL execution under the shared application database credential. Our required security property is:

> An attacker who achieves arbitrary SQL execution under the shared application database credential cannot impersonate another teacher, applicant, or campus administrator, cannot arbitrarily assume another user's database identity, and cannot gain another user's RLS-authorized access merely by changing a transaction-local setting or calling a function.

We need an identity boundary that remains trustworthy at the database authorization layer, not just API checks. Please answer the following:

1. Does Supabase support assigning every ordinary `auth.users` user a distinct PostgreSQL login/principal, with an authoritative secure mapping from the Auth UUID to that principal? Please distinguish this from project-team-member access rules that let a team member assume an existing role.
2. Is Database Token Access available for ordinary application Auth users, or only project team members, approved OAuth apps, and jobs? Does it create per-person database identities? Please state its current support stage and limits.
3. Is there a supported PostgreSQL 17-compatible database-side verifier for Supabase Auth ES256/RS256 JWT signatures that checks the required claims and safely handles signing-key rotation and revocation? Please identify the exact supported facility and lifecycle status.
4. Does Supabase recommend a supported architecture that meets the stated property despite arbitrary SQL execution under a shared database login? If so, please explain why the attacker cannot alter the identity assertion used by RLS.
5. Could a separate database gateway meet this requirement? What database-verifiable proof binds the gateway's request to one Auth user and transaction, and how does it withstand SQL injection/arbitrary SQL execution in the gateway?
6. For any proposed approach, what are the guarantees and limitations for direct, shared transaction/session pooler, and dedicated-pooler connections; identity isolation; credential rotation; token or role revocation; account suspension; and existing sessions?
7. Please classify relevant capabilities as GA, public alpha/preview, experimental, deprecated, unsupported, or customer-maintained. Include minimum PostgreSQL version, plan/add-on requirements, known costs, and operational limitations.
8. Is there a documented reference architecture or can Engineering provide written guidance confirming whether a particular design satisfies this threat model? If no supported design does, please state that explicitly.

We are not including credentials or project-specific secrets in this request. Please do not assume we can use a service-role credential as ordinary user identity. A design that only makes identity transaction-local, while leaving it forgeable by the same SQL role, does not satisfy our requirement.

Thank you.

## Never include in the support request

- Database passwords or full connection strings.
- Supabase access tokens, personal access tokens, refresh tokens, or bearer JWTs.
- Service-role, secret, publishable, or legacy API keys.
- JWT signing private keys, shared secrets, or private JWKS material.
- User credentials, real teacher records, or production personal data.
- Screenshots/logs containing secrets, authorization headers, connection parameters, or personal data.

If Supabase needs project-specific context, the owner can provide a project reference through Supabase's authenticated support workflow, after checking that the support channel is official. Do not paste credentials into this document or into chat.

## Submission status

This inquiry is prepared for owner review and manual submission through the authenticated Supabase support channel. **It has not been sent.** No external message, support request, or project connection was made while preparing this document.
