// Owner-only customer pause, closure and reopening. Event sourced into existing D1.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {decisionForClose,interpretLifecycle} from "../../customer-lifecycle-policy.mjs";
type E=Env&{DB:D1Database};
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const latest=`SELECT e.id,e.details_json,e.occurred_at
 FROM customer_relationship_events e
 WHERE e.customer_id=? AND e.event_type='customer_updated'
  AND json_extract(e.details_json,'$.record_kind')='customer_lifecycle'
 ORDER BY e.occurred_at DESC,e.rowid DESC LIMIT 1`;
const auth=async(req:Request,env:E)=>isOwnerApplicationHost(new URL(req.url).hostname)?await requireOwner(req,env):null;
const exists=async(env:E,id:string)=>await env.DB.prepare("SELECT id,display_name FROM customers WHERE id=?").bind(id).first<{id:string;display_name:string}>();
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const validId=(x:unknown)=>typeof x==="string"&&(UUID.test(x)||(x.startsWith("customer:")&&UUID.test(x.slice(9))));
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return response({error:"Owner sign-in required."},401);
 const id=new URL(request.url).searchParams.get("customer_id");
 if(!validId(id))return response({error:"Choose a valid customer record."},400);
 try{
  const customer=await exists(env,id!);
  if(!customer)return response({error:"Customer not found."},404);
  const row=await env.DB.prepare(latest).bind(id).first<any>();
  return response({ok:true,customer_id:id,customer_name:customer.display_name,lifecycle:interpretLifecycle(row),
   note:"Closing never deletes the customer, and reopening never restores contact permission."});
 }catch{return response({error:"Customer status could not be checked. No record has been changed."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const actor=await auth(request,env);
 if(!actor)return response({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return response({error:"Use your signed-in CRM."},403);
 if(!request.headers.get("content-type")?.includes("application/json")||Number(request.headers.get("content-length")||0)>4500)
  return response({error:"Invalid customer status request."},400);
 let body:any;
 try{const raw=await request.text();if(raw.length>4500)throw Error();body=JSON.parse(raw)}
 catch{return response({error:"Invalid customer status request."},400)}
 const id=body?.customer_id,action=body?.action;
 if(!validId(id)||!["close","reopen"].includes(action)||typeof body.expected_event_id!=="string"||
   body.expected_event_id.length>200)
  return response({error:"Open the customer's current record before changing its status."},400);
 try{
  const customer=await exists(env,id);
  if(!customer)return response({error:"Customer not found."},404);
  const old=await env.DB.prepare(latest).bind(id).first<any>();
  const current=interpretLifecycle(old);
  if(current.status==="unverified")return response({error:"Customer status evidence requires review; no changes were made."},409);
  if((old?.id||"")!==body.expected_event_id)
   return response({error:"Customer status has changed. Refresh this record before saving."},409);
  if(action==="reopen"&&current.status==="active")
   return response({ok:true,lifecycle:current,already_active:true});
  if(action==="close"&&!["active","follow_up_later"].includes(current.status))
   return response({error:"This customer is closed. Reopen it before making a different decision."},409);
  const decision=action==="reopen"?
   {record_kind:"customer_lifecycle",status:"active",reason:"reopened",reason_label:"Customer reopened",
    agreed_day:null,followup_day:null,note:typeof body.note==="string"?body.note.trim().slice(0,1000):"",
    owner_action_required:false,prior_status:current.status,contact_consent_unchanged:true}:
   decisionForClose(body.reason,body.followup_day,body.note??"");
  if(decision.error)return response({error:decision.error},400);
  const at=new Date().toISOString(),eventId=crypto.randomUUID(),details=JSON.stringify(decision);
  // Compare-and-swap the last lifecycle event as one atomic D1 insert.
  // Prevent a second tab from silently replacing a more recent decision.
  const insert=env.DB.prepare(`INSERT INTO customer_relationship_events
     (id,customer_id,actor_email,event_type,subject_type,subject_id,details_json,occurred_at)
     SELECT ?,c.id,?,'customer_updated','customer',c.id,?,?
     FROM customers c WHERE c.id=? AND COALESCE((
      SELECT x.id FROM customer_relationship_events x
      WHERE x.customer_id=c.id AND x.event_type='customer_updated'
        AND json_extract(x.details_json,'$.record_kind')='customer_lifecycle'
      ORDER BY x.occurred_at DESC,x.rowid DESC LIMIT 1
     ),'')=?`)
    .bind(eventId,actor.email,details,at,id,body.expected_event_id);
  const commands=[insert];
  if(action==="close"&&body.reason==="do_not_contact"){
   // This is an explicit no-contact instruction. Suppress linked contact records.
   // Reopening later MUST NOT reverse these existing contact restrictions.
   // These writes are conditional on the lifecycle event actually being saved.
   // A stale tab with zero inserted events must not silently change any contact.
   commands.push(env.DB.prepare(`UPDATE people SET do_not_contact=1
    WHERE id IN (SELECT person_id FROM customer_contacts WHERE customer_id=?)
     AND EXISTS(SELECT 1 FROM customer_relationship_events WHERE id=? AND customer_id=?)`).bind(id,eventId,id));
   // Keep the same explicit opt-out across the existing acquisition prospecting records.
   commands.push(env.DB.prepare(`UPDATE acquisition_prospects
    SET contact_suppressed=1,updated_at=?
    WHERE crm_person_id IN (SELECT person_id FROM customer_contacts WHERE customer_id=?)
     AND EXISTS(SELECT 1 FROM customer_relationship_events WHERE id=? AND customer_id=?)`).bind(at,id,eventId,id));
   commands.push(env.DB.prepare(`UPDATE acquisition_prospects
    SET contact_suppressed=1,updated_at=?
    WHERE lower(contact_email) IN (
      SELECT lower(p.email) FROM people p JOIN customer_contacts cc ON cc.person_id=p.id
      WHERE cc.customer_id=? AND p.email IS NOT NULL AND p.email<>''
    ) AND EXISTS(SELECT 1 FROM customer_relationship_events WHERE id=? AND customer_id=?)`).bind(at,id,eventId,id));
  }
  const rows=await env.DB.batch(commands);
  if(Number(rows?.[0]?.meta?.changes||0)!==1)
   return response({error:"Customer status has changed. Refresh before saving."},409);
  // Read back the authoritative lifecycle event before declaring success.
  const fresh=await env.DB.prepare(latest).bind(id).first<any>();
  if(fresh?.id!==eventId)return response({error:"Decision was recorded but could not be read back. Refresh the customer record."},503);
  return response({ok:true,customer_id:id,lifecycle:interpretLifecycle(fresh),
   note:action==="reopen"?"Customer reopened. Existing no-contact restrictions remain unchanged.":
    "Customer safely closed or paused. An agreed future follow-up appears on Today when due. No message was sent."});
 }catch(error){
  console.error("Owner customer lifecycle save failed",error instanceof Error?error.name:"unknown");
  return response({error:"The customer decision could not be confirmed. Refresh the record."},503);
 }
};
