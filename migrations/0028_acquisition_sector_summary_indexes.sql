-- Bound the hourly native Prospect Intelligence sector rollup to eligible rows,
-- and make its correlated reply existence check use an index.
-- This preserves the query's business output and its hourly schedule.
CREATE INDEX IF NOT EXISTS acquisition_prospects_sector_summary_idx
ON acquisition_prospects(sector, contact_email, contact_basis, id)
WHERE contact_suppressed=0 AND status<>'disqualified';

CREATE INDEX IF NOT EXISTS acquisition_events_prospect_type_idx
ON acquisition_events(prospect_id, event_type);
