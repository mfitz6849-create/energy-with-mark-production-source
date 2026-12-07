// Read-only, source-grounded Business Manager scorecard. Native Worker and
// owner CRM use the SAME definitions. Counts are not send authority.
import {melbourneDayBounds} from "./api/crm/today-summary-policy.mjs";
const CAMPAIGNS=Object.freeze([
 {id:"e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506",label:"General Business"},
 {id:"f6b74e38-48ae-472e-94ac-e4e8075f4102",label:"Game On"}
]);
const RELEASE=`d.status='review_ready' AND p.contact_suppressed=0
 AND p.status IN ('qualified','draft_ready') AND p.contact_basis<>'none'
 AND length(trim(coalesce(p.contact_address_source_url,'')))>0
 AND length(trim(coalesce(p.contact_expectation_evidence,'')))>0
 AND datetime(p.source_checked_at)>=datetime('now','-90 days')
 AND datetime(p.source_checked_at)<datetime('now','+1 day')
 AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id)
 AND EXISTS(SELECT 1 FROM acquisition_events e
   WHERE e.idempotency_key='draft-release:'||d.id
    AND e.event_type='draft_prepared'
    AND json_valid(e.details_json)=1
    AND lower(json_extract(e.details_json,'$.body_sha256'))=lower(d.body_sha256)
    AND (
      (d.created_by='system:chatgpt-qualified-handoff'
       AND e.created_by='system:chatgpt-qualified-handoff'
       AND json_extract(e.details_json,'$.review_action')='upstream_owner_authorized_release')
      OR json_extract(e.details_json,'$.review_action')='explicit_owner_draft_release'
      OR (d.created_by='system:campaign-autopilot'
       AND json_extract(e.details_json,'$.review_action')='campaign_policy_auto_release'
       AND EXISTS(SELECT 1 FROM ewm_campaign_autopilot a
         WHERE a.campaign_id=d.campaign_id AND a.status='active'
         AND datetime(a.expires_at)>datetime('now')
         AND a.template_version=json_extract(d.eligibility_snapshot_json,'$.template_version')
         AND a.sector=p.sector))
    )
 )`;
const n=v=>Number.isFinite(Number(v))?Number(v):0;
async function campaign(db,definition,start,end){
 const c=await db.prepare("SELECT status FROM acquisition_campaigns WHERE id=?").bind(definition.id).first();
 if(!c)return {...definition,status:"unverified",source_checked:false};
 const read=async(extra="",args=[])=>{
  const statement=`SELECT COUNT(DISTINCT d.id) AS total FROM acquisition_outreach_drafts d
   JOIN acquisition_prospects p ON p.id=d.prospect_id
   WHERE d.campaign_id=? AND ${RELEASE} ${extra}`;
  const r=await db.prepare(statement).bind(definition.id,...args).first();
  return r?.total===null||r?.total===undefined?null:n(r.total);
 };
 const [open,newToday,qualified]=await Promise.all([
  read(),
  read("AND datetime(d.created_at)>=datetime(?) AND datetime(d.created_at)<datetime(?)",[start,end]),
  db.prepare("SELECT COUNT(DISTINCT p.id) AS total FROM acquisition_prospects p WHERE p.campaign_id=? AND p.contact_suppressed=0 AND p.status IN ('qualified','draft_ready') AND datetime(p.created_at)>=datetime(?) AND datetime(p.created_at)<datetime(?)")
   .bind(definition.id,start,end).first()
 ]);
 return {...definition,status:c.status,source_checked:true,target_new_released_per_workday:10,
  released_unsent_backlog:open,
  newly_released_today:newToday,
  newly_qualified_today:qualified?.total===undefined?null:n(qualified.total),
  shortfall_today:newToday===null?null:Math.max(0,10-newToday),
  operational_label:"Source/approval-hash matched potential send-ready drafts; final at-send checks still apply"};
}
export async function businessManagerScorecard(db,now=new Date()){
 if(!db?.prepare)throw Error("Business database unavailable");
 const time=melbourneDayBounds(now),[general,gameon]=await Promise.all(CAMPAIGNS.map(c=>campaign(db,c,time.start,time.end)));
 const [jobs,knowledge]=await Promise.all([
  db.prepare("SELECT COUNT(*) AS total FROM ewm_native_agent_jobs WHERE status='delegated'").first(),
  db.prepare("SELECT COUNT(*) AS total FROM ewm_knowledge_findings WHERE id LIKE 'intel-%'").first()
 ]);
 return {status:"verified_source_counts",observed_at:now.toISOString(),melbourne_day:time.day,
  campaign_supply:[general,gameon],unfinished_delegated_jobs:n(jobs?.total),
  current_source_linked_findings:n(knowledge?.total),
  largest_supply_shortfall:[general,gameon].filter(x=>x.status==="active"&&x.shortfall_today!==null)
    .sort((a,b)=>b.shortfall_today-a.shortfall_today||a.released_unsent_backlog-b.released_unsent_backlog)[0]?.label||null,
  limits_unchanged:{rolling_send_attempt_cap:20,general_share_pct:50,gameon_share_pct:50},
  note:"A source-verified CRM status or release hash is not customer consent, live delivery, open, reply or customer conversion. No new send authorisation is issued."};
}
