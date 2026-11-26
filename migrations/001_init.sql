-- Page configuration: a single row holding the whole page as JSON.
CREATE TABLE site_config (
  id         smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data       jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Admin accounts. Passwords are scrypt hashes ("scrypt$N$r$p$salt$hash").
CREATE TABLE admin_users (
  id            serial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Login sessions. Only a SHA-256 of the cookie token is stored.
CREATE TABLE admin_sessions (
  token_hash text PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_sessions_expires_idx ON admin_sessions (expires_at);

-- Uploaded images (avatar, thumbnails, backgrounds), served from /img/:name.
CREATE TABLE images (
  name       text PRIMARY KEY,
  mime       text NOT NULL,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Analytics.
CREATE TABLE link_clicks (
  link_id text PRIMARY KEY,
  clicks  bigint NOT NULL DEFAULT 0
);

CREATE TABLE daily_stats (
  day    date PRIMARY KEY,
  views  bigint NOT NULL DEFAULT 0,
  clicks bigint NOT NULL DEFAULT 0
);
