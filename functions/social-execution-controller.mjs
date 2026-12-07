import {FACEBOOK_ORGANIC_LINK_LIMIT} from "./meta-caption-policy.mjs";
// Pure, bounded control policy. The live CRM remains the only owner-approval
// authority; neither a Work report nor a scheduled ChatGPT run can grant it.
// This classifies NEXT OPERATIONS; it never schedules or publishes by itself.
const ELIGIBLE=new Set(["approved_awaiting_schedule","scheduled_reported_unverified",
 "published_reported_unverified","scheduled_provider_confirmed","published_provider_confirmed",
 "approval_time_expired","publishing_route_blocked","awaiting_owner_approval",
 "producer_correction_requested"]);
const PLATFORM=new Set(["facebook","instagram","tiktok","youtube"]);
const SHA=/^[0-9a-f]{64}$/;
export function planSocialExecution(posts,{now=new Date(),limit=80,facebookLinkBudget=null}={}){
 if(!Array.isArray(posts)||posts.length>240||!(now instanceof Date)||!Number.isFinite(now.getTime())||
  !Number.isInteger(limit)||limit<1||limit>240)throw Error("Invalid bounded social execution input");
 const results=[],seen=new Set(),linkSlotsReserved=new Map();
 for(const p of posts){
  if(!p||!ELIGIBLE.has(p.state)||!SHA.test(String(p.action_key||""))||
   !PLATFORM.has(p.platform))continue;
  if(seen.has(p.action_key))continue;seen.add(p.action_key);
  let category="completed",action="none",reason="",priority=6;
  switch(p.state){
  case "approved_awaiting_schedule":
   category="schedule";action="schedule_exact_approved_item_once";priority=1;
   reason="Use a connected provider only after current scheduled/published duplicate and quota checks";break;
  case "scheduled_reported_unverified":
   category="verify";action="provider_schedule_readback";priority=2;
   reason="A scheduling report exists. Never schedule the same item again";break;
  case "published_reported_unverified":
   category="verify";action="provider_publication_readback";priority=2;
   reason="A publication report is not independent public confirmation";break;
  case "scheduled_provider_confirmed":
   if(Number.isFinite(Date.parse(p.publish_at))&&Date.parse(p.publish_at)<=now.getTime()){
    category="verify";action="verify_publication_after_due";priority=2;
    reason="The scheduled time passed; check actual provider/public URL";
   }else{category="monitor";action="wait_until_publish_time";priority=5;
    reason="Scheduled by provider; do not create a duplicate";}
   break;
  case "approval_time_expired":
   category="hold";action="prepare_new_time_for_owner_review";priority=3;
   reason="Past schedule cannot be silently shifted under old owner approval";break;
  case "publishing_route_blocked":
   category="hold";action="repair_provider_without_rescheduling";priority=3;
   reason="Resolve route or existing receipt before making any new posting attempt";break;
  case "awaiting_owner_approval":
   category="owner";action="review_exact_finished_post_once";priority=4;
   reason="No scheduling authority until the owner has approved the exact immutable post";break;
  case "producer_correction_requested":
   category="producer";action="correct_source_and_resubmit_new_revision";priority=0;
   reason="A correction is needed; preserve the previous source and approval history";break;
  case "published_provider_confirmed":
   category="completed";action="measure_campaign_traffic_and_enquiries";priority=6;
   reason="Publication has independent provider proof";break;
  }
  // This is a FINAL scheduling guard, not repeat creative QA. A Facebook
  // public link uses a scarce monthly account allowance. Producer metadata
  // or owner approval alone cannot prove a free provider link slot.
  if(p.platform==="facebook"&&p.facebook_public_link===true&&category==="schedule"){
   const month=String(p.facebook_link_month||"");
   const budget=facebookLinkBudget;
   const checked=budget?.observed_at?Date.parse(budget.observed_at):NaN;
   const verified=budget?.verified===true&&budget.month===month&&
    Number.isInteger(budget.used)&&budget.used>=0&&
    Number.isFinite(checked)&&checked<=now.getTime()&&
    now.getTime()-checked<=24*60*60*1000;
   if(!p.facebook_link_campaign_requested){
    category="hold";action="request_owner_link_campaign_allocation";priority=3;
    reason="A normal Facebook approval does not reserve a scarce external-link campaign slot";
   }else if(!verified){
    category="hold";action="verify_facebook_monthly_link_allowance";priority=3;
    reason="Check this Page's actual monthly external-link usage before scheduling; never assume a free slot";
   }else if(budget.used+(linkSlotsReserved.get(month)||0)>=FACEBOOK_ORGANIC_LINK_LIMIT){
    category="hold";action="facebook_monthly_external_link_limit_reached";priority=3;
    reason="The owner-selected Facebook link campaign has no verified remaining allowance";
   }else{
    linkSlotsReserved.set(month,(linkSlotsReserved.get(month)||0)+1);
    reason="Owner-selected Facebook link campaign; double-check actual Page allowance immediately before sending";
   }
  }
  results.push({batch_id:String(p.batch_id||""),item_id:String(p.item_id||""),
   action_key:p.action_key,platform:p.platform,state:p.state,category,action,
   reason,priority,owner_action:category==="owner",publish_at:p.publish_at||null,
   facebook_public_link:p.platform==="facebook"&&p.facebook_public_link===true,
   facebook_link_month:p.facebook_link_month||null,
   facebook_link_campaign_requested:p.facebook_link_campaign_requested===true,
   provider:p.provider||null,provider_post_id:p.provider_post_id||null,
   evidence_class:p.evidence_class||null,provider_verified:p.provider_verified===true,
   already_reported:["scheduled_reported_unverified","published_reported_unverified",
    "scheduled_provider_confirmed","published_provider_confirmed"].includes(p.state)});
 }
 results.sort((a,b)=>a.priority-b.priority||
  String(a.publish_at||"").localeCompare(String(b.publish_at||""))||
  a.action_key.localeCompare(b.action_key));
 const counts={schedule:0,verify:0,hold:0,owner:0,producer:0,monitor:0,completed:0};
 for(const x of results)counts[x.category]++;
 return {schema:"ewm-social-execution-plan-v1",items:results.slice(0,limit),
  counts,items_total:results.length,truncated:results.length>limit,
  facebook_link_policy:{limit_per_calendar_month:FACEBOOK_ORGANIC_LINK_LIMIT,
   default_public_captions:"link_free",
   current_provider_allowance_verified:facebookLinkBudget?.verified===true,
   public_profile_link_recommended:true},
  automatic_content_approval:false,automatic_provider_actions:false,
  source:"exact_immutable_owner_batches_plus_observed_provider_receipts"};
}
