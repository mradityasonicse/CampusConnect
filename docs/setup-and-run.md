# CampusConnect Setup & Deployment Guide

## 1. Apply Supabase PostgreSQL Migrations (Hosted Supabase)

Run all eight SQL migrations in exact timestamp order via the Supabase SQL Editor (or `supabase db push` once linked):

1. `supabase/migrations/20261207000100_campusconnect_core_schema.sql`
2. `supabase/migrations/20261207000200_campusconnect_rls_lockdown.sql`
3. `supabase/migrations/20261213000100_campusconnect_phase55_rls_and_grants.sql`
4. `supabase/migrations/20261213000200_campusconnect_phase55_transitions_and_views.sql`
5. `supabase/migrations/20261213000300_campusconnect_phase56_full_spec.sql`
6. `supabase/migrations/20261213000400_campusconnect_teacher_invitations.sql`
7. `supabase/migrations/20261214000100_campusconnect_public_timetable_and_spec_updates.sql`
8. `supabase/migrations/20261220000100_campusconnect_redo_window_and_owner_controls.sql`

After bootstrapping your campus (Step 2), you can optionally run `docs/rungta_schools_seed.sql` to populate non-PII institutional taxonomy (9 Rungta Schools/departments, designations, and building blocks).

After applying migrations, set strong out-of-band passwords for the two least-privilege login roles in Supabase SQL Editor:

```sql
ALTER ROLE campusconnect_runtime WITH PASSWORD '<strong-runtime-password>';
ALTER ROLE campusconnect_directory_reader WITH PASSWORD '<strong-reader-password>';
```

## 2. One-Time Owner Bootstrap (First Campus & Campus Admin)

1. Sign up the first administrator user in Supabase Auth (Dashboard or `/auth`) and confirm their email.
2. Copy their `auth.users.id` UUID and run the owner-only bootstrap function as `postgres`:

```sql
SELECT * FROM campus_private.owner_bootstrap_campus_admin(
  p_campus_name => 'Main Campus',
  p_campus_slug => 'main-campus',
  p_campus_timezone => 'Asia/Kolkata',
  p_target_user_id => '<auth-user-uuid>',
  p_target_display_name => 'Campus Administrator',
  p_owner_operator_reference => 'project-owner-bootstrap',
  p_reason => 'Initial single-campus launch bootstrap'
);
```

## 3. Configure & Run FastAPI Backend

Copy `backend/.env.example` to `backend/.env` and fill in your Supabase values (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_DATABASE_URL` using `campusconnect_runtime`, and `SUPABASE_DIRECTORY_DATABASE_URL` using `campusconnect_directory_reader`).

```powershell
cd backend
python -m uvicorn app.main:app --reload --port 8000
```

Run backend tests & checks:

```powershell
cd backend
python -m pytest -v
```

## 4. Configure & Run Next.js Frontend

Copy `frontend/.env.example` to `frontend/.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1`.

```powershell
cd frontend
bun run dev
```

Open `http://localhost:3000`:
- `/` — CampusConnect Home & Search-First Entry
- `/directory` — Full Public Teacher Directory
- `/free-slots` — Public Faculty Free Slots & Office Hours (by day & department)
- `/timetables` — Public Campus Classes & Weekly Timetables Hub
- `/student` — Student Portal (department-first faculty exploration, no login required)
- `/teachers/[id]` — Public Faculty Detail Page & Weekly Timetable (building & room)
- `/about` — Platform Guide & Privacy Policy
- `/auth/login`, `/auth/register` & `/auth/mfa` — Supabase Auth Sign In / Password Reset / Verified Teacher Registration / TOTP MFA Enrollment
- `/teacher/dashboard`, `/teacher/profile`, `/teacher/changes`, `/teacher/timetable` — Teacher Portal
- `/admin/dashboard`, `/admin/applications`, `/admin/changes`, `/admin/closures`, `/admin/teachers`, `/admin/timetables`, `/admin/audit` — Campus Administrator Console
- `/owner` — Project Owner Governance Console
