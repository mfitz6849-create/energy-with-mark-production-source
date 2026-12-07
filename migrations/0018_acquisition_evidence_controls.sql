ALTER TABLE acquisition_prospects ADD COLUMN contact_address_source_url TEXT;
ALTER TABLE acquisition_prospects ADD COLUMN contact_expectation_evidence TEXT;
ALTER TABLE acquisition_events ADD COLUMN evidence_class TEXT NOT NULL DEFAULT 'owner_reported'
  CHECK(evidence_class IN ('owner_reported','provider_confirmed','customer_confirmed'));
