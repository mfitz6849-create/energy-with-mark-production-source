import { ownerJsonWriteGuard } from "./owner-json-write-guard.mjs";
import { requireOwner, type Env } from "../../_auth";
import { evaluateProposalReadiness, openSolarCasePackPermission, proposalCustomerContactPermitted, proposalReadinessEvidenceKeys, proposalReadinessHostAllowed } from "./proposal-readiness-policy.mjs";
import { extractProposalLifecycleEvent, parseProposalLifecycleInput, proposalDraftEventId, proposalSentEventId, proposalSentMessageMatches, proposalSentChronologyMatches, matchingOwnerAttestedOpenSolarDraft } from "./proposal-lifecycle-policy.mjs";
import { decodeProposalPdf } from "./proposal-document-policy.mjs";
import { commitProposalPackage } from "../../proposal-package-commit.mjs";
import { matchingQualifiedProposalReview } from "../../../crm/proposals/proposal-qualified-review.mjs";
import { matchProposalReplyToVersion } from "./proposal-reply-context.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);
const AUTHORIZED_LARK_MAILBOX = "mark@energywithmark.com.au";
const asRecord = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

type EnquiryRow = { id: string; person_id: string; opportunity_id: string; status: string; contact_consent: number; identity_review_required: number; email: string; do_not_contact: number };
type EventRow = { id: string; event_type: string; summary: string; details_json: string | null; occurred_at: string };
type AssessmentRow = { request_id: string; status: string; report_sha256: string | null; sent_at: string | null };
type MailRow = { message_id: string; folder_id: string; subject: string; from_email: string; to_json: string; received_at: string | null; body_text: string; attachments_json: string };
type SentThreadRow = { message_id: string; thread_id: string | null; subject: string; received_at: string | null };
type InboundThreadRow = { message_id: string; thread_id: string | null; subject: string; received_at: string | null };

async function loadReadiness(env: Env, enquiryId: string) {
  const enquiry = await env.DB.prepare(`
    SELECT e.id, e.person_id, e.opportunity_id, e.status, e.contact_consent, e.identity_review_required, e.email, p.do_not_contact
    FROM enquiries e JOIN people p ON p.id=e.person_id JOIN opportunities o ON o.id=e.opportunity_id
    WHERE e.id=? LIMIT 1
  `).bind(enquiryId).first<EnquiryRow>();
  if (!enquiry) return null;
  const propertyCount = await env.DB.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT o.property_id AS property_id FROM opportunities o WHERE o.id=? AND o.property_id IS NOT NULL
      UNION SELECT op.property_id FROM opportunity_properties op WHERE op.opportunity_id=?
    )
  `).bind(enquiry.opportunity_id, enquiry.opportunity_id).first<{ count: number }>();

  let currentAssessment: { request_id: string; report_sha256: string; sent_at: string } | null = null;
  const tableRows = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('assessment_delivery_queue','assessment_delivery_receipts')").all<{ name: string }>();
  const tables = new Set((tableRows.results ?? []).map(row => row.name));
  if (tables.has("assessment_delivery_queue") && tables.has("assessment_delivery_receipts")) {
    const assessment = await env.DB.prepare(`
      SELECT q.request_id, q.status, r.report_sha256, r.sent_at
      FROM assessment_delivery_queue q
      LEFT JOIN assessment_delivery_receipts r ON r.request_id=q.request_id AND r.status='sent_confirmed'
      WHERE q.enquiry_id=? AND q.opportunity_id=? ORDER BY q.created_at DESC, q.request_id DESC LIMIT 1
    `).bind(enquiry.id, enquiry.opportunity_id).first<AssessmentRow>();
    if (assessment?.status === "sent_confirmed" && assessment.report_sha256 && assessment.sent_at) {
      currentAssessment = { request_id: assessment.request_id, report_sha256: assessment.report_sha256, sent_at: assessment.sent_at };
    }
  }
  const [activityRows, billRows] = await Promise.all([
    env.DB.prepare("SELECT id,event_type,details_json,occurred_at FROM activity_events WHERE enquiry_id=? AND event_type IN ('proposal_evidence_updated','proposal_readiness_direction_recorded') ORDER BY occurred_at DESC,id DESC LIMIT 150")
      .bind(enquiry.id).all<EventRow>(),
    env.DB.prepare("SELECT id FROM bill_documents WHERE enquiry_id=?").bind(enquiry.id).all<{ id: string }>(),
  ]);
  const evidenceByKey = new Map<string, Record<string, unknown>>();
  let direction: Record<string, unknown> | null = null;
  for (const event of activityRows.results ?? []) {
    let details: Record<string, unknown>;
    try { details = asRecord(JSON.parse(event.details_json ?? "")); } catch { continue; }
    if (event.event_type === "proposal_readiness_direction_recorded" && !direction && details.workflow === "proposal_readiness_direction/v1") direction = details;
    if (event.event_type === "proposal_evidence_updated") {
      const key = typeof details.evidence_key === "string" ? details.evidence_key : "";
      if (details.workflow === "proposal_evidence_checklist/v1" && Object.hasOwn(proposalReadinessEvidenceKeys, key) && !evidenceByKey.has(key)) {
        evidenceByKey.set(key, { evidence_key: key, status: details.status, source_reference: details.source_reference ?? null });
      }
    }
  }
  let emailSourceLinked = false;
  if (direction?.channel === "email" && typeof direction.source_reference === "string") {
    const linked = await env.DB.prepare("SELECT 1 AS found FROM lark_mail_messages WHERE message_id=? AND (enquiry_id=? OR person_id=?) AND lower(from_email)=(SELECT lower(email) FROM enquiries WHERE id=?) LIMIT 1")
      .bind(direction.source_reference, enquiry.id, enquiry.person_id, enquiry.id).first<{ found: number }>();
    emailSourceLinked = Boolean(linked);
  }
  const readiness = evaluateProposalReadiness({
    enquiryOpen: !["closed", "closed_not_proceeding", "declined", "complete"].includes(enquiry.status.toLowerCase()),
    propertyCount: Number(propertyCount?.count ?? 0),
    currentAssessment,
    directionRecord: direction && currentAssessment ? {
      ...direction,
      assessment_request_id: direction.assessment_request_id,
      assessment_report_sha256: direction.assessment_report_sha256,
    } : direction,
    evidence: [...evidenceByKey.values()],
    billDocumentIds: (billRows.results ?? []).map(row => row.id),
    emailSourceLinked,
  });
  return { enquiry, currentAssessment, readiness };
}
async function loadLifecycle(env: Env, enquiryId: string) {
  const events = await env.DB.prepare("SELECT id,details_json,occurred_at FROM activity_events WHERE enquiry_id=? AND event_type='proposal_lifecycle_recorded' ORDER BY occurred_at DESC,id DESC LIMIT 100")
    .bind(enquiryId).all<EventRow>();
  return (events.results ?? []).flatMap(event => {
    const record = extractProposalLifecycleEvent(event.details_json ?? "");
    return record ? [{ ...record, recorded_at: event.occurred_at }] : [];
  });
}
async function owner(request: Request, env: Env) {
  return proposalReadinessHostAllowed(new URL(request.url).hostname) ? requireOwner(request, env) : null;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await owner(request, env))) return json({ error: "Owner access required." }, 401);
  const enquiryId = new URL(request.url).searchParams.get("enquiry")?.trim() ?? "";
  if (!isId(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);
  try {
    const state = await loadReadiness(env, enquiryId);
    if (!state) return json({ error: "Enquiry not found." }, 404);
    const sentRows = await env.DB.prepare("SELECT message_id,thread_id,subject,received_at FROM lark_mail_messages WHERE (enquiry_id=? OR person_id=?) AND folder_id='SENT' ORDER BY received_at DESC LIMIT 50")
      .bind(state.enquiry.id, state.enquiry.person_id).all<SentThreadRow>();
    const lifecycle = await loadLifecycle(env, enquiryId);
    const inboundRows = await env.DB.prepare("SELECT message_id,thread_id,subject,received_at FROM lark_mail_messages WHERE enquiry_id=? AND folder_id='INBOX' AND lower(from_email)=lower(?) ORDER BY received_at DESC LIMIT 50")
      .bind(state.enquiry.id, state.enquiry.email).all<InboundThreadRow>();
    const proposalThreadReplies = (inboundRows.results ?? []).flatMap(message => {
      const match = matchProposalReplyToVersion(message, sentRows.results ?? [], lifecycle);
      if (match.link_status === "unmatched") return [];
      return [{
        message_id: message.message_id,
        subject: message.subject,
        received_at: message.received_at,
        link_status: match.link_status,
        opensolar_project_id: match.opensolar_project_id ?? null,
        proposal_version: match.proposal_version ?? null,
      }];
    }).slice(0, 20);
    return json({
      readiness: state.readiness,
      recipient_email: state.enquiry.email,
      contact_permitted: proposalCustomerContactPermitted({contactConsent:state.enquiry.contact_consent,doNotContact:state.enquiry.do_not_contact,identityReviewRequired:state.enquiry.identity_review_required}),
      lifecycle,
      sent_messages: (sentRows.results ?? []).map(row => ({ message_id: row.message_id, subject: row.subject, sent_at: row.received_at })),
      proposal_thread_replies: proposalThreadReplies,
    });
  } catch (error) {
    console.error("Proposal lifecycle read failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Proposal lifecycle could not be checked." }, 503);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ownerUser = await owner(request, env);
  if (!ownerUser) return json({ error: "Owner access required." }, 401);
  const writeGuard = ownerJsonWriteGuard(request);
  if (!writeGuard.ok) return json({ error: writeGuard.error }, writeGuard.status);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2_500_000) return json({ error: "Proposal package is too large." }, 413);
    let body: Record<string, unknown>;
    try { body = asRecord(JSON.parse(raw)); } catch { return json({ error: "Enter valid JSON." }, 400); }
    const enquiryId = typeof body.enquiry_id === "string" ? body.enquiry_id.trim() : "";
    if (!isId(enquiryId)) return json({ error: "Choose a valid enquiry." }, 400);
    const parsed = parseProposalLifecycleInput(body);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const state = await loadReadiness(env, enquiryId);
    if (!state) return json({ error: "Enquiry not found." }, 404);

    if (parsed.value.action === "draft_saved") {
      // A draft receipt is an internal, owner-attested fact, not provider API
      // verification or a grant of permission to contact a customer.
      const hostname = new URL(request.url).hostname.toLowerCase();
      if (hostname !== "energywithmark.com.au" && hostname !== "energy-with-mark-business.pages.dev") {
        return json({ error: "Draft recording is disabled on isolated Preview deployments." }, 403);
      }
      const permission = openSolarCasePackPermission({
        readinessStatus: state.readiness.status,
        currentAssessment: state.currentAssessment,
        contactConsent: state.enquiry.contact_consent,
        doNotContact: state.enquiry.do_not_contact,
        identityReviewRequired: state.enquiry.identity_review_required,
      });
      if (!permission.allowed) return json({ error: permission.message, reason: permission.reason }, 409);
      const history = await loadLifecycle(env, enquiryId);
      if (history.some(item => item.action === "draft_saved"
        && item.opensolar_project_id === parsed.value.opensolar_project_id
        && item.proposal_version === parsed.value.proposal_version)) {
        return json({ error: "This exact OpenSolar draft version was already recorded. Do not duplicate it." }, 409);
      }
      const eventId = await proposalDraftEventId(enquiryId, parsed.value.opensolar_project_id, parsed.value.proposal_version);
      if (!eventId) return json({ error: "The draft reference is invalid." }, 400);
      const occurredAt = new Date().toISOString();
      const details = {
        workflow: "proposal_lifecycle/v1",
        ...parsed.value,
        enquiry_id: enquiryId,
        recorded_at: occurredAt,
        owner_email: ownerUser.email,
        owner_attestation_recorded: true,
        provider_api_verified: false,
        source_snapshot_fingerprint_independently_verified: false,
        opensolar_project_created_by_crm: false,
        owner_authorized_delivery: false,
        technical_design_approved: false,
        price_approved: false,
        customer_message_sent: false,
        customer_accepted: false,
        assessment_request_id: state.currentAssessment.request_id,
        assessment_report_sha256: state.currentAssessment.report_sha256,
      };
      const write = await env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'proposal_lifecycle_recorded',?,?,?)")
        .bind(eventId, enquiryId, state.enquiry.opportunity_id,
          `Owner recorded existing OpenSolar DRAFT ${parsed.value.opensolar_project_id} ${parsed.value.proposal_version} (provider unverified)`,
          JSON.stringify(details), occurredAt).run();
      if (!write.success || !Number.isInteger(write.meta?.changes) || write.meta.changes < 1) {
        return json({ error: "This draft receipt already exists or was not saved. Nothing was sent." }, 409);
      }
      return json({
        ok: true,
        stage: "owner_attested_draft_only",
        opensolar_project_created_by_crm: false,
        provider_api_verified: false,
        customer_message_sent: false,
        lifecycle: await loadLifecycle(env, enquiryId),
      });
    }

    if (parsed.value.action === "installer_review_recorded") {
      // A qualified designer/installer's genuine source evidence is entered by
      // the owner; the application does not independently query Class A.
      const hostname = new URL(request.url).hostname.toLowerCase();
      if (hostname !== "energywithmark.com.au" && hostname !== "energy-with-mark-business.pages.dev") {
        return json({ error: "Class A review recording is disabled in isolated Preview." }, 403);
      }
      if (!["ready_for_proposal", "preliminary_conditional_design_possible"].includes(state.readiness.status)
        || !proposalCustomerContactPermitted({contactConsent:state.enquiry.contact_consent,doNotContact:state.enquiry.do_not_contact,identityReviewRequired:state.enquiry.identity_review_required})) {
        return json({ error: "Current assessment, customer direction, and permissions are required before documenting a qualified Class A review." }, 409);
      }
      const history = await loadLifecycle(env, enquiryId);
      const acceptedRows=await env.DB.prepare("SELECT details_json FROM activity_events WHERE enquiry_id=? AND event_type='project_milestone_recorded' ORDER BY occurred_at DESC LIMIT 150").bind(enquiryId).all<{details_json:string|null}>();
      const customerSigned=(acceptedRows.results??[]).some(r=>{
       try{const x=JSON.parse(r.details_json||"");return x?.workflow==="project_milestone/v1"&&x.action==="customer_acceptance_recorded"&&x.opensolar_project_id===parsed.value.opensolar_project_id&&x.proposal_version===parsed.value.proposal_version;}
       catch{return false;}
      });
      if(!customerSigned)return json({error:"Class A technical review is a post-contract stage. Verify the signed customer acceptance before recording this historical reviewer attestation."},409);
      const draft = matchingOwnerAttestedOpenSolarDraft(history, {
        opensolarProjectId: parsed.value.opensolar_project_id,
        proposalVersion: parsed.value.proposal_version,
        currentAssessment: state.currentAssessment,
      });
      if (!draft) return json({ error: "Record the same saved OpenSolar draft and current assessment before documenting the qualified review." }, 409);
      if (history.some(item => item.action === "installer_review_recorded"
        && item.opensolar_project_id === parsed.value.opensolar_project_id
        && item.proposal_version === parsed.value.proposal_version)) {
        return json({ error: "That exact Class A review has already been recorded; prepare a new OpenSolar version if its approved design or price changes." }, 409);
      }
      const observedReviewAt = Date.parse(parsed.value.reviewed_at);
      if (observedReviewAt < Date.parse(draft.saved_at ?? draft.recorded_at)) {
        return json({ error: "Class A review evidence cannot predate the saved draft it is reviewing." }, 409);
      }
      const occurredAt = new Date().toISOString();
      const eventId = "proposal_review_" + await crypto.subtle.digest("SHA-256", new TextEncoder().encode(
        JSON.stringify([enquiryId, parsed.value.opensolar_project_id, parsed.value.proposal_version])
      )).then(bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,"0")).join(""));
      const details = {
        workflow: "proposal_lifecycle/v1", ...parsed.value, enquiry_id: enquiryId,
        assessment_request_id: state.currentAssessment?.request_id ?? null,
        assessment_report_sha256: state.currentAssessment?.report_sha256 ?? null,
        linked_draft_recorded_at: draft.recorded_at,
        provider_review_independently_verified: false,
        owner_email: ownerUser.email, recorded_at: occurredAt,
        customer_message_sent: false, owner_authorized_delivery: false,
      };
      const write = await env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'proposal_lifecycle_recorded',?,?,?)")
        .bind(eventId,enquiryId,state.enquiry.opportunity_id,
          `Owner recorded qualified Class A review of OpenSolar ${parsed.value.opensolar_project_id} ${parsed.value.proposal_version}; third-party provider not independently verified`,
          JSON.stringify(details),occurredAt).run();
      if (!write.success || !Number.isInteger(write.meta?.changes) || write.meta.changes < 1) {
        return json({ error: "This qualified review record already exists or was not stored." }, 409);
      }
      return json({ ok: true, stage: "owner_attested_class_a_review", provider_review_independently_verified: false,
        customer_message_sent: false, lifecycle: await loadLifecycle(env,enquiryId) });
    }

    if (parsed.value.action === "ready_to_send") {
      const pdf = await decodeProposalPdf(body.pdf_base64, parsed.value.pdf_sha256);
      if (!pdf.ok) return json({ error: pdf.error }, pdf.error.includes("checksum") ? 409 : 400);
      const pdfBytes = pdf.bytes;
      if (state.readiness.status !== "ready_for_proposal") return json({ error: "The current assessment, customer authority and evidence checklist must all be ready before a proposal is marked ready to send." }, 409);
      if (!proposalCustomerContactPermitted({contactConsent:state.enquiry.contact_consent,doNotContact:state.enquiry.do_not_contact,identityReviewRequired:state.enquiry.identity_review_required})) return json({ error: "Customer contact is not permitted for this enquiry." }, 409);
      if (parsed.value.recipient_email !== state.enquiry.email.trim().toLowerCase()) return json({ error: "The proposal recipient must exactly match the enquiry email." }, 409);
      const history = await loadLifecycle(env, enquiryId);
      if (history.some(item => item.action === "ready_to_send" && item.opensolar_project_id === parsed.value.opensolar_project_id && item.proposal_version === parsed.value.proposal_version)) {
        return json({ error: "That OpenSolar proposal version is already recorded. Use a new OpenSolar version for any change." }, 409);
      }
      const savedDraft = matchingOwnerAttestedOpenSolarDraft(history, {
        opensolarProjectId: parsed.value.opensolar_project_id,
        proposalVersion: parsed.value.proposal_version,
        currentAssessment: state.currentAssessment,
      });
      if (!savedDraft) return json({ error: "Record and review the matching saved OpenSolar DRAFT for this project, version and current assessment before authorising the formal proposal. This is not installer design or price approval." }, 409);
      const occurredAt = new Date().toISOString();
      const proposalDocumentId = crypto.randomUUID();
      const approvalEventId = crypto.randomUUID();
      const documentInsert = env.DB.prepare("INSERT INTO proposal_documents (id,enquiry_id,opportunity_id,opensolar_project_id,proposal_version,filename,sha256,byte_size,file_bytes) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(proposalDocumentId, enquiryId, state.enquiry.opportunity_id, parsed.value.opensolar_project_id,
          parsed.value.proposal_version, parsed.value.pdf_filename, parsed.value.pdf_sha256, pdfBytes.byteLength, pdfBytes);
      const details = {
        workflow: "proposal_lifecycle/v1", ...parsed.value,
        enquiry_id: enquiryId, proposal_document_id: proposalDocumentId,
        customer_message_sent: false, owner_email: ownerUser.email,
        assessment_request_id: state.currentAssessment?.request_id ?? null,
        assessment_report_sha256: state.currentAssessment?.report_sha256 ?? null,
        assessment_sent_at: state.currentAssessment?.sent_at ?? null,
        owner_attested_draft_recorded_at: savedDraft.recorded_at,
        owner_attested_draft_provider_verified: false,
        owner_attested_class_a_review_recorded_at: null,
        class_a_provider_review_independently_verified: false,
        recorded_at: occurredAt,
      };
      const eventInsert = env.DB.prepare("INSERT INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'proposal_lifecycle_recorded',?,?,?)")
        .bind(approvalEventId, enquiryId, state.enquiry.opportunity_id,
          `OpenSolar proposal ${parsed.value.opensolar_project_id} ${parsed.value.proposal_version} marked ready for owner delivery`,
          JSON.stringify(details), occurredAt);
      const result = await commitProposalPackage(env.DB, {
        statements: [documentInsert, eventInsert],
        enquiryId,
        opensolarProjectId: parsed.value.opensolar_project_id,
        proposalVersion: parsed.value.proposal_version,
        documentId: proposalDocumentId,
        auditId: approvalEventId,
        sha256: parsed.value.pdf_sha256,
        byteSize: pdfBytes.byteLength,
      });
      if (result === "duplicate") return json({ error: "That OpenSolar proposal version already exists. No new package was saved." }, 409);
      // A transient timeline refresh failure after verified COMMIT must not
      // turn a saved and authorised package into another misleading HTTP 503.
      let refreshedLifecycle: Awaited<ReturnType<typeof loadLifecycle>> | null = null;
      try { refreshedLifecycle = await loadLifecycle(env, enquiryId); }
      catch { console.error("Proposal timeline refresh unavailable after verified package commit"); }
      return json({ ok: true, customer_message_sent: false, proposal_document_id: proposalDocumentId, lifecycle: refreshedLifecycle });
    }

    if (!proposalCustomerContactPermitted({contactConsent:state.enquiry.contact_consent,doNotContact:state.enquiry.do_not_contact,identityReviewRequired:state.enquiry.identity_review_required})) return json({ error: "Customer contact is not permitted for this enquiry." }, 409);
    const history = await loadLifecycle(env, enquiryId);
    const prepared = history.find(item => item.action === "ready_to_send" && item.opensolar_project_id === parsed.value.opensolar_project_id && item.proposal_version === parsed.value.proposal_version);
    if (!prepared) return json({ error: "Record and owner-authorize this exact OpenSolar version before confirming delivery." }, 409);
    const confirmedDraft = matchingOwnerAttestedOpenSolarDraft(history, {
      opensolarProjectId: parsed.value.opensolar_project_id,
      proposalVersion: parsed.value.proposal_version,
      currentAssessment: state.currentAssessment,
    });
    if (!confirmedDraft) return json({ error: "Delivery cannot be confirmed without the matching saved OpenSolar draft for this project, version and current assessment." }, 409);
    if (state.readiness.status !== "ready_for_proposal"
      || state.currentAssessment?.request_id !== prepared.assessment_request_id
      || state.currentAssessment?.report_sha256 !== prepared.assessment_report_sha256) {
      return json({ error: "The current customer authority, evidence or assessment changed after this proposal was prepared. Recheck the proposal before delivery." }, 409);
    }
    if (history.some(item => item.action === "sent_confirmed" && item.sent_message_id === parsed.value.sent_message_id)) return json({ error: "This Sent-folder message is already linked to a proposal delivery." }, 409);
    const message = await env.DB.prepare("SELECT message_id,folder_id,subject,from_email,to_json,received_at,body_text,attachments_json FROM lark_mail_messages WHERE message_id=? AND (enquiry_id=? OR person_id=?) LIMIT 1")
      .bind(parsed.value.sent_message_id, state.enquiry.id, state.enquiry.person_id).first<MailRow>();
    if (!message || !message.received_at || !proposalSentMessageMatches(message, prepared, AUTHORIZED_LARK_MAILBOX)) return json({ error: "Choose a Sent message from the authorized mailbox whose one recipient, subject and complete body match this owner-reviewed proposal, with its exact OpenSolar link and PDF filename." }, 409);
    if (!proposalSentChronologyMatches(message, prepared)) return json({ error: "This Sent message does not prove delivery after owner approval and within the proposal validity date. Check the exact approved proposal version and Sent timestamp." }, 409);
    const occurredAt = new Date().toISOString();
    const details = {
      workflow: "proposal_lifecycle/v1", ...parsed.value,
      enquiry_id: enquiryId, customer_message_sent: true, owner_email: ownerUser.email,
      sent_at: message.received_at, sent_subject: message.subject,
      sent_recipient_email: prepared.recipient_email, proposal_url: prepared.proposal_url,
      pdf_filename: prepared.pdf_filename, pdf_sha256: prepared.pdf_sha256,
      recorded_at: occurredAt,
    };
    const sentEventId = await proposalSentEventId(parsed.value.sent_message_id);
    if (!sentEventId) return json({ error: "Choose a valid Sent-folder message." }, 400);
    const write = await env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'proposal_lifecycle_recorded',?,?,?)")
      .bind(sentEventId, enquiryId, state.enquiry.opportunity_id,
        `OpenSolar proposal ${prepared.opensolar_project_id} ${prepared.proposal_version} confirmed in the Lark Sent folder`,
        JSON.stringify(details), occurredAt).run();
    if (write.meta?.changes !== 1) return json({ error: "This Sent-folder message is already linked to a proposal delivery." }, 409);
    return json({ ok: true, customer_message_sent: true, sent_at: message.received_at, lifecycle: await loadLifecycle(env, enquiryId) });
  } catch (error) {
    console.error("Proposal lifecycle update failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Proposal lifecycle record could not be saved." }, 503);
  }
};
