// Section 3 owner activation evidence. All results are grounded in saved CRM rows.
// Never count Preview/fictional reports as genuine customer progress.
const activeStatuses=new Set(["queued","sending","accepted_by_lark","sent_confirmed","held","uncertain","cancelled"]);
const closedStatuses=new Set(["closed","closed_not_proceeding","declined","complete"]);
const unresolvedDeliveryStatuses=new Set(["queued","sending","accepted_by_lark","held","uncertain"]);
export function assessmentActivationStage(row){
  const q=String(row?.delivery_status||"");
  const report=String(row?.report_status||"");
  const synthetic=Number(row?.synthetic_report)===1;
  const realReport=Boolean(row?.report_id)&&!synthetic;
  const handoff=Number(row?.handoff_prepared)>0;
  const facts=Number(row?.owner_checked_facts)>0;
  const bills=Number(row?.bill_count)>0;
  const sent=q==="sent_confirmed"&&report==="sent"&&Number(row?.receipt_confirmed)>0&&realReport;
  const planning=Number(row?.follow_up_planned)>0&&sent;
  if(closedStatuses.has(String(row?.enquiry_status||"").trim().toLowerCase())){
    // Keep historic delivery evidence, not a new customer action. Never conceal
    // an unresolved or inconsistent delivery just because the enquiry is closed.
    if(!sent&&realReport&&(unresolvedDeliveryStatuses.has(q)||q==="sent_confirmed"||report==="sent"))
      return {key:"closed_delivery_review",label:"Closed enquiry - delivery evidence requires review",
        next:"Reconcile the existing delivery and receipt only. Do not initiate new customer contact.",rank:6,verifiedSend:false,closed:true};
    return {key:"closed",label:"Closed enquiry - historical record",
      next:"No routine assessment or follow-up is required.",rank:0,verifiedSend:sent,closed:true};
  }
  if(sent){
    return {key:planning?"follow_up_planned":"sent_confirmed",label:planning?
      "Sent confirmed — follow-up review flagged":"Sent confirmed — follow-up needs attention",
      next:planning?"Review whether follow-up is needed and check any customer reply. No appointment is confirmed by this flag.":"Arrange the customer's next discussion; check for replies before contact.",
      rank:planning?8:7,verifiedSend:true};
  }
  if(q==="sent_confirmed"&&realReport)
    return {key:"sent_without_receipt",label:"Sent status requires reconciliation",
      next:"Verify the exact report, receipt and Lark Sent message before counting delivery.",
      rank:6,verifiedSend:false};
  if(activeStatuses.has(q)&&realReport){
    const lines={
      queued:["Approved — waiting for delivery","Monitor the scheduled Lark delivery."],
      sending:["Delivery in progress","Check the delivery status before taking further action."],
      accepted_by_lark:["Lark accepted — Sent not yet confirmed","Wait for exact Sent-folder confirmation. Do not resend."],
      held:["Delivery held","Review the hold reason. Do not resend without checking the existing delivery."],
      uncertain:["Delivery uncertain","Check Lark Sent and CRM history before any resend."],
      cancelled:["Delivery cancelled","Review the reason and decide whether a new assessment is appropriate."]
    };
    const value=lines[q];
    return {key:"delivery_"+q,label:value[0],next:value[1],rank:6,verifiedSend:false};
  }
  if(realReport&&report==="owner_review")
    return {key:"owner_review",label:"PDF returned — awaiting owner review",next:"Open the real PDF, check findings and approve or request changes.",rank:5,verifiedSend:false};
  if(realReport&&report==="approved")
    return {key:"approval_unconfirmed",label:"Report approved — queue not verified",next:"Investigate the saved delivery queue before assuming anything was sent.",rank:6,verifiedSend:false};
  if(realReport&&report==="rejected")
    return {key:"revision",label:"Report needs revision",next:"Prepare a corrected ChatGPT report and matching manifest.",rank:4,verifiedSend:false};
  if(realReport&&report==="sent")
    return {key:"sent_without_receipt",label:"Sent status lacks matching delivery proof",next:"Verify the exact Lark Sent-folder receipt before counting delivery.",rank:6,verifiedSend:false};
  if(handoff)
    return {key:"handoff",label:"ChatGPT brief prepared — PDF not returned",next:"Finish the draft PDF and JSON manifest, then return both to this CRM enquiry.",rank:4,verifiedSend:false};
  if(facts)
    return {key:"facts_reviewed",label:"Energy figures checked — prepare draft",next:"Prepare a privacy-minimised ChatGPT assessment handoff.",rank:3,verifiedSend:false};
  if(bills)
    return {key:"bill_received",label:"Bill received — figures not checked",next:"Review the original electricity bill and verify the key readings.",rank:2,verifiedSend:false};
  return {key:"intake",label:"Enquiry recorded — assessment evidence needed",next:"Complete the first discussion and obtain a bill or usable energy figures if needed.",rank:1,verifiedSend:false};
}
export function summarizeAssessmentActivation(rows, {deliveryAvailable=true}={}){
  const safeRows=Array.isArray(rows)?rows:[];
  const cases=safeRows.slice(0,500).map(row=>{
    const result=assessmentActivationStage(row);
    return {enquiry_id:String(row.enquiry_id||""),reference:String(row.reference||"").slice(0,80),
      ...result,bill_count:Number(row.bill_count)||0,
      facts_checked:Number(row.owner_checked_facts)>0,
      report_returned:Boolean(row.report_id)&&Number(row.synthetic_report)!==1,
      report_id:row.report_id||null};
  });
  const counts={
    enquiries:cases.length,active_enquiries:cases.filter(x=>!x.closed).length,
    closed_enquiries:cases.filter(x=>x.closed).length,
    closed_delivery_reviews:cases.filter(x=>x.key==="closed_delivery_review").length,
    with_bills:cases.filter(x=>x.bill_count>0).length,
    checked:safeRows.filter(x=>Number(x.owner_checked_facts)>0).length,
    handoffs:safeRows.filter(x=>Number(x.handoff_prepared)>0).length,
    returned:safeRows.filter(x=>x.report_id&&Number(x.synthetic_report)!==1).length,
    approved_or_queued:safeRows.filter(x=>x.report_id&&Number(x.synthetic_report)!==1&&
      ["approved","sent"].includes(x.report_status)).length,
    sent_confirmed:cases.filter(x=>x.verifiedSend).length,
    // Legacy alias: counts review flags, not appointments or completed follow-up.
    follow_up_planned:cases.filter(x=>x.key==="follow_up_planned").length,
    follow_up_review_flags:cases.filter(x=>x.key==="follow_up_planned").length
  };
  return {counts,cases,delivery_available:deliveryAvailable,
    warnings:deliveryAvailable?[]:["Assessment delivery tables are unavailable; no delivery can be verified."]};
}
