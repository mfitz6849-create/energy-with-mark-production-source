CREATE TABLE IF NOT EXISTS properties (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  property_type TEXT NOT NULL CHECK (property_type IN ('home', 'apartment', 'business', 'farm', 'club', 'multi_site', 'other')),
  property_name TEXT,
  address_line TEXT,
  suburb TEXT,
  state TEXT CHECK (state IS NULL OR state IN ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA')),
  postcode TEXT CHECK (postcode IS NULL OR length(postcode) = 4),
  match_key TEXT,
  match_status TEXT NOT NULL DEFAULT 'unverified' CHECK (match_status IN ('unverified', 'owner_verified', 'needs_review')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE opportunities ADD COLUMN property_id TEXT REFERENCES properties(id);
ALTER TABLE enquiries ADD COLUMN property_type TEXT;
ALTER TABLE enquiries ADD COLUMN property_name TEXT;
ALTER TABLE enquiries ADD COLUMN property_address TEXT;
ALTER TABLE enquiries ADD COLUMN property_suburb TEXT;
ALTER TABLE enquiries ADD COLUMN property_state TEXT;
CREATE INDEX IF NOT EXISTS properties_person_match_idx ON properties(person_id, property_type, match_key);
CREATE INDEX IF NOT EXISTS opportunities_property_idx ON opportunities(property_id);

