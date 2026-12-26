/*
# Mirro whiteboard schema

1. New Tables
- `boards`: whiteboard documents. `title`, `owner_id`, `share_code` for share links, `deleted` flag.
- `board_objects`: shapes/stickies. `board_id` FK, `obj_id` (client-generated stable id), `type`, `x`,`y`,`w`,`h`, `text`, `color`, `data` jsonb, `updated_by`, `deleted` (soft delete for CRDT merge).
- `board_comments`: comment threads anchored to objects, with `mention`.
- `ai_jobs`: async AI facilitator jobs (`kind`, `status`, `progress`, `result` jsonb).
- `board_events`: append-only history log for version history/restore.
- `presence`: live cursors (`client_id`, `name`, `color`, `x`, `y`, `last_seen`).
- `eval_sessions`, `eval_tokens`: boards and bearer tokens for the eval test hooks.
2. Security
- RLS enabled on all tables. Shared/public demo app (no sign-in): policies allow anon + authenticated, scoped by board for child tables where practical.
- Explicit GRANTs for anon, authenticated, and service_role.
3. Notes
- Unique (board_id, obj_id) on board_objects for idempotent client upserts.
- Indexes on board_id for fast board loads.
*/
CREATE TABLE IF NOT EXISTS boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT 'Untitled board',
  owner_id text NOT NULL DEFAULT 'local',
  share_code text UNIQUE,
  deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS board_objects (
  id bigint GENERATED ALWAYS AS identity PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  obj_id text NOT NULL,
  type text NOT NULL DEFAULT 'rect',
  x double precision NOT NULL DEFAULT 0,
  y double precision NOT NULL DEFAULT 0,
  w double precision NOT NULL DEFAULT 120,
  h double precision NOT NULL DEFAULT 80,
  text text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#fde047',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted boolean NOT NULL DEFAULT false,
  UNIQUE (board_id, obj_id)
);

CREATE TABLE IF NOT EXISTS board_comments (
  id bigint GENERATED ALWAYS AS identity PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  obj_id text,
  author text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  mention text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_jobs (
  id bigint GENERATED ALWAYS AS identity PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  progress int NOT NULL DEFAULT 0,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS board_events (
  id bigint GENERATED ALWAYS AS identity PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'edit',
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS presence (
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  name text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#0ea5e9',
  x double precision NOT NULL DEFAULT 0,
  y double precision NOT NULL DEFAULT 0,
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, client_id)
);

CREATE TABLE IF NOT EXISTS eval_sessions (
  board_id uuid PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS eval_tokens (
  token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_board_objects_board ON board_objects(board_id);
CREATE INDEX IF NOT EXISTS idx_board_comments_board ON board_comments(board_id);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_board ON ai_jobs(board_id);
CREATE INDEX IF NOT EXISTS idx_board_events_board ON board_events(board_id);

ALTER TABLE boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE eval_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE eval_tokens ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON boards TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON board_objects TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON board_comments TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_jobs TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON board_events TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON presence TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON eval_sessions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON eval_tokens TO anon, authenticated;

DROP POLICY IF EXISTS "boards_select" ON boards;
CREATE POLICY "boards_select" ON boards FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "boards_insert" ON boards;
CREATE POLICY "boards_insert" ON boards FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "boards_update" ON boards;
CREATE POLICY "boards_update" ON boards FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "boards_delete" ON boards;
CREATE POLICY "boards_delete" ON boards FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "objects_select" ON board_objects;
CREATE POLICY "objects_select" ON board_objects FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "objects_insert" ON board_objects;
CREATE POLICY "objects_insert" ON board_objects FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "objects_update" ON board_objects;
CREATE POLICY "objects_update" ON board_objects FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "objects_delete" ON board_objects;
CREATE POLICY "objects_delete" ON board_objects FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "comments_select" ON board_comments;
CREATE POLICY "comments_select" ON board_comments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "comments_insert" ON board_comments;
CREATE POLICY "comments_insert" ON board_comments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "comments_update" ON board_comments;
CREATE POLICY "comments_update" ON board_comments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "comments_delete" ON board_comments;
CREATE POLICY "comments_delete" ON board_comments FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "ai_jobs_select" ON ai_jobs;
CREATE POLICY "ai_jobs_select" ON ai_jobs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "ai_jobs_insert" ON ai_jobs;
CREATE POLICY "ai_jobs_insert" ON ai_jobs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "ai_jobs_update" ON ai_jobs;
CREATE POLICY "ai_jobs_update" ON ai_jobs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "ai_jobs_delete" ON ai_jobs;
CREATE POLICY "ai_jobs_delete" ON ai_jobs FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "events_select" ON board_events;
CREATE POLICY "events_select" ON board_events FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "events_insert" ON board_events;
CREATE POLICY "events_insert" ON board_events FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "events_update" ON board_events;
CREATE POLICY "events_update" ON board_events FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "events_delete" ON board_events;
CREATE POLICY "events_delete" ON board_events FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "presence_select" ON presence;
CREATE POLICY "presence_select" ON presence FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "presence_insert" ON presence;
CREATE POLICY "presence_insert" ON presence FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "presence_update" ON presence;
CREATE POLICY "presence_update" ON presence FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "presence_delete" ON presence;
CREATE POLICY "presence_delete" ON presence FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "eval_sessions_select" ON eval_sessions;
CREATE POLICY "eval_sessions_select" ON eval_sessions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "eval_sessions_insert" ON eval_sessions;
CREATE POLICY "eval_sessions_insert" ON eval_sessions FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "eval_sessions_update" ON eval_sessions;
CREATE POLICY "eval_sessions_update" ON eval_sessions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "eval_sessions_delete" ON eval_sessions;
CREATE POLICY "eval_sessions_delete" ON eval_sessions FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "eval_tokens_select" ON eval_tokens;
CREATE POLICY "eval_tokens_select" ON eval_tokens FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "eval_tokens_insert" ON eval_tokens;
CREATE POLICY "eval_tokens_insert" ON eval_tokens FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "eval_tokens_update" ON eval_tokens;
CREATE POLICY "eval_tokens_update" ON eval_tokens FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "eval_tokens_delete" ON eval_tokens;
CREATE POLICY "eval_tokens_delete" ON eval_tokens FOR DELETE TO anon, authenticated USING (true);