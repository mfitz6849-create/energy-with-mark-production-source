// Owner-only ready-to-approve campaigns. One indexed, bounded sample query per
// active research campaign; all evidence rules are checked by EXISTING release API.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {checkPlan,initialPlan,effectiveCycle,localDay} from "../../campaign-directions.mjs";
import {EWM_CAMPAIGN_AUTO_LIMITS} from "../../campaign-autopilot-policy.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA||!env.DB)return json({error:"Campaign records unavailable."},503);
 const url=new URL(request.url),id=url.searchParams.get("campaign_id")||"";
 if(id&&!ID.test(id))return json({error:"Choose a valid campaign."},400);
 const summary=url.searchParams.get("summary")==="1";
 try{
  const object=await env.EWM_MEDIA.get("owner/campaign-direction/v1/current.json");
  const plan=object?await object.json<any>():initialPlan();
  if(checkPlan(plan))throw Error("Plan invalid");
  const selected=plan.campaigns.filter((x:any)=>!x.existing&&["active","research"].includes(x.status)&&(!id||x.id===id));
  if(id&&!selected.length)return json({error:"Campaign does not exist or is no longer active."},404);
  const day=localDay(),items:any[]=[];
  for(const campaign of selected.slice(0,10)){
   const cycle=effectiveCycle(campaign,day);
   const validCycle=cycle.starts<=day&&day<cycle.expires;
   const policy=await env.DB.prepare(`SELECT status,sector,approved_at,expires_at,
      max_new_drafts,max_daily_drafts,approved_sample_json
      FROM ewm_campaign_autopilot WHERE campaign_id=? LIMIT 1`)
     .bind(campaign.id).first<any>();
   const policyActive=policy?.status==="active"&&Date.parse(policy.expires_at)>Date.now();
   // Only exact held first-contact samples or an individual message already
   // approved by this owner can inform a NEW campaign-wide authorisation.
   // A reviewed-but-changed body, previously attempted delivery, or another
   // campaign's approval must never count as a valid sample.
   const candidates=`d.campaign_id=? AND d.created_by='system:campaign-qualified-preview'
     AND d.follow_up_number=0
     AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries sent
       WHERE sent.draft_id=d.id)
     AND (d.status='held' OR (d.status='review_ready' AND EXISTS (
       SELECT 1 FROM acquisition_events approved
       WHERE approved.idempotency_key='draft-release:'||d.id
         AND approved.campaign_id=d.campaign_id AND approved.prospect_id=d.prospect_id
         AND approved.event_type='draft_prepared'
         AND json_valid(approved.details_json)=1
         AND json_extract(approved.details_json,'$.review_action')='explicit_owner_draft_release'
         AND lower(json_extract(approved.details_json,'$.body_sha256'))=lower(d.body_sha256)
     )))`;
   // Today only needs one matching id; full message bodies are read on demand
   // when the owner opens this campaign's approval form.
   const drafts=summary?
    await env.DB.prepare(`SELECT d.id FROM acquisition_outreach_drafts d
      WHERE ${candidates} LIMIT 1`).bind(campaign.id).all<any>():
    await env.DB.prepare(`SELECT d.id,d.status,d.body_sha256,d.subject,d.body,
       d.created_at,p.organization_name,p.contact_email,p.sector,p.source_url,
       p.verified_facts,p.contact_basis,p.contact_evidence,p.contact_address_source_url,
       p.contact_expectation_evidence
      FROM acquisition_outreach_drafts d
      JOIN acquisition_prospects p ON p.id=d.prospect_id
      WHERE ${candidates}
      ORDER BY CASE WHEN d.status='review_ready' THEN 0 ELSE 1 END,
       d.created_at DESC LIMIT 10`).bind(campaign.id).all<any>();
   const samples=(drafts.results||[]).map((x:any)=>({
    id:x.id,body_sha256:x.body_sha256,subject:x.subject,body:x.body,
    previously_approved:x.status==="review_ready",
    created_at:x.created_at,organization:x.organization_name,email:x.contact_email,
    sector:x.sector,verified_facts:x.verified_facts,
    source_url:x.source_url,
    evidence_recorded:Boolean(x.contact_basis&&x.contact_evidence&&
     x.contact_address_source_url&&x.contact_expectation_evidence)
   }));
   items.push({
    campaign_id:campaign.id,name:campaign.name,mode:campaign.mode,
    research_share:campaign.research_share,send_share:campaign.send_share,
    sending:campaign.sending,cycle:campaign.cycle,valid_cycle:validCycle,
    has_outreach_authority:Boolean(policyActive&&campaign.sending==="owner_approved_campaign_scope"),
    policy:policy?{status:policy.status,sector:policy.sector,approved_at:policy.approved_at,
     expires_at:policy.expires_at,max_daily_drafts:policy.max_daily_drafts,
     max_new_drafts:policy.max_new_drafts}:null,
    samples_ready:samples.length,
    ...(summary?{}:{samples}),
    approval_needed:validCycle&&samples.length>=1&&!policyActive&&policy?.status!=="paused",
    activation_pending:validCycle&&policyActive&&campaign.sending!=="owner_approved_campaign_scope",
    message:policyActive?"An exact prior campaign approval is recorded. Follow the approved allocation.":
     samples.length?"Complete email examples are ready for campaign-scope review. Previously approved individual messages do not authorise the campaign.":
     "AI is still preparing the first eligible, complete outreach samples."
   });
  }
  return json({ok:true,campaigns:items,source:"actual_owner_R2_plan_plus_verified_D1_sample_approvals",
   limits:EWM_CAMPAIGN_AUTO_LIMITS,
   note:"A completed sample does not itself authorise sending. Exactly scoped owner approval still required."});
 }catch(err){
  console.error("Owner campaign approval queue unavailable",err instanceof Error?err.name:"unknown");
  return json({error:"Campaign approval readiness could not be verified. No approval is assumed."},503);
 }
};
