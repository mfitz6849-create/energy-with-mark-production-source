// Simple owner decisions: original backend is still the ONLY approval authority.
// No automatic email sending, fact attestations, consent changes or campaign activation.
const root=document.getElementById("owner-outreach-decisions");
if(root){
 const $=id=>document.getElementById(id);
 const make=(tag,text,klass)=>{
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=String(text);
  if(klass)el.className=klass;
  return el;
 };
 const status=$("owner-outreach-status"),count=$("owner-outreach-count"),
   list=$("owner-outreach-list"),refresh=$("owner-outreach-refresh");
 const endpoint="/api/crm/acquisition-workspace";
 const launchEndpoint="/api/crm/acquisition-launch";
 const campaignAutoEndpoint="/api/crm/campaign-autopilot";
 const launchBox=make("section",undefined,"owner-outreach-launch-status");
 const launchHeading=make("h3","First campaign readiness");
 const launchInfo=make("p","Checking the live CRM records and campaigns…");
 launchInfo.setAttribute("role","status");
 const launchButton=make("button","Prepare the first eligible emails","owner-outreach-refresh");
 launchButton.type="button";launchButton.disabled=true;
 const launchOutcome=make("p","");
 const approveBatch=make("button","Approve all displayed emails","owner-outreach-approve");
 approveBatch.type="button";approveBatch.hidden=true;
 const campaignStatus=make("p","Checking campaign operations…");
 campaignStatus.setAttribute("role","status");
 const pauseCampaign=make("button","Pause campaign","owner-outreach-refresh");
 pauseCampaign.type="button";pauseCampaign.hidden=true;
 let activePolicyId=null;
 launchBox.append(launchHeading,launchInfo,launchButton,launchOutcome,campaignStatus,pauseCampaign);
 list.parentNode.insertBefore(launchBox,list);
 list.after(approveBatch);
 const policyNote=make("p","Campaign autopilot: approving the displayed first examples also approves up to 10 new drafts a day (maximum 40), for 30 days, using the same industry, offer and email style. The system still checks current consent evidence, prior email history and opt-outs. A different offer or audience needs your approval.","owner-outreach-send-warning");
 const approveCampaign=make("button","Approve new campaign scope (no immediate send)","owner-outreach-approve");
 approveCampaign.type="button";approveCampaign.hidden=true;
 const approvalReadback=make("p","","owner-outreach-note");
 approvalReadback.setAttribute("role","status");
 approveBatch.after(policyNote,approveCampaign,approvalReadback);
 policyNote.hidden=true;
 approvalReadback.hidden=true;
 let latestMatching=[];
 async function launchRequest(method="GET",body){
  const r=await fetch(launchEndpoint,{method,credentials:"same-origin",cache:"no-store",
   headers:{"accept":"application/json",...(body?{"content-type":"application/json"}:{})},
   body:body?JSON.stringify(body):undefined});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(data.error||data.reason||"Campaign readiness is unavailable.");
  return data;
 }
 launchButton.addEventListener("click",async()=>{
  if(busy||loading)return;busy=true;launchButton.disabled=true;refresh.disabled=true;
  launchOutcome.textContent="Preparing up to 10 eligible messages. Nothing is being sent.";
  try{
   const d=await launchRequest("POST",{action:"prepare_first_batch"});
   launchOutcome.textContent=d.prepared?
    d.prepared+" new emails prepared for review. Nothing was sent.":
    (d.reason||"No new eligible drafts. See the research and contact basis counts above.");
  }catch(e){launchOutcome.textContent=e instanceof Error?e.message:"Preparation could not be completed.";}
  finally{busy=false;refresh.disabled=false;await load();}
 });
 approveBatch.addEventListener("click",async()=>{
  if(busy||loading||approveBatch.disabled||approveBatch.hidden||!latestMatching.length)return;busy=true;approveBatch.disabled=true;refresh.disabled=true;
  let approved=0,failed=0;
  launchOutcome.textContent="Rechecking and saving approval for the exact emails displayed above…";
  for(const d of latestMatching){
   try{
    const response=await request("POST",{action:"approve_prepared_draft",draft_id:d.id,
     expected_body_sha256:d.body_sha256,owner_acknowledges_possible_automatic_send:true});
    if(response.status==="review_ready"&&response.approved_by_owner===true&&response.mail_sent===false)approved++;
    else failed++;
   }catch{failed++;}
  }
  launchOutcome.textContent=approved+" emails approved for potential scheduling; "+failed+" kept held. This is not proof of sending.";
  busy=false;refresh.disabled=false;await load();
 });

 pauseCampaign.addEventListener("click",async()=>{
  if(busy||loading||pauseCampaign.disabled||pauseCampaign.hidden||!activePolicyId)return;
  busy=true;pauseCampaign.disabled=true;refresh.disabled=true;
  try{
   const r=await fetch(campaignAutoEndpoint,{method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"content-type":"application/json",accept:"application/json"},
    body:JSON.stringify({action:"pause_campaign",campaign_id:activePolicyId,confirm_pause:true})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok||d.status!=="paused")throw Error(d.error||"The campaign could not be paused.");
   launchOutcome.textContent="Campaign paused. No further automated sends are authorised.";
  }catch(e){launchOutcome.textContent=e instanceof Error?e.message:"Campaign pause failed.";}
  finally{busy=false;refresh.disabled=false;await load();}
 });
 approveCampaign.addEventListener("click",async()=>{
  if(busy||loading||approveCampaign.disabled||approveCampaign.hidden||latestMatching.length<1)return;
  const sample=latestMatching.map(d=>({id:d.id,body_sha256:d.body_sha256}));
  busy=true;approveCampaign.disabled=true;refresh.disabled=true;
  launchOutcome.textContent="Rechecking that no campaign approval already exists…";
  try{
   const check=await fetch(campaignAutoEndpoint,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   const existing=await check.json().catch(()=>({}));
   if(!check.ok||!Array.isArray(existing.policies))throw Error("Campaign approval could not be checked. No new approval was requested.");
   if(existing.policies.some(p=>p.campaign_id===latestMatching[0].campaign_id))
    throw Error("This campaign already has an approval record. No second approval was requested.");
   launchOutcome.textContent="Recording one campaign approval for these exact full examples and the stated future limits…";
   const r=await fetch(campaignAutoEndpoint,{method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"content-type":"application/json",accept:"application/json"},
    body:JSON.stringify({action:"approve_campaign",campaign_id:latestMatching[0].campaign_id,samples:sample,
     confirm_autonomous_future_drafts:true})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok||!d.release_recorded)throw Error(d.error||"The campaign was not authorised. No email send is assumed.");
   launchOutcome.textContent="Approved "+d.approved_samples+" first emails. This "+d.sector+
    " campaign may prepare up to "+d.daily_auto_draft_cap+" new emails per day through "+d.expires_at.slice(0,10)+
    ". Sending remains subject to the real Lark and consent checks.";
  }catch(e){launchOutcome.textContent=e instanceof Error?e.message:"Approval failed. Messages remain held.";}
  finally{busy=false;refresh.disabled=false;await load();}
 });
 let busy=false,loading=false;
 async function request(method="GET",payload){
  const r=await fetch(endpoint,{method,credentials:"same-origin",cache:"no-store",
   headers:{"accept":"application/json",...(payload?{"content-type":"application/json"}:{})},
   body:payload?JSON.stringify(payload):undefined});
  if(r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
   throw Error("Please sign in to your business system and refresh.");
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(typeof data.error==="string"?data.error:"The saved email could not be checked.");
  return data;
 }
 const pending=d=>{
  if(!d||d.status!=="held"||d.delivery_status||Number(d.follow_up_number||0)!==0)return false;
  if(d.campaign_status!=="active")return false;
  try{const snapshot=JSON.parse(d.eligibility_snapshot_json||"{}");
   return snapshot.owner_approval_pending===true;
  }catch{return false}
 };
 const card=d=>{
  const item=make("article",undefined,"owner-outreach-item");
  const header=make("h3",d.organization_name||"Business email");
  const recipient=make("p","To: "+(d.contact_email||"Address unavailable"),"owner-outreach-recipient");
  const subject=make("p",undefined,"owner-outreach-subject");
  subject.append(make("strong","Subject: "),document.createTextNode(d.subject||"No subject"));
  // The complete exact saved message must be visible before approval. No
  // hidden preview, mandatory checkbox or second confirmation pop-up.
  const body=make("pre",d.body||"Message unavailable","owner-outreach-body owner-outreach-full-email");
  const warning=make("p",
   "Approve only if this recipient and email are correct. Approval may allow the authorised sending service to send it automatically later, after current contact, unsubscribe and suppression checks. This click is not proof of delivery.",
   "owner-outreach-send-warning");
  const actions=make("div",undefined,"owner-outreach-buttons");
  const approve=make("button","Approve this exact email for possible automatic sending","owner-outreach-approve");
  approve.type="button";
  approve.setAttribute("aria-label","Approve this exact email to "+(d.contact_email||"unverified recipient")+" for possible automatic sending");
  const query=make("button","Needs changes?","owner-outreach-change");
  query.type="button";
  const help=make("p","Keep this email held. Use All tools and records to correct the original recipient, source evidence or message, then review a new exact version. This button does not save a change request.","owner-outreach-note");
  help.hidden=true;
  query.addEventListener("click",()=>{help.hidden=!help.hidden;query.setAttribute("aria-expanded",String(!help.hidden));});
  const outcome=make("p","","owner-outreach-result");outcome.setAttribute("role","status");
  const complete=()=>/^[0-9a-f]{64}$/i.test(String(d.body_sha256||""))&&
   /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(d.id||""))&&
   /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.contact_email||""))&&
   String(d.body||"").trim().length>0&&String(d.subject||"").trim().length>0;
  approve.disabled=!complete();
  if(approve.disabled)outcome.textContent="The saved email is missing exact details. It remains held; do not approve.";
  approve.addEventListener("click",async()=>{
   if(busy||loading||approve.disabled||!complete())return;
   // The button is the sole explicit owner acknowledgement that this exact
   // version may be sent automatically later. Server authority stays unchanged.
   busy=true;approve.disabled=true;refresh.disabled=true;
   outcome.textContent="Saving your approval against the exact email…";
   try{
    const response=await request("POST",{action:"approve_prepared_draft",draft_id:d.id,
     expected_body_sha256:d.body_sha256,owner_acknowledges_possible_automatic_send:true});
    if(response.status!=="review_ready"||response.approved_by_owner!==true||response.mail_sent!==false)
     throw Error("The system could not confirm the exact approval. Sending is not assumed.");
    outcome.textContent="Approved for possible sending. Provider delivery remains unconfirmed.";
    busy=false;await load();
   }catch(error){
    outcome.textContent=error instanceof Error?error.message:"The approval could not be saved.";
    approve.disabled=false;
   }finally{busy=false;refresh.disabled=false;}
  });
  actions.append(approve,query);
  if(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(d.campaign_id||""))){
   const changeCampaign=make("a","Edit this campaign message","owner-outreach-change");
   changeCampaign.href="/crm/acquisition/#message-"+encodeURIComponent(d.campaign_id);
   changeCampaign.title="Change future messages in this campaign; individual recipient evidence stays unchanged.";
   actions.append(changeCampaign);
  }
  item.append(header,recipient,subject,body,warning,actions,help,outcome);
  return item;
 };
 async function load(){
  if(busy||loading)return;
  loading=true;
  latestMatching=[];activePolicyId=null;
  approveBatch.hidden=true;approveBatch.disabled=true;
  approveCampaign.hidden=true;approveCampaign.disabled=true;
  pauseCampaign.hidden=true;pauseCampaign.disabled=true;
  launchButton.disabled=true;policyNote.hidden=true;approvalReadback.hidden=true;
  count.textContent="?";
  refresh.disabled=true;
  status.textContent="Checking saved emails awaiting your decision…";
  list.replaceChildren();
  try{
   const data=await request();
   if(!Array.isArray(data.drafts))throw Error("The prepared email list is unavailable.");
   const matching=data.drafts.filter(pending);
   const eligibleGroups=new Map();
   for(const d of matching){
    const k=String(d.campaign_id)+"|"+String(d.sector||"");
    if(d.sector&&!eligibleGroups.has(k))eligibleGroups.set(k,[]);
    if(d.sector)eligibleGroups.get(k).push(d);
   }
   const group=[...eligibleGroups.values()].find(items=>items.length>=1);
   const shown=(group||matching).slice(0,10);
   latestMatching=shown;
   // Fail closed: an unread approval state must never expose a second approval.
   policyNote.hidden=true;
   approveCampaign.hidden=true;
   approveCampaign.disabled=true;
   approvalReadback.hidden=!shown.length;
   approvalReadback.textContent=shown.length?"Checking existing campaign approval…":"";
   // Offer one clear campaign decision where possible; keep individual draft release only as fallback.
   approveBatch.hidden=Boolean(group)||shown.length<2;
   approveBatch.disabled=Boolean(group)||shown.length<2;
   count.textContent=String(matching.length);
   try{
    const r=await launchRequest();
    launchInfo.textContent=r.with_email+" published email records in the CRM · "+r.basis_recorded+
      " with contact-basis evidence · "+r.active_email_campaigns+" active email campaigns · "+
      r.pending_in_active_campaign+" awaiting approval. "+
      (r.needs_basis?r.needs_basis+" still need a recorded lawful contact basis. ":"")+
      (!r.lark_send_scope_recorded?"Acquisition send permission is not recorded in the live CRM.":"")+
      (r.diagnostics? " · "+r.diagnostics.possible_new_drafts+" contact records pass the initial draft gate; "+
       r.diagnostics.already_has_draft+" already have drafts, "+
       r.diagnostics.linked_elsewhere+" are linked to another campaign, "+
       r.diagnostics.contact_evidence_incomplete+" need source-evidence correction.":"");
    launchButton.disabled=busy||!r.basis_recorded||!r.lark_send_scope_recorded||r.pending_in_active_campaign>0;
   }catch(e){
    launchInfo.textContent=e instanceof Error?e.message:"Live campaign counts are not accessible.";
    launchButton.disabled=true;
   }
   try{
    const r=await fetch(campaignAutoEndpoint,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
    const data=await r.json().catch(()=>({}));
    if(!r.ok||!Array.isArray(data.policies))throw Error(data.error||"Campaign approval could not be checked.");
    const selectedPolicy=shown[0]?.campaign_id?
     data.policies.find(x=>x.campaign_id===shown[0].campaign_id):null;
    const canApprove=Boolean(group&&shown.length>=1&&!selectedPolicy);
    policyNote.hidden=!canApprove;
    approveCampaign.hidden=!canApprove;
    approveCampaign.disabled=!canApprove;
    approvalReadback.hidden=!shown.length;
    approvalReadback.textContent=selectedPolicy?
     "Saved campaign approval: "+selectedPolicy.status+
      " · expires "+String(selectedPolicy.expires_at||"unknown").slice(0,10)+
      ". A second approval is not required here. Manage the existing approval in Find More Customers.":
     canApprove?"No existing campaign approval was found for these prepared examples. Review the full messages before authorising future drafts.":"";
    const active=data.policies.find(x=>x.status==="active"&&Date.parse(x.expires_at)>Date.now());
    activePolicyId=active?.campaign_id||null;
    pauseCampaign.hidden=!activePolicyId;
    pauseCampaign.disabled=!activePolicyId;
    campaignStatus.textContent=active?
      "Active campaign: "+active.name+" · "+active.confirmed_sent+" provider-confirmed sends · "+
      active.replies+" recorded replies · "+active.unsubscribes+" unsubscribes · "+
      active.prepared_auto+" automatically prepared emails · ends "+active.expires_at.slice(0,10)+"."
      :(data.policies?.length?"No campaign autopilot is active.":"No campaign autopilot has been approved yet.");
   }catch(e){
    activePolicyId=null;pauseCampaign.hidden=true;
    policyNote.hidden=true;approveCampaign.hidden=true;approveCampaign.disabled=true;
    approvalReadback.hidden=!shown.length;
    approvalReadback.textContent=shown.length?"Saved campaign approval cannot be checked. New approval is unavailable.":"";
    campaignStatus.textContent=e instanceof Error?e.message:"Campaign results could not be checked.";
   }
   if(!matching.length){
    list.append(make("p","No emails are currently awaiting approval. See First campaign readiness above to identify the exact step preventing preparation.","owner-outreach-empty"));
   }else{
    for(const d of shown)list.append(card(d));
   }
   status.textContent=matching.length+
    " unsent prepared email"+(matching.length===1?" needs":"s need")+" your review in the latest saved records. Nothing has been sent by opening this page.";
   if(data.drafts.length>=100)status.textContent+=" This is a recent-record window; older records may also exist.";
  }catch(e){
   latestMatching=[];approveBatch.hidden=true;approveCampaign.hidden=true;approveCampaign.disabled=true;policyNote.hidden=true;approvalReadback.hidden=true;
   count.textContent="—";
   status.textContent=e instanceof Error?e.message:"The saved email records could not be checked.";
   list.append(make("p","The system cannot confirm whether any emails require approval. Nothing has been approved or sent.","owner-outreach-empty"));
  }finally{loading=false;refresh.disabled=false;}
 }
 refresh.addEventListener("click",load);
 document.addEventListener("ewm:research-triage-loaded",()=>{if(!busy)void load()});
 void load();
}
