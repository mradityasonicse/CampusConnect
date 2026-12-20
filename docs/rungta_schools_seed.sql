-- Optional Non-PII Reference Taxonomy Seed: Rungta International Skills University, Bhilai
-- Run ONLY as postgres in Supabase SQL Editor AFTER:
--   1. All 7 migrations in supabase/migrations/ have been applied.
--   2. The campus has been bootstrapped with campus_private.owner_bootstrap_campus_admin(...).
--
-- IMPORTANT: This script inserts institutional taxonomy ONLY (departments with school
-- grouping in description, designations, and building blocks). It contains ZERO teacher
-- profiles, emails, phone numbers, passwords, or fabricated personal data.

DO $$
DECLARE
  v_campus_id uuid;
BEGIN
  SELECT id INTO v_campus_id
    FROM campus_private.campuses
   WHERE slug = 'rungta-bhilai'
   LIMIT 1;

  IF v_campus_id IS NULL THEN
    SELECT id INTO v_campus_id
      FROM campus_private.campuses
     ORDER BY created_at ASC
     LIMIT 1;
  END IF;

  IF v_campus_id IS NULL THEN
    RAISE EXCEPTION 'No campus found. Run campus_private.owner_bootstrap_campus_admin(...) first.';
  END IF;

  -- Optional typo fix if live campus name is still 'Rugta International Skills University'
  UPDATE campus_private.campuses
     SET name = 'Rungta International Skills University'
   WHERE id = v_campus_id
     AND name = 'Rugta International Skills University';

  -- Designations
  INSERT INTO campus_private.designations (campus_id, name, is_active)
  VALUES
    (v_campus_id, 'Professor', true),
    (v_campus_id, 'Associate Professor', true),
    (v_campus_id, 'Assistant Professor', true),
    (v_campus_id, 'Lecturer', true)
  ON CONFLICT (campus_id, lower(btrim(name))) DO NOTHING;

  -- Building blocks (public timetable locations)
  INSERT INTO campus_private.buildings (campus_id, name, code, is_active)
  VALUES
    (v_campus_id, 'Block A', 'A', true),
    (v_campus_id, 'Block B', 'B', true),
    (v_campus_id, 'Block C', 'C', true),
    (v_campus_id, 'Block D', 'D', true),
    (v_campus_id, 'Block E', 'E', true),
    (v_campus_id, 'Design Studio', 'DSN', true),
    (v_campus_id, 'Workshop Block', 'ME', true)
  ON CONFLICT (campus_id, lower(btrim(name))) DO NOTHING;

  -- Schools & Programmes (9 Rungta Schools stored in departments.description)
  INSERT INTO campus_private.departments (campus_id, name, description, is_active)
  VALUES
    -- School of Computer Science & Engineering (SoCSE)
    (v_campus_id, 'B.Tech CSE', 'School of Computer Science & Engineering (SoCSE)', true),
    (v_campus_id, 'B.Tech CSE (AI & ML)', 'School of Computer Science & Engineering (SoCSE)', true),
    (v_campus_id, 'B.Tech CSE (Artificial Intelligence)', 'School of Computer Science & Engineering (SoCSE)', true),
    (v_campus_id, 'B.Tech CSE (Data Science)', 'School of Computer Science & Engineering (SoCSE)', true),
    (v_campus_id, 'B.Tech CSE (Cyber Security)', 'School of Computer Science & Engineering (SoCSE)', true),
    (v_campus_id, 'M.Tech CSE', 'School of Computer Science & Engineering (SoCSE)', true),
    (v_campus_id, 'Ph.D. Computer Science & Engineering', 'School of Computer Science & Engineering (SoCSE)', true),
    -- School of Engineering & Technology
    (v_campus_id, 'B.Tech Civil Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'B.Tech Mechanical Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'B.Tech Electrical Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'B.Tech Electronics & Telecommunication (ET&T)', 'School of Engineering & Technology', true),
    (v_campus_id, 'B.Tech Mining Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'B.Tech Agriculture Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'M.Tech Structural Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'Diploma Mechanical Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'Diploma Electrical Engineering', 'School of Engineering & Technology', true),
    (v_campus_id, 'Diploma Civil Engineering', 'School of Engineering & Technology', true),
    -- School of Information Technology
    (v_campus_id, 'BCA', 'School of Information Technology', true),
    (v_campus_id, 'MCA', 'School of Information Technology', true),
    (v_campus_id, 'Integrated BCA-MCA', 'School of Information Technology', true),
    (v_campus_id, 'B.Sc. IT / Computer Science', 'School of Information Technology', true),
    (v_campus_id, 'M.Sc. IT / Computer Science', 'School of Information Technology', true),
    (v_campus_id, 'IT: Full-Stack Development', 'School of Information Technology', true),
    (v_campus_id, 'IT: Data Science', 'School of Information Technology', true),
    (v_campus_id, 'IT: AI & ML', 'School of Information Technology', true),
    (v_campus_id, 'PGDCA & DCA', 'School of Information Technology', true),
    -- School of Pharmacy
    (v_campus_id, 'B.Pharm', 'School of Pharmacy', true),
    (v_campus_id, 'D.Pharm', 'School of Pharmacy', true),
    (v_campus_id, 'M.Pharm (Pharmaceutics)', 'School of Pharmacy', true),
    (v_campus_id, 'M.Pharm (Pharmacology)', 'School of Pharmacy', true),
    (v_campus_id, 'Ph.D. Pharmaceutical Sciences', 'School of Pharmacy', true),
    -- School of Management & Commerce
    (v_campus_id, 'BBA', 'School of Management & Commerce', true),
    (v_campus_id, 'MBA (General Management)', 'School of Management & Commerce', true),
    (v_campus_id, 'MBA (Healthcare Management)', 'School of Management & Commerce', true),
    (v_campus_id, 'Integrated MBA', 'School of Management & Commerce', true),
    (v_campus_id, 'B.Com (General Commerce)', 'School of Management & Commerce', true),
    (v_campus_id, 'B.Com (Computer Applications)', 'School of Management & Commerce', true),
    (v_campus_id, 'B.Sc. Healthcare Management & AI', 'School of Management & Commerce', true),
    -- School of Life Sciences & Applied Sciences
    (v_campus_id, 'Biotechnology', 'School of Life Sciences & Applied Sciences', true),
    (v_campus_id, 'Microbiology', 'School of Life Sciences & Applied Sciences', true),
    (v_campus_id, 'Cosmetic Science', 'School of Life Sciences & Applied Sciences', true),
    (v_campus_id, 'Physics', 'School of Life Sciences & Applied Sciences', true),
    (v_campus_id, 'Chemistry', 'School of Life Sciences & Applied Sciences', true),
    (v_campus_id, 'Mathematics', 'School of Life Sciences & Applied Sciences', true),
    (v_campus_id, 'Biology', 'School of Life Sciences & Applied Sciences', true),
    (v_campus_id, 'Ph.D. Applied Sciences', 'School of Life Sciences & Applied Sciences', true),
    -- School of Skills
    (v_campus_id, 'B.Voc Industrial Safety', 'School of Skills', true),
    (v_campus_id, 'B.Voc Manufacturing', 'School of Skills', true),
    (v_campus_id, 'B.Voc Electrical', 'School of Skills', true),
    (v_campus_id, 'B.Voc Civil', 'School of Skills', true),
    (v_campus_id, 'B.Voc Mechanical', 'School of Skills', true),
    (v_campus_id, 'B.Voc CSE', 'School of Skills', true),
    (v_campus_id, 'B.Voc IT', 'School of Skills', true),
    (v_campus_id, 'B.Voc ET&T', 'School of Skills', true),
    (v_campus_id, 'BBA Enterprise Practice', 'School of Skills', true),
    (v_campus_id, 'Safety & Aviation Diplomas', 'School of Skills', true),
    -- Education, Law, Humanities & Research
    (v_campus_id, 'D.Ed', 'Education, Law, Humanities & Research', true),
    (v_campus_id, 'B.Ed', 'Education, Law, Humanities & Research', true),
    (v_campus_id, 'M.Ed', 'Education, Law, Humanities & Research', true),
    (v_campus_id, 'Law (UG)', 'Education, Law, Humanities & Research', true),
    (v_campus_id, 'Law (PG)', 'Education, Law, Humanities & Research', true),
    (v_campus_id, 'Humanities (B.A.)', 'Education, Law, Humanities & Research', true),
    (v_campus_id, 'MSW', 'Education, Law, Humanities & Research', true),
    (v_campus_id, 'Film & Media', 'Education, Law, Humanities & Research', true),
    -- Others
    (v_campus_id, 'Design', 'Others', true),
    (v_campus_id, 'Others', 'Others', true)
  ON CONFLICT (campus_id, lower(btrim(name))) DO NOTHING;
END;
$$;
