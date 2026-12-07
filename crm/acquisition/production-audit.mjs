// Read actual owner-session Production D1 evidence. Never equate staged files or draft state with sends.
const root=document.getElementById("acq-production-audit");
const summary=document.getElementById("acq-audit-summary");
const research=document.getElementById("acq-audit-research");
const drafts=document.getElementById("acq-audit-drafts");
const examples=document.getElementById("acq-audit-examples");
const status=document.getElementById("acq-audit-status");
const refresh=document.getElementById("acq-audit-refresh");
const hold=document.getElementById("acq-audit-hold");
let audit=null,loading=false;
const count=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value).toLocaleString("en-AU"):"Not verified";
const line=(parent,label,value)=>{
 const p=document.createElement("p");
 const b=document.createElement("strong");b.textContent=label+" ";
 p.append(b,document.createTextNode(value));
 parent.append(p);
};
async function readJSON(url,init){
 const resp=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json",...(init?.headers||{})},...init});
 if(resp.redirected||!(resp.headers.get("content-type")||"").toLowerCase().includes("application/json"))throw Error("Your signed-in production CRM was not verified.");
 const body=await resp.json().catch(()=>({}));
 if(!resp.ok||body.ok!==true)throw Error(body.error||"The production database readback failed.");
 return body;
}
function paintRun108(data){
 research.replaceChildren();
 if(data.staged_run!==108||data.staged_total!==619)throw Error("The original reviewed Run108 source has changed; verification is unavailable.");
 line(research,"Run108 actually saved in Production:",count(data.exact_id_and_name_verified)+" of 619 exact source IDs and matching business names.");
 line(research,"Still unconfirmed:",count(data.remaining)+". Possible identity conflicts: "+count(data.identity_conflicts)+".");
 const bg=data.scheduled_research_intake;
 if(bg&&Number.isSafeInteger(bg.observed_saved_records)){
  line(research,"Saved by scheduled research job:",count(bg.observed_saved_records)+" of these 619 source records.");
  line(research,"Latest recorded background save:",bg.last_saved_record_at||"No recorded save yet — this does not prove the Worker is inactive.");
 }

 line(research,"Saved research stages:",count(data.research_only)+" research only · "+count(data.contact_evidence_recorded)+" contacts researched · "+
  count(data.owner_reviewed_basis_recorded)+" owner-reviewed publication bases · "+count(data.suppressed)+" suppressed.");
 if(data.all_staged_records_present){
  line(research,"Import result:","All 619 source IDs are verified in Production D1. This does not establish legal distinctness or marketing permission.");
 }else line(research,"Import result:","NOT complete or not verified. Use the protected import below; do not count unconfirmed rows as live CRM businesses.");
}
function paintDrafts(data){
 if(data.owner_session_database_readback!==true)throw Error("The draft audit was not verified against Production D1.");
 drafts.replaceChildren();examples.replaceChildren();
 const d=data.drafts||{};
 line(drafts,"All saved drafts:",count(d.total_drafts)+".");
 line(drafts,"Awaiting owner approval / held:",count(d.held_drafts)+".");
 line(drafts,"Ready in database:",count(d.ready_drafts)+" (not proof of a message being sent).");
 line(drafts,"Older ready without individual release evidence:",count(d.older_ready_without_individual_release)+".");
 line(drafts,"Older ready with no delivery attempt:",count(d.older_ready_without_delivery_attempt)+".");
 line(drafts,"Of those, linked to active campaigns:",count(d.older_ready_in_active_campaigns)+".");
 line(drafts,"Individually approved and currently ready:",count(d.individually_released_ready)+".");
 line(drafts,"Actual evidence:",count(data.evidence?.provider_confirmed_sends)+" Lark/provider-confirmed sends; "+count(data.evidence?.customer_confirmed_replies)+" customer-confirmed replies (all time, not an attribution rate).");
 const old=Number(d.older_ready_without_delivery_attempt||0);
 hold.disabled=!old;
 if(old>0){
  const alert=document.createElement("p");alert.className="acq-audit-alert";
  alert.textContent="Review needed: "+count(old)+" older ready draft(s) lack a recorded individual approval and have no delivery attempt. "+count(d.older_ready_in_active_campaigns)+" are tied to active campaigns. A separately enabled Production Worker could attempt to send these.";
  drafts.append(alert);
  for(const x of data.older_ready_review_sample||[]){
   const p=document.createElement("p");
   p.textContent=(x.organization_name||"Organisation")+" — "+(x.subject||"Draft")+" · "+
    (x.campaign_name||"Campaign")+" ("+(x.campaign_status||"unknown status")+")"+
    (Number(x.follow_up_number)>0?" · older follow-up":"");
   examples.append(p);
  }
  if(!data.sample_is_complete){
   const extra=document.createElement("p");extra.textContent="Only the oldest 25 at-risk draft references are listed; the count covers the entire database.";examples.append(extra);
  }
 }else line(drafts,"Older unreleased drafts:","No older ready drafts without a delivery attempt were found at this readback time.");
 audit=data;
}
async function verify(){
 if(!root||loading)return;
 loading=true;hold.disabled=true;refresh.disabled=true;
 summary.textContent="Checking Run108 IDs and older draft risks in the signed-in Production database…";
 const result=await Promise.allSettled([
  readJSON("/api/crm/national-research-sync"),
  readJSON("/api/crm/acquisition-production-audit")
 ]);
 const [a,b]=result;
 if(a.status==="fulfilled"){try{paintRun108(a.value);}catch(e){research.textContent=e.message;}}
 else research.textContent="Run108 database readback not verified: "+String(a.reason?.message||a.reason);
 if(b.status==="fulfilled"){try{paintDrafts(b.value);}catch(e){audit=null;drafts.textContent=e.message;}}
 else{audit=null;drafts.textContent="Older draft database audit not verified: "+String(b.reason?.message||b.reason);examples.replaceChildren();}
 const fully=a.status==="fulfilled"&&b.status==="fulfilled"&&audit!==null;
 summary.textContent=fully?"Both reports read from the live Production CRM. No data changed.":"One or both live checks failed. Do not assume any missing count is zero.";
 status.textContent=fully?"Reports checked. Holding drafts requires a separate owner action; nothing is sent by this panel.":"Production verification is incomplete. Check owner sign-in before relying on this report.";
 loading=false;refresh.disabled=false;
}
refresh?.addEventListener("click",()=>void verify());
hold?.addEventListener("click",async()=>{
 if(!audit||loading||Number(audit.drafts?.older_ready_without_delivery_attempt||0)<1)return;
 const n=Number(audit.drafts.older_ready_without_delivery_attempt);
 if(!window.confirm("Hold "+n+" older ready-to-send draft(s) that lack individual release evidence and have no delivery attempt? This prevents the normal sender from selecting them. Already attempted or individually approved drafts will not be changed. Some older follow-ups will need a separate manual review before they can be released. No emails are sent by this action."))return;
 loading=true;hold.disabled=true;refresh.disabled=true;
 status.textContent="Applying the safeguarded Production hold…";
 try{
  const response=await readJSON("/api/crm/acquisition-production-audit",{
   method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({action:"hold_unreleased_older_drafts",owner_confirms_hold:true})
  });
  if(!Number.isSafeInteger(response.changed)||response.changed<0)throw Error("The CRM did not verify the number of changed drafts.");
  paintDrafts(response);
  status.textContent=count(response.changed)+" older unreleased draft(s) held in Production. No message sent or campaign activated. Check remaining held follow-ups individually.";
  document.dispatchEvent(new CustomEvent("ewm:acquisition-audit-changed"));
 }catch(e){
  status.textContent="The hold action could not be verified: "+String(e.message||e)+". Refresh the report before any further action.";
 }finally{loading=false;refresh.disabled=false;}
});
for(const name of ["ewm:national-research-imported","ewm:research-contact-reviewed","ewm:contact-basis-reviewed"])
 document.addEventListener(name,()=>void verify());
if(root)void verify();
