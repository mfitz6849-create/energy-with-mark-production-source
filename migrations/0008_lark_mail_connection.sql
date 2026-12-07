CREATE TABLE IF NOT EXISTS lark_mail_connection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mailbox_id TEXT NOT NULL DEFAULT 'me',
  status TEXT NOT NULL CHECK (status IN ('connected', 'reauthorization_required', 'error')),
  access_token_ciphertext TEXT NOT NULL,
  access_token_iv TEXT NOT NULL,
  refresh_token_ciphertext TEXT NOT NULL,
  refresh_token_iv TEXT NOT NULL,
  access_token_expires_at TEXT NOT NULL,
  refresh_token_expires_at TEXT,
  granted_scopes TEXT NOT NULL DEFAULT '',
  connected_at TEXT NOT NULL,
  last_synced_at TEXT,
  last_error_code TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
