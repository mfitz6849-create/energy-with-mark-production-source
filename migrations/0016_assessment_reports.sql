CREATE TABLE IF NOT EXISTS assessment_report_storage_usage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  used_bytes INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0)
);
INSERT OR IGNORE INTO assessment_report_storage_usage (id, used_bytes) VALUES (1, 0);
CREATE TABLE IF NOT EXISTS assessment_reports (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
  handoff_id TEXT NOT NULL,
  handoff_sha256 TEXT NOT NULL CHECK (length(handoff_sha256) = 64),
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type = 'application/pdf'),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 700000),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  file_bytes BLOB NOT NULL,
  manifest_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'owner_review' CHECK (status IN ('owner_review','approved','rejected','superseded','sent')),
  owner_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (enquiry_id, handoff_id)
);
CREATE INDEX IF NOT EXISTS assessment_reports_enquiry_idx ON assessment_reports(enquiry_id, created_at DESC);
CREATE TRIGGER IF NOT EXISTS assessment_reports_capacity_before_insert
BEFORE INSERT ON assessment_reports
WHEN (SELECT used_bytes FROM assessment_report_storage_usage WHERE id = 1) + NEW.byte_size > 50000000
BEGIN SELECT RAISE(ABORT, 'EWM_ASSESSMENT_REPORT_STORAGE_LIMIT'); END;
CREATE TRIGGER IF NOT EXISTS assessment_reports_usage_after_insert
AFTER INSERT ON assessment_reports
BEGIN UPDATE assessment_report_storage_usage SET used_bytes = used_bytes + NEW.byte_size WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS assessment_reports_usage_after_delete
AFTER DELETE ON assessment_reports
BEGIN UPDATE assessment_report_storage_usage SET used_bytes = MAX(0, used_bytes - OLD.byte_size) WHERE id = 1; END;
