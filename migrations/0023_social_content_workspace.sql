CREATE TABLE IF NOT EXISTS social_creatives (
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  concept TEXT NOT NULL CHECK (length(trim(concept)) BETWEEN 5 AND 240),
  audience TEXT NOT NULL CHECK (length(trim(audience)) BETWEEN 2 AND 120),
  objective TEXT NOT NULL CHECK (length(trim(objective)) BETWEEN 5 AND 240),
  cta_url TEXT NOT NULL,
  research_json TEXT NOT NULL CHECK (json_valid(research_json)),
  caveats_json TEXT NOT NULL CHECK (json_valid(caveats_json)),
  status TEXT NOT NULL CHECK (status IN ('brief','draft','ready','held')) DEFAULT 'brief',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (id, revision)
);

CREATE TABLE IF NOT EXISTS social_variants (
  id TEXT PRIMARY KEY,
  creative_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('facebook','instagram','linkedin','youtube','tiktok')),
  account_label TEXT NOT NULL CHECK (length(trim(account_label)) BETWEEN 2 AND 120),
  account_id TEXT NOT NULL CHECK (length(trim(account_id)) BETWEEN 2 AND 200),
  youtube_made_for_kids INTEGER CHECK (youtube_made_for_kids IN (0,1)),
  title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 200),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 20 AND 5000),
  hashtags_json TEXT NOT NULL CHECK (json_valid(hashtags_json)),
  cta_url TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image','video')),
  asset_url TEXT NOT NULL,
  asset_sha256 TEXT NOT NULL CHECK (length(asset_sha256) = 64),
  rights_basis TEXT NOT NULL CHECK (rights_basis IN ('owner_created','licensed','original_generated')),
  rights_evidence TEXT NOT NULL CHECK (length(trim(rights_evidence)) >= 8),
  alt_text TEXT NOT NULL CHECK (length(trim(alt_text)) >= 8),
  publish_at TEXT NOT NULL,
  text_sha256 TEXT NOT NULL CHECK (length(text_sha256) = 64),
  quality_json TEXT NOT NULL CHECK (json_valid(quality_json)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (creative_id, revision) REFERENCES social_creatives(id, revision),
  UNIQUE (creative_id, revision, platform)
);

CREATE TABLE IF NOT EXISTS social_batches (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending_owner_approval','approved_pending_handoff','handoff_pending','reported_unverified','held','cancelled')),
  manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
  manifest_sha256 TEXT NOT NULL CHECK (length(manifest_sha256) = 64),
  approved_by TEXT,
  approved_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((status = 'pending_owner_approval' AND approved_by IS NULL AND approved_at IS NULL) OR status <> 'pending_owner_approval')
);

CREATE TABLE IF NOT EXISTS social_batch_items (
  batch_id TEXT NOT NULL REFERENCES social_batches(id),
  item_id TEXT NOT NULL,
  creative_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  platform TEXT NOT NULL,
  item_json TEXT NOT NULL CHECK (json_valid(item_json)),
  item_sha256 TEXT NOT NULL CHECK (length(item_sha256) = 64),
  PRIMARY KEY (batch_id, item_id),
  UNIQUE (creative_id, revision, platform)
);

CREATE TABLE IF NOT EXISTS social_provider_receipts (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES social_batches(id),
  item_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('metricool','buffer','native')),
  provider_post_id TEXT NOT NULL,
  provider_url TEXT NOT NULL,
  reported_state TEXT NOT NULL CHECK (reported_state IN ('scheduled','published','removed','failed')),
  reported_at TEXT NOT NULL,
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  evidence_sha256 TEXT NOT NULL CHECK (length(evidence_sha256) = 64),
  evidence_class TEXT NOT NULL DEFAULT 'owner_reported_unverified' CHECK (evidence_class IN ('owner_reported_unverified','provider_readback_verified')),
  verified_at TEXT,
  UNIQUE (provider, provider_post_id),
  FOREIGN KEY (batch_id, item_id) REFERENCES social_batch_items(batch_id, item_id)
);

CREATE INDEX IF NOT EXISTS social_creatives_status_idx ON social_creatives(status, created_at DESC);
CREATE INDEX IF NOT EXISTS social_variants_publish_idx ON social_variants(publish_at, platform);
CREATE INDEX IF NOT EXISTS social_batches_status_idx ON social_batches(status, created_at DESC);
CREATE INDEX IF NOT EXISTS social_receipts_batch_idx ON social_provider_receipts(batch_id, reported_at DESC);

