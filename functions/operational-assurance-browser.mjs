// Narrow, privacy-safe owner-browser evidence. This is a partial journey
// observation, NEVER certification of end-to-end sending or publication.
// Do not include URLs containing query parameters, customer names, IDs, emails,
// message bodies, bill data, tokens or individual provider receipts.
const statusValue=value=>typeof value==="boolean"?value:null;
const int=(value,max)=>Number.isSafeInteger(value)&&value>=0&&value<=max?value:null;
export const ASSURANCE_BROWSER_SECTIONS=Object.freeze(["business_overview","social_work"]);
export const assuranceBrowserKey=section=>"operational-assurance/v1/browser/"+section+".json";
export function normaliseBrowserObservation(body,now=new Date()){
 if(!body||typeof body!=="object"||body.schema!=="ewm-assurance-owner-browser-v1")
  return {ok:false,error:"Unexpected owner-browser observation format."};
 if(!ASSURANCE_BROWSER_SECTIONS.includes(body.section))
  return {ok:false,error:"Unknown assurance section."};
 if(typeof body.observed_at!=="string"||
   !Number.isFinite(Date.parse(body.observed_at))||
   Math.abs(now.getTime()-Date.parse(body.observed_at))>5*60*1000)
  return {ok:false,error:"Observation time is outside the five-minute window."};
 const v=body.results;
 if(!v||typeof v!=="object"||Array.isArray(v))
  return {ok:false,error:"Missing observed control results."};
 let results;
 if(body.section==="business_overview"){
  const keys=["today_summary_loaded","business_performance_loaded",
   "agent_operations_loaded","dashboard_stats_rendered"];
  if(keys.some(k=>statusValue(v[k])===null))
   return {ok:false,error:"Business overview requires four actual boolean observations."};
  results=Object.fromEntries(keys.map(k=>[k,v[k]]));
 }else{
  const keys=["queue_readable","receipts_readable","zip_controls_hidden",
   "next_action_visible","receipt_details_visible"];
  if(keys.some(k=>statusValue(v[k])===null)||
    int(v.ready_count,12)===null||int(v.receipts_count,20)===null)
   return {ok:false,error:"Social Work observations contain missing or invalid status values."};
  results={...Object.fromEntries(keys.map(k=>[k,v[k]])),
   ready_count:v.ready_count,receipts_count:v.receipts_count};
 }
 const healthy=body.section==="business_overview"?
  Object.values(results).every(x=>x===true):
  results.queue_readable&&results.receipts_readable&&
  (results.ready_count===0?results.zip_controls_hidden&&results.next_action_visible:
   !results.zip_controls_hidden&&!results.next_action_visible)&&
  (results.receipts_count===0||results.receipt_details_visible);
 return {ok:true,section:body.section,observed_at:body.observed_at,
  observed_result:healthy?"owner_browser_part_completed":"owner_browser_needs_attention",
  results,provenance:"owner_authenticated_browser_observation_not_independent_provider_proof",
  workflows_certified:0};
}
