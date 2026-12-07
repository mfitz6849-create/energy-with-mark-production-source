import { requireOwner, type Env } from "../../_auth";
import { openSolarCasePackPermission, proposalReadinessHostAllowed } from "./proposal-readiness-policy.mjs";
import { loadState as loadLiveProposalReadiness } from "./proposal-readiness";

const MAX_PACKAGE_BYTES = 120_000;
const json = (body: unknown, status = 200, headers: HeadersInit = {}) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff", ...headers },
});
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);
const bounded = (value: unknown, max = 2000): string | null =>
  typeof value === "string" ? value.trim().slice(0, max) || null : null;
const parseRecord = (value: string | null): Record<string, unknown> | null => {
  try {
    const parsed = JSON.parse(value || "");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return null; }
};
async function sha256(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

type CaseRow = {
  id: string;
  reference: string;
  person_id: string;
  opportunity_id: string;
  name: string;
  email: string;
  phone: string | null;
  interest: string;
  message: string | null;
  enquiry_created_at: string;
  enquiry_status: string;
  contact_preference: string;
  customer_progress: string;
  identity_review_required: number;
  contact_consent: number;
  properties_json: string;
  stage: string;
  next_action: string;
  next_action_at: string;
  property_id: string | null;
  property_type: string | null;
  property_name: string | null;
  property_address: string | null;
  property_suburb: string | null;
  property_state: string | null;
  postcode: string | null;
  property_match_status: string | null;
  do_not_contact: number;
};

type PropertyRow = {
  id: string;
  property_type: string;
  property_name: string | null;
  address_line: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
  match_status: string;
  sort_order: number | null;
};

type ActivityRow = { id: string; event_type: string; summary: string; details_json: string | null; occurred_at: string };
type BillRow = { id: string; filename: string; mime_type: string; byte_size: number; sha256: string; created_at: string };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!proposalReadinessHostAllowed(url.hostname) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }
  const enquiryId = url.searchParams.get("enquiry")?.trim() ?? "";
  if (!isId(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);

  try {
    const item = await env.DB.prepare(`
      SELECT e.id, e.reference, e.person_id, e.opportunity_id, e.name, e.email, e.phone, e.interest,
             e.message, e.created_at AS enquiry_created_at, e.status AS enquiry_status,
             e.contact_preference, e.customer_progress, e.identity_review_required, e.contact_consent, e.properties_json,
             o.stage, o.next_action, o.next_action_at, o.property_id,
             COALESCE(pr.property_type, e.property_type) AS property_type,
             COALESCE(pr.property_name, e.property_name) AS property_name,
             COALESCE(pr.address_line, e.property_address) AS property_address,
             COALESCE(pr.suburb, e.property_suburb) AS property_suburb,
             COALESCE(pr.state, e.property_state) AS property_state,
             COALESCE(pr.postcode, e.postcode) AS postcode,
             pr.match_status AS property_match_status, p.do_not_contact
      FROM enquiries e
      JOIN people p ON p.id=e.person_id
      JOIN opportunities o ON o.id=e.opportunity_id AND o.person_id=e.person_id
      LEFT JOIN properties pr ON pr.id=o.property_id AND pr.person_id=o.person_id
      WHERE e.id=? LIMIT 1
    `).bind(enquiryId).first<CaseRow>();
    if (!item) return json({ error: "Enquiry not found." }, 404);
    // A direct request must not bypass the CRM readiness check. This is a
    // read-only recheck and creates no proposal, OpenSolar project or message.
    const state = await loadLiveProposalReadiness(env, enquiryId);
    const permission = openSolarCasePackPermission({
      readinessStatus: state?.readiness?.status,
      currentAssessment: state?.current_assessment,
      contactConsent: item.contact_consent,
      doNotContact: item.do_not_contact,
      identityReviewRequired: item.identity_review_required,
    });
    if (!permission.allowed) return json({ error: permission.message, reason: permission.reason }, 409);

    const [propertyResult, billResult, activityResult, tableResult] = await Promise.all([
      env.DB.prepare(`
        SELECT p.id, p.property_type, p.property_name, p.address_line, p.suburb, p.state, p.postcode, p.match_status,
               op.sort_order
        FROM properties p
        LEFT JOIN opportunity_properties op ON op.property_id=p.id AND op.opportunity_id=?
        WHERE p.person_id=? AND p.id IN (
          SELECT property_id FROM opportunity_properties WHERE opportunity_id=?
          UNION SELECT property_id FROM opportunities WHERE id=? AND property_id IS NOT NULL
        )
        ORDER BY COALESCE(op.sort_order, 999), p.id
      `).bind(item.person_id, item.opportunity_id, item.opportunity_id, item.opportunity_id).all<PropertyRow>(),
      env.DB.prepare(`SELECT id, filename, mime_type, byte_size, sha256, created_at FROM bill_documents WHERE enquiry_id=? ORDER BY created_at, id`)
        .bind(item.id).all<BillRow>(),
      env.DB.prepare(`SELECT id, event_type, summary, details_json, occurred_at FROM activity_events WHERE enquiry_id=? AND event_type IN ('proposal_evidence_updated','proposal_readiness_direction_recorded','customer_bill_documents_received') ORDER BY occurred_at DESC, id DESC LIMIT 200`)
        .bind(item.id).all<ActivityRow>(),
      env.DB.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name IN ('assessment_delivery_queue','assessment_delivery_receipts')`).all<{ name: string }>(),
    ]);

    let assessment: Record<string, unknown> | null = null;
    const tableNames = new Set((tableResult.results ?? []).map(row => row.name));
    if (tableNames.has("assessment_delivery_queue") && tableNames.has("assessment_delivery_receipts")) {
      const row = await env.DB.prepare(`
        SELECT q.request_id, q.status, r.report_sha256, r.sent_at
        FROM assessment_delivery_queue q
        LEFT JOIN assessment_delivery_receipts r ON r.request_id=q.request_id AND r.status='sent_confirmed'
        WHERE q.enquiry_id=? AND q.opportunity_id=?
        ORDER BY q.created_at DESC, q.request_id DESC LIMIT 1
      `).bind(item.id, item.opportunity_id).first<{ request_id: string; status: string; report_sha256: string | null; sent_at: string | null }>();
      if (row?.status === "sent_confirmed" && row.report_sha256 && row.sent_at) {
        assessment = {
          status: "confirmed_sent",
          request_id: row.request_id,
          report_sha256: row.report_sha256,
          sent_at: row.sent_at,
          provenance: "EWM assessment delivery receipt; sent status only, report content is not included",
          confidence: "system_confirmed",
        };
      }
    }

    const properties: Array<Record<string, unknown>> = (propertyResult.results ?? []).map((property, index) => ({
      property_id: property.id,
      type: property.property_type,
      name: bounded(property.property_name, 200),
      address: bounded(property.address_line, 240),
      suburb: bounded(property.suburb, 100),
      state: bounded(property.state, 8),
      postcode: bounded(property.postcode, 4),
      owner_match_status: property.match_status,
      order: property.sort_order ?? index,
      provenance: "EWM properties/opportunity_properties",
      confidence: property.match_status === "owner_verified" ? "owner_verified" : "customer_reported_unverified",
    }));

    if (!properties.length) {
      let supplied: unknown = null;
      try { supplied = JSON.parse(item.properties_json || "null"); } catch { /* keep the property snapshot untrusted and empty */ }
      const suppliedRecord = supplied && typeof supplied === "object" && !Array.isArray(supplied) ? supplied as Record<string, unknown> : null;
      const rawSites = Array.isArray(supplied) ? supplied : Array.isArray(suppliedRecord?.properties) ? suppliedRecord.properties : Array.isArray(suppliedRecord?.sites) ? suppliedRecord.sites : [];
      if (rawSites.length) {
        for (const [index, value] of rawSites.entries()) {
          if (!value || typeof value !== "object" || Array.isArray(value)) continue;
          const site = value as Record<string, unknown>;
          properties.push({
            property_id: null,
            type: bounded(site.property_type ?? site.type, 80),
            name: bounded(site.property_name ?? site.name, 200),
            address: bounded(site.address_line ?? site.address, 240),
            suburb: bounded(site.suburb, 100),
            state: bounded(site.state, 8),
            postcode: bounded(site.postcode, 4),
            owner_match_status: bounded(site.match_status, 40) ?? "unverified",
            order: index,
            provenance: "customer-submitted enquiry property snapshot",
            confidence: "customer_reported_unverified",
          });
        }
      } else if ([item.property_type, item.property_name, item.property_address, item.property_suburb, item.property_state, item.postcode].some(Boolean)) {
        properties.push({
          property_id: item.property_id,
          type: item.property_type,
          name: item.property_name,
          address: item.property_address,
          suburb: item.property_suburb,
          state: item.property_state,
          postcode: item.postcode,
          owner_match_status: item.property_match_status ?? "unverified",
          order: 0,
          provenance: item.property_id ? "EWM properties/opportunities" : "customer-submitted enquiry fields",
          confidence: item.property_match_status === "owner_verified" ? "owner_verified" : "customer_reported_unverified",
        });
      }
    }

    const latestEvidence = new Map<string, Record<string, unknown>>();
    let direction: Record<string, unknown> | null = null;
    let optedInFiles = new Set<string>();
    for (const event of activityResult.results ?? []) {
      const details = parseRecord(event.details_json);
      if (!details) continue;
      if (event.event_type === "proposal_evidence_updated" && details.workflow === "proposal_evidence_checklist/v1") {
        const key = bounded(details.evidence_key, 80);
        if (key && !latestEvidence.has(key)) latestEvidence.set(key, {
          evidence_key: key,
          title: bounded(details.evidence_title, 160),
          status: bounded(details.status, 80),
          source_reference: bounded(details.source_reference, 240),
          owner_note: bounded(details.owner_note, 1000),
          recorded_at: event.occurred_at,
          provenance: "owner-recorded proposal evidence checklist",
          confidence: "owner_recorded",
        });
      } else if (event.event_type === "proposal_readiness_direction_recorded" && details.workflow === "proposal_readiness_direction/v1" && !direction) {
        direction = {
          direction: bounded(details.direction, 80),
          channel: bounded(details.channel, 40),
          source_reference: bounded(details.source_reference, 200),
          customer_words: bounded(details.customer_words, 1000),
          owner_note: bounded(details.owner_note, 1000),
          reminder_agreed: details.reminder_agreed === true,
          reminder_trigger: bounded(details.reminder_trigger, 240),
          recorded_at: event.occurred_at,
          provenance: "owner-recorded customer direction event",
          confidence: "owner_recorded",
        };
      } else if (event.event_type === "customer_bill_documents_received") {
        const files = Array.isArray(details.pdf_text_extraction_consent_files) ? details.pdf_text_extraction_consent_files : [];
        for (const value of files) {
          if (value && typeof value === "object" && !Array.isArray(value)) {
            const file = value as Record<string, unknown>;
            if (typeof file.id === "string" && typeof file.sha256 === "string") optedInFiles.add(`${file.id}:${file.sha256}`);
          }
        }
      }
    }

    const packet = {
      schema: "energy-with-mark.opensolar-case-pack",
      version: "1.1.1",
      snapshot_fingerprint: null as string | null,
      work_handoff: {
        mode: "owner_started_work_task",
        work_task_created: false,
        authenticated_opensolar_required: true,
        snapshot_fingerprint_algorithm: "SHA-256",
        snapshot_fingerprint: null as string | null,
        preflight: "Before changing OpenSolar, check the current owner CRM proposal-readiness panel. Stop unless its current status is ready_for_proposal or preliminary_conditional_design_possible; the status must still match this case pack and its assessment version.",
        task_prompt: "Use the attached Energy With Mark OpenSolar case pack as your starting point. First inspect the preflight and current CRM proposal-readiness status. If either does not permit work, stop and return the named reasons without changing an OpenSolar project. If permitted, use only the already signed-in, authorised OpenSolar browser. Find the existing case before creating anything; do not duplicate a project. Use source links and verified facts in the CRM; check current authorised Class A product and pricing sources. Keep unknown technical, network, compatibility, compliance, pricing and incentive details unresolved for a qualified specialist. Do not send a customer message, approve a design or price, or mark a proposal ready. If permitted, save only an OpenSolar draft and return its real project ID/URL, saved timestamp, exact design/version, source evidence and this case pack’s snapshot fingerprint, plus exceptions. If OpenSolar is unavailable or blocks supported browser use, stop and return the precise blocker and a qualified-specialist request.",
        customer_contact_sent: false,
        open_solar_project_created: false,
      },
      generated_at: new Date().toISOString(),
      case: {
        enquiry_id: item.id,
        reference: item.reference,
        created_at: item.enquiry_created_at,
        enquiry_status: item.enquiry_status,
        opportunity_id: item.opportunity_id,
        opportunity_stage: item.stage,
        customer_progress: item.customer_progress,
        next_action: item.next_action,
        next_action_at: item.next_action_at,
        provenance: "EWM CRM record",
        confidence: "system_record",
      },
      customer: {
        name: { value: item.name, provenance: "customer-submitted enquiry", confidence: "customer_reported" },
        email: { value: item.email, provenance: "customer-submitted enquiry", confidence: "customer_reported" },
        phone: { value: item.phone, provenance: "customer-submitted enquiry", confidence: "customer_reported" },
        contact_preference: { value: item.contact_preference, provenance: "customer-submitted enquiry", confidence: "customer_reported" },
        do_not_contact: { value: Number(item.do_not_contact) === 1, provenance: "owner-maintained CRM suppression flag", confidence: "system_record" },
        identity_review_required: { value: Number(item.identity_review_required) === 1, provenance: "EWM identity review flag", confidence: "system_record" },
        stated_interest: { value: item.interest, provenance: "customer-submitted enquiry", confidence: "customer_reported" },
        message: { value: bounded(item.message, 2000), provenance: "customer-submitted enquiry", confidence: "customer_reported" },
      },
      properties,
      approved_assessment: assessment,
      proposal_direction: direction,
      proposal_evidence: [...latestEvidence.values()],
      bill_documents: (billResult.results ?? []).map((file) => ({
        document_id: file.id,
        filename: file.filename,
        mime_type: file.mime_type,
        byte_size: file.byte_size,
        sha256: file.sha256,
        received_at: file.created_at,
        customer_pdf_text_extraction_opt_in_recorded: file.mime_type === "application/pdf" && optedInFiles.has(`${file.id}:${file.sha256}`),
        content_included: false,
        provenance: "EWM bill_documents metadata; retrieve the source file through the owner CRM when required",
        confidence: "system_record",
      })),
      design_inputs_not_yet_verified_in_this_structured_pack: [
        "Site supply and phase",
        "Roof geometry, orientation, shading, condition and structural suitability",
        "Interval load, retailer tariff details and controlled-load behavior",
        "Network/export limits and grid-connection requirements",
        "Current authorised Class A component catalogue, product compatibility, availability, pricing and warranties",
        "OpenSolar design outputs, actual installed price, finance terms and confirmed incentive eligibility",
      ].map((item) => ({ item, status: "not_verified_here", confidence: "unknown", note: "Check the source evidence and qualified-provider information; do not infer or invent a value." })),
      workflow_controls: {
        preparation_only: true,
        opensolar_project_created: false,
        customer_contact_sent: false,
        technical_design_or_compliance_approved: false,
        price_or_incentive_committed: false,
        document_contents_included: false,
        instructions: "Owner-started internal handoff only. Use verified source evidence in a supported signed-in OpenSolar session. Do not create a duplicate project. Use OpenSolar design assistance only when available and authorised. Escalate electrical, network, product compatibility, installation and compliance decisions to the qualified specialist. Return the real saved project ID/URL, timestamp, design output and exceptions to EWM for owner review.",
      },
    };

    // Fingerprint the unsigned snapshot BEFORE inserting its own digest, to
    // avoid a self-referential hash. Both the case pack and UI use this value.
    const fingerprint = await sha256(JSON.stringify(packet));
    packet.snapshot_fingerprint = fingerprint;
    packet.work_handoff.snapshot_fingerprint = fingerprint;
    const content = JSON.stringify(packet, null, 2);
    if (new TextEncoder().encode(content).byteLength > MAX_PACKAGE_BYTES) return json({ error: "The case pack is too large to download safely." }, 413);
    const safeReference = item.reference.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "case";
    return new Response(content, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="ewm-opensolar-${safeReference}.json"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      },
    });
  } catch (error) {
    console.error("OpenSolar case pack read failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The owner-only case pack could not be prepared." }, 503);
  }
};
