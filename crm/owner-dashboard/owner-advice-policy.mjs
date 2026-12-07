// Owner-facing advice derives solely from owner-authenticated CRM readbacks.
// Pure policy: no network, persistence, customer sends, calendar writes or AI claims.
const GUIDANCE = Object.freeze({
  customers: {
    who:"You, assisted by Customer Service",
    why:"A saved customer commitment or a new enquiry needs your attention. The original record is the source of truth.",
    how:["Open the original customer record and read the latest contact notes and preferences.","Check the agreed action and deadline before contacting anyone.","Use the existing conversation and follow-up controls, recording only what actually happened.","Save the outcome and the next agreed action; do not mark a message sent without provider evidence."]
  },
  assessments: {
    who:"You, supported by the Energy Assessment specialist",
    why:"The CRM has recorded an assessment-stage item that needs checking or progress.",
    how:["Open the customer record and the original energy bill or assessment evidence.","Check the meter, tariff, usage, all bill pages and any unresolved source figures.","Prepare or review the correct assessment stage using the existing guided customer workflow.","Approve an exact genuine report only after review; confirm the matching Lark Sent receipt before treating delivery as complete."]
  },
  mail: {
    who:"You, supported by Customer Service",
    why:"An inbound message has not been linked to a confirmed customer record.",
    how:["Open Communications and check the actual message and sender.","Identify the correct customer without guessing; check any opt-out or safety issue.","Prepare a reply or follow-up as necessary and review before sending.","Record the provider-confirmed outcome in the original customer record."]
  },
  proposals: {
    who:"You, with Proposals & Installation and Class A where required",
    why:"A recorded proposal needs a verified decision or next action, not an assumed sale.",
    how:["Open the proposal and confirm the matching customer, property, OpenSolar project and version.","Check the actual recorded send, acceptance and customer communication.","Use the existing proposal follow-up workflow or ask Class A to verify any installation detail.","Record the exact outcome and agree the next step. Never assume customer acceptance."]
  },
  finance: {
    who:"You, with Finance & Performance and Class A",
    why:"An installation or payment milestone requires reconciliation; it is not proof of commission received.",
    how:["Open the linked project milestones and review the original Class A evidence.","Check installation completion, relevant agreement and final customer payment status.","Record commission as expected, due or actually received only when supported by appropriate evidence.","Save the next follow-up and leave unknown amounts as unverified."]
  },
  social: {
    who:"You, with Marketing & Creative",
    why:"A creative batch or publishing result requires an exact owner decision or provider verification.",
    how:["Open the Social workspace and view the exact content and media versions.","Check factual claims, source dates, rights, platform layout and customer-facing wording.","Approve only the precise version you intend to publish or return it for revisions.","Do not count publication until a provider or public-post receipt is verified."]
  },
  prospects: {
    who:"You, with Sales & Growth",
    why:"Research exists but lawful contact eligibility needs independent evidence.",
    how:["Open the prospect and confirm a distinct, relevant operating business.","Review the actual source, date, role relevance, consent basis and any no-solicitation request.","Prepare a tailored unsent draft only after the research is accurate.","Keep outreach on hold until every applicable contact and suppression rule has passed."]
  },
  knowledge: {
    who:"You, with Knowledge & Research",
    why:"A historical item or creative source is held pending verification.",
    how:["Open the Knowledge & Media Library and inspect the exact source.","Check rights, dates, factual accuracy and applicability to Australian customers.","Mark unsupported or outdated statements for correction; do not assume historical facts remain current.","Submit the corrected material through its existing owner-review process."]
  },
  website: {
    who:"Website & AI Search Visibility, with your approval for customer-facing claims",
    why:"Recorded website activity calls for a review of customer acquisition. Anonymous events are not verified leads.",
    how:["Open the public website and check the full customer journey for relevant property types.","Compare only recorded event counts and verified search data; avoid invented visitor or search figures.","Prepare a specific correction with supporting evidence and a clear customer benefit.","Verify the actual released page and real enquiry results before reporting an improvement."]
  },
  integrations: {
    who:"System Steward & Compliance; you only if account permission is needed",
    why:"An integration's recorded permissions, freshness or connection need attention.",
    how:["Open the relevant service screen and read the plain-language issue.","Let System Steward check the recorded connection and available provider evidence.","If the provider genuinely needs your login or permission, follow only its verified connection page.","Confirm a real readback before marking the service working; do not bypass security."]
  },
  diagnostics: {
    who:"System Steward & Compliance",
    why:"A required information source could not be read. Missing data is not zero work.",
    how:["Review the indicated source failure in System Management.","Check the existing production connection, access and record shape without altering customer data.","Record the finding and a tested correction, escalating only a necessary owner permission.","Re-check the actual source before declaring it healthy."]
  }
});
// More precise steps for the seven assessment stages and key owner decisions.
const STAGE_GUIDANCE=Object.freeze({
 owner_source_bill_review:{why:"A bill is recorded, but the original figures must be checked before any recommendation.",how:["Open every page of the original bill in the linked customer record.","Compare the tariff, supply charge, metered usage, bill period and meter details with the draft figures.","Flag missing or inconsistent information and ask the customer only for necessary clarification.","Save the values you personally verified; the Energy Assessment specialist can then prepare the draft."]},
 owner_draft_review:{why:"The source figures have been checked and the next step is an evidence-based draft, not customer delivery.",how:["Open the verified bill facts and the recorded customer goals.","Check that tariff, solar usage and battery assumptions are clearly explained.","Use the existing privacy-minimised ChatGPT handoff; do not copy identifying or unapproved customer details.","Return the draft report for your review before any sending."]},
 owner_returned_report_review:{why:"A ChatGPT handoff is prepared but the finished genuine report must be returned.",how:["Open the saved source-fact brief and review what was provided for drafting.","Complete the report and its matching return manifest in ChatGPT without inventing bill figures or savings.","Return the exact PDF and manifest through the existing assessment screen.","Check that the report appears for owner review; do not treat a handoff as delivered."]},
 owner_pdf_and_send_approval:{why:"A returned PDF awaits your decision. A draft is not an approved or sent assessment.",how:["Open the exact returned PDF and source electricity bill.","Check the customer, correct property, savings, costs, equipment assumptions and any rebate conditions.","Approve the exact version only if correct; otherwise reject with clear revision instructions.","Confirm the recipient and existing contact permission; use the original guarded delivery workflow and wait for Lark Sent confirmation."]},
 synthetic_report_not_deliverable:{why:"The attached document is marked as a test; it cannot be counted or sent as a customer assessment.",how:["Open the original enquiry and identify the test-labelled document.","Do not approve it, send it or use its figures as a real customer outcome.","Locate the genuine bill and approved source values, if any.","Prepare a new genuine report through the existing guarded workflow or leave the item on hold."]},
 owner_revised_report_review:{why:"The prior draft was rejected. Only a corrected version can be considered for approval.",how:["Read the owner's recorded rejection and requested corrections.","Open the exact source bill, source-fact review and rejected report.","Prepare a corrected PDF and matching manifest addressing each issue.","Return the revised file for a new owner check. Never reuse rejected delivery authority."]},
 provider_delivery_confirmation:{why:"An approval alone is not proof that the customer received the report.",how:["Open the exact approved assessment and its delivery queue.","Check whether the existing system has recorded a Lark send request or a hold.","Match the exact provider message ID, recipient and report version to the Lark Sent-folder confirmation.","If delivery is uncertain, investigate instead of resending blindly; then plan the appropriate owner-reviewed follow-up."]},
 marketing_lawful_basis_check:{why:"Public contact details are not blanket permission for marketing.",how:["Open the original source, check date, business identity and directly relevant recipient role.","Document a specific lawful contact basis and look for a no-solicitation notice.","Check suppression and unsubscribe requirements, then prepare only an unsent relevant brief.","Do not contact until the required eligibility review has actually cleared the record."]}
});
const APPROVAL_WORDING=Object.freeze({
 existing_customer_contact_rules:"Check the customer's consent, contact preferences and recorded commitments before making contact.",
 owner_source_bill_review:"Verify the original bill before making a recommendation.",
 owner_draft_review:"Use checked figures only; this draft must still be reviewed.",
 owner_returned_report_review:"Return a genuine report for owner review; nothing is approved for sending.",
 owner_pdf_and_send_approval:"Only you may approve the exact customer report and delivery.",
 owner_revised_report_review:"The corrected report needs a fresh review and approval.",
 synthetic_report_not_deliverable:"Test material must never be sent to a customer.",
 provider_delivery_confirmation:"Confirm the exact matching Lark Sent record; do not resend blindly.",
 marketing_lawful_basis_check:"Keep marketing on hold until the specific lawful contact basis is verified.",
 owner_exact_content_approval:"Approve only the exact checked media and wording for each platform.",
 provider_confirmation:"A scheduled or accepted post is not proof that it was published.",
 provider_and_customer_readback:"Confirm the actual OpenSolar version and customer decision before updating the sale.",
 owner_verified_payment_and_commission_evidence:"Do not report commission received without financial evidence.",
 identity_and_provider_check:"Check the sender and correct customer before replying.",
 credential_and_provider_confirmation:"A recorded connection needs a genuine provider check; never bypass security.",
 read_only_owner_diagnostic:"System Steward must investigate; no customer action is authorised by this diagnostic."
});
const DAY_PRIORITY={urgent:0,new:1,due:1,scheduled:2,unplanned:3};
const linkFor=id=>"/crm/?focus_enquiry="+encodeURIComponent(id)+"#crm-enquiry-"+encodeURIComponent(id);
const cleanPath=value=>typeof value==="string"&&/^\/(?:crm|learn)\//.test(value)?value:"/crm/";
// D1 timestamps are UTC; a SQLite wall-clock string is never a Melbourne local deadline.
const dateMs=value=>{
 const raw=String(value||"").trim();
 if(!raw)return null;
 const normal=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:(?:\d{2})(?:\.\d+)?$/;
 const text=normal.test(raw)?raw.replace(" ","T")+"Z":raw;
 const n=Date.parse(text);
 return Number.isFinite(n)?n:null;
};
// Practical preparation and finish-line guidance. Questions are prompts, never claims that a customer answered.
const WORK_GUIDE=Object.freeze({
 customers:{questions:["What did the customer ask for, and what outcome matters most to them?","Which appointment, document or promised follow-up is due?","Have they agreed to the proposed way and time of contact?"],doneWhen:"The genuine conversation or other agreed action is recorded, the customer preference is respected, and the next commitment is saved."},
 assessments:{questions:["Does the bill include all pages, the correct address and a complete billing period?","Which tariff, peak/off-peak demand, controlled load or seasonal patterns still need confirmation?","Has the customer explained their operating hours, property rights and main objective?"],doneWhen:"The correct assessment stage is saved in the existing customer record; only a genuine matching Lark Sent receipt establishes actual delivery."},
 mail:{questions:["Is the sender confidently matched to the correct customer and property?","Does the message contain an urgent safety issue, opt-out, complaint or requested contact time?","What answer is required and what must be checked before replying?"],doneWhen:"The real reply or handling result is recorded with appropriate provider evidence, or a documented reason for holding the contact."},
 proposals:{questions:["Which exact OpenSolar project, price and version was sent?","What questions or objections has the customer raised?","Has the customer accepted, requested changes or asked for more time?"],doneWhen:"The matching proposal decision or permitted follow-up is documented; an accepted sale is never inferred from a sent proposal."},
 finance:{questions:["What installation milestone is confirmed by Class A?","Does the agreement support a payment amount and due date?","Is there actual bank or remittance evidence for money received?"],doneWhen:"The correct source-supported commission state is recorded and the next reconciliation date is saved, without invented cash receipts."},
 social:{questions:["Are technical claims and incentive dates current and sourced?","Does the exact artwork match the caption, platform and approved brand assets?","Has this exact version been explicitly approved and has the provider confirmed publication?"],doneWhen:"The exact version and its owner decision are recorded; completed publication is claimed only with provider or public post confirmation."},
 prospects:{questions:["Is this a genuine distinct trading organisation relevant to solar or batteries?","What specific source supports the business fact and email role relevance?","What lawful consent basis applies and have opt-outs been respected?"],doneWhen:"Research evidence, legal contact status and a relevant unsent draft are accurately recorded. A prospect on hold remains unsent."},
 knowledge:{questions:["Is the source original, dated and legally reusable?","Which facts need current Australian verification?","Does the candidate accurately represent a real property or person?"],doneWhen:"The source is checked, rights and accuracy are documented, and any required approval remains explicit."},
 website:{questions:["Can every property type reach the appropriate 60-second check?","Do actual recorded visits reach an enquiry or assessment submission?","Are claims, accessibility, page speed and search evidence verified?"],doneWhen:"A specific improvement is source-checked, released and read back; impact is measured later without claiming immediate SEO gains."},
 integrations:{questions:["Which service or permission is genuinely unavailable?","Can the specialist resolve it without asking you to change settings?","Does a live provider response confirm the repair?"],doneWhen:"The exact provider check succeeds, or an owner-only permission step is clearly identified and held for your action."},
 diagnostics:{questions:["Which checked work area failed and was it actually queried?","Is there an existing safe resolution with no customer data changes?","Which real result would prove the issue is fixed?"],doneWhen:"The relevant service or source returns a verified successful readback; a code change alone is not proof."}
});
const STAGE_QUESTIONS=Object.freeze({
 owner_source_bill_review:["Are the tariff, network charges, usage and dates consistent across all pages?","Which figures remain estimates instead of verified readings?","Is additional customer information genuinely needed?"],
 owner_pdf_and_send_approval:["Are the annual savings, approximate system size and cost range clearly explained?","Are rebates, tariffs, feed-in credits and ten-year projections qualified and accurate?","Is the exact PDF correct for this property and approved recipient?"],
 provider_delivery_confirmation:["Is there an exact approved report and matching queue?","Does the provider Sent-folder confirmation match the recipient, subject and provider message ID?","Is the right follow-up recorded without sending twice?"],
 owner_revised_report_review:["Did the revised report fix every item in the recorded rejection?","Were any new assumptions introduced that require owner review?"],
 marketing_lawful_basis_check:["Is the contact channel appropriate under Australian law for this specific recipient?","Is a no-solicitation instruction present or an opt-out previously recorded?"]
});
const OWNER_SOURCES=new Set(["customers","assessments","mail","proposals","finance","social"]);
const DECISIONS=Object.freeze({
 owner_pdf_and_send_approval:{
  question:"Is the exact customer assessment accurate and ready for your approval?",
  recommendation:"Check the bill, estimates and recipient first. Approve only the exact verified version; otherwise request corrections or keep it on hold.",
  options:["Approve after verifying every figure and permission","Request corrections","Keep on hold"]
 },
 existing_customer_contact_rules:{
  question:"What does this customer need from you next?",
  recommendation:"Check the saved commitment and contact preferences, then complete only the agreed action.",
  options:["Follow the verified saved action","Update the action and due date","Hold contact and resolve missing information"]
 },
 owner_exact_content_approval:{
  question:"Is this exact content ready for the customer to see?",
  recommendation:"Review current facts, media, account and timing before any approval.",
  options:["Approve the exact checked version","Request revisions","Leave it on hold"]
 },
 provider_and_customer_readback:{
  question:"What does the actual customer or OpenSolar record confirm?",
  recommendation:"Check the matching project and proposal version. Record only a verified decision.",
  options:["Record the verified outcome","Plan a permitted follow-up","Ask Class A for confirmation"]
 },
 owner_verified_payment_and_commission_evidence:{
  question:"What commission status can the evidence support?",
  recommendation:"Only report income received when the supporting payment evidence is present.",
  options:["Record verified received payment","Record independently supported expected status","Leave unverified and request evidence"]
 }
});
export function buildOwnerActionBrief(item){
 if(!item||!item.id||!item.source)return null;
 const guide={...(GUIDANCE[item.source]||GUIDANCE.customers),...(STAGE_GUIDANCE[item.approval]||{})};
 const due=dateMs(item.due_at),name=String(item.customer_name||"").trim();
 const ownerAction=OWNER_SOURCES.has(item.source);
 const decision=ownerAction?(DECISIONS[item.approval]||{
   question:"What is the correct next step for this item?",
   recommendation:"Review the exact source evidence and take the next permitted step in the original workflow.",
   options:["Complete the verified next step","Request more information","Defer with a recorded reason"]
 }):null;
 const title=String(item.title||"Review saved action");
 return {
  id:String(item.id),source:item.source,title,priority:Number(item.priority??3),
  responsibility:ownerAction?"owner":"specialist",decision,
  questions:[...(STAGE_QUESTIONS[item.approval]||WORK_GUIDE[item.source]?.questions||[])],
  doneWhen:WORK_GUIDE[item.source]?.doneWhen||"Record the evidence-backed outcome in the original workflow.",
  customer_name:name,who:guide.who,
  what:title+(name?" for "+name:""),
  where:item.source==="customers"||item.source==="assessments"?"The linked customer record in this business system.":"The linked specialist workspace in this business system.",
  when:due==null?"Next appropriate work period; no appointment or deadline was inferred.":new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}).format(new Date(due))+" Melbourne time (recorded deadline; confirm before contacting).",
  why:guide.why,
  evidence:String(item.detail||"No supporting notes were returned. Open the original record."),
  how:[...guide.how],
  next:"Open the original work and complete only the verified, permitted step.",
  href:cleanPath(item.href),
  approval:APPROVAL_WORDING[item.approval]||"Review source evidence and follow the applicable owner approval and customer permission rules.",
  status:"Recommended; not completed by this advice screen.",
  due_at:item.due_at||null
 };
}
export function buildOwnerDashboard(today,operations){
 const verifiedToday=!!today&&Array.isArray(today.ordered_plan?.items);
 const verifiedAgents=!!operations&&Array.isArray(operations.queue)&&Array.isArray(operations.agents);
 const warnings=[];
 if(!verifiedToday)warnings.push("Customer priorities could not be checked. Counts and recommendations may be incomplete.");
 if(!verifiedAgents)warnings.push("Specialist work could not be checked. Do not assume the agent queue is empty.");
 if(verifiedToday&&today.ordered_plan.capped)warnings.push("The priority list contains more customer work than can be shown here.");
 if(verifiedAgents){
  if(operations.source_failures?.length)warnings.push("Some work areas are unavailable: "+operations.source_failures.join(", ")+".");
  if(operations.queue_capped)warnings.push("Some specialist lists show only their first records.");
 }
 const items=[],seen=new Set();
 if(verifiedToday)for(const row of today.ordered_plan.items){
  if(!row?.id)continue;
  const id=String(row.id);
  seen.add("customers:"+id);
  items.push({id:"customers:"+id,source:"customers",title:String(row.action||"Review customer"),customer_name:String(row.name||"Customer"),priority:DAY_PRIORITY[row.priority]??3,
   detail:String(row.reason||"Saved customer action"),due_at:row.scheduled_at||null,href:linkFor(id),approval:"existing_customer_contact_rules"});
 }
 if(verifiedAgents)for(const row of operations.queue){
  if(!row||!row.source||!row.source_id||row.status!=="suggested_not_executed")continue;
  const marker=row.source+":"+row.source_id;
  if(seen.has(marker))continue;
  seen.add(marker);
  items.push({id:marker,source:row.source,title:String(row.title||"Review work"),priority:Number(row.priority??3),
   detail:String(row.detail||""),// Agent source timestamps are frequently the creation/receipt dates, NOT due dates.
   // Only source=customers is backed by the saved next_action_at field.
   due_at:row.source==="customers"?(row.due_at||null):null,
   href:cleanPath(row.href),approval:String(row.approval||"owner_review_required")});
 }
 const priority=items.map(buildOwnerActionBrief).filter(Boolean)
  .sort((a,b)=>a.priority-b.priority||(dateMs(a.due_at)??Infinity)-(dateMs(b.due_at)??Infinity)||a.id.localeCompare(b.id));
 const measure=(name,key)=>verifiedToday?{name,value:today[key]?.count??null,capped:!!today[key]?.capped}:{name,value:null,capped:false};
 const metrics=[
  measure("New enquiries today","new_enquiries_today"),
  measure("Active opportunities","active_opportunities"),
  measure("Proposals awaiting a decision","proposals_without_recorded_acceptance"),
  measure("Overdue customer actions","overdue_actions")
 ];
 return {actions:priority,
  ownerActions:priority.filter(x=>x.responsibility==="owner"),
  specialistActions:priority.filter(x=>x.responsibility==="specialist"),
  metrics,warnings,verifiedToday,verifiedAgents,
  observed_at:verifiedAgents?operations.observed_at:null,
  providerEvidence:"These recommendations are based on saved CRM records, not proof that messages were sent or tasks were completed."};
}
