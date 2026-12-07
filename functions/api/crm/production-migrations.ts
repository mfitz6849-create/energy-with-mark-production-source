import {requireOwner, type Env} from "../../_auth";
import {ALL_NAMES,inspectOrderedHistory,verifiedSqlPlan,RELEASE_CONFIRMATION} from "../../production-migration-engine.mjs";
import {INDEX_ONLY_MIGRATION,isIndexOnlyMigration,inspectIndexOnlySchema} from "../../index-only-migration-policy.mjs";
import {INBOX_REPLY_INDEX_MIGRATION,isInboxReplyIndexMigration,inspectInboxReplyIndexSchema} from "../../inbox-reply-index-migration-policy.mjs";

const json=(body:unknown,status=200)=>Response.json(body,{status,
 headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
const host="energywithmark.com.au";
const noop={outbound_sent:false,backup_restore_performed:false,auto_activation:false};
// Metadata only; no business rows or customer details are exposed.
const indexSchemaSQL="SELECT type,name,tbl_name,sql FROM sqlite_master WHERE "+
 "(type='table' AND name IN ('acquisition_prospects','acquisition_events')) OR "+
 "(type='index' AND name IN ('acquisition_prospects_sector_summary_idx','acquisition_events_prospect_type_idx'))";

const inboxIndexSchemaSQL="SELECT type,name,tbl_name,sql FROM sqlite_master WHERE "+
 "(type='table' AND name IN ('acquisition_prospects','acquisition_outreach_deliveries','acquisition_events')) OR "+
 "(type='index' AND name IN ('acquisition_prospects_contact_email_lower_idx','acquisition_outreach_sent_prospect_idx','acquisition_prospects_sector_summary_idx','acquisition_events_prospect_type_idx'))";

async function permitted(request:Request,env:Env){
 if(new URL(request.url).hostname.toLowerCase()!==host)return false;
 return Boolean(await requireOwner(request,env));
}
async function history(db:D1Database){
 const result=await db.prepare("SELECT name FROM d1_migrations ORDER BY id").all<{name:string}>();
 const names=(result.results??[]).map(x=>x.name);
 return inspectOrderedHistory(names);
}
async function releasePreconditions(db:D1Database){
 const names=await db.prepare("SELECT name FROM d1_migrations ORDER BY id").all<{name:string}>();
 const state=inspectOrderedHistory((names.results??[]).map(x=>x.name));
 if(!state.ready)return {state,reason:"migration_history_diverged"};
 if(isIndexOnlyMigration(state)){
  // Migration 0028 creates indexes only. Do not require an operating CRM to be empty.
  // Existing, differently-defined index names fail closed before any write.
  const metadata=await db.prepare(indexSchemaSQL).all();
  const check=inspectIndexOnlySchema(metadata.results);
  if(!check.ready)return {state,reason:check.reason};
 }else if(isInboxReplyIndexMigration(state)){
  // 0029 adds indexes only; reject missing tables or conflicting definitions.
  const metadata=await db.prepare(inboxIndexSchemaSQL).all();
  // A recorded 0028 must actually contain its two reviewed indexes before
  // a populated CRM can accept index-only 0029.
  const prior=inspectIndexOnlySchema(metadata.results,true);
  if(!prior.ready)return {state,reason:"prior_index_migration_unverified:"+prior.reason};
  const check=inspectInboxReplyIndexSchema(metadata.results);
  if(!check.ready)return {state,reason:check.reason};
 }else{
  const row=await db.prepare(
   "SELECT (SELECT COUNT(*) FROM people) AS people, "+
   "(SELECT COUNT(*) FROM properties) AS properties, "+
   "(SELECT COUNT(*) FROM opportunities) AS opportunities, "+
   "(SELECT COUNT(*) FROM enquiries) AS enquiries, "+
   "(SELECT COUNT(*) FROM bill_documents) AS bills, "+
   "(SELECT COALESCE(SUM(used_bytes),0) FROM bill_document_storage_usage) AS used_bytes"
  ).first<Record<string,number>>();
  if(!row||Object.values(row).some(x=>x!==0))return {state,reason:"production_business_rows_or_bill_storage_changed"};
 }
 const columns=await db.prepare("PRAGMA table_info('d1_migrations')").all<{
  name:string;notnull:number;dflt_value:string|null;pk:number
 }>();
 if(!(columns.results??[]).some(x=>x.name==="name") ||
    (columns.results??[]).some(x=>x.name!=="name"&&x.notnull===1&&x.dflt_value===null&&x.pk===0))
  return {state,reason:"migration_ledger_shape_unverified"};
 if(typeof db.withSession!=="function")return {state,reason:"recovery_session_not_available"};
 const session=db.withSession("first-primary");
 await session.prepare("SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1").first();
 const bookmark=session.getBookmark();
 if(typeof bookmark!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{32}$/i).test(bookmark))
  return {state,reason:"d1_recovery_bookmark_not_observed"};
 return {state,reason:null};
}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!await permitted(request,env))return json({error:"Owner access required"},401);
 try {
  const state=await history(env.DB);
  return json({service:"ewm-production-release",status:state,...noop,
   instructions:"Only the signed owner can perform a confirmed, one-by-one transactional D1 migration. This GET never writes."},state.ready?200:409);
 }catch{return json({error:"Migration history unavailable. No write made."},503)}
};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 if(!await permitted(request,env))return json({error:"Owner access required"},401);
 if(request.headers.get("origin")!=="https://energywithmark.com.au" ||
    !request.headers.get("content-type")?.toLowerCase().startsWith("application/json") ||
    ["cross-site","same-site"].includes(request.headers.get("sec-fetch-site")||""))
  return json({error:"Same-origin JSON POST required"},403);
 let body:any;
 try{body=await request.json()}catch{return json({error:"Invalid confirmation"},400)}
 if(body?.confirmation!==RELEASE_CONFIRMATION ||
    !Number.isSafeInteger(body?.expectedApplied) ||
    typeof body?.migration!=="string")return json({error:"Exact confirmation required"},403);
 try {
  const gate=await releasePreconditions(env.DB);
  if(!gate.state.ready||gate.reason)return json({error:gate.reason||"migration_history_invalid",...noop},409);
  if(gate.state.completed)return json({error:"All migrations already recorded",status:gate.state,...noop},409);
  if(body.expectedApplied!==gate.state.applied || body.migration!==gate.state.next)
   return json({error:"Expected migration is not the next approved version",status:gate.state,...noop},409);
  const plan=await verifiedSqlPlan(gate.state.applied);
  const queries=plan.statements.map(sql=>env.DB.prepare(sql));
  // Cloudflare D1 documents db.batch() as an atomic transaction.
  // Ledger marker is committed with the SQL; any failed statement rolls back the batch.
  queries.push(env.DB.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(plan.name));
  await env.DB.batch(queries);
  if(plan.name===INDEX_ONLY_MIGRATION){
   const metadata=await env.DB.prepare(indexSchemaSQL).all();
   const check=inspectIndexOnlySchema(metadata.results,true);
   if(!check.ready)return json({error:"Index migration needs owner reconciliation: "+check.reason,...noop},503);
  }
  if(plan.name===INBOX_REPLY_INDEX_MIGRATION){
   const metadata=await env.DB.prepare(inboxIndexSchemaSQL).all();
   const check=inspectInboxReplyIndexSchema(metadata.results,true);
   if(!check.ready)return json({error:"Inbox indexes need owner reconciliation: "+check.reason,...noop},503);
  }
  const after=await history(env.DB);
  if(!after.ready||after.applied!==gate.state.applied+1)
   return json({error:"Migration write requires owner reconciliation",...noop},503);
  return json({applied_migration:plan.name,applied_count:after.applied,next:after.next,
   completed:after.completed,...noop},200);
 }catch{
  return json({error:"Migration stopped without certification; inspect owner DB before retrying",...noop},503);
 }
};
