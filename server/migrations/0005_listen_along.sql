-- Listening along with friends (nymori 0.8.0).
-- Run once on an existing database: npm run db:migrate
ALTER TABLE presence ADD COLUMN position REAL;  -- seconds into the track when it was sent
ALTER TABLE presence ADD COLUMN duration REAL;
CREATE TABLE IF NOT EXISTS listeners (
  host_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (host_id, user_id)
);
