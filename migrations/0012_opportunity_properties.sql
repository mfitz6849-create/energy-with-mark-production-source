ALTER TABLE enquiries ADD COLUMN properties_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS opportunity_properties (
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (opportunity_id, property_id),
  UNIQUE (opportunity_id, sort_order)
);

CREATE INDEX IF NOT EXISTS opportunity_properties_property_idx
  ON opportunity_properties(property_id, opportunity_id);

