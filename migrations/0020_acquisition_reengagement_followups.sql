ALTER TABLE acquisition_outreach_drafts ADD COLUMN follow_up_number INTEGER NOT NULL DEFAULT 0 CHECK(follow_up_number BETWEEN 0 AND 2);
ALTER TABLE acquisition_outreach_drafts ADD COLUMN follow_up_reason TEXT;
ALTER TABLE acquisition_outreach_drafts ADD COLUMN send_after TEXT;
CREATE INDEX IF NOT EXISTS acquisition_drafts_due_idx ON acquisition_outreach_drafts(status,send_after,created_at);
