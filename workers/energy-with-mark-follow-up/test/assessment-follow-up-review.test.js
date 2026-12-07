import test from "node:test";
import assert from "node:assert/strict";
import {
  assessmentFollowUpHoldCode,
  processAssessmentFollowUps,
  syncSentMessages,
} from "../src/index.js";

const now = new Date("2026-10-27T00:00:00.000Z");
const eligible = () => ({
  assessment_event_id: "assessment:request-1",
  enquiry_id: "enquiry-1",
  opportunity_id: "opportunity-1",
  assessment_sent_at: "2026-10-20T01:00:00.000Z",
  customer_name: "Casey Example",
  email: "casey@example.test",
  contact_consent: 1,
  contact_preference: "email",
  enquiry_status: "assessment_sent",
  do_not_contact: 0,
  next_action_at: "2026-10-26T00:00:00.000Z",
  owner_follow_up_action: "Follow up on the assessment",
  promised_at: "2026-10-26T00:00:00.000Z",
  owner_follow_up_updated_at: "2026-10-21T01:00:00.000Z",
});

test("a due assessment follow-up requires a genuine owner-set reason and date", () => {
  assert.equal(assessmentFollowUpHoldCode(eligible(), { now }), null);
});

for (const [name, change, options, expected] of [
  ["do-not-contact", { do_not_contact: 1 }, {}, "contact_suppressed"],
  ["withdrawn service permission", { contact_consent: 0 }, {}, "email_permission_changed"],
  ["changed channel", { contact_preference: "phone" }, {}, "email_permission_changed"],
  ["invalid address", { email: "bad" }, {}, "invalid_email"],
  ["unconfirmed assessment", { assessment_sent_at: null }, {}, "assessment_not_confirmed_sent"],
  ["no promise", { owner_follow_up_updated_at: null }, {}, "owner_promised_date_missing"],
  ["not yet due", { next_action_at: "2026-10-28T00:00:00.000Z" }, {}, "follow_up_not_due"],
  ["changed promise", { promised_at: "2026-10-25T00:00:00.000Z" }, {}, "promised_date_changed"],
  ["no assessment reason", { owner_follow_up_action: "Review enquiry" }, {}, "no_genuine_assessment_reason"],
  ["owner promised a call", { owner_follow_up_action: "Call customer to follow up on the assessment" }, {}, "follow_up_channel_not_email"],
  ["owner promised a phone discussion", { owner_follow_up_action: "Phone follow-up to discuss assessment results" }, {}, "follow_up_channel_not_email"],
  ["closed enquiry", { enquiry_status: "closed_not_proceeding" }, {}, "enquiry_closed"],
  ["closed opportunity stage", { opportunity_stage: "closed" }, {}, "enquiry_closed"],
  ["customer reply", {}, { hasReply: true }, "customer_replied"],
  ["booking recorded", {}, { hasBooking: true }, "booking_recorded"],
  ["prior outbound contact", {}, { hasPriorOutbound: true }, "customer_contacted_since_assessment"],
]) {
  test("holds assessment follow-up for " + name, () => {
    assert.equal(assessmentFollowUpHoldCode({ ...eligible(), ...change }, { ...options, now }), expected);
  });
}

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async all() {
    if (this.sql.includes("FROM assessment_delivery_queue q JOIN assessment_delivery_receipts r")) {
      return { results: [] }; // No approved assessment delivery exists in these historical Sent-sync fixtures.
    }
    if (this.sql.includes("FROM people WHERE lower(email) IN")) {
      return { results: [{ id: "person-1", email: "casey@example.test" }] };
    }
    if (this.sql.includes("FROM enquiries WHERE lower(email) IN")) {
      return { results: [{ id: "enquiry-1", email: "casey@example.test", opportunity_id: "opportunity-1" }] };
    }
    this.db.candidateSql = this.sql;
    const latestAssessmentGuard = this.sql.includes("newer.event_type='assessment_sent'");
    const idempotencyGuard = this.sql.includes("lark_mail_send_attempts sent");
    return { results: (this.db.hasNewerAssessment && latestAssessmentGuard) ||
      (this.db.attempted && idempotencyGuard) ? [] : this.db.rows };
  }
  async first() {
    if (this.sql.includes("customer_contacted_multi_recipient")) return this.db.ambiguousOutbound ? { found: 1 } : null;
    if (this.sql.includes("json_each")) return this.db.priorOutbound ? { found: 1 } : null;
    if (this.sql.includes("lark_mail_messages")) return this.db.reply ? { found: 1 } : null;
    if (this.sql.includes("lower(event_type)")) return this.db.booking ? { found: 1 } : null;
    if (this.sql.includes("access_token_ciphertext")) return this.db.connection;
    if (this.sql.includes("granted_scopes")) return { granted_scopes: this.db.sendScope ? "mail:user_mailbox.message:send" : "mail:user_mailbox.message:read" };
    if (this.sql.includes("lark_mail_folder_sync_state")) return this.db.sentCursor;
    if (this.sql.includes("people WHERE lower(email)")) return { id: "person-1" };
    if (this.sql.includes("enquiries WHERE lower(email)")) return { id: "enquiry-1" };
    throw new Error("Unexpected first query: " + this.sql);
  }
  async run() {
    this.db.runCalls.push({ sql: this.sql, values: this.values });
    if (this.sql.includes("INSERT OR IGNORE INTO lark_mail_send_attempts")) {
      if (this.db.attempted) return { meta: { changes: 0 } };
      this.db.attempted = true;
      this.db.attemptValues = this.values;
    }
    return { meta: { changes: 1 } };
  }
}
class Database {
  constructor(row, connection = null) {
    this.rows = [row]; this.reply = false; this.booking = false; this.hasNewerAssessment = false;
    this.batchCalls = []; this.runCalls = []; this.connection = connection;
    this.sendScope = true; this.attempted = false; this.priorOutbound = false; this.sentCursor = null;
    this.ambiguousOutbound = false;
  }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) {
    this.batchCalls.push(statements);
    return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
  }
}

async function connectedMailbox(secret) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ewm-lark-user-token-v1:${secret}`));
  const key = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const token = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode("synthetic-test-token"));
  const base64 = value => btoa(String.fromCharCode(...new Uint8Array(value)));
  return {
    status: "connected", access_token_ciphertext: base64(token), access_token_iv: base64(iv),
    access_token_expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    granted_scopes: "mail:user_mailbox.message:send",
  };
}

for (const gate of ["reply", "booking"]) {
  test("no review draft is created when a " + gate + " was recorded", async () => {
    const db = new Database(eligible());
    if (gate === "reply") db.reply = true;
    if (gate === "booking") db.booking = true;
    const result = await processAssessmentFollowUps({ DB: db }, now);
    assert.deepEqual(result, { eligible: 1, accepted_by_lark: 0, held: 1, deferred: 0, uncertain: 0 });
    assert.equal(db.batchCalls.length, 0);
  });
}

test("does not prepare a follow-up draft against a superseded assessment", async () => {
  const db = new Database(eligible());
  db.hasNewerAssessment = true;
  const result = await processAssessmentFollowUps({ DB: db }, now);
  assert.deepEqual(result, { eligible: 0, accepted_by_lark: 0, held: 0, deferred: 0, uncertain: 0 });
  assert.match(db.candidateSql, /NOT EXISTS \(SELECT 1 FROM activity_events newer/);
  assert.match(db.candidateSql, /newer\.occurred_at>a\.occurred_at/);
  assert.equal(db.batchCalls.length, 0);
});

test("due follow-up is safely held when mail credentials are unavailable", async () => {
  const db = new Database(eligible());
  const result = await processAssessmentFollowUps({ DB: db }, now);
  assert.deepEqual(result, { eligible: 1, accepted_by_lark: 0, held: 1, deferred: 0, uncertain: 0 });
  assert.equal(db.batchCalls.length, 0);
  assert.equal(db.runCalls.some(call => /INSERT INTO lark_mail_send_attempts/.test(call.sql)), false);
});

test("eligible owner-scheduled follow-up sends once using the approved template", async () => {
  const secret = "synthetic-test-secret";
  const db = new Database(eligible(), await connectedMailbox(secret));
  const savedFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    const payload = String(url).endsWith("/drafts")
      ? { code: 0, data: { draft: { id: "synthetic-draft" } } }
      : { code: 0, data: { message_id: "synthetic-message" } };
    return { ok: true, json: async () => payload };
  };
  try {
    const result = await processAssessmentFollowUps({ DB: db, LARK_APP_SECRET: secret }, now);
    assert.deepEqual(result, { eligible: 1, accepted_by_lark: 1, held: 0, deferred: 0, uncertain: 0 });
    assert.equal(requests.length, 2);
    assert.match(requests[0].url, /\/drafts$/);
    assert.match(requests[1].url, /\/drafts\/synthetic-draft\/send$/);
    assert.equal(db.attemptValues[0], "assessment-follow-up:assessment:request-1");
    assert.equal(db.batchCalls.length, 1);
    assert.match(db.batchCalls[0][1].sql, /assessment_follow_up_accepted/);
    assert.equal(db.batchCalls[0][1].values[0], "assessment-follow-up-accepted:assessment:request-1");
    const encodedRaw = JSON.parse(requests[0].init.body).raw;
    const raw = atob(encodedRaw.replace(/-/g, "+").replace(/_/g, "/"));
    assert.match(raw, /To: casey@example\.test/);
    const bodyText = atob(raw.split("\r\n\r\n")[1]);
    assert.match(bodyText, /energy assessment we sent on 20 October 2026/);
    assert.match(bodyText, /no pressure to proceed/i);
    const rerun = await processAssessmentFollowUps({ DB: db, LARK_APP_SECRET: secret }, now);
    assert.deepEqual(rerun, { eligible: 0, accepted_by_lark: 0, held: 0, deferred: 0, uncertain: 0 });
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = savedFetch;
  }
});

test("follow-up waits until the full Sent-folder history has been indexed", async () => {
  const secret = "synthetic-test-secret";
  const db = new Database(eligible(), await connectedMailbox(secret));
  let calls = 0;
  const savedFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: true, json: async () => ({ code: 0, data: { items: [], has_more: true, page_token: "next-sent-page" } }) };
  };
  try {
    const sent = await syncSentMessages({ DB: db, LARK_APP_SECRET: secret });
    assert.equal(sent.backfill_complete, false);
    assert.equal(db.runCalls.some(call => call.sql.includes("lark_mail_folder_sync_state")), true);
    const result = await processAssessmentFollowUps({ DB: db, LARK_APP_SECRET: secret }, now, { sentHistoryReady: sent.backfill_complete });
    assert.deepEqual(result, {
      eligible: 1, accepted_by_lark: 0, held: 0, deferred: 1, uncertain: 0,
      sent_history_backfill_pending: true,
    });
    assert.equal(calls, 2);
    assert.equal(db.attempted, false);
  } finally {
    globalThis.fetch = savedFetch;
  }
});

test("Sent-folder backfill stores single-recipient metadata and guards multi-recipient customer contact", async () => {
  const secret = "synthetic-test-secret";
  const db = new Database(eligible(), await connectedMailbox(secret));
  const savedFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    const urlText = String(url);
    requests.push({ url: urlText, init });
    if (urlText.includes("/batch_get")) {
      const ids = JSON.parse(init.body).message_ids;
      return { ok: true, json: async () => ({ code: 0, data: { messages: ids.map((message_id, i) => ({
        message_id, thread_id: "thread-1", subject: `Owner note ${i + 1}`,
        head_from: { mail_address: "mark@energywithmark.com.au", name: "Mark" },
        to: message_id === "sent-2"
          ? [{ mail_address: "casey@example.test" }, { mail_address: "other@example.test" }]
          : [{ mail_address: "casey@example.test" }], internal_date: String(Date.now()),
      })) } }) };
    }
    const parsed = new URL(urlText);
    if (parsed.searchParams.get("page_token")) {
      return { ok: true, json: async () => ({ code: 0, data: { items: ["sent-2"], has_more: false } }) };
    }
    return { ok: true, json: async () => ({ code: 0, data: { items: ["sent-1"], has_more: true, page_token: "cursor-1" } }) };
  };
  try {
    const result = await syncSentMessages({ DB: db, LARK_APP_SECRET: secret });
    assert.deepEqual(result, { listed: 2, pages_scanned: 2, indexed: 1, ambiguous_contacts_guarded: 1, assessment_sent_confirmed: 0, backfill_complete: true, synced_at: result.synced_at });
    assert.equal(requests.length, 3);
    assert.equal(requests.some(item => item.url.includes("folder_id=SENT")), true);
    assert.equal(db.runCalls.filter(call => call.sql.includes("INSERT INTO lark_mail_messages")).length, 1);
    const guard = db.runCalls.find(call => call.sql.includes("customer_contacted_multi_recipient"));
    assert.ok(guard);
    assert.equal(guard.values[1], "enquiry-1");
    assert.equal(guard.values.some(value => value === "other@example.test"), false);
    for (const insert of db.runCalls.filter(call => call.sql.includes("INSERT INTO lark_mail_messages"))) {
      assert.match(insert.sql, /VALUES \(\?, \?, 'SENT', \?, \?, \?, \?, \?, '', '\[\]'/);
      assert.equal(insert.values[3], "mark@energywithmark.com.au");
    }
    const state = db.runCalls.find(call => call.sql.includes("INSERT INTO lark_mail_folder_sync_state"));
    assert.equal(state.values[1], 1);
  } finally {
    globalThis.fetch = savedFetch;
  }
});

test("known outbound contact after assessment blocks the automated follow-up", async () => {
  const db = new Database(eligible());
  db.priorOutbound = true;
  const result = await processAssessmentFollowUps({ DB: db }, now);
  assert.deepEqual(result, { eligible: 1, accepted_by_lark: 0, held: 1, deferred: 0, uncertain: 0 });
  assert.equal(db.attempted, false);
});

test("a multi-recipient sent email involving the customer blocks the automated follow-up", async () => {
  const db = new Database(eligible());
  db.ambiguousOutbound = true;
  const result = await processAssessmentFollowUps({ DB: db }, now);
  assert.deepEqual(result, { eligible: 1, accepted_by_lark: 0, held: 1, deferred: 0, uncertain: 0 });
  assert.equal(db.attempted, false);
});

test("phone follow-up is recorded for owner review and never sent by email", async () => {
  const db = new Database({
    ...eligible(),
    owner_follow_up_action: "Call customer to follow up on the assessment",
  });
  const result = await processAssessmentFollowUps({ DB: db }, now);
  assert.deepEqual(result, { eligible: 1, accepted_by_lark: 0, held: 1, deferred: 0, uncertain: 0 });
  const review = db.runCalls.find(call => call.sql.includes("assessment_follow_up_owner_review"));
  assert.ok(review);
  assert.equal(review.values[0], "assessment-follow-up-owner-review:assessment:request-1");
  assert.equal(JSON.parse(review.values[3]).requires_owner_review, true);
  assert.equal(db.attempted, false);
});

