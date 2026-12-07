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
