CREATE TABLE IF NOT EXISTS newsletter_signups (
  email TEXT PRIMARY KEY COLLATE NOCASE NOT NULL CHECK (length(email) BETWEEN 1 AND 254),
  name TEXT CHECK (length(name) BETWEEN 1 AND 80),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'subscribed', 'unsubscribed')),
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  consent_version TEXT NOT NULL
);
