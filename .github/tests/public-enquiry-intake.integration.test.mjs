import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost } from "../../functions/api/enquiries.ts";

const migrationDirectory = new URL("../../migrations/", import.meta.url);
const migrations = readdirSync(migrationDirectory).filter(file => /^\d{4}_.+\.sql$/.test(file)).sort();

function createD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of migrations) {
    if (file === "0031_campaign_approval_limits.sql") {
      // The current Production approval table predates its numbered schema
      // fixture. Keep it empty so this test validates migration compatibility
      // without creating or authorising any campaign.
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

function request(body, origin = "https://ewm.test") {
  return new Request("https://ewm.test/api/enquiries", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const validEnquiry = {
  submission_id: "89e6b823-c9ca-4868-8137-daa1acfb2f99",
  name: "Synthetic Test Customer",
  email: "intake-test@example.invalid",
  interest: "Solar",
  contact_preference: "email",
  consent: "yes",
  marketing_consent: "no",
  website: "",
  property_type: "home",
  property_address: "1 Synthetic Street",
  property_suburb: "Testville",
  property_state: "VIC",
  postcode: "3000",
  message: "Synthetic integration test only",
};

test("public enquiry saves linked CRM records and makes retries idempotent", async () => {
  const DB = createD1();
  const env = { DB };
  const first = await onRequestPost({ request: request(validEnquiry), env });
  assert.equal(first.status, 202);
  const saved = await first.json();
  assert.equal(saved.ok, true);
  assert.match(saved.reference, /^EWM-[A-F0-9]{10}$/);
  assert.equal(DB.count("people"), 1);
  assert.equal(DB.count("properties"), 1);
  assert.equal(DB.count("opportunities"), 1);
  assert.equal(DB.count("enquiries"), 1);
  assert.equal(DB.count("activity_events"), 1);
  assert.equal(DB.count("opportunity_properties"), 1);
  assert.equal(DB.one("SELECT contact_consent FROM enquiries").contact_consent, 1);
  assert.equal(DB.one("SELECT contact_preference FROM enquiries").contact_preference, "email");
  assert.equal(DB.one("SELECT marketing_consent FROM enquiries").marketing_consent, 0);
  assert.equal(DB.one("SELECT event_type FROM activity_events").event_type, "public_enquiry_received");

  const retry = await onRequestPost({ request: request(validEnquiry), env });
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), { ok: true, reference: saved.reference, duplicate: true });
  assert.equal(DB.count("enquiries"), 1);
  assert.equal(DB.count("people"), 1);
});


test("rich calculator assessment requests stay bounded and store only the sanitized snapshot", async () => {
  const DB = createD1();
  const assessment = {
    ...validEnquiry,
    submission_id: "ca82fa22-a178-4eb3-9a80-8510a45f17cd",
    name: "Synthetic Large Calculator Assessment",
    email: "large-assessment@example.invalid",
    interest: "Free personal energy assessment",
    calculator_snapshot: {
      schema: "ewm-detailed-calculator-input/v1",
      inputs: {
        property_type: "home",
        tariff_type: "flat",
        usage_timing: "mixed",
        existing_solar: "no",
        battery_status: "",
        battery_interest: "no",
        postcode: "3000",
      },
      estimate: null,
      incentives: {
        status: "official_eligibility_check_required",
        reviewed_on: "2026-10-26",
        headline: "Check official pathways",
        postcode: "3000",
        property_type: "home",
        solar_stcs: {
          title: "Solar STCs",
          status: "may_apply",
          message: "Check current eligibility.",
          source_url: "https://cer.gov.au",
          estimate: null,
        },
        state_and_local: {
          title: "State and local programs",
          status: "postcode_search_required",
          message: "Check current local programs.",
          source_url: "https://energy.gov.au",
          estimate: null,
        },
        pricing: {
          incentive_value_deducted_aud: null,
          solar_certificate_discount_applied: false,
          battery_program_discount_applied: false,
          state_or_local_incentive_applied: false,
        },
      },
      client_rendering_cache: "x".repeat(18_000),
    },
  };
  assert.ok(new TextEncoder().encode(JSON.stringify(assessment)).byteLength > 16 * 1024);
  const response = await onRequestPost({ request: request(assessment), env: { DB } });
  assert.equal(response.status, 202);
  assert.equal(DB.count("enquiries"), 1);
  const stored = DB.one("SELECT calculator_snapshot_json FROM enquiries").calculator_snapshot_json;
  assert.ok(new TextEncoder().encode(stored).byteLength <= 16_000);
  assert.equal(JSON.parse(stored).schema, "ewm-calculator-snapshot/v2");
  assert.equal(stored.includes("client_rendering_cache"), false);
});

test("oversized enquiry bodies are rejected before any CRM writes", async () => {
  const DB = createD1();
  const oversized = { ...validEnquiry, submission_id: "4474af91-9a77-4edc-b82d-0f7af016b4f1", unused_payload: "x".repeat(65 * 1024) };
  const response = await onRequestPost({ request: request(oversized), env: { DB } });
  assert.equal(response.status, 413);
  for (const table of ["people", "properties", "opportunities", "enquiries", "activity_events"]) {
    assert.equal(DB.count(table), 0, table);
  }
});

test("personal assessment request accepts its form category and records independent ChatGPT permission", async () => {
  const DB = createD1();
  const assessment = {
    ...validEnquiry,
    submission_id: "7d4e5019-ace7-46bc-8d6c-7083d80719bb",
    name: "Synthetic Assessment Customer",
    email: "assessment-opt-in@example.invalid",
    interest: "Free personal energy assessment",
    assessment_ai_handoff_consent: "yes",
  };
  const response = await onRequestPost({ request: request(assessment), env: { DB } });
  assert.equal(response.status, 202);
  assert.equal((await response.json()).ok, true);
  const enquiry = DB.one("SELECT interest, contact_consent, marketing_consent FROM enquiries");
  assert.equal(enquiry.interest, "Free personal energy assessment");
  assert.equal(enquiry.contact_consent, 1);
  assert.equal(enquiry.marketing_consent, 0);
  const permission = DB.one("SELECT details_json FROM activity_events WHERE event_type='customer_assessment_chatgpt_handoff_permission'");
  assert.deepEqual(JSON.parse(permission.details_json), {
    allowed: true,
    scope: "assessment_draft_brief_for_chatgpt",
    consent_text_version: "assessment-chatgpt-handoff-v1",
    recorded_at: JSON.parse(permission.details_json).recorded_at,
  });
  assert.equal(DB.count("people"), 1);
  assert.equal(DB.count("enquiries"), 1);
});

test("personal assessment remains available without optional ChatGPT permission", async () => {
  const DB = createD1();
  const assessment = {
    ...validEnquiry,
    submission_id: "41c91221-537c-431a-a199-67d0ff4d7a75",
    name: "Synthetic Assessment Customer",
    email: "assessment-no-opt-in@example.invalid",
    interest: "Free personal energy assessment",
    assessment_ai_handoff_consent: "no",
  };
  const response = await onRequestPost({ request: request(assessment), env: { DB } });
  assert.equal(response.status, 202);
  assert.equal((await response.json()).ok, true);
  assert.equal(DB.count("enquiries"), 1);
  assert.equal(DB.one("SELECT contact_consent FROM enquiries").contact_consent, 1);
  assert.equal(DB.one("SELECT marketing_consent FROM enquiries").marketing_consent, 0);
  const permission = DB.one("SELECT details_json FROM activity_events WHERE event_type='customer_assessment_chatgpt_handoff_permission'");
  assert.equal(JSON.parse(permission.details_json).allowed, false);
});

test("missing contact consent and cross-origin requests are rejected without writes", async () => {
  const DB = createD1();
  const env = { DB };
  const missingConsent = await onRequestPost({
    request: request({ ...validEnquiry, submission_id: "b9b88ad9-32c5-43eb-8f4e-012e5f8252ad", consent: "no" }),
    env,
  });
  assert.equal(missingConsent.status, 400);
  const crossOrigin = await onRequestPost({ request: request(validEnquiry, "https://attacker.invalid"), env });
  assert.equal(crossOrigin.status, 403);
  for (const table of ["people", "properties", "opportunities", "enquiries", "activity_events"]) {
    assert.equal(DB.count(table), 0, table);
  }
});


const multiSiteEnquiry = {
  ...validEnquiry,
  submission_id: "9d1c9dc8-0426-46a2-bb06-9c159f977a29",
  name: "Synthetic Multi-site Customer",
  email: "multi-site@example.invalid",
  interest: "Business or farm energy",
  property_type: "multi_site",
  property_name: "",
  property_address: "",
  property_suburb: "",
  property_state: "",
  postcode: "",
  properties: [
    { property_type: "farm", property_name: "Synthetic North Farm", property_address: "1 Example Road", property_suburb: "Testville", property_state: "VIC", postcode: "3500" },
    { property_type: "business", property_name: "Synthetic Packing Shed", property_address: "2 Example Road", property_suburb: "Testville", property_state: "VIC", postcode: "3500" },
  ],
};

test("multi-site enquiry saves each distinct site and links them to one opportunity", async () => {
  const DB = createD1();
  const response = await onRequestPost({ request: request(multiSiteEnquiry), env: { DB } });
  assert.equal(response.status, 202);
  const result = await response.json();
  assert.equal(result.ok, true);
  assert.equal(DB.count("people"), 1);
  assert.equal(DB.count("enquiries"), 1);
  assert.equal(DB.count("properties"), 2);
  assert.equal(DB.count("opportunities"), 1);
  assert.equal(DB.count("opportunity_properties"), 2);
  const enquiry = DB.one("SELECT property_type, properties_json FROM enquiries");
  assert.equal(enquiry.property_type, "multi_site");
  assert.equal(JSON.parse(enquiry.properties_json).length, 2);
  assert.equal(DB.one("SELECT count(*) AS count FROM activity_events WHERE event_type='public_enquiry_received'").count, 1);
});

test("duplicate multi-site locations are rejected before any CRM writes", async () => {
  const DB = createD1();
  const duplicate = {
    ...multiSiteEnquiry,
    submission_id: "c11f9b0d-ffbe-4414-a7c5-98fce47e2631",
    properties: [multiSiteEnquiry.properties[0], multiSiteEnquiry.properties[0]],
  };
  const response = await onRequestPost({ request: request(duplicate), env: { DB } });
  assert.equal(response.status, 400);
  for (const table of ["people", "properties", "opportunities", "enquiries", "activity_events", "opportunity_properties"]) {
    assert.equal(DB.count(table), 0, table);
  }
});

test("identity mismatch holds multi-site links for owner review", async () => {
  const DB = createD1();
  DB.prepare("INSERT INTO people (id, full_name, email, phone) VALUES (?, ?, ?, ?)")
    .bind("existing-person", "Different Synthetic Person", multiSiteEnquiry.email, null).run();
  const response = await onRequestPost({
    request: request({ ...multiSiteEnquiry, submission_id: "f64f842e-8062-4f06-91b8-86ed0a721815" }),
    env: { DB },
  });
  assert.equal(response.status, 202);
  const enquiry = DB.one("SELECT identity_review_required, status, properties_json FROM enquiries");
  assert.equal(enquiry.identity_review_required, 1);
  assert.equal(enquiry.status, "identity_review");
  assert.ok(JSON.parse(enquiry.properties_json).every(site => site.property_id === null && site.match_status === "pending_identity_review"));
  assert.equal(DB.count("properties"), 0);
  assert.equal(DB.count("opportunity_properties"), 0);
  assert.equal(DB.one("SELECT property_id FROM opportunities").property_id, null);
});
test("public enquiry acknowledgement distinguishes identity review, assessment bill need and ordinary enquiries", () => {
  const site = readFileSync(new URL("../../site.js", import.meta.url), "utf8");
  assert.match(site, /if \(body\.identity_review === true\)/);
  assert.match(site, /No details have been merged/);
  assert.match(site, /intake.interest === "Free personal energy assessment"/);
  assert.match(site, /bill is not attached to this request yet/);
  const assessmentBranch = site.indexOf('intake.interest === "Free personal energy assessment"');
  const ordinaryStart = site.indexOf("} else {", assessmentBranch);
  const ordinaryEnd = site.indexOf("\n  }", ordinaryStart);
  const ordinary = site.slice(ordinaryStart, ordinaryEnd);
  assert.ok(ordinary.includes("Thanks — your enquiry is saved as reference"), "ordinary acknowledgement branch exists");
  assert.ok(ordinary, "ordinary enquiry acknowledgement branch exists");
  assert.doesNotMatch(ordinary, /bill|bill-upload/i);
});

test("Instagram CHECK assessment creates one genuine enquiry with visitor-reported channel, not marketing consent", async()=>{
 const DB=createD1();
 const lead={...validEnquiry,submission_id:"f6e78aa0-b986-4218-9a82-a34c026ee55a",
  name:"Synthetic Instagram Assessment",email:"ig-attribution@example.invalid",
  interest:"Free personal energy assessment",
  social_referral:{utm_source:"instagram",utm_medium:"dm",utm_campaign:"ig_check_v1"}};
 const response=await onRequestPost({request:request(lead),env:{DB}});
 assert.equal(response.status,202);
 assert.equal(DB.count("enquiries"),1);
 assert.equal(DB.count("people"),1);
 assert.equal(DB.count("opportunities"),1);
 assert.equal(DB.one("SELECT marketing_consent FROM enquiries").marketing_consent,0);
 const row=DB.one("SELECT summary,details_json FROM activity_events WHERE event_type='public_enquiry_received'");
 assert.match(row.summary,/visitor-reported Instagram CHECK campaign/);
 const data=JSON.parse(row.details_json);
 assert.deepEqual(data.social_referral,{
  channel:"instagram_dm",provider:"manychat",campaign:"ig_check_v1",
  purpose:"requested_energy_check",
  evidence_class:"visitor_supplied_website_campaign_labels",
  provider_conversation_verified:false,consent_not_inferred:true
 });
 assert.equal(data.consent_scope,"respond_to_this_enquiry");
 assert.equal(data.marketing_consent,false);
 assert.equal(JSON.stringify(data).includes("instagram_user_id"),false);
 const retry=await onRequestPost({request:request(lead),env:{DB}});
 assert.equal(retry.status,200);
 assert.equal(DB.count("enquiries"),1);
});

test("Existing Facebook CHECK attribution remains distinct from Instagram",async()=>{
 const DB=createD1();
 const lead={...validEnquiry,submission_id:"362a279f-bc90-48c1-a302-0385705af519",
  name:"Synthetic Facebook Attribution",email:"fb-attribution@example.invalid",
  social_referral:{utm_source:"manychat",utm_medium:"messenger",utm_campaign:"fb_check_v1"}};
 const response=await onRequestPost({request:request(lead),env:{DB}});
 assert.equal(response.status,202);
 const row=DB.one("SELECT summary,details_json FROM activity_events WHERE event_type='public_enquiry_received'");
 assert.match(row.summary,/visitor-reported Facebook Messenger CHECK campaign/);
 assert.equal(JSON.parse(row.details_json).social_referral.channel,"facebook_messenger");
 assert.equal(DB.one("SELECT marketing_consent FROM enquiries").marketing_consent,0);
});

test("Spoofed Instagram source labels are rejected without affecting normal website intake",async()=>{
 const DB=createD1();
 const lead={...validEnquiry,submission_id:"d7b6e3d0-b39f-44b9-bd1a-1d57d1fe977e",
  name:"Synthetic Unattributed Website Enquiry",email:"invalid-attribution@example.invalid",
  social_referral:{utm_source:"instagram",utm_medium:"messenger",utm_campaign:"ig_check_v1"}};
 const response=await onRequestPost({request:request(lead),env:{DB}});
 assert.equal(response.status,202);
 const row=DB.one("SELECT summary,details_json FROM activity_events WHERE event_type='public_enquiry_received'");
 assert.equal(row.summary,"Customer requested a response through the public website");
 assert.equal(JSON.parse(row.details_json).social_referral,null);
 assert.equal(DB.count("enquiries"),1);
});
