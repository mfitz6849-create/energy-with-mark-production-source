import {initCustomerLifecycle,loadCustomerLifecycle} from "./customer-lifecycle.mjs?v=20261109-lifecycle1";
import {initialiseCustomerRelationships,renderCustomerRelationships} from "./customer-relationships.mjs?v=20261110-relationships1";
// Individual customer record, backed by real canonical Customer Relationships + intake receipts.
const $=id=>document.getElementById(id);
const elem=(tag,content,cls)=>{const x=document.createElement(tag);if(content!==undefined)x.textContent=String(content);if(cls)x.className=cls;return x};
const params=new URLSearchParams(location.search),id=params.get("id");
const UUID=/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|customer:[0-9a-f-]{36})$/i;
const serviceNames={solar:"Solar panels",battery:"Battery",solar_battery:"Solar and battery",energy_assessment:"Energy assessment",bill_review:"Bill review",commercial_solar:"Business or farm solar",roofreturn:"Landlord / RoofReturn",ev_charging:"EV charging",hot_water:"Electric hot water",other:"Other"};
const sourceNames={in_person:"Met in person",incoming_call:"Incoming phone call",sms:"SMS",unmonitored_email:"Email outside the system",referral:"Referral",other:"Other"};
const eventNames={incoming_call:"Incoming phone call",outgoing_call:"Outgoing phone call",incoming_sms:"Incoming SMS",outgoing_sms:"Outgoing SMS",incoming_email:"Email outside the system",meeting:"Meeting or visit",bill_received_elsewhere:"Bill received outside the system",note:"Owner note",other:"Other contact"};
const status=message=>{$("record-status").textContent=message};
async function read(url){
 const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(res.redirected||!(res.headers.get("content-type")||"").includes("application/json"))throw Error("Sign in to the CRM before opening the record.");
 const body=await res.json().catch(()=>({}));
 if(!res.ok)throw Object.assign(new Error(body.error||"Record unavailable"),{body});
 return body;
}
async function post(body){
 const res=await fetch("/api/crm/customer-intake",{method:"POST",credentials:"same-origin",cache:"no-store",
  headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body)});
 if(res.redirected||!(res.headers.get("content-type")||"").includes("application/json"))throw Error("Sign in to the CRM before saving.");
 const answer=await res.json().catch(()=>({}));
 if(!res.ok)throw Object.assign(new Error(answer.error||"Customer was not saved"),{answer});
 return answer;
}
function field(host,label,value){
 if(value===undefined||value===null||value==="")return;
 const item=elem("div",undefined,"customer-fact");
 item.append(elem("strong",label),elem("span",String(value)));
 host.append(item);
}
const formatDate=v=>{
 const d=new Date(v);
 return Number.isFinite(d.getTime())?
  d.toLocaleString("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}):"Date not confirmed";
};
function renderDetails(data){
 const c=data.customer,$profile=$("customer-profile"),$history=$("customer-history");
 $profile.replaceChildren();$history.replaceChildren();
 $("record-title").textContent=c.display_name;
 status("Customer record checked. You can add a note or view the saved history. Nothing has been sent.");
 const main=Array.isArray(data.events)?data.events:[];
 let initial=data.initial_intake?.record_kind==="manual_customer_intake"?data.initial_intake:null;
 const timeline=[];
 for(const event of main){
  let info={};
  try{info=JSON.parse(event.details_json||"{}")||{}}catch{}
  if(info.record_kind==="manual_customer_intake"&&!initial)initial=info;
  let title=info.record_kind==="manual_contact"?eventNames[info.channel]||"Contact":
   info.record_kind==="manual_customer_intake"?"Customer entered manually":
   info.record_kind==="customer_lifecycle"?
    (info.status==="active"?"Customer reopened":info.status==="follow_up_later"?"Follow-up scheduled":"Customer closed"):
   info.record_kind==="unverified_contact_detail"?"Contact details added for review":
   info.record_kind==="unverified_property_detail"?"Property details added for review":
   String(event.event_type||"Customer updated").replaceAll("_"," ");
  const summary=info.record_kind==="manual_contact"?info.note:
   info.record_kind==="manual_customer_intake"?(info.notes||"Initial record created"):
   info.record_kind==="customer_lifecycle"?
    [info.reason_label,info.note,info.followup_day?"Follow up: "+info.followup_day:null].filter(Boolean).join(" · "):
   info.record_kind==="unverified_contact_detail"?
    [info.name,info.email,info.phone].filter(Boolean).join(" · ")+" (identity not yet verified)":
   info.record_kind==="unverified_property_detail"?
    [info.address_line,info.suburb,info.state,info.postcode].filter(Boolean).join(", ")+" (link not yet verified)":
   info.operation==="created_and_linked"?"New linked record added":info.operation==="owner_unlinked_wrong_relationship"?"Incorrect link removed (record preserved)":
   info.interest||info.role||info.relationship||info.customer_type||"Customer record change";
  timeline.push({title,summary,date:event.occurred_at});
 }
 field($profile,"Customer / business",c.display_name);
 field($profile,"Type",c.customer_type);
 if(initial){
  field($profile,"How you met them",sourceNames[initial.source]||initial.source);
  field($profile,"Contact name",initial.contact_name);
  field($profile,"Phone",initial.phone);
  field($profile,"Email",initial.email);
  field($profile,"Property",[initial.address,initial.suburb,initial.state,initial.postcode].filter(Boolean).join(", "));
  field($profile,"Interested in",(initial.interests||[]).map(x=>serviceNames[x]||x).join(", ")+(initial.other_interest?", "+initial.other_interest:""));
  field($profile,"Original note",initial.notes);
 }
 for(const contact of data.contacts||[]){
  if(!initial?.email)field($profile,"Saved contact",contact.full_name+
   (contact.phone?" · "+contact.phone:"")+(contact.email?" · "+contact.email:""));
  if(Number(contact.do_not_contact)===1)$profile.append(elem("p","Contact restriction recorded — do not send unsolicited messages.","customer-alert"));
 }
 for(const prop of data.properties||[]){
  if(!initial?.address)field($profile,"Linked property",
   [prop.property_name,prop.address_line,prop.suburb,prop.state,prop.postcode].filter(Boolean).join(", "));
 }
 for(const opp of data.opportunities||[]){
  field($profile,"Current opportunity",opp.interest+" · "+opp.stage.replaceAll("_"," "));
  if(opp.next_action)field($profile,"Next action",opp.next_action);
 }
 renderCustomerRelationships(data);
 const proposalList=$("customer-proposals");
 if(proposalList){
  proposalList.replaceChildren();
  const saved=Array.isArray(data.proposals)?data.proposals:[];
  if(!saved.length)proposalList.append(elem("p","No OpenSolar proposals are currently saved against this customer.","muted"));
  for(const p of saved){
   const card=elem("article",undefined,"customer-history-entry");
   const download=elem("a",p.pdf_filename||"Proposal PDF");
   download.href="/api/crm/proposal-presentation-file?id="+encodeURIComponent(p.id);
   const open=elem("a","Open proposal job");open.href="/crm/proposals/?enquiry="+encodeURIComponent(p.enquiry_id);
   card.append(download,elem("span",(p.reference||"Customer enquiry")+" · "+p.proposal_version+" · "+p.send_status,"muted"),open);
   proposalList.append(card);
  }
 }
 $profile.append(elem("p","Contact permission is not assumed just because this person has been added.","muted"));
 if(!timeline.length)$history.append(elem("p","No recorded history was returned. This does not prove nothing has happened.","muted"));
 for(const event of timeline){
  const box=elem("article",undefined,"customer-history-entry");
  box.append(elem("strong",event.title),elem("span",formatDate(event.date),"muted"),
   elem("p",event.summary,"customer-history-note"));
  $history.append(box);
 }
 const record=data.opportunities?.[0];
 // Do not invent an enquiry identifier from a customer or opportunity ID.
 $("record-existing").hidden=false;
}
async function openRecord(customerId){
 const data=await read("/api/crm/customer-relationships?customer_id="+encodeURIComponent(customerId));
 if(!data.customer||data.customer.id!==customerId)throw Error("The saved customer identity did not match.");
 renderDetails(data);
 await loadCustomerLifecycle(customerId);
}
const dup=$("possible-duplicates");
function showDuplicates(payload){
 dup.replaceChildren();dup.hidden=false;
 dup.append(elem("strong","Possible existing customer — check before creating another."));
 const matches=Array.isArray(payload.matches)?payload.matches:
  payload.existing_customer_id?[{id:payload.existing_customer_id,display_name:payload.existing_name||"Existing customer"}]:[];
 for(const match of matches){
  const link=elem("a","Open "+match.display_name,"btn");link.href="/crm/customer/?id="+encodeURIComponent(match.id);
  dup.append(link);
 }
 if(!payload.existing_customer_id){
  const override=elem("button","This is a different person — save anyway");
  override.type="button";
  override.onclick=()=>{dup.hidden=true;void saveNew(true);};
  dup.append(override);
 }
}
async function saveNew(ignore=false){
 const form=$("new-customer-form"),button=$("save-customer"),result=$("save-result");
 const formData=new FormData(form),body=Object.fromEntries(formData);
 body.action="create_intake";
 body.interests=formData.getAll("interests").map(String);
 body.ignore_name_match=ignore;
 button.disabled=true;result.textContent="Checking existing customers and saving your record…";
 try{
  const response=await post(body);
  result.textContent="Saved. Opening the customer record…";
  window.location.assign("/crm/customer/?id="+encodeURIComponent(response.customer_id));
 }catch(e){
  result.textContent=e.message||"Customer was not confirmed saved. Search before retrying.";
  if(e.answer?.duplicate)showDuplicates(e.answer);
 }finally{button.disabled=false}
}
$("new-customer-form").addEventListener("submit",e=>{e.preventDefault();void saveNew(false)});
$("contact-form").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,button=$("save-contact"),msg=$("contact-result");
 const data=Object.fromEntries(new FormData(form)),kind=String(data.kind),note=String(data.note||"").trim();
 button.disabled=true;msg.textContent="Saving this note to the customer record…";
 try{
  const saved=await post({action:"record_contact",customer_id:id,kind,note});
  msg.textContent="Saved in customer history. This is your record of what happened, not a platform delivery receipt.";
  form.reset();await openRecord(id);
 }catch(error){msg.textContent=error.message||"The note could not be saved.";}
 finally{button.disabled=false}
});
initCustomerLifecycle(()=>openRecord(id));
if(id&&UUID.test(id))initialiseCustomerRelationships(id,()=>openRecord(id));
if(id){
 $("record-new").hidden=true;
 if(!UUID.test(id)){status("Choose a valid customer record from Customers.");$("record-existing").hidden=true;}
 else void openRecord(id).catch(e=>status(e.message||"The record could not be opened."));
}else if(params.get("new")==="1"||!params.has("id")){
 $("record-existing").hidden=true;
 status("Enter the details you know. Name is required; email and phone can be added later.");
}else status("Choose a customer from the main register.");
