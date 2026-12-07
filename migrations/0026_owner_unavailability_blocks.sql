CREATE TABLE IF NOT EXISTS owner_unavailability_blocks (
  id TEXT PRIMARY KEY,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  label TEXT NOT NULL CHECK (label IN ('Private commitment', 'Leave', 'Other')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  cancelled_at TEXT,
  CHECK (datetime(ends_at) > datetime(starts_at))
);

CREATE INDEX IF NOT EXISTS owner_unavailability_active_window_idx
  ON owner_unavailability_blocks(created_by, status, starts_at, ends_at);
