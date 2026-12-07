CREATE TABLE IF NOT EXISTS social_content_batches (
  batch_id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 3 AND 120),
  content_json TEXT NOT NULL CHECK (json_valid(content_json)),
  content_sha256 TEXT NOT NULL CHECK (length(content_sha256) = 64),
  state TEXT NOT NULL CHECK (state IN ('draft', 'approved_for_scheduling', 'cancelled')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  approved_sha256 TEXT,
  CHECK (
    (state = 'draft' AND approved_by IS NULL AND approved_at IS NULL AND approved_sha256 IS NULL)
    OR (state = 'approved_for_scheduling' AND approved_by IS NOT NULL AND approved_at IS NOT NULL AND approved_sha256 = content_sha256)
    OR state = 'cancelled'
  )
);

CREATE INDEX IF NOT EXISTS social_content_batches_state_created_idx
  ON social_content_batches (state, created_at DESC);

