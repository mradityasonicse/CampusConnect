-- Grant least-privilege runtime access to institution_settings for active Project Owners.

GRANT SELECT, INSERT, UPDATE ON campus_private.institution_settings
  TO campusconnect_runtime;

DROP POLICY IF EXISTS institution_settings_owner_select ON campus_private.institution_settings;
CREATE POLICY institution_settings_owner_select
  ON campus_private.institution_settings
  FOR SELECT
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner());

DROP POLICY IF EXISTS institution_settings_owner_write ON campus_private.institution_settings;
CREATE POLICY institution_settings_owner_write
  ON campus_private.institution_settings
  FOR ALL
  TO campusconnect_runtime
  USING (campus_private.is_active_project_owner())
  WITH CHECK (campus_private.is_active_project_owner());
