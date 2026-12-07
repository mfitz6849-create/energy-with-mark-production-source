import test from "node:test";
import assert from "node:assert/strict";
import { processAssessmentDeliveryQueue } from "./src/index.js";

const fixedNow = new Date("2026-10-26T01:00:00.000Z"); // Monday, noon in Melbourne

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  first() { return Promise.resolve(this.db.first(this.sql, this.values)); }
  all() { return Promise.resolve(this.db.all(this.sql, this.values)); }
  run() { return Promise.resolve(this.db.run(this.sql, this.values)); }
}

class Database {
  constructor(row, connection = null, evidenceChanged = false) { this.row = row; this.connection = connection; this.evidenceChanged = evidenceChanged; this.sqlLog = []; }
  prepare(sql) { return new Statement(this, sql); }
  first(sql) {
    this.sqlLog.push(sql);
    if (sql.includes("SELECT q.request_id")) return this.row;
    if (sql.includes("SELECT 1 AS found")) return null;
    if (sql.includes("SELECT 1 AS changed_evidence")) return this.evidenceChanged ? {changed_evidence:1} : null;
    if (sql.includes("FROM lark_mail_connection WHERE id=1")) return this.connection;
    if (sql.includes("SELECT granted_scopes")) return { granted_scopes: this.connection.granted_scopes };
    throw new Error(`unexpected_first:${sql.slice(0, 40)}`);
  }
  all(sql) {
    this.sqlLog.push(sql);
    if (sql.includes("SELECT request_id FROM assessment_delivery_queue")) {
      return { results: [{ request_id: this.row.request_id }] };
    }
    throw new Error(`unexpected_all:${sql.slice(0, 40)}`);
  }
  run(sql, values) {
    this.sqlLog.push(sql);
    if (sql.includes("SET status='held'")) {
      this.row.status = "held";
      this.row.error_code = values[0];
      return { meta: { changes: 1 } };
    }
    if (sql.includes("SET status='sending'")) {
      this.row.status = "sending";
      return { meta: { changes: 1 } };
    }
    if (sql.includes("SET provider_draft_id")) {
      this.row.provider_draft_id = values[0];
      return { meta: { changes: 1 } };
    }
    if (sql.includes("INSERT OR IGNORE INTO lark_mail_send_attempts")) return { meta: { changes: 1 } };
    if (sql.includes("CREATE TABLE IF NOT EXISTS")) return { meta: { changes: 0 } };
    throw new Error(`unexpected_run:${sql.slice(0, 40)}`);
  }
  async batch(statements) {
    const combined = statements.map(statement => statement.sql).join("\n");
    if (!combined.includes("assessment_delivery_receipts")) throw new Error("expected_acceptance_receipt_batch");
    this.row.status = "accepted_by_lark";
    this.row.eml_ciphertext = null;
    this.row.eml_iv = null;
  }
}

const encode64 = bytes => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

async function encrypted(value, secret) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ewm-lark-user-token-v1:${secret}`));
  const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return { iv: encode64(iv), ciphertext: encode64(new Uint8Array(ciphertext)) };
}

test("due assessment for a suppressed contact is held without contacting Lark", async () => {
  const row = {
    request_id: "approved-test-request",
    enquiry_id: "enquiry-test",
    opportunity_id: "opportunity-test",
    recipient_email: "customer@example.test",
    subject: "Approved assessment",
    report_filename: "assessment.pdf",
    report_sha256: "a".repeat(64),
    approval_sha256: "b".repeat(64),
    eml_sha256: "c".repeat(64),
    eml_ciphertext: "unused",
    eml_iv: "unused",
    approved_at: "2026-10-25T23:00:00.000Z",
    status: "queued",
    email: "customer@example.test",
    contact_consent: 1,
    contact_preference: "email",
    enquiry_status: "assessment_ready",
    opportunity_stage: "assessment_ready",
    do_not_contact: 1,
  };
  const DB = new Database(row);
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error("unexpected_lark_call"); };
  try {
    const result = await processAssessmentDeliveryQueue({ DB }, fixedNow);
    assert.deepEqual(result, { due: 1, accepted_by_lark: 0, held: 1, deferred: 0, uncertain: 0 });
    assert.equal(row.status, "held");
    assert.equal(row.error_code, "contact_suppressed");
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("closed opportunity after approval is held without invoking Lark", async () => {
  const row = {
    request_id: "closed-after-approval-test",
    enquiry_id: "enquiry-test",
    opportunity_id: "opportunity-test",
    recipient_email: "customer@example.test",
    subject: "Approved assessment",
    report_filename: "assessment.pdf",
    report_sha256: "a".repeat(64),
    approval_sha256: "b".repeat(64),
    eml_sha256: "c".repeat(64),
    eml_ciphertext: "unused",
    eml_iv: "unused",
    approved_at: "2026-10-25T23:00:00.000Z",
    status: "queued",
    email: "customer@example.test",
    contact_consent: 1,
    contact_preference: "email",
    enquiry_status: "assessment_ready",
    opportunity_stage: "closed_not_proceeding",
    do_not_contact: 0,
  };
  const DB = new Database(row);
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error("unexpected_lark_call"); };
  try {
    const result = await processAssessmentDeliveryQueue({ DB }, fixedNow);
    assert.deepEqual(result, { due: 1, accepted_by_lark: 0, held: 1, deferred: 0, uncertain: 0 });
    assert.equal(row.status, "held");
    assert.equal(row.error_code, "enquiry_closed");
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("later owner-reviewed bill values hold an approved assessment without contacting Lark", async () => {
  const row = {
    request_id: "late-bill-review", enquiry_id:"enquiry-test", opportunity_id:"opportunity-test",
    recipient_email:"customer@example.test", subject:"Approved assessment",
    report_filename:"assessment.pdf", report_sha256:"a".repeat(64),
    approval_sha256:"b".repeat(64), eml_sha256:"c".repeat(64),
    eml_ciphertext:"unused", eml_iv:"unused",
    approved_at:"2026-10-25T23:00:00.000Z",status:"queued",
    email:"customer@example.test",contact_consent:1,contact_preference:"email",
    enquiry_status:"assessment_ready",opportunity_stage:"assessment_ready",do_not_contact:0
  };
  const DB = new Database(row, null, true);
  const originalFetch = globalThis.fetch;
  let externalCalls=0;
  globalThis.fetch = async () => {externalCalls++;throw Error("unexpected_external_send")};
  try {
    const result=await processAssessmentDeliveryQueue({DB},fixedNow);
    assert.deepEqual(result,{due:1,accepted_by_lark:0,held:1,deferred:0,uncertain:0});
    assert.equal(row.status,"held");
    assert.equal(row.error_code,"assessment_evidence_changed_after_approval");
    assert.equal(externalCalls,0);
    assert.ok(DB.sqlLog.some(sql=>sql.includes("owner_bill_source_facts_reviewed") &&
      sql.includes("owner_bill_document_removed") && sql.includes("bill_documents")));
  }finally {globalThis.fetch=originalFetch;}
});

test("due owner-approved assessment is sent once through the mocked Lark draft flow", async () => {
  const secret = "test-only-secret";
  const token = await encrypted("test-access-token", secret);
  const eml = "From: Energy With Mark <mark@example.test>\nTo: customer@example.test\n\nApproved report";
  const emlBytes = new TextEncoder().encode(eml);
  const emlHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", emlBytes)), byte => byte.toString(16).padStart(2, "0")).join("");
  const message = encrypted(eml, secret);
  const payload = await message;
  const row = {
    request_id: "approved-send-test",
    enquiry_id: "enquiry-test",
    opportunity_id: "opportunity-test",
    recipient_email: "customer@example.test",
    subject: "Approved assessment",
    report_filename: "assessment.pdf",
    report_sha256: "a".repeat(64),
    approval_sha256: "b".repeat(64),
    eml_sha256: emlHash,
    eml_ciphertext: payload.ciphertext,
    eml_iv: payload.iv,
    approved_at: "2026-10-25T23:00:00.000Z",
    not_before: "2026-10-26T00:45:00.000Z",
    status: "queued",
    email: "customer@example.test",
    contact_consent: 1,
    contact_preference: "email",
    enquiry_status: "assessment_ready",
    opportunity_stage: "assessment_ready",
    do_not_contact: 0,
  };
  const connection = {
    status: "connected",
    access_token_ciphertext: token.ciphertext,
    access_token_iv: token.iv,
    refresh_token_ciphertext: "unused",
    refresh_token_iv: "unused",
    access_token_expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    refresh_token_expires_at: null,
    granted_scopes: "mail:user_mailbox.message:send",
  };
  const DB = new Database(row, connection);
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), init });
    if (String(url).endsWith("/drafts")) return { ok: true, json: async () => ({ code: 0, data: { draft: { id: "draft-test" } } }) };
    if (String(url).endsWith("/drafts/draft-test/send")) return { ok: true, json: async () => ({ code: 0, data: { message_id: "provider-message-test" } }) };
    throw new Error("unexpected_lark_endpoint");
  };
  try {
    const result = await processAssessmentDeliveryQueue({ DB, LARK_APP_SECRET: secret }, fixedNow);
    assert.deepEqual(result, { due: 1, accepted_by_lark: 1, held: 0, deferred: 0, uncertain: 0 });
    assert.equal(row.status, "accepted_by_lark");
    assert.equal(row.eml_ciphertext, null);
    assert.equal(requests.length, 2);
    assert.match(requests[0].url, /\/drafts$/);
    assert.match(requests[1].url, /\/drafts\/draft-test\/send$/);
    assert.match(requests[0].init.body, /raw/);
    const duplicate = await processAssessmentDeliveryQueue({ DB, LARK_APP_SECRET: secret }, fixedNow);
    assert.deepEqual(duplicate, { due: 1, accepted_by_lark: 0, held: 0, deferred: 0, uncertain: 0 });
    assert.equal(requests.length, 2, "an already accepted row must not be sent again");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


