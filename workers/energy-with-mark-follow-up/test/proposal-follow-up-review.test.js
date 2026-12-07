import test from "node:test";
import assert from "node:assert/strict";
import {
  prepareProposalFollowUpReviews,
  proposalFollowUpHoldCode,
} from "../src/index.js";

const now = new Date("2026-10-27T00:00:00.000Z");
const eligible = () => ({
  sent_event_id: "sent-event-1",
  sent_message_id: "lark-message-1",
  enquiry_id: "enquiry-1",
  opportunity_id: "opportunity-1",
  sent_at: "2026-10-20T01:00:00.000Z",
  proposal_version: "v3",
  proposal_url: "https://app.opensolar.com/projects/OS-43827/proposals/123",
  valid_until: "2026-11-30",
  customer_name: "Casey Example",
  email: "casey@example.test",
  contact_consent: 1,
  contact_preference: "email",
  enquiry_status: "proposal_sent",
  opportunity_stage: "proposal_sent",
  do_not_contact: 0,
  next_action_at: "2026-10-26T00:00:00.000Z",
  owner_follow_up_action: "Follow up on the proposal",
  promised_at: "2026-10-26T00:00:00.000Z",
  owner_follow_up_updated_at: "2026-10-21T01:00:00.000Z",
});

test("a proposal follow-up requires sent proof, permission, a live proposal and a due owner plan", () => {
  assert.equal(proposalFollowUpHoldCode(eligible(), { now }), null);
  for (const [change, expected] of [
    [{ sent_message_id: null }, "source_send_not_verified"],
    [{ do_not_contact: 1 }, "contact_suppressed"],
    [{ contact_consent: 0 }, "email_permission_changed"],
    [{ contact_preference: "phone" }, "email_permission_changed"],
    [{ email: "bad" }, "invalid_email"],
    [{ enquiry_status: "declined" }, "proposal_no_longer_active"],
    [{ opportunity_stage: "accepted" }, "proposal_no_longer_active"],
    [{ promised_at: "not-a-date" }, "owner_plan_missing"],
    [{ next_action_at: "2026-10-25T00:00:00.000Z" }, "owner_plan_changed"],
    [{ owner_follow_up_action: "Review enquiry" }, "not_a_proposal_follow_up"],
    [{ promised_at: "2026-10-28T00:00:00.000Z", next_action_at: "2026-10-28T00:00:00.000Z" }, "follow_up_not_due"],
    [{ valid_until: "2026-10-26" }, "proposal_expired_or_invalid"],
    [{ proposal_url: "https://opensolar.com.evil.example/x" }, "proposal_link_unverified"],
  ]) {
    assert.equal(proposalFollowUpHoldCode({ ...eligible(), ...change }, { now }), expected);
  }
  assert.equal(proposalFollowUpHoldCode(eligible(), { hasReply: true, now }), "customer_replied");
  assert.equal(proposalFollowUpHoldCode(eligible(), { hasBooking: true, now }), "booking_recorded");
});

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async all() { this.db.candidateSql = this.sql; return { results: this.db.rows }; }
  async first() {
    if (this.sql.includes("lark_mail_messages")) return this.db.reply ? { found: 1 } : null;
    if (this.sql.includes("lower(event_type)")) return this.db.booking ? { found: 1 } : null;
    throw new Error("Unexpected first query: " + this.sql);
  }
}
class Database {
  constructor(row) { this.rows = [row]; this.reply = false; this.booking = false; this.batchCalls = []; }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) {
    this.batchCalls.push(statements);
    return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
  }
}

for (const gate of ["reply", "booking"]) {
  test("does not prepare a proposal follow-up after a recorded " + gate, async () => {
    const db = new Database(eligible());
    db[gate] = true;
    const result = await prepareProposalFollowUpReviews({ DB: db }, now);
    assert.deepEqual(result, { eligible: 1, owner_review_drafts: 0, held: 1 });
    assert.equal(db.batchCalls.length, 0);
  });
}

test("a due proposal creates one internal, owner-review draft and never sends mail", async () => {
  const db = new Database(eligible());
  const result = await prepareProposalFollowUpReviews({ DB: db }, now);
  assert.deepEqual(result, { eligible: 1, owner_review_drafts: 1, held: 0 });
  assert.ok(db.candidateSql.includes("json_extract(sent.details_json, '$.action')='sent_confirmed'"));
  assert.match(db.candidateSql, /proposal_version/);
  assert.equal(db.batchCalls.length, 1);
  const insert = db.batchCalls[0][0];
  assert.match(insert.sql, /proposal_follow_up_prepared/);
  const details = JSON.parse(insert.values[3]);
  assert.equal(details.requires_owner_review, true);
  assert.equal(details.ai_generated, false);
  assert.match(details.note, /Hi Casey,/);
  assert.match(details.note, /version v3/);
  assert.match(details.note, /no pressure to proceed/i);
  assert.match(details.note, /does not oblige you to buy/i);
  assert.equal(db.batchCalls.flat().some(statement => /lark_mail_send_attempts|\/drafts|\/send/.test(statement.sql)), false);
});

