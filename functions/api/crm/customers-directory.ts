// Owner-only, server-side searchable CUSTOMER relationships with one lifecycle source.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {melbourneDay} from "../../customer-lifecycle-policy.mjs";
type E=Env&{DB:D1Database};
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const escapeSearch=(x:string)=>x.replace(/[\\%_]/g,"\\$&");
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return response({error:"Owner sign-in required."},401);
 if(!env.DB)return response({error:"Customer database unavailable."},503);
 const url=new URL(request.url),q=String(url.searchParams.get("q")||"").trim(),mode=url.searchParams.get("mode")||"priority";
 if(q.length>100||!["priority","active","follow_up_later","closed","all"].includes(mode))
  return response({error:"Choose a valid customer search or view."},400);
 if(q&&q.length<2)return response({error:"Enter at least two letters or numbers to search."},400);
 const pattern="%"+escapeSearch(q)+"%",today=melbourneDay();
 // Search always includes archived records; default browsing does not.
 const statusExpr="COALESCE(json_extract(lifecycle.details_json,'$.status'),'active')";
 const dayExpr="json_extract(lifecycle.details_json,'$.followup_day')";
 let statusFilter="1=1";
 if(!q){
  if(mode==="priority")statusFilter=`(${statusExpr}='active' OR (${statusExpr}='follow_up_later' AND ${dayExpr}<='${today}'))`;
  else if(mode==="active")statusFilter=`${statusExpr}='active'`;
  else if(mode==="follow_up_later")statusFilter=`${statusExpr}='follow_up_later'`;
  else if(mode==="closed")statusFilter=`${statusExpr} IN ('closed','do_not_contact')`;
 }
 try{
  const sql=`SELECT c.id,c.display_name,c.customer_type,c.updated_at,
   ${statusExpr} AS lifecycle_status,${dayExpr} AS followup_day,
   (SELECT p.phone FROM customer_contacts cc JOIN people p ON p.id=cc.person_id
    WHERE cc.customer_id=c.id AND cc.is_primary=1 LIMIT 1) AS phone,
   (SELECT p.email FROM customer_contacts cc JOIN people p ON p.id=cc.person_id
    WHERE cc.customer_id=c.id AND cc.is_primary=1 LIMIT 1) AS email,
   (SELECT o.interest FROM opportunities o WHERE o.customer_id=c.id ORDER BY o.updated_at DESC LIMIT 1) AS interest,
   (SELECT o.next_action FROM opportunities o WHERE o.customer_id=c.id AND o.stage NOT IN
     ('closed','closed_not_proceeding','declined','complete','project_cancelled')
    ORDER BY datetime(o.next_action_at) ASC LIMIT 1) AS next_action,
   (SELECT o.next_action_at FROM opportunities o WHERE o.customer_id=c.id AND o.stage NOT IN
     ('closed','closed_not_proceeding','declined','complete','project_cancelled')
    ORDER BY datetime(o.next_action_at) ASC LIMIT 1) AS next_action_at,
   (SELECT COUNT(*) FROM opportunities o WHERE o.customer_id=c.id AND o.stage NOT IN
     ('closed','closed_not_proceeding','declined','complete','project_cancelled')) AS active_opportunities,
   COALESCE((SELECT MAX(e.occurred_at) FROM customer_relationship_events e WHERE e.customer_id=c.id),c.updated_at) AS latest_activity
   FROM customers c
   LEFT JOIN customer_relationship_events lifecycle ON lifecycle.id=(
    SELECT e.id FROM customer_relationship_events e
    WHERE e.customer_id=c.id AND e.event_type='customer_updated'
     AND json_extract(e.details_json,'$.record_kind')='customer_lifecycle'
    ORDER BY e.occurred_at DESC,e.rowid DESC LIMIT 1)
   WHERE (${statusFilter}) AND (?='' OR c.display_name LIKE ? ESCAPE '\\'
    OR EXISTS(SELECT 1 FROM customer_contacts cc JOIN people p ON p.id=cc.person_id
     WHERE cc.customer_id=c.id AND (p.full_name LIKE ? ESCAPE '\\' OR p.email LIKE ? ESCAPE '\\' OR p.phone LIKE ? ESCAPE '\\'))
    OR EXISTS(SELECT 1 FROM customer_properties cp JOIN properties p ON p.id=cp.property_id
     WHERE cp.customer_id=c.id AND (p.address_line LIKE ? ESCAPE '\\' OR p.suburb LIKE ? ESCAPE '\\' OR p.property_name LIKE ? ESCAPE '\\'))
    OR EXISTS(SELECT 1 FROM customer_relationship_events e WHERE e.customer_id=c.id AND e.event_type='customer_created'
     AND (json_extract(e.details_json,'$.phone') LIKE ? ESCAPE '\\' OR json_extract(e.details_json,'$.address') LIKE ? ESCAPE '\\')))
   ORDER BY CASE
     WHEN ${statusExpr}='follow_up_later' AND ${dayExpr}<='${today}' THEN 0
     WHEN ${statusExpr}='active' AND EXISTS(SELECT 1 FROM opportunities o
      WHERE o.customer_id=c.id AND o.stage NOT IN ('closed','closed_not_proceeding','declined','complete','project_cancelled')
       AND datetime(o.next_action_at)<=datetime('now')) THEN 1
     WHEN ${statusExpr}='active' AND EXISTS(SELECT 1 FROM opportunities o
      WHERE o.customer_id=c.id AND o.stage NOT IN ('closed','closed_not_proceeding','declined','complete','project_cancelled')) THEN 2
     ELSE 3 END,
    datetime(latest_activity) DESC,lower(c.display_name) ASC LIMIT ?`;
  const params=[q,pattern,pattern,pattern,pattern,pattern,pattern,pattern,pattern,pattern,q?50:mode==="priority"?15:50];
  const result=await env.DB.prepare(sql).bind(...params).all<any>();
  return response({ok:true,customers:result.results||[],query:q,mode,day:today,
    limit:q?50:mode==="priority"?15:50,
    note:q?"Search includes paused and closed records.":mode==="priority"?
      "Showing active customers and due follow-ups. Paused and closed customers remain searchable.":
      "Showing the selected customer status without deleting previous records."});
 }catch(error){
  console.error("Customer directory lookup failed",error instanceof Error?error.name:"unknown");
  return response({error:"Customers could not be checked. No records were changed."},503);
 }
};
