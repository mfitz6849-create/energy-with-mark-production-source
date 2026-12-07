import type { Env } from "../_auth";
import { sanitizeCalculatorSnapshot } from "../calculator-snapshot.js";
import {socialMessagingReferral} from "../social-messaging-referral.mjs";
import {recordOutreachConversion} from "../outreach-conversion.mjs";
type SocialReferral=ReturnType<typeof socialMessagingReferral>;
type CalculatorInputValue = string | number | number[] | null;
type CalculatorSnapshot = { schema: "ewm-calculator-snapshot/v2"; source: "browser_submitted_calculator_answers"; recorded_at: string; inputs: Record<string, CalculatorInputValue>; estimate: Record<string, unknown> | null; incentives: Record<string, unknown> };

type Intake = {
  submission_id?: unknown;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  interest?: unknown;
  postcode?: unknown;
  property_type?: unknown;
  property_name?: unknown;
  property_address?: unknown;
  property_suburb?: unknown;
  property_state?: unknown;
  property_sector?: unknown;
  message?: unknown;
  contact_preference?: unknown;
  marketing_consent?: unknown;
  assessment_ai_handoff_consent?: unknown;
  social_referral?: unknown;
  consent?: unknown;
  website?: unknown;
  calculator_snapshot?: unknown;
  properties?: unknown;
};

type PersonRow = {
  id: string;
  full_name: string;
  phone: string | null;
  do_not_contact: number;
};

type ExistingSubmission = { reference: string };
type PropertyRow = { id: string; match_status: string };
type SiteInput = { propertyType: string; propertyName: string | null; propertyAddress: string | null; propertySuburb: string | null; propertyState: string | null; postcode: string | null; matchKey: string | null };
type LinkedSite = { input: SiteInput; id: string | null; create: boolean; matchStatus: string };

const response = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

const allowedInterests = new Set([
  "Solar",
  "Battery storage",
  "Electricity costs",
  "Business or farm energy",
  "Free personal energy assessment",
  "Other",
]);
const allowedPropertyTypes = new Set(["home", "apartment", "business", "farm", "club", "multi_site", "other"]);
const allowedStates = new Set(["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"]);
const allowedPropertySectors = new Set(["residential", "apartment", "small_business", "commercial", "manufacturing", "farm_rural", "sporting", "community", "public_facility", "multi_site", "other"]);
const propertySectorLabels: Record<string, string> = {
  residential: "House or residential property",
  apartment: "Apartment or unit",
  small_business: "Small business, shop or workshop",
  commercial: "Commercial premises or multi-site business",
  manufacturing: "Manufacturing or processing",
  farm_rural: "Farm or rural property",
  sporting: "Sporting facility or club",
  community: "Community organisation",
  public_facility: "Public or local-government facility",
  multi_site: "Several sites",
  other: "Another property type",
};

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length <= max ? result : null;
}

function samePerson(existing: PersonRow, name: string, phone: string | null): boolean {
  const namesMatch = existing.full_name.trim().toLocaleLowerCase("en-AU") === name.toLocaleLowerCase("en-AU");
  const phoneMatches = !existing.phone || !phone || existing.phone.replace(/\D/g, "") === phone.replace(/\D/g, "");
  return namesMatch && phoneMatches && existing.do_not_contact !== 1;
}

async function findSubmission(env: Env, submissionId: string) {
  return env.DB.prepare("SELECT reference FROM enquiries WHERE submission_id = ? LIMIT 1")
    .bind(submissionId)
    .first<ExistingSubmission>();
}

async function findPerson(env: Env, email: string) {
  return env.DB.prepare("SELECT id, full_name, phone, do_not_contact FROM people WHERE lower(email) = ? LIMIT 1")
    .bind(email)
    .first<PersonRow>();
}

function makePropertyMatchKey(value: { propertyName: string | null; propertyAddress: string | null; propertySuburb: string | null; propertyState: string | null; postcode: string | null }): string | null {
  if (!value.propertyName && !value.propertyAddress) return null;
  return [value.propertyName ?? "", value.propertyAddress ?? "", value.propertySuburb ?? "", value.propertyState ?? "", value.postcode ?? ""]
    .map(part => part.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-AU"))
    .join("|");
}

function normalizeSite(value: Record<string, unknown>, requireIdentity = true): SiteInput | null {
  const type = text(value.property_type, 24);
  const propertyType = type === "community" ? "club" : type;
  if (!propertyType || !allowedPropertyTypes.has(propertyType) || propertyType === "multi_site") return null;
  const propertyName = text(value.property_name ?? "", 120);
  const propertyAddress = text(value.property_address ?? "", 160);
  const propertySuburb = text(value.property_suburb ?? "", 100);
  const state = text(value.property_state ?? "", 3);
  const propertyState = state ? state.toUpperCase() : null;
  const rawPostcode = text(value.postcode ?? "", 12);
  const postcode = rawPostcode || null;
  if ([value.property_name, value.property_address, value.property_suburb].some((item, index) => item !== undefined && item !== "" && [propertyName, propertyAddress, propertySuburb][index] === null)) return null;
  if (value.property_state !== undefined && value.property_state !== "" && (!propertyState || !allowedStates.has(propertyState))) return null;
  if (value.postcode !== undefined && value.postcode !== "" && (!postcode || !/^\d{4}$/.test(postcode))) return null;
  if (requireIdentity && !propertyName && !propertyAddress) return null;
  return { propertyType, propertyName: propertyName || null, propertyAddress: propertyAddress || null,
    propertySuburb: propertySuburb || null, propertyState, postcode, matchKey: makePropertyMatchKey({
      propertyName: propertyName || null, propertyAddress: propertyAddress || null, propertySuburb: propertySuburb || null,
      propertyState, postcode,
    }) };
}

async function findProperty(env: Env, personId: string, propertyType: string, matchKey: string | null) {
  if (!matchKey) return null;
  return env.DB.prepare("SELECT id, match_status FROM properties WHERE person_id = ? AND property_type = ? AND match_key = ? ORDER BY created_at LIMIT 1")
    .bind(personId, propertyType, matchKey)
    .first<PropertyRow>();
}

async function linkSites(env: Env, personId: string, inputs: SiteInput[], allowLink: boolean, personExists: boolean): Promise<LinkedSite[]> {
  if (!allowLink) return inputs.map(input => ({ input, id: null, create: false, matchStatus: "pending_identity_review" }));
  const linked: LinkedSite[] = [];
  for (const input of inputs) {
    const previous = input.matchKey ? linked.find(site => site.input.propertyType === input.propertyType && site.input.matchKey === input.matchKey) : null;
    if (previous) { linked.push({ input, id: previous.id, create: false, matchStatus: previous.matchStatus }); continue; }
    const existing = personExists && input.matchKey ? await findProperty(env, personId, input.propertyType, input.matchKey) : null;
    const id = existing?.id ?? crypto.randomUUID();
    linked.push({ input, id, create: !existing, matchStatus: existing?.match_status ?? "unverified" });
  }
  return linked;
}

function intakeStatements(
  env: Env,
  value: { submissionId: string; person: PersonRow | null; personId: string; createPerson: boolean; name: string; email: string; phone: string | null; interest: string; postcode: string | null; propertyType: string | null; propertyName: string | null; propertyAddress: string | null; propertySuburb: string | null; propertyState: string | null; propertySector: string | null; sites: LinkedSite[]; propertiesJson: string; message: string | null; contactPreference: string; marketingConsent: boolean; assessmentAiHandoffConsent: boolean | null; reference: string; identityReviewRequired: boolean; occurredAt: string; socialReferral: SocialReferral; calculatorSnapshot: CalculatorSnapshot | null },
) {
  const opportunityId = crypto.randomUUID();
  const enquiryId = crypto.randomUUID();
  const nextAction = value.identityReviewRequired ? "Review identity before responding" : "Review enquiry";
  const eventDetails = JSON.stringify({
    source: "public_website",
    // Campaign attribution does not grant marketing or messaging permission.
    // These labels come from a visitor-supplied URL, not a provider webhook.
    social_referral: value.socialReferral,
    consent_scope: "respond_to_this_enquiry",
    consent_text_version: "public-enquiry-service-response-v1",
    consent_recorded_at: value.occurredAt,
    contact_preference: value.contactPreference,
    marketing_consent: value.marketingConsent,
    marketing_consent_recorded_at: value.marketingConsent ? value.occurredAt : null,
    submission_id: value.submissionId,
    identity_review_required: value.identityReviewRequired,
    property_type: value.propertyType,
    property_sector: value.propertySector,
    property_ids: value.identityReviewRequired ? [] : value.sites.map(site => site.id),
    calculator_snapshot_schema: value.calculatorSnapshot?.schema ?? null,
  });
  const statements: D1PreparedStatement[] = [];
  if (value.createPerson) {
    statements.push(env.DB.prepare("INSERT INTO people (id, full_name, email, phone) VALUES (?, ?, ?, ?)")
      .bind(value.personId, value.name, value.email, value.phone));
  }
  for (const site of value.sites) {
    if (site.create) {
      statements.push(env.DB.prepare("INSERT INTO properties (id, person_id, property_type, property_name, address_line, suburb, state, postcode, match_key, match_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified')")
        .bind(site.id, value.personId, site.input.propertyType, site.input.propertyName, site.input.propertyAddress, site.input.propertySuburb, site.input.propertyState, site.input.postcode, site.input.matchKey));
    }
  }
  const primaryPropertyId = value.identityReviewRequired ? null : value.sites[0]?.id ?? null;
  statements.push(
    env.DB.prepare("INSERT INTO opportunities (id, person_id, property_id, interest, stage, next_action, next_action_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)")
      .bind(opportunityId, value.personId, primaryPropertyId, value.interest, value.identityReviewRequired ? "identity_review" : "enquiry_received", nextAction),
    env.DB.prepare("INSERT INTO enquiries (id, submission_id, reference, person_id, opportunity_id, email, name, phone, interest, postcode, property_type, property_name, property_address, property_suburb, property_state, message, contact_consent, contact_preference, marketing_consent, marketing_consent_recorded_at, identity_review_required, status, calculator_snapshot_json, properties_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)")
      .bind(enquiryId, value.submissionId, value.reference, value.personId, opportunityId, value.email, value.name, value.phone, value.interest, value.postcode, value.propertyType, value.propertyName, value.propertyAddress, value.propertySuburb, value.propertyState, value.message, value.contactPreference, value.marketingConsent ? 1 : 0, value.marketingConsent ? value.occurredAt : null, value.identityReviewRequired ? 1 : 0, value.identityReviewRequired ? "identity_review" : "new", value.calculatorSnapshot ? JSON.stringify(value.calculatorSnapshot) : null, value.propertiesJson),
    env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), enquiryId, opportunityId, "public_enquiry_received",
        value.socialReferral?.channel==="instagram_dm" ?
          "Website enquiry — visitor-reported Instagram CHECK campaign" :
        value.socialReferral?.channel==="facebook_messenger" ?
          "Website enquiry — visitor-reported Facebook Messenger CHECK campaign" :
          "Customer requested a response through the public website", eventDetails, value.occurredAt),
  );
  if (value.interest === "Free personal energy assessment" && value.assessmentAiHandoffConsent !== null) {
    statements.push(env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), enquiryId, opportunityId, "customer_assessment_chatgpt_handoff_permission", value.assessmentAiHandoffConsent
        ? "Customer opted in to a minimized ChatGPT assessment draft handoff"
        : "No customer permission recorded for a ChatGPT assessment draft handoff",
      JSON.stringify({ allowed: value.assessmentAiHandoffConsent, scope: "assessment_draft_brief_for_chatgpt", consent_text_version: "assessment-chatgpt-handoff-v1", recorded_at: value.occurredAt }), value.occurredAt));
  }
  if (!value.identityReviewRequired) value.sites.forEach((site, index) => {
    if (site.id) statements.push(env.DB.prepare("INSERT INTO opportunity_properties (opportunity_id, property_id, sort_order) VALUES (?, ?, ?)")
      .bind(opportunityId, site.id, index));
  });
  return statements;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) return response({ error: "Same-origin request required." }, 403);
    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return response({ error: "JSON request required." }, 415);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 64 * 1024) return response({ error: "The enquiry is too large to submit. Please reload and try again." }, 413);

    let body: Intake;
    try { body = JSON.parse(raw) as Intake; } catch { return response({ error: "Invalid enquiry." }, 400); }

    const submissionId = text(body.submission_id, 64);
    const name = text(body.name, 120)?.replace(/\s+/g, " ");
    const email = text(body.email, 254)?.toLowerCase();
    const phoneValue = text(body.phone ?? "", 40);
    const interest = text(body.interest, 60);
    const postcodeValue = text(body.postcode ?? "", 12);
    const propertyTypeInput = text(body.property_type ?? "", 24);
    const propertyTypeValue = propertyTypeInput === "community" ? "club" : propertyTypeInput;
    const propertyNameValue = text(body.property_name ?? "", 120);
    const propertyAddressValue = text(body.property_address ?? "", 160);
    const propertySuburbValue = text(body.property_suburb ?? "", 100);
    const propertyStateValue = text(body.property_state ?? "", 3)?.toUpperCase() ?? null;
    const hasSiteFields = [body.property_name, body.property_address, body.property_suburb, body.property_state, body.postcode]
      .some(value => value !== undefined && value !== "");
    const rawMessageValue = text(body.message ?? "", 2000);
    const propertySectorValue = text(body.property_sector ?? "", 32);
    const messageValue = [rawMessageValue, propertySectorValue ? "Property sector: " + (propertySectorLabels[propertySectorValue] || propertySectorValue) : null].filter(Boolean).join("\n").slice(0, 2000) || null;
    const contactPreference = text(body.contact_preference, 16);
    const marketingConsent = body.marketing_consent === "yes" || body.marketing_consent === true;
    const assessmentAiHandoffConsent = body.assessment_ai_handoff_consent === undefined
      ? null
      : body.assessment_ai_handoff_consent === "yes" || body.assessment_ai_handoff_consent === true;
    const honeypot = text(body.website ?? "", 200);

    if (!submissionId || !/^[0-9a-f-]{36}$/i.test(submissionId)) return response({ error: "Please reload the form and try again." }, 400);
    if (!name || !name.length) return response({ error: "Enter your name." }, 400);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response({ error: "Enter a valid email address." }, 400);
    if (body.phone !== undefined && body.phone !== "" && phoneValue === null) return response({ error: "Check the phone number and try again." }, 400);
    if (body.property_sector !== undefined && body.property_sector !== "" && (!propertySectorValue || !allowedPropertySectors.has(propertySectorValue))) return response({ error: "Choose a valid property sector." }, 400);
    if (!interest || !allowedInterests.has(interest)) return response({ error: "Choose what you would like help with." }, 400);
    if (body.postcode !== undefined && body.postcode !== "" && (!postcodeValue || !/^\d{4}$/.test(postcodeValue))) return response({ error: "Enter a four-digit Australian postcode, or leave it blank." }, 400);
    if ([body.property_type, body.property_name, body.property_address, body.property_suburb, body.property_state].some(value => value !== undefined && value !== "") && !propertyTypeValue) return response({ error: "Choose a property type when adding site details." }, 400);
    if (body.property_type !== undefined && body.property_type !== "" && (!propertyTypeValue || !allowedPropertyTypes.has(propertyTypeValue))) return response({ error: "Choose a valid property type." }, 400);
    if ([body.property_name, body.property_address, body.property_suburb].some((value, index) => value !== undefined && value !== "" && [propertyNameValue, propertyAddressValue, propertySuburbValue][index] === null)) return response({ error: "Shorten the property details and try again." }, 400);
    if (body.property_state !== undefined && body.property_state !== "" && (!propertyStateValue || !allowedStates.has(propertyStateValue))) return response({ error: "Choose a valid Australian state or territory." }, 400);
    const multiSite = propertyTypeValue === "multi_site";
    let siteInputs: SiteInput[] = [];
    if (body.properties !== undefined) {
      if (!multiSite || !Array.isArray(body.properties) || body.properties.length < 2 || body.properties.length > 10) {
        return response({ error: "For a multi-site enquiry, add between two and ten site locations." }, 400);
      }
      const normalized = body.properties.map(value => value && typeof value === "object" && !Array.isArray(value)
        ? normalizeSite(value as Record<string, unknown>) : null);
      if (normalized.some(site => site === null)) return response({ error: "Check each site type and enter a site name or street address for every location." }, 400);
      siteInputs = normalized as SiteInput[];
      const keys = siteInputs.map(site => site.matchKey);
      if (new Set(keys).size !== keys.length) return response({ error: "These locations appear to be duplicates. Check the names and addresses, then try again." }, 400);
    } else if (multiSite) {
      return response({ error: "Add at least two locations for a multi-site enquiry." }, 400);
    } else if (propertyTypeValue && hasSiteFields) {
      const site = normalizeSite({ property_type: propertyTypeValue, property_name: body.property_name, property_address: body.property_address,
        property_suburb: body.property_suburb, property_state: body.property_state, postcode: body.postcode }, false);
      if (!site) return response({ error: "Check the property type, state, postcode and site details." }, 400);
      siteInputs = [site];
    }
    if (body.message !== undefined && body.message !== "" && rawMessageValue === null) return response({ error: "Shorten the message to 2,000 characters or less." }, 400);
    if (!contactPreference || !["email", "phone", "sms"].includes(contactPreference)) return response({ error: "Choose how Mark should contact you." }, 400);
    if (["phone", "sms"].includes(contactPreference) && (!phoneValue || phoneValue.replace(/\D/g, "").length < 6)) return response({ error: "Add a phone number for your selected contact method." }, 400);
    if (body.marketing_consent !== undefined && !["yes", "no", true, false].includes(body.marketing_consent as string | boolean)) return response({ error: "Check the optional updates permission and try again." }, 400);
    if (body.assessment_ai_handoff_consent !== undefined && !["yes", "no", true, false].includes(body.assessment_ai_handoff_consent as string | boolean)) return response({ error: "Check the optional assessment-preparation permission and try again." }, 400);
    if (assessmentAiHandoffConsent === true && interest !== "Free personal energy assessment") return response({ error: "This optional permission applies only to a requested personal assessment." }, 400);
    if (body.consent !== "yes") return response({ error: "Please agree to the privacy notice so Mark can respond to this enquiry." }, 400);
    if (honeypot === null || honeypot.length > 0) return response({ error: "Please reload the form and try again." }, 400);

    const duplicate = await findSubmission(env, submissionId);
    if (duplicate) return response({ ok: true, reference: duplicate.reference, duplicate: true }, 200);

    let person = await findPerson(env, email);
    const personId = person?.id ?? crypto.randomUUID();
    const identityReviewRequired = person ? !samePerson(person, name, phoneValue || null) : false;
    const occurredAt = new Date().toISOString();
    const socialReferral = socialMessagingReferral(body.social_referral);
    const snapshot = body.calculator_snapshot === undefined ? null : sanitizeCalculatorSnapshot(body.calculator_snapshot, occurredAt);
    if (body.calculator_snapshot !== undefined && !snapshot) return response({ error: "The calculator details could not be verified. Please submit the enquiry again from the calculator." }, 400);
    const reference = `EWM-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;

    const propertyType = propertyTypeValue || null;
    const primarySite = siteInputs[0];
    const propertyName = multiSite ? null : propertyNameValue || null;
    const propertyAddress = multiSite ? null : propertyAddressValue || null;
    const propertySuburb = multiSite ? null : propertySuburbValue || null;
    const propertyState = multiSite ? null : propertyStateValue;
    const postcode = multiSite ? primarySite?.postcode ?? null : postcodeValue || null;
    const base = { submissionId, personId, name, email, phone: phoneValue || null, interest, postcode, propertyType, propertyName, propertyAddress, propertySuburb, propertyState, propertySector: propertySectorValue || null, message: messageValue, contactPreference, marketingConsent, assessmentAiHandoffConsent, reference, occurredAt, socialReferral };
    let linkedSites = await linkSites(env, personId, siteInputs, !identityReviewRequired, Boolean(person));
    const makePropertiesJson = (sites: LinkedSite[], review: boolean) => JSON.stringify(sites.map(site => ({
      property_id: review ? null : site.id, property_type: site.input.propertyType, property_name: site.input.propertyName,
      property_address: site.input.propertyAddress, property_suburb: site.input.propertySuburb, property_state: site.input.propertyState,
      postcode: site.input.postcode, match_status: review ? "pending_identity_review" : site.matchStatus,
    })));
    let propertiesJson = makePropertiesJson(linkedSites, identityReviewRequired);
    try {
      await env.DB.batch(intakeStatements(env, { ...base, person, createPerson: !person, identityReviewRequired, sites: linkedSites, propertiesJson, calculatorSnapshot: snapshot }));
    } catch (error) {
      const created = await findSubmission(env, submissionId);
      if (created) return response({ ok: true, reference: created.reference, duplicate: true }, 200);
      if (person) throw error;

      // A concurrent submission can create the same person after the initial lookup.
      person = await findPerson(env, email);
      if (!person) throw error;
      const review = !samePerson(person, name, phoneValue || null);
      linkedSites = await linkSites(env, person.id, siteInputs, !review, true);
      propertiesJson = makePropertiesJson(linkedSites, review);
      await env.DB.batch(intakeStatements(env, { ...base, person, personId: person.id, createPerson: false, identityReviewRequired: review, sites: linkedSites, propertiesJson, calculatorSnapshot: snapshot }));
      try{if(!review)await recordOutreachConversion(env.DB,{submissionId,email,interest,occurredAt});}
      catch{ /* preserve successful enquiry */ }
      return response({ ok: true, reference, identity_review: review }, 202);
    }

    // A website submission is genuine engagement; link it to exactly one recent
    // provider-accepted outreach to the same submitted email, if available.
    // This never creates contact permission, merges people or blocks the enquiry.
    try{await recordOutreachConversion(env.DB,{submissionId,email,interest,occurredAt});}
    catch{ /* preserve successful customer enquiry; metrics are nonessential */ }
    return response({ ok: true, reference, identity_review: identityReviewRequired }, 202);
  } catch (error) {
    console.error("Public enquiry intake failed", error instanceof Error ? error.message : "Unknown error");
    return response({ error: "We could not save your enquiry right now. Please try again or email mark@energywithmark.com.au." }, 503);
  }
};


