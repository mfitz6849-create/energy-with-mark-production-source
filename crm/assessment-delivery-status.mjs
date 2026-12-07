// Section 3.14: owner-facing assessment delivery states.
// A provider's acceptance is NOT a verified Sent-folder result.
const statusLabels={
  queued:"Approved — waiting for scheduled send",
  sending:"Email delivery is in progress",
  accepted_by_lark:"Lark accepted the email — Sent-folder confirmation pending",
  sent_confirmed:"Assessment email confirmed in Sent",
  uncertain:"Delivery uncertain — do not resend automatically",
  held:"Delivery on hold — no email will be sent from this queue entry",
  cancelled:"Assessment delivery cancelled"
};
const explanations={
  customer_reply_since_approval:"The customer replied after approval. Review the reply before preparing a new delivery.",
  customer_replied_after_approval:"The customer replied after approval. Review the reply before preparing a new delivery.",
  permission_changed:"The customer's email permission changed. Do not send without the correct permission.",
  email_permission_changed:"The customer's email permission or preferred contact method changed.",
  contact_suppressed:"Customer contact is suppressed. Do not send.",
  recipient_changed:"The customer's saved email address changed after approval.",
  enquiry_closed:"The enquiry or sales opportunity is no longer active.",
  report_hash_invalid:"The saved report reference failed an integrity check.",
  assessment_evidence_changed_after_approval:"New or changed electricity-bill evidence or privacy preferences require a fresh review.",
  report_integrity_failed:"The saved report needs an integrity check before any further delivery.",
  approval_payload_integrity_failed:"The approved email attachment or content failed its security check.",
  mailbox_or_payload_unavailable:"The Lark mailbox or approved message content was unavailable.",
  mailbox_unavailable:"The connected business mailbox was unavailable.",
  send_scope_missing:"The Lark connection lacks the required permission to send email.",
  draft_not_confirmed:"Lark did not confirm a message draft; nothing should be resent automatically.",
  send_attempt_already_recorded:"A send attempt has already been recorded. Check its status before any action.",
  provider_rejected:"The mail provider rejected the message.",
  send_uncertain:"The send may have succeeded. Check Lark Sent before attempting another delivery.",
  scheduled_window_unavailable:"No valid scheduled delivery window was available.",
  delivery_failed:"Delivery could not be completed. Check the Lark connection and log.",
  other:"A delivery exception needs owner review."
};
const dateText=(v)=>{
  if(typeof v!=="string"||!Number.isFinite(Date.parse(v)))return null;
  return new Date(v).toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short",timeZone:"Australia/Melbourne"});
};
export function summarizeAssessmentDelivery(delivery) {
  if(!delivery||typeof delivery!=="object")
    return {label:"Delivery status unavailable",detail:"No delivery record is available.",requiresAction:true};
  const status=delivery.status;
  const confirmed=dateText(delivery.sent_confirmed_at);
  const missingSentReceipt=status==="sent_confirmed"&&!confirmed;
  const label=missingSentReceipt?"Sent confirmation needs verification":statusLabels[status]||"Delivery status needs verification";
  const parts=[];
  const approved=dateText(delivery.approved_at);
  const scheduled=dateText(delivery.not_before);
  if(approved)parts.push("Approved "+approved);
  if(status==="queued"&&scheduled)parts.push("Scheduled no earlier than "+scheduled);
  if(status==="sent_confirmed"&&confirmed)parts.push("Confirmed "+confirmed);
  if(delivery.error_code)parts.push(explanations[delivery.error_code]||explanations.other);
  const requiresAction=missingSentReceipt||["held","uncertain","cancelled"].includes(status)||
    !Object.hasOwn(statusLabels,status);
  const advice=status==="held"
    ?"This queued message will not automatically restart. Review the reason and prepare a fresh approved assessment or seek a verified recovery path; do not manually resend without checking Lark."
    :status==="uncertain"
    ?"Check Lark's Sent folder and the CRM history first. Do not create a duplicate email."
    :status==="accepted_by_lark"
    ?"Provider acceptance is not proof of Sent-folder confirmation."
    :status==="queued"
    ?"No customer send is confirmed yet. Scheduling and last-minute safety checks still apply."
    :status==="sent_confirmed"?(missingSentReceipt
      ?"The CRM has no verified Sent-folder confirmation time for this message. Check the exact Lark receipt and do not resend blindly."
      :"Email delivery is confirmed in the CRM's Sent-folder evidence."):null;
  if(advice)parts.push(advice);
  return {label,detail:parts.join(" · "),requiresAction};
}
