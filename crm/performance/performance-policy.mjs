// Evidence-aware presentation and recommendations: no provider operations or writes.
const integer=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&Number.isInteger(n)?n:null;
const metric=(label,n,source,capped=false)=>({label,value:integer(n),source,capped:!!capped});
const count=(n,capped)=>n===null?"Not verified":(capped?"At least ":"")+n.toLocaleString("en-AU");
const localDate=v=>{
 const n=Date.parse(String(v||""));
 return Number.isFinite(n)?new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}).format(new Date(n))+" Melbourne":"Not verified";
};
const action=(id,title,why,where,how,finished,priority)=>({
 id,title,who:"You, supported by your AI Business Manager and the responsible specialist",what:title,where,
 when:"Next appropriate work period after urgent customer commitments. No appointment has been booked.",
 why,how,finished,priority
});
export function businessPerformanceView(performance,today,assessment){
 const ok=performance?.source==="owner_authenticated_production_D1_read_only"&&
  Array.isArray(performance.weekly_enquiries)&&performance.weekly_enquiries.length===4&&!!performance.totals&&!!performance.pipeline;
 const todayOK=!!today&&!!today.overdue_actions&&!!today.proposals_without_recorded_acceptance;
 const assessmentOK=!!assessment&&!!assessment.counts&&assessment.ok!==false;
 const issues=[];
 if(!ok)issues.push("Sales and commission reporting could not be checked. Unavailable does not mean zero.");
 if(!todayOK)issues.push("Today's customer and proposal decisions could not be checked.");
 if(!assessmentOK)issues.push("Assessment milestones could not be checked.");
 const weekly=ok?performance.weekly_enquiries.map((x,i)=>({
   label:["Weeks 4–3 ago","Weeks 3–2 ago","Previous 7 days","Latest 7 days"][i],count:integer(x.count),start:x.start,end:x.end
  })):[];
 if(ok&&weekly.some(x=>x.count===null))issues.push("Some enquiry period counts are unavailable.");
 const recent=weekly.length===4&&weekly.every(x=>x.count!==null)?weekly.reduce((sum,x)=>sum+x.count,0):null;
 const revenue=ok&&performance.commission?.available===true&&!performance.commission.truncated?performance.commission:null;
 if(ok&&!revenue)issues.push("Commission records could not be fully checked. No income total is shown.");
 if(assessmentOK&&assessment.truncated)issues.push("Assessment milestones are limited to the latest 200 enquiries.");
 if(todayOK&&today.overdue_actions.capped)issues.push("The overdue list is limited to 50 items. Its count is a minimum.");
 if(todayOK&&today.proposals_without_recorded_acceptance.capped)issues.push("The proposals-awaiting-decision list is limited to 50 items.");
 const pending=todayOK?integer(today.proposals_without_recorded_acceptance.count):null;
 const overdue=todayOK?integer(today.overdue_actions.count):null;
 const sent=assessmentOK&&assessment.delivery_available===true?integer(assessment.counts.sent_confirmed):null;
 const cards=[
  metric("New enquiries · last 28 days",recent,"Four complete 7-day Melbourne calendar windows"),
  metric("Active sales opportunities",ok?performance.totals.active_opportunities:null,"Distinct active opportunity records"),
  metric("Proposals awaiting a decision",pending,"Today's list of sent proposals without acceptance",today?.proposals_without_recorded_acceptance?.capped),
  metric("Assessments with confirmed sending",sent,"Latest 200: exact Lark Sent receipts",assessment?.truncated)
 ];
 const pipeline=ok?[
  metric("Proposal versions sent",performance.pipeline.proposal_versions_sent,"All-time exact-version Sent confirmations"),
  metric("Proposal versions accepted",performance.pipeline.proposal_versions_accepted,"All-time owner-recorded customer acceptance"),
  metric("Versions installed",performance.pipeline.proposal_versions_installation_completed,"All-time owner-recorded completed installation")
 ]:[];
 const recommendations=[];
 if(overdue!==null&&overdue>0)recommendations.push(action("overdue","Review overdue customer commitments",
  count(overdue,today.overdue_actions.capped)+" saved customer actions are overdue. Confirm urgency and contact permission before responding.",
  "/crm/customers/",["Open Customers and select an overdue saved action.","Read the last customer promise, replies and contact restrictions.","Complete only the permitted action or save a justified rescheduled commitment.","Record the real outcome and any verified Sent message."],
  "Each reviewed commitment has an evidence-backed outcome or reschedule.",0));
 if(pending!==null&&pending>0)recommendations.push(action("proposals","Review proposals awaiting a customer decision",
  count(pending,today.proposals_without_recorded_acceptance.capped)+" sent proposal version(s) have no matching recorded acceptance. Silence is not acceptance.",
  "/crm/proposals/",["Open the exact customer and OpenSolar proposal version.","Check verified Sent evidence and customer replies or agreed reminder.","Prepare an appropriate discussion, explanation or respectful hold.","Record only the real customer decision and next agreed action."],
  "The genuine customer response or agreed follow-up is recorded.",1));
 if(assessmentOK&&integer(assessment.counts.returned)>0&&sent!==null&&assessment.counts.returned>sent)
 recommendations.push(action("assessments","Check the outcomes of returned assessment PDFs",
  "Some returned reports lack a confirmed Sent milestone in the checked records. This is a review signal, not proof of non-delivery.",
  "/crm/customers/",["Open the actual customer and returned report.","Check source bill, assumptions and the correct customer.","Check existing owner approval and the exact Lark Sent evidence.","Record the verified outcome; never resend blindly."],
  "The original assessment stage is backed by matching evidence.",2));
 if(ok&&integer(performance.pipeline.proposal_versions_installation_completed)>0&&revenue&&revenue.reconciled_versions===0)
 recommendations.push(action("finance","Reconcile commission with Class A",
  "An installation completion exists but no commission reconciliation record is present. Installation alone is not payment.",
  "/crm/proposals/",["Open the exact accepted project and installation outcome.","Obtain Class A customer-payment and commission evidence.","Record expected, due or actually received status only when supported.","Do not infer payment from a completed installation."],
  "The correct owner-recorded commission state is saved with its actual source.",3));
 if(revenue&&revenue.received_versions>0)recommendations.push(action("payment","Check recorded commission receipts",
  String(revenue.received_versions)+" commission version(s) are marked received in CRM, but no bank records were checked by this dashboard.",
  "/crm/proposals/",["Review original commission entry for each project.","Match the actual bank receipt and Class A remittance to its amount.","Correct unsupported statuses through the existing guarded process.","Keep pending or expected income separate from received payment."],
  "Each money-received claim is supported by actual payment evidence.",4));
 if(!recommendations.length)recommendations.push(action("review","Choose one evidence-backed business improvement",
  ok?"The available figures alone do not justify a specific commercial intervention. Review genuine customer needs before changing strategy.":"Reliable performance information could not be confirmed.",
  "/crm/customers/",["Review real customer and enquiry commitments.","Check source evidence for an open assessment or proposal.","Identify one customer-relevant improvement or genuine follow-up.","Record the outcome before treating the action as successful."],
  "One source-supported next action is agreed and recorded.",5));
 let trend=null;
 if(weekly.length===4&&weekly[2].count!==null&&weekly[3].count!==null){
  const previous=weekly[2].count,current=weekly[3].count;
  trend=previous===0?"The earlier seven days recorded no enquiries; a percentage growth claim would be misleading.":
   current===previous?"Recorded enquiry numbers are unchanged in the last two seven-day periods.":
   current>previous?"More enquiries were recorded in the latest seven days. Check lead quality before claiming growth.":
   "Fewer enquiries were recorded in the latest seven days. Review genuine sources before assigning a cause.";
 }
 return {verified:ok,todayVerified:!!todayOK,assessmentVerified:!!assessmentOK,
  observed_at:ok?localDate(performance.observed_at):"Not verified",cards,pipeline,weekly,revenue,
  revenue_status:!ok?"Unavailable":!revenue?"Commission source incomplete or unavailable":revenue.reconciled_versions===0?"No commission reconciliation entry recorded":"Owner-recorded commission statuses; bank deposits not independently checked",
  recommendations:recommendations.sort((a,b)=>a.priority-b.priority),trend,issues,
  trust_note:"This report uses saved CRM records. It does not independently verify customers, installation, commission deposits, or true sales conversion, and it changes no records."
 };
}
