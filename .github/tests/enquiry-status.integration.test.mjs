import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost } from "../../functions/api/enquiry-status.ts";
import { encryptRefreshToken, ensureCalendarTable } from "../../functions/api/crm/calendar/_oauth.js";
import { listConsultationSlots } from "../../functions/consultation-scheduling.ts";

const migrationDirectory = new URL("../../migrations/", import.meta.url);
const migrations = readdirSync(migrationDirectory).filter(file => /^\d{4}_.+\.sql$/.test(file)).sort();

function createD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of migrations) {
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
  return {
    prepare(sql) {
      let values = [];
      return {
        bind(...bound) { values = bound; return this; },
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
    one(sql) { return sqlite.prepare(sql).get(); },
  };
}

function seedEnquiry(DB, { stage = "enquiry_received", doNotContact = 0, identityReview = 0 } = {}) {
  DB.prepare("INSERT INTO people (id, full_name, email, phone, do_not_contact) VALUES (?, ?, ?, ?, ?)")
    .bind("person-1", "Synthetic Test Customer", "customer@example.invalid", "+61 400 000 000", doNotContact).run();
  DB.prepare("INSERT INTO opportunities (id, person_id, interest, stage, next_action) VALUES (?, ?, ?, ?, ?)")
    .bind("opportunity-1", "person-1", "Solar", stage, "Review enquiry").run();
  DB.prepare("INSERT INTO enquiries (id, submission_id, reference, person_id, opportunity_id, email, name, phone, interest, contact_consent, identity_review_required, customer_progress) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind("enquiry-1", "synthetic-status-submission", "EWM-0012AB34CD", "person-1", "opportunity-1", "customer@example.invalid", "Synthetic Test Customer", "+61 400 000 000", "Solar", 1, identityReview, "bill_needed").run();
  return DB;
}

function request(body, origin = "https://ewm.test") {
  return new Request("https://ewm.test/api/enquiry-status", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const validLookup = { reference: " ewm-0012ab34cd ", email: " CUSTOMER@example.invalid " };

test("matching reference and email returns progress without exposing contact or address data", async () => {
  const DB = createD1();
  seedEnquiry(DB);
  const response = await onRequestPost({ request: request(validLookup), env: { DB } });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.status, "Enquiry received — bill still needed");
  assert.equal(body.discussion_choice_available, false);
  assert.equal(body.phone_on_file, true);
  assert.equal(JSON.stringify(body).includes("customer@example.invalid"), false);
  assert.equal(JSON.stringify(body).includes("Synthetic Test Customer"), false);
});

test("incorrect email and cross-origin lookups do not reveal or change enquiry data", async () => {
  const DB = createD1();
  seedEnquiry(DB);
  const before = DB.one("SELECT customer_progress, updated_at FROM enquiries WHERE id='enquiry-1'");
  const wrongEmail = await onRequestPost({
    request: request({ reference: "EWM-0012AB34CD", email: "other@example.invalid" }),
    env: { DB },
  });
  assert.equal(wrongEmail.status, 404);
  assert.match((await wrongEmail.json()).error, /could not match/);
  const crossOrigin = await onRequestPost({ request: request(validLookup, "https://attacker.invalid"), env: { DB } });
  assert.equal(crossOrigin.status, 403);
  assert.equal(DB.count("activity_events"), 0);
  assert.deepEqual(DB.one("SELECT customer_progress, updated_at FROM enquiries WHERE id='enquiry-1'"), before);
});

test("suppressed or owner-review contacts cannot record a discussion request", async () => {
  for (const options of [{ stage: "assessment_sent", doNotContact: 1 }, { stage: "assessment_sent", identityReview: 1 }]) {
    const DB = createD1();
    seedEnquiry(DB, options);
    const response = await onRequestPost({
      request: request({ ...validLookup, discussion_preference: "phone", request_id: "58b7a1f1-7cd8-4af0-a58c-03d87a6f7a23" }),
      env: { DB },
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /No contact was started/);
    assert.equal(DB.count("activity_events"), 0);
    assert.equal(DB.one("SELECT next_action FROM opportunities WHERE id='opportunity-1'").next_action, "Review enquiry");
  }
});

test("eligible customer discussion choice is recorded once and retry is idempotent", async () => {
  const DB = createD1();
  seedEnquiry(DB, { stage: "assessment_sent" });
  const body = { ...validLookup, discussion_preference: "phone", request_id: "58b7a1f1-7cd8-4af0-a58c-03d87a6f7a23" };
  const first = await onRequestPost({ request: request(body), env: { DB } });
  assert.equal(first.status, 200);
  assert.equal((await first.json()).already_recorded, false);
  assert.equal(DB.count("activity_events"), 1);
  assert.equal(DB.one("SELECT next_action FROM opportunities WHERE id='opportunity-1'").next_action, "Arrange customer phone consultation");

  const retry = await onRequestPost({ request: request(body), env: { DB } });
  assert.equal(retry.status, 200);
  const result = await retry.json();
  assert.equal(result.already_recorded, true);
  assert.equal(result.discussion_preference, "phone");
  assert.equal(DB.count("activity_events"), 1);
});

test("customer-selected appointment is confirmed only after live availability and Calendar accept it", async () => {
  const DB = createD1();
  seedEnquiry(DB, { stage: "assessment_sent" });
  const slot = listConsultationSlots(Date.now(), [], 1)[0];
  const recorded = new Date().toISOString();
  DB.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,?,?,?,?)")
    .bind("customer-discussion:58b7a1f1-7cd8-4af0-a58c-03d87a6f7a23", "enquiry-1", "opportunity-1", "customer_discussion_choice", "Phone consultation requested", JSON.stringify({ preference: "phone", recorded_at: recorded }), recorded).run();
  DB.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,?,?,?,?)")
    .bind("consultation-slots:58b7a1f1-7cd8-4af0-a58c-03d87a6f7a23", "enquiry-1", "opportunity-1", "consultation_slots_offered", "Live consultation times offered", JSON.stringify({ slots: [slot], expires_at: new Date(Date.now() + 60_000).toISOString() }), recorded).run();
  await ensureCalendarTable(DB);
  const protectedToken = await encryptRefreshToken("synthetic-refresh-token", "synthetic-key");
  DB.prepare("INSERT INTO google_calendar_connection (id,provider_email,refresh_token_ciphertext,refresh_token_iv,scopes,status,connected_at) VALUES (1,?,?,?,?,?,?)")
    .bind("mark.fitzpatrick@classaenergy.com.au", protectedToken.ciphertext, protectedToken.iv, "https://www.googleapis.com/auth/calendar.events.freebusy https://www.googleapis.com/auth/calendar.events.owned", "connected", recorded).run();

  const priorFetch = globalThis.fetch;
  let invited = false;
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    if (href.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "synthetic-access-token" });
    if (href.endsWith("/freeBusy")) return Response.json({ calendars: { primary: { busy: [] } } });
    if (href.includes("/events/") && init.method === "GET") return Response.json({ error: { code: 404 } }, { status: 404 });
    if (href.includes("/events?") && init.method === "POST") {
      invited = true;
      const event = JSON.parse(init.body);
      return Response.json({ ...event, status: "confirmed" });
    }
    throw new Error("unexpected_calendar_request");
  };
  try {
    const body = { ...validLookup, booking_slot_id: slot.slot_id, booking_request_id: "e4a8309c-3c66-4bef-8e54-82754c77573f" };
    const response = await onRequestPost({ request: request(body), env: { DB, GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret", GOOGLE_CALENDAR_TOKEN_KEY: "synthetic-key", GOOGLE_CALENDAR_ALLOWED_EMAIL: "mark.fitzpatrick@classaenergy.com.au" } });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.booking.confirmed, true);
    assert.equal(result.booking.start, slot.start);
    assert.equal(invited, true);
    assert.equal(DB.one("SELECT event_type FROM activity_events WHERE id='consultation-booking:enquiry-1'").event_type, "consultation_booking_confirmed");
    assert.equal(DB.one("SELECT next_action FROM opportunities WHERE id='opportunity-1'").next_action, "Prepare for confirmed customer consultation");
  } finally {
    globalThis.fetch = priorFetch;
  }
});

test("booking retry returns the confirmed time without creating a second Calendar event", async () => {
  const DB = createD1();
  seedEnquiry(DB, { stage: "assessment_sent" });
  const slot = listConsultationSlots(Date.now(), [], 1)[0];
  const recorded = new Date().toISOString();
  const reservationId = "consultation-booking:enquiry-1";
  DB.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,?,?,?,?)")
    .bind("customer-discussion:58b7a1f1-7cd8-4af0-a58c-03d87a6f7a23", "enquiry-1", "opportunity-1", "customer_discussion_choice", "Phone consultation requested", JSON.stringify({ preference: "phone", recorded_at: recorded }), recorded).run();
  DB.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,?,?,?,?)")
    .bind(reservationId, "enquiry-1", "opportunity-1", "consultation_booking_confirmed", "Customer consultation booked", JSON.stringify({ state: "confirmed", slot, confirmed_at: recorded, event_id: "synthetic-event" }), recorded).run();
  const priorFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("retry_must_not_call_calendar"); };
  try {
    const response = await onRequestPost({
      request: request({ ...validLookup, booking_slot_id: slot.slot_id, booking_request_id: "e4a8309c-3c66-4bef-8e54-82754c77573f" }),
      env: { DB },
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.already_booked, true);
    assert.equal(result.booking.start, slot.start);
  } finally { globalThis.fetch = priorFetch; }
});


