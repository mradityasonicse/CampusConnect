# CampusConnect database requirements and schema plan

**Status:** Step 5.1 planning artifact; proposed schema only. No database, Supabase project, SQL, migration, connection, or application behavior was created by this document.

## 1. Objectives and technology decisions

Design a normalized relational model for the clean CampusConnect dataset, with a controlled teacher publication workflow, clear identity boundaries, auditable administration, and least-privilege access. Treat this as a proposal to review with the project owners before any Step 5.2 implementation.

- **Database:** Supabase PostgreSQL. Use native `uuid`, `timestamptz`, `text`, `boolean`, `integer`, `jsonb` only for immutable revision snapshots or flexible provider metadata, and standard foreign keys/check constraints. Keep canonical entities relational.
- **Identity:** Supabase Auth owns credentials and authentication. Application records reference `auth.users.id`; never store passwords, password hashes, refresh tokens, or duplicate auth credentials in application tables.
- **Authorization:** Keep application roles in protected database records, not user-editable profile metadata. Enforce data access with PostgreSQL grants and Row Level Security (RLS), plus backend authorization for privileged operations. Frontend visibility is not a security control.
- **API:** The existing service is FastAPI under `/api/v1`; it currently implements only health. The API standards specify future Bearer-token authentication but do not settle database session propagation or direct browser-to-Postgres access.
- **Scope:** One-campus initial launch is owner-approved. Retain campus ownership keys and campus-scoped authorization for integrity/security, but do not add multi-campus membership complexity; expansion requires separate schema approval.
- **Legacy data:** The new teacher dataset starts empty. No Teacher Locator teacher records, IDs, credentials, profiles, API logic, or derived copies are to be imported, migrated, seeded, matched, published, or indexed for AI.

### Modeling conventions

Use UTC `timestamptz` for instants, `date` for dates, and database-generated `gen_random_uuid()` UUIDs for application primary keys unless an auth identity is the key. Set `created_at` and `updated_at` defaults to `now()`; maintain `updated_at` through a trusted database trigger or application transaction. Database enum/check values below are proposed, not yet installed. All user-facing text has explicit length/format validation in the API and relevant DB checks. Avoid hard deletes for decisions, audit records, submissions, and user activity where retention rules require history.

## 2. Entity inventory

| Area | Proposed tables | Delivery |
|---|---|---|
| Identity and authorization | `app_users`, `app_roles`, `user_role_assignments` | Core |
| Campus taxonomy and places | `campuses`, `departments`, `designations`, `subjects`, `buildings`, `rooms` | Core |
| Teacher directory and review | `teacher_profiles`, `teacher_profile_revisions`, `teacher_revision_subjects`, `profile_review_events` | Core |
| User feedback | `teacher_favorites`, `feedback_reports` | Optional; implement only after product and retention policy decisions |
| Administration | `admin_audit_events` | Core before administrative write paths are exposed |
| Notifications | `notifications` | Optional; channel and delivery policy undecided |
| AI | `ai_conversations`, `ai_messages`, `ai_usage_events` | Deferred until AI provider, source, privacy, retention, quotas, and consent are approved |
| Search/analytics | `search_events` | Deferred until privacy, consent, retention, and analytics thresholds are approved |

The core model contains 14 tables (including the teacher subject join and role catalog). Optional tables are fully described below to make data boundaries reviewable; their inclusion does not authorize implementing those features.

## 3. Proposed table definitions

Notation: `PK` primary key; `FK → table.column` foreign key; `NN` not null; `UQ` unique; `DF` default. `Sensitive` labels are **Public**, **Internal**, **Confidential**, or **Restricted**. RLS descriptions are conceptual and require verification against the chosen Supabase roles, grants, views, functions, and transaction model before deployment.

### 3.1 `campuses`

- **Purpose:** Establish tenant/scope boundary and campus directory identity, even if launch is eventually single-campus.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `name text NN`; `slug text NN`; `timezone text NN`; `is_active boolean NN DF true`; `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`.
- **Constraints:** `UQ(slug)`; check trimmed `name`/`slug` nonempty; validate `timezone` against an application-maintained IANA timezone list.
- **Relationships / deletes:** Parent of departments, buildings, app-user memberships (none modeled yet), teacher profiles, and scoped role assignments. `ON DELETE RESTRICT` while referenced; deactivate instead of deleting.
- **Indexes:** Unique index on `slug`; primary-key index.
- **Sensitivity / RLS:** Public campus name and timezone may be read by anon; writes restricted to administrators. Internal configuration otherwise.
- **Permissions:** Anon/authenticated may read active rows; campus administrators may update their authorized campus; global admin may manage. No client inserts/deletes.

### 3.2 `app_users`

- **Purpose:** Application-owned profile and account status linked one-to-one to Supabase Auth.
- **Columns:** `id uuid PK FK → auth.users.id ON DELETE RESTRICT`; `display_name text NN`; `account_status text NN DF 'active'` (`active`, `suspended`, `closed`); `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`; `closed_at timestamptz NULL`; `anonymized_at timestamptz NULL`.
- **Constraints:** Check status set; `closed_at IS NULL` unless status is `closed` (or define explicit transition behavior). Supabase Auth owns credentials. Teacher email verification is required before campus-admin registration review/approval can grant teacher portal access. Never expose Auth email or teacher phone/email publicly; any app-owned administrative contact field requires purpose, restricted access and privacy review. Do not duplicate passwords, provider IDs, or tokens.
- **Relationships / deletes:** One-to-one with `auth.users`; referenced by roles, teacher profiles, favorites, feedback, notifications, AI records, and audits. Auth deletion cascades this shell; dependent rows should cascade only where listed and legally permitted, otherwise preserve pseudonymized audit history per retention policy.
- **Indexes:** PK only unless account status/admin list queries need a partial index.
- **Sensitivity / RLS:** Confidential; `display_name` may be shown on approved public teacher listing only through a reviewed projection. Never expose account status broadly.
- **Permissions:** User may read/update own allowed fields only; cannot set account status. Admin may read necessary fields and suspend via privileged audited workflow. Creation should follow verified Auth signup via trusted trigger/backend, not arbitrary client insertion.

### 3.3 `app_roles`

- **Purpose:** Controlled catalog of application-level roles.
- **Columns:** `role_key text PK`; `description text NN`; `is_assignable boolean NN DF true`; `created_at timestamptz NN DF now()`.
- **Constraints:** Initial launch application roles are `teacher` and `campus_admin`. The `platform_admin` catalog entry, if retained, is unassignable and has no launch permissions; project-owner authority is a separately controlled operator action. A dedicated `reviewer` role and authenticated `student` accounts/roles are DEFERRED future capabilities. The public student portal does not require student authentication. Add future roles only under a separately approved feature/security decision and reviewed catalog change.
- **Relationships / deletes:** Referenced by `user_role_assignments`; `ON DELETE RESTRICT`.
- **Indexes:** PK.
- **Sensitivity / RLS:** Internal; authenticated users need not directly enumerate assignment policy internals.
- **Permissions:** Read-only to trusted authorization helper; writes migration/service-role only. Never permit users to create or edit roles.

### 3.4 `user_role_assignments`

- **Purpose:** Assign trusted roles to application users, optionally within a campus scope.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `user_id uuid NN FK → app_users.id ON DELETE RESTRICT`; `role_key text NN FK → app_roles.role_key ON DELETE RESTRICT`; `campus_id uuid NN FK → campuses.id ON DELETE RESTRICT`; `assigned_by uuid NULL FK → app_users.id ON DELETE RESTRICT`; `grant_authorization_event_id uuid NULL`; `grant_authorization_action text NULL`; `assigned_at timestamptz NN DF now()`; `revoked_at timestamptz NULL`; `revoked_by uuid NULL FK → app_users.id ON DELETE RESTRICT`; `revocation_authorization_event_id uuid NULL`; `revocation_authorization_action text NULL`; `assignment_reason text NN`.
- **Constraints:** Unique active assignment per `(user_id, role_key, campus scope)` using exactly these predicates: campus-scoped uniqueness on `(user_id, role_key, campus_id)` where `revoked_at IS NULL AND campus_id IS NOT NULL`; global uniqueness on `(user_id, role_key)` where `revoked_at IS NULL AND campus_id IS NULL`. Active means all revocation fields are NULL; revoked means the applicable actor/event/action and timestamp fields are complete. Initial scope is one campus. Only `teacher` and `campus_admin` assignments are permitted at launch and require campus scope; `platform_admin` is unassignable with no launch permissions. Campus-admin grant/revoke event FKs bind action, target, campus and role. No user may self-assign or grant/revoke administrator roles. Owner bootstrap and changes remain unavailable until a safe owner operation is established. Dedicated `reviewer` role and authenticated `student` accounts/roles are DEFERRED.
- **Relationships / deletes:** User and campus relationships as above; role deletion restricted. Assignment actor references use `RESTRICT`; do not erase attribution. Revoke rather than delete an assignment.
- **Indexes:** Partial unique `(user_id, role_key, campus_id) WHERE revoked_at IS NULL AND campus_id IS NOT NULL`; partial unique `(user_id, role_key) WHERE revoked_at IS NULL AND campus_id IS NULL`; `(user_id) WHERE revoked_at IS NULL`; `(campus_id, role_key) WHERE revoked_at IS NULL` for authorization checks.
- **Sensitivity / RLS:** Restricted; role grants confer power.
- **Permissions:** Users cannot grant/revoke roles, including themselves. A narrowly granted trusted operation validates actor authority, non-self assignment, target role, campus scope, and records the assignment change and matching `admin_audit_events` row in the same transaction. Role changes are append-only in effect: revoke the old row and create a new assignment rather than rewriting history. Authorization helpers use fixed `search_path`, minimal grants, and avoid recursive RLS.

### 3.5 `departments`

- **Purpose:** Canonical campus academic/administrative departments.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `campus_id uuid NN FK → campuses.id ON DELETE RESTRICT`; `name text NN`; `code text NULL`; `description text NULL`; `is_active boolean NN DF true`; `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`.
- **Constraints:** Unique expression index `(campus_id, lower(btrim(name)))`, unique `(campus_id, code)` when code is non-NULL, and candidate key `(id, campus_id)` for campus-enforcing FKs; nonempty name.
- **Relationships / deletes:** Parent for designations, subjects, and teacher revision affiliation. Delete restricted when referenced; deactivate instead.
- **Indexes:** Unique `(campus_id, lower(btrim(name)))`; partial unique `(campus_id, code) WHERE code IS NOT NULL`; `(campus_id, is_active)` for active catalog.
- **Sensitivity / RLS:** Public catalog data; admin-managed.
- **Permissions:** Active rows readable by anon/authenticated; authorized campus admins manage; teachers cannot define taxonomy.

### 3.6 `designations`

- **Purpose:** Controlled list of academic/staff titles within a campus (e.g., Lecturer, Professor), not free-form role authorization.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `campus_id uuid NN FK → campuses.id ON DELETE RESTRICT`; `name text NN`; `code text NULL`; `is_active boolean NN DF true`; `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`.
- **Constraints:** Unique expression index `(campus_id, lower(btrim(name)))`, `(campus_id, code)` where code non-NULL, and candidate key `(id, campus_id)`; nonempty name.
- **Relationships / deletes:** Referenced by teacher profile revisions; delete restricted while referenced, deactivate otherwise.
- **Indexes:** Unique `(campus_id, lower(btrim(name)))`; partial unique `(campus_id, code) WHERE code IS NOT NULL`; `(campus_id, is_active)`.
- **Sensitivity / RLS:** Public catalog; admin-managed.
- **Permissions:** Read active to anon/authenticated; campus admins manage. Designations never grant application privileges.

### 3.7 `subjects`

- **Purpose:** Canonical subject/specialization catalog.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `campus_id uuid NN FK → campuses.id ON DELETE RESTRICT`; `department_id uuid NULL`; `name text NN`; `code text NULL`; `description text NULL`; `is_active boolean NN DF true`; `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`.
- **Constraints:** Unique expression index `(campus_id, lower(btrim(name)))`, `(campus_id, code)` where code non-NULL, and candidate key `(id, campus_id)`; nonempty name. Enforce optional `(department_id, campus_id) → departments(id, campus_id)` with a composite FK and `ON DELETE RESTRICT`.
- **Relationships / deletes:** Referenced by revision subject join; restricted delete while referenced.
- **Indexes:** Unique `(campus_id, lower(btrim(name)))`; partial unique `(campus_id, code) WHERE code IS NOT NULL`; `(campus_id, department_id, is_active)`.
- **Sensitivity / RLS:** Public catalog; admin-managed.
- **Permissions:** Active rows readable by anon/authenticated; admins manage; no user-created canonical subjects.

### 3.8 `buildings`

- **Purpose:** Campus buildings used for teacher office location.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `campus_id uuid NN FK → campuses.id ON DELETE RESTRICT`; `name text NN`; `code text NULL`; `address text NULL`; `latitude numeric(9,6) NULL`; `longitude numeric(9,6) NULL`; `is_active boolean NN DF true`; `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`.
- **Constraints:** Unique expression index `(campus_id, lower(btrim(name)))`, optional unique `(campus_id, code)`, and candidate key `(id, campus_id)`; coordinate checks latitude `[-90,90]`, longitude `[-180,180]`, and both NULL or both populated.
- **Relationships / deletes:** Parent of rooms; referenced by revision office location. Delete restricted while referenced; deactivate instead.
- **Indexes:** Unique `(campus_id, lower(btrim(name)))`; partial unique `(campus_id, code) WHERE code IS NOT NULL`; `(campus_id, is_active)`.
- **Sensitivity / RLS:** Public location metadata only after institutional review; internal until published.
- **Permissions:** Anonymous/authenticated read active public fields; authorized admins manage.

### 3.9 `rooms`

- **Purpose:** Room-level location, when the institution approves publishing it.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `campus_id uuid NN`; `building_id uuid NN`; `room_code text NN`; `floor_label text NULL`; `public_label text NULL`; `is_active boolean NN DF true`; `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`.
- **Constraints:** Unique `(building_id, room_code)` and candidate key `(id, campus_id)`; enforce `(building_id, campus_id) → buildings(id, campus_id)` with `ON DELETE RESTRICT`; nonempty `room_code`. `campus_id` is repeated to make room/building and room/profile campus agreement enforceable by FK.
- **Relationships / deletes:** Referenced optionally from teacher revisions; delete restricted while referenced.
- **Indexes:** Unique `(building_id, room_code)`; `(building_id, is_active)`.
- **Sensitivity / RLS:** Internal until approved for public release; precise office location may be sensitive for safety.
- **Permissions:** Admin-managed; no public room access until an explicit public-location policy is approved. Public teacher projection should omit room by default.

### 3.10 `teacher_profiles`

- **Purpose:** One teacher workflow anchor per teacher account; keeps publication state separate from the editable revision currently being reviewed.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `user_id uuid NN UQ FK → app_users.id ON DELETE RESTRICT`; `campus_id uuid NN FK → campuses.id ON DELETE RESTRICT`; `publication_state text NN DF 'unpublished'` (`unpublished`, `published`, `suspended`, `archived`); `published_revision_id uuid NULL`; `current_revision_no integer NN DF 0`; `created_at timestamptz NN DF now()`; `updated_at timestamptz NN DF now()`; `suspended_at timestamptz NULL`; `suspension_reason text NULL`.
- **Constraints:** Check publication state; revision number >= 0. `unpublished` requires a NULL published pointer; `published` requires a non-NULL pointer; `suspended` requires `suspended_at` and a reason and retains the pointer if a version was published; retain the last suspension timestamp/reason after reinstatement for audit context, with each event also in the audit log. `archived` is never public. One profile per user; define candidate key `(id, user_id)` for owner-enforcing revision FKs. Pointer target must be an approved revision from this profile; verify with composite FK plus a deferred constraint trigger/trusted transaction because approval state is in another row.
- **Relationships / deletes:** `user_id` is teacher owner; `campus_id` scopes profile; `published_revision_id` points to a revision with `ON DELETE RESTRICT`. Prevent cross-profile pointers with composite FK `(id, published_revision_id) → teacher_profile_revisions(profile_id, id)` and matching unique candidate key `(profile_id, id)`; defer the FK to resolve the creation cycle. The profile/campus pair is a candidate key `(id, campus_id)` referenced by revisions. Account/profile deletion is controlled and audited; prefer deactivate/anonymize.
- **Indexes:** Unique user; unique `(id, campus_id)` candidate key; `(campus_id, publication_state)`; partial `(campus_id, updated_at DESC) WHERE publication_state='published'`; pending review queue is indexed on revision state and submission time, not on publication state.
- **Sensitivity / RLS:** Confidential workflow metadata. Never expose this row directly to anonymous clients; public access is through approved revision projection only.
- **Permissions:** Teacher may create own unpublished anchor and update only through controlled operations; cannot set publication state, pointer or suspension fields. Anon cannot read this table. Sensitive profile-change decisions require an authorized campus administrator for the profile's campus; suspension/archive require authorized admin and audit event.

### 3.11 `teacher_profile_revisions`

- **Purpose:** Versioned profile submissions; a draft is owner-editable, then becomes an immutable snapshot on submission. The currently published revision stays visible until a different revision is approved.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `profile_id uuid NN`; `campus_id uuid NN`; `revision_no integer NN`; `submitted_by uuid NULL FK → app_users.id ON DELETE RESTRICT`; `submitted_at timestamptz NULL`; `review_status text NN DF 'draft'` (`draft`, `pending_review`, `changes_requested`, `rejected`, `approved`); `supersedes_revision_id uuid NULL`; `full_name text NN`; `public_email text NULL`; `public_phone text NULL`; `biography text NULL`; `office_room_id uuid NULL`; `department_id uuid NULL`; `designation_id uuid NULL`; `created_at timestamptz NN DF now()`.
- **Constraints:** Unique `(profile_id, revision_no)`, candidate keys `(profile_id, id)` and `(id, campus_id)`; `revision_no > 0`; text length checks and email/phone format validation at API boundary; nonempty full_name; drafts require `submitted_by` and `submitted_at` NULL; non-draft states require both non-NULL and `(profile_id, submitted_by) → teacher_profiles(id, user_id)` ensures the submitter is the profile owner. At most one active revision in `draft` or `pending_review` per profile. Enforce `(profile_id, campus_id) → teacher_profiles(id, campus_id)`. Enforce `(department_id, campus_id) → departments(id, campus_id)`, `(designation_id, campus_id) → designations(id, campus_id)`, and `(office_room_id, campus_id) → rooms(id, campus_id)` with `ON DELETE RESTRICT`. Same-campus consistency is database-enforced, not left to a service-only check.
- **Relationships / deletes:** Parent of revision subjects and review events; referenced by published pointer. Add nullable self-FK `(profile_id, supersedes_revision_id) → teacher_profile_revisions(profile_id, id)` with `ON DELETE RESTRICT` to record resubmission lineage without crossing profiles. All history references restrict deletes. Do not cascade revisions or published history.
- **Indexes:** Unique `(profile_id, revision_no)`; unique candidate `(profile_id,id)` and `(id,campus_id)`; partial unique `(profile_id) WHERE review_status IN ('draft','pending_review')`; partial `(submitted_at, profile_id) WHERE review_status='pending_review'` for campus-admin decision queues; `(profile_id, created_at DESC)`.
- **Sensitivity / RLS:** Confidential, including personal contact data. Public fields are exposed only from the approved published revision through explicit projection.
- **Permissions:** Teacher reads own revisions and edits only own `draft`; submitted rows cannot be edited or deleted by any client. A trusted submit operation validates owner and campus, then atomically changes `draft` to `pending_review`, stamps submission, and locks the revision and subject rows. A rejected/changes-requested revision is immutable; resubmission creates a new draft linked through `supersedes_revision_id`. Campus administrators read and decide pending rows only for their authorized campus. No separate reviewer role, assignment, or account is required at launch. Anon sees no workflow rows directly.

### 3.12 `teacher_revision_subjects`

- **Purpose:** Normalized many-to-many relationship between revision snapshots and canonical subjects; historical subject selections remain stable for each revision.
- **Columns:** `revision_id uuid NN`; `campus_id uuid NN`; `subject_id uuid NN`; `is_primary boolean NN DF false`; `created_at timestamptz NN DF now()`; composite `PK(revision_id, subject_id)`.
- **Constraints:** FK `(revision_id, campus_id) → teacher_profile_revisions(id, campus_id)` and `(subject_id, campus_id) → subjects(id, campus_id)`, both `ON DELETE RESTRICT`; unique primary subject per revision using partial unique `(revision_id) WHERE is_primary`; impose a modest subject-count limit per revision in a trusted constraint trigger/transaction (e.g., 20; confirm with owner). `campus_id` is repeated to make the campus match declarative.
- **Relationships / deletes:** Join table; deletes restricted by history. Remove subject from a new draft by deleting its join row before submission; never mutate submitted revision associations.
- **Indexes:** PK supports revision-to-subject; reverse `(subject_id, revision_id)` for subject searches.
- **Sensitivity / RLS:** Public only when associated revision is currently published and profile approved; otherwise confidential.
- **Permissions:** Owner can manage associations only while the parent revision is own draft; submission locks rows against insert/update/delete. Campus administrators can read associations for pending submissions only within their authorized campus; anon reads through approved projection only.

### 3.13 `profile_review_events`

- **Purpose:** Append-only revision review decisions, including the identity of the campus administrator who made the decision, timestamp, outcome, teacher-visible feedback (`teacher_message`), and confidential internal decision context (`internal_notes`). The actor identity is audit attribution, not a separate reviewer role/account requirement. Profile suspension, reinstatement, and archival are administrative actions recorded in `admin_audit_events`, not revision review decisions.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `profile_id uuid NN`; `revision_id uuid NN`; `reviewer_user_id uuid NN FK → app_users.id ON DELETE RESTRICT`; `decision text NN` (`approved`, `rejected`, `changes_requested`); `teacher_message text NULL`; `internal_notes text NULL`; `reviewed_at timestamptz NN DF now()`; `correlation_id uuid NULL`.
- **Constraints:** Unique `(revision_id)` so each submitted revision receives at most one terminal review decision; FK `(profile_id, revision_id) → teacher_profile_revisions(profile_id, id)` with `ON DELETE RESTRICT`; `teacher_message` must contain 1–2,000 non-whitespace characters for `rejected` and `changes_requested`, and is optional (NULL or nonblank, at most 2,000 characters) for `approved`; `internal_notes` is optional for every decision and, when present, must be nonblank and at most 4,000 characters. The decision actor must differ from the profile owner and hold an active campus-administrator role for the profile's campus at decision time. A platform admin must also hold explicit active campus-admin authority for that campus to decide a profile. No separate reviewer role or reviewer assignment is required. Decisions must match valid transitions. Append-only enforced by table grants and a trigger that rejects UPDATE/DELETE; insertion and state transition occur only in a trusted transaction.
- **Relationships / deletes:** References profile/revision/reviewer; all `RESTRICT` so an event remains attributable.
- **Indexes:** Unique `(revision_id)`; `(profile_id, reviewed_at DESC)`; `(reviewer_user_id, reviewed_at DESC)` for decision-actor history.
- **Sensitivity / RLS:** `teacher_message` is Confidential; `internal_notes` is Restricted. RLS limits teacher rows to their own profile and authorized campus-administrator rows to that administrator's campus. Apply column-level SELECT privileges or a sanitized view/RPC so teachers can select `teacher_message` but cannot select `internal_notes`.
- **Permissions:** Only an authorized trusted operation inserts events after validating decision actor != teacher, active campus-admin authority for the profile's campus, pending revision, and valid decision. A teacher-facing review-history API may return `teacher_message` only to the profile owner. Public directory projections must exclude both fields. `internal_notes` must never be selected, serialized, logged, or returned by teacher-facing APIs; it is readable only by authorized campus administrators within scope. Enforce the separation with column-level SELECT grants or a sanitized view/RPC as well as row RLS. No client may update/delete; no anon access.

### 3.14 `teacher_favorites` (optional)

- **Purpose:** Let authenticated users bookmark an approved teacher.
- **Columns:** `user_id uuid NN FK → app_users.id ON DELETE CASCADE`; `teacher_profile_id uuid NN FK → teacher_profiles.id ON DELETE CASCADE`; `created_at timestamptz NN DF now()`; composite `PK(user_id, teacher_profile_id)`.
- **Constraints:** Unique pair via PK; endpoint/function must reject favorites for unpublished, suspended, or nonapproved profiles.
- **Relationships / deletes:** User and teacher profile; cascade on account/profile deletion, subject to retention policy.
- **Indexes:** PK supports list-by-user; `(teacher_profile_id, user_id)` only if aggregate counts/cleanup are needed.
- **Sensitivity / RLS:** Confidential behavioral data.
- **Permissions:** Authenticated owner reads/adds/removes own; no public list or counts by default; admin access only for support/legal basis.

### 3.15 `feedback_reports` (optional)

- **Purpose:** Capture correction reports or service feedback about a teacher listing without directly mutating it.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `reporter_user_id uuid NULL FK → app_users.id ON DELETE SET NULL`; `teacher_profile_id uuid NULL FK → teacher_profiles.id ON DELETE SET NULL`; `category text NN`; `message text NN`; `report_status text NN DF 'open'` (`open`, `triaged`, `resolved`, `dismissed`); `assigned_to uuid NULL FK → app_users.id ON DELETE SET NULL`; `created_at timestamptz NN DF now()`; `resolved_at timestamptz NULL`.
- **Constraints:** Category allowlist; message length bounds; `resolved_at` required for resolved/dismissed; rate-limit at API. Avoid anonymous free-form abuse; reporter optional only if an approved public reporting channel exists.
- **Relationships / deletes:** References reporter, teacher, and handler; `SET NULL` preserves report after account/profile removal.
- **Indexes:** `(report_status, created_at)`; `(teacher_profile_id, created_at DESC)`; `(reporter_user_id, created_at DESC)` where reporter is not NULL.
- **Sensitivity / RLS:** Restricted; user reports may contain personal or allegation data.
- **Permissions:** OPEN/DEFERRED pending product and abuse-policy approval. Do not assume a separate reviewer role or reviewer assignment. Any future processing authority, submission access, moderation, and campus scope require explicit approval before implementation.

### 3.16 `admin_audit_events`

- **Purpose:** Append-only accountability trail for role grants, profile review/suspension, taxonomy edits, and other privileged changes.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `actor_user_id uuid NULL FK → app_users.id ON DELETE SET NULL`; `campus_id uuid NULL FK → campuses.id ON DELETE SET NULL`; `action text NN`; `entity_type text NN`; `entity_id uuid NULL`; `occurred_at timestamptz NN DF now()`; `request_id uuid NULL`; `before_data jsonb NULL`; `after_data jsonb NULL`; `reason text NULL`.
- **Constraints:** Check action/entity type against controlled vocabularies where practical; privileged role grant/revoke events require a non-NULL actor at insertion and must reference the changed assignment in `entity_type`/`entity_id`; prohibit credentials/tokens/secrets and minimize personal data in JSON snapshots; insertion only through trusted code. No update/delete by application roles. `entity_id` intentionally polymorphic and not an FK; event-specific FK exists in domain records.
- **Relationships / deletes:** Actor/campus nullable to preserve audit event on deletion; no cascade from the changed entity.
- **Indexes:** `(occurred_at DESC)`; `(actor_user_id, occurred_at DESC)`; `(entity_type, entity_id, occurred_at DESC)`; `(campus_id, occurred_at DESC)`.
- **Sensitivity / RLS:** Restricted; audit data may be highly sensitive. Retention, redaction, and export controls required.
- **Permissions:** No anon/user access. Auditors/platform admins read authorized records; trusted backend writes; never expose service key to clients.

### 3.17 `notifications` (optional)

- **Purpose:** In-app notifications for review outcomes and administrative messages; delivery channel integrations are outside this schema plan.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `recipient_user_id uuid NN FK → app_users.id ON DELETE CASCADE`; `notification_type text NN`; `title text NN`; `body text NN`; `resource_type text NULL`; `resource_id uuid NULL`; `created_at timestamptz NN DF now()`; `read_at timestamptz NULL`; `expires_at timestamptz NULL`.
- **Constraints:** Type allowlist; length bounds; `expires_at > created_at` when set. Do not place secrets or sensitive rejection detail in notification text; link to authorized resource.
- **Relationships / deletes:** Recipient cascade; resource reference polymorphic and no FK, with authorization checked on retrieval.
- **Indexes:** `(recipient_user_id, created_at DESC)`; partial `(recipient_user_id, created_at DESC) WHERE read_at IS NULL`; optional expiry cleanup index.
- **Sensitivity / RLS:** Confidential.
- **Permissions:** Recipient reads and marks own notifications read; trusted backend inserts/deletes; no other user's access.

### 3.18 `ai_conversations` (deferred)

- **Purpose:** Container for opt-in Campus Assistant or Smart Search conversation, only after AI approvals.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `user_id uuid NULL FK → app_users.id ON DELETE SET NULL`; `feature_key text NN`; `campus_id uuid NULL FK → campuses.id ON DELETE SET NULL`; `conversation_status text NN DF 'active'`; `created_at timestamptz NN DF now()`; `ended_at timestamptz NULL`; `retention_expires_at timestamptz NULL`.
- **Constraints:** Feature/status allowlists; `ended_at >= created_at`; anonymous conversations must use separately approved abuse controls and no identifying payload.
- **Relationships / deletes:** Parent to messages/usage events; user/campus nulled on deletion.
- **Indexes:** `(user_id, created_at DESC)` where user set; `(feature_key, created_at DESC)` only for approved aggregate operations; expiry index if retention jobs are approved.
- **Sensitivity / RLS:** Restricted; conversations can contain sensitive personal information.
- **Permissions:** Owner access only if chat history is explicitly enabled; otherwise transient/no-history processing. Service role backend only for processing. Never expose provider credentials. No training reuse by default.

### 3.19 `ai_messages` (deferred)

- **Purpose:** Ordered conversation messages and grounded-source references.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `conversation_id uuid NN FK → ai_conversations.id ON DELETE CASCADE`; `sequence_no integer NN`; `speaker text NN` (`user`, `assistant`, `system`); `content text NN`; `source_refs jsonb NULL`; `provider_metadata jsonb NULL`; `created_at timestamptz NN DF now()`.
- **Constraints:** Unique `(conversation_id, sequence_no)`; sequence > 0; bounded content; allowlist source reference structure; never store hidden prompts or provider secrets unless separately reviewed.
- **Relationships / deletes:** Conversation cascade, subject to retention/erase policy.
- **Indexes:** Unique conversation/sequence; `(conversation_id, created_at)`.
- **Sensitivity / RLS:** Restricted. Potentially sensitive user messages; source refs must point only to approved public/authorized corpus.
- **Permissions:** Same as conversation owner policy; no public/other-user access; trusted backend inserts assistant/system messages.

### 3.20 `ai_usage_events` (deferred)

- **Purpose:** Quota, cost, latency, and safety monitoring without storing message content.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `user_id uuid NULL FK → app_users.id ON DELETE SET NULL`; `conversation_id uuid NULL FK → ai_conversations.id ON DELETE SET NULL`; `feature_key text NN`; `provider_key text NN`; `model_key text NULL`; `input_tokens integer NULL`; `output_tokens integer NULL`; `duration_ms integer NULL`; `outcome text NN`; `occurred_at timestamptz NN DF now()`.
- **Constraints:** Nonnegative counts/duration; outcome allowlist; provider/model keys are non-secret identifiers; no prompts, responses, or credential fields.
- **Relationships / deletes:** Optional user/conversation refs set NULL to preserve aggregates.
- **Indexes:** `(occurred_at DESC)`; `(user_id, occurred_at DESC)` where present; `(feature_key, occurred_at DESC)` for quota windows.
- **Sensitivity / RLS:** Restricted operational telemetry; pseudonymous user linkage.
- **Permissions:** Backend insert only; restricted operations/admin aggregate reads; users cannot alter usage.

### 3.21 `search_events` (deferred)

- **Purpose:** Measure search quality/usage only if approved; do not persist raw query text by default.
- **Columns:** `id uuid PK DF gen_random_uuid()`; `user_id uuid NULL FK → app_users.id ON DELETE SET NULL`; `campus_id uuid NULL FK → campuses.id ON DELETE SET NULL`; `query_fingerprint text NULL`; `filter_summary jsonb NULL`; `result_count integer NN`; `selected_profile_id uuid NULL FK → teacher_profiles.id ON DELETE SET NULL`; `occurred_at timestamptz NN DF now()`.
- **Constraints:** Nonnegative `result_count`; `filter_summary` allowlisted and must exclude direct identifiers; query fingerprint must be keyed/rotatable or omitted if reidentification risk is unacceptable. No raw free-text query unless explicitly approved with purpose and retention.
- **Relationships / deletes:** Optional user/campus/selection references set NULL.
- **Indexes:** `(occurred_at DESC)`; `(campus_id, occurred_at DESC)`; optional profile selection index only for approved measurement.
- **Sensitivity / RLS:** Restricted/pseudonymous behavioral telemetry.
- **Permissions:** Backend insert only; aggregate access for approved analytics roles; no row-level user query access. Retention and aggregation required.

## 4. Relationships and key integrity

- `auth.users 1—0..1 app_users 1—0..1 teacher_profiles` (one teacher profile per account; not every user is a teacher).
- `app_users 1—many user_role_assignments`; each assignment names one controlled `app_roles` value and may be campus-scoped.
- `campuses 1—many departments/designations/subjects/buildings/rooms/teacher_profiles`; composite candidate keys and foreign keys enforce same-campus references.
- `teacher_profiles 1—many teacher_profile_revisions`; publication state is independent of revision review state. At most one combined active revision (`draft` OR `pending_review`) may exist per profile; a draft becomes pending on submission, and no separate editable draft may coexist with it. The profile may continue pointing at its last approved public revision while that single pending revision is reviewed.
- `teacher_profile_revisions many—many subjects` through immutable `teacher_revision_subjects`.
- `teacher_profile_revisions 1—0..1 profile_review_events`; each submitted revision receives at most one terminal decision event, enforced by `UNIQUE(revision_id)`. Each event belongs to exactly one revision and records the deciding campus administrator and decision time. The actor field is audit attribution, not a separate role or assignment.
- Locations: `buildings 1—many rooms`; teacher revision may reference one approved room.
- User activity/optional features reference `app_users` and profiles with delete behavior chosen to preserve privacy and/or audit requirements.

Use `ON DELETE RESTRICT` for canonical taxonomy and revision history so referenced public/decision data cannot disappear accidentally. Use `CASCADE` only for owned ephemeral data (e.g., favorites, notifications, messages when retention rules permit). Use `SET NULL` only where preserving audit/analytics rows after account deletion is approved; actor attribution on role assignments and review events is restricted. Prefer account closure, record deactivation, and approved anonymization over hard deletes. Enforce campus consistency with composite candidate keys and FKs: `(id,campus_id)` on departments, designations, subjects, buildings, rooms, profiles, and revisions; `rooms(building_id,campus_id)` references its building; revisions reference profile, department, designation, and room with matching campus; subject joins carry `campus_id` and reference both revision and subject at that campus. Cross-campus rows are therefore rejected by PostgreSQL constraints, not just service validation.

## 5. Teacher approval lifecycle

### States and transitions

`teacher_profiles.publication_state` and `teacher_profile_revisions.review_status` are independent axes. Review of a new version never changes the visibility of the currently published version.

**Profile publication/suspension state** (`teacher_profiles.publication_state`):

| Current state | Action | Next state | Effect |
|---|---|---|---|
| no profile | Teacher starts profile | `unpublished` | Create anchor and owner-editable draft revision |
| `unpublished` | First revision approved | `published` | Set published pointer to approved revision |
| `published` | Teacher submits new revision | `published` | Keep existing pointer and public version; new revision enters pending review |
| `published` | New revision approved | `published` | Atomically move pointer to new approved revision; old approved revision remains immutable history |
| `unpublished` or `published` | Admin suspends | `suspended` | Suppress public output immediately; retain previous pointer/history; require reason and audit |
| `suspended` | Admin reinstates | `published` if a still-valid approved pointer exists, otherwise `unpublished` | Restore only a previously approved revision; reinstatement is audited |
| `unpublished`, `published`, or `suspended` | Admin archives | `archived` | Permanently suppress public output; preserve revisions and decisions |

**Revision review state** (`teacher_profile_revisions.review_status`): `draft` → `pending_review` → exactly one of `approved`, `rejected`, or `changes_requested`. At most one combined active revision may exist per profile: a row in `draft` OR a row in `pending_review`, never both. A draft becomes pending on submission, and no separate editable draft may coexist with a pending revision. `approved`, `rejected`, and `changes_requested` are terminal for that revision; submitted content and subject links never return to editable draft. A teacher resubmitting after rejection or changes requested creates a new draft with a higher `revision_no` and `supersedes_revision_id` pointing to that prior reviewed revision. `changes_requested` means a correctable submission with reviewer guidance; `rejected` means that submission is declined. Neither mutates the submitted revision. An unsubmitted draft may be deleted only if it has no references; otherwise keep it as a draft and continue editing rather than silently replacing it. Once an approved revision is no longer the profile pointer, it remains `approved` historical content; it is no longer current/public. Do not change its review state to imply it was never approved.

| Current revision state | Actor/action | Next revision state | Profile/publication effect |
|---|---|---|---|
| `draft` | Owner submits | `pending_review` | Publication state and pointer unchanged; lock revision and subject rows |
| `pending_review` | Authorized campus administrator approves | `approved` | Set pointer to this revision; set profile `publication_state='published'`; old approved revision remains immutable history |
| `pending_review` | Authorized campus administrator rejects | `rejected` | Keep profile publication state and pointer unchanged; require teacher-visible `teacher_message` |
| `pending_review` | Authorized campus administrator requests changes | `changes_requested` | Keep profile publication state and pointer unchanged; require teacher-visible `teacher_message` with requested corrections |
| `rejected` or `changes_requested` | Owner starts a resubmission | Existing revision unchanged; create new `draft` | Set new revision's `supersedes_revision_id`; profile publication state and pointer unchanged |
| `approved` | Later revision is approved | Existing revision remains `approved` | It is no longer current because the profile pointer moved; preserve its snapshot and review event |

Every transition runs through a trusted transaction that locks the profile/revision, checks expected states, ownership, campus, actor authority and no-self-approval, appends the event, and updates review/publication state and pointer atomically. A revision can become `approved` only through an authorized campus-scoped campus-administrator decision; `published_revision_id` may point only to a same-profile approved revision. Teacher submission cannot set profile publication state or published pointer. Suspension, reinstatement, and archive transitions append an admin audit event in the same transaction. A suspended or archived profile is never public even with an approved pointer. Rejection and changes-request decisions require `teacher_message`; `internal_notes` remain restricted and are never returned in teacher-facing responses. No separate reviewer role, assignment, or account is required for these duties.

**Public visibility condition:** a directory row is visible only when `teacher_profiles.publication_state='published'`, the campus is active, the teacher account is active, and `published_revision_id` references an `approved` revision belonging to that profile and campus. Visibility is resolved from the pointer, not from whether any revision is approved or pending. Thus a pending edit leaves the existing approved profile visible; first submission remains hidden until its first approval; suspension/archive hides it immediately.

## 6. Authentication, roles, and authorization

Supabase Auth owns login, password resets, MFA/session management, and identity provider credentials. `app_users.id` is the exact UUID from `auth.users.id`, protected by FK; do not copy passwords, hashes, access/refresh tokens, or auth secrets. Do not treat client-writable `user_metadata` as an authorization source. `app_metadata` may be a cache only if kept synchronized and never the only database policy check; database role assignments are authoritative.

Initial access categories are public visitor, teacher applicant, approved teacher, and campus administrator. Initial application roles are `teacher`, `campus_admin`, and `platform_admin`; a dedicated `reviewer` role and authenticated student accounts/roles are DEFERRED. The student portal is public without login, registration, or verification. Campus administrators approve teacher registration and sensitive profile changes only within their campus. No user—including a platform administrator—may self-assign or self-grant a role. Trusted grant/revoke operations verify actor authority and scope, verify teacher eligibility, and audit changes atomically. Preserve future extensibility: any added role requires a separately approved feature/security decision; do not infer one from public portal access.

## 7. Conceptual RLS policy matrix

Enable RLS on every exposed table in Supabase `public` schema and grant only necessary operations. No policy should be written as “authenticated can read/write all.” The following is an access design, not executable SQL:

| Data | Public visitor | Teacher applicant | Approved teacher | Campus administrator |
|---|---|---|---|---|
| Active campus/catalog (approved departments, designations, subjects, buildings) | Read approved public fields | Read approved public fields | Same | Scoped management by authorized campus admin |
| `app_users` | None | Own safe profile fields only | Own safe fields | Minimum necessary, audited |
| Role catalog/assignments | None | No assignment visibility or mutation | No assignment mutation | Authorization helper reads; platform admin grants/revokes through trusted path |
| Teacher profile state/revisions | None | No direct table access | Own profile and own draft revisions; submitted revisions read-only | Pending revisions in assigned campus; decisions via trusted operation; history restricted |
| Public teacher directory | Read only approved published projection | Same | Same public projection plus own private revisions | Scoped review/admin data |
| Review events | None | None | Own event and `teacher_message` only | Campus-scoped campus admins may read `teacher_message` and `internal_notes`; append-only |
| Favorites | None | Own rows only | Own rows only | No routine access |
| Feedback reports | None unless specifically approved reporting endpoint | Own status, no broad browsing | Same | Campus-scoped campus admins |
| Audit events | None | None | None | Restricted audit read; trusted insert only |
| Notifications | None | Own rows only | Own rows only | Trusted inserts; scoped operational access |
| AI conversations/messages/usage | None | None; AI features are DEFERRED | None; AI features are DEFERRED | None at initial launch; future AI requires cost analysis and explicit approval |
| Search events | None | No raw event access | No raw event access | Aggregates only under approved analytics policy |

### Enforcement notes

- Public student portal and teacher-directory reads require no login, registration, or verification. Expose only a narrowly defined approved-teacher view/RPC that selects an explicitly allowlisted set of public fields and joins the current approved revision, published profile, active account/campus and approved subject names. Exclude teacher phone/email, account details, drafts, pending/rejected revisions, review notes, and audit records. Prefer `security_invoker` views where supported; otherwise review view owner privileges and explicitly reproduce authorization checks. Do not grant anon direct application-table SELECT or assume the projection alone is safe without testing grants/RLS behavior.
- Teacher registration may be submitted by anyone; verify the teacher's email and require one campus-administrator approval before granting approved-teacher portal permissions. After that one-time registration gate, teachers may manage and publish profiles without a second routine whole-profile publication approval.
- Full Name and Educational Qualifications (degrees, academic qualifications, certifications) require approval on change. Keep the prior approved public values visible while either field is pending; rejection leaves those values unchanged. Other approved non-sensitive fields, including designation, department, employment information, subjects taught, biography, photograph, and teaching interests, publish directly. Unclassified fields remain OPEN; do not infer classification.
- A row is public only if profile `publication_state='published'`, its `published_revision_id` points to an approved revision for that same profile/campus, and campus/teacher are active. A pending or rejected new revision does not unpublish the old approved pointer. `suspended`, `unpublished`, and `archived` are never public.
- Campus consistency is enforced with composite FKs, not merely RLS predicates: profile/revision share campus; revision department/designation/room and each revision-subject join share the profile campus; room and building share campus; subject and optional department share campus. Cross-campus changes fail database constraints even when submitted through a privileged connection.
- Authenticated users can read/write their own rows by checking `auth.uid()` against the stored auth-linked user ID. Prevent changing owner IDs through `WITH CHECK` semantics/trusted operations.
- Sensitive profile-change decisions must verify an active campus-scoped campus-admin assignment matching the target profile campus using a hardened helper (fixed `search_path`, minimal grants, no user-controlled dynamic SQL); also assert the campus-admin actor differs from the teacher/profile owner. A separate reviewer role is DEFERRED and platform-admin role alone is not sufficient for profile review. Do not create recursive policy lookups over `user_role_assignments` without a reviewed helper design.
- Grant/revoke of privileged roles is unavailable to clients, including self-service writes. Trusted role functions forbid target=actor and append an audit event in the same transaction; table grants/triggers prevent bypass with direct REST or SQL client access.
- Database triggers/privileges enforce revision editability: UPDATE/DELETE to a revision and INSERT/UPDATE/DELETE to its subject join rows are allowed only while the parent is an owner-owned draft. The submission operation atomically changes state to `pending_review`; thereafter only trusted review transitions may update the review-state field, and submitted content/subjects remain immutable. `profile_review_events` denies UPDATE/DELETE through both grants and an always-reject trigger. `ON DELETE RESTRICT` and the published pointer FK preserve approved history. Role grant/revoke and profile suspension/archive operations must write their audit event in the same transaction; database privileges/triggers prevent direct-client bypass.
- Supabase Auth owns credentials; FastAPI verifies Supabase JWTs and manages application authorization. Use a dedicated least-privilege application role with `BYPASSRLS` disabled; service-role credentials remain backend-only. Direct public application-table Supabase Data API access is disabled initially. FastAPI-to-PostgreSQL identity propagation must be transaction-local and non-forgeable, with connection-pool isolation; the exact mechanism and threat model remain subject to technical security review. A custom PostgreSQL setting alone is not proof of identity.
- Enable and test PostgreSQL RLS and least-privilege grants before application access. Public directory projections are the narrow anonymous read exception; they do not imply public base-table access. Rate limiting and abuse protection are required for public access; thresholds/implementation remain OPEN.
- Enforce RLS and table grants together. Test public visitor, teacher applicant, approved teacher, campus-admin, and platform-admin paths; test deferred authenticated student roles and separate reviewer role/assignment are absent/unassignable initially. Include cross-campus IDs, direct REST requests, status forgery, suspended profiles, no-self-approval, and guessed UUIDs before release.

## 8. Indexing and query recommendations

Primary keys and unique constraints create their own indexes. Add only indexes serving known access patterns:

1. Teacher discovery: published public rows filtered by `campus_id` and ordered by approved name; use a reviewed index over `(campus_id, publication_state, updated_at DESC)` and the published-revision key. PostgreSQL partial indexes cannot encode cross-table approval state; do not claim a profile-only index guarantees the approved join.
2. Pending reviewer queue: partial index on revisions `(submitted_at, profile_id) WHERE review_status='pending_review'`; join through profile/campus and the active campus role. Confirm with `EXPLAIN (ANALYZE, BUFFERS)` using representative data after implementation.
3. Subject filtering: `teacher_revision_subjects(subject_id, revision_id)` and unique `(revision_id, subject_id)`.
4. Role checks: partial indexes for active user assignments and `(campus_id, role_key)`.
5. Favorites/reports/notifications: owner/status/time indexes described per table; no global scans for user dashboards.
6. Catalog-name uniqueness uses the proposed `(campus_id, lower(btrim(name)))` expression indexes. Confirm locale/collation expectations before implementation; use the same expression for equality lookup. Do not also add `citext` or a duplicate normalization column/index without a demonstrated need.
7. Full-text teacher search: start with PostgreSQL text search over approved name, biography, subject, department, designation; use a generated `tsvector` or indexed projection only after language/stemming and search requirements are chosen. Do not add vector search or external search infrastructure at this scale without measured need.
8. Avoid indexing every column, low-selectivity status fields alone, JSONB fields without a proven query, or personal contact fields that are not searched.

## 9. Sensitive data classification and retention

- **Public (only after approval):** teacher name, approved biography, department/designation, approved subject list, and only campus/location/contact details explicitly cleared for release.
- **Internal:** taxonomy administration, operational configuration, non-sensitive service metadata.
- **Confidential:** account display name/status, unpublished profile revisions, favorites, notifications, identifiable usage records, contact details not approved for publication.
- **Restricted:** role assignments, reviewer decisions and internal notes, correction reports, audit trails, AI conversation content, provider telemetry tied to users.

Collect only needed fields. Define purpose, access, retention period, deletion/anonymization, export, backup retention, consent, and breach handling for every confidential/restricted dataset before implementation. Do not store student records, sensitive identifiers, identity documents, private instructor contact data, or AI message content without explicit owner/privacy approval. Keep secrets and authentication credentials out of all application tables.

## 10. Scale and performance for approximately 1,000 daily users

This is a modest workload for PostgreSQL. Start with normalized tables, targeted B-tree indexes, pooled connections, bounded API page sizes (the existing API standard caps `page_size` at 100), and cursor pagination for high-churn queues if offset pagination becomes expensive. Select only required columns and use explicit approved projections. Avoid N+1 API reads by joining/aggregating subjects and taxonomy in a bounded query. Cache only public active directory/catalog data with clear invalidation on approval/suspension. Paginate audit, reports, notifications, and search results; set statement and request timeouts. Monitor connection count, p95 query latency, slow queries, cache hit ratio, RLS cost, table growth, and backup/restore success. Begin without partitioning, read replicas, event streaming, or a search cluster; add only when real workload metrics justify them. Establish rate limits for search, reports, and AI separately from database capacity.

## 11. Deferred features

Favorites, correction reports, notifications, and search analytics are deferred and require product/privacy/retention decisions first. Paid AI services and AI infrastructure/database objects are deferred from initial launch; any future AI requires documented cost analysis and explicit owner approval. Analytics should default to aggregate/minimized data with no raw query text. Timetables, courses, enrollments, announcements, student records, and multi-campus user memberships are not included. Do not create speculative tables for these now.

## 12. Assumptions and unresolved owner questions

### Working assumptions for this proposal

1. Supabase PostgreSQL and Supabase Auth remain the intended database/identity stack as stated by README and root `.env.example` variable names.
2. Teacher publication requires identity/eligibility verification and a separate Admin approval before public visibility, consistent with README.
3. A teacher account has at most one teacher profile, with a history of immutable submitted revisions.
4. Campus-scoped taxonomy and permissions are included to avoid a later tenant redesign; number of campuses is not established.
5. Public directory fields are opt-in/approved projections; private contact data and room-level location are not public by default.
6. The API/backend is the only intended privileged write path unless owners explicitly approve safe direct-client operations.

### Decisions needed before schema implementation

- One-campus initial launch is approved; future multi-campus expansion requires a separate schema decision. Who owns campus creation/deactivation?
- Anyone may submit teacher registration; verified email plus one campus-admin approval is required before teacher portal access. What happens to a teacher profile when Auth is disabled/deleted?
- Are initial roles composable? Who can appoint/revoke campus administrators? What is the campus scope and separation-of-duties rule? Campus administrators are the approved decision actors; no separate reviewer role or assignment is required initially.
- What exact fields are required for teacher profiles, public contact, biography, office/location, accessibility, language, and subjects? Full Name and Educational Qualifications require approval when changed; approved non-sensitive fields publish directly. What are rules for unclassified fields and field-level privacy/consent? Phone/email are never public.
- May a teacher continue editing an approved profile while the approved version stays public? Is `changes_requested` distinct from rejection? Can a rejected profile be resubmitted, and how many drafts may exist?
- Campus administrators approve registration and sensitive-field changes within their campus; teachers cannot approve themselves. Who may suspend/reinstate? What information is shown to a teacher after rejection?
- What are retention, correction, deletion, anonymization, and appeal policies for revisions, decisions, feedback, audit records, notifications, and Auth deletion?
- What is the authoritative department/designation/subject/building/room catalog and its source/owner? Can subjects span departments or campuses?
- Is any anonymous feedback/reporting allowed? What moderation, rate limiting, and abuse handling are required?
- Should favorites or notifications exist, and which delivery channels are allowed?
- Are AI conversations retained at all? Which source corpus, provider, consent, region, quota, privacy controls, and training restrictions apply?
- What analytics consent, aggregation thresholds, retention, and raw-query policy apply?
- The high-level security architecture is approved: Supabase Auth, FastAPI JWT verification/authorization, PostgreSQL RLS, least-privilege non-BYPASSRLS application role, backend-only service role, no direct public application-table Data API, transaction-local verified identity and connection-pool isolation. What exact propagation mechanism and threat model satisfy these requirements? Public directory uses a narrow anonymous projection; detailed rate limits remain open.
- What are availability, backup/recovery, hosting-region, data residency, and operational audit requirements?

Until these decisions are approved, use least privilege and keep uncertain access closed.

## 13. Repository findings and documentation conflicts

Reviewed `README.md`, `backend/docs/api-standards.md`, backend settings/application/router/health endpoint, tracked files, `.env.example` variable names, `database/`, `docs/`, `frontend/`, and Git status.

- README describes Supabase PostgreSQL, Supabase Auth, RLS, a FastAPI backend, planned AI, and a clean dataset; this plan is consistent with those goals. README confirms the prohibition on legacy Teacher Locator data reuse.
- API standards confirm `/api/v1`, snake_case JSON, shared pagination capped at 100, and planned Bearer auth; they explicitly say authentication and teacher/department/search/admin/AI/analytics endpoints do not currently exist. Current code implements health only. No API/database behavior was inferred as implemented.
- Root `.env.example` lists `SUPABASE_URL`, `SUPABASE_JWKS_URL`, and `SUPABASE_DATABASE_URL` as unconfigured backend variables “when the corresponding access strategy is approved”; this supports the stated undecided connection/session/RLS strategy. `backend/.env.example` contains only API/logging/CORS settings. No secret values were read or included.
- `database/` contains an empty `migrations/` directory; `docs/` and `frontend/` contain no files. `backend/docs/` contains only API standards. No other tracked architecture/schema/requirements document exists in this checkout.
- README says to consult `../../documentation/owner_decisions_required.md` and a Phase 2 readiness checklist, but the referenced decision file is outside this repository-relative tree and no corresponding checklist was found in `docs/` or the tracked file list. Treat this as a broken/unavailable documentation reference; retrieve the authoritative owner decisions before implementation.
- README calls the folders placeholders and says no dependencies are installed. The tracked frontend/database areas are placeholders, but this working copy contains an ignored `backend/.venv` and `.pytest_cache`; they are untracked local environment artifacts and do not establish an application or database integration. No package/runtime inspection was needed for this design.
- Initial Git status: `main...origin/main`, clean; no staged or unstaged changes were present before this document. The initial status required a command-scoped safe-directory override due Windows ownership metadata; Git configuration was not changed.

## 14. Explicit legacy-data exclusion

**No legacy Teacher Locator teacher data will be migrated.** The CampusConnect teacher dataset must be created from new submissions and approved authoritative campus sources only. Do not import, copy, seed, match, transform, expose, or index legacy teacher records, profiles, IDs, credentials, API logic, or AI embeddings. This is a confirmed project restriction, not an unresolved question.

## Phase 5.4 remediation amendment — current launch contract

This amendment supersedes older conflicting inventory, deletion, role, required-field, photo, retention, and directory-search wording above. It describes the current approved product decisions and the local migration draft; the draft remains unexecuted and access remains fail-closed.

- **Final draft inventory:** 19 application tables: `campuses`, `app_users`, `app_roles`, `admin_role_authorization_events`, `user_role_assignments`, `departments`, `designations`, `subjects`, `buildings`, `rooms`, `teacher_registration_applications`, `teacher_registration_review_events`, `teacher_profiles`, `teacher_profile_state_events`, `teacher_profile_revisions`, `teacher_revision_subjects`, `profile_review_events`, `teacher_private_contacts`, and `admin_audit_events`. Earlier 14-table inventory was a planning baseline, not the final draft inventory. Optional AI, analytics, favorites, notifications, feedback and reports remain absent/deferred.
- **Auth deletion:** `app_users.id → auth.users.id` uses `ON DELETE RESTRICT`. Routine closure deactivates/anonymizes; cascaded deletion of account attribution/history is prohibited. Exact retention periods and legal-hold exceptions are **OPEN**; do not automatically purge.
- **Roles:** launch roles are `teacher` and `campus_admin`. `platform_admin` is not assignable and has no application permissions; owner authority remains out-of-band. No user-supplied actor, target, campus or role identifier is trusted. Owner-only admin operations remain unavailable until their operator authorization boundary is approved and implemented.
- **Required fields:** Full Name is required. Educational Qualifications must be nonblank before initial registration approval/publication and must be present in the initial public revision. Phone/email are optional and are never public. No admin contact read is permitted by default; access purposes remain **OPEN**.
- **Profile changes:** only Full Name and Educational Qualifications require administrator review after registration. Non-sensitive changes, including subjects, publish directly. A pending/rejected sensitive request never replaces the prior public revision. Submitted/published content is immutable; resubmission creates a new revision. Draft subject links can change only with the draft. Archive is terminal; suspended-profile reinstatement is a separate explicit, reason-bearing, audited action. Approval never clears suspension.
- **Photo:** uploads must be private/staged until an eligible owner publishes the approved photo. Public delivery may expose only the selected public asset; validate MIME, byte size and dimensions, use random non-sensitive object identifiers, and prevent unauthorized listing, overwrite or deletion. No bucket is created or changed by this draft. Do not rely on paid transformations. Storage policy and cleanup details remain an implementation gate.
- **Public directory:** output is limited to Full Name, Photo, Designation, Department, Educational Qualifications, Subjects and Biography. Search only Full Name, Designation, Department and Subjects; default ordering is Full Name A–Z. Exclude phone/email, account and review data, room/building/location, drafts, internal notes, and audit data. Eligibility requires active campus and account, published profile, current approved revision, and not suspended/archived.
- **Authorization status:** RLS is enabled/forced in the lockdown draft; no policies or runtime grants are added. This is intentionally deny-by-default, not completed access control. Do not open reads/writes until the identity and owner-operation boundaries are reviewed. Arbitrary-SQL identity impersonation remains **NOT DEMONSTRATED**.


## 15. Proposed entity relationship diagram

```mermaid
erDiagram
    AUTH_USERS ||--o| APP_USERS : "identity link"
    APP_USERS ||--o| TEACHER_PROFILES : owns
    APP_USERS ||--o{ USER_ROLE_ASSIGNMENTS : receives
    APP_ROLES ||--o{ USER_ROLE_ASSIGNMENTS : grants
    CAMPUSES ||--o{ USER_ROLE_ASSIGNMENTS : scopes
    CAMPUSES ||--o{ DEPARTMENTS : contains
    CAMPUSES ||--o{ DESIGNATIONS : defines
    CAMPUSES ||--o{ SUBJECTS : defines
    DEPARTMENTS o|--o{ SUBJECTS : categorizes
    CAMPUSES ||--o{ BUILDINGS : contains
    BUILDINGS ||--o{ ROOMS : contains
    CAMPUSES ||--o{ TEACHER_PROFILES : scopes
    TEACHER_PROFILES ||--o{ TEACHER_PROFILE_REVISIONS : versions
    TEACHER_PROFILE_REVISIONS o|--o{ TEACHER_REVISION_SUBJECTS : lists
    SUBJECTS ||--o{ TEACHER_REVISION_SUBJECTS : selected
    ROOMS o|--o{ TEACHER_PROFILE_REVISIONS : office
    DEPARTMENTS o|--o{ TEACHER_PROFILE_REVISIONS : affiliation
    DESIGNATIONS o|--o{ TEACHER_PROFILE_REVISIONS : title
    TEACHER_PROFILE_REVISIONS ||--o| PROFILE_REVIEW_EVENTS : decision
    TEACHER_PROFILES ||--o{ PROFILE_REVIEW_EVENTS : concerns
    APP_USERS ||--o{ PROFILE_REVIEW_EVENTS : reviewer
    APP_USERS ||--o{ TEACHER_PROFILE_REVISIONS : submits
    TEACHER_PROFILES o|--o| TEACHER_PROFILE_REVISIONS : publishes
    APP_USERS ||--o{ TEACHER_FAVORITES : saves
    TEACHER_PROFILES ||--o{ TEACHER_FAVORITES : favorited
    APP_USERS o|--o{ FEEDBACK_REPORTS : submits
    TEACHER_PROFILES o|--o{ FEEDBACK_REPORTS : concerns
    APP_USERS o|--o{ ADMIN_AUDIT_EVENTS : acts
    APP_USERS ||--o{ NOTIFICATIONS : receives
    APP_USERS o|--o{ AI_CONVERSATIONS : owns
    AI_CONVERSATIONS ||--o{ AI_MESSAGES : contains
    AI_CONVERSATIONS o|--o{ AI_USAGE_EVENTS : measures
    APP_USERS o|--o{ AI_USAGE_EVENTS : attributed
    APP_USERS o|--o{ SEARCH_EVENTS : searches
    TEACHER_PROFILES o|--o{ SEARCH_EVENTS : selected

    AUTH_USERS {
        uuid id PK
    }
    APP_USERS {
        uuid id PK,FK
        text display_name
        text account_status
    }
    APP_ROLES {
        text role_key PK
        text description
    }
    USER_ROLE_ASSIGNMENTS {
        uuid id PK
        uuid user_id FK
        text role_key FK
        uuid campus_id FK
        timestamptz revoked_at
    }
    CAMPUSES {
        uuid id PK
        text name
        text slug UK
        text timezone
    }
    DEPARTMENTS {
        uuid id PK
        uuid campus_id FK
        text name
    }
    DESIGNATIONS {
        uuid id PK
        uuid campus_id FK
        text name
    }
    SUBJECTS {
        uuid id PK
        uuid campus_id FK
        uuid department_id FK
        text name
    }
    BUILDINGS {
        uuid id PK
        uuid campus_id FK
        text name
    }
    ROOMS {
        uuid id PK
        uuid campus_id FK
        uuid building_id FK
        text room_code
    }
    TEACHER_PROFILES {
        uuid id PK
        uuid user_id FK
        uuid campus_id FK
        text publication_state
        uuid published_revision_id FK
    }
    TEACHER_PROFILE_REVISIONS {
        uuid id PK
        uuid profile_id FK
        uuid campus_id FK
        int revision_no
        uuid submitted_by FK
        text review_status
        uuid supersedes_revision_id FK
        text full_name
    }
    TEACHER_REVISION_SUBJECTS {
        uuid revision_id PK,FK
        uuid campus_id FK
        uuid subject_id PK,FK
        boolean is_primary
    }
    PROFILE_REVIEW_EVENTS {
        uuid id PK
        uuid profile_id FK
        uuid revision_id FK,UK
        uuid reviewer_user_id FK
        text decision
        text teacher_message
        text internal_notes
        timestamptz reviewed_at
    }
    TEACHER_FAVORITES {
        uuid user_id PK,FK
        uuid teacher_profile_id PK,FK
    }
    FEEDBACK_REPORTS {
        uuid id PK
        uuid reporter_user_id FK
        uuid teacher_profile_id FK
        text report_status
    }
    ADMIN_AUDIT_EVENTS {
        uuid id PK
        uuid actor_user_id FK
        text action
        text entity_type
    }
    NOTIFICATIONS {
        uuid id PK
        uuid recipient_user_id FK
        text notification_type
        timestamptz read_at
    }
    AI_CONVERSATIONS {
        uuid id PK
        uuid user_id FK
        text feature_key
    }
    AI_MESSAGES {
        uuid id PK
        uuid conversation_id FK
        int sequence_no
        text speaker
    }
    AI_USAGE_EVENTS {
        uuid id PK
        uuid conversation_id FK
        uuid user_id FK
        text feature_key
    }
    SEARCH_EVENTS {
        uuid id PK
        uuid user_id FK
        uuid selected_profile_id FK
        timestamptz occurred_at
    }
```

`AUTH_USERS` represents Supabase-managed `auth.users` and is not an application-owned table. `TEACHER_PROFILES.publication_state` is limited to `unpublished`, `published`, `suspended`, or `archived`; `TEACHER_PROFILE_REVISIONS.review_status` is `draft`, `pending_review`, `changes_requested`, `rejected`, or `approved`. The profile-to-revision `publishes` edge is the pointer to the one current approved version, while the one-to-many `versions` edge preserves all historical revisions. The revision-to-review-event edge is zero-or-one event per revision, matching `UNIQUE(revision_id)`. Campus IDs repeated in room, revision, and revision-subject entities exist to support composite same-campus foreign keys. Optional feature entities are shown for planning completeness and remain deferred as noted above.
