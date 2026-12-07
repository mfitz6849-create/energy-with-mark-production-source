// Owner-first communication guidance, based only on protected saved sources.
// No mail sends, no contact consent inference, no content-led instructions and no CRM writes.
const CLOSED=new Set(["closed","closed_not_proceeding","declined","complete"]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isDate=value=>{
 const raw=String(value??"").trim();
 if(!raw)return null;
 const valid=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)?raw.replace(" ","T")+"Z":raw;
 const millis=Date.parse(valid);return Number.isFinite(millis)?millis:null;
};
const dateLabel=ms=>ms===null?"No verified time":new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}).format(new Date(ms))+" Melbourne time";
const safeText=(v,fallback)=>typeof v==="string"&&v.trim()?v.trim().slice(0,300):fallback;
const displayWho=customer=>customer?String(customer.name||"Customer"):null;
const linkedRecord=(message,enquiries)=>enquiries.find(c=>c.id===message.enquiry_id)||null;
const blocked=customer=>Number(customer?.do_not_contact)===1||
 Number(customer?.identity_review_required)===1||CLOSED.has(String(customer?.status||"").toLowerCase());
const linkFor=customer=>customer&&UUID.test(customer.id)?"/crm/customers/?focus_enquiry="+encodeURIComponent(customer.id):"/crm/customers/";
function adviceForMessage(message,customer,recordSourceAvailable){
 const linked=!!customer&&customer.id===message.enquiry_id;
 const hasLinkedId=UUID.test(String(message.enquiry_id||""));
 const canReply=linked&&!blocked(customer)&&
   String(customer.contact_preference||"")==="email"&&
   String(customer.email||"").trim().toLowerCase()===String(message.from_email||"").trim().toLowerCase();
 const date=isDate(message.received_at);
 const name=displayWho(customer)||safeText(message.from_name,"Unverified sender");
 const subject=safeText(message.subject,"No subject recorded");
 const identity=hasLinkedId&&!linked?"Linked customer is outside the current 200-record list. Confirm the original record before proceeding.":"The sender has not been uniquely linked to a verified customer.";
 if(!canReply){
  const hold=linked&&blocked(customer);
  return {
   id:"message:"+String(message.message_id),kind:hold?"restricted":"match",
   title:hold?"Review a customer message without making contact":"Identify the customer before replying",
   customer_name:name,priority:0,
   who:"You, with Customer Service",
   what:"Review the saved Inbox message: "+subject,
   where:"Communications → Inbox, then the exact original customer record when available.",
   when:"Received "+dateLabel(date)+". This is a message date, not a reply deadline.",
   why:hold?"The customer record has a contact or identity restriction. The message alone does not clear that restriction.":linked?"The recorded contact channel or sender does not support assuming an email reply is appropriate.":identity,
   how:["Open the original Inbox message and read it carefully, including any attachments.","Check the sender against the correct customer, property and earlier conversation.","Review the saved contact preference, identity requirements, do-not-contact instructions and any urgent service concern.","Use the original matching and customer workflow to record a genuine safe next action; do not send from this guide."],
   questions:["What is the customer actually asking for?","Does a previous reply, booking, opt-out or complaint change what is appropriate?","Is a qualified installer or urgent customer response required?"],
   done_when:"The correct customer and issue are identified and the next permitted action is recorded. No reply is assumed sent.",
   evidence:"Inbox message is saved; customer identity and permission require the original record.",
   href:linkFor(customer),message_id:String(message.message_id),requires_owner:true,reply_supported:false
  };
 }
 return {
  id:"message:"+String(message.message_id),kind:"inbox",title:"Review the customer's latest message",
  customer_name:name,priority:0,who:"You, assisted by Customer Service",
  what:"Review the Inbox message: "+subject,
  where:"Communications → Inbox, with the linked customer's record.",
  when:"Received "+dateLabel(date)+". This does not establish a promised reply deadline.",
  why:"An Inbox message is recorded for this customer. Its contents and any newer Sent activity need checking before deciding whether a reply is needed.",
  how:["Open this exact Inbox message and read the complete conversation and attachments.","Check the customer's original record, agreed commitments, current contact preference and whether a reply was already sent.","Choose a response, call, appointment or no further action based on what the customer actually said.","If a reply is appropriate, use the original email-thread reply function, review the exact text and recipient, and confirm it using the real Sent record.","Save the real customer outcome and the next agreed action; do not mark it complete merely because a draft exists."],
  questions:["What outcome is the customer requesting?","Have we already answered this exact question or agreed on a time?","Is any technical, pricing or installation question better referred to Class A?"],
  done_when:"The genuine reply or other handling result is recorded and any sent email has matching provider evidence. Any next commitment is saved.",
  evidence:"Latest saved Inbox message; not yet classified as unanswered.",
  href:linkFor(customer),message_id:String(message.message_id),requires_owner:true,reply_supported:true
 };
}
function adviceForCommitment(customer,nowMs){
 const due=isDate(customer.next_action_at);
 if(due===null||due>nowMs||!String(customer.next_action||"").trim())return null;
 const hold=blocked(customer),label=safeText(customer.next_action,"Review customer commitment");
 return {
  id:"commitment:"+customer.id,kind:hold?"restricted":"follow_up",
  title:hold?"Check a restricted saved customer commitment":label,
  customer_name:safeText(customer.name,"Customer"),priority:hold?0:1,
  who:"You, with Customer Service",
  what:label,
  where:"The exact customer's record in Customers.",
  when:"Saved due date: "+dateLabel(due)+(due<nowMs?" — overdue.":" — due now."),
  why:hold?"The commitment exists but the saved customer record restricts contact. It must be reviewed, not sent.":"The customer record contains a genuine overdue or currently due next action. It does not establish that an email is appropriate.",
  how:hold?[
   "Open the customer record and inspect the existing restriction and source notes.",
   "Determine whether an internal administrative action can be completed without contacting the customer.",
   "Do not send or call unless the original restrictions are legitimately resolved.",
   "Record the actual outcome and the appropriate next commitment."
  ]:[
   "Read the original conversation and exact customer promise.",
   "Check the customer's preferred contact channel, any newer reply and the relevant bill, assessment or proposal evidence.",
   "Complete the specific permitted next action or record why it must be rescheduled.",
   "Record the genuine outcome and a new agreed follow-up time in the original customer record."
  ],
  questions:["What did I promise this customer?","What has changed since the last conversation?","What decision, answer or information is needed before the next contact?"],
  done_when:"The actual action or justified rescheduling is recorded in the original customer record. An email draft alone is not completion.",
  evidence:"Saved next_action and next_action_at fields. No customer contact has been carried out by this guide.",
  href:linkFor(customer),message_id:null,requires_owner:true,reply_supported:false
 };
}
export function prepareCommunicationsGuide({inbox=null,enquiries=null,sent=null,now=new Date()}={}){
 const inboxReady=!!inbox&&Array.isArray(inbox.items)&&inbox.folder==="INBOX";
 const customerReady=!!enquiries&&Array.isArray(enquiries.items);
 const sentReady=!!sent&&Array.isArray(sent.items)&&sent.folder==="SENT";
 const warnings=[];
 if(!inboxReady)warnings.push("The Inbox was not checked. Do not assume no customer messages need attention.");
 if(!customerReady)warnings.push("Customer records were unavailable. Messages cannot be safely matched to the full customer history.");
 if(!sentReady)warnings.push("Sent-folder evidence was not checked. Do not assume a reply was or was not sent.");
 const inboxTimestamp=isDate(inbox?.last_synced_at);
 if(inboxReady&&(inboxTimestamp===null||now.getTime()-inboxTimestamp>48*60*60*1000))
  warnings.push("Inbox sync is missing or older than 48 hours. Check Lark before acting on these saved messages.");
 if(inboxReady&&inbox.items.length>=20)warnings.push("Only the latest 20 Inbox messages are visible. There may be older messages.");
 if(sentReady&&sent.items.length>=20)warnings.push("Only the latest 20 Sent messages are visible; older replies may be outside the window.");
 if(customerReady&&enquiries.items.length>=200)warnings.push("Only the recent 200 customer records are shown; older customer matches require a focused CRM read.");
 const customers=customerReady?enquiries.items.filter(c=>c&&UUID.test(String(c.id||""))):[];
 const list=[];
 if(inboxReady)for(const message of inbox.items){
  if(!message?.message_id||message.review_decision==="not_required")continue;
  const customer=customerReady?linkedRecord(message,customers):null;
  // Unlinked mail belongs in Priority Inbox, not an invented customer-follow-up job.
  // A verified linked enquiry outside the current 200 records still warrants review.
  if(!customer&&!UUID.test(String(message.enquiry_id||"")))continue;
  // Never infer a unique match using only a name or sender email.
  list.push(adviceForMessage(message,customer,customerReady));
 }
 if(customerReady)for(const customer of customers){
  const action=adviceForCommitment(customer,now.getTime());
  if(action)list.push(action);
 }
 const filtered=list.sort((a,b)=>a.priority-b.priority||a.customer_name.localeCompare(b.customer_name,"en-AU")||a.id.localeCompare(b.id));
 return {
  actions:filtered,
  inbox_count:inboxReady?inbox.items.length:null,
  sent_count:sentReady?sent.items.length:null,
  source_limit:20,customer_limit:200,
  warnings,inboxReady,customerReady,sentReady,
  last_synced:inboxTimestamp!==null?dateLabel(inboxTimestamp):"No verified Inbox sync",
  verifiedReceived:inboxReady,verifiedSentWindow:sentReady,
  explanation:"Inbox records show messages received, not guaranteed unanswered messages. Sent records show saved provider entries, not necessarily recipient delivery."
 };
}

// Group only actions backed by the same exact saved customer UUID.
// Unlinked email messages remain separate so no recipient is inferred.
export function groupVerifiedCustomerActions(actions=[]){
 const groups=new Map();
 for(const action of Array.isArray(actions)?actions:[]){
  if(!action?.id||!action?.requires_owner)continue;
  // Match only links generated by the protected CRM customer guide. Do not
  // infer customer identity from names, emails, other routes or ambiguous URLs.
  const href=String(action.href||"");
  const linked=/^\/crm\/customers\/\?focus_enquiry=([0-9a-f-]{36})$/i.exec(href);
  const candidate=linked?.[1]||"";
  const exact=UUID.test(candidate)?candidate.toLowerCase():null;
  const key=exact?"customer:"+exact:"single:"+action.id;
  if(!groups.has(key))groups.set(key,{key,customer_id:exact,actions:[]});
  groups.get(key).actions.push(action);
 }
 const rank=a=>a.kind==="restricted"?0:a.message_id?1:2;
 return [...groups.values()].map(group=>{
  group.actions.sort((a,b)=>rank(a)-rank(b)||a.priority-b.priority||a.id.localeCompare(b.id));
  group.primary=group.actions[0];
  group.additional=group.actions.slice(1);
  return group;
 }).sort((a,b)=>a.primary.priority-b.primary.priority||
  rank(a.primary)-rank(b.primary)||
  a.primary.customer_name.localeCompare(b.primary.customer_name,"en-AU")||
  a.key.localeCompare(b.key));
}
