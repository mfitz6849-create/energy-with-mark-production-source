import test from "node:test";
import assert from "node:assert/strict";
import {melbourneDateKey} from "../functions/melbourne-time.mjs";
import {
  extractProposalLifecycleEvent,
  parseProposalLifecycleInput,
  proposalDraftEventId,
  proposalSentEventId,
  proposalSentMessageMatches,
  proposalSentChronologyMatches,
} from "../functions/api/crm/proposal-lifecycle-policy.mjs";

const prepared = {
  action: "ready_to_send",
  opensolar_project_id: "OS-43827",
  proposal_version: "v3",
  proposal_url: "https://app.opensolar.com/projects/OS-43827/proposals/123",
  pdf_filename: "EWM-OS-43827-v3.pdf",
  pdf_sha256: "a".repeat(64),
  valid_until: "2026-12-31",
  recipient_email: "customer@example.com",
  covering_subject: "Your solar and battery proposal",
  covering_message: "Hello, please review this proposal: https://app.opensolar.com/projects/OS-43827/proposals/123. There is no purchase obligation.",
  owner_authorized_delivery: true,
};

test("requires an owner-authorized, versioned OpenSolar proposal package", () => {
  assert.equal(parseProposalLifecycleInput(prepared).ok, true);
  assert.equal(parseProposalLifecycleInput({ ...prepared, owner_authorized_delivery: false }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, proposal_url: "http://app.opensolar.com/x" }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, proposal_url: "https://opensolar.com.evil.example/x" }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, proposal_url: "https://user:pass@app.opensolar.com/x" }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, pdf_sha256: "no-hash" }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, valid_until: "2020-01-01" }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, covering_message: "Please see attached." }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, recipient_email: "someone else" }).ok, false);
  assert.equal(parseProposalLifecycleInput({ ...prepared, pdf_filename: "../fake.pdf" }).ok, false);
});

test("requires a single exact customer Sent message with exact subject, link and PDF filename", () => {
  const message = {
    folder_id: "SENT",
    from_email: "mark@energywithmark.com.au",
    to_json: JSON.stringify([{ mail_address: "customer@example.com" }]),
    attachments_json: JSON.stringify([{ filename: prepared.pdf_filename, is_inline: false }]),
    subject: prepared.covering_subject,
    body_text: prepared.covering_message,
  };
  const proposal = parseProposalLifecycleInput(prepared).value;
  assert.equal(proposalSentMessageMatches(message, proposal, "mark@energywithmark.com.au"), true);
  assert.equal(proposalSentMessageMatches({ ...message, body_text: prepared.covering_message.replaceAll("\n", "\r\n") }, proposal, "mark@energywithmark.com.au"), true);
  assert.equal(proposalSentMessageMatches({ ...message, body_text: prepared.covering_message + "\n\nMark Fitzpatrick\nEnergy With Mark" }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches(message, proposal), false);
  assert.equal(proposalSentMessageMatches({ ...message, folder_id: "INBOX" }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches({ ...message, from_email: "" }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches({ ...message, from_email: "spoof@example.com" }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches(message, proposal, "another@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches({ ...message, to_json: "[]" }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches({ ...message, subject: "Edited subject" }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches({ ...message, body_text: "See attached." }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches({ ...message, attachments_json: "[]" }, proposal, "mark@energywithmark.com.au"), false);
  assert.equal(proposalSentMessageMatches({ ...message, to_json: JSON.stringify([{ mail_address: "customer@example.com" }, { mail_address: "other@example.com" }]) }, proposal, "mark@energywithmark.com.au"), false);
});

test("extracts only valid lifecycle records and keeps actions distinct", () => {
  const ready = { workflow: "proposal_lifecycle/v1", action: "ready_to_send", proposal_version: "v3", customer_message_sent: false };
  const sent = { workflow: "proposal_lifecycle/v1", action: "sent_confirmed", proposal_version: "v3", customer_message_sent: true };
  assert.deepEqual(extractProposalLifecycleEvent(JSON.stringify(ready)), ready);
  assert.deepEqual(extractProposalLifecycleEvent(JSON.stringify(sent)), sent);
  assert.equal(extractProposalLifecycleEvent(JSON.stringify({ ...ready, workflow: "other" })), null);
  assert.equal(extractProposalLifecycleEvent("invalid"), null);
});


test("derives one stable activity id per Sent-folder message for concurrent retry safety", async () => {
  const first = await proposalSentEventId("lark-message-001");
  assert.match(first, /^proposal_sent_[a-f0-9]{64}$/);
  assert.equal(await proposalSentEventId("lark-message-001"), first);
  assert.notEqual(await proposalSentEventId("lark-message-002"), first);
  assert.equal(await proposalSentEventId(""), null);
  assert.equal(await proposalSentEventId("x".repeat(201)), null);
});

test("records only a genuinely owner-observed OpenSolar draft without delivery authority", async () => {
  const observed = new Date(Date.now() - 60_000).toISOString();
  const draft = {
    action: "draft_saved",
    opensolar_project_id: "OS-DRAFT-123",
    proposal_version: "draft-v1",
    proposal_url: "https://app.opensolar.com/projects/OS-DRAFT-123",
    snapshot_fingerprint: "c".repeat(64),
    source_reference: "Owner viewed saved OpenSolar project screen",
    saved_at: observed,
    exceptions: "Roof review and final price still outstanding",
    owner_verified_draft: true,
  };
  const parsed = parseProposalLifecycleInput(draft);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.action, "draft_saved");
  assert.equal(parsed.value.saved_at, observed);
  assert.equal(parsed.value.owner_verified_draft, true);
  assert.equal(Object.hasOwn(parsed.value, "owner_authorized_delivery"), false);
  assert.equal(Object.hasOwn(parsed.value, "customer_message_sent"), false);
  const event = { ...parsed.value, workflow: "proposal_lifecycle/v1", customer_message_sent: false };
  assert.equal(extractProposalLifecycleEvent(JSON.stringify(event)).action, "draft_saved");
  for (const unsafe of [
    { ...draft, owner_verified_draft: false },
    { ...draft, proposal_url: "https://opensolar.com.attacker.example/x" },
    { ...draft, proposal_url: "http://app.opensolar.com/projects/1" },
    { ...draft, saved_at: new Date(Date.now() + 3_600_000).toISOString() },
    { ...draft, saved_at: "tomorrow" },
    { ...draft, snapshot_fingerprint: "not-a-sha" },
    { ...draft, source_reference: "guess" },
    { ...draft, exceptions: "x".repeat(1501) },
  ]) assert.equal(parseProposalLifecycleInput(unsafe).ok, false);
  const enquiry = "027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224";
  const first = await proposalDraftEventId(enquiry, draft.opensolar_project_id, draft.proposal_version);
  assert.match(first, /^proposal_draft_[a-f0-9]{64}$/);
  assert.equal(await proposalDraftEventId(enquiry, draft.opensolar_project_id, draft.proposal_version), first);
  assert.notEqual(await proposalDraftEventId(enquiry, draft.opensolar_project_id, "draft-v2"), first);
});

test("a real Sent-folder timestamp must be after exact owner authorisation and within proposal validity",()=>{
  const now=Date.now();
  const approved=new Date(now-2*3_600_000).toISOString();
  const sent=new Date(now-3_600_000).toISOString();
  const expires=melbourneDateKey(new Date(now+3*86_400_000));
  const receipt={action:"ready_to_send",owner_authorized_delivery:true,customer_message_sent:false,
    recorded_at:approved,valid_until:expires};
  const message={received_at:sent};
  assert.equal(proposalSentChronologyMatches(message,receipt),true);
  assert.equal(proposalSentChronologyMatches({...message,received_at:approved},receipt),true);
  assert.equal(proposalSentChronologyMatches({...message,received_at:new Date(now-3*3_600_000).toISOString()},receipt),false);
  assert.equal(proposalSentChronologyMatches({...message,received_at:new Date(now+30*60_000).toISOString()},receipt),false);
  const expired={...receipt,recorded_at:"2026-03-01T10:00:00.000Z",valid_until:"2026-03-02"};
  assert.equal(proposalSentChronologyMatches({received_at:"2026-03-03T00:00:00.000Z"},expired),false);
  assert.equal(proposalSentChronologyMatches({received_at:"2026-03-02T12:59:59.999Z"},expired),true);
  assert.equal(proposalSentChronologyMatches({received_at:"2026-03-02T13:00:00.000Z"},expired),false);
  assert.equal(proposalSentChronologyMatches({received_at:"2026-03-01T09:59:59.999Z"},expired),false);
  for(const change of [
    {action:"draft_saved"}, {owner_authorized_delivery:false}, {owner_authorized_delivery:undefined},
    {customer_message_sent:true},{customer_message_sent:undefined},
    {recorded_at:null},{recorded_at:"invalid"}, {valid_until:null},{valid_until:"2026-02-30"},
  ]) assert.equal(proposalSentChronologyMatches(message,{...receipt,...change}),false,JSON.stringify(change));
  for(const invalid of [null,"", "2026-04-01", "2026-04-01T04:05:00+11:00", "2026-04-01T04:05:00Zx"]) {
    assert.equal(proposalSentChronologyMatches({received_at:invalid},receipt),false,String(invalid));
  }
  assert.equal(proposalSentChronologyMatches(null,receipt),false);
  assert.equal(proposalSentChronologyMatches(message,null),false);
});
