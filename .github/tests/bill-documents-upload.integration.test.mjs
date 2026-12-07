import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { Buffer } from "node:buffer";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost } from "../../functions/api/bill-documents.ts";
import { matchesBillDocumentType } from "../../functions/bill-image-format.mjs";

const migrationDirectory = new URL("../../migrations/", import.meta.url);
const migrations = readdirSync(migrationDirectory).filter(file => /^\d{4}_.+\.sql$/.test(file)).sort();
const reference = "EWM-123456789A";
const email = "bill-test@example.invalid";
const pdfBytes = new TextEncoder().encode("%PDF-1.4\n% Synthetic test fixture only\n%%EOF\n");
const jpegBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function createD1({ migrationCount = migrations.length } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of migrations.slice(0, migrationCount)) {
    if (file === "0031_campaign_approval_limits.sql") {
          // This approval table predates the numbered schema. Keep its test fixture
          // empty so later migration tests cannot create or inherit campaign authority.
          sqlite.exec(`CREATE TABLE IF NOT EXISTS ewm_campaign_autopilot (
            campaign_id TEXT PRIMARY KEY, sector TEXT NOT NULL, status TEXT NOT NULL,
            objective TEXT NOT NULL, cta_url TEXT NOT NULL, template_version TEXT NOT NULL,
            approved_sample_json TEXT NOT NULL, approved_by TEXT NOT NULL,
            approved_at TEXT NOT NULL, expires_at TEXT NOT NULL,
            max_new_drafts INTEGER NOT NULL, max_daily_drafts INTEGER NOT NULL,
            source_restriction TEXT NOT NULL DEFAULT 'public_business_source',
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`);
        }
    sqlite.exec(readFileSync(new URL(file, migrationDirectory), "utf8"));
  }
  const DB = {
    exec(sql) { sqlite.exec(sql); },
    prepare(sql) {
      let values = [];
      return {
        bind(...bound) {
          values = bound.map(value => value instanceof ArrayBuffer ? Buffer.from(value) : value);
          return this;
        },
        first() { return sqlite.prepare(sql).get(...values) ?? null; },
        all() { return { results: sqlite.prepare(sql).all(...values) }; },
        run() { return sqlite.prepare(sql).run(...values); },
      };
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        for (const statement of statements) statement.run();
        sqlite.exec("COMMIT");
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    count(table) { return sqlite.prepare(`SELECT count(*) AS count FROM ${table}`).get().count; },
    one(sql, ...values) { return sqlite.prepare(sql).get(...values); },
  };
  DB.prepare("INSERT INTO people (id, full_name, email) VALUES (?, ?, ?)")
    .bind("synthetic-bill-person", "Synthetic Bill Upload Customer", email).run();
  DB.prepare("INSERT INTO opportunities (id, person_id, interest) VALUES (?, ?, ?)")
    .bind("synthetic-bill-opportunity", "synthetic-bill-person", "Solar").run();
  DB.prepare("INSERT INTO enquiries (id, submission_id, reference, person_id, opportunity_id, email, name, interest, contact_consent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)")
    .bind("synthetic-bill-enquiry", "synthetic-bill-submission", reference, "synthetic-bill-person", "synthetic-bill-opportunity", email, "Synthetic Bill Upload Customer", "Solar").run();
  return DB;
}

function makeUpload({ files, storageConsent, pdfTextConsent } = {}) {
  const form = new FormData();
  form.set("reference", reference);
  form.set("email", email);
  form.set("website", "");
  if (storageConsent) form.set("storage_consent", "yes");
  if (pdfTextConsent) form.set("pdf_text_extraction_consent", "yes");
  for (const file of files ?? []) form.append("files", file);
  return new Request("https://ewm.test/api/bill-documents", {
    method: "POST",
    headers: { origin: "https://ewm.test" },
    body: form,
  });
}

const syntheticPdf = () => new File([pdfBytes], "synthetic-bill.pdf", { type: "application/pdf" });
const syntheticJpeg = () => new File([jpegBytes], "synthetic-meter.jpg", { type: "image/jpeg" });
const syntheticHeicBytes = () => {
  const bytes = new Uint8Array(24);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode("ftypheic"), 4);
  bytes.set(new TextEncoder().encode("mif1heic"), 16);
  return bytes;
};
const syntheticHeic = () => new File([syntheticHeicBytes()], "phone-bill.heic", { type: "image/heic" });

test("storage consent is required and absent consent causes no upload or CRM writes", async () => {
  const DB = createD1();
  const response = await onRequestPost({ request: makeUpload({ files: [syntheticPdf()] }), env: { DB } });
  assert.equal(response.status, 400);
  assert.equal(DB.count("bill_documents"), 0);
  assert.equal(DB.count("activity_events"), 0);
  assert.equal(DB.one("SELECT bill_storage_consent FROM enquiries").bill_storage_consent, 0);
  assert.equal(DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes, 0);
});

test("PDF text consent is optional, separate, and scoped only to selected PDFs", async () => {
  const DB = createD1();
  const env = { DB };

  const withoutTextConsent = await onRequestPost({
    request: makeUpload({ files: [syntheticPdf()], storageConsent: true }),
    env,
  });
  assert.equal(withoutTextConsent.status, 201);
  const noTextConsentEvent = JSON.parse(DB.one("SELECT details_json FROM activity_events").details_json);
  assert.equal(noTextConsentEvent.consent_scope, "store_bill_documents_for_requested_assessment");
  assert.equal(noTextConsentEvent.pdf_text_extraction_consent, false);
  assert.equal(noTextConsentEvent.pdf_text_extraction_consent_scope, null);
  assert.equal(noTextConsentEvent.pdf_text_extraction_consent_files.length, 0);
  assert.equal(DB.one("SELECT bill_storage_consent FROM enquiries").bill_storage_consent, 1);

  const secondDB = createD1();
  const withPdfTextConsent = await onRequestPost({
    request: makeUpload({ files: [syntheticPdf(), syntheticJpeg()], storageConsent: true, pdfTextConsent: true }),
    env: { DB: secondDB },
  });
  assert.equal(withPdfTextConsent.status, 201);
  const pdfRow = secondDB.one("SELECT id, sha256 FROM bill_documents WHERE mime_type = 'application/pdf'");
  const jpegRow = secondDB.one("SELECT id, sha256 FROM bill_documents WHERE mime_type = 'image/jpeg'");
  const event = JSON.parse(secondDB.one("SELECT details_json FROM activity_events").details_json);
  assert.equal(event.consent_scope, "store_bill_documents_for_requested_assessment");
  assert.equal(event.pdf_text_extraction_consent, true);
  assert.equal(event.pdf_text_extraction_consent_scope, "customer_selected_pdf_text_conversion_for_owner_review");
  assert.equal(event.pdf_text_extraction_consent_text_version, "pdf-text-conversion-v1");
  assert.deepEqual(event.pdf_text_extraction_consent_files, [{ id: pdfRow.id, sha256: pdfRow.sha256 }]);
  assert.notEqual(pdfRow.id, jpegRow.id);
  assert.notEqual(pdfRow.sha256, jpegRow.sha256);
  assert.equal(secondDB.count("bill_documents"), 2);
});

test("duplicate PDF upload returns idempotent result without storing extra document bytes", async () => {
  const DB = createD1();
  const env = { DB };
  const first = await onRequestPost({
    request: makeUpload({ files: [syntheticPdf()], storageConsent: true, pdfTextConsent: true }),
    env,
  });
  assert.equal(first.status, 201);
  const before = DB.one("SELECT id, byte_size, file_bytes FROM bill_documents WHERE mime_type = 'application/pdf'");
  const usedBefore = DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes;

  const duplicate = await onRequestPost({
    request: makeUpload({ files: [syntheticPdf()], storageConsent: true, pdfTextConsent: true }),
    env,
  });
  assert.equal(duplicate.status, 201);
  assert.deepEqual(await duplicate.json(), {
    ok: true, received: 0, duplicates_skipped: 1, reference,
  });
  const after = DB.one("SELECT id, byte_size, file_bytes FROM bill_documents WHERE mime_type = 'application/pdf'");
  assert.equal(DB.count("bill_documents"), 1);
  assert.equal(DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes, usedBefore);
  assert.equal(after.id, before.id);
  assert.equal(after.byte_size, before.byte_size);
  assert.deepEqual(Buffer.from(after.file_bytes), Buffer.from(before.file_bytes));
});

test("verified HEIC mobile photo is stored privately and deduplicated without conversion", async () => {
  const DB = createD1();
  const first = await onRequestPost({
    request: makeUpload({ files: [syntheticHeic()], storageConsent: true }),
    env: { DB },
  });
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), { ok: true, received: 1, duplicates_skipped: 0, reference });
  const row = DB.one("SELECT filename, mime_type, file_bytes, byte_size FROM bill_documents");
  assert.equal(row.filename, "phone-bill.heic");
  assert.equal(row.mime_type, "image/heic");
  assert.equal(matchesBillDocumentType(new Uint8Array(row.file_bytes), row.mime_type), true);
  assert.equal(row.byte_size, syntheticHeicBytes().byteLength);
  assert.deepEqual(Buffer.from(row.file_bytes), Buffer.from(syntheticHeicBytes()));
  assert.equal(DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes, row.byte_size);
  const event = JSON.parse(DB.one("SELECT details_json FROM activity_events").details_json);
  assert.equal(event.pdf_text_extraction_consent, false);

  const duplicate = await onRequestPost({
    request: makeUpload({ files: [syntheticHeic()], storageConsent: true }),
    env: { DB },
  });
  assert.deepEqual(await duplicate.json(), { ok: true, received: 0, duplicates_skipped: 1, reference });
  assert.equal(DB.count("bill_documents"), 1);
});

test("shared stored-image validation checks the PNG signature as raw bytes", () => {
  assert.equal(matchesBillDocumentType(pngBytes, "image/png"), true);
  assert.equal(matchesBillDocumentType(Uint8Array.from([0x89, 0x50, 0x4e, 0x46, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"), false);
});

test("bill-image migration preserves existing files, usage accounting, and foreign keys", () => {
  const DB = createD1({ migrationCount: 24 });
  DB.prepare("INSERT INTO bill_documents (id, enquiry_id, filename, mime_type, byte_size, sha256, file_bytes) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind("existing-synthetic-file", "synthetic-bill-enquiry", "old.pdf", "application/pdf", pdfBytes.byteLength, "a".repeat(64), pdfBytes.slice().buffer).run();
  const beforeUsage = DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes;
  DB.exec(readFileSync(new URL("../../migrations/0025_bill_document_heic.sql", import.meta.url), "utf8"));
  const preserved = DB.one("SELECT id, filename, mime_type, file_bytes FROM bill_documents WHERE id = ?", "existing-synthetic-file");
  assert.deepEqual({ id: preserved.id, filename: preserved.filename, mime_type: preserved.mime_type }, {
    id: "existing-synthetic-file", filename: "old.pdf", mime_type: "application/pdf",
  });
  assert.deepEqual(Buffer.from(preserved.file_bytes), Buffer.from(pdfBytes));
  assert.equal(DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes, beforeUsage);
  assert.deepEqual(DB.prepare("PRAGMA foreign_key_check").all().results, []);
  DB.prepare("INSERT INTO bill_documents (id, enquiry_id, filename, mime_type, byte_size, sha256, file_bytes) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind("new-synthetic-heic", "synthetic-bill-enquiry", "phone.heic", "image/heic", syntheticHeicBytes().byteLength, "b".repeat(64), syntheticHeicBytes().buffer).run();
  assert.equal(DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes, beforeUsage + syntheticHeicBytes().byteLength);
});

test("HEIC declaration without a matching HEIF container is rejected without writes", async () => {
  const DB = createD1();
  const avifBrands = syntheticHeicBytes();
  avifBrands.set(new TextEncoder().encode("avif"), 8);
  avifBrands.set(new TextEncoder().encode("avifmif1"), 16);
  const mislabeled = new File([avifBrands], "not-heic.heic", { type: "image/heic" });
  const response = await onRequestPost({ request: makeUpload({ files: [mislabeled], storageConsent: true }), env: { DB } });
  assert.equal(response.status, 415);
  assert.equal(DB.count("bill_documents"), 0);
  assert.equal(DB.count("activity_events"), 0);
  assert.equal(DB.one("SELECT bill_storage_consent FROM enquiries").bill_storage_consent, 0);
});

test("invalid PDF signature is rejected without storage, consent, or activity writes", async () => {
  const DB = createD1();
  const invalidPdf = new File([new TextEncoder().encode("not a PDF")], "bad.pdf", { type: "application/pdf" });
  const response = await onRequestPost({
    request: makeUpload({ files: [invalidPdf], storageConsent: true }),
    env: { DB },
  });
  assert.equal(response.status, 415);
  assert.equal(DB.count("bill_documents"), 0);
  assert.equal(DB.count("activity_events"), 0);
  assert.equal(DB.one("SELECT bill_storage_consent FROM enquiries").bill_storage_consent, 0);
  assert.equal(DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes, 0);
});

test("closed enquiry cannot receive new bill documents, consent updates or activity", async () => {
  const DB = createD1();
  DB.prepare("UPDATE enquiries SET status = 'closed_not_proceeding' WHERE reference = ?").bind(reference).run();
  const response = await onRequestPost({
    request: makeUpload({ files: [syntheticPdf()], storageConsent: true }),
    env: { DB },
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /enquiry has been closed/i);
  assert.equal(DB.count("bill_documents"), 0);
  assert.equal(DB.count("activity_events"), 0);
  assert.equal(DB.one("SELECT bill_storage_consent FROM enquiries").bill_storage_consent, 0);
  assert.equal(DB.one("SELECT used_bytes FROM bill_document_storage_usage WHERE id = 1").used_bytes, 0);
});

test("closed opportunity blocks uploads even when enquiry status was not closed", async () => {
  const DB = createD1();
  DB.prepare("UPDATE opportunities SET stage = 'closed_not_proceeding' WHERE id = ?")
    .bind("synthetic-bill-opportunity").run();
  const response = await onRequestPost({
    request: makeUpload({ files: [syntheticJpeg()], storageConsent: true }),
    env: { DB },
  });
  assert.equal(response.status, 409);
  assert.equal(DB.count("bill_documents"), 0);
  assert.equal(DB.count("activity_events"), 0);
  assert.equal(DB.one("SELECT bill_storage_consent FROM enquiries").bill_storage_consent, 0);
});
