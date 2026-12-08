import {RUN108,loadProtectedArchive} from "../../private-research-archives.mjs";
import {classifyArchiveBatch,readArchiveSummary} from "../../research-archive-triage.mjs";
import {prioritizeDiscoveryBatch,discoveryPrioritySummary,storeExistingEmailSourceBatch,emailSourceSummary} from "../../research-recovery-actions.mjs";
import {recordArchiveQualification,archiveQualificationSummary} from "../../archive-qualification-research.mjs";
import {usableSavedWhy} from "../../acquisition-why-policy.mjs";
import { withApprovedEmailSignature } from "../../owner-signature.mjs";
import { requireOwner, isOwnerApplicationHost, type Env } from "../../_auth";
import { createPersonalizedDraft, evaluateOutreachEligibility, evaluateReengagementReview, validateProspect } from "../../acquisition-policy.mjs";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const fail=(message:string,status:number)=>json({error:message},status);
const id=()=>crypto.randomUUID(),hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
async function authorized(request:Request,env:Env){return isOwnerApplicationHost(new URL(request.url).hostname)&&await requireOwner(request,env);}
const reengagementFrom = "FROM enquiries e JOIN people p ON p.id=e.person_id JOIN opportunities o ON o.id=e.opportunity_id";
const reengagementFilter = "e.marketing_consent=1 AND e.marketing_consent_recorded_at IS NOT NULL AND e.contact_consent=1 AND e.contact_preference='email' AND p.do_not_contact=0 AND lower(o.stage) NOT IN ('closed_not_proceeding','declined') AND p.email IS NOT NULL AND length(trim(p.email)) BETWEEN 3 AND 254 AND length(trim(p.email))-length(replace(trim(p.email),'@',''))=1 AND instr(trim(p.email),'@')>1 AND instr(substr(trim(p.email),instr(trim(p.email),'@')+1),'.')>1 AND trim(p.email) NOT GLOB '*[ <>]*' AND instr(trim(p.email),char(9))=0 AND instr(trim(p.email),char(10))=0 AND instr(trim(p.email),char(13))=0 AND NOT EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='INBOX' AND m.received_at>=e.created_at) AND NOT EXISTS (SELECT 1 FROM activity_events a WHERE a.enquiry_id=e.id AND (lower(a.event_type) LIKE '%booking%' OR lower(a.event_type) LIKE '%reply%' OR lower(a.event_type) LIKE '%declin%' OR lower(a.event_type) LIKE '%complaint%') AND a.occurred_at>=e.created_at)";
const relationshipRowsSql = `
 SELECT e.id AS record_id,'enquiry' AS record_type,e.created_at,e.id AS enquiry_id,e.name,p.email,e.interest,e.reference,
  p.id AS person_id,o.id AS opportunity_id,o.next_action,o.next_action_at,e.marketing_consent,e.marketing_consent_recorded_at,
  e.contact_consent,e.contact_preference,p.do_not_contact,o.stage AS opportunity_stage,
  EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='INBOX' AND m.received_at>=e.created_at) AS has_inbox_reply,
  EXISTS (SELECT 1 FROM activity_events a WHERE a.enquiry_id=e.id AND (lower(a.event_type) LIKE '%booking%' OR lower(a.event_type) LIKE '%reply%' OR lower(a.event_type) LIKE '%declin%' OR lower(a.event_type) LIKE '%complaint%') AND a.occurred_at>=e.created_at) AS has_customer_activity,
  NULL AS legacy_permission_status
 FROM enquiries e JOIN people p ON p.id=e.person_id JOIN opportunities o ON o.id=e.opportunity_id
 UNION ALL
 SELECT o.id AS record_id,'opportunity' AS record_type,o.created_at,NULL AS enquiry_id,p.full_name AS name,p.email,o.interest,
  'CRM opportunity' AS reference,p.id AS person_id,o.id AS opportunity_id,o.next_action,o.next_action_at,0 AS marketing_consent,
  NULL AS marketing_consent_recorded_at,0 AS contact_consent,NULL AS contact_preference,p.do_not_contact,o.stage AS opportunity_stage,
  EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='INBOX' AND m.received_at>=o.created_at) AS has_inbox_reply,
  0 AS has_customer_activity,NULL AS legacy_permission_status
 FROM opportunities o JOIN people p ON p.id=o.person_id
 WHERE NOT EXISTS (SELECT 1 FROM enquiries e WHERE e.opportunity_id=o.id)
 UNION ALL
 SELECT l.id AS record_id,'legacy_record' AS record_type,l.imported_at AS created_at,NULL AS enquiry_id,l.full_name AS name,l.email,
  l.legacy_stage AS interest,'Legacy · '||l.source_system AS reference,NULL AS person_id,NULL AS opportunity_id,
  l.legacy_next_action AS next_action,l.updated_at AS next_action_at,0 AS marketing_consent,NULL AS marketing_consent_recorded_at,
  0 AS contact_consent,NULL AS contact_preference,l.do_not_contact,l.legacy_stage AS opportunity_stage,0 AS has_inbox_reply,
  0 AS has_customer_activity,l.contact_permission_status AS legacy_permission_status
 FROM legacy_business_records l
`;
async function readReengagementPage(env:Env,cursor:{created_at:string;record_id:string;record_type:"enquiry"|"opportunity"|"legacy_record"}|null){
 const boundary=cursor?" WHERE (created_at>? OR (created_at=? AND (record_id>? OR (record_id=? AND record_type>?))))":"";
 const pageQuery="SELECT * FROM ("+relationshipRowsSql+") review"+boundary+" ORDER BY created_at ASC,record_id ASC,record_type ASC LIMIT 101";
 const [page,total,eligible]=await Promise.all([
  cursor?env.DB.prepare(pageQuery).bind(cursor.created_at,cursor.created_at,cursor.record_id,cursor.record_id,cursor.record_type).all():env.DB.prepare(pageQuery).all(),
  env.DB.prepare("SELECT COUNT(*) AS total FROM ("+relationshipRowsSql+")").first<{total:number}>(),
  env.DB.prepare("SELECT COUNT(*) AS total "+reengagementFrom+" WHERE "+reengagementFilter).first<{total:number}>()
 ]);
 const all=(page.results||[]) as Array<{record_id:string;record_type:string;created_at:string;[key:string]:unknown}>;
 const rows=all.slice(0,100).map(row=>({...row,...evaluateReengagementReview(row)}));
 const last=rows[rows.length-1];
 return {reengagement_candidates:rows,reengagement_next_cursor:all.length>100&&last?{created_at:last.created_at,record_id:last.record_id,record_type:last.record_type}:null,reengagement_candidate_total:Number(eligible?.total||0),reengagement_history_total:Number(total?.total||0)};
}
async function eventStatement(env:Env,a:{prospect:string;campaign?:string|null;person?:string|null;type:string;reference?:string;key:string;owner:string}){
 return env.DB.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,campaign_id,crm_person_id,event_type,source_reference,details_json,idempotency_key,created_by) VALUES (?,?,?,?,?,?, '{}',?,?)").bind(id(),a.prospect,a.campaign??null,a.person??null,a.type,a.reference??"",a.key,a.owner);
}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!(await authorized(request,env)))return fail("Owner access required.",401);
 const reqUrl=new URL(request.url);
 if(reqUrl.searchParams.get("view")==="archive_triage"){
  const stage=reqUrl.searchParams.get("stage"),limit=Number(reqUrl.searchParams.get("limit")||25);
  if(!Number.isSafeInteger(limit)||limit<1||limit>50)return fail("Invalid queue size.",400);
  try{const r=await readArchiveSummary(env.DB,stage,limit);return json(r,r.ok?200:r.status||503);}
  catch{return fail("Research classifications could not be read.",503);}
 }
 if(reqUrl.searchParams.get("view")==="archive_qualification_progress"){
  try{const result=await archiveQualificationSummary(env.DB);
   return json(result,result.ok?200:result.status||503);
  }catch{return fail("Archive qualification readback unavailable.",503);}
 }
 if(reqUrl.searchParams.get("view")==="archive_recovery_progress"){
  const tier=reqUrl.searchParams.get("tier"),limit=Number(reqUrl.searchParams.get("limit")||12);
  if(!Number.isSafeInteger(limit)||limit<1||limit>40)return fail("Choose a valid priority page size.",400);
  try{
   const [contact,discovery]=await Promise.all([
    emailSourceSummary(env.DB),discoveryPrioritySummary(env.DB,tier,limit)]);
   if(contact.ok===false||discovery.ok===false||!Array.isArray(contact.by_outcome)||!discovery.priority_totals)return fail("Research progress could not be verified.",503);
   return json({ok:true,observed_at:new Date().toISOString(),contact,discovery,
    historical_originals_preserved:true,marketing_permissions_not_assumed:true,
    no_customer_emails_sent:true});
  }catch(e){console.error("Archive progress report failed",e instanceof Error?e.name:"unknown");
   return fail("Research progress unavailable.",503);}
 }
 if(reqUrl.searchParams.get("view")==="research_queue"){
  const stages:Record<string,string>={
   all:"1=1",
   research:"p.contact_suppressed=0 AND p.status<>'disqualified' AND (p.contact_email IS NULL OR trim(p.contact_email)='')",
   contact_review:"p.contact_suppressed=0 AND p.status<>'disqualified' AND p.contact_email IS NOT NULL AND trim(p.contact_email)<>'' AND p.contact_basis='none'",
   basis_recorded:"p.contact_suppressed=0 AND p.status<>'disqualified' AND p.contact_email IS NOT NULL AND trim(p.contact_email)<>'' AND p.contact_basis<>'none'",
   held:"(p.contact_suppressed=1 OR p.status='disqualified')"
  };
  const stage=reqUrl.searchParams.get("stage")||"all";
  const after=reqUrl.searchParams.get("after")||"";
  const search=(reqUrl.searchParams.get("q")||"").trim();
  if(!Object.prototype.hasOwnProperty.call(stages,stage))return fail("Choose a supported research review stage.",400);
  if(after&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(after))return fail("Invalid next-page reference.",400);
  if(search.length>80)return fail("Search text must be 80 characters or less.",400);
  try{
   const where=" FROM acquisition_prospects p LEFT JOIN acquisition_campaigns c ON c.id=p.campaign_id WHERE "+stages[stage]+" AND (?='' OR instr(lower(coalesce(p.organization_name,'')||' '||coalesce(p.contact_email,'')||' '||coalesce(p.state,'')||' '||coalesce(p.sector,'')||' '||coalesce(p.postcode,'')||' '||coalesce(p.website_url,'')||' '||coalesce(c.name,'')),lower(?))>0)";
   const [records,total]=await Promise.all([
    env.DB.prepare("SELECT p.*,c.name AS campaign_name"+where+" AND p.id>? ORDER BY p.id ASC LIMIT 51").bind(search,search,after).all(),
    env.DB.prepare("SELECT COUNT(*) AS total"+where).bind(search,search).first<{total:number}>()
   ]);
   if(!records.success)return fail("The full research list could not be checked.",503);
   const page=(records.results||[]).slice(0,50);
   return json({ok:true,view:"research_queue",stage,q:search,observed_at:new Date().toISOString(),
    items:page,matching_total:Number(total?.total||0),page_limit:50,
    next_after:(records.results||[]).length>50?(page[page.length-1] as {id:string}).id:null,
    legal_send_clearance_verified:false,automatic_send:false,
    warning:"Research stages and owner-recorded contact bases do not certify legal permission, customer intent or delivery. This read-only list includes every matching stored CRM record, not unimported Library data."});
  }catch(error){
   console.error("Owner research queue unavailable",error instanceof Error?error.name:"unknown");
   return fail("The production research list could not be checked.",503);
  }
 }
 try{
 const [prospects,campaigns,metrics,drafts,mailbox,prospectTotals]=await Promise.all([
  env.DB.prepare("SELECT p.*,c.name AS campaign_name FROM acquisition_prospects p LEFT JOIN acquisition_campaigns c ON c.id=p.campaign_id ORDER BY p.updated_at DESC LIMIT 200").all(),
  env.DB.prepare("SELECT c.*,(SELECT COUNT(*) FROM acquisition_prospects p WHERE p.campaign_id=c.id) AS prospect_count,(SELECT COUNT(*) FROM activity_events a WHERE a.event_type='public_enquiry_received' AND CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.acquisition_attribution.campaign_id') END=c.id) AS visitor_attributed_enquiry_count FROM acquisition_campaigns c ORDER BY c.created_at DESC LIMIT 100").all(),
  env.DB.prepare("SELECT event_type,evidence_class,COUNT(*) AS total,MAX(occurred_at) AS latest_at FROM acquisition_events WHERE occurred_at>=datetime('now','-30 days') GROUP BY event_type,evidence_class").all(),
  env.DB.prepare("SELECT d.*,p.organization_name,p.contact_email,p.sector,c.name AS campaign_name,c.status AS campaign_status,delivery.status AS delivery_status,delivery.sent_at,delivery.error_code AS delivery_error FROM acquisition_outreach_drafts d JOIN acquisition_prospects p ON p.id=d.prospect_id JOIN acquisition_campaigns c ON c.id=d.campaign_id LEFT JOIN acquisition_outreach_deliveries delivery ON delivery.draft_id=d.id ORDER BY d.created_at DESC LIMIT 100").all(),
  env.DB.prepare("SELECT status,granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1").first(),
  env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='needs_permission' THEN 1 ELSE 0 END) AS needs_permission, SUM(CASE WHEN contact_email IS NOT NULL AND trim(contact_email)<>'' THEN 1 ELSE 0 END) AS with_business_email, SUM(CASE WHEN contact_suppressed=1 OR status='disqualified' THEN 1 ELSE 0 END) AS restricted, SUM(CASE WHEN contact_suppressed=0 AND status<>'disqualified' AND (contact_email IS NULL OR trim(contact_email)='') THEN 1 ELSE 0 END) AS research_no_contact, SUM(CASE WHEN contact_suppressed=0 AND status<>'disqualified' AND contact_email IS NOT NULL AND trim(contact_email)<>'' AND contact_basis='none' THEN 1 ELSE 0 END) AS contact_needs_review, SUM(CASE WHEN contact_suppressed=0 AND status<>'disqualified' AND contact_basis<>'none' THEN 1 ELSE 0 END) AS basis_recorded FROM acquisition_prospects").first()
 ]);
 return json({observed_at:new Date().toISOString(),prospects:prospects.results,prospect_totals:{total:Number(prospectTotals?.total??0),needs_permission:Number(prospectTotals?.needs_permission??0),with_business_email:Number(prospectTotals?.with_business_email??0),restricted:Number(prospectTotals?.restricted??0),research_no_contact:Number(prospectTotals?.research_no_contact??0),contact_needs_review:Number(prospectTotals?.contact_needs_review??0),basis_recorded:Number(prospectTotals?.basis_recorded??0),displayed:(prospects.results??[]).length,display_limit:200},campaigns:campaigns.results,drafts:drafts.results,event_metrics:metrics.results,
 send_capability:{enabled:Boolean(env.LARK_APP_SECRET&&mailbox?.status==="connected"&&String(mailbox?.granted_scopes||"").split(/\s+/).includes("mail:user_mailbox.message:send")),provider:"Lark Mail",sender:"mark@energywithmark.com.au",daily_limit:10,scheduled_worker_status:"not_independently_verified_from_pages",automatic_sending_verified:false,production_worker_switch:"unverified_from_this_request",reason:env.LARK_APP_SECRET&&mailbox?.status==="connected"&&String(mailbox?.granted_scopes||"").split(/\s+/).includes("mail:user_mailbox.message:send")?"Lark send permission is recorded. Actual automatic dispatch separately requires the Production follow-up Worker acquisition switch and current send-time safeguards. This page cannot verify that Worker switch.":"Lark Mail must be connected with message-send permission before an email campaign can be activated. This page cannot verify the separate Worker sending switch."}});
 }catch(error){console.error("Acquisition workspace read failed",error instanceof Error?error.name:"database_error");return fail("Acquisition workspace unavailable. Check the Production database schema and access permissions; no outreach action was taken.",503);}
};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const owner=await authorized(request,env);if(!owner)return fail("Owner access required.",401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return fail("The update must come from the owner workspace.",403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return fail("A JSON request is required.",415);
 if(Number(request.headers.get("content-length")||0)>180000)return fail("The request is too large.",413);
 try{
 const raw=await request.text();
 if(new TextEncoder().encode(raw).byteLength>180000)return fail("The request is too large.",413);
 let input:Record<string,any>;
 try { const parsed=JSON.parse(raw); if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return fail("A JSON object is required.",400); input=parsed; }
 catch {return fail("Invalid JSON request.",400);}
 let stagedOffset:number|null=null;
 if(input.action==="import_prepared_national_run108_batch"){
  // A deliberate owner action; the browser supplies an offset only, not research contact data.
  if(Object.keys(input).some(k=>!["action","offset"].includes(k)))return fail("The staged research request must not contain external data.",400);
  const offset=input.offset;
  if(!Number.isInteger(offset)||offset<0||offset%25!==0||offset>=619)return fail("Choose a valid staged research batch.",400);
  const reviewedRun108=await loadProtectedArchive(env.EWM_MEDIA,RUN108);
  if(!reviewedRun108||reviewedRun108.schema!=="ewm-national-research-staged-v1"||reviewedRun108.run!==108||reviewedRun108.rows.length!==619)
   return fail("The trusted research package is incomplete. No records imported.",503);
  const batch=reviewedRun108.rows.slice(offset,offset+25);
  // Compare date-only evidence in the actual Melbourne business calendar day.
  // At 8am AEDT it is still the previous UTC date; rejecting today's source would be wrong.
  const localParts=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const local=Object.fromEntries(localParts.map(x=>[x.type,x.value]));
  const today=Date.UTC(Number(local.year),Number(local.month)-1,Number(local.day));
  if(batch.some(row=>{
   const source=Date.parse(row.source_checked_at+"T00:00:00Z");
   return !Number.isFinite(source)||source>today||today-source>90*86400000||
    !/^Research ID (?:NAT-\d{5}|VIC-MFG-\d{3}) — /.test(row.verified_facts)||
    row.contact_basis!=="none"||
    Object.values(row).some(v=>typeof v==="string"&&v.includes("@"));
  }))return fail("This research batch has outdated, invalid or contact-bearing source information. Refresh the underlying evidence first.",409);
  input={action:"import_research_batch",rows:batch};
  stagedOffset=offset;
 }
 const action=input.action;
 if(action==="classify_unassigned_research"){
  if(Object.keys(input).some(k=>!["action","after"].includes(k)))
   return fail("Only the saved research cursor is accepted.",400);
  const after=input.after===undefined?"":String(input.after||"");
  try{const r=await classifyArchiveBatch(env.DB,after);return json(r,r.ok?200:r.status||503);}
  catch(e){console.error("Source archive triage failed",e instanceof Error?e.name:"unknown");
   return fail("Research classification could not be confirmed. No contacts promoted.",503);}
 }
 if(action==="record_archive_qualification_research"){
  if(Object.keys(input).sort().join("|")!=="action|assessments")
   return fail("Only case-specific research assessments are supported.",400);
  try{
   const result=await recordArchiveQualification(env.DB,input.assessments);
   return json(result,result.ok?200:result.status||503);
  }catch(e){console.error("Original qualification research save failed",e instanceof Error?e.name:"unknown");
   return fail("Case reviews could not be saved or verified. No contact was approved.",503);}
 }
 if(action==="prioritize_saved_contact_discovery"){
  if(Object.keys(input).some(k=>!["action","after"].includes(k)))
   return fail("Only the existing saved research cursor is accepted.",400);
  try{
   const result=await prioritizeDiscoveryBatch(env.DB,input.after===undefined?"":String(input.after||""));
   return json(result,result.ok?200:result.status||503);
  }catch(e){console.error("Saved research ranking failed",e instanceof Error?e.name:"unknown");
   return fail("Could not verify the priority work queue. No contact was approved.",503);}
 }
 if(action==="record_existing_email_source_checks"){
  if(Object.keys(input).sort().join("|")!=="action|records")
   return fail("Only original contact source check records are accepted.",400);
  try{
   const result=await storeExistingEmailSourceBatch(env.DB,input.records);
   return json(result,result.ok?200:result.status||503);
  }catch(e){console.error("Original email source evidence recording failed",e instanceof Error?e.name:"unknown");
   return fail("Could not finish contact-source recording. Readback required; no permission was granted.",503);}
 }
 if(action==="list_reengagement"){
  let cursor:{created_at:string;record_id:string;record_type:"enquiry"|"opportunity"|"legacy_record"}|null=null;
  if(input.cursor!==undefined&&input.cursor!==null){
   const raw=input.cursor;
   if(!raw||typeof raw!=="object"||typeof raw.created_at!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,3})?$/.test(raw.created_at)||typeof raw.record_id!=="string"||!/^[A-Za-z0-9._:-]{1,160}$/.test(raw.record_id)||!["enquiry","opportunity","legacy_record"].includes(raw.record_type))return fail("Re-engagement history cursor is invalid.",400);
   cursor={created_at:raw.created_at,record_id:raw.record_id,record_type:raw.record_type};
  }
  return json(await readReengagementPage(env,cursor));
 }

 if(action==="import_research_batch"){
  // Only reviewed *public-business* research enters this path. This is not
  // outreach activation, lead/customer conversion, or evidence of consent.
  const rows=input.rows;
  if(!Array.isArray(rows)||rows.length<1||rows.length>25)return fail("Import one to 25 reviewed research rows per batch.",400);
  const accepted:Array<{index:number;p:Record<string,any>}>=[];
  const issues:Array<{index:number;reason:string}>=[];
  let duplicates=0,linked=0;
  const seen=new Set<string>();
  for(let i=0;i<rows.length;i++){
   const row=rows[i];
   if(!row||typeof row!=="object"||Array.isArray(row)){
    issues.push({index:i,reason:"Invalid research row."});continue;
   }
   if(row.source_type!=="public_business_source"||!["none","verified_business_relevance"].includes(String(row.contact_basis||"none"))){
    issues.push({index:i,reason:"Bulk import accepts public-business research only. Record other permission types individually after reviewing the evidence."});continue;
   }
   const checked=validateProspect({...row,contact_basis:row.contact_basis||"none"});
   if(!checked.ok){issues.push({index:i,reason:checked.error});continue;}
   const p=checked.value as Record<string,any>;
   const nationalId=/^Research ID ((?:NAT-\d{5}|VIC-MFG-\d{3})) — /.exec(String(p.verified_facts||""))?.[1]||null;
   // Stable source ID across research runs; it never implies contact or permission.
   if(nationalId&&(p.contact_basis!=="none"||[p.contact_name,p.contact_email,p.contact_role,p.contact_evidence,p.contact_address_source_url,p.contact_expectation_evidence,p.contact_basis_checked_at].some(x=>String(x||"").trim()))){
    issues.push({index:i,reason:"National research import cannot carry contact details or presumed consent."});continue;
   }
   const sourceKey=nationalId?"national:"+nationalId:"prospect:"+(p.contact_email||p.organization_name.toLowerCase()+":"+p.source_url);
   const previous=await env.DB.prepare("SELECT id,organization_name FROM acquisition_prospects WHERE idempotency_key=? LIMIT 1").bind(sourceKey).first<{id:string;organization_name:string}>();
   if(previous){
    if(previous.organization_name.toLowerCase()!==p.organization_name.toLowerCase()){
     issues.push({index:i,reason:"National source identity conflicts with an existing business; legal operator review required."});continue;
    }
    duplicates++;continue;
   }
   const keys=[sourceKey,p.contact_email?"email:"+p.contact_email:null,p.website_url?"site:"+p.website_url:null,"org:"+p.organization_name.toLowerCase()].filter(Boolean) as string[];
   if(keys.some(key=>seen.has(key))){duplicates++;continue;}
   for(const key of keys)seen.add(key);
   const existing=await env.DB.prepare("SELECT id FROM acquisition_prospects WHERE (? IS NOT NULL AND lower(contact_email)=?) OR (? IS NOT NULL AND lower(website_url)=?) OR lower(organization_name)=lower(?) ORDER BY created_at LIMIT 1")
    .bind(p.contact_email,p.contact_email,p.website_url,p.website_url,p.organization_name).first<{id:string}>();
   if(existing){duplicates++;continue;}
   accepted.push({index:i,p});
  }
  const statements:any[]=[];
  const ids:string[]=[];
  for(const {p} of accepted){
   const person=p.contact_email?await env.DB.prepare("SELECT id FROM people WHERE lower(email)=? LIMIT 1").bind(p.contact_email).first<{id:string}>():null;
   if(person)linked++;
   const prospectId=id(),nationalId=/^Research ID ((?:NAT-\d{5}|VIC-MFG-\d{3})) — /.exec(String(p.verified_facts||""))?.[1]||null,
    key=nationalId?"national:"+nationalId:"prospect:"+(p.contact_email||p.organization_name.toLowerCase()+":"+p.source_url);
   ids.push(prospectId);
   statements.push(env.DB.prepare("INSERT INTO acquisition_prospects (id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,postcode,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,contact_address_source_url,contact_expectation_evidence,contact_basis_checked_at,crm_person_id,status,idempotency_key,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(prospectId,p.organization_name,p.contact_name,p.contact_email,p.contact_role,p.website_url,p.sector,p.state,p.postcode,p.source_type,p.source_url,p.source_checked_at,p.verified_facts,p.hypotheses,p.contact_basis,p.contact_evidence,p.contact_address_source_url,p.contact_expectation_evidence,p.contact_basis_checked_at,person?.id??null,p.contact_basis==="none"?"needs_permission":"researched",key,owner.email));
   statements.push(await eventStatement(env,{prospect:prospectId,person:person?.id,type:"research_logged",reference:p.source_url,key:"research:"+key,owner:owner.email}));
  }
  if(statements.length){
   // Atomic import+audit per small batch. Neither campaigns nor delivery drafts
   // are touched. Retries skip duplicates instead of creating new sendable work.
   await env.DB.batch(statements);
   const placeholders=ids.map(()=>"?").join(",");
   const saved=await env.DB.prepare("SELECT COUNT(*) AS total FROM acquisition_prospects WHERE id IN ("+placeholders+")").bind(...ids).first<{total:number}>();
   if(Number(saved?.total)!==ids.length)return fail("Import readback is incomplete. Check saved records before retrying; no messages were sent.",503);
  }
  return json({ok:true,received:rows.length,imported:ids.length,duplicates,skipped_invalid:issues.length,issues,matched_existing_crm_people:linked,contacts_emailed:0,campaigns_activated:0,imported_status:"research_only",
    staged_run:stagedOffset===null?null:108,staged_offset:stagedOffset,staged_total:stagedOffset===null?null:RUN108.count},200);
 }
 if(action==="record_prospect"){
  const checked=validateProspect(input.prospect);if(!checked.ok)return fail(checked.error,400);const p=checked.value;
  const person=p.contact_email?await env.DB.prepare("SELECT id FROM people WHERE lower(email)=? LIMIT 1").bind(p.contact_email).first<{id:string}>():null;
  const existing=await env.DB.prepare("SELECT id FROM acquisition_prospects WHERE (? IS NOT NULL AND lower(contact_email)=?) OR (? IS NOT NULL AND lower(website_url)=?) OR lower(organization_name)=lower(?) ORDER BY created_at LIMIT 1").bind(p.contact_email,p.contact_email,p.website_url,p.website_url,p.organization_name).first<{id:string}>();
  if(existing)return json({ok:true,duplicate:true,id:existing.id});
  const prospectId=id(),key="prospect:"+(p.contact_email||p.organization_name.toLowerCase()+":"+p.source_url);
  const res=await env.DB.prepare("INSERT INTO acquisition_prospects (id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,postcode,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,contact_address_source_url,contact_expectation_evidence,contact_basis_checked_at,crm_person_id,status,idempotency_key,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .bind(prospectId,p.organization_name,p.contact_name,p.contact_email,p.contact_role,p.website_url,p.sector,p.state,p.postcode,p.source_type,p.source_url,p.source_checked_at,p.verified_facts,p.hypotheses,p.contact_basis,p.contact_evidence,p.contact_address_source_url,p.contact_expectation_evidence,p.contact_basis_checked_at,person?.id??null,p.contact_basis==="none"?"needs_permission":"researched",key,owner.email).run();
  if(!res.success)return fail("Prospect could not be saved.",503);
  await eventStatement(env,{prospect:prospectId,person:person?.id,type:"research_logged",reference:p.source_url,key:"research:"+key,owner:owner.email}).then(s=>s.run());
  return json({ok:true,id:prospectId,linked_to_existing_crm_person:Boolean(person)},201);
 }
 if(action==="create_reengagement"){
  const enquiryId=String(input.enquiry_id||"");
  const e=await env.DB.prepare("SELECT e.id,e.person_id,e.opportunity_id,e.reference,e.name,e.email,e.interest,e.marketing_consent_recorded_at FROM enquiries e JOIN people p ON p.id=e.person_id JOIN opportunities o ON o.id=e.opportunity_id WHERE e.id=? AND e.marketing_consent=1 AND e.marketing_consent_recorded_at IS NOT NULL AND e.contact_consent=1 AND e.contact_preference='email' AND p.do_not_contact=0 AND lower(o.stage) NOT IN ('closed_not_proceeding','declined') AND NOT EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='INBOX' AND m.received_at>=e.created_at) AND NOT EXISTS (SELECT 1 FROM activity_events a WHERE a.enquiry_id=e.id AND (lower(a.event_type) LIKE '%booking%' OR lower(a.event_type) LIKE '%reply%' OR lower(a.event_type) LIKE '%declin%' OR lower(a.event_type) LIKE '%complaint%') AND a.occurred_at>=e.created_at)").bind(enquiryId).first<{id:string;person_id:string;opportunity_id:string;reference:string;name:string;email:string;interest:string;marketing_consent_recorded_at:string}>();
  if(!e)return fail("This enquiry is no longer eligible for re-engagement review.",409);
  const idem="crm-reengagement:"+e.id;
  const prior=await env.DB.prepare("SELECT id FROM acquisition_prospects WHERE idempotency_key=? OR (? IS NOT NULL AND lower(contact_email)=lower(?)) LIMIT 1").bind(idem,e.email,e.email).first<{id:string}>();
  if(prior)return json({ok:true,duplicate:true,id:prior.id});
  const prospectId=id(),name=(e.name||"Existing CRM contact").slice(0,160),now=new Date().toISOString();
  await env.DB.prepare("INSERT INTO acquisition_prospects (id,organization_name,contact_name,contact_email,sector,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,contact_basis_checked_at,crm_person_id,crm_opportunity_id,status,idempotency_key,created_by) VALUES (?,?,?,?,?,'customer_reengagement','https://energywithmark.com.au/',?,?,?,'explicit_opt_in',?,?,?,?,?,?,?)")
   .bind(prospectId,name,e.name,e.email,"home",now,"Existing CRM relationship: "+String(e.interest||"prior enquiry").slice(0,300)+".","Original customer history and timing instructions remain in the CRM.","Marketing consent recorded at "+e.marketing_consent_recorded_at+".",e.marketing_consent_recorded_at,e.person_id,e.opportunity_id,"researched",idem,owner.email).run();
  await (await eventStatement(env,{prospect:prospectId,person:e.person_id,type:"research_logged",reference:"CRM:"+e.reference,key:idem+":event",owner:owner.email})).run();
  return json({ok:true,id:prospectId},201);
 }
 if(action==="create_campaign"){
  const name=typeof input.name==="string"?input.name.trim():"",aud=typeof input.audience==="string"?input.audience.trim():"",obj=typeof input.objective==="string"?input.objective.trim():"",channel=String(input.channel||""),raw=typeof input.cta_url==="string"?input.cta_url.trim():"";
  let cta:URL;try{cta=new URL(raw);}catch{return fail("Use a working Energy With Mark HTTPS destination.",400);}
  if(cta.protocol!=="https:"||!["energywithmark.com.au","www.energywithmark.com.au"].includes(cta.hostname))return fail("Campaign links must use the canonical Energy With Mark domain.",400);
  if(name.length<2||name.length>120||aud.length<2||aud.length>240||obj.length<2||obj.length>500||!["email","partner","referral","organic"].includes(channel))return fail("Complete campaign name, audience, channel and objective.",400);
  const campaignId=id();await env.DB.prepare("INSERT INTO acquisition_campaigns (id,name,audience,channel,objective,cta_url,status,created_by) VALUES (?,?,?,?,?,?,'draft',?)").bind(campaignId,name,aud,channel,obj,cta.toString(),owner.email).run();
  return json({ok:true,id:campaignId,status:"draft"},201);
 }
 if(action==="set_campaign_status"){
  const campaignId=String(input.campaign_id||""),status=String(input.status||"");
  if(!/^[0-9a-f-]{36}$/i.test(campaignId)||!["active","paused","complete"].includes(status))return fail("Choose a valid campaign status.",400);
  const campaign=await env.DB.prepare("SELECT id,channel,status FROM acquisition_campaigns WHERE id=?").bind(campaignId).first<{id:string;channel:string;status:string}>();
  if(!campaign)return fail("Campaign not found.",404);
  if(campaign.status==="complete"&&status!=="complete")return fail("A completed campaign cannot be restarted.",409);
  if(status==="active"&&campaign.channel==="email"){
   const mailbox=await env.DB.prepare("SELECT status,granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1").first<{status:string;granted_scopes:string}>();
   if(!env.LARK_APP_SECRET||mailbox?.status!=="connected"||!String(mailbox.granted_scopes||"").split(/\s+/).includes("mail:user_mailbox.message:send"))return fail("Connect the Energy With Mark Lark Mailbox with message-send permission before activating an email campaign.",409);
  }
  await env.DB.prepare("UPDATE acquisition_campaigns SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,campaignId).run();
  return json({ok:true,id:campaignId,status,automatic_sending_verified:false,production_worker_switch:"unverified_from_this_request"});
 }

 if(action==="approve_prepared_draft"){
  // Separate owner action: a held prepared message is not permission to send.
  if(Object.keys(input).some(k=>!["action","draft_id","expected_body_sha256","owner_acknowledges_possible_automatic_send"].includes(k)))
   return fail("Only the exact draft approval fields are accepted.",400);
  const draftId=String(input.draft_id||""),hash=String(input.expected_body_sha256||"");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draftId)||
     !/^[0-9a-f]{64}$/i.test(hash)||input.owner_acknowledges_possible_automatic_send!==true)
   return fail("Review the exact message and explicitly acknowledge the automatic-send consequence.",400);
  const d=await env.DB.prepare("SELECT * FROM acquisition_outreach_drafts WHERE id=? LIMIT 1").bind(draftId).first<Record<string,any>>();
  if(!d)return fail("This prepared message was not found.",404);
  let snapshot:Record<string,unknown>;
  try { snapshot=JSON.parse(String(d.eligibility_snapshot_json||"{}")); }
  catch {return fail("The original eligibility record is unreadable; keep the message held.",409);}
  if(withApprovedEmailSignature(String(d.body||""))!==String(d.body||""))return fail("This older draft lacks the approved business signature. Keep it held and prepare a fresh signed message before outreach.",409);
  if(d.status!=="held"||snapshot.owner_approval_pending!==true||d.follow_up_number>0||
     String(d.body_sha256||"").toLowerCase()!==hash.toLowerCase())
   return fail("This message is not an unchanged prepared draft awaiting owner release.",409);
  const p=await env.DB.prepare("SELECT * FROM acquisition_prospects WHERE id=?").bind(d.prospect_id).first<Record<string,any>>();
  const c=await env.DB.prepare("SELECT * FROM acquisition_campaigns WHERE id=?").bind(d.campaign_id).first<Record<string,any>>();
  if(!p||!c||c.status!=="active"||c.channel!=="email"||p.campaign_id!==c.id)
   return fail("An active, matching email campaign is required before releasing a draft.",409);
  const eligibility=evaluateOutreachEligibility(p,c);
  if(!eligibility.eligible)return json({ok:false,status:"held",eligibility,reason:"Recheck all current recipient and source restrictions."},409);
  if(await env.DB.prepare("SELECT 1 FROM acquisition_outreach_deliveries WHERE draft_id=? LIMIT 1").bind(draftId).first())
   return fail("This message already has a delivery attempt or hold. It cannot be released again.",409);
  const [personHold,eventHold]=await Promise.all([
   env.DB.prepare("SELECT 1 FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1").bind(p.contact_email).first(),
   env.DB.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','bounce','provider_blocked') LIMIT 1").bind(p.id).first()
  ]);
  if(personHold||eventHold)return fail("This contact has a do-not-contact, decline or unsubscribe restriction.",409);
  const already=await env.DB.prepare("SELECT 1 FROM acquisition_outreach_drafts WHERE prospect_id=? AND id<>? AND status='review_ready' LIMIT 1")
   .bind(p.id,draftId).first();
  if(already)return fail("Another message is already awaiting delivery for this organisation.",409);
  const result=await env.DB.batch([
   env.DB.prepare("UPDATE acquisition_outreach_drafts SET status='review_ready' WHERE id=? AND status='held' AND body_sha256=? AND json_valid(eligibility_snapshot_json)=1 AND json_extract(eligibility_snapshot_json,'$.owner_approval_pending')=1 AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries delivery WHERE delivery.draft_id=acquisition_outreach_drafts.id) AND EXISTS(SELECT 1 FROM acquisition_campaigns campaign WHERE campaign.id=acquisition_outreach_drafts.campaign_id AND campaign.status='active' AND campaign.channel='email') AND EXISTS(SELECT 1 FROM acquisition_prospects p WHERE p.id=acquisition_outreach_drafts.prospect_id AND p.contact_suppressed=0 AND p.status<>'disqualified' AND p.campaign_id=acquisition_outreach_drafts.campaign_id AND p.contact_basis<>'none' AND NOT EXISTS(SELECT 1 FROM people person WHERE lower(person.email)=lower(p.contact_email) AND person.do_not_contact=1) AND NOT EXISTS(SELECT 1 FROM acquisition_events ev WHERE ev.prospect_id=p.id AND ev.event_type IN ('unsubscribed','declined','bounce','provider_blocked')))")
    .bind(draftId,hash.toLowerCase()),
   env.DB.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,campaign_id,crm_person_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) SELECT ?,prospect_id,campaign_id,NULL,'draft_prepared',?,? ,?,?,'owner_reported' FROM acquisition_outreach_drafts WHERE id=? AND status='review_ready'")
    .bind(id(),draftId,JSON.stringify({review_action:"explicit_owner_draft_release",owner_acknowledged_worker_may_send:true,body_sha256:hash.toLowerCase(),not_a_provider_send:true}),"draft-release:"+draftId,owner.email,draftId)
  ]);
  if(!result[0]?.success||Number(result[0].meta?.changes)!==1||!result[1]?.success)
   return fail("The message changed or is not safe to release. No new approval has been confirmed.",409);
  // Completing a draft decision must clear its Today reminder immediately,
  // but only if no other held message in this campaign still needs review.
  let todayJobCompleted=false;
  try{
   const completed=await env.DB.prepare(`UPDATE ewm_native_agent_jobs
     SET status='completed',updated_at=CURRENT_TIMESTAMP
     WHERE agent='business_manager' AND kind='campaign_approval'
       AND status='waiting_owner' AND idempotency_key=?
       AND NOT EXISTS (
         SELECT 1 FROM acquisition_outreach_drafts pending
         JOIN acquisition_campaigns c ON c.id=pending.campaign_id
         WHERE pending.campaign_id=? AND pending.status='held'
           AND c.status='active' AND c.channel='email'
           AND json_valid(pending.eligibility_snapshot_json)=1
           AND json_extract(pending.eligibility_snapshot_json,'$.owner_approval_pending')=1
           AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=pending.id)
       )`)
    .bind("campaign-review:"+d.campaign_id,d.campaign_id).run();
   todayJobCompleted=Number(completed?.meta?.changes||0)===1;
  }catch(error){
   console.warn("Campaign approval saved but Today reconciliation deferred",error instanceof Error?error.name:"unknown");
  }
  return json({ok:true,draft_id:draftId,status:"review_ready",approved_by_owner:true,
    today_campaign_review_completed:todayJobCompleted,
    mail_sent:false,production_worker_switch:"not_independently_verified",
    warning:"The message is now eligible for an enabled Production Worker to attempt delivery during its sending window. This action is not proof it was sent."});
 }
 if(action==="prepare_draft"){
  const prospectId=String(input.prospect_id||""),campaignId=String(input.campaign_id||"");
  const p=await env.DB.prepare("SELECT * FROM acquisition_prospects WHERE id=?").bind(prospectId).first<Record<string,any>>();
  const c=await env.DB.prepare("SELECT * FROM acquisition_campaigns WHERE id=?").bind(campaignId).first<Record<string,any>>();
  if(!p||!c)return fail("Choose a saved prospect and campaign.",404);
  const eligibility=evaluateOutreachEligibility(p,c);if(!eligibility.eligible)return json({ok:false,status:"held",eligibility},409);
  const bytes=crypto.getRandomValues(new Uint8Array(32)),token=btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const tokenHash=await digest(token),unsub="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+encodeURIComponent(token);
  let sourceReason:null|{fact:string;source_url:string;source_checked_on:string}=null;
  if(p.source_type!=="customer_reengagement"){
   const latest=await env.DB.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=? AND event_type='research_logged' AND json_valid(details_json)=1 AND json_extract(details_json,'$.kind')='checked_outreach_reason_v1' ORDER BY rowid DESC LIMIT 1")
    .bind(prospectId).first<{details_json:string}>();
   if(latest){
    let evidence:unknown=null;
    try{evidence=JSON.parse(latest.details_json);}catch{}
    sourceReason=usableSavedWhy(evidence,p) as typeof sourceReason;
    if(!sourceReason)return fail("The saved personal reason is out of date or its source no longer matches this business. Refresh and check it before preparing a message.",409);
   }
  }
  let copy:ReturnType<typeof createPersonalizedDraft>;
  try{copy=createPersonalizedDraft({...p,...(sourceReason?{outreach_why_fact:sourceReason.fact}:{})},c,unsub);}
  catch(error){return fail(error instanceof Error?error.message:"A verified, short and relevant reason is needed for this personal email.",409);}
  const key="draft:"+prospectId+":"+campaignId;
  const prior=await env.DB.prepare("SELECT id,status FROM acquisition_outreach_drafts WHERE idempotency_key=?").bind(key).first<{id:string;status:string}>();
  if(prior)return json({ok:true,duplicate:true,id:prior.id,status:prior.status,approval_pending:prior.status==="held",eligibility,automatic_send_verified:false,production_worker_switch:"unverified_from_this_request"});
  if(p.source_type==="customer_reengagement"){
   const sent=await env.DB.prepare("SELECT 1 FROM acquisition_outreach_deliveries WHERE prospect_id=? AND status='sent' LIMIT 1").bind(prospectId).first();
   const pending=await env.DB.prepare("SELECT 1 FROM acquisition_outreach_drafts WHERE prospect_id=? AND follow_up_number=0 AND status='review_ready' LIMIT 1").bind(prospectId).first();
   if(sent||pending)return fail("This re-engagement episode already has an initial message; schedule a contextual follow-up or wait for its outcome.",409);
  }
  const signedBody=withApprovedEmailSignature(copy.body);
  if(!signedBody||signedBody.length>8000)return fail("The signed message is too long. Shorten it before preparing the draft.",409);
  const draftId=id(),bodyHash=await digest(signedBody);
  await env.DB.batch([
   env.DB.prepare("UPDATE acquisition_prospects SET campaign_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(campaignId,prospectId),
   env.DB.prepare("INSERT INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES(?,?)").bind(tokenHash,prospectId),
   env.DB.prepare("INSERT INTO acquisition_outreach_drafts (id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by) VALUES(?,?,?,'email',?,?,?,'held',?,?,?)").bind(draftId,prospectId,campaignId,copy.subject,signedBody,JSON.stringify({...eligibility,owner_approval_pending:true,prepared_not_authorised_to_send:true,personalisation_quality:{...copy.quality,...(sourceReason?{reason_source_url:sourceReason.source_url,reason_checked_on:sourceReason.source_checked_on,owner_recorded_source_review:true}:{})}}),bodyHash,key,owner.email),
   await eventStatement(env,{prospect:prospectId,campaign:campaignId,person:p.crm_person_id,type:"draft_prepared",key:"draft-event:"+key,owner:owner.email})
  ]);
  return json({ok:true,id:draftId,subject:copy.subject,body:signedBody,status:"held",approval_pending:true,personalisation_quality:copy.quality,automatic_send_verified:false,production_worker_switch:"unverified_from_this_request",eligibility},201);
 }
 if(action==="schedule_reengagement_followup"){
  const prospectId=String(input.prospect_id||""),campaignId=String(input.campaign_id||""),reason=typeof input.reason==="string"?input.reason.trim():"";
  const dueRaw=typeof input.send_after==="string"?input.send_after:"",dueMs=Date.parse(dueRaw),now=Date.now();
  if(!/^[0-9a-f-]{36}$/i.test(prospectId)||!/^[0-9a-f-]{36}$/i.test(campaignId)||reason.length<20||reason.length>400||!Number.isFinite(dueMs)||dueMs<now+5*60*1000||dueMs>now+180*86400000)return fail("Add a relationship-specific reason and a send time between five minutes and 180 days from now.",400);
  const prospect=await env.DB.prepare("SELECT * FROM acquisition_prospects WHERE id=?").bind(prospectId).first<Record<string,any>>();
  const campaign=await env.DB.prepare("SELECT * FROM acquisition_campaigns WHERE id=?").bind(campaignId).first<Record<string,any>>();
  if(!prospect||!campaign||prospect.source_type!=="customer_reengagement"||!prospect.crm_person_id||!prospect.crm_opportunity_id)return fail("Choose a CRM-linked previous enquiry.",409);
  if(prospect.campaign_id!==campaignId)return fail("Use the campaign that sent the initial re-engagement; a new campaign cannot restart this episode.",409);
  if(campaign.channel!=="email"||campaign.status!=="active")return fail("Activate the eligible email campaign before scheduling its re-engagement follow-up.",409);
  const eligibility=evaluateOutreachEligibility(prospect,campaign);if(!eligibility.eligible)return fail("The contact is no longer eligible: "+eligibility.reasons.join(" "),409);
  const initial=await env.DB.prepare("SELECT COUNT(*) AS total FROM acquisition_outreach_drafts d JOIN acquisition_outreach_deliveries x ON x.draft_id=d.id WHERE d.prospect_id=? AND d.follow_up_number=0 AND x.status='sent'").bind(prospectId).first<{total:number}>();
  if(Number(initial?.total||0)<1)return fail("A provider-confirmed initial re-engagement is required first.",409);
  const sent=await env.DB.prepare("SELECT COUNT(*) AS total FROM acquisition_outreach_deliveries WHERE prospect_id=? AND status='sent'").bind(prospectId).first<{total:number}>();
  const next=Number(sent?.total||0);
  if(next<1||next>2)return fail("This relationship has reached the two-follow-up limit.",409);
  const existing=await env.DB.prepare("SELECT id FROM acquisition_outreach_drafts WHERE prospect_id=? AND follow_up_number=? LIMIT 1").bind(prospectId,next).first<{id:string}>();
  if(existing)return fail("This follow-up step is already scheduled or was already attempted.",409);
  const contact=await env.DB.prepare("SELECT e.id FROM enquiries e JOIN people p ON p.id=e.person_id JOIN opportunities o ON o.id=e.opportunity_id WHERE e.person_id=? AND e.opportunity_id=? AND lower(e.email)=? AND e.marketing_consent=1 AND e.marketing_consent_recorded_at IS NOT NULL AND e.contact_consent=1 AND e.contact_preference='email' AND p.do_not_contact=0 AND lower(o.stage) NOT IN ('closed_not_proceeding','declined') AND NOT EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='INBOX' AND m.received_at>=e.created_at) AND NOT EXISTS (SELECT 1 FROM lark_mail_messages m WHERE m.person_id=p.id AND m.folder_id='SENT' AND m.received_at>=e.created_at AND NOT EXISTS (SELECT 1 FROM acquisition_events a WHERE a.prospect_id=? AND a.campaign_id=? AND a.event_type='message_sent' AND a.evidence_class='provider_confirmed' AND a.source_reference=m.message_id)) AND NOT EXISTS (SELECT 1 FROM acquisition_events a WHERE a.prospect_id=? AND a.event_type IN ('reply_received','declined','unsubscribed','consultation_booked') AND a.occurred_at >= (SELECT MIN(x.sent_at) FROM acquisition_outreach_deliveries x JOIN acquisition_outreach_drafts d ON d.id=x.draft_id WHERE x.prospect_id=? AND d.follow_up_number=0 AND x.status='sent')) AND NOT EXISTS (SELECT 1 FROM activity_events a WHERE a.enquiry_id=e.id AND (lower(a.event_type) LIKE '%booking%' OR lower(a.event_type) LIKE '%reply%' OR lower(a.event_type) LIKE '%declin%' OR lower(a.event_type) LIKE '%complaint%') AND a.occurred_at>=e.created_at) LIMIT 1").bind(prospect.crm_person_id,prospect.crm_opportunity_id,String(prospect.contact_email).toLowerCase(),prospectId,campaignId,prospectId,prospectId).first();
  if(!contact)return fail("A reply, booking, decline, complaint, changed permission or unrelated outbound contact now holds this follow-up.",409);
  const prior=await env.DB.prepare("SELECT d.subject FROM acquisition_outreach_drafts d JOIN acquisition_outreach_deliveries x ON x.draft_id=d.id WHERE d.prospect_id=? AND x.status='sent' ORDER BY x.sent_at DESC LIMIT 1").bind(prospectId).first<{subject:string}>();
  const tokenBytes=crypto.getRandomValues(new Uint8Array(32)),token=btoa(String.fromCharCode(...tokenBytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const tokenHash=await digest(token),unsubscribe="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+encodeURIComponent(token);
  const name=String(prospect.contact_name||"there").trim().split(/\s+/)[0],safeReason=reason.replace(/[\r\n\x00-\x1f\x7f]+/g," ").slice(0,400);
  const subject=("Following up: "+String(prior?.subject||campaign.name).replace(/[\r\n]+/g," ").slice(0,150)).slice(0,180);
  const body="Hi "+name+",\n\nI’m following up because "+safeReason+". If it is useful to continue the conversation, reply to this email or use "+campaign.cta_url+". If the timing has changed, no reply is needed.\n\nYou can opt out of future marketing at any time: "+unsubscribe+"\n\nRegards,\nMark\nEnergy With Mark";
  const signedBody=withApprovedEmailSignature(body);
  if(!signedBody||signedBody.length>8000)return fail("The signed follow-up is too long. Shorten the original message.",409);
  const bodyHash=await digest(signedBody),draftId=id(),key="reengagement-followup:"+prospectId+":"+campaignId+":"+next;
  await env.DB.batch([
   env.DB.prepare("INSERT INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES(?,?)").bind(tokenHash,prospectId),
   env.DB.prepare("INSERT INTO acquisition_outreach_drafts (id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by,follow_up_number,follow_up_reason,send_after) VALUES (?,?,?,'email',?,?,?,'review_ready',?,?,?,?,?,?)").bind(draftId,prospectId,campaignId,subject,signedBody,JSON.stringify({...eligibility,follow_up_number:next,follow_up_reason:reason,send_after:new Date(dueMs).toISOString()}),bodyHash,key,owner.email,next,reason,new Date(dueMs).toISOString()),
   await eventStatement(env,{prospect:prospectId,campaign:campaignId,person:prospect.crm_person_id,type:"draft_prepared",key:"followup-draft-event:"+key,owner:owner.email})
  ]);
  return json({ok:true,id:draftId,status:"review_ready",follow_up_number:next,send_after:new Date(dueMs).toISOString(),automatic_send_verified:false,production_worker_switch:"unverified_from_this_request"},201);
 }
 if(action==="record_outcome"){
  const prospectId=String(input.prospect_id||""),type=String(input.event_type||""),ref=typeof input.source_reference==="string"?input.source_reference.trim():"";
  if(!["message_sent","delivery_confirmed","reply_received","declined","consultation_booked","assessment_requested","proposal_issued","customer_won","bounce","provider_blocked","partner_introduction"].includes(type)||!ref||ref.length>240)return fail("Choose an outcome and evidence reference.",400);
  const p=await env.DB.prepare("SELECT campaign_id,crm_person_id FROM acquisition_prospects WHERE id=?").bind(prospectId).first<{campaign_id:string|null;crm_person_id:string|null}>();if(!p)return fail("Prospect not found.",404);
  await (await eventStatement(env,{prospect:prospectId,campaign:p.campaign_id,person:p.crm_person_id,type,reference:ref,key:"outcome:"+prospectId+":"+type+":"+ref,owner:owner.email})).run();
  if(type==="declined"||type==="bounce")await env.DB.prepare("UPDATE acquisition_prospects SET contact_suppressed=1,status='disqualified',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(prospectId).run();
  return json({ok:true});
 }
 return fail("Choose a supported acquisition action.",400);
 }catch(error){console.error("Acquisition update failed",error instanceof Error?error.name:"database_error");return fail("The acquisition update could not be saved.",503);}
};
