// Read-only proof of pre-existing customer row preservation across a controlled
// assessment upload. Never queries a database, modifies data, or prints row bytes.
import { createHmac, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const PROTECTED_TABLES = Object.freeze([
  "people", "enquiries", "opportunities", "properties", "opportunity_properties",
  "bill_documents", "lark_mail_messages", "activity_events",
  "assessment_reports", "proposal_documents",
  "assessment_delivery_queue", "assessment_delivery_receipts",
]);
export const SNAPSHOT_SCHEMA = "ewm-d1-original-rows-read-only/v1";
const isRecord = v => v !== null && typeof v === "object" && !Array.isArray(v);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (isRecord(value)) {
    const ordered = {};
    for (const key of Object.keys(value).sort()) ordered[key] = canonical(value[key]);
    return ordered;
  }
  if (value === null || typeof value === "string" || typeof value === "boolean"
      || (typeof value === "number" && Number.isFinite(value))) return value;
  throw new Error("Snapshot has a non-JSON column value.");
}

function indexSnapshot(snapshot, key) {
  if (!isRecord(snapshot) || snapshot.schema !== SNAPSHOT_SCHEMA || !isRecord(snapshot.source)
      || !isRecord(snapshot.source.table_row_counts) || !isRecord(snapshot.tables)) {
    throw new Error("Complete read-only snapshot envelope required.");
  }
  const { source } = snapshot;
  if (!/^[0-9a-f-]{36}$/i.test(source.database_id ?? "")
    || source.complete_read_only_export !== true
    || typeof source.captured_at !== "string"
    || !Number.isFinite(Date.parse(source.captured_at))
    || !Number.isSafeInteger(source.assessment_storage_used_bytes)
    || source.assessment_storage_used_bytes < 0) {
    throw new Error("Snapshot lacks verified database identity, capture time, full-export assertion or storage ledger.");
  }
  const names = Object.keys(snapshot.tables).sort();
  if (JSON.stringify(names) !== JSON.stringify([...PROTECTED_TABLES].sort())
    || JSON.stringify(Object.keys(source.table_row_counts).sort()) !== JSON.stringify(names)) {
    throw new Error("Every protected table and its independent source row count are mandatory.");
  }
  const tables = {};
  for (const table of PROTECTED_TABLES) {
    const rows = snapshot.tables[table], asserted = source.table_row_counts[table];
    if (!Array.isArray(rows) || !Number.isSafeInteger(asserted) || asserted < 0 || asserted !== rows.length) {
      throw new Error("Incomplete or inconsistent protected table export: " + table);
    }
    const digests = new Map();
    for (const row of rows) {
      if (!isRecord(row) || !Object.keys(row).length) throw new Error("Each table row must contain all exported fields.");
      const digest = createHmac("sha256", key).update(table + "\u0000" + JSON.stringify(canonical(row))).digest("hex");
      digests.set(digest, (digests.get(digest) ?? 0) + 1);
    }
    tables[table] = { count: rows.length, digests };
  }
  return { databaseId: source.database_id.toLowerCase(), capturedAt: Date.parse(source.captured_at),
    storageBytes: source.assessment_storage_used_bytes, tables };
}

export function compareProtectedD1Rows(before, after, {
  expectedAdditions = {}, expectedStorageDelta = 0, hmacKey = randomBytes(32),
} = {}) {
  if (!Buffer.isBuffer(hmacKey) || hmacKey.length < 32) throw new Error("At least 32 bytes of local audit key material are required.");
  if (!isRecord(expectedAdditions) || Object.keys(expectedAdditions).some(name =>
    !PROTECTED_TABLES.includes(name) || !Number.isSafeInteger(expectedAdditions[name]) || expectedAdditions[name] < 0
  ) || !Number.isSafeInteger(expectedStorageDelta)) throw new Error("Expected changes must use exact protected table names and integer counts.");
  const first = indexSnapshot(before,hmacKey), second = indexSnapshot(after,hmacKey);
  if (first.databaseId !== second.databaseId || second.capturedAt < first.capturedAt) {
    throw new Error("Snapshots must come from the same D1 database in chronological order.");
  }
  const tables = [];
  let preserved = true;
  for (const table of PROTECTED_TABLES) {
    const previous = first.tables[table], current = second.tables[table];
    let missingPriorRows = 0;
    for (const [digest, count] of previous.digests) {
      missingPriorRows += Math.max(0, count - (current.digests.get(digest) ?? 0));
    }
    let addedRows = 0;
    for (const [digest, count] of current.digests) {
      addedRows += Math.max(0, count - (previous.digests.get(digest) ?? 0));
    }
    const expected = expectedAdditions[table] ?? 0;
    const passed = missingPriorRows === 0 && addedRows === expected;
    preserved &&= passed;
    tables.push({ table, originalRows: previous.count, currentRows: current.count,
      missingPriorRows, addedRows, expectedAddedRows: expected, passed });
  }
  const actualStorageDelta = second.storageBytes - first.storageBytes;
  const ledgerPassed = actualStorageDelta === expectedStorageDelta;
  return { passed: preserved && ledgerPassed, databaseIdentityMatches: true,
    allOriginalRowsPreserved: tables.every(row=>row.missingPriorRows===0),
    ledger: { actualDeltaBytes: actualStorageDelta, expectedDeltaBytes: expectedStorageDelta, passed: ledgerPassed },
    tables, note: "Source completeness and database identity are operator assertions; confirm their D1 query receipts independently. No live D1 query was executed by this tool." };
}

async function main(args) {
  if (args.length !== 4 || args[0] !== "--before" || args[2] !== "--after") {
    throw new Error("Usage: node .github/scripts/d1-original-row-audit.mjs --before PRIVATE_BEFORE.json --after PRIVATE_AFTER.json [EWM_AUDIT_STAGE=created|duplicate EWM_AUDIT_PDF_BYTES=N]");
  }
  const stage = process.env.EWM_AUDIT_STAGE;
  const byteSize = Number(process.env.EWM_AUDIT_PDF_BYTES);
  if (!["created","duplicate"].includes(stage) || (stage==="created" && (!Number.isSafeInteger(byteSize) || byteSize < 1))) {
    throw new Error("Set EWM_AUDIT_STAGE=created|duplicate and EWM_AUDIT_PDF_BYTES for a created PDF.");
  }
  const [before,after] = await Promise.all(args.filter((_,i)=>i%2===1).map(async path => JSON.parse(await readFile(path,"utf8"))));
  const expectedAdditions = stage === "created" ? { assessment_reports: 1, activity_events: 1 } : {};
  const result = compareProtectedD1Rows(before,after,{expectedAdditions,expectedStorageDelta:stage==="created"?byteSize:0});
  for (const row of result.tables) {
    console.log(`${row.table}: baseline=${row.originalRows} after=${row.currentRows} removed_or_changed=${row.missingPriorRows} added=${row.addedRows} expected_added=${row.expectedAddedRows} ${row.passed?"PASS":"FAIL"}`);
  }
  console.log(`assessment_storage_used_bytes: delta=${result.ledger.actualDeltaBytes} expected=${result.ledger.expectedDeltaBytes} ${result.ledger.passed?"PASS":"FAIL"}`);
  console.log(result.passed?"ROW PRESERVATION CHECK PASS — still requires independent D1/source verification":"ROW PRESERVATION CHECK FAILED — do not release");
  if (!result.passed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    // Do not echo untrusted raw data, SQL row contents, pathnames or stack traces.
    console.error("D1 preservation audit failed. Inspect private inputs and protected table counts locally; no record contents were printed.");
    process.exitCode=1;
  });
}
