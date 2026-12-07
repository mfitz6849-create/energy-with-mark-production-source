// Pure gates for an owner-only, nonpersistent assessment draft.
// Require recorded, owner-reviewed source bill before revealing numeric draft inputs.
export function draftEligibilityFromBrief(brief){
 if(brief?.schema!=="ewm-assessment-evidence-brief/v1"||!brief.record?.enquiry_id||!brief.record?.reference)
  return {allowed:false,reason:"Select a valid customer and load their saved assessment evidence first."};
 if(brief.customer?.service_response_consent!==true)
  return {allowed:false,reason:"The customer service-response permission is not confirmed. Review the original enquiry consent before drafting."};
 if(brief.customer?.bill_storage_consent!==true)
  return {allowed:false,reason:"Bill storage permission has not been confirmed. Review the original customer consent and bill handling before preparing a numeric draft."};
 if(brief.record.identity_review_required===true||brief.customer?.do_not_contact===true)
  return {allowed:false,reason:"Resolve the customer's identity or contact restrictions in the original CRM before preparing a new draft."};
 const closed=["closed","closed_not_proceeding","declined","complete"];
 if(closed.includes(String(brief.record.status||"").toLowerCase())||closed.includes(String(brief.assessment_readiness?.opportunity_stage||"").toLowerCase()))
  return {allowed:false,reason:"This customer case is closed. Review its original record rather than preparing a new draft."};
 const docs=Array.isArray(brief.source_documents)?brief.source_documents:[];
 if(!docs.length)return {allowed:false,reason:"First request and review the complete original bill through this customer's existing CRM workflow."};
 const count=Number.isSafeInteger(brief.bill_review?.reviewed_source_count)?brief.bill_review.reviewed_source_count:0;
 if(count<1)return {allowed:false,reason:"The original bill is recorded, but its figures have not yet been marked checked. Open the original customer record to review and record selected bill fields first."};
 return {allowed:true,reason:"Selected bill fields have an owner-review record. You may prepare an INTERNAL draft using figures and assumptions you have personally checked. This is not a verified quote or approval to send."};
}
export function draftItemFromBrief(brief){
 return {
  id:brief.record.enquiry_id, reference:brief.record.reference, status:brief.record.status,
  stage:brief.assessment_readiness?.opportunity_stage,
  name:brief.customer?.name||"Customer",
  property_name:brief.site?.name||"",
  property_address:brief.site?.address||"",
  property_suburb:brief.site?.suburb_or_town||"",
  property_state:brief.site?.state_or_territory||"",
  postcode:brief.site?.postcode||"",
  bill_documents:Array.isArray(brief.source_documents)?brief.source_documents:[]
 };
}
export function evidenceStages(brief){
 const docs=Array.isArray(brief?.source_documents)?brief.source_documents.length:0;
 const reviewed=Number.isSafeInteger(brief?.bill_review?.reviewed_source_count)?brief.bill_review.reviewed_source_count:0;
 const supplied=brief?.calculator_and_tariff_inputs?.available_in_this_record===true;
 return {
  bill:{recorded:docs>0,text:docs>0?docs+" source file(s) recorded":"No original bill recorded"},
  review:{recorded:reviewed>0,text:reviewed>0?"Selected source fields checked":"Source fields not yet checked"},
  input:{recorded:supplied,text:supplied?"Calculator answers recorded (unverified)":"No calculator answers recorded"}
 };
}
