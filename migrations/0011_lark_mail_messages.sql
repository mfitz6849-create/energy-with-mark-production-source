CREATE TABLE IF NOT EXISTS lark_mail_messages (
  message_id TEXT PRIMARY KEY,
  thread_id TEXT,
  folder_id TEXT NOT NULL DEFAULT 'INBOX',
  subject TEXT NOT NULL DEFAULT '',
  from_email TEXT NOT NULL DEFAULT '',
  from_name TEXT NOT NULL DEFAULT '',
  to_json TEXT NOT NULL DEFAULT '[]',
  received_at TEXT,
  body_text TEXT NOT NULL DEFAULT '',
  attachments_json TEXT NOT NULL DEFAULT '[]',
  person_id TEXT REFERENCES people(id),
  enquiry_id TEXT REFERENCES enquiries(id),
  synced_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS lark_mail_messages_received_idx
  ON lark_mail_messages(folder_id, received_at DESC);
CREATE INDEX IF NOT EXISTS lark_mail_messages_contact_idx
  ON lark_mail_messages(person_id, received_at DESC);

