// Section 3.13: Confirm a durable approval instead of trusting D1 meta.changes.
// Triggers and Cloudflare D1 batch metadata can report more than one change.
// All checks are read-only and made after the atomic approval batch.
export function assessmentApprovalCommitMatches(queue, report, audit, expected) {
  if(!queue||!report||!audit||!expected)return false;
  const {requestId,reportId,enquiryId,reportHash,approvalHash,emlHash,recipient}=expected;
  const legalStates=new Set(["queued","sending","accepted_by_lark","sent_confirmed","held","uncertain"]);
  return Boolean(
    queue.request_id===requestId && queue.enquiry_id===enquiryId &&
    queue.report_sha256===reportHash && queue.approval_sha256===approvalHash &&
    queue.eml_sha256===emlHash && queue.recipient_email===recipient &&
    legalStates.has(queue.status) &&
    report.id===reportId && report.enquiry_id===enquiryId &&
    report.sha256===reportHash && ["approved","sent"].includes(report.status) &&
    audit.id==="assessment-delivery-approved:"+requestId &&
    audit.event_type==="assessment_delivery_approved" &&
    audit.enquiry_id===enquiryId &&
    (()=>{try{
      const d=JSON.parse(audit.details_json||"null");
      return d?.request_id===requestId&&d?.report_id===reportId&&
        d?.report_sha256===reportHash&&d?.approval_sha256===approvalHash&&
        d?.customer_contacted===false;
    }catch{return false}})()
  );
}
export async function commitAssessmentApproval(db,{statements,...expected}) {
  if(!db||!Array.isArray(statements)||statements.length!==3)
    throw new Error("approval_commit_invalid");
  let error=null;
  try{await db.batch(statements)}catch(e){error=e}
  // A 201 response is possible only after the exact queue, report and audit
  // are all visible with matching hashes. No Lark send is initiated here.
  try{
    const [queue,report,audit]=await Promise.all([
      db.prepare("SELECT request_id,enquiry_id,report_sha256,approval_sha256,eml_sha256,recipient_email,status "+
        "FROM assessment_delivery_queue WHERE request_id=? LIMIT 1").bind(expected.requestId).first(),
      db.prepare("SELECT id,enquiry_id,sha256,status "+
        "FROM assessment_reports WHERE id=? LIMIT 1").bind(expected.reportId).first(),
      db.prepare("SELECT id,event_type,enquiry_id,details_json FROM activity_events "+
        "WHERE id=? AND event_type='assessment_delivery_approved' LIMIT 1")
        .bind("assessment-delivery-approved:"+expected.requestId).first()
    ]);
    if(assessmentApprovalCommitMatches(queue,report,audit,expected))
      return {confirmed:true,requestId:expected.requestId};
  }catch(readbackError){
    if(!error)error=readbackError;
  }
  throw error||new Error("approval_queue_not_confirmed");
}
