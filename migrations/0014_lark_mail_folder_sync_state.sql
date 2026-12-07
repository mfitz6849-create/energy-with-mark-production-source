CREATE TABLE IF NOT EXISTS lark_mail_folder_sync_state (
  folder_id TEXT PRIMARY KEY,
  page_token TEXT,
  backfill_complete INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
