-- Direct native publishing is independent of CRM approval. These rows are
-- AFTER-THE-FACT Work/owner reports and must never trigger provider action.
CREATE TABLE IF NOT EXISTS social_native_schedule_receipts (
 id TEXT PRIMARY KEY,
 provider TEXT NOT NULL,
 platform TEXT NOT NULL CHECK(platform IN ('facebook','instagram','tiktok','youtube','linkedin')),
 account_id TEXT NOT NULL,
 provider_post_id TEXT NOT NULL,
 source_id TEXT NOT NULL DEFAULT '',
 source_sha256 TEXT NOT NULL DEFAULT '',
 caption_sha256 TEXT NOT NULL DEFAULT '',
 scheduled_at TEXT NOT NULL,
 reported_state TEXT NOT NULL CHECK(reported_state IN ('scheduled','published','failed')),
 evidence_class TEXT NOT NULL DEFAULT 'work_reported_native_ui_unverified',
 provider_url TEXT,
 checked_at TEXT NOT NULL,
 recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 evidence_json TEXT NOT NULL CHECK(json_valid(evidence_json)),
 UNIQUE(provider,platform,account_id,provider_post_id)
);
CREATE INDEX IF NOT EXISTS idx_native_schedule_time ON social_native_schedule_receipts(scheduled_at,platform);
CREATE INDEX IF NOT EXISTS idx_native_schedule_source ON social_native_schedule_receipts(source_sha256,platform);
