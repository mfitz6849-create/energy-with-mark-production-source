import test from "node:test";
import assert from "node:assert/strict";
import { requestedFollowUpAt, syncInbox } from "../src/index.js";

const encoder = new TextEncoder();
const encode64 = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

class MockStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }
  bind(...values) {
    this.values = values;
    return this;
  }
  first() {
    return Promise.resolve(this.db.first(this.sql, this.values));
  }
  all() {
    return Promise.resolve(this.db.all(this.sql, this.values));
  }
  run() {
    return Promise.resolve(this.db.run(this.sql, this.values));
  }
}

class MockD1 {
  constructor({ marketingConsent = 1 } = {}) {
    this.doNotContact = 0;
    this.marketingConsent = marketingConsent;
    this.events = new Map();
    this.nextAction = "";
    this.nextActionAt = null;
    this.connection = null;
    this.pageToken = null;
    this.lastSyncedAt = null;
  }
  prepare(sql) {
    return new MockStatement(this, sql);
  }
  first(sql, values) {
    if (sql.includes("SELECT last_synced_at FROM lark_mail_connection WHERE id=1")) return { last_synced_at: this.lastSyncedAt };
    if (sql.includes("FROM lark_mail_connection WHERE id=1")) return this.connection;
    if (sql.includes("FROM lark_mail_sync_state WHERE id=1")) return { page_token: this.pageToken };
    if (sql.includes("SELECT id, person_id, opportunity_id, email FROM enquiries")) {
      return { id: "enquiry-1", person_id: "person-1", opportunity_id: "opportunity-1", email: "owner-controlled@example.invalid" };
    }
    if (sql.includes("SELECT id FROM people")) return { id: values[0] };
    if (sql.includes("SELECT id FROM activity_events")) return this.events.get(values[0]) ?? null;
    throw new Error(`Unexpected first query: ${sql}`);
  }
  all(sql) {
    if (sql.includes("FROM acquisition_prospects p") && sql.includes("acquisition_outreach_deliveries")) return { results: [] };
    if (sql.includes("FROM enquiries WHERE lower(email)=?")) {
      return { results: [{ id: "enquiry-1", person_id: "person-1", opportunity_id: "opportunity-1", email: "owner-controlled@example.invalid" }] };
    }
    throw new Error(`Unexpected all query: ${sql}`);
  }
  run(sql, values) {
    if (sql.includes("CREATE TABLE IF NOT EXISTS lark_mail_sync_state")) return { success: true };
    if (sql.includes("INSERT INTO lark_mail_sync_state")) { this.pageToken = values[0]; return { success: true }; }
    if (sql.includes("UPDATE lark_mail_connection SET last_synced_at")) { this.lastSyncedAt = values[0]; return { success: true }; }
    if (sql.includes("INSERT INTO lark_mail_messages")) return { success: true };
    throw new Error(`Unexpected run query: ${sql}`);
  }
  async batch(statements) {
    for (const statement of statements) {
      const { sql, values } = statement;
      if (sql.includes("UPDATE people SET do_not_contact=1")) this.doNotContact = 1;
      else if (sql.includes("UPDATE enquiries SET marketing_consent=0")) this.marketingConsent = 0;
      else if (sql.includes("UPDATE opportunities SET next_action=")) {
        const fixedAction = sql.match(/next_action='([^']+)'/)?.[1];
        this.nextAction = fixedAction ?? values[0] ?? "";
        this.nextActionAt = fixedAction ? values[0] : values[1] ?? null;
      }
      else if (sql.includes("INSERT OR IGNORE INTO activity_events")) {
        if (!this.events.has(values[0])) this.events.set(values[0], { id: values[0], summary: values[3] });
      } else {
        throw new Error(`Unexpected batch query: ${sql}`);
      }
    }
    return statements.map(() => ({ success: true }));
  }
}

async function fixture({ body, messageId = "message-1", marketingConsent = 1, receivedAt = "2026-10-24T01:00:00.000Z", pages = null, savedCursor = null, lastSyncedAt = null, invalidCursorOnce = null }) {
  const secret = "unit-test-only-secret";
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`ewm-lark-user-token-v1:${secret}`));
  const key = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode("mock-token"));
  const db = new MockD1({ marketingConsent });
  db.pageToken = savedCursor;
  db.lastSyncedAt = lastSyncedAt ?? new Date(Date.parse(receivedAt) - 15 * 60_000).toISOString();
  db.connection = {
    status: "connected",
    access_token_ciphertext: encode64(new Uint8Array(cipher)),
    access_token_iv: encode64(iv),
    refresh_token_ciphertext: encode64(new Uint8Array(cipher)),
    refresh_token_iv: encode64(iv),
    access_token_expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    refresh_token_expires_at: null,
    granted_scopes: "mail:user_mailbox.message:read",
  };
  const env = { DB: db, LARK_APP_SECRET: secret };
  const originalFetch = globalThis.fetch;
  const pageRequests = [];
  const detailRequests = [];
  let invalidCursorConsumed = false;
  globalThis.fetch = async (input, options = {}) => {
    const url = String(input);
    if (url.includes("/batch_get")) {
      const ids = JSON.parse(options.body).message_ids;
      detailRequests.push(ids);
      return Response.json({ code: 0, data: { messages: ids.map(id => ({
        message_id: id,
        internal_date: String(Date.parse(receivedAt)),
        head_from: { mail_address: "owner-controlled@example.invalid", name: "Test Recipient" },
        body_plain_text: btoa(body),
        subject: "Test reply",
        to: [],
        attachments: [],
      })) } });
    }
    if (url.includes("/messages?")) {
      const parsed = new URL(url);
      const cursor = parsed.searchParams.get("page_token");
      pageRequests.push(cursor);
      if (invalidCursorOnce && cursor === invalidCursorOnce && !invalidCursorConsumed) {
        invalidCursorConsumed = true;
        return Response.json({ code: 1230001, msg: "invalid param" });
      }
      if (pages) {
        const page = cursor ? pages[cursor] : pages.first;
        if (!page) return Response.json({ code: 0, data: { items: [], has_more: false } });
        return Response.json({ code: 0, data: page });
      }
      return Response.json({ code: 0, data: { items: [messageId], has_more: false } });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  return { env, db, pageRequests, detailRequests, restoreFetch: () => { globalThis.fetch = originalFetch; } };
}

test("a clear full-contact opt-out suppresses the person and is idempotent", async () => {
  const f = await fixture({ body: "Please do not contact me again." });
  try {
    const first = await syncInbox(f.env);
    assert.equal(f.db.doNotContact, 1);
    assert.equal(f.db.nextAction, "Review customer contact opt-out");
    assert.equal(first.contact_opt_outs, 1);
    assert.equal(first.marketing_unsubscribes, 0);
    assert.equal(f.db.events.size, 2);

    const second = await syncInbox(f.env);
    assert.equal(second.new_replies, 0);
    assert.equal(second.contact_opt_outs, 0);
    assert.equal(f.db.events.size, 2);
  } finally {
    f.restoreFetch();
  }
});

test("a marketing unsubscribe removes marketing consent without globally suppressing service contact", async () => {
  const f = await fixture({ body: "Please remove me from your mailing list." });
  try {
    const result = await syncInbox(f.env);
    assert.equal(f.db.marketingConsent, 0);
    assert.equal(f.db.doNotContact, 0);
    assert.equal(result.marketing_unsubscribes, 1);
    assert.equal(result.contact_opt_outs, 0);
  } finally {
    f.restoreFetch();
  }
});

test("an ordinary reply is linked for review without changing contact permissions", async () => {
  const f = await fixture({ body: "Thanks Mark, I will review the assessment." });
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.new_replies, 1);
    assert.equal(f.db.doNotContact, 0);
    assert.equal(f.db.marketingConsent, 1);
    assert.equal(result.contact_opt_outs, 0);
    assert.equal(result.marketing_unsubscribes, 0);
  } finally {
    f.restoreFetch();
  }
});

test("a customer timing request is surfaced without scheduling or sending a follow-up", async () => {
  const f = await fixture({ body: "I'm not ready yet. Please contact me next month." });
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.new_replies, 1);
    assert.equal(f.db.nextAction, "Review customer requested timing");
    assert.equal(f.db.nextActionAt, "2026-10-24T01:00:00.000Z");
    assert.equal(f.db.doNotContact, 0);
    assert.equal(f.db.marketingConsent, 1);
  } finally {
    f.restoreFetch();
  }
});

test("a clear customer date moves the owner review task to the requested Melbourne morning", async () => {
  const f = await fixture({ body: "I'm not ready yet. Please contact me tomorrow." });
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.new_replies, 1);
    assert.equal(f.db.nextAction, "Review customer requested timing");
    assert.equal(f.db.nextActionAt, "2026-10-24T22:00:00.000Z");
  } finally {
    f.restoreFetch();
  }
});

test("a timing request beyond daylight-saving change uses Melbourne local time", () => {
  assert.equal(requestedFollowUpAt("Please call me tomorrow.", "2026-04-04T01:00:00.000Z"), "2026-04-04T23:00:00.000Z");
});

test("a numbered multi-week request is scheduled at the requested date, not sent automatically", () => {
  assert.equal(requestedFollowUpAt("Please follow up in 2 weeks.", "2026-10-24T01:00:00.000Z"), "2026-11-06T22:00:00.000Z");
});

test("a next-week request from Friday is placed on the next Monday in Melbourne", () => {
  assert.equal(requestedFollowUpAt("Please follow up next week.", "2026-10-23T01:00:00.000Z"), "2026-10-25T22:00:00.000Z");
});

test("vague timing remains an immediate owner-review task rather than an inferred date", () => {
  assert.equal(requestedFollowUpAt("Please contact me later this month.", "2026-10-24T01:00:00.000Z"), null);
});

test("a customer booking request is surfaced for review instead of treated as confirmed", async () => {
  const f = await fixture({ body: "Could we book a call next week?" });
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.new_replies, 1);
    assert.equal(f.db.nextAction, "Review customer appointment request");
    assert.equal(f.db.doNotContact, 0);
  } finally {
    f.restoreFetch();
  }
});

test("inbox sync resumes bounded Lark pages and stores the next cursor", async () => {
  const firstItems = Array.from({ length: 20 }, (_, index) => `new-${index}`);
  const f = await fixture({
    body: "Thanks Mark, I will review the assessment.",
    pages: {
      first: { items: firstItems, has_more: true, page_token: "page-2" },
      "page-2": { items: ["older-1"], has_more: true, page_token: "page-3" },
      "page-3": { items: ["older-2"], has_more: false },
    },
  });
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.listed, 22);
    assert.equal(result.pages_scanned, 3);
    assert.equal(result.backlog_pending, false);
    assert.equal(f.db.pageToken, null);
    assert.deepEqual(f.pageRequests, [null, "page-2", "page-3"]);
    assert.deepEqual(f.detailRequests.map(batch => batch.length), [20, 2]);
  } finally {
    f.restoreFetch();
  }
});

test("inbox sync resumes a saved cursor while still checking the newest page", async () => {
  const f = await fixture({
    body: "Thanks Mark, I will review the assessment.",
    savedCursor: "page-4",
    pages: {
      first: { items: ["newest"], has_more: true, page_token: "page-2" },
      "page-4": { items: ["backfill"], has_more: true, page_token: "page-5" },
      "page-5": { items: ["backfill-2"], has_more: true, page_token: "page-6" },
      "page-6": { items: ["backfill-3"], has_more: true, page_token: "page-7" },
      "page-7": { items: ["backfill-4"], has_more: true, page_token: "page-8" },
    },
  });
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.listed, 5);
    assert.equal(result.pages_scanned, 5);
    assert.equal(result.backlog_pending, true);
    assert.equal(f.db.pageToken, "page-8");
    assert.deepEqual(f.pageRequests, [null, "page-4", "page-5", "page-6", "page-7"]);
  } finally {
    f.restoreFetch();
  }
});

test("a historical backfill is linked without replacing a newer CRM task", async () => {
  const f = await fixture({
    body: "Thanks Mark, I will review the assessment.",
    lastSyncedAt: "2026-10-24T02:00:00.000Z",
  });
  f.db.nextAction = "Owner's newer scheduled task";
  f.db.nextActionAt = "2026-10-25T02:00:00.000Z";
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.new_replies, 1);
    assert.equal(f.db.nextAction, "Owner's newer scheduled task");
    assert.equal(f.db.nextActionAt, "2026-10-25T02:00:00.000Z");
    assert.equal(f.db.events.size, 1);
  } finally {
    f.restoreFetch();
  }
});

test("an invalid saved inbox cursor resets once to the current continuation", async () => {
  const f = await fixture({
    body: "Thanks Mark, I will review the assessment.",
    savedCursor: "expired-cursor",
    invalidCursorOnce: "expired-cursor",
    pages: {
      first: { items: ["newest"], has_more: true, page_token: "page-2" },
      "page-2": { items: ["current-backfill"], has_more: false },
    },
  });
  try {
    const result = await syncInbox(f.env);
    assert.equal(result.listed, 2);
    assert.equal(result.pages_scanned, 2);
    assert.equal(result.backlog_pending, false);
    assert.equal(f.db.pageToken, null);
    assert.deepEqual(f.pageRequests, [null, "expired-cursor", "page-2"]);
  } finally {
    f.restoreFetch();
  }
});


