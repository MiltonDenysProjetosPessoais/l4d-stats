CREATE TABLE IF NOT EXISTS auth_users (
  id text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_users_username_lowercase CHECK (username = lower(username))
);

ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS avatar_data bytea;
CREATE UNIQUE INDEX IF NOT EXISTS auth_users_email_unique
  ON auth_users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS community_reports (
  id bigserial PRIMARY KEY,
  steam_id varchar(17) NOT NULL UNIQUE CHECK (steam_id ~ '^[0-9]{17}$'),
  player_name varchar(80) NOT NULL CHECK (char_length(btrim(player_name)) > 0),
  description varchar(1000) NOT NULL CHECK (char_length(btrim(description)) > 0),
  author_id text REFERENCES auth_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS community_report_votes (
  report_id bigint NOT NULL REFERENCES community_reports(id) ON DELETE CASCADE,
  voter_id text NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  choice text NOT NULL CHECK (choice IN ('support', 'contest')),
  PRIMARY KEY (report_id, voter_id)
);

CREATE TABLE IF NOT EXISTS community_report_comments (
  id bigserial PRIMARY KEY,
  report_id bigint NOT NULL REFERENCES community_reports(id) ON DELETE CASCADE,
  author_id text REFERENCES auth_users(id) ON DELETE SET NULL,
  content varchar(1000) NOT NULL CHECK (char_length(btrim(content)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_report_comments_report_id_id_idx
  ON community_report_comments (report_id, id DESC);

CREATE TABLE IF NOT EXISTS auth_pending_registrations (
  id text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  code_digest text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  sid varchar NOT NULL PRIMARY KEY,
  sess json NOT NULL,
  expire timestamp(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_expire_idx ON auth_sessions (expire);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL,
  expires_at timestamptz NOT NULL
);
