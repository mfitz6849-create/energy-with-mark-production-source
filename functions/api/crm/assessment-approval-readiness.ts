import { readAssessmentDeliveryMailbox } from "../../assessment-delivery-mailbox.mjs";
import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { assessmentAiSharingDecision } from "../../assessment-ai-handoff.js";
import { latestAssessmentReviewDecision, assessmentEvidenceChangedAfterReport } from "../../assessment-approval-gates.mjs";
import { validateReturnedAssessmentManifest } from "../../assessment-report-quality.mjs";
import { assessmentApprovalReadinessChecks, isFictionalAssessmentReport } from "../../assessment-approval-readiness.mjs";

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{
  "cache-control":"private, no-store","x-content-type-options":"nosniff"
}});
const digest=async (data:Uint8Array)=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",data))]
  .map(v=>v.toString(16).padStart(2,"0")).join("");
const reportIdValid=(v:string|null)=>typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v);
type ReportRow = {
  id:string;enquiry_id:string;handoff_id:string;handoff_sha256:string;sha256:string;byte_size:number;
  file_bytes:Uint8Array|number[];manifest_json:string;status:string;created_at:string;
  enquiry_status:string;opportunity_stage:string;contact_consent:number;contact_preference:string;
  email:string;do_not_contact:number
};
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
  const url=new URL(request.url);
  if(!isOwnerApplicationHost(url.hostname)||!await requireOwner(request,env))
    return json({error:"Owner access required."},401);
  const id=url.searchParams.get("report_id");
  if(!reportIdValid(id))return json({error:"Choose an assessment report."},400);
  try{
    const row=await env.DB.prepare(
      "SELECT r.id,r.enquiry_id,r.handoff_id,r.handoff_sha256,r.sha256,r.byte_size,r.file_bytes,r.manifest_json,r.status,r.created_at,"+
      "e.status AS enquiry_status,o.stage AS opportunity_stage,e.contact_consent,e.contact_preference,e.email,p.do_not_contact "+
      "FROM assessment_reports r JOIN enquiries e ON e.id=r.enquiry_id "+
      "JOIN opportunities o ON o.id=r.opportunity_id JOIN people p ON p.id=e.person_id "+
      "WHERE r.id=? LIMIT 1"
    ).bind(id).first<ReportRow>();
    if(!row)return json({error:"Assessment report was not found."},404);
    let manifest:Record<string,any>|null=null;
    try{const parsed=JSON.parse(row.manifest_json);if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))manifest=parsed;}catch{}
    const manifestValid=Boolean(manifest && validateReturnedAssessmentManifest(manifest).ok &&
      manifest.handoff_id===row.handoff_id && manifest.handoff_sha256===row.handoff_sha256 &&
      manifest.report_sha256===row.sha256);
    const bytes=row.file_bytes instanceof Uint8Array?row.file_bytes:new Uint8Array(row.file_bytes||[]);
    const pdfIntegrity=bytes.length===Number(row.byte_size) && bytes.length>0 &&
      bytes.length<=700000 && await digest(bytes)===row.sha256;
    const recentReviews=await env.DB.prepare(
      "SELECT id,event_type,details_json,occurred_at FROM activity_events WHERE enquiry_id=? "+
      "AND event_type='assessment_report_owner_review_decision' ORDER BY occurred_at DESC,id DESC LIMIT 300"
    ).bind(row.enquiry_id).all();
    const decision=latestAssessmentReviewDecision(recentReviews.results??[],row.id,row.sha256);
    const lastPermission=await env.DB.prepare(
      "SELECT details_json FROM activity_events WHERE enquiry_id=? "+
      "AND event_type='customer_assessment_chatgpt_handoff_permission' "+
      "ORDER BY occurred_at DESC,id DESC LIMIT 1"
    ).bind(row.enquiry_id).first<{details_json:string|null}>();
    const sharingAllowed=assessmentAiSharingDecision(lastPermission?.details_json).allowed;
    const evidenceChanged=await assessmentEvidenceChangedAfterReport(env.DB,row.enquiry_id,row.created_at);
    const reply=await env.DB.prepare(
      "SELECT 1 AS found FROM lark_mail_messages "+
      "WHERE enquiry_id=? AND folder_id='INBOX' AND received_at>? LIMIT 1"
    ).bind(row.enquiry_id,row.created_at).first();
    const mailbox=await readAssessmentDeliveryMailbox(env);
    const readiness=assessmentApprovalReadinessChecks(row,{
      mailboxReady:mailbox.ready,
      customerRefused:!sharingAllowed,reviewDecision:decision,
      evidenceChanged,customerReplied:Boolean(reply),
      pdfIntegrity,manifestValid,fictional:isFictionalAssessmentReport(manifest)
    });
    // A passing readiness check is not approval. The POST independently verifies all conditions again.
    return json({...readiness,status:"preflight_only",mailbox_check:mailbox.ready?"send_scope_recorded":mailbox.reason,customer_contacted:false,approval_queued:false},200);
  }catch(error){
    console.error("Assessment approval readiness unavailable",error instanceof Error?error.message:"unknown");
    return json({ready:false,reasons:["Could not verify all delivery requirements. No email can be approved until the check succeeds."],
      status:"check_unavailable",customer_contacted:false,approval_queued:false},503);
  }
};
