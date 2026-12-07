// Owner recording of explicit, purpose-limited customer permission.
// Applies to all property/enquiry types; consent is not marketing permission.
export const ASSESSMENT_PERMISSION_SOURCES = Object.freeze({
  phone_conversation: "Customer directly agreed on a phone call",
  email_reply: "Customer expressly agreed in a received email",
  in_person: "Customer expressly agreed during an in-person discussion",
  other_direct: "Customer expressly agreed through another direct conversation",
  customer_withdrew: "Customer withdrew or declined permission",
});
const stopped=new Set(["closed","closed_not_proceeding","declined","complete"]);
export function canRecordAssessmentPermission(item,grant=true) {
  if(!item || typeof item!=="object")return false;
  if(!grant)return true; // Withdrawal remains possible for closed records.
  if(Number(item.identity_review_required)===1 || Number(item.do_not_contact)===1)return false;
  const status=String(item.status||"").trim().toLowerCase();
  const stage=String(item.stage||"").trim().toLowerCase();
  return Boolean(status && stage && !stopped.has(status) && !stopped.has(stage));
}
export function validateAssessmentPermissionInput(input) {
  if(!input || typeof input!=="object" || Array.isArray(input) ||
    typeof input.allowed!=="boolean") return {ok:false,reason:"explicit_choice_required"};
  if(input.confirmed!==true) return {ok:false,reason:"owner_attestation_required"};
  const source=String(input.source||"");
  if(!Object.hasOwn(ASSESSMENT_PERMISSION_SOURCES,source))return {ok:false,reason:"direct_source_required"};
  if(input.allowed && source==="customer_withdrew")return {ok:false,reason:"grant_requires_direct_evidence"};
  if(!input.allowed && source!=="customer_withdrew")return {ok:false,reason:"withdrawal_source_required"};
  const note=typeof input.evidence_note==="string"?input.evidence_note.trim():"";
  if(note.length<18 || note.length>500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/.test(note) ||
    /https?:\/\//i.test(note) || /(?:\d[\s-]*){11,}/.test(note))
    return {ok:false,reason:"source_note_missing_or_unsafe"};
  return {ok:true,allowed:input.allowed,source,evidence_note:note};
}
