/*
# Grant service_role access to Mirro tables

1. Changes
- Grants SELECT, INSERT, UPDATE, DELETE on all Mirro tables to service_role.
- The edge function uses the service role key; it bypasses RLS but NOT table
  privileges, so without these grants every eval-API write fails with 42501.
2. Security
- No policy changes. service_role is server-only (edge functions).
*/
GRANT SELECT, INSERT, UPDATE, DELETE ON boards TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON board_objects TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON board_comments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON board_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON presence TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON eval_sessions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON eval_tokens TO service_role;