CREATE TABLE bill_documents_v2 (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif')),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 1800000),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  file_bytes BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (enquiry_id, sha256)
);

INSERT INTO bill_documents_v2 (id, enquiry_id, filename, mime_type, byte_size, sha256, file_bytes, created_at)
SELECT id, enquiry_id, filename, mime_type, byte_size, sha256, file_bytes, created_at
FROM bill_documents;

DROP TABLE bill_documents;
ALTER TABLE bill_documents_v2 RENAME TO bill_documents;

CREATE INDEX bill_documents_enquiry_idx
  ON bill_documents(enquiry_id, created_at);

CREATE TRIGGER bill_documents_capacity_before_insert
BEFORE INSERT ON bill_documents
WHEN (SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1) + NEW.byte_size > 300000000
BEGIN
  SELECT RAISE(ABORT, 'EWM_BILL_STORAGE_LIMIT');
END;

CREATE TRIGGER bill_documents_usage_after_insert
AFTER INSERT ON bill_documents
BEGIN
  UPDATE bill_document_storage_usage
  SET used_bytes = used_bytes + NEW.byte_size
  WHERE id = 1;
END;

CREATE TRIGGER bill_documents_usage_after_delete
AFTER DELETE ON bill_documents
BEGIN
  UPDATE bill_document_storage_usage
  SET used_bytes = MAX(0, used_bytes - OLD.byte_size)
  WHERE id = 1;
END;
