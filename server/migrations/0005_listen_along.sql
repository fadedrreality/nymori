ALTER TABLE presence ADD COLUMN position REAL;
ALTER TABLE presence ADD COLUMN duration REAL;
CREATE TABLE IF NOT EXISTS listeners (
  host_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (host_id, user_id)
);
