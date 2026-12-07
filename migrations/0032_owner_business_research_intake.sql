-- Manual owner discoveries are unverified research requests, NEVER approved prospect/contact facts.
-- Separate from acquisition_prospects to preserve the original source/date/permission gate.
CREATE TABLE IF NOT EXISTS acquisition_owner_business_intake (
 id TEXT PRIMARY KEY,
 submission_token TEXT NOT NULL UNIQUE,
 organization_name TEXT NOT NULL CHECK(length(trim(organization_name)) BETWEEN 2 AND 160),
 normalized_name TEXT NOT NULL,
 website_url TEXT,
 business_email TEXT,
 contact_phone TEXT,
 address_text TEXT,
 discovery_source TEXT CHECK(discovery_source IS NULL OR discovery_source IN ('in_person','recommendation','website','event','other')),
 locality TEXT,
 state TEXT CHECK(state IS NULL OR state IN ('ACT','NSW','NT','QLD','SA','TAS','VIC','WA')),
 sector_hint TEXT CHECK(sector_hint IS NULL OR sector_hint IN ('business','industrial','farm','club','community','partner')),
 owner_notes TEXT NOT NULL DEFAULT '' CHECK(length(owner_notes)<=1600),
 preferred_campaign_id TEXT,
 preferred_campaign_name TEXT,
 status TEXT NOT NULL DEFAULT 'pending_research' CHECK(status IN ('pending_research','researching','identity_hold','research_complete','linked_existing')),
 linked_prospect_id TEXT REFERENCES acquisition_prospects(id),
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS owner_business_intake_status_created_idx ON acquisition_owner_business_intake(status,created_at DESC);
CREATE INDEX IF NOT EXISTS owner_business_intake_name_idx ON acquisition_owner_business_intake(normalized_name);
CREATE INDEX IF NOT EXISTS owner_business_intake_link_idx ON acquisition_owner_business_intake(linked_prospect_id);
