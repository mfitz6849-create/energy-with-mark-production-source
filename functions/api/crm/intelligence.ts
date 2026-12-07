// Owner-authenticated direct intake and readback for Energy With Mark intelligence.
// The existing Lark internal transfer independently routes eligible held packages
// through the same bounded source-validation function during the manager's run.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {ingestIntelligencePackage} from "../../../workers/energy-with-mark-follow-up/src/intelligence-intake.js";
const response=(body:unknown,status=200)=>Response.json(body,{status,
 headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type E=Env&{DB:D1Database};
async function authorized(request:Request,env:E){
 return isOwnerApplicationHost(new URL(request.url).hostname)&&await requireOwner(request,env);
}
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await authorized(request,env))return response({error:"Owner sign-in required"},401);
 try{
  const [findings,jobs]=await Promise.all([
   env.DB.prepare("SELECT id,title,category,summary,source_url,source_checked_at,status,review_due_at,observed_status FROM ewm_knowledge_findings WHERE id LIKE 'intel-%' ORDER BY updated_at DESC LIMIT 30").all(),
   env.DB.prepare("SELECT id,agent,title,status,kind,source_url,updated_at,action_href FROM ewm_native_agent_jobs WHERE kind IN ('intelligence_verification','intelligence_action') ORDER BY updated_at DESC LIMIT 60").all()
  ]);
  if(findings.success===false||jobs.success===false)throw Error("readback_unavailable");
  const work=jobs.results||[];
  return response({ok:true,stage:"live_production_records",findings:findings.results||[],
   internal_jobs:work,internal_assigned:work.filter(x=>x.status==="delegated").length,
   internal_completed:work.filter(x=>x.status==="completed").length,
   published_claims_verified:0,external_actions_from_intelligence:0,
   note:"Source excerpt checked does not verify grant eligibility or authorise publishing, spending or outreach."});
 }catch{return response({ok:false,error:"Live intelligence records unavailable. Check the existing native Knowledge Hub schema."},503)}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!await authorized(request,env))return response({error:"Owner sign-in required"},401);
 const url=new URL(request.url);
 if(request.headers.get("origin")!==url.origin)return response({error:"Cross-origin write rejected"},403);
 if(!/application\/json/i.test(request.headers.get("content-type")||""))
  return response({error:"Use a small JSON intelligence package"},415);
 if(Number(request.headers.get("content-length")||0)>24000)
  return response({error:"Package exceeds size limit"},413);
 let content;
 try{const raw=await request.text();if(raw.length>24000)return response({error:"Package exceeds size limit"},413);content=JSON.parse(raw)}
 catch{return response({error:"Invalid JSON"},400)}
 try{
  const ready=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ewm_knowledge_findings'").first();
  if(!ready?.name)return response({error:"Knowledge Hub database has not yet initialised"},503);
  const result=await ingestIntelligencePackage(env.DB,content,fetch);
  return response({ok:result.status==="processed",...result,
   receipt_verified:result.status==="processed",executable_change:false,
   note:"Valid official excerpts are saved as needs_review and routed internally. External actions require existing separate approvals."},
   result.status==="processed"?200:result.status==="partial"?207:422);
 }catch{return response({ok:false,error:"The live intake failed before a complete receipt could be verified. Inspect source records before retrying."},503)}
};
