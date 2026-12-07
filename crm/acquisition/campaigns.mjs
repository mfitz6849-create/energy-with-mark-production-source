// Owner-facing AI campaign direction. No prospect records or email permissions are edited here.
import {existingCampaignLabel,existingCampaignEvidence,existingCampaignSyncEvidence} from "./campaign-status.mjs";
const $=id=>document.getElementById(id);
const el=(tag,content,cls)=>{const node=document.createElement(tag);if(content!==undefined&&content!==null)node.textContent=String(content);if(cls)node.className=cls;return node};
const format=day=>day?new Date(day+"T12:00:00Z").toLocaleDateString("en-AU",{timeZone:"Australia/Melbourne",day:"numeric",month:"short",year:"numeric"}):"Not confirmed";
const status=x=>{$("campaign-status").textContent=x};
let current=null,loading=0;
const isLive=c=>["active","research"].includes(c.status);
const melbourneToday=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
const shownCycle=c=>c.next_cycle&&melbourneToday()>=c.next_cycle.starts?c.next_cycle:c.cycle;
async function api(path,body){
 const res=await fetch(path,{method:body?"POST":"GET",credentials:"same-origin",cache:"no-store",
  headers:{accept:"application/json",...(body?{"content-type":"application/json"}:{})},
  ...(body?{body:JSON.stringify(body)}:{})});
 if(res.redirected||!(res.headers.get("content-type")||"").includes("application/json"))
  throw Error("Sign in to your owner CRM and refresh.");
 const data=await res.json().catch(()=>({}));
 if(!res.ok||!data.ok)throw Error(data.error||"This campaign information could not be verified.");
 return data;
}
async function verifyCampaignAuthority(plan){
 const campaigns=(plan?.campaigns||[]).filter(c=>!c.existing&&isLive(c));
 const results=await Promise.allSettled(campaigns.map(c=>
  api("/api/crm/campaign-approval-queue?campaign_id="+encodeURIComponent(c.id)+"&summary=1")));
 for(let i=0;i<campaigns.length;i++){
  const campaign=campaigns[i],result=results[i];
  campaign.outreach_authority_verified=result.status==="fulfilled";
  if(result.status!=="fulfilled"){
   campaign.outreach_authority_active=false;
   continue;
  }
  const item=result.value.campaigns?.find(x=>x.campaign_id===campaign.id);
  campaign.outreach_authority_active=item?.has_outreach_authority===true;
  campaign.outreach_authority_expires_at=item?.policy?.expires_at||null;
  campaign.outreach_authority_daily_limit=Number(item?.policy?.max_daily_drafts||0)||null;
  campaign.outreach_authority_total_limit=null; // historical cap is retired
 }
}
async function save(action,extra={}){
 if(!current)throw Error("Campaign directions have not loaded.");
 const updated=await api("/api/crm/campaign-directions",{
  expected_revision:current.revision,action,...extra
 });
 await verifyCampaignAuthority(updated.plan);
 current=updated.plan;render(updated);
 if(action==="edit_message"){
  const rec=updated.draft_reconciliation;
  status(rec?.status==="reconciled_unsent_only"?
   "Campaign message saved. "+Number(rec.refreshed||0)+" unsent draft(s) refreshed and held for review. "+
    Number(rec.held||0)+" other draft(s) held. No emails sent or authorisations changed.":
   "Campaign message saved. Some older unsent drafts need reconciliation; the sender blocks outdated copy. No email sent.");
 }else status(updated.note||"Saved. No email was sent and sending authorisations were not changed.");
 return updated;
}
const p=(str,cls)=>el("p",str,cls);
function drawCampaign(c,receipts){
 const box=el("article",undefined,"campaign-item");box.id="campaign-"+c.id;
 const heading=el("div",undefined,"campaign-item-head");
 heading.append(el("h3",c.name),el("span",c.existing?existingCampaignLabel(c.live_crm):c.status==="research"?"Research preparation":c.status==="active"?"Active":c.status==="paused"?"Paused":"Finished","campaign-state"));
 box.append(heading,p(c.description||c.audience,"muted"));
 const figures=el("div",undefined,"campaign-fields");const cycle=shownCycle(c);
 const authorityLabel=c.existing?"Existing sender authority unchanged":
  !c.outreach_authority_verified?"Live approval not verified":
  c.outreach_authority_active?"Live campaign approval verified":"No active campaign approval verified";
 figures.append(p("Research allocation: "+c.research_share+"%","campaign-fact"),
  p("Outreach allocation: "+c.send_share+"% · "+authorityLabel,"campaign-fact"),
  p("30-day cycle: "+format(cycle.starts)+" – "+format(cycle.expires)+" (end exclusive)","campaign-fact"),
  p("Review on Today: "+format((c.next_cycle||c.cycle).review_due),"campaign-fact"));
 if(c.existing){
  figures.append(p(existingCampaignEvidence(c.live_crm),"campaign-fact"));
  const lastSync=existingCampaignSyncEvidence(c.live_crm);
  if(lastSync)figures.append(p(lastSync,"muted"));
 }
 if(c.outreach_authority_active)figures.append(p("Campaign approval through "+format(c.outreach_authority_expires_at?.slice(0,10))+
   " - "+(c.outreach_authority_daily_limit||"Existing")+" automated drafts/day; no cumulative prepared-draft limit. Actual sending keeps its separate daily limit and contact safeguards.","campaign-fact"));
 if(c.next_cycle&&melbourneToday()<c.next_cycle.starts)figures.append(p("Next approved cycle: "+format(c.next_cycle.starts)+" – "+format(c.next_cycle.expires),"campaign-fact"));
 box.append(figures);
 if(c.grant?.source){
  const link=el("a","Official Game On funding update");link.href=c.grant.source;link.target="_blank";link.rel="noopener noreferrer";
  box.append(link,p(c.grant.status,"muted"),p("First 30 days: council/property-owner approvals, early club discussions and project readiness; do not assume grant eligibility or an award.","muted"));
 }
 const relevant=Array.isArray(receipts)?receipts.filter(r=>r.campaign_id===c.id):[];
 if(relevant.length)box.append(p(relevant.length+" visible private research receipt(s); latest "+format(relevant[0].received_at?.slice(0,10)),"campaign-fact"));
 const actions=el("div",undefined,"campaign-actions");
 const researchDetails=el("details",undefined,"campaign-review");
 researchDetails.append(el("summary","View researched organisations"));
 const researchOutput=el("div",undefined,"campaign-review-brief");
 researchDetails.append(researchOutput);
 researchDetails.addEventListener("toggle",async()=>{
  if(!researchDetails.open)return;
  researchOutput.replaceChildren(p("Checking private research receipts…","muted"));
  try{
   const result=await api("/api/crm/campaign-research?campaign_id="+encodeURIComponent(c.id));
   researchOutput.replaceChildren();
   if(!result.items?.length){
    researchOutput.append(p("No campaign-specific research packets have been verified yet. Existing generic outreach may be arriving through the older V1 handoff.","muted"));
   }
   for(const item of result.items||[]){
    const article=el("article",undefined,"campaign-researched-organisation");
    article.append(el("strong",item.business),p(item.why,"muted"),p("Next step: "+item.next_step,"campaign-fact"));
    if(item.source_url){
     const a=el("a","Open source");a.href=item.source_url;a.target="_blank";a.rel="noopener noreferrer";article.append(a);
    }
    article.append(p("Checked: "+item.checked_at+" · Research only — not cleared to email","muted"));
    researchOutput.append(article);
   }
   if(result.limited)researchOutput.append(p("Showing a limited recent sample. Older private research remains retained.","muted"));
  }catch(e){
   researchOutput.replaceChildren(p(e.message||"Research receipts unavailable; do not assume none exist.","muted"));
  }
 });
 box.append(researchDetails);
 if(!c.existing){
  const approval=el("details",undefined,"campaign-review");approval.id="approve-"+c.id;
  approval.append(el("summary","Approve campaign outreach"));
  const area=el("div",undefined,"campaign-review-brief");
  approval.append(area);
  approval.addEventListener("toggle",async()=>{
   if(!approval.open)return;
   await fillCampaignApproval(area,c);
  });
  box.append(approval);
 }
 const details=el("details",undefined,"campaign-review");details.id="review-"+c.id;
 const title=el("summary","Review results and next decision");
 details.append(title);
 const brief=el("div",undefined,"campaign-review-brief");
 details.append(brief);
 details.addEventListener("toggle",async()=>{
  if(!details.open)return;
  brief.replaceChildren(p("Checking saved campaign results…","muted"));
  try{
   const review=await api("/api/crm/campaign-review?campaign_id="+encodeURIComponent(c.id));
   brief.replaceChildren();
   brief.append(el("h4","What actually happened this cycle"));
   const x=review.metrics||{};
   const rows=[["Emails recorded sent",x.sent],
    ["Replies recorded",x.reply_received],["Declined",x.declined],["Unsubscribes",x.unsubscribed],
    ["Appointments booked",x.consultation_booked],["Assessments requested",x.assessment_requested],
    ["Customers won",x.customer_won],["Bounces or provider blocks",(x.bounce||0)+(x.provider_blocked||0)]];
   for(const [name,v] of rows)brief.append(p(name+": "+(typeof v==="number"?v:"Not verified"),"campaign-result-row"));
   const engagement=review.engagement||{};
   brief.append(el("h4","Opens, clicks and enquiries"));
   if(engagement.tracking_available){
    const pct=v=>typeof v==="number"?v.toFixed(1)+"%":"Not enough tracked sends";
    const signals=[
     ["Emails with first-party tracking",engagement.tracked_sends],
     ["Estimated open signals",engagement.open_signals],
     ["Estimated open-signal rate",pct(engagement.open_signal_rate_pct)],
     ["Potential privacy-proxy opens",engagement.proxy_opens],
     ["Likely human clicks",engagement.likely_clicks],
     ["Estimated click rate",pct(engagement.likely_click_rate_pct)],
     ["Known scanner clicks excluded",engagement.scanner_clicks],
     ["Website enquiries matched by email",engagement.website_enquiries_attributed],
     ["Assessment requests matched by email",engagement.assessment_requests_attributed]
    ];
    for(const [label,value] of signals)brief.append(p(label+": "+String(value),"campaign-result-row"));
    if(Array.isArray(engagement.variants)&&engagement.variants.length){
     brief.append(el("h4","Compare industry and subject styles"));
     for(const v of engagement.variants.slice(0,12))
      brief.append(p(v.sector+" · "+v.subject_style.replaceAll("_"," ")+" · "+v.cta_variant.replaceAll("_"," ")+
       ": "+v.tracked_sends+" tracked sends, "+v.open_signals+" open signals, "+v.likely_clicks+" likely clicks",
       "campaign-result-row"));
    }
    brief.append(p(engagement.interpretation||"Opens and clicks are estimates, not proof of inbox placement or a person reading.","muted"));
   }else brief.append(p("First-party engagement is not yet available. Older plain-text emails have no open-tracking data.","muted"));
   brief.append(el("h4","Recommendation and advice"),p(review.advice||"Review the actual outcomes and outstanding approvals before deciding.","muted"));
   brief.append(p("These are indexed CRM delivery and event records. An accepted send does not prove inbox delivery or a grant award.","muted"));
   if(c.grant)brief.append(p("Before Round 2 opens, prioritise council, property owner and club committee approvals. Check final rules when published.","muted"));
  }catch(e){
   brief.replaceChildren(p("Could not verify this campaign's results: "+(e.message||"Unavailable")+". Do not assume zero.","muted"));
  }
 });
 const message=el("details",undefined,"campaign-edit campaign-message-edit");
 message.id="message-"+c.id;
 message.append(el("summary","Edit Campaign Message"));
 const emailForm=el("form",undefined,"campaign-form");
 emailForm.append(p("Change this campaign's email once. The CRM applies it to future AI drafts. Club names and checked facts are personalised; the signature and unique unsubscribe link are added automatically.","muted"));
 const mail=c.email_message||{subject:"",body:"",revision:0};
 const subjectLabel=el("label","Email subject");
 const subjectInput=el("input");subjectInput.name="subject";subjectInput.maxLength=180;subjectInput.required=true;subjectInput.value=mail.subject||"";
 subjectLabel.append(subjectInput);emailForm.append(subjectLabel);
 const bodyLabel=el("label","Email body (signature and unsubscribe added automatically)");
 const bodyInput=el("textarea");bodyInput.name="body";bodyInput.rows=13;bodyInput.maxLength=5000;bodyInput.required=true;bodyInput.value=mail.body||"";
 bodyLabel.append(bodyInput);emailForm.append(bodyLabel);
 emailForm.append(p(c.id==="f6b74e38-48ae-472e-94ac-e4e8075f4102"?
  "Game On personalisation uses a source-verified club fact. If no suitable fact is available, the message stays held for research; contact-readiness rules do not change.":
  "Personalisation: {{club_name}}, {{first_name}}, {{verified_fact_sentence}}, {{site_url}}. Missing verified facts are omitted, never invented.","muted"));
 const preview=el("pre",undefined,"campaign-email-preview");preview.hidden=true;
 const buttons=el("div",undefined,"campaign-actions");
 const show=el("button","Preview example");show.type="button";
 show.addEventListener("click",()=>{
  const values={club_name:"Example Sporting Club",first_name:"there",verified_fact_sentence:"",site_url:"https://energywithmark.com.au/"};
  const substitute=x=>String(x).replace(/{{(club_name|first_name|verified_fact_sentence|site_url)}}/g,(_,k)=>values[k]).replace(/\n{3,}/g,"\n\n");
  preview.textContent="Subject: "+substitute(subjectInput.value)+"\n\n"+substitute(bodyInput.value)+
   "\n\n[Approved Energy With Mark signature]\n[Unique recipient unsubscribe link]";
  preview.hidden=false;
 });
 let savedPreviewButton=null;
 if(c.id==="f6b74e38-48ae-472e-94ac-e4e8075f4102"){
  savedPreviewButton=el("button","Test new Game On V2 generation (preview only)");
  savedPreviewButton.type="button";
  savedPreviewButton.addEventListener("click",async()=>{
   savedPreviewButton.disabled=true;
   preview.textContent="Running a read-only V2 test with the current eligible Game On record…";
   preview.hidden=false;
   try{
    const result=await api("/api/crm/campaign-message-preview?campaign_id="+encodeURIComponent(c.id)+"&test_v2=1");
    const checks=Object.entries(result.checks||{}).map(([key,value])=>key+": "+(value?"PASS":"FAIL")).join(" · ");
    preview.textContent="PREVIEW ONLY — no email sent, prospect created or record saved.\n"+
     "V2 path: "+(result.generation_path||"not verified")+"\n"+
     "Test batch: "+(result.test_batch_id||"not supplied")+" · Direction revision: "+result.instruction_revision+
     " · Message revision: "+result.template_revision+"\n"+
     "Existing draft: "+result.draft_id+" · Existing prospect: "+result.prospect_id+"\n"+
     "Recipient: "+result.organization_name+" <"+result.contact_email+">\n"+
     "Source: "+(result.source_url||"not recorded")+"\n"+
     "Checks: "+checks+"\n\n"+
     "Subject: "+result.subject+"\n\n"+result.body;
   }catch(e){preview.textContent="Preview unavailable: "+(e.message||"Could not verify the saved draft.");}
   finally{savedPreviewButton.disabled=false;}
  });
 }
 const commit=el("button","Save & Apply","primary");commit.type="submit";
 buttons.append(show);if(savedPreviewButton)buttons.append(savedPreviewButton);buttons.append(commit);emailForm.append(buttons,preview);
 emailForm.addEventListener("submit",async event=>{
  event.preventDefault();commit.disabled=true;
  try{await save("edit_message",{campaign_id:c.id,expected_message_revision:Number(mail.revision||0),
   subject:subjectInput.value,body:bodyInput.value});}
  catch(e){status(e.message||"Campaign message was not saved.");commit.disabled=false;}
 });
 message.append(emailForm);box.append(message);
 const edit=el("details",undefined,"campaign-edit");
 edit.append(el("summary","Modify campaign direction"));
 const form=el("form",undefined,"campaign-form");
 const makeField=(label,value,field,rows=0)=>{
  const l=el("label",label),input=el(rows?"textarea":"input");
  input.name=field;if(rows)input.rows=rows;input.value=value;input.maxLength=field==="audience"?240:2000;
  l.append(input);form.append(l);
 };
 makeField("Audience",c.audience,"audience");
 makeField("AI instructions and priorities",c.instructions,"instructions",5);
 const modeLabel=el("label","How to plan");
 const mode=el("select");mode.name="mode";
 for(const item of [["ai","AI-designed and optimised"],["manual","My direction, AI executes"]]){
  const option=el("option",item[1]);option.value=item[0];option.selected=c.mode===item[0];mode.append(option);
 }
 modeLabel.append(mode);form.append(modeLabel);
 const submit=el("button","Save changes","primary");submit.type="submit";
 form.append(submit);
 form.addEventListener("submit",async event=>{
  event.preventDefault();submit.disabled=true;
  try{
   const data=new FormData(form);
   await save("modify",{campaign_id:c.id,audience:String(data.get("audience")||""),
    instructions:String(data.get("instructions")||""),mode:String(data.get("mode")||"ai")});
  }catch(e){status(e.message||"Changes were not saved.")}finally{submit.disabled=false}
 });
 edit.append(form);
 details.append(edit);
 const choices=el("div",undefined,"campaign-actions");
 const decide=(text,action,extra={})=>{
  const button=el("button",text);button.type="button";
  button.addEventListener("click",async()=>{
   button.disabled=true;
   try{await save(action,{campaign_id:c.id,...extra})}
   catch(e){status(e.message||"Decision was not saved.");button.disabled=false}
  });
  choices.append(button);
 };
 if(isLive(c)&&(!c.next_cycle||melbourneToday()>=c.next_cycle.review_due))decide("Continue another 30 days","renew");
 if(!c.existing){
  if(isLive(c)){for(const action of ["pause","finish"]){
   const button=el("button",action==="pause"?"Pause campaign":"Finish campaign");
   button.type="button";button.addEventListener("click",async()=>{
    const allocations=current.campaigns.map(x=>({id:x.id,research_share:x.id===c.id?0:x.research_share,
     send_share:x.id===c.id?0:x.send_share}));
    const remaining=current.campaigns.filter(x=>x.id!==c.id&&isLive(x));
    if(!remaining.length){status("Keep at least one active research campaign before pausing this one.");return}
    const recipient=allocations.find(x=>x.id===remaining[0].id);
    recipient.research_share+=c.research_share;
    button.disabled=true;
    try{await save(action,{campaign_id:c.id,allocations})}catch(e){status(e.message||"Could not change status.");button.disabled=false}
   });choices.append(button);
  }}
  else{
   const button=el("button","Resume research");
   button.type="button";button.addEventListener("click",async()=>{
    const allocations=current.campaigns.map(x=>({id:x.id,research_share:x.research_share,send_share:x.send_share}));
    button.disabled=true;
    try{await save("resume",{campaign_id:c.id,allocations})}catch(e){status(e.message||"Could not resume.");button.disabled=false}
   });choices.append(button);
  }
 }else{
  const link=el("a","Existing live sending controls","btn");
  link.href="/crm/acquisition/advanced/#view=campaigns";choices.append(link);
 }
 details.append(choices);
 box.append(details);
 return box;
}

async function fillCampaignApproval(area,c){
 area.replaceChildren(p("Checking finished email samples and previous approval…","muted"));
 let data;
 try{data=await api("/api/crm/campaign-approval-queue?campaign_id="+encodeURIComponent(c.id))}
 catch(e){area.replaceChildren(p("Cannot confirm approval readiness: "+(e.message||"Unavailable"),"muted"));return}
 const item=data.campaigns?.[0];
 area.replaceChildren();
 if(!item){area.append(p("This campaign is not currently eligible for a new outreach decision.","muted"));return}
 if(item.has_outreach_authority){
  area.append(p("Outreach approved for this exact campaign. The existing sender still checks all contact restrictions, current approval and daily limits.","campaign-active"));
  area.append(p("Authorisation ends: "+format(item.policy?.expires_at?.slice(0,10))+" · Current sending share: "+c.send_share+"%.","muted"));
  return;
 }
 if(!item.samples_ready&&!item.activation_pending){
  area.append(p("AI is still preparing the first complete, qualified emails. Research does not authorise contact. The approval job will appear on Today when samples are available.","muted"));
  return;
 }
 const priorApprovals=(item.samples||[]).filter(x=>x.previously_approved).length;
 area.append(el("h4",item.activation_pending?"Complete saved campaign authorisation":
  priorApprovals?"Authorise campaign outreach using your approved email":"Review the actual emails before approving"));
 if(priorApprovals)area.append(p(priorApprovals+" exact email example(s) already approved individually. Their approvals will be reused without another draft or approval. You are deciding whether to authorise future emails in this campaign.","campaign-active"));
 area.append(p("Audience: "+c.audience,"campaign-fact"));
 area.append(p("Campaign purpose: "+(c.description||c.instructions),"campaign-fact"));
 area.append(p("Scope: one evidenced industry sector, the campaign's defined offer and the approved examples. This never authorises other campaigns.","muted"));
 area.append(p("Existing approval limits: up to 20 new automatic drafts per day, 120 in the 30-day authority; the Lark mailbox cap and actual sending share may be lower.","muted"));
 const selected=[];
 const sector=item.samples?.[0]?.sector;
 const scopedSamples=(item.samples||[]).filter(x=>x.sector===sector).slice(0,10);
 const excluded=(item.samples||[]).length-scopedSamples.length;
 if(excluded)area.append(p(excluded+" sample(s) are from a different industry sector. The existing approval policy permits one sector per campaign scope; those emails remain held until separately authorised.","muted"));
 if(sector)area.append(p("Approval sector: "+sector,"campaign-fact"));
 for(const sample of scopedSamples){
  const box=el("div",undefined,"campaign-email-sample");
  box.append(el("strong",sample.organization+" · "+sample.email),
   p("Sector: "+sample.sector+" · Evidence recorded: "+(sample.evidence_recorded?"Yes":"Not independently verified")+
    (sample.previously_approved?" · Individually approved — not proof of sending":" · Held for review"),"muted"),
   p("Subject: "+sample.subject,"campaign-fact"));
  const full=el("pre",sample.body,"campaign-email-copy");box.append(full);
  if(sample.source_url){
   const link=el("a","View research source");link.href=sample.source_url;link.target="_blank";link.rel="noopener noreferrer";box.append(link);
  }
  if(sample.body_sha256&&sample.id)selected.push({id:sample.id,body_sha256:sample.body_sha256});
  area.append(box);
 }
 if(!item.activation_pending&&!selected.length){
  area.append(p("No completed email sample is available. AI preparation must finish before you can approve.","muted"));
  return;
 }
 const form=el("form",undefined,"campaign-form");
 const label=el("label","Campaign share of allowed outgoing emails (%)");
 const share=el("input");share.type="number";share.min=1;share.max=100;share.step=5;
 const generic=current.campaigns.find(x=>x.existing);
 const maxShare=(generic?.send_share||0)+Number(c.send_share||0);
 share.value=String(c.send_share>0?c.send_share:Math.min(50,maxShare));
 share.max=String(Math.min(100,maxShare));
 label.append(share);form.append(label);
 const agreeLabel=el("label",undefined,"campaign-consent");
 const ack=el("input");ack.type="checkbox";ack.required=true;
 agreeLabel.append(ack,el("span",item.activation_pending?
  "I confirm the already approved campaign scope and authorise its allocated share of outbound sending.":
  priorApprovals?
   "I confirm my previous email approval and now explicitly authorise future Game On outreach for this audience, offer and 30-day scope, subject to current contact and sending safeguards.":
   "I have reviewed these complete emails and approve this campaign's audience, offer, 30-day scope and future personalised messages within the stated limits."));
 form.append(agreeLabel);
 const button=el("button",item.activation_pending?"Activate approved campaign":"Authorise this campaign outreach","primary");
 button.type="submit";form.append(button);
 const message=el("p",undefined,"muted");message.setAttribute("role","status");message.setAttribute("aria-live","polite");form.append(message);
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!ack.checked){message.textContent="Read the exact messages and tick the confirmation first.";return}
  const pct=Number(share.value);
  const existing=current.campaigns.find(x=>x.existing);
  if(!Number.isInteger(pct)||pct<1||pct>100||!existing||
   pct>existing.send_share+Number(c.send_share||0)){
   message.textContent="Choose a valid share from the available existing sending allocation.";return
  }
  button.disabled=true;
  let approved=false;
  try{
   if(!item.activation_pending){
    // One owner click; the existing D1 approval checks every exact body hash.
    await api("/api/crm/campaign-autopilot",{
     action:"approve_campaign",campaign_id:c.id,samples:selected,
     confirm_autonomous_future_drafts:true
    });
    approved=true;
   }
   const oldShares=current.campaigns.map(x=>({id:x.id,research_share:x.research_share,send_share:x.send_share}));
   const existingAllocation=oldShares.find(x=>x.id===existing.id);
   const newAllocation=oldShares.find(x=>x.id===c.id);
   existingAllocation.send_share=existing.send_share+c.send_share-pct;
   newAllocation.send_share=pct;
   await save("authorize_outreach",{campaign_id:c.id,allocations:oldShares});
   status("Campaign authorised and its sending allocation saved. Previously approved emails were not duplicated. No email was sent by this action.");
  }catch(e){
   message.textContent=(approved?
    "Your exact email approval was saved, but sending remains blocked until the allocation is confirmed. ":
    "No new campaign authority was recorded. ")+(e.message||"Save failed.")+" Refresh to review the current decision.";
   button.disabled=false;
  }
 });
 area.append(form);
}

function render(data){
 current=data.plan;
 const receipts=data.receipts||[];
 const list=$("campaign-list");list.replaceChildren();
 for(const c of current.campaigns)list.append(drawCampaign(c,receipts));
 const approveId=location.hash.startsWith("#approve-")?location.hash.slice(1):null;
 const selected=location.hash.startsWith("#campaign-")?location.hash.slice(1):null;
 const editMessageId=location.hash.startsWith("#message-")?location.hash.slice(1):null;
 if(editMessageId){
  const focused=document.getElementById(editMessageId);
  if(focused){focused.open=true;focused.scrollIntoView({block:"start",behavior:"auto"});}
 }else if(approveId){
  const focused=document.getElementById(approveId);
  if(focused){focused.open=true;focused.scrollIntoView({block:"start",behavior:"auto"});}
 }else if(selected){
  const focused=document.getElementById(selected);
  if(focused){const detail=focused.querySelector(".campaign-review");if(detail)detail.open=true;
   focused.scrollIntoView({block:"start",behavior:"auto"});}
 }
 $("campaign-task-instructions").value=data.task_instructions||"";
 $("campaign-task-info").textContent=(data.needs_task_update?"Action needed: update the EXISTING National Prospect Intelligence task with version ":"Existing National Prospect Intelligence task instructions confirmed at version ")+current.revision+". No new scheduled task should be created.";
 const allocation=$("allocation-fields");allocation.replaceChildren();
 for(const c of current.campaigns.filter(isLive)){
  const label=el("label",c.name);
  const input=el("input");input.type="number";input.name=c.id;
  input.min="0";input.max="100";input.step="5";input.value=String(c.research_share);
  input.required=true;
  label.append(input,el("small","Research share (%)","muted"));allocation.append(label);
 }
 updateTotal();
}
function updateTotal(){
 const total=[...$("allocation-fields").querySelectorAll("input")].reduce((n,x)=>n+Number(x.value||0),0);
 $("allocation-total").textContent="Allocated: "+total+"% of research capacity"+(total===100?" · Ready to save":" · Must equal 100% before saving");
}
async function load(){
 const seq=++loading;status("Checking campaign directions and research receipts…");
 const [planResult,receiptResult]=await Promise.allSettled([
  api("/api/crm/campaign-directions"),api("/api/crm/campaign-receipts")]);
 if(seq!==loading)return;
 if(planResult.status==="rejected"){status(planResult.reason?.message||"Could not check campaigns.");return}
 const data=planResult.value;
 if(receiptResult.status==="fulfilled"){
  data.receipts=receiptResult.value.receipts;
  const rs=receiptResult.value.receipts||[];
  $("campaign-receipts").replaceChildren(
   p(rs.length?rs.length+" recent accepted private research packets were found.":"No V2 campaign research receipts were found in the checked private store.","muted"));
 }else $("campaign-receipts").textContent="Research receipt store could not be verified.";
 await verifyCampaignAuthority(data.plan);
 if(seq!==loading)return;
 render(data);
  const gameOn=data.plan.campaigns.find(c=>c.id==="f6b74e38-48ae-472e-94ac-e4e8075f4102");
  status(!gameOn?.outreach_authority_verified?
   "Campaign directions loaded. Game On authority could not be checked; sending status is not assumed.":
   gameOn.outreach_authority_active?
    "Campaign directions loaded. Game On approval and expiry were checked against the current campaign approval record; sending still follows its existing limits and safeguards.":
    "Campaign directions loaded. No current Game On sending approval was confirmed; research and sending remain separate.");
}
$("campaign-new-toggle").addEventListener("click",()=>{
 const form=$("campaign-create");form.hidden=!form.hidden;
 if(!form.hidden)form.querySelector("input[name=name]").focus();
});
$("campaign-create-cancel").addEventListener("click",()=>{$("campaign-create").hidden=true});
$("campaign-create").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector("button[type=submit]"),d=new FormData(form);
 button.disabled=true;$("campaign-create-result").textContent="Saving a research-only campaign…";
 try{
  await save("create",{mode:d.get("mode"),name:d.get("name"),audience:d.get("audience"),
   instructions:d.get("instructions"),description:String(d.get("instructions")||"").slice(0,500)});
  form.reset();form.hidden=true;
  $("campaign-create-result").textContent="Campaign saved. Adjust its research share below. No outreach was authorised.";
 }catch(err){$("campaign-create-result").textContent=err.message||"Campaign was not saved";}
 finally{button.disabled=false}
});
$("allocation-fields").addEventListener("input",updateTotal);
$("allocation-form").addEventListener("submit",async event=>{
 event.preventDefault();const entries=[...$("allocation-fields").querySelectorAll("input")];
 const research=new Map(entries.map(x=>[x.name,Number(x.value)]));
 if([...research.values()].reduce((a,b)=>a+b,0)!==100){$("allocation-result").textContent="Shares must add to 100%.";return}
 const allocations=current.campaigns.map(c=>({id:c.id,research_share:isLive(c)?research.get(c.id)||0:0,send_share:c.send_share}));
 try{await save("allocate",{allocations});$("allocation-result").textContent="Research shares saved. Existing sender permissions unchanged."}
 catch(e){$("allocation-result").textContent=e.message||"Allocations were not saved"}
});
$("campaign-copy-instructions").addEventListener("click",async()=>{
 const area=$("campaign-task-instructions");
 try{await navigator.clipboard.writeText(area.value);$("campaign-copy-status").textContent="Copied. Update the existing scheduled task, not a new one.";}
 catch{area.focus();area.select();$("campaign-copy-status").textContent="Select and copy the highlighted instructions."}
});
$("campaign-confirm-task-updated").addEventListener("click",async()=>{
 try{await save("confirm_task_updated",{confirmed:true});$("campaign-copy-status").textContent="Existing task update recorded."}
 catch(e){$("campaign-copy-status").textContent=e.message||"Update not recorded."}
});
$("campaign-refresh").addEventListener("click",()=>void load());
if(location.hash.startsWith("#view="))location.replace("/crm/acquisition/advanced/"+location.hash);
else void load();
