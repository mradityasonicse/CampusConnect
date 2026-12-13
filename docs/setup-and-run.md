# CampusConnect Setup & Deployment Guide

## 1. Apply Supabase PostgreSQL Migrations (Hosted Supabase)

Run the four SQL migrations in order via the Supabase SQL Editor (or `supabase db push` once linked):

1. `supabase/migrations/20261207000100_campusconnect_core_schema.sql`
2. `supabase/migrations/20261207000200_campusconnect_rls_lockdown.sql`
3. `supabase/migrations/20261213000100_campusconnect_phase55_rls_and_grants.sql`
4. `supabase/migrations/20261213000200_campusconnect_phase55_transitions_and_views.sql`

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
- `/student` — Student Portal (department-first faculty exploration, no login required)
- `/teachers/[id]` — Public Faculty Detail Page (7-field allowlist only)
- `/about` — Platform Guide & Privacy Policy
- `/auth/login` & `/auth/register` — Supabase Auth Sign In / Password Reset / Verified Teacher Registration
- `/teacher/dashboard`, `/teacher/profile`, `/teacher/changes` — Teacher Portal
- `/admin/dashboard`, `/admin/applications`, `/admin/changes`, `/admin/teachers`, `/admin/audit` — Campus Administrator Console
