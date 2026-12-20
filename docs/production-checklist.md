# CampusConnect Production Readiness & Manual Checklist

This checklist separates what is already built in the repository from the manual owner/operator actions required before live production launch.

## Already Prepared in the Repository

- **Database Migrations (8 sequential files in `supabase/migrations/`):**
  1. `20261207000100_campusconnect_core_schema.sql` (19 core tables, constraints, triggers, unassignable `platform_admin`)
  2. `20261207000200_campusconnect_rls_lockdown.sql` (RLS enabled & forced on all 19 tables, public API revokes)
  3. `20261213000100_campusconnect_phase55_rls_and_grants.sql` (least-privilege `campusconnect_runtime` policies & grants)
  4. `20261213000200_campusconnect_phase55_transitions_and_views.sql` (`security_barrier` public directory/taxonomy views, sensitive-field guards, owner bootstrap function)
  5. `20261213000300_campusconnect_phase56_full_spec.sql` (per-field sensitive requests + cancellation, admin-reviewed account closure, 3-owner governance voting, notification outbox)
  6. `20261213000400_campusconnect_teacher_invitations.sql` (time-limited teacher onboarding invitations & revocation)
  7. `20261214000100_campusconnect_public_timetable_and_spec_updates.sql` (public teacher timetables with building/room allowlist, exceptions, conflict detection, audit trail, closure privilege revocation)
  8. `20261220000100_campusconnect_redo_window_and_owner_controls.sql` (6-hour admin decision redo tracking, teacher free-time location note, institution-wide owner governance settings table with forced RLS)
- **Backend Hardening:**
  - `ENVIRONMENT=production` fails closed if `DEBUG=true`, wildcard CORS `*`, or missing `SUPABASE_URL` / `SUPABASE_DATABASE_URL`.
  - Non-root `backend/Dockerfile` with `/api/v1/health` healthcheck.
- **Frontend Hardening:**
  - HTTP `X-Robots-Tag: noindex, nofollow`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` in `frontend/next.config.ts` plus `robots.txt` (`Disallow: /`).
  - All demo/preview fallback UI and unused background/sample assets have been removed; the frontend connects strictly to the configured API and Supabase Auth.
- **CI Workflow Template:** `docs/ci-workflow.example.yml` provides backend `pytest` + `ruff` and frontend `bun test` + `typecheck` + `lint` + `build` jobs (copy to `.github/workflows/ci.yml` when enabling GitHub Actions).

---

## Manual Steps You Must Complete

### 1. Create & Configure Hosted Supabase Project
1. Create a new Supabase project in your target region and select **Asymmetric JWT signing keys** (JWKS) under Auth Settings.
2. Under **Database / API Settings**, confirm **`campus_private` is NOT in Exposed Schemas** (keep only `public` or none for app tables).
3. In **Supabase SQL Editor**, run all 8 migration files in exact timestamp order (`20261207000100` → `20261220000100`).
4. Set strong, unique passwords for the two least-privilege runtime roles (never commit these):
   ```sql
   ALTER ROLE campusconnect_runtime WITH PASSWORD '<strong-runtime-password>';
   ALTER ROLE campusconnect_directory_reader WITH PASSWORD '<strong-reader-password>';
   ```
5. Verify both roles have `rolsuper = false` and `rolbypassrls = false`:
   ```sql
   SELECT rolname, rolsuper, rolbypassrls
     FROM pg_roles
    WHERE rolname IN ('campusconnect_runtime', 'campusconnect_directory_reader');
   ```

### 2. Configure Auth, Email & MFA
1. Enable **Confirm email** in Supabase Auth (`Email` provider).
2. Configure a production **Custom SMTP provider** (Resend / Postmark / SES) in Supabase Auth so verification and password-reset emails do not hit Supabase's default 2-emails/hour limit.
3. Add your production frontend domain to **Auth → URL Configuration → Redirect URLs** (e.g., `https://your-domain.edu/auth/login`, `https://your-domain.edu/auth/register`).
4. Enable **TOTP MFA** in Supabase Auth for Campus Administrators and Project Owners.

### 3. Bootstrap Initial Campus, First Admin, and Three Project Owners
1. Sign up your initial Campus Admin user and 3 Project Owner accounts via Auth and verify their emails.
2. Note their UUIDs from `auth.users` and run the atomic bootstrap as `postgres` in SQL Editor:
   ```sql
   SELECT * FROM campus_private.owner_bootstrap_campus_admin(
     p_campus_name => 'Your College Name',
     p_campus_slug => 'main-campus',
     p_campus_timezone => 'Asia/Kolkata',
     p_target_user_id => '<first-admin-uuid>',
     p_target_display_name => 'Primary Campus Admin',
     p_owner_operator_reference => 'initial-owner-bootstrap',
     p_reason => 'Initial production campus bootstrap'
   );
   ```
3. Seed the 3 initial Project Owners in `campus_private.app_users` and `campus_private.project_owners` as `postgres`.
4. Optionally run `docs/rungta_schools_seed.sql` as `postgres` to seed non-PII institutional taxonomy (9 Rungta Schools/departments, designations, and building blocks), or log into `/admin/teachers` as the bootstrapped Campus Admin to add official **Departments**, **Designations**, **Subjects**, **Buildings**, and **Rooms**.

### 4. Photo Storage & Transactional Notification Worker (If Enabling Photos/Notifications)
1. Create a private staging bucket + public approved photo bucket in Supabase Storage (or S3/R2) with MIME (`image/jpeg`, `image/png`, `image/webp`) and size (`<= 2 MB`) enforcement, and set `STORAGE_PUBLIC_BASE_URL` in `backend/.env`.
2. Connect an email worker (e.g., cron/Edge Function/FastAPI background worker) to read `campus_private.notification_events` (`status = 'queued'`) and deliver via your approved email provider, updating status to `sent`/`failed`.

### 5. Deploy Backend & Frontend
1. **Backend (FastAPI — Railway / Render / Cloud Run / Fly.io):**
   - Build from `backend/Dockerfile`.
   - Set environment variables:
     - `ENVIRONMENT=production`
     - `DEBUG=false`
     - `SUPABASE_URL=https://<project-ref>.supabase.co`
     - `SUPABASE_ANON_KEY=<anon-key>`
     - `SUPABASE_DATABASE_URL=postgresql://campusconnect_runtime:<pw>@<db-host>:5432/postgres?sslmode=require`
     - `SUPABASE_DIRECTORY_DATABASE_URL=postgresql://campusconnect_directory_reader:<pw>@<db-host>:5432/postgres?sslmode=require`
     - `CORS_ORIGINS=["https://your-frontend-domain.edu"]`
     - `REQUIRE_PRIVILEGED_MFA=true` (recommended after enrolling Owner/Admin TOTP MFA via `/auth/mfa`)
2. **Frontend (Next.js — Vercel / Cloudflare / Render / Node server):**
   - Root directory: `frontend` (uses `bun.lock`; on Render use `bun` or ensure lockfile matches your build command).
   - Set public env vars only (never put DB URLs or `service_role` keys here):
     - `NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>`
     - `NEXT_PUBLIC_API_BASE_URL=https://api.your-domain.edu/api/v1`

### 6. Pre-Launch Security & Owner Decisions Sign-Off
1. Run an isolated PostgreSQL integration & adversarial test pass (verifying `campusconnect_runtime` and `campusconnect_directory_reader` RLS, cross-campus isolation, concurrent merge conflict `409`, and no-self-approval against live Postgres).
2. Finalize and document the remaining open owner decisions (`CampusConnect_Complete_Project_Flow_and_Functionality.pdf` §18): retention/anonymization schedule, legal holds, private-contact access purposes (currently denied to everyone except the profile owner), and the cryptographic DB identity mechanism (`F-01`, currently `BLOCKED / NOT DEMONSTRATED` for the investigated Supabase Database Token Access path — document as residual risk until independently verified).
3. Enable daily automated Supabase PostgreSQL backups and test restore before go-live.
