// Live native website growth evidence — read-only owner dashboard.
const root=document.getElementById("native-website-growth");
if(root){
 const $=id=>document.getElementById(id);
 const el=(tag,content)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=String(content);return n};
 function stat(label,value){const p=el("p"),b=el("strong",label+": ");p.append(b,document.createTextNode(String(value)));return p;}
 async function load(){
  $("website-growth-status").textContent="Reading live website and funnel results…";
  const checks=$("website-growth-checks"),funnel=$("website-growth-funnel"),tasks=$("website-growth-priorities");
  checks.replaceChildren();funnel.replaceChildren();tasks.replaceChildren();
  try{
   const response=await fetch("/api/crm/native-agents?view=website",{credentials:"same-origin",cache:"no-store"});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(data.error||"Native website results are not yet available.");
   const report=$("website-ga4-report"),ga4=$("website-ga4-status");
   if(report&&data.ga4_report_url)report.href=data.ga4_report_url;
   if(ga4)ga4.textContent="Website tracking script: "+(data.ga4_measurement_id_in_public_tag||"not recorded")+
     " · Linked property: "+(data.ga4_property_id_owner_supplied||"unknown")+
     " (supplied, not independently matched). Real GA4 report access and session counts are not connected to the CRM.";
   const latest=data.website_run;
   $("website-growth-status").textContent=latest?"Last native website run: "+latest.status+" · "+new Date(latest.started_at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne"}):"No native website run recorded yet.";
   for(const c of (data.checks||[]).slice(0,8)){
    const text=c.path+" · "+c.state+" · "+(c.http_status||"no response");
    checks.append(el("p",text));
   }
   if(!(data.checks||[]).length)checks.append(el("p","No live page checks have been saved yet."));
   const recent=(data.funnel||[])[0];
   if(recent){
    const counts=JSON.parse(recent.current_json||"{}");
    funnel.append(stat("7-day check starts",counts.check_starts||0),
     stat("7-day check completions",counts.check_completions||0),
     stat("7-day assessment selections",counts.assessment_selections||0),
     stat("7-day public enquiries recorded",counts.public_enquiries||0));
    const ratio=counts.check_completion_percent;
    funnel.append(stat("Check completion ratio",ratio===null||ratio===undefined?"Insufficient check starts":ratio+"%"));
   }else funnel.append(el("p","No verified funnel snapshot has been saved yet."));
   funnel.append(el("p","Google/Bing impressions, verified sessions, AI-search referrals and source-attributed conversion rates are not connected or verified."));
   for(const t of data.priorities||[]){
    const p=el("p"),a=el("a","Open assigned work");a.href=t.action_href||"/crm/agents/";
    p.append(el("strong",t.title+" — "),document.createTextNode(t.detail+" "),a);tasks.append(p);
   }
   if(!(data.priorities||[]).length)tasks.append(el("p","No open website-growth tasks. Normal checks remain automated."));
  }catch(e){$("website-growth-status").textContent=e instanceof Error?e.message:"Results unavailable.";}
 }
 $("website-growth-refresh")?.addEventListener("click",load);
 void load();
}