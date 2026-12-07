// Generated from exact canonical migrations 0001–0014.
// This is strictly a read-only schema inventory, NOT a repair executor.
// Existence/columns never establish that a migration actually ran.
export const legacyBaselineObjects = [
  {
    "type": "table",
    "name": "people"
  },
  {
    "type": "table",
    "name": "opportunities"
  },
  {
    "type": "table",
    "name": "enquiries"
  },
  {
    "type": "table",
    "name": "activity_events"
  },
  {
    "type": "index",
    "name": "enquiries_created_idx"
  },
  {
    "type": "index",
    "name": "enquiries_email_idx"
  },
  {
    "type": "index",
    "name": "activity_enquiry_idx"
  },
  {
    "type": "table",
    "name": "anonymous_analytics_events"
  },
  {
    "type": "index",
    "name": "anonymous_analytics_events_time_idx"
  },
  {
    "type": "table",
    "name": "anonymous_detailed_calculator_events"
  },
  {
    "type": "index",
    "name": "anonymous_detailed_calculator_events_time_idx"
  },
  {
    "type": "table",
    "name": "anonymous_calculator_quality_events"
  },
  {
    "type": "index",
    "name": "anonymous_calculator_quality_events_time_idx"
  },
  {
    "type": "index",
    "name": "enquiries_reference_email_idx"
  },
  {
    "type": "table",
    "name": "bill_document_storage_usage"
  },
  {
    "type": "table",
    "name": "bill_documents"
  },
  {
    "type": "index",
    "name": "bill_documents_enquiry_idx"
  },
  {
    "type": "trigger",
    "name": "bill_documents_capacity_before_insert"
  },
  {
    "type": "trigger",
    "name": "bill_documents_usage_after_insert"
  },
  {
    "type": "trigger",
    "name": "bill_documents_usage_after_delete"
  },
  {
    "type": "table",
    "name": "lark_mail_connection"
  },
  {
    "type": "table",
    "name": "properties"
  },
  {
    "type": "index",
    "name": "properties_person_match_idx"
  },
  {
    "type": "index",
    "name": "opportunities_property_idx"
  },
  {
    "type": "table",
    "name": "lark_mail_messages"
  },
  {
    "type": "index",
    "name": "lark_mail_messages_received_idx"
  },
  {
    "type": "index",
    "name": "lark_mail_messages_contact_idx"
  },
  {
    "type": "table",
    "name": "opportunity_properties"
  },
  {
    "type": "index",
    "name": "opportunity_properties_property_idx"
  },
  {
    "type": "table",
    "name": "legacy_business_records"
  },
  {
    "type": "index",
    "name": "legacy_business_records_name_idx"
  },
  {
    "type": "index",
    "name": "legacy_business_records_email_idx"
  },
  {
    "type": "table",
    "name": "lark_mail_folder_sync_state"
  }
];
export const legacyBaselineColumns = {
  "people": [
    "id",
    "full_name",
    "email",
    "phone",
    "do_not_contact",
    "created_at"
  ],
  "opportunities": [
    "id",
    "person_id",
    "interest",
    "stage",
    "next_action",
    "next_action_at",
    "created_at",
    "updated_at",
    "property_id"
  ],
  "enquiries": [
    "id",
    "submission_id",
    "reference",
    "person_id",
    "opportunity_id",
    "email",
    "name",
    "phone",
    "interest",
    "postcode",
    "message",
    "contact_consent",
    "identity_review_required",
    "status",
    "created_at",
    "updated_at",
    "contact_preference",
    "marketing_consent",
    "marketing_consent_recorded_at",
    "customer_progress",
    "customer_progress_updated_at",
    "bill_storage_consent",
    "bill_storage_consent_recorded_at",
    "property_type",
    "property_name",
    "property_address",
    "property_suburb",
    "property_state",
    "calculator_snapshot_json",
    "properties_json"
  ],
  "activity_events": [
    "id",
    "enquiry_id",
    "opportunity_id",
    "event_type",
    "summary",
    "details_json",
    "occurred_at"
  ],
  "anonymous_analytics_events": [
    "id",
    "event_name",
    "occurred_at"
  ],
  "anonymous_detailed_calculator_events": [
    "id",
    "event_name",
    "occurred_at"
  ],
  "anonymous_calculator_quality_events": [
    "id",
    "event_name",
    "occurred_at"
  ],
  "bill_document_storage_usage": [
    "id",
    "used_bytes"
  ],
  "bill_documents": [
    "id",
    "enquiry_id",
    "filename",
    "mime_type",
    "byte_size",
    "sha256",
    "file_bytes",
    "created_at"
  ],
  "lark_mail_connection": [
    "id",
    "mailbox_id",
    "status",
    "access_token_ciphertext",
    "access_token_iv",
    "refresh_token_ciphertext",
    "refresh_token_iv",
    "access_token_expires_at",
    "refresh_token_expires_at",
    "granted_scopes",
    "connected_at",
    "last_synced_at",
    "last_error_code",
    "updated_at"
  ],
  "properties": [
    "id",
    "person_id",
    "property_type",
    "property_name",
    "address_line",
    "suburb",
    "state",
    "postcode",
    "match_key",
    "match_status",
    "created_at",
    "updated_at"
  ],
  "lark_mail_messages": [
    "message_id",
    "thread_id",
    "folder_id",
    "subject",
    "from_email",
    "from_name",
    "to_json",
    "received_at",
    "body_text",
    "attachments_json",
    "person_id",
    "enquiry_id",
    "synced_at"
  ],
  "opportunity_properties": [
    "opportunity_id",
    "property_id",
    "sort_order",
    "created_at"
  ],
  "legacy_business_records": [
    "id",
    "source_customer_id",
    "full_name",
    "email",
    "phone",
    "legacy_stage",
    "legacy_next_action",
    "contact_permission_status",
    "do_not_contact",
    "source_system",
    "source_record_ids_json",
    "source_data_json",
    "source_sha256",
    "imported_at",
    "updated_at"
  ],
  "lark_mail_folder_sync_state": [
    "folder_id",
    "page_token",
    "backfill_complete",
    "updated_at"
  ]
};

const legacyNames = [...legacyBaselineObjects.map(o => o.name), "d1_migrations"];
function normaliseDefault(value) {
  return String(value ?? "").replace(/[()\s'"]/g, "").toLowerCase();
}

export async function auditLegacySection2Baseline(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("legacy_audit_db_binding_missing");
  const rows = await db.prepare(
    "SELECT name, type FROM sqlite_master WHERE name IN (" + legacyNames.map(() => "?").join(",") + ")"
  ).bind(...legacyNames).all();
  const present = new Map((rows.results ?? []).map(row => [String(row.name), String(row.type)]));
  const missingObjects = legacyBaselineObjects.filter(o => present.get(o.name) !== o.type)
    .map(o => o.name);
  const missingColumns = [];
  let larkShapeValid = present.get("lark_mail_folder_sync_state") === "table";
  for (const [table, required] of Object.entries(legacyBaselineColumns)) {
    if (present.get(table) !== "table") continue;
    // Identifiers are static from the reviewed migration manifest.
    const details = await db.prepare("PRAGMA table_info(" + table + ")").all();
    const columnDetails = details.results ?? [];
    const actual = new Map(columnDetails.map(c => [String(c.name), c]));
    for (const name of required) {
      if (!actual.has(name)) missingColumns.push(table + "." + name);
    }
    if (table === "lark_mail_folder_sync_state") {
      const expected = [
        {name:"folder_id",type:"TEXT",pk:1,notnull:0,defaultValue:""},
        {name:"page_token",type:"TEXT",pk:0,notnull:0,defaultValue:""},
        {name:"backfill_complete",type:"INTEGER",pk:0,notnull:1,defaultValue:"0"},
        {name:"updated_at",type:"TEXT",pk:0,notnull:1,defaultValue:"current_timestamp"}
      ];
      larkShapeValid = columnDetails.length === expected.length && expected.every(c => {
        const a = actual.get(c.name);
        return !!a && String(a.type).toUpperCase() === c.type &&
          Number(a.pk) === c.pk && Number(a.notnull) === c.notnull &&
          normaliseDefault(a.dflt_value) === c.defaultValue;
      });
    }
  }
  const legacyLedgerMissing = present.get("d1_migrations") !== "table";
  return {
    status: missingObjects.length === 0 && missingColumns.length === 0 && larkShapeValid
      ? "baseline_objects_present" : "baseline_incomplete_or_incompatible",
    legacy_ledger_missing: legacyLedgerMissing,
    expected_objects: legacyBaselineObjects.length,
    matching_objects: legacyBaselineObjects.length - missingObjects.length,
    missing_objects: missingObjects,
    missing_columns: missingColumns,
    lark_0014_table_shape_matches: larkShapeValid,
    read_only: true,
    // Even if all named objects are present, detailed SQL constraints and prior
    // historical execution still require a separate audited reconciliation.
    can_automatically_adopt_migrations: false
  };
}
