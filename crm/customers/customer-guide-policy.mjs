// Customer-first guidance from already owner-protected enquiry and assessment readbacks.
// No provider action, speculative savings, legal contact clearance or CRM write is implied.
const CLOSED = new Set(["closed","closed_not_proceeding","declined","complete"]);
const SOURCE_STAGES = Object.freeze({
  intake: "Enquiry received — assess the customer's needs",
  bill_received: "Bill received — figures still need checking",
  facts_reviewed: "Bill figures checked — prepare an assessment",
  handoff: "Assessment drafting brief prepared",
  owner_review: "Assessment PDF awaiting your review",
  revision: "Assessment needs changes",
  approval_unconfirmed: "Approved report — delivery not verified",
  delivery_queued: "Report approved — delivery queued",
  delivery_sending: "Report delivery in progress",
  delivery_accepted_by_lark: "Lark accepted the delivery — Sent not confirmed",
  delivery_held: "Assessment delivery held",
  delivery_uncertain: "Assessment delivery uncertain",
  delivery_cancelled: "Delivery cancelled",
  sent_without_receipt: "Sent status lacks matching delivery proof",
  sent_confirmed: "Assessment delivery confirmed",
  follow_up_planned: "Assessment sent — follow-up planned",
  intake_unknown: "Assessment evidence unavailable"
});
export function melbourneDue(value) {
 const raw=String(value||"").trim();
 if(!raw)return null;
 const formatted=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)?raw.replace(" ","T")+"Z":raw;
 const ms=Date.parse(formatted);
 return Number.isFinite(ms)?ms:null;
}
function text(value,fallback="Not recorded") {
 const v=String(value??"").trim();
 return v||fallback;
}
const questionsFor=(type)=>{
 const common=[
  "What matters most: a lower bill, more predictable energy costs, backup power, or something else?",
  "When is electricity used most heavily during a normal day and across the year?",
  "What needs to happen next, and when would the customer prefer to discuss it?"
 ];
 const other={
  business:["What are the usual trading or production hours, including refrigeration or machinery after hours?","Who makes the purchase decision, and who owns or controls the property?"],
  farm:["How do pumping, refrigeration and seasonal demand change throughout the year?","Which supply points, sheds, homes and meters are involved?"],
  club:["Does the club need committee approval, property-owner permission or a grant decision?","Which activities use electricity in the day and in the evening?"],
  home:["How much electricity is used during the day compared with evenings?","Are there planned EVs, electric hot water, heating or cooling changes?"],
  apartment:["Does the owner control the roof, or are strata and shared meters involved?","Is the electricity bill for one unit or shared facilities?"],
  multi_site:["Which site and electricity meter does each bill relate to?","Who can authorise work at each property?"],
  other:["Who owns or controls the property and electricity account?","Are there unusual loads, hours or approval requirements?"]
 };
 return [...(other[type]||other.other),...common];
};
function questionPlan(row) {
 const siteTypes=Array.isArray(row.properties)?row.properties.map(x=>String(x?.property_type||"")):[];
 const type=(siteTypes.length>1||row.property_type==="multi_site")?"multi_site":String(row.property_type||siteTypes[0]||"other");
 return questionsFor(type);
}
const advice={
 hold_contact:{
  title:"Keep this customer on a contact hold",
  reason:"The saved record has a do-not-contact instruction. Do not override it from the guided screen.",
  steps:["Open the original record and read the reason for the restriction.","Review any outstanding internal obligations without emailing, calling or texting the customer.","Only record a new customer-directed preference if supported by genuine permission and the existing guarded workflow.","Escalate any safety, complaint or legal issue to the appropriate responsible party."],
  finish:"Any internal review is documented. No customer contact occurs while the saved restriction applies."
 },
 identity:{
  title:"Check the customer's identity before proceeding",
  reason:"The enquiry has a recorded identity review requirement. The system should not guess the correct recipient or property.",
  steps:["Open the original enquiry and compare its saved person, property and contact details.","Check mismatched or incomplete information against the actual source.","Use the existing identity review process and record what was verified.","Only proceed to the customer's agreed next step once the restriction is genuinely resolved."],
  finish:"The verified identity decision and evidence are recorded in the original CRM. No unauthorised contact is made."
 },
 closed:{
  title:"Review the completed or closed customer history",
  reason:"This case is recorded as closed. It is not an active sale or an invitation to restart marketing.",
  steps:["Open the historical timeline and identify the recorded close reason.","Review any existing non-promotional service obligations.","Do not reopen or contact the person without the necessary customer authority.","Leave the record unchanged unless an independently verified correction is needed."],
  finish:"The historical outcome remains accurately recorded and contact restrictions remain effective."
 },
 saved:{
  title:"Complete the customer's saved next action",
  reason:"The existing customer record contains a next action. Check the actual commitment before changing the plan.",
  steps:["Read the customer's latest conversation, saved next action and agreed deadline.","Confirm the correct contact preference, relevant source information and any restrictions.","Carry out the existing authorised task, or record precisely why it must be delayed.","Record what really happened and save the next agreed action and due date in the original record."],
  finish:"The genuine outcome is recorded and the next commitment is saved; a customer message counts as sent only with provider evidence."
 },
 assessment:{
  title:"Move the energy assessment to its next verified stage",
  reason:"An assessment milestone is recorded. A draft, approval or queued send must never be mistaken for a real customer delivery.",
  steps:["Open the assessment evidence attached to this exact customer and property.","Follow the recorded assessment next step; check the original bill, assumptions, report and permission appropriate to that stage.","Request owner review or correct the exact PDF as needed. Do not send a synthetic or rejected report.","Only count delivery when the exact report has a matching genuine Lark Sent-folder receipt, then plan the correct follow-up."],
  finish:"The actual assessment stage is recorded with the correct document/version. Delivery is claimed only with matching provider evidence."
 },
 bill:{
  title:"Review the electricity bill and prepare the assessment",
  reason:"A bill file has been received, but its contents and tariff figures are not automatically verified.",
  steps:["Open every original bill page and check that it belongs to this person and property.","Confirm dates, tariff, supply charges, usage, demand charges and solar exports where applicable.","Record only the figures verified against the bill, and note missing facts.","Use the existing assessment handoff when permitted and return the report for owner review, not automatic sending."],
  finish:"The source figures and unresolved assumptions are saved accurately; report approval and delivery remain separate."
 },
 intake:{
  title:"Prepare the first customer conversation",
  reason:"The enquiry is recorded, but the system cannot yet confirm complete energy evidence or a delivered assessment.",
  steps:["Read the enquiry and understand the customer's stated goal.","Check the identity, contact restrictions and preferred channel before arranging a discussion.","Ask the prepared questions for the property type and request complete electricity bills where appropriate.","Record the genuine discussion and agree a specific next step and deadline in the original CRM."],
  finish:"The conversation or intake review is recorded, with any missing electricity information and the next customer action clearly saved."
 }
};
export function customerGuide(row,assessment=null,assessmentSourceAvailable=false,now=new Date()) {
 if(!row||typeof row.id!=="string"||!row.id)return null;
 const status=String(row.status||"").toLowerCase(),stage=String(row.stage||"").toLowerCase();
 const closed=CLOSED.has(status)||CLOSED.has(stage);
 const hold=Number(row.do_not_contact)===1;
 const identity=Number(row.identity_review_required)===1;
 const bills=Array.isArray(row.bill_documents)?row.bill_documents.length:0;
 const saved=!!String(row.next_action||"").trim();
 const dueMs=melbourneDue(row.next_action_at);
 const assessmentExists=assessmentSourceAvailable&&!!assessment;
 const assessmentKey=assessmentExists?String(assessment.key||"intake_unknown"):"intake_unknown";
 const assessmentHasWork=assessmentExists&&!["intake","intake_unknown","follow_up_planned"].includes(assessmentKey);
 const mode=hold?"hold_contact":identity?"identity":closed?"closed":saved?"saved":assessmentHasWork?"assessment":bills?"bill":"intake";
 const copy=advice[mode];
 const due=dueMs===null?"No agreed deadline is saved. Confirm one with the customer before scheduling.":
   new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}).format(new Date(dueMs))+" Melbourne time — saved customer action deadline.";
 const overdue=dueMs!==null&&dueMs<now.getTime()&&!closed;
 const sites=Array.isArray(row.properties)?row.properties:[];
 const labelProperty=(x)=>[x?.property_name,x?.property_address,x?.property_suburb,x?.property_state].filter(Boolean).map(String).join(", ");
 const siteSummary=sites.length>1?sites.slice(0,6).map(labelProperty).filter(Boolean).join("; "):
  [row.property_name,row.property_address,row.property_suburb,row.property_state].filter(Boolean).map(String).join(", ");
 const lastActivity=Array.isArray(row.activity)?row.activity.slice(0,5).map(x=>({
  type:text(x.event_type,"Saved activity"),summary:text(x.summary,"No detail"),
  occurred_at:melbourneDue(x.occurred_at)
 })): [];
 const action={
  who:mode==="hold_contact"||mode==="identity"?"You, with the Customer Service specialist for internal review":"You, assisted by the Customer Service and Energy Assessment specialists",
  what:saved&&!hold&&!identity&&!closed?text(row.next_action):copy.title,
  where:"This customer's existing record in Energy With Mark. The guide below links to the original forms and files.",
  when:mode==="closed"?"No new customer work is authorised from this closed record.":due,
  why:copy.reason,
  how:[...copy.steps],
  questions:hold||identity||closed?["Which documented source supports the current restriction?","Does a genuine permitted internal action remain outstanding?"]:questionPlan(row),
  finished_when:copy.finish
 };
 const progress=assessmentExists?(SOURCE_STAGES[assessmentKey]||text(assessment.label,"Assessment status needs review")):
  "Assessment status not independently checked in this view";
 const progressDetails=assessmentExists?text(assessment.next,"Check the actual assessment source before claiming progress."):"Assessment records are unavailable or outside the checked range. Do not assume no assessment exists.";
 const contactFlag=hold?"Do not contact":identity?"Identity check required":closed?"Closed record":"Check saved contact preference";
 return {
  id:row.id,opportunity_id:typeof row.opportunity_id==="string"?row.opportunity_id:null,name:text(row.name,"Customer"),reference:text(row.reference,"Enquiry"),
  status:closed?"Closed":hold?"Contact hold":identity?"Identity review":overdue?"Saved action overdue":"Active enquiry",
  issue:mode,contact_flag:contactFlag,contact_preference:({email:"Email",sms:"Text message",phone:"Phone call"})[row.contact_preference]||"Not confirmed",
  property:siteSummary||"Property information needs checking",
  interest:text(row.interest,"Interest not recorded"),
  bill_count:bills,progress,progress_details:progressDetails,progress_verified:assessmentExists,
  assessment_key:assessmentKey,assessment_sent_confirmed:assessmentExists&&assessment.verifiedSend===true,
  assessment_facts_checked:assessmentExists&&assessment.facts_checked===true,
  assessment_report_returned:assessmentExists&&assessment.report_returned===true,
  customer_stage:text(row.stage,"Not recorded").replaceAll("_"," "),
  saved_action:saved?text(row.next_action):null,
  due_ms:dueMs,overdue,recorded_events:lastActivity,
  email:text(row.email,"Not recorded"),phone:text(row.phone,"Not recorded"),
  action,closed,hold,identity,
  original_href:"/crm/?focus_enquiry="+encodeURIComponent(row.id)+"#crm-enquiry-"+encodeURIComponent(row.id),
  proposal_href:"/crm/proposals/?enquiry="+encodeURIComponent(row.id),
  communications_href:"/crm/communications/",
  evidence_notice:"The brief uses saved owner-only information. It does not send messages, book appointments, clear restrictions, approve reports or verify OpenSolar outcomes."
 };
}
export function customerListOrder(items,now=new Date()) {
 return [...(Array.isArray(items)?items:[])].sort((a,b)=>{
  const priority=x=>x.hold||x.identity?0:x.overdue?1:x.closed?4:x.saved_action?2:3;
  const d=priority(a)-priority(b);
  if(d)return d;
  const da=a.due_ms??Infinity,db=b.due_ms??Infinity;
  return da-db||a.name.localeCompare(b.name,"en-AU");
 });
}
