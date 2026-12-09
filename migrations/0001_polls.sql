CREATE TABLE IF NOT EXISTS polls (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  dates TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS votes (
  poll_id TEXT NOT NULL REFERENCES polls(id),
  voter_id TEXT NOT NULL,
  name TEXT NOT NULL,
  dates TEXT NOT NULL,
  PRIMARY KEY (poll_id, voter_id)
);
