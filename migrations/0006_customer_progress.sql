ALTER TABLE enquiries ADD COLUMN customer_progress TEXT NOT NULL DEFAULT 'bill_needed'
  CHECK (customer_progress IN ('bill_needed', 'bill_received_processing', 'missing_pages', 'identity_or_technical_issue', 'assessment_preparing', 'awaiting_owner_review'));

ALTER TABLE enquiries ADD COLUMN customer_progress_updated_at TEXT;

CREATE INDEX IF NOT EXISTS enquiries_reference_email_idx
  ON enquiries(reference, email);

