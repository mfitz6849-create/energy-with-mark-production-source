CREATE TABLE IF NOT EXISTS acquisition_outreach_deliveries (
  id TEXT PRIMARY KEY,
  draft_id TEXT NOT NULL UNIQUE REFERENCES acquisition_outreach_drafts(id),
  prospect_id TEXT NOT NULL REFERENCES acquisition_prospects(id),
  campaign_id TEXT NOT NULL REFERENCES acquisition_campaigns(id),
  provider TEXT NOT NULL CHECK(provider='lark_mail'),
  status TEXT NOT NULL CHECK(status IN ('sending','sent','uncertain','held')),
  provider_draft_id TEXT,
  provider_message_id TEXT UNIQUE,
  sent_at TEXT,
  error_code TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS acquisition_deliveries_campaign_idx
  ON acquisition_outreach_deliveries(campaign_id,status,created_at);
