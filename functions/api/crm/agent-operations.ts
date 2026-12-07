import {resolveCalendarSettings} from "../../calendar-env.mjs";
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {buildAgentOperations,AGENT_SOURCES} from "../../ai-agent-policy.mjs";
import {melbourneNextDayBounds} from "./today-summary-policy.mjs";
import {recordedLarkHealth,recordedCalendarHealth} from "../../integration-connection-health.mjs";
import {loadSocialReceiptReconciliation} from "../../social-receipt-reconciliation.mjs";
const respond=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type E=Env&{DB:D1Database;EWM_MEDIA?:R2Bucket};
type Row={id:string;reference?:string;name?:string;status?:string;stage?:string;next_action_at?:string;enquiry_id?:string;created_at?:string;received_at?:string;calculator_starts?:number;calculator_completions?:number;assessment_selections?:number;last_error_code?:string|null;last_synced_at?:string|null;
  manifest_json?:string;manifest_sha256?:string;
  bill_count?:number;owner_checked_facts?:number;handoff_prepared?:number;report_status?:string|null;synthetic_report?:number;
  granted_scopes?:string|null;refresh_token_expires_at?:string|null;provider_email?:string|null;scopes?:string|null;
  ready_for_attempt?:boolean;ready_for_booking_attempt?:boolean;readiness_reason?:string};
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))return respond({error:"Owner access required."},401);
 const tomorrow=melbourneNextDayBounds(new Date()).start;
 const statements:Record<string,{sql:string;params:string[];limit:number}>={
  customers:{sql:`SELECT e.id,e.reference,e.name,e.status,o.stage,o.next_action_at FROM opportunities o JOIN enquiries e ON e.id=(SELECT e2.id FROM enquiries e2 WHERE e2.opportunity_id=o.id ORDER BY e2.created_at DESC,e2.id DESC LIMIT 1)
   WHERE lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
   AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
   AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
   AND ((o.next_action_at IS NOT NULL AND datetime(o.next_action_at)<datetime(?)) OR (lower(e.status)='new' AND lower(o.next_action)='review enquiry'))
   ORDER BY CASE WHEN o.next_action_at IS NOT NULL AND datetime(o.next_action_at)<datetime(?) THEN 0 ELSE 1 END,datetime(o.next_action_at) ASC LIMIT 35`,params:[tomorrow,tomorrow],limit:35},
  assessments:{sql:`SELECT e.id,e.id AS enquiry_id,e.reference,e.name,e.created_at,
    (SELECT COUNT(*) FROM bill_documents d WHERE d.enquiry_id=e.id) AS bill_count,
    (SELECT COUNT(*) FROM activity_events a WHERE a.enquiry_id=e.id AND a.event_type='owner_bill_source_facts_reviewed') AS owner_checked_facts,
    (SELECT COUNT(*) FROM activity_events a WHERE a.enquiry_id=e.id AND a.event_type='assessment_chatgpt_handoff_prepared') AS handoff_prepared,
    r.status AS report_status,
    CASE WHEN r.id IS NOT NULL AND (r.filename LIKE 'ewm-SYNTHETIC%'
       OR CASE WHEN json_valid(r.manifest_json) THEN
         (json_extract(r.manifest_json,'$.synthetic_test_marker') IS NOT NULL
           OR json_extract(r.manifest_json,'$.artifact_origin')='simulated_internal_fixture_not_ai_return')
         ELSE 0 END) THEN 1 ELSE 0 END AS synthetic_report
   FROM enquiries e JOIN opportunities o ON o.id=e.opportunity_id AND o.person_id=e.person_id
   LEFT JOIN assessment_reports r ON r.id=(SELECT rr.id FROM assessment_reports rr
      WHERE rr.enquiry_id=e.id AND rr.opportunity_id=o.id
      ORDER BY rr.created_at DESC,rr.id DESC LIMIT 1)
   WHERE lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
     AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
   AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
     AND (r.id IS NOT NULL OR EXISTS(SELECT 1 FROM bill_documents b WHERE b.enquiry_id=e.id)
          OR EXISTS(SELECT 1 FROM activity_events a WHERE a.enquiry_id=e.id
            AND a.event_type IN ('owner_bill_source_facts_reviewed','assessment_chatgpt_handoff_prepared')))
     AND (r.id IS NULL OR r.status IN ('owner_review','rejected','approved'))
   ORDER BY CASE WHEN r.status='owner_review' THEN 0 WHEN r.status='approved' THEN 1
          WHEN r.status='rejected' THEN 2 ELSE 3 END,e.created_at ASC LIMIT 35`,params:[],limit:35},
  social:{sql:`SELECT b.id,b.status,b.created_at,b.manifest_json,b.manifest_sha256
    FROM social_batches b
    WHERE b.status IN ('pending_owner_approval','approved_pending_handoff','handoff_pending','reported_unverified')
      OR EXISTS(SELECT 1 FROM social_provider_receipts verified WHERE verified.batch_id=b.id
        AND verified.evidence_class='provider_readback_verified' AND verified.verified_at IS NOT NULL)
    ORDER BY b.created_at ASC LIMIT 25`,params:[],limit:25},
  // Routine research is the Research Agent's work, NOT an owner action.
  // The owner queue includes only actual saved, unsent drafts needing a decision.
  // Only a held, recipient-specific message awaiting owner approval is an owner task.
  // 'review_ready' means already released for potential Worker sending and must
  // NEVER be relabelled as an approval task. Routine research stays delegated.
  prospects:{sql:`SELECT p.id,'awaiting_owner_review' AS status FROM acquisition_prospects p
    JOIN acquisition_outreach_drafts d ON d.prospect_id=p.id
    JOIN acquisition_campaigns c ON c.id=d.campaign_id
    WHERE p.contact_suppressed=0 AND p.status NOT IN ('converted','disqualified')
      AND p.contact_email IS NOT NULL AND trim(p.contact_email)<>''
      AND p.contact_basis<>'none' AND p.campaign_id=c.id
      AND c.channel='email' AND c.status='active'
      AND d.status='held' AND d.follow_up_number=0
      AND json_valid(d.eligibility_snapshot_json)=1
      AND json_extract(d.eligibility_snapshot_json,'$.owner_approval_pending')=1
      AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries delivery WHERE delivery.draft_id=d.id)
      AND NOT EXISTS(SELECT 1 FROM people person WHERE lower(person.email)=lower(p.contact_email) AND person.do_not_contact=1)
      AND NOT EXISTS(SELECT 1 FROM acquisition_events ev WHERE ev.prospect_id=p.id
        AND ev.event_type IN ('unsubscribed','declined','bounce','provider_blocked'))
    GROUP BY p.id ORDER BY MIN(d.created_at) ASC LIMIT 30`,params:[],limit:30},
  knowledge:{sql:"SELECT c.id FROM social_creatives c WHERE c.id LIKE 'lib-%' AND c.status='held' AND c.revision=(SELECT MAX(x.revision) FROM social_creatives x WHERE x.id=c.id) ORDER BY c.created_at ASC LIMIT 25",params:[],limit:25},
  mail:{sql:"SELECT message_id AS id,received_at FROM lark_mail_messages WHERE folder_id='INBOX' AND enquiry_id IS NULL ORDER BY received_at DESC LIMIT 20",params:[],limit:20},
  proposals:{sql:`SELECT e.id,MAX(a.occurred_at) AS created_at FROM activity_events a
    JOIN enquiries e ON e.id=a.enquiry_id JOIN opportunities o ON o.id=e.opportunity_id
    WHERE a.event_type='proposal_lifecycle_recorded'
      AND CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.action') END='sent_confirmed'
      AND lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
      AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
   AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
      AND NOT EXISTS (SELECT 1 FROM activity_events acceptance WHERE acceptance.enquiry_id=e.id
        AND acceptance.event_type='project_milestone_recorded'
        AND CASE WHEN json_valid(acceptance.details_json) THEN json_extract(acceptance.details_json,'$.action') END='customer_acceptance_recorded'
        AND CASE WHEN json_valid(acceptance.details_json) THEN json_extract(acceptance.details_json,'$.opensolar_project_id') END=
            CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.opensolar_project_id') END
        AND CASE WHEN json_valid(acceptance.details_json) THEN json_extract(acceptance.details_json,'$.proposal_version') END=
            CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.proposal_version') END
        AND acceptance.occurred_at>=a.occurred_at)
    GROUP BY e.id ORDER BY MAX(a.occurred_at) ASC LIMIT 25`,params:[],limit:25},
  finance:{sql:`SELECT e.id,MAX(a.occurred_at) AS created_at FROM activity_events a
    JOIN enquiries e ON e.id=a.enquiry_id
    WHERE a.event_type='project_milestone_recorded'
      AND CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.action') END IN
        ('installation_outcome_confirmed','final_customer_payment_reconciled')
      AND NOT EXISTS (SELECT 1 FROM activity_events paid WHERE paid.enquiry_id=e.id
        AND paid.event_type='project_milestone_recorded'
        AND CASE WHEN json_valid(paid.details_json) THEN json_extract(paid.details_json,'$.action') END='commission_payment_reconciled'
        AND paid.occurred_at>=a.occurred_at)
    GROUP BY e.id ORDER BY MAX(a.occurred_at) ASC LIMIT 20`,params:[],limit:20},
  website:{sql:`SELECT 'funnel-last-30-days' AS id,
    COALESCE(SUM(CASE WHEN event_name='calculator_start' THEN event_count ELSE 0 END),0) AS calculator_starts,
    COALESCE(SUM(CASE WHEN event_name='calculator_complete' THEN event_count ELSE 0 END),0) AS calculator_completions,
    COALESCE(SUM(CASE WHEN event_name='assessment_selected' THEN event_count ELSE 0 END),0) AS assessment_selections
    FROM anonymous_analytics_daily_counts WHERE event_day>=date('now','-29 days')`,params:[],limit:2},
  integrations:{sql:`SELECT 'lark-mail' AS id,COALESCE(m.status,'not_connected') AS status,
      m.last_error_code,m.last_synced_at,m.granted_scopes,m.refresh_token_expires_at,
      NULL AS provider_email,NULL AS scopes
    FROM (SELECT 1 AS k) seed LEFT JOIN lark_mail_connection m ON m.id=seed.k
    UNION ALL
    SELECT 'google-calendar' AS id,COALESCE(g.status,'not_connected') AS status,
      g.last_error_code,NULL AS last_synced_at,NULL AS granted_scopes,NULL AS refresh_token_expires_at,
      g.provider_email,g.scopes
    FROM (SELECT 1 AS k) seed LEFT JOIN google_calendar_connection g ON g.id=seed.k`,params:[],limit:3}
 };
 const decisionsReady=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='lark_mail_review_decisions'").first().catch(()=>null);
 if(decisionsReady)statements.mail.sql="SELECT m.message_id AS id,m.received_at FROM lark_mail_messages m LEFT JOIN lark_mail_review_decisions d ON d.message_id=m.message_id WHERE m.folder_id='INBOX' AND m.enquiry_id IS NULL AND COALESCE(d.decision,'reopened')!='not_required' ORDER BY m.received_at DESC LIMIT 20";
 const results=await Promise.allSettled(AGENT_SOURCES.map(async source=>{
  const q=statements[source];const statement=env.DB.prepare(q.sql);
  const rs=q.params.length?await statement.bind(...q.params).all<Row>():await statement.all<Row>();
  let rows=rs.results??[];
  if(source==="integrations"){
   rows=rows.map(row=>{
    if(row.id==="lark-mail"){
     const state=recordedLarkHealth(row,Boolean(env.LARK_APP_SECRET));
     return {id:row.id,status:row.status,last_error_code:row.last_error_code,last_synced_at:row.last_synced_at,
       ready_for_attempt:state.ready_for_inbox_attempt&&state.ready_for_send_attempt,
       ready_for_booking_attempt:false,readiness_reason:state.reason};
    }
    const state=recordedCalendarHealth(row,resolveCalendarSettings(env).settings);
    return {id:row.id,status:row.status,last_error_code:row.last_error_code,
      ready_for_attempt:state.ready_for_availability_attempt,
      ready_for_booking_attempt:state.ready_for_booking_attempt,readiness_reason:state.reason};
   });
  }
  return {ok:true,rows,truncated:rows.length>=q.limit};
 }));
 const data:Record<string,any>={};
 AGENT_SOURCES.forEach((source,i)=>{
  const r=results[i];data[source]=r.status==="fulfilled"?r.value:{ok:false,rows:[],truncated:false};
 });
 let socialReconciliation:any;
 try{socialReconciliation=await loadSocialReceiptReconciliation(env.DB,env.EWM_MEDIA,{batchLimit:50});}
 catch{socialReconciliation={summary:{verified:false,source:"unavailable",raw_receipt_records:null,
  unique_scheduled_posts:null,provider_confirmed_schedules:null,schedules_awaiting_provider_readback:null,
  provider_ids_verified:null,owner_reported_ids_unverified:null,provider_ids_not_supplied:null,
  publications_confirmed:null,schedules_past_time_without_publication_confirmation:null,
  published_reports_unverified:null},posts:[],truncated:false};}
 data.social_reconciliation=socialReconciliation.summary;
 const model=buildAgentOperations(data);
 return respond({...model,social_reconciliation:socialReconciliation.summary,
  source:"signed_owner_production_D1_and_private_R2_read_only",
  meaning:"Specialist work ownership and suggested next actions only. All actual side effects must pass the existing provider, owner approval and lawful contact controls."});
};

