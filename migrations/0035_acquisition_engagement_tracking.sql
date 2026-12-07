-- First-party, minimal outreach engagement signals. Open/click detection is an estimate.
-- No IP addresses, user agents, cookies, tracking identifiers or form answers are stored here.
-- Old sent mail is left untouched, and these tables confer no sending authority.
CREATE TABLE IF NOT EXISTS acquisition_message_tracking (
 token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64),
 draft_id TEXT NOT NULL UNIQUE REFERENCES acquisition_outreach_drafts(id),
 prospect_id TEXT NOT NULL REFERENCES acquisition_prospects(id),
 campaign_id TEXT NOT NULL REFERENCES acquisition_campaigns(id),
 sector TEXT NOT NULL,
 subject_style TEXT NOT NULL,
 cta_variant TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS acquisition_tracking_campaign_idx
 ON acquisition_message_tracking(campaign_id,created_at);
CREATE TABLE IF NOT EXISTS acquisition_message_engagement_events (
 token_hash TEXT NOT NULL REFERENCES acquisition_message_tracking(token_hash),
 event_kind TEXT NOT NULL CHECK(event_kind IN ('open_signal','proxy_open','click_signal','scanner_click')),
 melbourne_day TEXT NOT NULL,
 occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(token_hash,event_kind,melbourne_day)
);
CREATE INDEX IF NOT EXISTS acquisition_engagement_kind_day_idx
 ON acquisition_message_engagement_events(event_kind,melbourne_day);
CREATE TABLE IF NOT EXISTS acquisition_message_conversions (
 submission_id TEXT PRIMARY KEY,
 enquiry_id TEXT NOT NULL,
 prospect_id TEXT NOT NULL REFERENCES acquisition_prospects(id),
 campaign_id TEXT NOT NULL REFERENCES acquisition_campaigns(id),
 conversion_kind TEXT NOT NULL CHECK(conversion_kind IN ('assessment_requested','website_enquiry')),
 attribution_basis TEXT NOT NULL DEFAULT 'exact_submitted_email_and_unique_recent_send',
 recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS acquisition_conversions_campaign_idx
 ON acquisition_message_conversions(campaign_id,recorded_at);
