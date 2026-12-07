CREATE TABLE IF NOT EXISTS proposal_document_storage_usage (
  id INTEGER PRIMARY KEY CHECK (id=1),
  used_bytes INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0)
);
INSERT OR IGNORE INTO proposal_document_storage_usage (id, used_bytes) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS proposal_documents (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
  opensolar_project_id TEXT NOT NULL,
  proposal_version TEXT NOT NULL,
  filename TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (length(sha256)=64),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 1800000),
  file_bytes BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(enquiry_id, opensolar_project_id, proposal_version)
);
CREATE INDEX IF NOT EXISTS proposal_documents_enquiry_idx ON proposal_documents(enquiry_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS proposal_documents_capacity_before_insert
BEFORE INSERT ON proposal_documents
WHEN (SELECT used_bytes FROM proposal_document_storage_usage WHERE id=1) + NEW.byte_size > 50000000
BEGIN
  SELECT RAISE(ABORT, 'EWM_PROPOSAL_STORAGE_LIMIT');
END;
CREATE TRIGGER IF NOT EXISTS proposal_documents_usage_after_insert
AFTER INSERT ON proposal_documents
BEGIN
  UPDATE proposal_document_storage_usage SET used_bytes=used_bytes+NEW.byte_size WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS proposal_documents_usage_after_delete
AFTER DELETE ON proposal_documents
BEGIN
  UPDATE proposal_document_storage_usage SET used_bytes=MAX(0,used_bytes-OLD.byte_size) WHERE id=1;
END;
