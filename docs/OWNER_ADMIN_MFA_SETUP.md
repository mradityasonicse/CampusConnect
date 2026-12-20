# CampusConnect — Owner, Admin, Teacher & MFA Security Setup Guide

This guide explains how access control works in CampusConnect for **Rungta International Skills University**, how to bootstrap the first **Project Owner**, how Owners control **Admins**, how Admins add/remove **Teachers** with a **6-hour Undo/Redo window**, and how to enable **TOTP MFA (AAL2)**.

## 1. Portal Access Model

| Portal | Route | Auth Required? | Who Controls It? |
|---|---|---|---|
| **Student / Public** | `/student`, `/directory`, `/free-slots`, `/timetables`, `/teachers/[id]` | **No (Open Access)** | Anyone can browse; zero private PII exposed |
| **Teacher** | `/teacher/dashboard`, `/teacher/profile`, `/teacher/timetable`, `/teacher/changes` | **Yes (Invite-Only)** | Teacher edits own bio, timetable & free-time sitting building/cabin |
| **Campus Admin** | `/admin/*` | **Yes (`campus_admin` + MFA recommended)** | Appointed/deactivated from Owner Portal; adds/removes teachers & redoes decisions within **6 hours** |
| **Project Owner** | `/owner` | **Yes (`project_owners` + MFA AAL2)** | Controls Admins, RBAC permissions, Dept Admins, system approvals, audit logs, API health, settings & Total Users graph |

## 2. How to Add the First Project Owner (One-Time Bootstrap)

No public signup exists for Owners or Admins. To bootstrap the first Owner:

1. Create the owner's email/password account in **Supabase Dashboard → Authentication → Users**.
2. Copy their `user_id` (UUID).
3. Run this SQL in **Supabase SQL Editor**:

```sql
INSERT INTO campus_private.project_owners (user_id, display_name, status, mfa_verified_at)
VALUES (
  '<OWNER_USER_UUID>',
  'Primary Project Owner',
  'active',
  NULL
);
```

4. After this, **every Admin account is created, managed, or deactivated directly from the Owner Portal (`/owner`)**.

## 3. How to Enable & Enforce TOTP MFA (AAL2)

1. In **Supabase Dashboard → Authentication → Multi-Factor Authentication**, turn **ON** `TOTP (Authenticator App)`.
2. Configure environment variables:
   - `frontend/.env.local`:
     ```env
     NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
     NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
     NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1
     ```
   - `backend/.env`:
     ```env
     REQUIRE_PRIVILEGED_MFA=true
     ```
3. Every Owner and Campus Admin signs in at `/auth/login`, visits **`/auth/mfa`**, scans the QR code with Google Authenticator / Microsoft Authenticator / Authy, and enters the 6-digit code to upgrade their session to **`AAL2`**.
4. Subsequent logins automatically prompt for the 6-digit TOTP code right inside `/auth/login`.
5. Backend `app/core/security.py` verifies JWT `aal == "aal2"` (or `amr` containing `totp`/`webauthn`/`mfa`), and both `AdminRepository._assert_campus_admin` and `OwnerGovernanceRepository._require_active_owner` enforce it on **every** privileged endpoint when `REQUIRE_PRIVILEGED_MFA=true`.

## 4. 6-Hour Admin Decision Redo / Undo Window

Campus Administrators have a **6-hour reversible grace window** for:
- Teacher registration decisions (`approved` / `rejected`) → Undo & Reopen or switch decision
- Sensitive profile change decisions (`approved` / `rejected` / `changes_requested`) → Undo & Reopen or switch decision
- Teacher account closure decisions (`approved` / `rejected`) → Undo & Reopen or switch decision
- Teacher suspension / archival state changes → Undo & restore previous publication state

Every redo action logs an immutable audit event with timestamp and reason.

## 5. Free-Time Sitting Building (Teacher → Student Visibility)

Teachers select their **Free-Time Sitting Building & Cabin** in `/teacher/profile` (and can also attach buildings/rooms to `office_hour` and `free_period` timetable slots). Students immediately see it on both:
- Faculty directory cards (`/student`, `/directory`)
- Individual teacher profile page (`/teachers/[id]`) under **"Where to Find in Free Time"**
