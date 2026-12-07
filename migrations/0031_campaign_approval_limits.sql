-- Align the existing campaign approval table with the already-approved
-- existing policy (120 future drafts per cycle, 20 drafts per day).
-- Preserve every existing approval row, including owner, timestamps, scope,
-- original sample JSON and safety statuses. Does NOT change contact-ready evidence.
CREATE TABLE IF NOT EXISTS ewm_campaign_autopilot_v2 (
 campaign_id TEXT PRIMARY KEY,
 sector TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('active','paused','expired')),
 objective TEXT NOT NULL,
 cta_url TEXT NOT NULL,
 template_version TEXT NOT NULL,
 approved_sample_json TEXT NOT NULL,
 approved_by TEXT NOT NULL,
 approved_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 max_new_drafts INTEGER NOT NULL CHECK(max_new_drafts BETWEEN 1 AND 120),
 max_daily_drafts INTEGER NOT NULL CHECK(max_daily_drafts BETWEEN 1 AND 20),
 source_restriction TEXT NOT NULL DEFAULT 'public_business_source',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO ewm_campaign_autopilot_v2
(campaign_id,sector,status,objective,cta_url,template_version,
 approved_sample_json,approved_by,approved_at,expires_at,max_new_drafts,
 max_daily_drafts,source_restriction,updated_at)
SELECT campaign_id,sector,status,objective,cta_url,template_version,
 approved_sample_json,approved_by,approved_at,expires_at,max_new_drafts,
 max_daily_drafts,source_restriction,updated_at
FROM ewm_campaign_autopilot;
DROP TABLE ewm_campaign_autopilot;
ALTER TABLE ewm_campaign_autopilot_v2 RENAME TO ewm_campaign_autopilot;
