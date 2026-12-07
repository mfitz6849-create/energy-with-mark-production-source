// Owner-only single-object campaign directions. R2 storage avoids prospect-table scans.
// Planning and task instructions NEVER add customer contact consent or sending authority.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {initialPlan,checkPlan,newCycle,renewalCycle,renewalDue,localDay,taskBrief,EXISTING_CAMPAIGN_ID} from "../../campaign-directions.mjs";
import {campaignMessage,messageForEditor,validateCampaignMessage,validateGameOnMessage} from "../../campaign-message.mjs";
import {refreshUnsentCampaignDrafts} from "../../campaign-draft-refresh.mjs";
import {readExistingCampaignLiveStatus} from "../../campaign-live-readback.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const KEY="owner/campaign-direction/v1/current.json";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const auth=async(req:Request,env:E)=>isOwnerApplicationHost(new URL(req.url).hostname)&&!!(await requireOwner(req,env));
const clean=(value:any,max:number)=>typeof value==="string"?value.trim().slice(0,max+1):"";
const normal=(value:any,max:number)=>{const v=clean(value,max);return v.length<=max&&!/[\x00-\x08\x0b-\x1f\x7f]/.test(v)?v:null};
async function read(env:E){
 const object=await env.EWM_MEDIA?.get(KEY);
 if(!object)return {plan:initialPlan(),etag:null};
 const plan=await object.json<any>();
 if(checkPlan(plan))throw Error("stored_campaign_policy_invalid");
 return {plan,etag:object.etag};
}
const exact=(plan:any,id:string)=>plan.campaigns.find((c:any)=>c.id===id);
const requireAllocation=(plan:any,values:any)=>{
 if(!Array.isArray(values)||values.length!==plan.campaigns.length)throw Error("Include every campaign allocation.");
 const by=new Map(values.map((x:any)=>[String(x.id||""),x]));
 if(by.size!==plan.campaigns.length)throw Error("Each campaign needs one allocation.");
 for(const c of plan.campaigns){
  const v:any=by.get(c.id);
  if(!v||!Number.isInteger(v.research_share)||v.research_share<0||v.research_share>100||
   !Number.isInteger(v.send_share)||v.send_share<0||v.send_share>100)
   throw Error("Choose whole-number percentages between 0 and 100.");
  if(!["existing_authorisation_only","owner_approved_campaign_scope"].includes(c.sending)&&v.send_share>0)
   throw Error("New campaigns have no send allowance until separately approved.");
  c.research_share=v.research_share;c.send_share=v.send_share;
 }
};
function publicPlan(plan:any,fromStorage:boolean){
 const today=localDay();
 return {ok:true,plan:{...plan,campaigns:plan.campaigns.map((c:any)=>({...c,email_message:messageForEditor(c),email_message_active:!!campaignMessage(c)}))},from_storage:fromStorage,needs_task_update:plan.task_synced_revision!==plan.revision,
  upcoming_renewals:plan.campaigns.filter((c:any)=>["active","research"].includes(c.status)&&c.cycle?.review_due).map((c:any)=>({campaign_id:c.id,name:c.name,review_due:renewalCycle(c).review_due,expires:renewalCycle(c).expires})),
  renewal_decisions:plan.campaigns.filter((c:any)=>renewalDue(c,today)).map((c:any)=>({
   campaign_id:c.id,name:c.name,review_due:renewalCycle(c).review_due,expires:renewalCycle(c).expires,
   existing:c.existing,advice:c.id===EXISTING_CAMPAIGN_ID?
    "Review actual sent email and reply receipts. Continuing this planning cycle must preserve the original authorised sender settings.":
    "Review verified clubs, council/landowner permissions, readiness evidence and official Round 2 guidance before choosing the next 30 days.",
   action:"Review, continue, modify, pause or finish; existing customer commitments remain active."
  })),
  task_instructions:taskBrief(plan),
  note:"Research instructions only. No sending consent, campaign auto-authorisation or external message is created."};
}
async function publicPlanWithLiveReadback(env:E,plan:any,fromStorage:boolean){
 const view=publicPlan(plan,fromStorage);
 const existing=view.plan.campaigns.find((c:any)=>c.id===EXISTING_CAMPAIGN_ID&&c.existing);
 if(existing)existing.live_crm=await readExistingCampaignLiveStatus(env.DB,EXISTING_CAMPAIGN_ID);
 return view;
}
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return json({error:"Owner sign-in required."},401);
 try{
  const {plan,etag}=await read(env);
  return json({...(await publicPlanWithLiveReadback(env,plan,!!etag)),storage_available:!!env.EWM_MEDIA});
 }catch{return json({error:"Campaign directions unavailable. No work changed."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return json({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Use the signed-in CRM."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return json({error:"JSON required."},415);
 if(!env.EWM_MEDIA)return json({error:"Private campaign storage unavailable; nothing saved."},503);
 if(Number(request.headers.get("content-length")||0)>13000)return json({error:"Keep the campaign brief concise."},413);
 let input:any;
 try{const raw=await request.text();if(raw.length>13000)throw Error();input=JSON.parse(raw)}
 catch{return json({error:"Invalid campaign update."},400);}
 if(!input||typeof input!=="object"||!Number.isInteger(input.expected_revision))return json({error:"Refresh the latest campaign plan before saving."},400);
 try{
  const {plan,etag}=await read(env);
  if(plan.revision!==input.expected_revision)return json({error:"This campaign plan changed elsewhere. Refresh before saving."},409);
  const today=localDay(),action=input.action,c=exact(plan,input.campaign_id);
  if(action==="confirm_task_updated"){
   if(input.confirmed!==true)return json({error:"Confirm only after the EXISTING scheduled task was actually updated."},400);
   plan.task_synced_revision=plan.revision;
  }else if(action==="create"){
   if(plan.campaigns.length>=10)return json({error:"Finish or archive an existing campaign before adding another."},409);
   const name=normal(input.name,120),audience=normal(input.audience,240),instructions=normal(input.instructions,2000),description=normal(input.description||input.instructions,500);
   const mode=input.mode;
   if(!name||name.length<3||!audience||audience.length<3||!instructions||instructions.length<10||
    !description||!["ai","manual"].includes(mode))return json({error:"Provide the campaign name, audience and short instruction."},400);
   if(plan.campaigns.some((x:any)=>x.name.toLowerCase()===name.toLowerCase()))return json({error:"This campaign already exists."},409);
   const id=crypto.randomUUID();
   plan.campaigns.push({id,name,mode,status:"research",description,audience,instructions,existing:false,
    research_share:0,send_share:0,sending:"not_authorised",cycle:newCycle(today),references:[]});
  }else if(action==="authorize_outreach"){
   if(!c||c.existing||!["research","active"].includes(c.status))return json({error:"Choose a current research campaign."},409);
   if(!env.DB)return json({error:"The existing campaign approval database is unavailable."},503);
   const approved=await env.DB.prepare("SELECT campaign_id,status,sector,approved_at,expires_at,max_daily_drafts,max_new_drafts FROM ewm_campaign_autopilot WHERE campaign_id=? LIMIT 1").bind(c.id).first<any>();
   if(approved?.status!=="active"||Date.parse(approved.expires_at)<=Date.now()||!approved.approved_at)
    return json({error:"Review the complete sample emails and explicitly approve this campaign first. No sending was enabled."},409);
   c.sending="owner_approved_campaign_scope";c.status="active";
   c.outreach_authorisation={approved_at:approved.approved_at,expires_at:approved.expires_at,
    sector:approved.sector,max_new_drafts:approved.max_new_drafts,max_daily_drafts:approved.max_daily_drafts};
   requireAllocation(plan,input.allocations);
   if(c.send_share<=0)return json({error:"Give this approved campaign a positive share of permitted sends, and rebalance the other campaign shares."},400);
  }else if(action==="allocate"){
   requireAllocation(plan,input.allocations);
  }else if(action==="edit_message"){
    if(!c)return json({error:"Campaign not found."},404);
    const previous=campaignMessage(c);
    const storedRevision=Number.isInteger(c.email_message?.revision)&&c.email_message.revision>=1?
      c.email_message.revision:(previous?.revision||0);
    if(!Number.isInteger(input.expected_message_revision)||input.expected_message_revision!==storedRevision)
     return json({error:"This campaign message has changed. Refresh before saving."},409);
    const subject=normal(input.subject,180),body=normal(input.body,5000);
    const error=c.id==="f6b74e38-48ae-472e-94ac-e4e8075f4102"?
      validateGameOnMessage(subject,body):validateCampaignMessage(subject,body);
    if(error)return json({error},400);
    // Message edits version the authoritative prompt so the existing research task
    // can be synchronised; contact-readiness rules and sending allocations stay unchanged.
    c.email_message={subject,body,revision:Math.max(storedRevision,previous?.revision||0)+1,updated_at:new Date().toISOString()};
  }else if(action==="modify"){
   if(!c)return json({error:"Campaign not found."},404);
   const instructions=normal(input.instructions,2000),audience=normal(input.audience,240);
   if(!instructions||instructions.length<10||!audience||audience.length<3||!["ai","manual"].includes(input.mode))
    return json({error:"Provide a clear audience and campaign direction."},400);
   c.instructions=instructions;c.audience=audience;c.mode=input.mode;
  }else if(action==="renew"){
   if(!c||!["active","research"].includes(c.status))return json({error:"This campaign cannot be renewed until reopened."},409);
   if(c.next_cycle&&today<c.next_cycle.starts)return json({error:"The next cycle is already approved. It will start without interrupting the current campaign."},409);
   if(c.next_cycle&&today>=c.next_cycle.starts){c.cycle=c.next_cycle;delete c.next_cycle;}
   const start=c.cycle.expires>today?c.cycle.expires:today;
   if(start>today)c.next_cycle={...newCycle(start),number:Number(c.cycle.number||1)+1};
   else c.cycle={...newCycle(start),number:Number(c.cycle.number||1)+1};
  }else if(action==="pause"||action==="finish"){
   if(!c)return json({error:"Campaign not found."},404);
   if(c.existing)return json({error:"Use the existing authorised campaign controls to pause or finish the live generic sending campaign. This planner must not falsely claim its sender stopped."},409);
   c.status=action==="pause"?"paused":"finished";
   delete c.next_cycle;
   c.research_share=0;c.send_share=0;
   // No silent reallocation: owner supplies new shares in the same action.
   requireAllocation(plan,input.allocations);
  }else if(action==="resume"){
   if(!c||!["paused","finished"].includes(c.status))return json({error:"Campaign is not paused or finished."},409);
   c.status="research";c.cycle={...newCycle(today),number:Number(c.cycle.number||1)+1};
   delete c.next_cycle;
   requireAllocation(plan,input.allocations);
  }else return json({error:"Unknown campaign decision."},400);
  const issue=checkPlan(plan);
  if(issue)return json({error:issue},400);
  if(action!=="confirm_task_updated")plan.revision++;
  plan.updated_at=new Date().toISOString();
  const putOptions:any={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}};
  if(etag)putOptions.onlyIf={etagMatches:etag};
  const written=await env.EWM_MEDIA.put(KEY,JSON.stringify(plan),putOptions);
  if(!written)return json({error:"The plan changed. Refresh before saving."},409);
  let draft_reconciliation=null;
  if(action==="edit_message"){
   try{draft_reconciliation=await refreshUnsentCampaignDrafts(env,c);}
   catch(error){
    console.error("Campaign message saved; draft refresh needs retry",error instanceof Error?error.name:"unknown");
    draft_reconciliation={status:"needs_review",refreshed:0,held:0,limited:true,
     note:"Message saved. Old versions cannot pass the sender's message-version check; draft reconciliation needs review."};
   }
  }
  return json({...(await publicPlanWithLiveReadback(env,plan,true)),saved:true,draft_reconciliation,
   note:action==="edit_message"?"Campaign copy saved for future generation and the existing task revision updated. Changed unsent messages remain held for review; no email or send authority was changed.":
    action==="authorize_outreach"?"Campaign-wide sending authority and allocation saved for the approved scope. No email was sent by this action.":
    "Campaign directions saved. No new customer email was sent."});
 }catch(error){
  console.error("Campaign directions write failed",error instanceof Error?error.name:"unknown");
  return json({error:"The campaign update could not be confirmed. Existing campaigns were not changed."},503);
 }
};
