-- CampusConnect — Optional Synthetic Demo Data Seed (PostgreSQL / Supabase SQL Editor)
-- Run as `postgres` in the Supabase SQL Editor for testing/demo purposes only.
-- Contains 100% fictional faculty records (zero legacy Teacher Locator data).
-- Safe to re-run: checks existing records and skips already-seeded demo accounts.

DO $$
DECLARE
  v_campus_id uuid;
  v_admin_user_id uuid;

  -- Taxonomy IDs
  v_dept_cs uuid;
  v_dept_ds uuid;
  v_dept_mgmt uuid;
  v_desig_prof uuid;
  v_desig_assoc uuid;
  v_desig_asst uuid;
  v_subj_ds uuid;
  v_subj_ai uuid;
  v_subj_algo uuid;
  v_subj_fin uuid;
  v_bldg_a uuid;
  v_bldg_b uuid;
  v_room_101 uuid;
  v_room_204 uuid;
  v_room_lab1 uuid;

  -- Helper vars per teacher
  v_uid uuid;
  v_app_id uuid;
  v_prof_id uuid;
  v_rev1_id uuid;
  v_rev2_id uuid;
  v_req_id uuid;
  v_entry_id uuid;
BEGIN
  -- 1. Locate active campus & an existing active campus_admin
  SELECT id INTO v_campus_id
    FROM campus_private.campuses
   WHERE is_active = true
   ORDER BY created_at ASC
   LIMIT 1;

  IF v_campus_id IS NULL THEN
    RAISE EXCEPTION 'No active campus found. Run owner_bootstrap_campus_admin first.';
  END IF;

  SELECT ra.user_id INTO v_admin_user_id
    FROM campus_private.user_role_assignments AS ra
    JOIN campus_private.app_users AS u ON u.id = ra.user_id
   WHERE ra.campus_id = v_campus_id
     AND ra.role_key = 'campus_admin'
     AND ra.revoked_at IS NULL
     AND u.account_status = 'active'
   ORDER BY ra.assigned_at ASC
   LIMIT 1;

  IF v_admin_user_id IS NULL THEN
    RAISE EXCEPTION 'No active campus_admin found for campus %. Run owner_bootstrap_campus_admin first.', v_campus_id;
  END IF;

  -- 2. Seed Departments, Designations, Subjects, Buildings & Rooms
  INSERT INTO campus_private.departments (campus_id, name, code, description)
  VALUES
    (v_campus_id, 'Computer Science & Engineering', 'CSE', 'Systems, software architecture, and distributed computing.'),
    (v_campus_id, 'Data Science & AI', 'DSAI', 'Machine learning, applied statistics, and neural systems.'),
    (v_campus_id, 'School of Management', 'MGMT', 'Operations, product strategy, and financial analytics.')
  ON CONFLICT (campus_id, lower(btrim(name))) DO NOTHING;

  SELECT id INTO v_dept_cs FROM campus_private.departments WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'computer science & engineering';
  SELECT id INTO v_dept_ds FROM campus_private.departments WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'data science & ai';
  SELECT id INTO v_dept_mgmt FROM campus_private.departments WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'school of management';

  INSERT INTO campus_private.designations (campus_id, name, code)
  VALUES
    (v_campus_id, 'Professor', 'PROF'),
    (v_campus_id, 'Associate Professor', 'ASSOC'),
    (v_campus_id, 'Assistant Professor', 'ASST')
  ON CONFLICT (campus_id, lower(btrim(name))) DO NOTHING;

  SELECT id INTO v_desig_prof FROM campus_private.designations WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'professor';
  SELECT id INTO v_desig_assoc FROM campus_private.designations WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'associate professor';
  SELECT id INTO v_desig_asst FROM campus_private.designations WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'assistant professor';

  INSERT INTO campus_private.subjects (campus_id, department_id, name, code)
  VALUES
    (v_campus_id, v_dept_cs, 'Distributed Systems', 'CS401'),
    (v_campus_id, v_dept_ds, 'Applied Machine Learning', 'AI302'),
    (v_campus_id, v_dept_cs, 'Design & Analysis of Algorithms', 'CS204'),
    (v_campus_id, v_dept_mgmt, 'Business Analytics & Strategy', 'MG310')
  ON CONFLICT (campus_id, lower(btrim(name))) DO NOTHING;

  SELECT id INTO v_subj_ds FROM campus_private.subjects WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'distributed systems';
  SELECT id INTO v_subj_ai FROM campus_private.subjects WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'applied machine learning';
  SELECT id INTO v_subj_algo FROM campus_private.subjects WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'design & analysis of algorithms';
  SELECT id INTO v_subj_fin FROM campus_private.subjects WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'business analytics & strategy';

  INSERT INTO campus_private.buildings (campus_id, name, code)
  VALUES
    (v_campus_id, 'Academic Block A', 'BLK-A'),
    (v_campus_id, 'Innovation & Labs Wing', 'ILW')
  ON CONFLICT (campus_id, lower(btrim(name))) DO NOTHING;

  SELECT id INTO v_bldg_a FROM campus_private.buildings WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'academic block a';
  SELECT id INTO v_bldg_b FROM campus_private.buildings WHERE campus_id = v_campus_id AND lower(btrim(name)) = 'innovation & labs wing';

  INSERT INTO campus_private.rooms (campus_id, building_id, room_code, floor_label, public_label, room_type)
  VALUES
    (v_campus_id, v_bldg_a, 'A-101', '1st Floor', 'Lecture Hall A-101', 'classroom'),
    (v_campus_id, v_bldg_a, 'A-204', '2nd Floor', 'Seminar Room A-204', 'classroom'),
    (v_campus_id, v_bldg_b, 'ILW-302', '3rd Floor', 'AI & Cloud Computing Lab', 'lab')
  ON CONFLICT (building_id, room_code) DO NOTHING;

  SELECT id INTO v_room_101 FROM campus_private.rooms WHERE building_id = v_bldg_a AND room_code = 'A-101';
  SELECT id INTO v_room_204 FROM campus_private.rooms WHERE building_id = v_bldg_a AND room_code = 'A-204';
  SELECT id INTO v_room_lab1 FROM campus_private.rooms WHERE building_id = v_bldg_b AND room_code = 'ILW-302';

  -- ==========================================================================
  -- 3. Demo Teacher 1: Dr. Aarav Mehta (CSE, Published + Weekly Timetable)
  -- ==========================================================================
  v_uid := 'd0000001-0000-4000-8000-000000000001'::uuid;
  IF NOT EXISTS (SELECT 1 FROM campus_private.teacher_profiles WHERE user_id = v_uid) THEN
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) VALUES (
      v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'demo.aarav.mehta@example.edu', now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO campus_private.app_users (id, display_name, account_status)
    VALUES (v_uid, 'Dr. Aarav Mehta', 'active')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO campus_private.teacher_registration_applications (
      user_id, campus_id, status, email_verified_at, submitted_at,
      initial_full_name, initial_educational_qualifications
    ) VALUES (
      v_uid, v_campus_id, 'pending_approval', now(), now(),
      'Dr. Aarav Mehta', 'Ph.D. in Distributed Systems, M.Tech Computer Science'
    ) RETURNING id INTO v_app_id;

    INSERT INTO campus_private.teacher_profiles (
      user_id, campus_id, registration_application_id, publication_state, current_revision_no
    ) VALUES (v_uid, v_campus_id, v_app_id, 'unpublished', 1)
    RETURNING id INTO v_prof_id;

    INSERT INTO campus_private.teacher_profile_revisions (
      profile_id, campus_id, revision_no, submitted_by, submitted_at,
      revision_kind, review_status, base_published_revision_id,
      changed_sensitive_fields, full_name, educational_qualifications
    ) VALUES (
      v_prof_id, v_campus_id, 1, v_uid, now(),
      'registration_initial', 'approved', NULL,
      ARRAY[]::text[], 'Dr. Aarav Mehta', 'Ph.D. in Distributed Systems, M.Tech Computer Science'
    ) RETURNING id INTO v_rev1_id;

    UPDATE campus_private.teacher_registration_applications
       SET status = 'approved', updated_at = now()
     WHERE id = v_app_id;

    UPDATE campus_private.teacher_profiles
       SET publication_state = 'published', published_revision_id = v_rev1_id, updated_at = now()
     WHERE id = v_prof_id;

    INSERT INTO campus_private.user_role_assignments (
      user_id, role_key, campus_id, assigned_by, assignment_reason
    ) VALUES (v_uid, 'teacher', v_campus_id, v_admin_user_id, 'Demo seed approval')
    ON CONFLICT DO NOTHING;

    v_req_id := gen_random_uuid();
    INSERT INTO campus_private.admin_audit_events (
      actor_user_id, campus_id, action, entity_type, entity_id, request_id, after_data
    ) VALUES (
      v_admin_user_id, v_campus_id, 'teacher_registration_approved',
      'teacher_registration_application', v_app_id, v_req_id, '{"seed":true}'::jsonb
    );

    INSERT INTO campus_private.teacher_registration_review_events (
      application_id, applicant_user_id, campus_id, administrator_user_id,
      decision, teacher_message, request_id, resulting_profile_id, resulting_revision_id
    ) VALUES (
      v_app_id, v_uid, v_campus_id, v_admin_user_id,
      'approved', 'Welcome to CampusConnect.', v_req_id, v_prof_id, v_rev1_id
    );

    -- Enforce deferred registration audit check before direct publication revision
    SET CONSTRAINTS ALL IMMEDIATE;

    INSERT INTO campus_private.teacher_profile_revisions (
      profile_id, campus_id, revision_no, submitted_by, submitted_at,
      revision_kind, review_status, base_published_revision_id,
      changed_sensitive_fields, full_name, educational_qualifications,
      biography, department_id, designation_id
    ) VALUES (
      v_prof_id, v_campus_id, 2, v_uid, now(),
      'direct_publication', 'not_required', v_rev1_id,
      ARRAY[]::text[], 'Dr. Aarav Mehta', 'Ph.D. in Distributed Systems, M.Tech Computer Science',
      'Teaches fault-tolerant consensus protocols, cloud-native backend architecture, and undergraduate algorithms.',
      v_dept_cs, v_desig_prof
    ) RETURNING id INTO v_rev2_id;

    INSERT INTO campus_private.teacher_revision_subjects (revision_id, campus_id, subject_id, is_primary)
    VALUES
      (v_rev2_id, v_campus_id, v_subj_ds, true),
      (v_rev2_id, v_campus_id, v_subj_algo, false);

    UPDATE campus_private.teacher_profiles
       SET published_revision_id = v_rev2_id, current_revision_no = 2,
           timetable_version = 3, timetable_updated_at = now(), updated_at = now()
     WHERE id = v_prof_id;

    -- Published weekly timetable entries
    INSERT INTO campus_private.teacher_timetable_entries (
      profile_id, campus_id, day_of_week, start_time, end_time, entry_type,
      subject_id, class_course, class_section, building_id, room_id, status, created_by
    ) VALUES (
      v_prof_id, v_campus_id, 'mon', '09:00', '10:30', 'lecture',
      v_subj_ds, 'B.Tech CSE', 'Sem 6 · Sec A', v_bldg_a, v_room_101, 'published', v_uid
    ) RETURNING id INTO v_entry_id;

    INSERT INTO campus_private.teacher_timetable_entries (
      profile_id, campus_id, day_of_week, start_time, end_time, entry_type,
      subject_id, class_course, class_section, building_id, room_id, status, created_by
    ) VALUES
      (v_prof_id, v_campus_id, 'wed', '14:00', '16:00', 'lab', v_subj_ds, 'B.Tech CSE', 'Batch B1', v_bldg_b, v_room_lab1, 'published', v_uid),
      (v_prof_id, v_campus_id, 'fri', '11:00', '12:00', 'office_hour', v_subj_algo, 'B.Tech / M.Tech', 'Student Mentoring', v_bldg_a, v_room_204, 'published', v_uid);

    INSERT INTO campus_private.teacher_timetable_exceptions (
      entry_id, profile_id, campus_id, exception_date, exception_type, public_note, created_by
    ) VALUES (
      v_entry_id, v_prof_id, v_campus_id, CURRENT_DATE + 7, 'rescheduled',
      'Moved to Lab Wing for live Raft cluster workshop.', v_uid
    );
  END IF;

  -- ==========================================================================
  -- 4. Demo Teacher 2: Prof. Nisha Iyer (Data Science & AI + Timetable)
  -- ==========================================================================
  v_uid := 'd0000001-0000-4000-8000-000000000002'::uuid;
  IF NOT EXISTS (SELECT 1 FROM campus_private.teacher_profiles WHERE user_id = v_uid) THEN
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) VALUES (
      v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'demo.nisha.iyer@example.edu', now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO campus_private.app_users (id, display_name, account_status)
    VALUES (v_uid, 'Prof. Nisha Iyer', 'active')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO campus_private.teacher_registration_applications (
      user_id, campus_id, status, email_verified_at, submitted_at,
      initial_full_name, initial_educational_qualifications
    ) VALUES (
      v_uid, v_campus_id, 'pending_approval', now(), now(),
      'Prof. Nisha Iyer', 'Ph.D. Machine Learning, M.Sc. Applied Mathematics'
    ) RETURNING id INTO v_app_id;

    INSERT INTO campus_private.teacher_profiles (
      user_id, campus_id, registration_application_id, publication_state, current_revision_no
    ) VALUES (v_uid, v_campus_id, v_app_id, 'unpublished', 1)
    RETURNING id INTO v_prof_id;

    INSERT INTO campus_private.teacher_profile_revisions (
      profile_id, campus_id, revision_no, submitted_by, submitted_at,
      revision_kind, review_status, base_published_revision_id,
      changed_sensitive_fields, full_name, educational_qualifications
    ) VALUES (
      v_prof_id, v_campus_id, 1, v_uid, now(),
      'registration_initial', 'approved', NULL,
      ARRAY[]::text[], 'Prof. Nisha Iyer', 'Ph.D. Machine Learning, M.Sc. Applied Mathematics'
    ) RETURNING id INTO v_rev1_id;

    UPDATE campus_private.teacher_registration_applications
       SET status = 'approved', updated_at = now()
     WHERE id = v_app_id;

    UPDATE campus_private.teacher_profiles
       SET publication_state = 'published', published_revision_id = v_rev1_id, updated_at = now()
     WHERE id = v_prof_id;

    INSERT INTO campus_private.user_role_assignments (
      user_id, role_key, campus_id, assigned_by, assignment_reason
    ) VALUES (v_uid, 'teacher', v_campus_id, v_admin_user_id, 'Demo seed approval')
    ON CONFLICT DO NOTHING;

    v_req_id := gen_random_uuid();
    INSERT INTO campus_private.admin_audit_events (
      actor_user_id, campus_id, action, entity_type, entity_id, request_id, after_data
    ) VALUES (
      v_admin_user_id, v_campus_id, 'teacher_registration_approved',
      'teacher_registration_application', v_app_id, v_req_id, '{"seed":true}'::jsonb
    );

    INSERT INTO campus_private.teacher_registration_review_events (
      application_id, applicant_user_id, campus_id, administrator_user_id,
      decision, teacher_message, request_id, resulting_profile_id, resulting_revision_id
    ) VALUES (
      v_app_id, v_uid, v_campus_id, v_admin_user_id,
      'approved', 'Welcome to CampusConnect.', v_req_id, v_prof_id, v_rev1_id
    );

    SET CONSTRAINTS ALL IMMEDIATE;

    INSERT INTO campus_private.teacher_profile_revisions (
      profile_id, campus_id, revision_no, submitted_by, submitted_at,
      revision_kind, review_status, base_published_revision_id,
      changed_sensitive_fields, full_name, educational_qualifications,
      biography, department_id, designation_id
    ) VALUES (
      v_prof_id, v_campus_id, 2, v_uid, now(),
      'direct_publication', 'not_required', v_rev1_id,
      ARRAY[]::text[], 'Prof. Nisha Iyer', 'Ph.D. Machine Learning, M.Sc. Applied Mathematics',
      'Leads applied deep learning labs, ethical AI evaluation seminars, and statistical modeling studios.',
      v_dept_ds, v_desig_assoc
    ) RETURNING id INTO v_rev2_id;

    INSERT INTO campus_private.teacher_revision_subjects (revision_id, campus_id, subject_id, is_primary)
    VALUES (v_rev2_id, v_campus_id, v_subj_ai, true);

    UPDATE campus_private.teacher_profiles
       SET published_revision_id = v_rev2_id, current_revision_no = 2,
           timetable_version = 2, timetable_updated_at = now(), updated_at = now()
     WHERE id = v_prof_id;

    INSERT INTO campus_private.teacher_timetable_entries (
      profile_id, campus_id, day_of_week, start_time, end_time, entry_type,
      subject_id, class_course, class_section, building_id, room_id, status, created_by
    ) VALUES
      (v_prof_id, v_campus_id, 'tue', '10:00', '11:30', 'lecture', v_subj_ai, 'B.Tech DSAI', 'Sem 5', v_bldg_a, v_room_204, 'published', v_uid),
      (v_prof_id, v_campus_id, 'thu', '14:00', '16:00', 'lab', v_subj_ai, 'B.Tech DSAI', 'Batch A2', v_bldg_b, v_room_lab1, 'published', v_uid);
  END IF;

  -- ==========================================================================
  -- 5. Demo Teacher 3: Prof. Kabir Deshpande (Management, No Published Timetable)
  -- ==========================================================================
  v_uid := 'd0000001-0000-4000-8000-000000000003'::uuid;
  IF NOT EXISTS (SELECT 1 FROM campus_private.teacher_profiles WHERE user_id = v_uid) THEN
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) VALUES (
      v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'demo.kabir.deshpande@example.edu', now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO campus_private.app_users (id, display_name, account_status)
    VALUES (v_uid, 'Prof. Kabir Deshpande', 'active')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO campus_private.teacher_registration_applications (
      user_id, campus_id, status, email_verified_at, submitted_at,
      initial_full_name, initial_educational_qualifications
    ) VALUES (
      v_uid, v_campus_id, 'pending_approval', now(), now(),
      'Prof. Kabir Deshpande', 'MBA Operations & Analytics, B.E. Industrial Engineering'
    ) RETURNING id INTO v_app_id;

    INSERT INTO campus_private.teacher_profiles (
      user_id, campus_id, registration_application_id, publication_state, current_revision_no
    ) VALUES (v_uid, v_campus_id, v_app_id, 'unpublished', 1)
    RETURNING id INTO v_prof_id;

    INSERT INTO campus_private.teacher_profile_revisions (
      profile_id, campus_id, revision_no, submitted_by, submitted_at,
      revision_kind, review_status, base_published_revision_id,
      changed_sensitive_fields, full_name, educational_qualifications
    ) VALUES (
      v_prof_id, v_campus_id, 1, v_uid, now(),
      'registration_initial', 'approved', NULL,
      ARRAY[]::text[], 'Prof. Kabir Deshpande', 'MBA Operations & Analytics, B.E. Industrial Engineering'
    ) RETURNING id INTO v_rev1_id;

    UPDATE campus_private.teacher_registration_applications
       SET status = 'approved', updated_at = now()
     WHERE id = v_app_id;

    UPDATE campus_private.teacher_profiles
       SET publication_state = 'published', published_revision_id = v_rev1_id, updated_at = now()
     WHERE id = v_prof_id;

    INSERT INTO campus_private.user_role_assignments (
      user_id, role_key, campus_id, assigned_by, assignment_reason
    ) VALUES (v_uid, 'teacher', v_campus_id, v_admin_user_id, 'Demo seed approval')
    ON CONFLICT DO NOTHING;

    v_req_id := gen_random_uuid();
    INSERT INTO campus_private.admin_audit_events (
      actor_user_id, campus_id, action, entity_type, entity_id, request_id, after_data
    ) VALUES (
      v_admin_user_id, v_campus_id, 'teacher_registration_approved',
      'teacher_registration_application', v_app_id, v_req_id, '{"seed":true}'::jsonb
    );

    INSERT INTO campus_private.teacher_registration_review_events (
      application_id, applicant_user_id, campus_id, administrator_user_id,
      decision, teacher_message, request_id, resulting_profile_id, resulting_revision_id
    ) VALUES (
      v_app_id, v_uid, v_campus_id, v_admin_user_id,
      'approved', 'Welcome to CampusConnect.', v_req_id, v_prof_id, v_rev1_id
    );

    SET CONSTRAINTS ALL IMMEDIATE;

    INSERT INTO campus_private.teacher_profile_revisions (
      profile_id, campus_id, revision_no, submitted_by, submitted_at,
      revision_kind, review_status, base_published_revision_id,
      changed_sensitive_fields, full_name, educational_qualifications,
      biography, department_id, designation_id
    ) VALUES (
      v_prof_id, v_campus_id, 2, v_uid, now(),
      'direct_publication', 'not_required', v_rev1_id,
      ARRAY[]::text[], 'Prof. Kabir Deshpande', 'MBA Operations & Analytics, B.E. Industrial Engineering',
      'Advises capstone cohorts on supply-chain optimization and data-driven business strategy.',
      v_dept_mgmt, v_desig_asst
    ) RETURNING id INTO v_rev2_id;

    INSERT INTO campus_private.teacher_revision_subjects (revision_id, campus_id, subject_id, is_primary)
    VALUES (v_rev2_id, v_campus_id, v_subj_fin, true);

    UPDATE campus_private.teacher_profiles
       SET published_revision_id = v_rev2_id, current_revision_no = 2, updated_at = now()
     WHERE id = v_prof_id;
  END IF;
END;
$$;
