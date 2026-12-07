-- Bounded campaign-specific owner approval queue, no whole-prospect scans.
-- Source requirements and the frozen legal/contact-ready rules are unchanged.
CREATE INDEX IF NOT EXISTS acquisition_drafts_campaign_preview_idx
 ON acquisition_outreach_drafts(campaign_id,created_by,status,created_at DESC);
CREATE INDEX IF NOT EXISTS acquisition_deliveries_campaign_recent_idx
 ON acquisition_outreach_deliveries(campaign_id,status,created_at DESC);
