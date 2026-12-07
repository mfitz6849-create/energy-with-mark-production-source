ALTER TABLE enquiries ADD COLUMN bill_storage_consent INTEGER NOT NULL DEFAULT 0
  CHECK (bill_storage_consent IN (0, 1));

ALTER TABLE enquiries ADD COLUMN bill_storage_consent_recorded_at TEXT;

CREATE TABLE IF NOT EXISTS bill_document_storage_usage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  used_bytes INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0)
);

INSERT OR IGNORE INTO bill_document_storage_usage (id, used_bytes) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS bill_documents (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 1800000),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  file_bytes BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (enquiry_id, sha256)
);

CREATE INDEX IF NOT EXISTS bill_documents_enquiry_idx
  ON bill_documents(enquiry_id, created_at);

CREATE TRIGGER IF NOT EXISTS bill_documents_capacity_before_insert
BEFORE INSERT ON bill_documents
WHEN (SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1) + NEW.byte_size > 300000000
BEGIN
  SELECT RAISE(ABORT, 'EWM_BILL_STORAGE_LIMIT');
END;

CREATE TRIGGER IF NOT EXISTS bill_documents_usage_after_insert
AFTER INSERT ON bill_documents
BEGIN
  UPDATE bill_document_storage_usage
  SET used_bytes = used_bytes + NEW.byte_size
  WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS bill_documents_usage_after_delete
AFTER DELETE ON bill_documents
BEGIN
  UPDATE bill_document_storage_usage
  SET used_bytes = MAX(0, used_bytes - OLD.byte_size)
  WHERE id = 1;
END;
