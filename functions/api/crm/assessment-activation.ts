import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { summarizeAssessmentActivation } from "../../assessment-activation-policy.mjs";

// Read-only operational evidence for owner. No personal names, emails or bill values.
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{
  "cache-control":"private, no-store","x-content-type-options":"nosniff"
}});
const MAX_CASES=200;
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
  const host=new URL(request.url).hostname;
  if(!isOwnerApplicationHost(host)||!await requireOwner(request,env))
    return json({error:"Owner access required."},401);
  try{
    const available=await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN "+
      "('enquiries','bill_documents','activity_events','assessment_reports',"+
      "'assessment_delivery_queue','assessment_delivery_receipts')"
    ).all<{name:string}>();
    const names=new Set((available.results??[]).map(x=>x.name));
    for(const name of ["enquiries","bill_documents","activity_events","assessment_reports"]){
      if(!names.has(name))return json({error:"Required CRM assessment tables are unavailable."},503);
    }
    const queueAvailable=names.has("assessment_delivery_queue");
    const receiptAvailable=names.has("assessment_delivery_receipts");
    const deliveryAvailable=queueAvailable&&receiptAvailable;
    const deliveryJoin=queueAvailable
      ? "LEFT JOIN assessment_delivery_queue q ON q.request_id=("+
        "SELECT qq.request_id FROM assessment_delivery_queue qq "+
        "WHERE qq.enquiry_id=e.id AND qq.report_sha256=r.sha256 "+
        "ORDER BY qq.approved_at DESC,qq.request_id DESC LIMIT 1) "
      : "";
    const deliveryFields=queueAvailable
      ? "q.status AS delivery_status,"
      : "NULL AS delivery_status,";
    const receiptField=deliveryAvailable
      ? "CASE WHEN EXISTS(SELECT 1 FROM assessment_delivery_receipts dr "+
        "WHERE dr.request_id=q.request_id AND dr.status='sent_confirmed' "+
        "AND dr.report_sha256=q.report_sha256 AND dr.provider_message_id=q.provider_message_id "+
        "AND dr.recipient_email=q.recipient_email) THEN 1 ELSE 0 END AS receipt_confirmed,"
      : "0 AS receipt_confirmed,";
    const planningField=queueAvailable
      ? "(SELECT COUNT(*) FROM activity_events a WHERE a.enquiry_id=e.id "+
        "AND a.event_type='assessment_follow_up_planning_required' "+
        "AND json_valid(a.details_json) AND json_extract(a.details_json,'$.request_id')=q.request_id) "+
        "AS follow_up_planned "
      : "0 AS follow_up_planned ";
    const sql="SELECT e.id AS enquiry_id,e.reference,e.status AS enquiry_status,"+
      "(SELECT COUNT(*) FROM bill_documents d WHERE d.enquiry_id=e.id) AS bill_count,"+
      "(SELECT COUNT(*) FROM activity_events a WHERE a.enquiry_id=e.id "+
      "AND a.event_type='owner_bill_source_facts_reviewed') AS owner_checked_facts,"+
      "(SELECT COUNT(*) FROM activity_events a WHERE a.enquiry_id=e.id "+
      "AND a.event_type='assessment_chatgpt_handoff_prepared') AS handoff_prepared,"+
      "r.id AS report_id,r.status AS report_status,"+
      "CASE WHEN r.filename LIKE 'ewm-SYNTHETIC%' OR ("+
      "json_valid(r.manifest_json) AND (json_extract(r.manifest_json,'$.synthetic_test_marker') IS NOT NULL "+
      "OR json_extract(r.manifest_json,'$.artifact_origin')='simulated_internal_fixture_not_ai_return')) "+
      "THEN 1 ELSE 0 END AS synthetic_report,"+
      deliveryFields+receiptField+planningField+
      "FROM enquiries e LEFT JOIN assessment_reports r ON r.id=("+
      "SELECT rr.id FROM assessment_reports rr WHERE rr.enquiry_id=e.id "+
      "ORDER BY rr.created_at DESC,rr.id DESC LIMIT 1) "+deliveryJoin+
      "WHERE COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%' ORDER BY e.created_at DESC,e.id DESC LIMIT "+MAX_CASES;
    const [result,total]=await Promise.all([
      env.DB.prepare(sql).all(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM enquiries WHERE COALESCE(reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(name,'') NOT LIKE 'EWM-AUDIT-TEST-%'").first<{count:number}>()
    ]);
    const summary=summarizeAssessmentActivation(result.results??[],{
      deliveryAvailable
    });
    return json({
      ...summary,observed_at:new Date().toISOString(),source:"production_database_read_only",
      scope:"latest_"+MAX_CASES+"_real_customer_enquiries",
      source_enquiries:Number(total?.count??0),truncated:Number(total?.count??0)>MAX_CASES,
      messages_sent_by_check:0,technical_validation_performed:false
    });
  }catch(error){
    console.error("Assessment activation evidence read failed",error instanceof Error?error.message:"unknown");
    return json({error:"Assessment progress could not be checked. No customer records were changed."},503);
  }
};
