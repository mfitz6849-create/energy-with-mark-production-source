// Owner-only public-address inferred-consent evidence workflow.
// Does not draft, schedule, send, clear global suppression, or activate any campaign.
const section=document.getElementById("growth-legal-review");
const form=document.getElementById("growth-legal-form");
const status=document.getElementById("growth-legal-status");
let selectedId=null;
function dayInMelbourne(){
 const p=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const v=Object.fromEntries(p.map(x=>[x.type,x.value]));
 return v.year+"-"+v.month+"-"+v.day;
}
function showLink(source){
 const parent=document.getElementById("growth-legal-source");
 parent.replaceChildren();
 if(!/^https:\/\/[^<>\s]+$/i.test(String(source||""))){
  parent.textContent="An original public address source is not available. Keep this contact on hold.";
  return false;
 }
 const a=document.createElement("a");
 a.href=source;a.target="_blank";a.rel="noopener noreferrer";
 a.textContent="Open and inspect the original public address page";
 parent.append(a);
 return true;
}
document.addEventListener("ewm:prospect-selected",event=>{
 if(!form||!section)return;
 const v=event.detail||{};
 section.hidden=true;selectedId=null;form.reset();
 if(!v.review_pending||!/^[0-9a-f-]{36}$/i.test(String(v.id||"")))return;
 if(!showLink(v.contact_source))return;
 selectedId=v.id;
 document.getElementById("growth-legal-prospect-id").value=v.id;
 document.getElementById("growth-legal-org").textContent=
  "Organisation: "+String(v.organisation||"Research record")+" · Recorded contact role: "+String(v.contact_role||"unverified");
 form.elements.namedItem("source_checked_on").value=dayInMelbourne();
 status.textContent="Not saved. You must recheck the exact address, role, no-solicitation notice and relevance before recording a basis.";
 section.hidden=false;
});
document.getElementById("growth-legal-cancel")?.addEventListener("click",()=>{
 selectedId=null;
 form?.reset();
 if(section)section.hidden=true;
});
form?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!selectedId)return;
 const fields=new FormData(form);
 const button=form.querySelector('button[type="submit"]');
 button.disabled=true;
 status.textContent="Checking your case-specific evidence against the saved CRM restrictions…";
 const body={
  prospect_id:selectedId,
  source_checked_on:String(fields.get("source_checked_on")||""),
  message_topic:String(fields.get("message_topic")||""),
  recipient_role_relevance:String(fields.get("recipient_role_relevance")||""),
  publication_agreement_evidence:String(fields.get("publication_agreement_evidence")||""),
  source_visible_with_agreement:fields.get("source_visible_with_agreement")==="on",
  no_solicitation_notice:fields.get("no_solicitation_notice")==="on"?false:true,
  checked_suppression:fields.get("checked_suppression")==="on",
  confirmed_sender_unsubscribe:fields.get("confirmed_sender_unsubscribe")==="on",
  confirmed_no_automatic_sending:fields.get("confirmed_no_automatic_sending")==="on"
 };
 try{
  const response=await fetch("/api/crm/acquisition-eligibility-review",{
   method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{"content-type":"application/json","accept":"application/json"},
   body:JSON.stringify(body)
  });
  if(response.redirected||!(response.headers.get("content-type")||"").toLowerCase().includes("application/json"))
   throw Error("Your owner session or the live CRM response could not be verified.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true)throw Error(data.error||"The review could not be saved.");
  if(data.review_status!=="case_specific_publication_basis_owner_recorded"||
     data.message_sent!==false||data.campaign_activated!==false||data.draft_created!==false||
     data.independent_legal_certification!==false)
   throw Error("The response does not prove a research-only, unsent case-specific review. Check the original record.");
  status.textContent="Case-specific evidence was saved as an owner-recorded inferred-consent basis. No message or draft was created. Independent legal certification is not claimed. Recheck eligibility and unsubscribe before using the original draft process.";
  document.dispatchEvent(new CustomEvent("ewm:contact-basis-reviewed"));
 }catch(error){
  status.textContent=error instanceof Error?error.message:"Review not saved. No outreach attempted.";
 }finally{button.disabled=false;}
});
