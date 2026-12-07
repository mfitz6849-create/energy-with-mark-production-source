import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { ASSESSMENT_AI_CONSENT_SCOPE, ASSESSMENT_AI_CONSENT_VERSION } from "../../assessment-ai-handoff.js";
import { canRecordAssessmentPermission, validateAssessmentPermissionInput } from "../../assessment-permission-policy.mjs";

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{
  "cache-control":"private, no-store","x-content-type-options":"nosniff"
}});
type Input={enquiry_id?:unknown;allowed?:unknown;confirmed?:unknown;source?:unknown;evidence_note?:unknown};

export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
  const url=new URL(request.url);
  const owner=isOwnerApplicationHost(url.hostname)?await requireOwner(request,env):null;
  if(!owner)return json({error:"Owner access required."},401);
  if(request.headers.get("origin")!==url.origin)return json({error:"Same-origin owner action required."},403);
  if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
    return json({error:"Use the secure CRM permission form."},415);
  let payload:string;
  try{payload=await request.text()}catch{return json({error:"Could not read the customer permission record."},400)}
  if(new TextEncoder().encode(payload).length>2500)return json({error:"Permission record is too large."},413);
  let input:Input;
  try{input=JSON.parse(payload) as Input}catch{return json({error:"Permission record is not valid."},400)}
  const enquiryId=typeof input.enquiry_id==="string"?input.enquiry_id:"";
  if(!/^[0-9a-f-]{36}$/i.test(enquiryId))return json({error:"Choose a customer enquiry."},400);
  const decision=validateAssessmentPermissionInput(input);
  if(!decision.ok)return json({error:"Record the customer's direct permission or withdrawal, source and your confirmation.",reason:decision.reason},422);
  try{
    const row=await env.DB.prepare(
      "SELECT e.id,e.opportunity_id,e.status,e.identity_review_required,o.stage,p.do_not_contact "+
      "FROM enquiries e JOIN opportunities o ON o.id=e.opportunity_id "+
      "JOIN people p ON p.id=e.person_id WHERE e.id=? LIMIT 1"
    ).bind(enquiryId).first<{
      id:string;opportunity_id:string;status:string;stage:string;identity_review_required:number;do_not_contact:number
    }>();
    if(!row)return json({error:"This customer enquiry was not found."},404);
    if(!canRecordAssessmentPermission(row,decision.allowed))
      return json({error:"New AI sharing permission cannot be recorded for a closed or unverified customer record. No consent was changed."},409);
    const at=new Date().toISOString();
    const details={
      allowed:decision.allowed,
      scope:ASSESSMENT_AI_CONSENT_SCOPE,
      consent_text_version:ASSESSMENT_AI_CONSENT_VERSION,
      recorded_at:at,
      evidence_source:decision.source,
      evidence_note:decision.evidence_note,
      recorded_by_owner:owner.email,
      explicit_customer_permission_attested:decision.allowed,
      direct_permission_not_inferred:true,
      automation_external_send:false,
      customer_contacted:false,
    };
    await env.DB.prepare(
      "INSERT INTO activity_events "+
      "(id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) "+
      "VALUES (?,?,?,'customer_assessment_chatgpt_handoff_permission',?,?,?)"
    ).bind(crypto.randomUUID(),row.id,row.opportunity_id,
      decision.allowed
        ?"Owner recorded explicit customer permission for minimised ChatGPT assessment preparation"
        :"Owner recorded the customer's withdrawal or refusal of ChatGPT assessment sharing",
      JSON.stringify(details),at).run();
    return json({ok:true,allowed:decision.allowed,recorded_at:at,source:decision.source,
      customer_contacted:false,external_transfer:false},201);
  }catch(error){
    console.error("Owner assessment permission recording failed",error instanceof Error?error.message:"unknown");
    return json({error:"Permission could not be saved. No customer message was sent."},503);
  }
};
