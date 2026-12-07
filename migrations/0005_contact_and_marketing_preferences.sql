ALTER TABLE enquiries ADD COLUMN contact_preference TEXT NOT NULL DEFAULT 'email'
  CHECK (contact_preference IN ('email', 'phone', 'sms'));
ALTER TABLE enquiries ADD COLUMN marketing_consent INTEGER NOT NULL DEFAULT 0
  CHECK (marketing_consent IN (0, 1));
ALTER TABLE enquiries ADD COLUMN marketing_consent_recorded_at TEXT;
