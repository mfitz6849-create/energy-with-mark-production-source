// Actual Production readback only. Route reachability never becomes an
// invented Operational certificate or an automatic customer action.
const section=document.getElementById("ewm-operational-assurance");
if(section){
 const status=document.getElementById("ewm-assurance-status");
 const detail=document.getElementById("ewm-assurance-details");
 const refresh=document.getElementById("ewm-assurance-refresh");
 const advice=document.getElementById("ewm-assurance-advice");
 const routeButton=document.getElementById("ewm-assurance-check-routes");
 const routeProgress=document.getElementById("ewm-assurance-route-progress");
 const ownerRoutes=[
  ["today","/crm/today/"],["customers","/crm/customers/"],
  ["assessments","/crm/work/?section=3"],["messages","/crm/communications/"],
  ["proposals","/crm/proposals/"],["handover","/crm/work/?section=6"],
  ["aftercare","/crm/work/?section=7"],["acquisition","/crm/acquisition/"],
  ["social","/crm/social/"],["library","/crm/library/"],
  ["agents","/crm/agents/"],["business","/crm/business/"]
 ];
 async function checkSignedInPage([id,path]){
  try{
   const res=await fetch(path,{method:"GET",credentials:"same-origin",cache:"no-store",
    redirect:"manual",headers:{accept:"text/html"},signal:AbortSignal.timeout(7000)});
   const code=Number(res.status)||0,contentType=res.headers.get("content-type")||"";
   let state="not_checked",reason="The authenticated page result was inconclusive.";
   if(res.type==="opaqueredirect"||res.redirected||[301,302,303,307,308,401,403].includes(code)){
    state="access_or_redirect";reason="Owner authentication or a redirect prevented verification.";
   }else if(code!==200){
    state="needs_attention";reason="The page returned HTTP "+code+".";
   }else if(!contentType.includes("text/html")){
    state="needs_attention";reason="The page did not return HTML.";
   }else{
    const html=await res.text();
    if(html.length<=250000&&/Energy With Mark/i.test(html)&&html.includes("<main")){
     state="reachable";reason="Signed-in HTML page responded; its business workflow was not tested.";
    }else{
     state="not_checked";reason="The response did not provide recognisable CRM page evidence.";
    }
   }
   return {id,path,state,http_status:code,reason};
  }catch{
   return {id,path,state:"not_checked",http_status:null,reason:"Browser request was blocked or timed out; page health is unverified."};
  }
 }
 if(routeButton)routeButton.addEventListener("click",async()=>{
  routeButton.disabled=true;
  routeProgress.textContent="Checking signed-in CRM pages without changing records…";
  try{
   const checks=[];
   for(let i=0;i<ownerRoutes.length;i+=3){
    checks.push(...await Promise.all(ownerRoutes.slice(i,i+3).map(checkSignedInPage)));
    routeProgress.textContent="Checked "+checks.length+" of 12 pages; recording evidence…";
   }
   const res=await fetch("/api/crm/operational-assurance",{method:"POST",
    credentials:"same-origin",cache:"no-store",
    headers:{"content-type":"application/json",accept:"application/json"},
    body:JSON.stringify({schema:"ewm-owner-route-checks-v1",checks})});
   const result=await res.json().catch(()=>({}));
   if(!res.ok||!result.ok)throw Error(result.error||"Page check results could not be saved.");
   routeProgress.textContent="Saved "+result.saved+" signed-in page check results. Reachability is not workflow certification.";
   await update();
  }catch(e){routeProgress.textContent=e?.message||"Page checks could not be recorded. Existing results were not changed.";}
  finally{routeButton.disabled=false;}
 });
 const make=(tag,value)=>{const el=document.createElement(tag);el.textContent=String(value??"");return el;};
 const time=value=>{
  if(!value||!Number.isFinite(Date.parse(value)))return "Not yet recorded";
  return new Date(value).toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short",timeZone:"Australia/Melbourne"});
 };
 async function update(){
  refresh.disabled=true;
  status.textContent="Checking the saved Production assurance result…";
  detail.replaceChildren();advice.replaceChildren();
  try{
   const res=await fetch("/api/crm/operational-assurance",{
    credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(res.redirected||!(res.headers.get("content-type")||"").includes("application/json"))
    throw Error("Owner sign-in is required to view private assurance results.");
   const data=await res.json();
   if(!res.ok||!data.ok)throw Error(data.error||"Assurance result could not be read.");
   const outcome=data.hourly_outcomes;
   if(outcome){
    const prospect=outcome.prospecting||{};
    const last=outcome.state==="stale"?"Older recorded sample":"Last recorded hourly sample";
    advice.append(make("p",last+": prospecting "+(prospect.status||"unverified")+
     " · "+Number(prospect.accepted_by_lark||0)+
     " message(s) accepted by Lark in that sampled run. Not a daily total or proof of delivery."));
    const stages=Array.isArray(outcome.stages)?outcome.stages:[];
    const failed=stages.filter(item=>item.status==="failed");
    if(failed.length)
     advice.append(make("p","Attention: "+failed.length+
      " background job(s) failed in the last recorded run. See checked areas below. No retry was started."));
    for(const name of ["native_agents","research_intake","studio_source_intake","finished_posts",
     "social_production","mail_inbox","assessment_delivery","sent_history",
     "customer_followups","aftercare","proposal_followups","acquisition_outreach"]){
     const stage=stages.find(item=>item.name===name);
     if(!stage)continue;
     const counts=stage.counts||{};
     const parts=Object.entries(counts).slice(0,5).map(([key,value])=>key+": "+value).join(", ");
     detail.append(make("p",name.replaceAll("_"," ")+": "+stage.status+
      (parts?" ("+parts+")":"")+" — from the actual scheduled Worker, not a new check."));
    }
    detail.append(make("p","These are saved results from the existing scheduled work only. "+
     "They do not establish email delivery, social publication, or completion of all 190 workflows."));
   }
   const live=Array.isArray(data.browser_observations)?data.browser_observations:[];
   for(const row of live){
    const label=row.section==="social_work"?"Social Media Work":"My Business";
    const ok=row.state==="owner_browser_part_completed";
    const visible=label+": "+(ok?"Signed-in screen checks passed":"Needs attention or a new signed-in check")+
      " ("+time(row.observed_at)+").";
    advice.append(make("p",visible));
    const r=row.results||{};
    if(row.section==="social_work")
     detail.append(make("p","Signed-in Social Media: "+
      Number(r.receipts_count||0)+" scheduling receipts recorded; "+
      Number(r.ready_count||0)+" jobs ready. These are CRM readbacks, not proof of provider publication."));
    else detail.append(make("p","Signed-in business dashboard: Today "+(r.today_summary_loaded?"loaded":"not verified")+
     ", sales figures "+(r.business_performance_loaded?"loaded":"not verified")+
     ", specialist agents "+(r.agent_operations_loaded?"loaded":"not verified")+"."));
   }
   if(!data.latest&&data.state==="not_yet_run"){
    status.textContent="The hourly assurance monitor is installed but has not recorded a completed run yet.";
    advice.append(make("p","No completed live checks are available. Wait for the next hourly Worker slot before judging this monitor."));
    return;
   }
   const counts=data.counts||{};
   const good=Number(counts.reachable||0),failed=Number(counts.needs_attention||0);
   const blocked=Number(counts.access_or_redirect||0),unverified=Number(counts.unverified||0);
   status.textContent=(data.state==="stale"?"Monitoring is overdue. ":"")+
    good+" of 12 routes reachable · "+failed+" need attention · "+
    blocked+" need an authenticated browser check · "+
    unverified+" not current. Checked: "+time(data.checked_at)+".";
   const db=data.private_data;
   if(db){
    const labels={table_reachable_with_rows:"The selected Production table responded.",
     table_reachable_empty:"The selected Production table exists but has no rows.",
     binding_missing:"D1 connection missing.",data_unavailable:"D1 read failed or quota unavailable."};
    detail.append(make("p","Live Production data check ("+(db.source||"unknown")+"): "+
     (labels[db.state]||"Not verified")+" Checked "+time(db.checked_at)+
     ". One bounded SELECT-1 check only; not evidence of a completed business job."));
   }
   detail.append(make("p","These are small HTTP checks. No customer, assessment, email or publishing workflow has been independently certified by this monitor. All 190 workflows still require actual outcome evidence."));
   if(data.browser_route_evidence?.checked_at)
    detail.append(make("p","Signed-in route evidence recorded: "+time(data.browser_route_evidence.checked_at)+
     ". Each result describes page reachability only, not completion of the business workflow."));
   for(const x of data.checks||[]){
    const line=make("p",(x.label||x.id)+": "+({
     reachable:"Route responds (not a completed workflow)",
     needs_attention:"Needs investigation",
     access_or_redirect:"Authenticated browser evidence needed",
     stale:"Check overdue",not_checked:"Not tested yet"}[x.state]||"Not verified")+
     (x.reason?" — "+x.reason:"")+
     (x.source==="authenticated_browser"?" · Checked "+time(x.checked_at)+" using signed-in browser":" · Anonymous Worker smoke check"));
    detail.append(line);
   }
   const a=data.ai;
   if(a?.state==="advice_only"&&a.text)
    advice.append(make("p","Daily AI improvement suggestion (not automatically applied): "+a.text));
   else advice.append(make("p","Automated repair remains limited to pre-tested, reversible changes; no AI-generated code is deployed without independent tests."));
  }catch(error){
   status.textContent=error?.message||"Live assurance status unavailable; do not assume the business is healthy.";
  }finally{refresh.disabled=false;}
 }
 refresh.addEventListener("click",()=>void update());
 void update();
}