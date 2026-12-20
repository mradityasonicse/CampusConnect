# CampusConnect

CampusConnect is a full-stack verified campus faculty directory, public timetable platform, and governance system built for multi-portal academic operations.

## Architecture

- **Frontend (`frontend/`):** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4.
- **Backend (`backend/`):** Python 3.12+, FastAPI, Pydantic v2, `pg8000`, JWT/JWKS verification via Supabase Auth — **60 REST endpoints** under `/api/v1`.
- **Database (`supabase/migrations/`):** PostgreSQL with **7 sequential SQL migrations**, forced Row Level Security (RLS), `security_barrier` public allowlist views, and least-privilege runtime database roles (`campusconnect_runtime`, `campusconnect_directory_reader`).
- **Deployment (`render.yaml`):** Configured for `campusconnect-api` (Docker/FastAPI) and `campusconnect-web` (Node/Next.js).

## Portals & Routes

| Portal | Access | Key Routes |
|---|---|---|
| **Public / Student** | Anonymous read-only | `/`, `/directory`, `/student`, `/free-slots`, `/timetables`, `/teachers/[id]`, `/about` |
| **Teacher Portal** | Verified `teacher` role | `/teacher/dashboard`, `/teacher/profile`, `/teacher/changes`, `/teacher/timetable` |
| **Campus Admin Portal** | `campus_admin` role | `/admin/dashboard`, `/admin/applications`, `/admin/changes`, `/admin/closures`, `/admin/teachers`, `/admin/timetables`, `/admin/audit` |
| **Owner Console** | Project Owner governance (MFA-ready) | `/owner` |
| **Authentication** | Public entry | `/auth/login`, `/auth/register` |

## Security, Privacy & Known Residual Risk

- **Zero Private PII in Public Views:** Public directory endpoints expose only the approved allowlist (name, photo, designation, department, qualifications, subjects, biography) and public timetable endpoints expose slot times, subjects, classes, buildings, and rooms. Private phone numbers, email addresses, drafts, and `internal_notes` are never returned anonymously.
- **No Legacy Teacher Data Reuse:** Sample preview data is strictly fictional and automatically disabled whenever real Supabase credentials (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) are configured. Optional institutional taxonomy reference data lives in `docs/rungta_schools_seed.sql` (zero teacher PII or passwords).
- **F-01 Identity Assurance Status:** Recorded as `BLOCKED / NOT DEMONSTRATED` for the investigated Supabase Database Token Access path (documented in `backend/docs/`). Treat as a documented residual risk until verified with repeatable evidence against live PostgreSQL.

## Quick Verification Commands

```powershell
# Backend
cd backend
uv run pytest -q
uv run ruff check .

# Frontend
cd frontend
bun test
bun run typecheck
bun run lint
bun run build
```

## Documentation

- [Setup & Run Guide](docs/setup-and-run.md)
- [Production Checklist](docs/production-checklist.md)
- [Optional Rungta Schools/Taxonomy Seed SQL](docs/rungta_schools_seed.sql)
- [Supabase Local Development](docs/supabase-local-development.md)
