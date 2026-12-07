CREATE TABLE IF NOT EXISTS legacy_business_records (
  id TEXT PRIMARY KEY,
  source_customer_id TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  legacy_stage TEXT NOT NULL,
  legacy_next_action TEXT,
  contact_permission_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (contact_permission_status IN ('unknown', 'not_recorded', 'verified')),
  do_not_contact INTEGER NOT NULL DEFAULT 1 CHECK (do_not_contact = 1),
  source_system TEXT NOT NULL,
  source_record_ids_json TEXT NOT NULL DEFAULT '[]',
  source_data_json TEXT NOT NULL DEFAULT '{}',
  source_sha256 TEXT NOT NULL CHECK (length(source_sha256) = 64),
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS legacy_business_records_name_idx
  ON legacy_business_records(full_name COLLATE NOCASE, updated_at DESC);

CREATE INDEX IF NOT EXISTS legacy_business_records_email_idx
  ON legacy_business_records(email COLLATE NOCASE);

