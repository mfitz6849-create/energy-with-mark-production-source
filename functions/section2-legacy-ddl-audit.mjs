// SQL reference fixture transcribed from canonical migrations 0001–0014.
// Used ONLY for signed-owner read-only comparison; never execute these strings.
export const expectedLegacyDDL = [
  {
    "type": "table",
    "name": "people",
    "sql": "CREATE TABLE IF NOT EXISTS people (\n  id TEXT PRIMARY KEY,\n  full_name TEXT NOT NULL,\n  email TEXT NOT NULL UNIQUE,\n  phone TEXT,\n  do_not_contact INTEGER NOT NULL DEFAULT 0,\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "table",
    "name": "opportunities",
    "sql": "CREATE TABLE IF NOT EXISTS opportunities (\n  id TEXT PRIMARY KEY,\n  person_id TEXT NOT NULL REFERENCES people(id),\n  interest TEXT NOT NULL,\n  stage TEXT NOT NULL DEFAULT 'enquiry_received',\n  next_action TEXT NOT NULL DEFAULT 'Review enquiry',\n  next_action_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "table",
    "name": "enquiries",
    "sql": "CREATE TABLE IF NOT EXISTS enquiries (\n  id TEXT PRIMARY KEY,\n  submission_id TEXT NOT NULL UNIQUE,\n  reference TEXT NOT NULL UNIQUE,\n  person_id TEXT NOT NULL REFERENCES people(id),\n  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),\n  email TEXT NOT NULL,\n  name TEXT NOT NULL,\n  phone TEXT,\n  interest TEXT NOT NULL,\n  postcode TEXT,\n  message TEXT,\n  contact_consent INTEGER NOT NULL CHECK (contact_consent = 1),\n  identity_review_required INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'new',\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "table",
    "name": "activity_events",
    "sql": "CREATE TABLE IF NOT EXISTS activity_events (\n  id TEXT PRIMARY KEY,\n  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),\n  opportunity_id TEXT NOT NULL REFERENCES opportunities(id),\n  event_type TEXT NOT NULL,\n  summary TEXT NOT NULL,\n  details_json TEXT,\n  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "index",
    "name": "enquiries_created_idx",
    "sql": "CREATE INDEX IF NOT EXISTS enquiries_created_idx ON enquiries(created_at DESC);"
  },
  {
    "type": "index",
    "name": "enquiries_email_idx",
    "sql": "CREATE INDEX IF NOT EXISTS enquiries_email_idx ON enquiries(email);"
  },
  {
    "type": "index",
    "name": "activity_enquiry_idx",
    "sql": "CREATE INDEX IF NOT EXISTS activity_enquiry_idx ON activity_events(enquiry_id, occurred_at DESC);"
  },
  {
    "type": "table",
    "name": "anonymous_analytics_events",
    "sql": "CREATE TABLE IF NOT EXISTS anonymous_analytics_events (\n  id TEXT PRIMARY KEY,\n  event_name TEXT NOT NULL CHECK (event_name IN (\n    'calculator_start',\n    'calculator_complete',\n    'assessment_selected',\n    'sunspot_selected',\n    'contact_selected'\n  )),\n  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "index",
    "name": "anonymous_analytics_events_time_idx",
    "sql": "CREATE INDEX IF NOT EXISTS anonymous_analytics_events_time_idx\n  ON anonymous_analytics_events(occurred_at DESC);"
  },
  {
    "type": "table",
    "name": "anonymous_detailed_calculator_events",
    "sql": "CREATE TABLE IF NOT EXISTS anonymous_detailed_calculator_events (\n  id TEXT PRIMARY KEY,\n  event_name TEXT NOT NULL CHECK (event_name IN (\n    'detailed_calculator_start',\n    'detailed_calculator_complete',\n    'detailed_calculator_error'\n  )),\n  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "index",
    "name": "anonymous_detailed_calculator_events_time_idx",
    "sql": "CREATE INDEX IF NOT EXISTS anonymous_detailed_calculator_events_time_idx\n  ON anonymous_detailed_calculator_events(occurred_at DESC);"
  },
  {
    "type": "table",
    "name": "anonymous_calculator_quality_events",
    "sql": "CREATE TABLE IF NOT EXISTS anonymous_calculator_quality_events (\n  id TEXT PRIMARY KEY,\n  event_name TEXT NOT NULL CHECK (event_name IN (\n    'calculator_error',\n    'calculator_pdf_download'\n  )),\n  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "index",
    "name": "anonymous_calculator_quality_events_time_idx",
    "sql": "CREATE INDEX IF NOT EXISTS anonymous_calculator_quality_events_time_idx\n  ON anonymous_calculator_quality_events(occurred_at DESC);"
  },
  {
    "type": "index",
    "name": "enquiries_reference_email_idx",
    "sql": "CREATE INDEX IF NOT EXISTS enquiries_reference_email_idx\n  ON enquiries(reference, email);"
  },
  {
    "type": "table",
    "name": "bill_document_storage_usage",
    "sql": "CREATE TABLE IF NOT EXISTS bill_document_storage_usage (\n  id INTEGER PRIMARY KEY CHECK (id = 1),\n  used_bytes INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0)\n);"
  },
  {
    "type": "table",
    "name": "bill_documents",
    "sql": "CREATE TABLE IF NOT EXISTS bill_documents (\n  id TEXT PRIMARY KEY,\n  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,\n  filename TEXT NOT NULL,\n  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),\n  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 1800000),\n  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),\n  file_bytes BLOB NOT NULL,\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  UNIQUE (enquiry_id, sha256)\n);"
  },
  {
    "type": "index",
    "name": "bill_documents_enquiry_idx",
    "sql": "CREATE INDEX IF NOT EXISTS bill_documents_enquiry_idx\n  ON bill_documents(enquiry_id, created_at);"
  },
  {
    "type": "trigger",
    "name": "bill_documents_capacity_before_insert",
    "sql": "CREATE TRIGGER IF NOT EXISTS bill_documents_capacity_before_insert\nBEFORE INSERT ON bill_documents\nWHEN (SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1) + NEW.byte_size > 300000000\nBEGIN\n  SELECT RAISE(ABORT, 'EWM_BILL_STORAGE_LIMIT');\nEND;"
  },
  {
    "type": "trigger",
    "name": "bill_documents_usage_after_insert",
    "sql": "CREATE TRIGGER IF NOT EXISTS bill_documents_usage_after_insert\nAFTER INSERT ON bill_documents\nBEGIN\n  UPDATE bill_document_storage_usage\n  SET used_bytes = used_bytes + NEW.byte_size\n  WHERE id = 1;\nEND;"
  },
  {
    "type": "trigger",
    "name": "bill_documents_usage_after_delete",
    "sql": "CREATE TRIGGER IF NOT EXISTS bill_documents_usage_after_delete\nAFTER DELETE ON bill_documents\nBEGIN\n  UPDATE bill_document_storage_usage\n  SET used_bytes = MAX(0, used_bytes - OLD.byte_size)\n  WHERE id = 1;\nEND;"
  },
  {
    "type": "table",
    "name": "lark_mail_connection",
    "sql": "CREATE TABLE IF NOT EXISTS lark_mail_connection (\n  id INTEGER PRIMARY KEY CHECK (id = 1),\n  mailbox_id TEXT NOT NULL DEFAULT 'me',\n  status TEXT NOT NULL CHECK (status IN ('connected', 'reauthorization_required', 'error')),\n  access_token_ciphertext TEXT NOT NULL,\n  access_token_iv TEXT NOT NULL,\n  refresh_token_ciphertext TEXT NOT NULL,\n  refresh_token_iv TEXT NOT NULL,\n  access_token_expires_at TEXT NOT NULL,\n  refresh_token_expires_at TEXT,\n  granted_scopes TEXT NOT NULL DEFAULT '',\n  connected_at TEXT NOT NULL,\n  last_synced_at TEXT,\n  last_error_code TEXT,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "table",
    "name": "properties",
    "sql": "CREATE TABLE IF NOT EXISTS properties (\n  id TEXT PRIMARY KEY,\n  person_id TEXT NOT NULL REFERENCES people(id),\n  property_type TEXT NOT NULL CHECK (property_type IN ('home', 'apartment', 'business', 'farm', 'club', 'multi_site', 'other')),\n  property_name TEXT,\n  address_line TEXT,\n  suburb TEXT,\n  state TEXT CHECK (state IS NULL OR state IN ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA')),\n  postcode TEXT CHECK (postcode IS NULL OR length(postcode) = 4),\n  match_key TEXT,\n  match_status TEXT NOT NULL DEFAULT 'unverified' CHECK (match_status IN ('unverified', 'owner_verified', 'needs_review')),\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "index",
    "name": "properties_person_match_idx",
    "sql": "CREATE INDEX IF NOT EXISTS properties_person_match_idx ON properties(person_id, property_type, match_key);"
  },
  {
    "type": "index",
    "name": "opportunities_property_idx",
    "sql": "CREATE INDEX IF NOT EXISTS opportunities_property_idx ON opportunities(property_id);"
  },
  {
    "type": "table",
    "name": "lark_mail_messages",
    "sql": "CREATE TABLE IF NOT EXISTS lark_mail_messages (\n  message_id TEXT PRIMARY KEY,\n  thread_id TEXT,\n  folder_id TEXT NOT NULL DEFAULT 'INBOX',\n  subject TEXT NOT NULL DEFAULT '',\n  from_email TEXT NOT NULL DEFAULT '',\n  from_name TEXT NOT NULL DEFAULT '',\n  to_json TEXT NOT NULL DEFAULT '[]',\n  received_at TEXT,\n  body_text TEXT NOT NULL DEFAULT '',\n  attachments_json TEXT NOT NULL DEFAULT '[]',\n  person_id TEXT REFERENCES people(id),\n  enquiry_id TEXT REFERENCES enquiries(id),\n  synced_at TEXT NOT NULL\n);"
  },
  {
    "type": "index",
    "name": "lark_mail_messages_received_idx",
    "sql": "CREATE INDEX IF NOT EXISTS lark_mail_messages_received_idx\n  ON lark_mail_messages(folder_id, received_at DESC);"
  },
  {
    "type": "index",
    "name": "lark_mail_messages_contact_idx",
    "sql": "CREATE INDEX IF NOT EXISTS lark_mail_messages_contact_idx\n  ON lark_mail_messages(person_id, received_at DESC);"
  },
  {
    "type": "table",
    "name": "opportunity_properties",
    "sql": "CREATE TABLE IF NOT EXISTS opportunity_properties (\n  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,\n  property_id TEXT NOT NULL REFERENCES properties(id),\n  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),\n  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (opportunity_id, property_id),\n  UNIQUE (opportunity_id, sort_order)\n);"
  },
  {
    "type": "index",
    "name": "opportunity_properties_property_idx",
    "sql": "CREATE INDEX IF NOT EXISTS opportunity_properties_property_idx\n  ON opportunity_properties(property_id, opportunity_id);"
  },
  {
    "type": "table",
    "name": "legacy_business_records",
    "sql": "CREATE TABLE IF NOT EXISTS legacy_business_records (\n  id TEXT PRIMARY KEY,\n  source_customer_id TEXT NOT NULL UNIQUE,\n  full_name TEXT NOT NULL,\n  email TEXT NOT NULL,\n  phone TEXT,\n  legacy_stage TEXT NOT NULL,\n  legacy_next_action TEXT,\n  contact_permission_status TEXT NOT NULL DEFAULT 'unknown'\n    CHECK (contact_permission_status IN ('unknown', 'not_recorded', 'verified')),\n  do_not_contact INTEGER NOT NULL DEFAULT 1 CHECK (do_not_contact = 1),\n  source_system TEXT NOT NULL,\n  source_record_ids_json TEXT NOT NULL DEFAULT '[]',\n  source_data_json TEXT NOT NULL DEFAULT '{}',\n  source_sha256 TEXT NOT NULL CHECK (length(source_sha256) = 64),\n  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  },
  {
    "type": "index",
    "name": "legacy_business_records_name_idx",
    "sql": "CREATE INDEX IF NOT EXISTS legacy_business_records_name_idx\n  ON legacy_business_records(full_name COLLATE NOCASE, updated_at DESC);"
  },
  {
    "type": "index",
    "name": "legacy_business_records_email_idx",
    "sql": "CREATE INDEX IF NOT EXISTS legacy_business_records_email_idx\n  ON legacy_business_records(email COLLATE NOCASE);"
  },
  {
    "type": "table",
    "name": "lark_mail_folder_sync_state",
    "sql": "CREATE TABLE IF NOT EXISTS lark_mail_folder_sync_state (\n  folder_id TEXT PRIMARY KEY,\n  page_token TEXT,\n  backfill_complete INTEGER NOT NULL DEFAULT 0,\n  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n);"
  }
];
export const expectedLegacyAlterColumns = [
  {
    "table": "enquiries",
    "sql": "contact_preference TEXT NOT NULL DEFAULT 'email'\n  CHECK (contact_preference IN ('email', 'phone', 'sms'))"
  },
  {
    "table": "enquiries",
    "sql": "marketing_consent INTEGER NOT NULL DEFAULT 0\n  CHECK (marketing_consent IN (0, 1))"
  },
  {
    "table": "enquiries",
    "sql": "marketing_consent_recorded_at TEXT"
  },
  {
    "table": "enquiries",
    "sql": "customer_progress TEXT NOT NULL DEFAULT 'bill_needed'\n  CHECK (customer_progress IN ('bill_needed', 'bill_received_processing', 'missing_pages', 'identity_or_technical_issue', 'assessment_preparing', 'awaiting_owner_review'))"
  },
  {
    "table": "enquiries",
    "sql": "customer_progress_updated_at TEXT"
  },
  {
    "table": "enquiries",
    "sql": "bill_storage_consent INTEGER NOT NULL DEFAULT 0\n  CHECK (bill_storage_consent IN (0, 1))"
  },
  {
    "table": "enquiries",
    "sql": "bill_storage_consent_recorded_at TEXT"
  },
  {
    "table": "opportunities",
    "sql": "property_id TEXT REFERENCES properties(id)"
  },
  {
    "table": "enquiries",
    "sql": "property_type TEXT"
  },
  {
    "table": "enquiries",
    "sql": "property_name TEXT"
  },
  {
    "table": "enquiries",
    "sql": "property_address TEXT"
  },
  {
    "table": "enquiries",
    "sql": "property_suburb TEXT"
  },
  {
    "table": "enquiries",
    "sql": "property_state TEXT"
  },
  {
    "table": "enquiries",
    "sql": "calculator_snapshot_json TEXT"
  },
  {
    "table": "enquiries",
    "sql": "properties_json TEXT NOT NULL DEFAULT '[]'"
  }
];
export const sourceMigrationFilenames = [
  "0001_initial.sql",
  "0002_anonymous_calculator_events.sql",
  "0003_detailed_calculator_events.sql",
  "0004_calculator_quality_events.sql",
  "0005_contact_and_marketing_preferences.sql",
  "0006_customer_progress.sql",
  "0007_bill_documents.sql",
  "0008_lark_mail_connection.sql",
  "0009_properties.sql",
  "0010_enquiry_calculator_snapshot.sql",
  "0011_lark_mail_messages.sql",
  "0012_opportunity_properties.sql",
  "0013_legacy_business_records.sql",
  "0014_lark_mail_folder_sync_state.sql"
];

// Compare SQL tokens, not character spacing. SQLite legitimately rewrites
// CREATE statements (e.g. removing IF NOT EXISTS or formatting + / -).
// Quoted strings/identifiers stay intact: whitespace or changed operators
// *inside* them must never be ignored by this integrity check.
export function normalizeStoredSchema(sql) {
  const source = String(sql ?? "");
  const tokens = [];
  for (let i = 0; i < source.length;) {
    const remainder = source.slice(i);
    const whitespace = /^\s+/.exec(remainder);
    if (whitespace) { i += whitespace[0].length; continue; }
    if (remainder.startsWith("--")) {
      const end = source.indexOf("\n", i + 2);
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    if (remainder.startsWith("/*")) {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) { tokens.push(remainder); break; }
      i = end + 2;
      continue;
    }
    const first = source[i];
    if (first === "'" || first === '"' || first === String.fromCharCode(96) || first === "[") {
      const close = first === "[" ? "]" : first;
      let j = i + 1;
      while (j < source.length) {
        if (source[j] === close) {
          if (source[j + 1] === close) { j += 2; continue; }
          j++;
          break;
        }
        j++;
      }
      tokens.push(source.slice(i, j));
      i = j;
      continue;
    }
    const identifier = /^[A-Za-z_][A-Za-z_0-9]*/.exec(remainder);
    if (identifier) {
      tokens.push(identifier[0].toLowerCase());
      i += identifier[0].length;
      continue;
    }
    const number = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(remainder);
    if (number) {
      tokens.push(number[0].toLowerCase());
      i += number[0].length;
      continue;
    }
    const composite = /^(?:->>|<=|>=|!=|<>|\|\||<<|>>|->)/.exec(remainder);
    if (composite) {
      tokens.push(composite[0]);
      i += composite[0].length;
      continue;
    }
    tokens.push(first);
    i++;
  }
  // Only strip the optional clause in the CREATE statement, not in literals
  // or nested SQL expressions.
  const kind = tokens[1] === "unique" ? tokens[2] : tokens[1];
  const optionalAt = tokens[1] === "unique" ? 3 : 2;
  if (tokens[0] === "create" && ["table", "index", "trigger"].includes(kind) &&
      tokens[optionalAt] === "if" && tokens[optionalAt + 1] === "not" &&
      tokens[optionalAt + 2] === "exists") {
    tokens.splice(optionalAt, 3);
  }
  if (tokens[tokens.length - 1] === ";") tokens.pop();
  return tokens.join(" ");
}

export async function auditLegacyDDLIntegrity(db) {
  if (!db || typeof db.prepare !== "function") throw Error("legacy_ddl_db_binding_missing");
  const names = expectedLegacyDDL.map(item => item.name);
  const query = "SELECT name, type, sql FROM sqlite_master WHERE name IN (" +
    names.map(() => "?").join(",") + ")";
  const rowset = await db.prepare(query).bind(...names).all();
  const actual = new Map((rowset.results ?? []).map(row => [String(row.name), row]));
  const discrepancies = [];
  const alterByTable = new Map();
  for (const addition of expectedLegacyAlterColumns) {
    const columns = alterByTable.get(addition.table) ?? [];
    columns.push(addition.sql);
    alterByTable.set(addition.table,columns);
  }
  for (const expected of expectedLegacyDDL) {
    const item = actual.get(expected.name);
    if (!item || String(item.type) !== expected.type || !item.sql) {
      discrepancies.push(expected.name);
      continue;
    }
    const got = normalizeStoredSchema(item.sql);
    const canonical = normalizeStoredSchema(expected.sql);
    const additions = alterByTable.get(expected.name) ?? [];
    if (additions.length === 0) {
      if (got !== canonical) discrepancies.push(expected.name);
    } else {
      // SQLite rewrites sqlite_master CREATE TABLE text on each ADD COLUMN.
      // Reconstruct the expected ordered additions, rather than merely looking
      // for required substrings (which could overlook unexpected extra columns).
      if (!canonical.endsWith(")")) {
        discrepancies.push(expected.name);
        continue;
      }
      const expanded = canonical.slice(0, -1).trimEnd() + " , " +
        additions.map(normalizeStoredSchema).join(" , ") + " )";
      if (got !== expanded) discrepancies.push(expected.name);
    }
  }
  // Report only the three canonical bill-storage triggers that failed comparison.
  // This is owner-authenticated schema metadata, never customer records or SQL input.
  const triggerDefinitions = expectedLegacyDDL
    .filter(item => item.type === "trigger" && discrepancies.includes(item.name))
    .map(item => ({
      name: item.name,
      expected_sql: item.sql,
      actual_sql: String(actual.get(item.name)?.sql ?? "").slice(0, 4096),
      expected_normalized: normalizeStoredSchema(item.sql),
      actual_normalized: normalizeStoredSchema(actual.get(item.name)?.sql)
    }));
  return {
    trigger_definitions: triggerDefinitions,
    ddl_matches: discrepancies.length===0,
    expected_objects: expectedLegacyDDL.length,
    matching_ddl: expectedLegacyDDL.length-discrepancies.length,
    ddl_mismatches: discrepancies,
    read_only: true,
    // A matching schema is NOT proof that historical migration files ran.
    historical_execution_proven: false
  };
}
