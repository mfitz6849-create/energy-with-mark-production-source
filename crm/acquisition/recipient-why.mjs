// One source-backed owner review, not a recipient send or automatic research model.
const area=document.getElementById("growth-recipient-why");
const form=document.getElementById("growth-why-form");
const status=document.getElementById("growth-why-status");
const original=document.getElementById("growth-why-source");
const reason=document.getElementById("growth-why-fact");
let selected=null;
function melbourneToday(){
 const v=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",day:"2-digit",month:"2-digit",year:"numeric"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 return v.year+"-"+v.month+"-"+v.day;
}
function openRecord(p){
 if(!area||!form)return;
 area.hidden=true;
 selected=null;form.reset();original.replaceChildren();
 if(!p||!/^[0-9a-f-]{36}$/i.test(String(p.id||""))||
  p.source_type==="customer_reengagement"||p.contact_suppressed===true||
  Number(p.contact_suppressed)===1||p.status==="disqualified")return;
 let source;
 try{source=new URL(String(p.source_url||""));if(source.protocol!=="https:")return;}
 catch{return;}
 selected={id:p.id,organization_name:String(p.organization_name||p.organisation||"Business"),
  source_url:source.toString(),verified_facts:String(p.verified_facts||"")};
 document.getElementById("growth-why-id").value=p.id;
 document.getElementById("growth-why-org").textContent="For: "+selected.organization_name;
 const a=document.createElement("a");a.href=selected.source_url;a.target="_blank";a.rel="noopener noreferrer";
 a.textContent="Open the original source to check the fact";
 original.append(a);
 document.getElementById("growth-why-checked").value=melbourneToday();
 // A clean, short original source note can be suggested automatically.
 // It is NEVER saved, approved or sent unless the owner checks the real source.
 const candidate=selected.verified_facts.trim().replace(/\.$/,"");
 const plain=/^The\s[\p{L}]/u.test(candidate)&&candidate.length>=24&&candidate.length<=145&&
  candidate.split(/\s+/).length>=5&&candidate.split(/\s+/).length<=23&&
  !/(?:NAT-|VIC-MFG-|Research ID|ABN|NMI|kWh|unknown|unverified|omitted|contact page|contact form|consent|rebate|grant|may|might|could|will save|https?:|@|\d{3,})/i.test(candidate);
 if(plain)reason.value=candidate;
 status.textContent="No source fact has been saved. Keep the original research separate from a short, customer-facing reason.";
 area.hidden=false;
}
document.addEventListener("ewm:why-proposal-selected",event=>{
 const d=event.detail;
 if(!d?.prospect||typeof d.suggested_fact!=="string")return;
 openRecord(d.prospect);
 if(!selected||selected.id!==d.prospect.id)return;
 reason.value=d.suggested_fact;
 status.textContent="A suggested sentence has been filled in. Open and check the actual source, correct the wording if needed, then confirm the checkboxes to save research only. Nothing has been sent.";
});
document.addEventListener("ewm:acquisition-queue-select",event=>{
 if(!event.detail?.prospect)return;
 openRecord(event.detail.prospect);
});
document.addEventListener("ewm:prospect-selected",event=>{
 if(!event.detail?.source_url)return;
 openRecord(event.detail);
});
document.getElementById("growth-why-cancel")?.addEventListener("click",()=>{
 selected=null;form?.reset();if(area)area.hidden=true;
});
document.getElementById("growth-why-copy")?.addEventListener("click",async()=>{
 if(!selected)return;
 const message=[
 "Prepare one short, honest recipient-specific observation for an Energy With Mark prospecting email.",
 "Organisation: "+selected.organization_name,
 "Original public source to independently check: "+selected.source_url,
 "Internal research notes (unverified for direct copying): "+selected.verified_facts,
 "Write ONE customer-facing sentence of 5–23 plain words (24–145 characters) starting with 'The', using simple Australian Year 5–7 words.",
 "Only use a genuinely checked fact about the organisation's actual work, service or facilities.",
 "Never include source research IDs, contact details, savings, electricity usage, incentives, guesses, unverified energy prices or private facts.",
 "If this source does not prove a suitable relevant fact, say 'No supported personal reason' instead of inventing one.",
 "Reply with only the suggested fact and a short explanation of which exact public source sentence supports it.",
 "This is unsent research, not contact consent."
 ].join("\n");
 try{await navigator.clipboard.writeText(message);
  status.textContent="Research brief copied. ChatGPT can help draft the fact, but check the original source yourself before saving it. Nothing was sent.";
 }catch{status.textContent="Copy not available. The source link and saved research remain visible above.";}
});
form?.addEventListener("submit",async event=>{
 event.preventDefault();if(!selected)return;
 const button=form.querySelector('button[type="submit"]');
 button.disabled=true;status.textContent="Checking and saving the personal reason in the live CRM…";
 const fd=new FormData(form);
 try{
  const response=await fetch("/api/crm/acquisition-why-review",{
   method:"POST",credentials:"same-origin",cache:"no-store",headers:{"accept":"application/json","content-type":"application/json"},
   body:JSON.stringify({prospect_id:selected.id,fact:String(fd.get("fact")||""),
    source_url:selected.source_url,source_checked_on:String(fd.get("source_checked_on")||""),
    checked_exact_source:fd.get("checked_exact_source")==="on",
    confirmed_fact_not_guess:fd.get("confirmed_fact_not_guess")==="on",
    confirm_research_only:fd.get("confirm_research_only")==="on"})
  });
  if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
   throw Error("The signed-in owner CRM did not confirm the update.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true)throw Error(data.error||"The reason could not be saved.");
  if(data.research_only!==true||data.marketing_permission_granted!==false||
     data.draft_created!==false||data.email_sent!==false)
   throw Error("The CRM did not confirm that the new reason was saved as unsent research only.");
  status.textContent="Personal reason saved against this business, with the source date. The original research is unchanged. No marketing permission, draft or email was created.";
  document.dispatchEvent(new CustomEvent("ewm:recipient-why-saved"));
 }catch(e){status.textContent=e instanceof Error?e.message:"The reason was not confirmed. No email sent.";}
 finally{button.disabled=false;}
});
