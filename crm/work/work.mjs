// One job. One screen. One primary action. Saved business evidence selects the job.
// No automatic sending, publishing, approval or false task completion on page load.
import {collectOwnerWork,workdayFor} from "../today/whole-day-policy.mjs?v=20261108-real-social-approvals1";
import {loadReadySocialApprovals} from "../shared/ready-social-approvals.mjs?v=20261108-real-social-approvals1";
import {renderFinishedSocialBatch} from "./social-batch-review.mjs?v=20261108-real-social-approvals1";
import {melbourneLocalInstant} from "../daily-plan-policy.mjs";
import {guidedCustomerHref} from "../job/job-policy.mjs?v=20261106-enquiry-routing1";
import {EWM_SECTIONS,OWNER_SOURCES,guidedWorkHref,guideForJob,sectionForJob,safeWorkflowTarget,ownerReportedCompletionAllowed} from "./work-policy.mjs";
import {renderProspectJob,renderProjectJob,renderSpecialistChooser} from "./specialist-work.mjs";
import {renderConsultationJob} from "./consultation.mjs";

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const jobId=params.get("job");
const sectionId=params.get("section");
const nextTask=params.get("next")==="1";
const nativeId=params.get("native_id");
const directEnquiry=params.get("enquiry");
const directProspect=params.get("prospect_id");
const el=(tag,label,cls)=>{
 const n=document.createElement(tag);
 if(label!==undefined)n.textContent=String(label);
 if(cls)n.className=cls;
 return n;
};
const a=(title,href,cls="primary")=>{
 const n=el("a",title,cls);n.href=href;return n;
};
function action(title,fn,cls="primary"){
 const n=el("button",title,cls);
 n.type="button";n.addEventListener("click",fn);
 return n;
}
function state(message,error=false){
 $("status").textContent=message;
 $("status").classList.toggle("error",error);
}
async function read(path, options={}){
 const response=await fetch(path,{
   credentials:"same-origin",cache:"no-store",
   headers:{"accept":"application/json",...(options.body?{"content-type":"application/json"}:{})},
   ...options
 });
 if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
   throw Error("Owner sign-in or a provider connection could not be confirmed.");
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error||"The exact saved result could not be verified.");
 return body;
}
const sectionTitle=job=>EWM_SECTIONS[sectionForJob(job.source)-1].label;
function reset(job,subtitle){
 $("stage").textContent=String(job?.source||"Saved task").replaceAll("_"," ");
 $("area").textContent=job?sectionTitle(job):"Saved business work";
 $("title").textContent=job?.title||"Job not available";
 $("instructions").textContent=subtitle||"Follow the verified next step.";
 $("details").replaceChildren();
 $("action-area").replaceChildren();
}
let currentOwnerJob=null;
const finish=(message)=>{
 $("details").replaceChildren(el("p",message,"job-success"));
 const actions=$("action-area");actions.replaceChildren();
 const project=directEnquiry||(["proposals","finance"].includes(currentOwnerJob?.source)
  ?String(currentOwnerJob.origin?.source_id||""):"");
 if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project)){
  const section=[5,6,7].includes(Number(sectionId))?Number(sectionId):currentOwnerJob?.source==="finance"?6:5;
  actions.append(a("Continue to next project stage",
   "/crm/work/?section="+section+"&enquiry="+encodeURIComponent(project),"primary"));
  actions.append(a("Back to Today","/crm/today/","secondary"));
 }else{
  actions.append(a("Next job — Back to Today","/crm/today/"));
 }
 state("Saved source records confirm the result. No separate customer communication was sent by this page.");
};

function renderCustomer(job){
 const x=job.origin||{};
 if(job.kind==="customer"&&/(?:consultation|appointment|\bbook\b.{0,28}\bcall\b|\bschedul\w*\b.{0,28}\bcall\b)/i.test(String(job.title||""))){
   void renderConsultationJob(job,{host:$("details"),actionArea:$("action-area"),
      request:read,feedback:state,finish});
   return;
 }
 const dest=guidedCustomerHref(job);
 if(dest){
   $("action-area").append(a("Open this assessment stage",dest));
   state("The guided assessment checks its current stage against the real CRM report and bill records.");
   return;
 }
 const id=x.id;
 const qualified=job.kind==="customer" && /^[0-9a-f-]{36}$/i.test(String(id||"")) &&
    x.saved_action && x.saved_action_text && x.scheduled_at &&
    ownerReportedCompletionAllowed(job.title);
 if(!qualified){
   $("action-area").append(a("Open this customer's next action",safeWorkflowTarget(job)));
   state("This task needs its own saved evidence or external confirmation. Nothing has been marked complete.");
   return;
 }
 const note=el("p","Finish this exact saved task, then set the next follow-up. You will not need to open the complicated CRM page.","help");
 $("details").append(note);
 const summary=el("textarea"),next=el("input"),when=el("input");
 summary.required=true;summary.minLength=3;summary.maxLength=1000;summary.rows=3;
 summary.placeholder="What was completed?";
 next.type="text";next.required=true;next.maxLength=240;
 next.placeholder="For example: call to discuss the assessment";
 when.type="datetime-local";when.required=true;
 const field=(name,input)=>{
   const label=el("label",name,"field");label.append(input);return label;
 };
 const form=el("form");
 form.append(field("What happened?",summary),
   field("What happens next?",next),
   field("When should I do it? (Melbourne time)",when));
 const save=el("button","Save result and move on","primary");save.type="submit";
 form.append(save);
 const requestId=crypto.randomUUID();
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const m=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(when.value);
  const due=m?melbourneLocalInstant(m[1],Number(m[2]),Number(m[3])):null;
  if(!due){state("Choose a valid Melbourne date and time.",true);return;}
  save.disabled=true;state("Recording the completed task against the original saved action…");
  try{
   const result=await read("/api/crm/enquiries",{method:"PATCH",body:JSON.stringify({
    enquiry_id:id,complete_action:true,
    completed_action:x.saved_action_text,completed_due_at:x.scheduled_at,
    completion_summary:summary.value.trim(),next_action:next.value.trim(),
    next_action_at:due,request_id:requestId
   })});
   if(result.ok!==true)throw Error("The original CRM did not confirm the task update.");
   const verified=await read("/api/crm/enquiries?focus_enquiry="+encodeURIComponent(id));
   const row=(verified.items||[]).find(r=>r.id===id);
   if(!row||row.next_action!==next.value.trim()||Date.parse(row.next_action_at)!==Date.parse(due))
     throw Error("The completion was accepted, but its new next action is not yet verified. Check Today before repeating.");
   finish("The customer task was recorded. The next follow-up was saved. It will appear on Today when due.");
  }catch(err){
   state(err instanceof Error?err.message:"The customer task was not confirmed.",true);
   save.disabled=false;
  }
 });
 $("action-area").append(form);
 state("Completing this form records only the result of the saved task. It does not email or call the customer.");
}

function privatePreview(value){
 try{
  const url=new URL(value,location.origin);
  return url.origin===location.origin &&
    /^\/api\/crm\/media-preview\/[a-f0-9]{64}\.mp4$/i.test(url.pathname)
    ?url.href:null;
 }catch{return null;}
}
function postCopy(host,item){
 const posts=item.posts||{};
 const container=el("section",undefined,"job-media");
 container.append(el("h2","Review this finished video and its captions"));
 const videoSrc=privatePreview(item.private_preview_url);
 if(videoSrc){
  const video=el("video");
  video.controls=true;video.preload="metadata";video.playsInline=true;
  video.src=videoSrc;video.setAttribute("aria-label","Finished video for "+String(item.title||"social post"));
  container.append(video);
 }
 for(const [key,name] of [["facebook","Facebook"],["instagram","Instagram"],["tiktok","TikTok"],["youtube","YouTube Shorts"]]){
  const post=posts[key];
  if(!post)continue;
  const part=el("section",undefined,"job-post-copy");
  part.append(el("h3",name));
  if(key==="youtube"&&post.title)part.append(el("strong",post.title));
  part.append(el("p",post.body||"Caption not supplied"));
  container.append(part);
 }
 host.append(container);
}
async function socialReviewAction(item,decision,note,submit){
 submit.disabled=true;state("Saving your exact social-media decision…");
 try{
  const result=await read("/api/crm/social-one-click-review",{method:"POST",body:JSON.stringify({
   source_id:item.source_id,copy_bundle_sha256:item.copy_bundle_sha256,
   decision,feedback:note||""
  })});
  if(result.ok!==true)throw Error("The content decision was not confirmed.");
  const live=await read("/api/crm/social-one-click-review");
  const saved=(live.items||[]).find(x=>x.source_id===item.source_id);
  const expected=decision==="owner_approved"?"approved":"changes_requested";
  if(!saved||saved.copy_bundle_sha256!==item.copy_bundle_sha256||saved.status!==expected)
   throw Error("The decision was accepted but its exact version could not be verified. Do not repeat it blindly.");
  finish(decision==="owner_approved"
    ?"Your one-click approval was saved against this exact finished post. Scheduling and publication still require independent provider evidence."
    :"The correction request was saved against this exact post. The production team must finish the new version before you review it again.");
 }catch(err){
  state(err instanceof Error?err.message:"Could not verify the saved content decision.",true);
  submit.disabled=false;
 }
}
function renderSocial(job,social,socialReady){
 if(job.id.startsWith("social:direct-work-publishing:")){
  const label=el("p","These posts already have exact owner approval. Work must use the current approved media, captions and scheduled times without approving twice.","job-evidence");
  $("details").append(label);
  $("action-area").append(a("Open verified publishing handoff","/crm/social/#view=work"));
  state("Publication is still unverified until a platform/provider receipt exists.");
  return;
 }
 // A real producer-completed image/video batch lives in social_batches,
 // not the legacy one-click video record list. The same exact batch was
 // verified by Today before creating this one-job approval.
 if(socialReady?.batches?.length){
  renderFinishedSocialBatch(socialReady.batches[0],{
   details:$("details"),actions:$("action-area"),title:$("title"),
   instructions:$("instructions"),request:read,feedback:state,complete:finish
  });
  return;
 }
 const ready=(Array.isArray(social?.items)?social.items:[])
  .filter(x=>x.status==="needs_review"&&x.owner_action_available===true&&x.hosted&&x.production_preflight_complete===true);
 if(!ready.length){
  const incomplete=socialReady?.verified===true&&socialReady.held?.length>0;
  const unavailable=socialReady?.verified!==true;
  $("details").append(el("p",unavailable?
   "The finished-post queue could not be verified. This is a connection issue, not proof your posts are complete. Refresh the job.":
   incomplete?"A saved post is awaiting a producer correction. It is not ready for your approval.":
   "There are no finished posts needing a new approval. Existing approvals and scheduled posts remain unchanged.","waiting"));
  $("action-area").append(a("Back to Today","/crm/today/"));
  state(socialReady?.verified!==true?"The approval source is unavailable. Nothing was changed.":
   "No additional decision is ready. This page did not publish anything.",socialReady?.verified!==true);
  return;
 }
 const item=ready[0];
 $("title").textContent="Review finished post: "+String(item.title||item.source_id);
 $("instructions").textContent="Watch the finished video and read its captions. When satisfied, approve this exact version once.";
 postCopy($("details"),item);
 const approve=action("Approve this post for publishing",()=>void socialReviewAction(item,"owner_approved","",approve));
 $("action-area").append(approve);
 const changes=el("details",undefined,"job-change");
 changes.append(el("summary","Need something changed?"));
 const input=el("textarea");
 input.className="field";input.rows=3;input.maxLength=800;
 input.placeholder="Explain what you want changed, in simple words.";
 const revise=action("Request these changes",()=>{
  if(input.value.trim().length<5){state("Please explain the change needed.",true);input.focus();return;}
  void socialReviewAction(item,"changes_requested",input.value.trim(),revise);
 },"secondary");
 changes.append(input,revise);$("action-area").append(changes);
 $("details").append(el("p","This approval authorises the exact saved video and captions. It does not mean publication has occurred.","help"));
 state("The system has verified the private media and producer release checks. This is one real owner decision.");
}

function renderMail(job,mail){
 const row=job.origin||{};
 const messageId=String(row.message_id||"");
 if(!messageId){
  $("action-area").append(a("Open business email","/crm/communications/"));
  state("The exact Inbox item could not be matched safely. No review was dismissed.");
  return;
 }
 const body=el("section",undefined,"job-evidence");
 body.append(el("h2",String(row.subject||"Email without subject")));
 body.append(el("p","From: "+String(row.from_email||"Unknown sender")));
 $("details").append(body);
 $("action-area").append(a("Read this exact email","/crm/communications/?focus_message="+encodeURIComponent(messageId)));
 if(mail?.review_controls_ready){
  const other=el("details",undefined,"job-change");
  other.append(el("summary","No reply or review needed?"));
  other.append(el("p","This only clears the review reminder. It does not delete the original email.","help"));
  const dismiss=action("Mark review not required",async()=>{
   dismiss.disabled=true;state("Saving the email-review decision…");
   try{
    const result=await read("/api/crm/communications/review-decision",{method:"POST",
     body:JSON.stringify({message_id:messageId,decision:"not_required"})});
    const fresh=await read("/api/crm/communications/messages?folder=INBOX");
    const saved=(fresh.items||[]).find(x=>x.message_id===messageId);
    if(!saved||saved.review_decision!=="not_required")
      throw Error("The review decision cannot yet be confirmed. The message was not deleted.");
    finish("Email review marked not required. The original message remains in Lark.");
   }catch(err){
    state(err instanceof Error?err.message:"Email review could not be saved.",true);
    dismiss.disabled=false;
   }
  },"secondary");
  other.append(dismiss);$("action-area").append(other);
 }
 state("No reply has been sent. Open the exact email to decide whether it needs action.");
}
function renderGeneral(job){
 const guide=guideForJob(job);
 const origin=job.origin||{};
 const evidence=el("section",undefined,"job-evidence");
 evidence.append(el("h2","Why this job is here"),
  el("p",String(job.detail||guide.why)));
 $("details").append(evidence);
 if(job.source==="integrations")$("details").append(el("p",
  "Only reconnect the approved provider account. Do not disable account security.","safety-notice"));
 if(job.source==="prospects")$("details").append(el("p",
  "Recipient eligibility and consent must be verified before any customer-facing message.","safety-notice"));
 if(job.source==="proposals"||job.source==="finance")$("details").append(el("p",
  "Actual customer acceptance, payment and commission require authoritative provider evidence.","safety-notice"));
 const linkHref=safeWorkflowTarget(job);
 $("action-area").append(a(guide.action,linkHref));
 state("This step remains open until its original source records confirm the outcome. No message or external action has been performed.");
}
async function loadNativeDecision(version){
 try{
  if(!nativeId||nativeId.length>160||/[\u0000-\u001f]/.test(nativeId))throw Error("This decision link is invalid.");
  const data=await read("/api/crm/native-agents?view=today");
  if(version!==sequence)return;
  const task=(Array.isArray(data.owner_decisions)?data.owner_decisions:[])
   .find(x=>String(x.id)===nativeId);
  if(!task)throw Error("The decision is no longer in the saved owner queue. Refresh Today.");
  const job={source:OWNER_SOURCES.includes(task.source)?task.source:"diagnostics",title:String(task.title||"Owner decision"),detail:String(task.detail||""),href:task.action_href};
  reset(job,"Read the exact saved decision and complete only the permitted next step.");
  $("details").append(el("p",job.detail||"The connected agent needs your decision.","job-evidence"));
  $("action-area").append(a("Open this exact decision",safeWorkflowTarget(job)));
  state("The agent remains responsible for its routine work. No approval or external action has occurred.");
 }catch(error){
  if(version!==sequence)return;
  reset(null,"The source did not confirm this exact owner decision.");
  $("action-area").append(a("Back to Today","/crm/today/"));
  state(error instanceof Error?error.message:"The decision could not be verified.",true);
 }
}
async function loadFocusedSection(section,version){
 const number=Number(section);
 const host=$("details"),actionArea=$("action-area");
 if(!Number.isInteger(number)||number<1||number>12){
  state("Choose a valid saved business section.",true);return;
 }
 const d=EWM_SECTIONS[number-1];
 reset({source:({5:"proposals",6:"finance",7:"finance",8:"prospects"})[number]||"customers",
  title:d.owner,detail:d.label},d.owner+". Only one verified job is shown at a time.");
 $("area").textContent=d.label;
 try{
  if(number===4){
   if(directEnquiry){
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(directEnquiry))
     throw Error("Choose a saved customer.");
    await renderConsultationJob({source:"customers",kind:"customer",
      title:"Book confirmed consultation",origin:{id:directEnquiry}},
      {host,actionArea,request:read,feedback:state,finish});
    return;
   }
   const queue=await read("/api/crm/customer-work");
   if(queue.verified!==true||!Array.isArray(queue.items))throw Error("Customer work could not be verified.");
   const due=queue.items.filter(x=>/consultation|appointment|\bbook\b.{0,28}\bcall\b|\bschedul\w*\b.{0,28}\bcall\b/i.test(String(x.next_action||"")) &&
     /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(x.id||"")));
   if(!due.length){
    host.append(el("p","No saved customer currently needs a consultation booking. An enquiry must exist before an appointment can be made.","waiting"));
    actionArea.append(a("Back to Today","/crm/today/"));
    state("No booking or invitation was made.");
    return;
   }
   const select=el("select");select.required=true;
   const placeholder=el("option","Choose a saved customer…");placeholder.value="";select.append(placeholder);
   for(const x of due){
    const opt=el("option",String(x.reference||"Enquiry")+" · "+String(x.next_action||"Consultation"));
    opt.value=x.id;select.append(opt);
   }
   const label=el("label","Which consultation needs booking?","field");label.append(select);
   actionArea.append(label);
   actionArea.append(action("Open this one consultation",()=>{
    if(!select.value){state("Choose a saved customer.",true);return;}
    location.assign("/crm/work/?section=4&enquiry="+encodeURIComponent(select.value));
   }));
   state("Only actual saved customer work appears. Opening it does not create a booking.");
   return;
  }
  if([5,6,7].includes(number)&&directEnquiry){
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(directEnquiry))
    throw Error("Choose a valid saved customer first.");
   const result=await renderProjectJob(directEnquiry,{host,actionArea,request:read,feedback:state,finish,
    source:number===5?"proposals":"finance"});
   if(version!==sequence)return;
   $("title").textContent=result.guide.title;
   $("stage").textContent="Current verified step · "+result.stage.replaceAll("_"," ");
   return;
  }
  if(number===8&&directProspect){
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(directProspect))
    throw Error("Choose one valid saved business.");
   await renderProspectJob({source:"prospects",origin:{source_id:directProspect}},
    {host,actionArea,request:read,feedback:state,finish});
   return;
  }
  if(await renderSpecialistChooser(number,{host,actionArea,request:read,feedback:state}))return;
  host.append(el("p","This section has no individually verified owner task requiring your action at the moment. The specialist agents keep routine tasks in the business system.","waiting"));
  actionArea.append(a("Back to Today","/crm/today/","primary"));
  state("No completed task has been claimed and no new owner action was created.");
 }catch(error){
  if(version!==sequence)return;
  host.replaceChildren(el("p","The matching original CRM records were not available.","waiting"));
  actionArea.replaceChildren(a("Back to Today","/crm/today/","primary"));
  state(error instanceof Error?error.message:"This exact source could not be checked.",true);
 }
}
let sequence=0;
async function load(){
 const version=++sequence;
 if(nativeId){await loadNativeDecision(version);return;}
 if(sectionId&&!jobId){await loadFocusedSection(sectionId,version);return;}
 $("stage").textContent="Reading current saved job";
 state("Checking the current original CRM and provider records…");
 if((!jobId&&!nextTask&&!/^(?:[1-9]|1[0-2])$/.test(String(sectionId||"")))||
    (jobId&&(jobId.length>220||/[\u0000-\u001f]/.test(jobId)))){
  reset(null,"Open one exact job from Today. This link contains no valid saved job reference.");
  $("action-area").append(a("Back to Today","/crm/today/"));
  state("No work was changed.",true);return;
 }
 const day=workdayFor(new Date());
 const socialReadyPromise=(!jobId||jobId==="batch:social"||jobId.startsWith("social:"))?
  loadReadySocialApprovals(read).catch(error=>({verified:false,batches:[],held:[],
   error:error instanceof Error?error.message:"Approval queue unavailable"})):
  Promise.resolve(null);
 const urls=[
  "/api/crm/today-summary",
  "/api/crm/agent-operations",
  "/api/crm/communications/messages?folder=INBOX",
  "/api/crm/social-one-click-review",
  "/api/crm/social-direct-handoff"
 ];
 const results=await Promise.allSettled(urls.map(url=>read(url)));
 if(version!==sequence)return;
 const [today,agents,mail,social,direct]=results.map(x=>x.status==="fulfilled"?x.value:null);
 const socialReady=await socialReadyPromise;
 if(version!==sequence)return;
 let owner=collectOwnerWork(today,agents,mail,day,social,direct,socialReady);
 if(!today){
  try{
   const basic=await read("/api/crm/customer-work");
   if(basic.verified===true&&Array.isArray(basic.items))
    owner=collectOwnerWork({ordered_plan:{items:[]},active_opportunities:{items:basic.items}},agents,mail,day,social,direct,socialReady);
  }catch{}
 }
 if(version!==sequence)return;
 const matched=[...owner.owner,...owner.upcoming].find(x=>jobId?x.id===jobId:nextTask?true:sectionForJob(x.source)===Number(sectionId));
 if(!matched || !guidedWorkHref(matched)){
  reset(null,sectionId?"There is no verified owner task currently waiting in this business section. Routine work remains with the system.":"The requested task is no longer in the verified Today queue or its source is unavailable. Refresh Today to avoid acting on a stale job.");
  if(sectionId)$("area").textContent=EWM_SECTIONS[Number(sectionId)-1].label;
  $("action-area").append(a("Back to the current jobs","/crm/today/"));
  state("A missing job is not proof that it was completed. No record was changed.",true);
  return;
 }
 const job=matched,guide=guideForJob(job);
 currentOwnerJob=job;
 reset(job,guide.instructions);
 $("details").append(el("p","Next: "+guide.after,"help"));
 if(job.source==="customers")renderCustomer(job);
 else if(job.source==="social")renderSocial(job,social,socialReady);
 else if(job.source==="mail")renderMail(job,mail);
 else if(job.source==="prospects"){
  try{await renderProspectJob(job,{host:$("details"),actionArea:$("action-area"),
   request:read,feedback:state,finish});}
  catch(error){state(error instanceof Error?error.message:"The saved recipient could not be verified.",true);}
 }
 else if(["proposals","finance"].includes(job.source)&&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(job.origin?.source_id||""))){
  try{
   const result=await renderProjectJob(String(job.origin.source_id),
    {host:$("details"),actionArea:$("action-area"),request:read,feedback:state,finish,
     source:job.source});
   $("title").textContent=result.guide.title;
   $("stage").textContent="Current verified step · "+result.stage.replaceAll("_"," ");
  }catch(error){state(error instanceof Error?error.message:"The project could not be verified.",true);}
 }
 else renderGeneral(job);
}
void load();
