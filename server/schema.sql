CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  display_name TEXT,
  avatar TEXT,
  created INTEGER NOT NULL,
  banned INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS logins (
  state TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  port INTEGER NOT NULL,
  created INTEGER NOT NULL,
  user_id TEXT,
  code TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  last_used INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS backups (
  user_id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS extensions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '1.0.0',
  files TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  installs INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  network TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS extensions_status ON extensions(status);

CREATE TABLE IF NOT EXISTS reports (
  ext_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (ext_id, user_id)
);

CREATE TABLE IF NOT EXISTS publishes (
  user_id TEXT NOT NULL,
  created INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS video_cache (
  q TEXT PRIMARY KEY,
  video_id TEXT,
  title TEXT,
  channel TEXT,
  created INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  expires INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS lyrics_reports (
  url TEXT NOT NULL,
  reporter TEXT NOT NULL,
  title TEXT,
  artist TEXT,
  duration INTEGER,
  lrclib_id INTEGER,
  created INTEGER NOT NULL,
  PRIMARY KEY (url, reporter)
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  bio TEXT NOT NULL DEFAULT '',
  banner TEXT NOT NULL DEFAULT 'aurora',
  banner_art TEXT,
  accent TEXT NOT NULL DEFAULT '',
  private INTEGER NOT NULL DEFAULT 0,
  share_activity INTEGER NOT NULL DEFAULT 1,
  show_stats INTEGER NOT NULL DEFAULT 1,
  updated INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id TEXT NOT NULL,
  pos INTEGER NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  artwork TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, url)
);

CREATE TABLE IF NOT EXISTS friends (
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  accepted INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE INDEX IF NOT EXISTS friends_to ON friends(to_id);

CREATE TABLE IF NOT EXISTS presence (
  user_id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  artwork TEXT NOT NULL DEFAULT '',
  playing INTEGER NOT NULL DEFAULT 1,
  updated INTEGER NOT NULL,
  position REAL,
  duration REAL
);

CREATE TABLE IF NOT EXISTS listeners (
  host_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (host_id, user_id)
);

CREATE TABLE IF NOT EXISTS plays (
  user_id TEXT NOT NULL,
  month TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  artwork TEXT NOT NULL DEFAULT '',
  duration INTEGER NOT NULL DEFAULT 0,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, month, url)
);

CREATE TABLE IF NOT EXISTS profile_reports (
  user_id TEXT NOT NULL,
  reporter TEXT NOT NULL,
  reason TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (user_id, reporter)
);

CREATE TABLE IF NOT EXISTS sc_links (
  user_id TEXT PRIMARY KEY,
  sc_id TEXT,
  permalink TEXT NOT NULL,
  code TEXT,
  shown INTEGER NOT NULL DEFAULT 1,
  verified INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sc_links_sc_id ON sc_links(sc_id);

CREATE TABLE IF NOT EXISTS banners (
  user_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  data BLOB NOT NULL,
  updated INTEGER NOT NULL
);
