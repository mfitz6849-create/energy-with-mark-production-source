import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type Row={id:string;reference:string;name:string;opportunity_id:string;stage:string;next_action:string|null;next_action_at:string|null;status:string};
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner sign-in required."},401);
 try{
  // Small, independent read of the same core tables used by Business Performance.
  // Use this only when the more detailed Today summary is unavailable.
  const result=await env.DB.prepare(`SELECT e.id,e.reference,e.name,e.status,o.id AS opportunity_id,
   o.stage,o.next_action,o.next_action_at
   FROM enquiries e JOIN opportunities o ON o.id=e.opportunity_id
   WHERE lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
     AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
     AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
   ORDER BY CASE WHEN o.next_action_at IS NULL THEN 1 ELSE 0 END,
     datetime(o.next_action_at) ASC,e.created_at DESC LIMIT 101`).all<Row>();
  const rows=result.results??[];
  const seen=new Set<string>(),items=[];
  for(const row of rows){
   if(!row.id||!row.opportunity_id||seen.has(row.opportunity_id))continue;
   seen.add(row.opportunity_id);
   items.push({id:row.id,reference:row.reference,name:row.name,
    opportunity_id:row.opportunity_id,stage:row.stage,status:row.status,
    next_action:row.next_action,next_action_at:row.next_action_at});
   if(items.length>=100)break;
  }
  return json({verified:true,source:"owner_authenticated_production_customer_fallback",
    partial:true,reason:"Basic customer queue only. Full Today summary still needs diagnosis.",
    items,capped:rows.length>=101,limit:100});
 }catch(error){
  console.error("Customer-work fallback failed",error instanceof Error?error.message:"unknown");
  return json({error:"Basic customer records are also unavailable."},503);
 }
};
