// One CRM customer lifecycle readback for Today. No cron, duplicate reminder or new task store.
// The same persisted owner decision drives the customer list and the day's reengagement job.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {interpretLifecycle,melbourneDay} from "../../customer-lifecycle-policy.mjs";
type E=Env&{DB:D1Database};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return reply({error:"Owner sign-in required."},401);
 if(!env.DB)return reply({error:"Customer database unavailable."},503);
 const today=melbourneDay();
 const sql=`SELECT e.id,e.customer_id,c.display_name,e.details_json,e.occurred_at,
   (SELECT MAX(p.do_not_contact) FROM customer_contacts cc
    JOIN people p ON p.id=cc.person_id WHERE cc.customer_id=c.id) AS contact_hold,
   (SELECT group_concat(o.id,'|') FROM opportunities o WHERE o.customer_id=c.id) AS opportunity_ids
   FROM customer_relationship_events e JOIN customers c ON c.id=e.customer_id
   WHERE e.event_type='customer_updated'
    AND json_extract(e.details_json,'$.record_kind')='customer_lifecycle'
    AND e.id=(SELECT x.id FROM customer_relationship_events x
     WHERE x.customer_id=e.customer_id AND x.event_type='customer_updated'
      AND json_extract(x.details_json,'$.record_kind')='customer_lifecycle'
     ORDER BY x.occurred_at DESC,x.rowid DESC LIMIT 1)
   ORDER BY e.customer_id ASC LIMIT ? OFFSET ?`;
 try{
  const records:any[]=[];let partial=false;
  // Bounded pages guard against silently hiding closure decisions if this list grows.
  for(let page=0;page<8;page++){
   const result=await env.DB.prepare(sql).bind(501,page*500).all<any>();
   const rows=result.results||[];
   records.push(...rows.slice(0,500));
   if(rows.length<=500)break;
   if(page===7)partial=true;
  }
  const suppressed:string[]=[],due:any[]=[],upcoming:any[]=[];
  for(const row of records){
   const l=interpretLifecycle(row);
   if(l.status==="unverified"){partial=true;continue}
   if(l.status==="active")continue;
   for(const opportunityId of String(row.opportunity_ids||"").split("|").filter(Boolean))suppressed.push(opportunityId);
   if(l.status!=="follow_up_later"||!l.followup_day)continue;
   const item={id:"reengage:"+row.customer_id,customer_id:row.customer_id,
    name:row.display_name,followup_day:l.followup_day,agreed_day:l.agreed_day,
    reason:l.reason_label||"Customer asked to be contacted later",
    contact_hold:Number(row.contact_hold)===1,
    href:"/crm/customer/?id="+encodeURIComponent(row.customer_id),
    status:"follow_up_later"};
   if(item.followup_day<=today)due.push(item);
   else upcoming.push(item);
  }
  return reply({ok:true,day:today,partial,
   suppressed_opportunity_ids:[...new Set(suppressed)],due,upcoming,
   note:"Future follow-ups come from actual saved customer decisions. Opening Today never sends a message or reopens a customer."});
 }catch(error){
  console.error("Customer lifecycle Today readback unavailable",error instanceof Error?error.name:"unknown");
  return reply({error:"Customer follow-ups could not be checked. No tasks were removed or completed."},503);
 }
};
