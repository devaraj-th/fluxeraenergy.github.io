CREATE TABLE IF NOT EXISTS organic_landing_counts (
  day TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('copy','whatsapp','linkedin','email','partner','rss','x','community')),
  page TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0 CHECK(requests >= 0),
  PRIMARY KEY(day,source,page)
);
