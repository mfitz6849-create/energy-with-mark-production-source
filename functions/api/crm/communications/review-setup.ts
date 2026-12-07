import {requireOwner,type Env} from "../../../_auth";
const reply=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 if(new URL(request.url).hostname!=="energywithmark.com.au"||
    request.headers.get("origin")!=="https://energywithmark.com.au"||
    !request.headers.get("content-type")?.startsWith("application/json")||
    !(await requireOwner(request,env)))return reply({error:"Owner sign-in required."},403);
 try{
  const input=await request.json() as {confirmation?:string};
  if(input?.confirmation!=="ENABLE SAVED EMAIL REVIEW DECISIONS")return reply({error:"Confirm enabling saved task decisions."},403);
  const table=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='lark_mail_review_decisions'").first();
  const history=await env.DB.prepare("SELECT name FROM d1_migrations ORDER BY id").all<{name:string}>();
  const names=(history.results??[]).map(x=>x.name);
  const applied=names.length===26&&names[25]==="0026_owner_unavailability_blocks.sql";
  const ready=names.length===27&&names[26]==="0027_lark_mail_review_decisions.sql";
  if(ready&&table)return reply({ok:true,already_ready:true});
  if(!applied||table)return reply({error:"Task controls are not ready for an automatic safe setup. No changes made."},409);
  const mail=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='lark_mail_messages'").first();
  if(!mail)return reply({error:"Mail history is unavailable. Nothing was changed."},409);
  await env.DB.batch([
   env.DB.prepare("CREATE TABLE IF NOT EXISTS lark_mail_review_decisions (message_id TEXT PRIMARY KEY REFERENCES lark_mail_messages(message_id),decision TEXT NOT NULL CHECK(decision IN ('not_required','reopened')),reason TEXT NOT NULL CHECK(reason IN ('test_or_unrelated','restored')),decided_at TEXT NOT NULL,decided_by TEXT NOT NULL DEFAULT 'owner')"),
   env.DB.prepare("CREATE INDEX IF NOT EXISTS lark_mail_review_state_idx ON lark_mail_review_decisions(decision,decided_at DESC)"),
   env.DB.prepare("INSERT INTO d1_migrations(name) VALUES('0027_lark_mail_review_decisions.sql')")
  ]);
  return reply({ok:true,enabled:true,original_messages_preserved:true});
 }catch{return reply({error:"The one-time task setup could not be confirmed. No email has been changed."},503)}
};