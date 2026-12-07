PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  do_not_contact INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  interest TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'enquiry_received',
  next_action TEXT NOT NULL DEFAULT 'Review enquiry',
  next_action_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS enquiries (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL UNIQUE,
  reference TEXT NOT NULL UNIQUE,
  person_id TEXT NOT NULL REFERENCES people(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  interest TEXT NOT NULL,
  postcode TEXT,
  message TEXT,
  contact_consent INTEGER NOT NULL CHECK (contact_consent = 1),
  identity_review_required INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  details_json TEXT,
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS enquiries_created_idx ON enquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS enquiries_email_idx ON enquiries(email);
CREATE INDEX IF NOT EXISTS activity_enquiry_idx ON activity_events(enquiry_id, occurred_at DESC);
