# CampusConnect

CampusConnect is a clean, new campus information platform. This repository contains the initial monorepo foundation only; application features and dependencies have not been added.

## Planned architecture

- **Frontend:** Next.js App Router, TypeScript, and Tailwind CSS.
- **Backend:** Python and FastAPI, exposing a versioned REST API under `/api/v1`.
- **Database and identity:** Supabase PostgreSQL with reviewed SQL migrations and Row Level Security, plus Supabase Auth.
- **AI:** backend-mediated Campus Assistant, Smart Search, and Analytics capabilities, to be designed and gated by approved source, privacy, access, and quota policies.

FastAPI will own API validation and authorization. Supabase Auth establishes identity; authentication alone does not grant application roles. Database access must preserve the approved RLS boundary. Any service-role use requires an explicit decision and equivalent authorization controls in the backend. Secrets belong in local ignored environment files or managed secret stores, never in browser code or source control.

## Trust and approval requirements

The legacy Teacher Locator is reference material only and is outside this repository. Its teacher records, sample profiles, IDs, credentials, authentication, and API logic must not be imported, copied, seeded, matched, reused, published, or indexed for AI. The CampusConnect directory starts empty. Teachers will submit new information through the future Teacher Portal; identity/eligibility verification and Admin approval are required before public visibility.

No application behavior is implemented by this foundation. No dependencies are installed and no service is configured or deployed.

## Repository map

```text
frontend/                  Next.js application (future)
backend/                   FastAPI service (future)
database/                  Database design and migration assets
  migrations/              Reviewed PostgreSQL schema and policy migrations
ai/                         AI capability design and implementation boundaries
  campus_assistant/         Verified-source assistant
  smart_search/             Authorized search and analytics assistant
  analytics/                Privacy-reviewed analytics capability
docs/                       Repository documentation and implementation decisions
infrastructure/              Environment and operations configuration
tests/                       Cross-component and acceptance checks
.github/workflows/            Continuous integration workflows (future)
```

The folders are intentionally placeholders. Detailed module layouts, dependencies, pipelines, and deployment configuration belong to later implementation steps.

## Configuration

Use `.env.example` as a list of variable names only. Copy it to a local ignored `.env` when development configuration is designed, and supply values through an approved secret-management process. The database connection pattern, authentication session strategy, and AI provider are undecided; do not populate or rely on those settings until approved. Public frontend variables must never contain privileged secrets.

## Decisions required before affected features

Consult `../../documentation/owner_decisions_required.md` and the Phase 2 readiness checklist. Key open decisions include:

- Teacher account creation, eligibility verification, role-grant timing, profile fields, review/edit and retention policy.
- Anonymous access and public fields; role combinations, campus scope, and administrator governance.
- Supabase session handling and the FastAPI-to-database identity/RLS strategy.
- Authoritative campus and academic data, enrollment/cohort rules, timezone, and timetable policy.
- Announcement, notification, and correction-report policies.
- Analytics privacy, consent, retention, and thresholds.
- AI provider, source owners, permitted data, quotas, privacy, and retention.
- Hosting regions, environments, budget, availability, backup/recovery, accessibility, and release authority.

Until a decision is approved, apply the documented least-privilege default and keep undecided access closed. The prohibition on legacy teacher-data reuse is confirmed, not an open decision.

## Next step

Resolve and record the prerequisite owner decisions for identity/roles, session and database access, repository/environment setup, API conventions, and CI strategy. Then implement the secure technical foundation, reviewing migrations and RLS policy before exposing any data. Do not begin teacher publication, AI production use, or deployment without their documented approval gates.