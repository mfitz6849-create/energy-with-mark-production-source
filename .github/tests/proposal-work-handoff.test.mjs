import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { matchProposalReplyToVersion } from "../../functions/api/crm/proposal-reply-context.mjs";
import { buildManualOpenSolarWorksheet } from "../../crm/proposals/manual-opensolar-worksheet.mjs";
import { openSolarCasePackPermission } from "../../functions/api/crm/proposal-readiness-policy.mjs";
import { formatApprovedProposalCover, pendingAuthorizedProposalVersions, proposalAuthorizationStillValid } from "../../crm/proposals/proposal-delivery-assist.mjs";

const source = await readFile(new URL("../../functions/api/crm/proposal-package.ts", import.meta.url), "utf8");

test("OpenSolar Work handoff is owner-started, gated, draft-only and never contacts a customer", () => {
  assert.match(source, /mode: "owner_started_work_task"/);
  assert.match(source, /work_task_created: false/);
  assert.match(source, /authenticated_opensolar_required: true/);
  assert.match(source, /ready_for_proposal or preliminary_conditional_design_possible/);
  assert.match(source, /customer_contact_sent: false/);
  assert.match(source, /open_solar_project_created: false/);
  assert.match(source, /Do not send a customer message, approve a design or price, or mark a proposal ready/);
  assert.match(source, /qualified-specialist request/);
});

test("proposal workspace exposes a readiness-gated owner-started Work handoff", async () => {
  const [page, ui] = await Promise.all([
    readFile(new URL("../../crm/proposals/index.html", import.meta.url), "utf8"),
    readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8"),
  ]);
  assert.match(page, /Prepare OpenSolar draft inputs/);
  assert.match(page, /does not create the Work task, open or change an OpenSolar project/);
  assert.match(ui, /api\/crm\/proposal-readiness\?enquiry=/);
  assert.match(ui, /ready_for_proposal.*preliminary_conditional_design_possible/);
  assert.match(ui, /api\/crm\/proposal-package\?enquiry=/);
  assert.match(ui, /handoff\?\.task_prompt/);
  assert.match(ui, /work_task_created !== false/);
  assert.match(ui, /No Work task was created and no OpenSolar project was changed/);
  assert.match(ui, /navigator\.clipboard\.writeText/);
});

test("proposal reply links only to one sent version on the exact later email thread", () => {
  const sent = [
    { message_id: "sent-one", thread_id: "thread-one", received_at: "2026-10-27T01:00:00Z" },
    { message_id: "sent-two", thread_id: "thread-two", received_at: "2026-10-27T02:00:00Z" },
  ];
  const lifecycle = [
    { action: "sent_confirmed", sent_message_id: "sent-one", opensolar_project_id: "project-one", proposal_version: "v1" },
    { action: "sent_confirmed", sent_message_id: "sent-two", opensolar_project_id: "project-two", proposal_version: "v2" },
  ];
  assert.deepEqual(matchProposalReplyToVersion({ thread_id: "thread-one", received_at: "2026-10-27T03:00:00Z" }, sent, lifecycle), {
    link_status: "linked", sent_message_id: "sent-one", opensolar_project_id: "project-one", proposal_version: "v1",
  });
  assert.deepEqual(matchProposalReplyToVersion({ thread_id: "new-thread", received_at: "2026-10-27T03:00:00Z" }, sent, lifecycle), { link_status: "unmatched" });
  assert.deepEqual(matchProposalReplyToVersion({ thread_id: "thread-one", received_at: "2026-10-27T00:30:00Z" }, sent, lifecycle), { link_status: "unmatched" });
});

test("proposal reply remains ambiguous when an email thread contains multiple sent versions", () => {
  const sent = [
    { message_id: "sent-one", thread_id: "same-thread", received_at: "2026-10-27T01:00:00Z" },
    { message_id: "sent-two", thread_id: "same-thread", received_at: "2026-10-27T02:00:00Z" },
  ];
  const lifecycle = [
    { action: "sent_confirmed", sent_message_id: "sent-one", opensolar_project_id: "project-one", proposal_version: "v1" },
    { action: "sent_confirmed", sent_message_id: "sent-two", opensolar_project_id: "project-one", proposal_version: "v2" },
  ];
  assert.deepEqual(matchProposalReplyToVersion({ thread_id: "same-thread", received_at: "2026-10-27T03:00:00Z" }, sent, lifecycle), { link_status: "ambiguous" });
});


test("internal preparation note is read-only and clearly blocks incomplete proposals", async () => {
  const { buildInternalProposalPreparationNote } = await import("../../crm/proposals/proposal-preparation.mjs");
  const input = {
    enquiry_id:"027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224",
    property_count:1,current_assessment:null,direction:null,
    bill_document_ids:[],evidence:[],
    evidence_keys:{bill_pages:"Complete electricity bill pages",installer_site_review:"Qualified installer review"},
    readiness:{status:"needs_photos_or_evidence",reasons:["current_assessment_not_sent_confirmed"]},
  };
  const note=buildInternalProposalPreparationNote(input);
  assert.equal(note.ready_for_formal_proposal,false);
  assert.match(note.text,/NOT A PROPOSAL/);
  assert.match(note.text,/NOT sent-confirmed/);
  assert.match(note.text,/full electricity bill still needed/);
  assert.match(note.text,/Complete electricity bill pages: Not reviewed/);
  assert.match(note.text,/no OpenSolar project/i);
  assert.doesNotMatch(note.text,/\$[0-9]+/);
  assert.deepEqual(input.evidence,[]);
  assert.throws(()=>buildInternalProposalPreparationNote({}),/Select a current authenticated enquiry/);
});
test("owner-only preparation UI works without a Work task or a provider POST",async()=>{
  const [html,ui,endpoint] = await Promise.all([
    readFile(new URL("../../crm/proposals/index.html",import.meta.url),"utf8"),
    readFile(new URL("../../crm/proposals/proposals.js",import.meta.url),"utf8"),
    readFile(new URL("../../functions/api/crm/proposal-package.ts",import.meta.url),"utf8"),
  ]);
  assert.match(html,/id="owner-prep-generate"/);
  assert.match(html,/type="module" src="\/crm\/proposals\/proposals\.js\?v=[^"]+"/);
  assert.match(ui,/buildInternalProposalPreparationNote\(state\)/);
  assert.match(ui,/api\/crm\/proposal-readiness\?enquiry=/);
  assert.match(ui,/No Work task was created and no OpenSolar project was changed/);
  assert.match(endpoint,/packet\.work_handoff\.snapshot_fingerprint = fingerprint/);
  assert.match(endpoint,/packet\.snapshot_fingerprint = fingerprint/);
});



test("fictional preparation page reuses the real pure note generator with no live APIs", async () => {
  const [page, js, css] = await Promise.all([
    readFile(new URL("../../crm/preview-proposal-preparation.html", import.meta.url), "utf8"),
    readFile(new URL("../../crm/preview-proposal-preparation.mjs", import.meta.url), "utf8"),
    readFile(new URL("../../crm/preview-proposal-preparation.css", import.meta.url), "utf8"),
  ]);
  assert.match(page, /FICTIONAL DEMONSTRATION/);
  assert.match(page, /connect-src 'none'/);
  assert.match(page, /noindex,nofollow/);
  assert.match(page, /does not access your CRM/);
  assert.match(page, /preview-proposal-preparation\.mjs/);
  assert.match(js, /import \{ buildInternalProposalPreparationNote \} from "\.\/proposals\/proposal-preparation\.mjs"/);
  assert.match(js, /current_assessment: null/);
  assert.match(js, /current_assessment_not_sent_confirmed/);
  assert.match(js, /!note\.text\.includes\("NOT sent-confirmed"\)/);
  assert.doesNotMatch(js, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new WebSocket|indexedDB|localStorage|sessionStorage|\.submit\s*\(/);
  assert.doesNotMatch(page + js, /https?:\/\/(?:app\.)?opensolar\.com\/|https?:\/\/(?:api\.)?larksuite\.com\//);
  assert.ok(css.includes("focus-visible"));
});


test("direct enquiry links cannot bypass normal authentication or Preview route gating",async()=>{
  const { exactEnquiryFromLocation, isIsolatedPagesPreviewHost } = await import("../../crm/proposals/proposal-direct-enquiry.mjs");
  const id="027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224";
  assert.equal(exactEnquiryFromLocation("?enquiry="+id),id);
  for(const bad of ["", "?enquiry=bogus","?enquiry="+id+"&utm_source=chatgpt.com","?enquiry="+id+"&enquiry="+id,"?other="+id,"?enquiry="+encodeURIComponent("../secrets")]){
    assert.equal(exactEnquiryFromLocation(bad),null);
  }
  assert.equal(isIsolatedPagesPreviewHost("integration-one-system-20261.energy-with-mark-business.pages.dev"),true);
  assert.equal(isIsolatedPagesPreviewHost("30db6cc0.energy-with-mark-business.pages.dev"),true);
  assert.equal(isIsolatedPagesPreviewHost("energy-with-mark-business.pages.dev"),false);
  assert.equal(isIsolatedPagesPreviewHost("energywithmark.com.au"),false);
  assert.equal(isIsolatedPagesPreviewHost("evilenergy-with-mark-business.pages.dev"),false);
  const [ui,html]=await Promise.all([
    readFile(new URL("../../crm/proposals/proposals.js",import.meta.url),"utf8"),
    readFile(new URL("../../crm/proposals/index.html",import.meta.url),"utf8")
  ]);
  assert.match(ui,/directEnquiry = exactEnquiryFromLocation\(window\.location\.search\)/);
  assert.match(ui,/await refreshState\(\)/);
  assert.match(ui,/if \(!directEnquiry \|\| error instanceof OwnerAccessError\)/);
  assert.match(ui,/button\.disabled = busy \|\| !selectedEnquiry \|\| !allowed \|\| isolatedPreviewMode/);
  assert.match(ui,/workHandoffButton\.disabled = !selectedEnquiry \|\| isolatedPreviewMode/);
  assert.match(html,/id="proposal-preview-banner"/);
});


test("Stage 4C offers only exact owner-authorised, stored and not-yet-sent proposal versions", () => {
  const ready = {
    action: "ready_to_send", opensolar_project_id: "OS-43827", proposal_version: "v3",
    proposal_document_id: "doc-001", owner_authorized_delivery: true,
    valid_until: new Date(Date.now()+3*86_400_000).toISOString().slice(0,10),
  };
  const readyTwo = {
    ...ready, proposal_version: "v4", proposal_document_id: "doc-002",
  };
  const sent = {
    action: "sent_confirmed", opensolar_project_id: "OS-43827", proposal_version: "v3",
    sent_message_id: "lark-001",
  };
  assert.deepEqual(pendingAuthorizedProposalVersions([ready, readyTwo, readyTwo, sent]), [
    { opensolar_project_id: "OS-43827", proposal_version: "v4" },
  ]);
  assert.deepEqual(pendingAuthorizedProposalVersions([ready, { ...ready, owner_authorized_delivery: false, proposal_version: "v5" }]), [
    { opensolar_project_id: "OS-43827", proposal_version: "v3" },
  ]);
  assert.deepEqual(pendingAuthorizedProposalVersions([{ ...ready, proposal_document_id: null }]), []);
  assert.deepEqual(pendingAuthorizedProposalVersions(null), []);
});

test("Stage 4C copies the exact authorised recipient, subject and body with real line breaks", () => {
  const cover = formatApprovedProposalCover({
    owner_authorized_delivery: true,
    valid_until: new Date(Date.now()+3*86_400_000).toISOString().slice(0,10),
    recipient_email: "customer@example.com",
    covering_subject: "Your OpenSolar proposal",
    covering_message: "Hello,\nThe attached version is ready.\nNo purchase obligation.",
  });
  assert.equal(cover, "To: customer@example.com\nSubject: Your OpenSolar proposal\n\nHello,\nThe attached version is ready.\nNo purchase obligation.");
  assert.equal(cover.includes(String.fromCharCode(92) + "n"), false);
  assert.throws(() => formatApprovedProposalCover({ recipient_email: "customer@example.com" }), /exact authorised/);
});

test("Stage 4C delivery confirmation requires selecting an authorised unsent version and never sends mail", async () => {
  const [page, ui] = await Promise.all([
    readFile(new URL("../../crm/proposals/index.html", import.meta.url), "utf8"),
    readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8"),
  ]);
  assert.match(page, /id="proposal-delivery-version" required disabled/);
  assert.match(page, /name="opensolar_project_id" maxlength="120" required readonly/);
  assert.match(page, /name="proposal_version" maxlength="80" required readonly/);
  assert.match(ui, /pendingAuthorizedProposalVersions\(lifecycleRecords\)/);
  assert.match(ui, /formatApprovedProposalCover\(record\)/);
  assert.match(ui, /deliveryVersionSelect\.disabled = isolatedPreviewMode/);
  assert.match(ui, /lifecycleCanContact = canContact && data\.readiness\?\.status === "ready_for_proposal"/);
  assert.doesNotMatch(ui, /fetch\(.*api\/crm\/communications\/send/);
});

test("Stage 4D produces a source-labelled owner-only OpenSolar input worksheet without inventing technical values", () => {
  const fingerprint = "b".repeat(64);
  const packet = {
    schema: "energy-with-mark.opensolar-case-pack",
    snapshot_fingerprint: fingerprint,
    generated_at: "2026-10-28T06:12:00Z",
    work_handoff: { mode: "owner_started_work_task", work_task_created: false, snapshot_fingerprint: fingerprint },
    workflow_controls: { preparation_only: true, customer_contact_sent: false },
    case: { reference: "EWM-123", enquiry_id: "027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224" },
    customer: { name: { value: "Fictional Example" }, email: { value: "fictional@example.invalid" } },
    properties: [{ type: "Commercial workshop", address: "1 Test Street", suburb: "Example", state: "VIC", postcode: "3000", confidence: "customer_reported_unverified", provenance: "CRM enquiry" }],
    approved_assessment: { status: "confirmed_sent", request_id: "assessment-1", report_sha256: "a".repeat(64), sent_at: "2026-10-28T04:00:00Z" },
    proposal_direction: { direction: "conditional_design", channel: "call", source_reference: "fictional-call", customer_words: "Only an indicative draft please" },
    proposal_evidence: [{ title: "Meterbox photos", status: "received_unverified", source_reference: "fictional-file-id" }],
    bill_documents: [{ document_id: "bill-1", filename: "example.pdf" }],
    design_inputs_not_yet_verified_in_this_structured_pack: [{ item: "Network export limitations" }],
  };
  const result = buildManualOpenSolarWorksheet(packet);
  assert.equal(result.property_count, 1);
  assert.equal(result.bill_metadata_count, 1);
  assert.equal(result.snapshot_fingerprint, fingerprint);
  assert.match(result.text, /NOT A PROPOSAL/);
  assert.match(result.text, /Commercial workshop/);
  assert.match(result.text, /customer_reported_unverified/);
  assert.match(result.text, /Assessment sent-confirmed in CRM; report contents NOT included here/);
  assert.match(result.text, /received_unverified/);
  assert.match(result.text, /Network export limitations — NOT VERIFIED IN THIS PACK/);
  assert.match(result.text, /OPENSOLAR ENTRY FIELD MAPPING/);
  assert.match(result.text, /Site 1 — Property type: Commercial workshop \[CRM enquiry; customer_reported_unverified/);
  assert.match(result.text, /Supply phase and supply capacity: UNKNOWN/);
  assert.match(result.text, /Annual and seasonal kWh consumption: UNKNOWN/);
  assert.match(result.text, /Feed-in tariff, export assumptions and Free Power Hours eligibility: UNKNOWN/);
  assert.match(result.text, /Panel technology, model, quantity and total kW: UNKNOWN/);
  assert.match(result.text, /Battery model, usable kWh, power, placement and backup circuits: UNKNOWN/);
  assert.match(result.text, /System installed price and scope: UNKNOWN/);
  assert.match(result.text, /Finance availability, provider approval and repayment terms: UNKNOWN/);
  assert.match(result.text, /STOP: Unknown fields must stay blank or explicitly unresolved/);

  assert.match(result.text, /No bill contents or meter readings are included/);
  assert.match(result.text, /Nothing in this worksheet is a quote/);
  assert.doesNotMatch(result.text, /\$[0-9]/);
  assert.equal(packet.properties[0].confidence, "customer_reported_unverified");
  for (const bad of [
    { ...packet, schema: "unknown" },
    { ...packet, work_handoff: { ...packet.work_handoff, snapshot_fingerprint: "a".repeat(64) } },
    { ...packet, work_handoff: { ...packet.work_handoff, work_task_created: true } },
    { ...packet, workflow_controls: { ...packet.workflow_controls, preparation_only: false } },
    { ...packet, workflow_controls: { ...packet.workflow_controls, customer_contact_sent: true } },
  ]) assert.throws(() => buildManualOpenSolarWorksheet(bad), /authorised internal OpenSolar case pack/);
});

test("Stage 4D browser handoff exposes a no-Work, no-send manual worksheet and clears it between enquiries", async () => {
  const [html, js, helper] = await Promise.all([
    readFile(new URL("../../crm/proposals/index.html", import.meta.url), "utf8"),
    readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8"),
    readFile(new URL("../../crm/proposals/manual-opensolar-worksheet.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(html, /OpenSolar field-by-field worksheet — no ChatGPT Work required/);
  assert.match(html, /id="manual-opensolar-worksheet" rows="15" readonly/);
  assert.match(html, /id="manual-opensolar-worksheet-copy" type="button" disabled/);
  assert.match(js, /buildManualOpenSolarWorksheet\(packet\)/);
  assert.match(js, /manualWorksheetNode\.value = worksheet\.text/);
  assert.match(js, /manualWorksheetNode\.value = ""/);
  assert.match(js, /manualWorksheetCopy\.disabled = true/);
  assert.match(js, /const requestedEnquiry = selectedEnquiry/);
  assert.match(js, /if \(selectedEnquiry !== requestedEnquiry \|\| requestSequence !== readinessRequestSequence\) return/);
  assert.match(js, /const requestSequence = \+\+readinessRequestSequence/);
  assert.match(js, /const stillCurrent = \(\) => selectedEnquiry === requestedEnquiry && requestSequence === readinessRequestSequence/);
  assert.match(js, /if \(!stillCurrent\(\)\) return/);
  assert.match(js, /if \(state\.enquiry_id !== requestedEnquiry\) throw new Error/);
  assert.match(js, /if \(stillCurrent\(\)\) setBusy\(false\)/);
  assert.match(js, /No Work task was created and no OpenSolar project was changed/);
  assert.doesNotMatch(helper, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage/);
});

test("owner-recorded OpenSolar drafts remain internal and blocked in isolated Preview", async () => {
  const [page, ui, endpoint] = await Promise.all([
    readFile(new URL("../../crm/proposals/index.html", import.meta.url), "utf8"),
    readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8"),
    readFile(new URL("../../functions/api/crm/proposal-lifecycle.ts", import.meta.url), "utf8"),
  ]);
  assert.match(page, /id="opensolar-draft-form" class="proposal-form"/);
  assert.match(page, /Record existing draft in CRM \(no send\)/);
  assert.match(page, /I personally checked this saved draft in OpenSolar/);
  assert.match(ui, /manualSnapshotFingerprint = worksheet\.snapshot_fingerprint/);
  assert.match(ui, /lifecycleCanDraft && Boolean\(manualSnapshotFingerprint\)/);
  assert.match(ui, /owner_verified_draft = draftForm\.elements\.namedItem/);
  assert.match(ui, /action: "draft_saved"/);
  assert.match(endpoint, /parsed\.value\.action === "draft_saved"/);
  assert.match(endpoint, /Draft recording is disabled on isolated Preview deployments/);
  assert.match(endpoint, /source_snapshot_fingerprint_independently_verified: false/);
  assert.match(endpoint, /provider_api_verified: false/);
  assert.match(endpoint, /customer_message_sent: false/);
  assert.match(endpoint, /INSERT OR IGNORE INTO activity_events/);
  assert.doesNotMatch(endpoint, /fetch\(["']https?:\/\/(?:api\.)?(?:opensolar|larksuite)/);
});

test("Stage 4 owner proposal async requests are explicitly bound to enquiry and latest selection sequence", async () => {
  const ui = await readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8");
  assert.match(ui, /const requestedEnquiry = selectedEnquiry;\s*const requestSequence = \+\+readinessRequestSequence/);
  assert.match(ui, /Promise\.all\(\[\s*requestJson\(`\/api\/crm\/proposal-readiness\?enquiry=\$\{encodeURIComponent\(requestedEnquiry\)\}/);
  assert.match(ui, /if \(state\.enquiry_id !== requestedEnquiry\) throw new Error\("CRM readiness was returned for a different enquiry\."\)/);
  assert.match(ui, /if \(requestedEnquiry !== selectedEnquiry \|\| requestSequence !== readinessRequestSequence\) return/);
  assert.match(ui, /\+\+readinessRequestSequence;/);
  assert.match(ui, /manualSnapshotFingerprint = null/);
  assert.match(ui, /if \(selectedEnquiry === requestedEnquiry && requestSequence === readinessRequestSequence\) showRequestError/);
  assert.match(ui, /if \(requestedEnquiry === selectedEnquiry && requestSequence === readinessRequestSequence\) \{\s*prepGenerateButton\.disabled/);
});

test("Stage 4 project milestones and handover downloads cannot cross customer selections", async () => {
  const ui = await readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8");
  assert.match(ui, /let projectMilestoneRequestSequence = 0/);
  assert.match(ui, /\+\+projectMilestoneRequestSequence;/);
  assert.match(ui, /projectMilestoneEvents = \[\]/);
  assert.match(ui, /const requestSequence = \+\+projectMilestoneRequestSequence/);
  assert.match(ui, /const stillCurrent = \(\) => selectedEnquiry === requestedEnquiry && requestSequence === projectMilestoneRequestSequence/);
  assert.match(ui, /const data = await requestJson\("\/api\/crm\/project-milestones\?enquiry_id=" \+ encodeURIComponent\(requestedEnquiry\)\);\s*if \(!stillCurrent\(\)\) return/);
  assert.match(ui, /handoverDocumentRows = \[\];\s*handoverStorageConsent = false/);
  assert.match(ui, /handoverPackageForm\.querySelector\("button\[type=submit\]"\)\.disabled = true/);
  assert.match(ui, /const blob = await response\.blob\(\);\s*if \(selectedEnquiry !== requestedEnquiry\) return/);
  assert.match(ui, /"energy-with-mark-handover-" \+ requestedEnquiry \+ "\.zip"/);
  assert.match(ui, /body: JSON\.stringify\(\{ enquiry_id: requestedEnquiry, opensolar_project_id: pkg\.opensolar_project_id/);
  assert.match(ui, /if \(selectedEnquiry !== requestedEnquiry\) return;\s*projectMilestoneForm\.reset\(\)/);
});

test("Stage 4 PDF hash, base64 and exact case pack cannot silently move between customers", async () => {
  const ui = await readFile(new URL("../../crm/proposals/proposals.js", import.meta.url), "utf8");
  assert.match(ui, /const requestedEnquiry = selectedEnquiry;\s*const fileRequestSequence = readinessRequestSequence/);
  assert.match(ui, /if \(selectedEnquiry !== requestedEnquiry \|\| fileRequestSequence !== readinessRequestSequence \|\| proposalFileInput\.files\?\.\[0\] !== file\) return/);
  assert.match(ui, /if \(selectedEnquiry !== requestedEnquiry \|\| proposalFileInput\.files\?\.\[0\] !== file\) return/);
  assert.match(ui, /expectedEnquiry = selectedEnquiry/);
  assert.match(ui, /body: JSON\.stringify\(\{ enquiry_id: expectedEnquiry, \.\.\.payload \}\)/);
  assert.match(ui, /form\.reset\(\);\s*setMessage\(successText\)/);
  assert.match(ui, /versionForm\.reset\(\);\s*deliveryForm\.reset\(\);\s*draftForm\.reset\(\);/);
  assert.match(ui, /if \(readiness\.enquiry_id !== requestedEnquiry\) throw new Error/);
  assert.match(ui, /if \(packet\.case\?\.enquiry_id !== requestedEnquiry\) throw new Error/);
});

test("Section 4C owner-only case-pack download is denied unless live assessment, direction, evidence and consent pass", () => {
  const assessment = { request_id: "real-receipt-id", report_sha256: "c".repeat(64), sent_at: "2026-10-28T10:00:00.000Z" };
  const ready = { readinessStatus: "ready_for_proposal", currentAssessment: assessment,
    contactConsent: 1, doNotContact: 0, identityReviewRequired: 0 };
  const result = openSolarCasePackPermission(ready);
  assert.deepEqual(result,{allowed:true,reason:"source_checked",message:null});
  assert.equal(openSolarCasePackPermission({...ready,readinessStatus:"preliminary_conditional_design_possible"}).allowed,true);
  for(const change of [
    {readinessStatus:"needs_customer_direction"},
    {readinessStatus:"needs_photos_or_evidence"},
    {readinessStatus:"needs_installer_technical_review"},
    {readinessStatus:"customer_waiting"},
    {readinessStatus:"customer_not_proceeding"},
    {readinessStatus:"alternative_assessment_needed"},
    {readinessStatus:null},
    {currentAssessment:null},
    {currentAssessment:{...assessment,report_sha256:"not-a-hash"}},
    {currentAssessment:{...assessment,sent_at:"invalid"}},
    {contactConsent:0},
    {doNotContact:1},
    {doNotContact:undefined},
    {identityReviewRequired:1},
    {identityReviewRequired:undefined},
  ]) {
    const denied = openSolarCasePackPermission({...ready,...change});
    assert.equal(denied.allowed,false,JSON.stringify(change));
    assert.ok(denied.reason && denied.message);
  }
});

test("Section 4C OpenSolar package API enforces readiness at the owner-authenticated server boundary", async()=>{
  const [readinessSource,packageSource] = await Promise.all([
    readFile(new URL("../../functions/api/crm/proposal-readiness.ts",import.meta.url),"utf8"),
    readFile(new URL("../../functions/api/crm/proposal-package.ts",import.meta.url),"utf8"),
  ]);
  assert.match(readinessSource,/export async function loadState\(env: Env, enquiryId: string\)/);
  assert.match(packageSource,/loadState as loadLiveProposalReadiness/);
  assert.match(packageSource,/e\.identity_review_required, e\.contact_consent, e\.properties_json/);
  assert.match(packageSource,/const state = await loadLiveProposalReadiness\(env, enquiryId\)/);
  assert.match(packageSource,/const permission = openSolarCasePackPermission\(\{/);
  assert.match(packageSource,/readinessStatus: state\?\.readiness\?\.status/);
  assert.match(packageSource,/contactConsent: item\.contact_consent/);
  assert.match(packageSource,/doNotContact: item\.do_not_contact/);
  assert.match(packageSource,/identityReviewRequired: item\.identity_review_required/);
  assert.match(packageSource,/if \(!permission\.allowed\) return json\(\{ error: permission\.message, reason: permission\.reason \}, 409\)/);
  assert.ok(packageSource.indexOf("if (!permission.allowed)") < packageSource.indexOf("const [propertyResult,"),
    "No customer package is constructed before server-side readiness acceptance");
  assert.doesNotMatch(packageSource,/INSERT INTO|UPDATE enquiries|DELETE FROM|fetch\(["']https:\/\/(?:api\.)?opensolar/);
});

test("Section 4C direct owner draft receipt cannot bypass the same identity and readiness restrictions",async()=>{
  const endpoint=await readFile(new URL("../../functions/api/crm/proposal-lifecycle.ts",import.meta.url),"utf8");
  assert.match(endpoint,/SELECT e\.id, e\.person_id, e\.opportunity_id, e\.status, e\.contact_consent, e\.identity_review_required/);
  assert.match(endpoint,/const permission = openSolarCasePackPermission\(\{/);
  assert.match(endpoint,/readinessStatus: state\.readiness\.status/);
  assert.match(endpoint,/currentAssessment: state\.currentAssessment/);
  assert.match(endpoint,/identityReviewRequired: state\.enquiry\.identity_review_required/);
  assert.match(endpoint,/if \(!permission\.allowed\) return json\(\{ error: permission\.message, reason: permission\.reason \}, 409\)/);
  const head=endpoint.indexOf('if (parsed.value.action === "draft_saved")');
  const guard=endpoint.indexOf("const permission = openSolarCasePackPermission",head);
  const insert=endpoint.indexOf("INSERT OR IGNORE INTO activity_events",head);
  assert.ok(head>=0 && guard>head && insert>guard,"Blocked draft cannot write its lifecycle event");
  assert.match(endpoint,/provider_api_verified: false/);
  assert.match(endpoint,/customer_message_sent: false/);
});

test("Section 4 proposal UI and API cannot mark ready or confirm delivery with unresolved identity",async()=>{
  const endpoint=await readFile(new URL("../../functions/api/crm/proposal-lifecycle.ts",import.meta.url),"utf8");
  assert.match(endpoint,/SELECT e\.id, e\.person_id, e\.opportunity_id, e\.status, e\.contact_consent, e\.identity_review_required/);
  assert.match(endpoint,/contact_permitted: proposalCustomerContactPermitted\(\{contactConsent:state\.enquiry\.contact_consent,doNotContact:state\.enquiry\.do_not_contact,identityReviewRequired:state\.enquiry\.identity_review_required\}\)/);
  const gate='!proposalCustomerContactPermitted({contactConsent:state.enquiry.contact_consent,doNotContact:state.enquiry.do_not_contact,identityReviewRequired:state.enquiry.identity_review_required})';
  const ready=endpoint.indexOf('if (parsed.value.action === "ready_to_send")');
  const sent=endpoint.indexOf('const prepared = history.find',ready);
  const firstGuard=endpoint.indexOf(gate,ready);
  const secondGuard=endpoint.indexOf(gate,firstGuard+gate.length);
  assert.ok(ready>=0 && firstGuard>ready && firstGuard<endpoint.indexOf("INSERT INTO proposal_documents",ready),
    "Identity review and suppression must block PDF + lifecycle writes");
  assert.ok(sent>ready && secondGuard>firstGuard && secondGuard<sent,
    "An independent identity and suppression recheck must block Sent confirmation");
  assert.match(endpoint,/customer_message_sent: false/);
});

test("Section 4 ready-to-send receipt verifies both PDF and approval record before HTTP success",async()=>{
  const [route,helper] = await Promise.all([
    readFile(new URL("../../functions/api/crm/proposal-lifecycle.ts",import.meta.url),"utf8"),
    readFile(new URL("../../functions/proposal-package-commit.mjs",import.meta.url),"utf8"),
  ]);
  const branch=route.slice(route.indexOf('if (parsed.value.action === "ready_to_send")'));
  const committed=branch.indexOf("const result = await commitProposalPackage(env.DB");
  const response=branch.indexOf("return json({ ok: true, customer_message_sent: false, proposal_document_id:");
  assert.ok(committed>=0 && response>committed);
  assert.match(branch,/statements: \[documentInsert, eventInsert\]/);
  assert.match(branch,/auditId: approvalEventId/);
  assert.match(branch,/if \(result === "duplicate"\) return json\(\{ error:.*\}, 409\)/);
  assert.match(branch,/let refreshedLifecycle: Awaited<ReturnType<typeof loadLifecycle>> \| null = null/);
  assert.match(branch,/try \{ refreshedLifecycle = await loadLifecycle\(env, enquiryId\); \}/);
  assert.match(helper,/proposalPackageCommittedPairMatches\(document,audit,expected\)/);
  assert.match(helper,/event\.owner_authorized_delivery === true/);
  assert.match(helper,/event\.customer_message_sent === false/);
  assert.doesNotMatch(helper,/fetch\(|XMLHttpRequest|sendBeacon/);
});

test("Section 4 owner-approved Lark delivery receipt is time-scoped to the exact active proposal",async()=>{
  const route=await readFile(new URL("../../functions/api/crm/proposal-lifecycle.ts",import.meta.url),"utf8");
  const helper=await readFile(new URL("../../functions/api/crm/proposal-lifecycle-policy.mjs",import.meta.url),"utf8");
  assert.match(route,/proposalSentChronologyMatches\(message, prepared\)/);
  assert.match(helper,/export function proposalSentChronologyMatches\(message, proposal\)/);
  const match=route.indexOf("proposalSentMessageMatches(message, prepared, AUTHORIZED_LARK_MAILBOX)");
  const chronology=route.indexOf("proposalSentChronologyMatches(message, prepared)");
  const event=route.indexOf("const sentEventId = await proposalSentEventId(");
  assert.ok(match>=0 && chronology>match && event>chronology,"The chronology gate must run before Sent-folder audit persistence");
  assert.match(helper,/sentMs >= approvedMs && sentMs <= expiresMs/);
});

test("Section 4 expired OpenSolar versions are not offered for owner delivery or cover copying",async()=>{
  const validUntil="2026-10-20";
  const expired={action:"ready_to_send",opensolar_project_id:"OS-FICTIONAL",proposal_version:"v1",
    proposal_document_id:"doc-one",owner_authorized_delivery:true,valid_until:validUntil,
    recipient_email:"test@example.invalid",covering_subject:"Fictional",covering_message:"A fictional covering message"};
  assert.equal(proposalAuthorizationStillValid(expired),false);
  assert.deepEqual(pendingAuthorizedProposalVersions([expired]),[]);
  assert.throws(()=>formatApprovedProposalCover(expired),/exact authorised/);
  const current={...expired,valid_until:new Date(Date.now()+86_400_000).toISOString().slice(0,10)};
  assert.equal(proposalAuthorizationStillValid(current),true);
  assert.deepEqual(pendingAuthorizedProposalVersions([current]),[
    {opensolar_project_id:"OS-FICTIONAL",proposal_version:"v1"},
  ]);
  assert.equal(proposalAuthorizationStillValid({...current,valid_until:"2026-02-30"}),false);
  assert.equal(proposalAuthorizationStillValid({...current,valid_until:undefined}),false);
  const ui=await readFile(new URL("../../crm/proposals/proposals.js",import.meta.url),"utf8");
  assert.match(ui,/if \(!proposalAuthorizationStillValid\(record\)\)/);
  assert.match(ui,/This proposal has expired or lacks a valid expiry date/);
  assert.match(ui,/formatApprovedProposalCover\(record\)/);
});
