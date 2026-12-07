// Read-only owner performance overview. One shared Today visual language, no technical dashboard.
const $=id=>document.getElementById(id);
const create=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e};
const count=new Intl.NumberFormat("en-AU",{maximumFractionDigits:0});
const money=new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",maximumFractionDigits:0});
const date=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",day:"numeric",month:"short",year:"numeric"});
const dateTime=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"});
const fields={
 prospects:[
  ["found","Businesses found"],
  ["contact_basis_now","Contacts with a recorded contact basis",{snapshot:true}],
  ["provider_accepted","Messages accepted by Lark"],
  ["sent_folder_confirmed","Messages matched in Lark Sent"],
  ["accepted_not_in_sent_folder","Accepted, not yet matched in synced Sent"],
  ["replies_unclassified","Replies received — not classified"],
  ["positive_replies","Positive replies"],
  ["negative_replies","Negative responses"],
  ["unsubscribes","Unsubscribes",{adverse:true}],
  ["positive_outcomes","Bookings, assessments or wins"]
 ],
 social_production:[
  ["images","Unique images submitted for approval"],
  ["videos","Unique videos submitted for approval"],
  ["approved","Post placements approved"],
  ["raw_receipt_records","Raw receipt records",{snapshot:true}],
  ["unique_scheduled_posts","Unique scheduled posts",{snapshot:true}],
  ["scheduled_verified","Schedules confirmed in provider",{snapshot:true}],
  ["schedules_awaiting_provider_readback","Schedules awaiting provider check",{snapshot:true}],
  ["provider_ids_verified","Provider IDs checked",{snapshot:true}],
  ["owner_reported_ids_unverified","Owner-reported IDs not checked",{snapshot:true}],
  ["provider_ids_not_supplied","Provider IDs not supplied",{snapshot:true}],
  ["published_verified","Posts confirmed published",{snapshot:true}],
  ["published_reports_unverified","Publication reports not checked",{snapshot:true}],
  ["views","Views or reach"],
  ["engagement","Engagement"]
 ],
 customers:[
  ["enquiries","New customer enquiries"],
  ["active_opportunities","Active opportunities",{snapshot:true}],
  ["appointments","Confirmed appointments"],
  ["qualified","Qualified sales opportunities"],
  ["paused_customers","Customers to follow up later",{snapshot:true}],
  ["closed_customers","Closed / do not contact",{snapshot:true}],
  ["reopened_customers","Customers reopened"]
 ],
 assessments_proposals:[
  ["assessments_prepared","Assessment reports saved"],
  ["proposals_prepared","Proposal PDFs saved"],
  ["proposals_sent","Proposal versions sent"],
  ["proposals_accepted","Proposals accepted"]
 ],
 installations:[
  ["completed","Installations recorded complete"],
  ["pending","Installations pending"],
  ["reviews","Customer reviews"],
  ["referrals","Customer referrals"]
 ],
 website:[
  ["visitors","Website visitors"],
  ["search_impressions","Search impressions"],
  ["search_clicks","Search clicks"],
  ["enquiries","Website-attributed enquiries"]
 ],
 income:[
  ["expected","Expected commission",{currency:true,snapshot:true}],
  ["received","Commission marked received",{currency:true,snapshot:true}],
  ["outstanding","Outstanding commission",{currency:true,snapshot:true}]
 ]
};
const renderTargets={
 prospects:["prospects-metrics","prospects-source"],
 social_production:["social-metrics","social-source"],
 customers:["customers-metrics","customers-source"],
 assessments_proposals:["assessment-metrics","assessment-source"],
 installations:["installation-metrics","installation-source"],
 website:["website-metrics","website-source"],
 income:["income-metrics","income-source"]
};
const format=(v,isMoney=false)=>typeof v==="number"&&Number.isFinite(v)?(isMoney?money:count).format(v):"Not verified";
const diff=(current,previous,adverse=false)=>{
 if(typeof current!=="number"||typeof previous!=="number")return null;
 const amount=current-previous;
 if(amount===0)return "No change";
 const raw=amount>0?"+"+count.format(amount):"−"+count.format(Math.abs(amount));
 const meaning=adverse?(amount>0?" · More than before":" · Fewer than before"):"";
 const percentage=previous>0?" ("+Math.round(Math.abs(amount)/previous*100)+"%)":"";
 return raw+percentage+meaning;
};
const stat=(name,value,{currency=false,snapshot=false,adverse=false}={})=>{
 const node=create("div",undefined,"business-stat");
 node.append(create("span",name,"business-stat-label"));
 const total=create("strong",format(value?.current??null,currency),"business-stat-number");
 node.append(total);
 if(snapshot)node.append(create("span","Current recorded total · no period comparison","business-stat-note"));
 else if(value&&typeof value.previous==="number"){
  node.append(create("span","Previous: "+format(value.previous,currency),"business-stat-note"));
  const change=diff(value.current,value.previous,adverse);
  if(change)node.append(create("span",change,"business-stat-change"));
 }else node.append(create("span","Previous period: not verified","business-stat-note"));
 if(value?.note){
  const explain=create("p",value.note,"business-stat-explain");
  node.append(explain);
 }
 return node;
};
function setMetric(target,value){const node=$(target);node.replaceChildren(value)}
const liveMetric=(metric)=>metric||{current:null,previous:null};
const lifetime=(data,section)=>{
 if(!data||!data.totals)return{};
 const safe=x=>typeof x==="number"&&Number.isFinite(x)?x:null;
 if(section==="customers")return{active_opportunities:{
  current:safe(data.totals.active_opportunities),previous:null,note:"Current total across all recorded dates, not a weekly or monthly increase."
 }};
 if(section==="assessments_proposals")return{
  proposals_sent:{current:safe(data.pipeline?.proposal_versions_sent),previous:null,
   note:"All-time distinct OpenSolar project/version milestones recorded as sent."},
  proposals_accepted:{current:safe(data.pipeline?.proposal_versions_accepted),previous:null,
   note:"All-time distinct project/version acceptance milestones. Not a payment receipt."}
 };
 if(section==="installations")return{completed:{current:safe(data.pipeline?.proposal_versions_installation_completed),previous:null,
  note:"All-time owner-recorded installation milestones. Installer confirmation is separate."}};
 if(section==="income"){
  const c=data.commission||{};
  return {
   expected:{current:c.available===true&&!c.truncated?safe(c.owner_reported_expected_aud):null,previous:null,
    note:"Owner-recorded expected amounts across all dates, not guaranteed income."},
   received:{current:c.available===true&&!c.truncated?safe(c.owner_reported_received_aud):null,previous:null,
    note:"Owner-marked as received, not independently confirmed against a bank account."},
   outstanding:{current:null,previous:null,note:"A reliable outstanding balance has not been independently reconciled."}
  };
 }
 return{};
};
function renderSection(key,overview,lifetimeData){
 const [hostId,sourceId]=renderTargets[key],host=$(hostId),meta=$(sourceId);
 const section=overview?.sections?.[key]||null,fromLifetime=lifetime(lifetimeData,key);
 host.replaceChildren();
 for(const [field,label,options] of fields[key]){
  const hasLifetime=Object.hasOwn(fromLifetime,field);
  const value=hasLifetime?fromLifetime[field]:liveMetric(section?.metrics?.[field]);
  host.append(stat(label,value,{...(options||{}),...(hasLifetime?{snapshot:true}:{})}));
 }
 if(!section){meta.textContent="Source not verified. Figures are not assumed to be zero.";return}
 const observed=new Date(section.observed_at);
 const stamp=Number.isFinite(observed.getTime())?dateTime.format(observed):"time unknown";
 const state=section.source==="verified"?"CRM records checked ":"Not verified · ";
 meta.textContent=state+stamp+". "+section.note;
}
function renderGlance(overview){
 const host=$("overview-metrics");host.replaceChildren();
 const cards=[
  ["New enquiries",overview?.sections?.customers?.metrics?.enquiries],
  ["Messages accepted by Lark",overview?.sections?.prospects?.metrics?.provider_accepted],
  ["Posts confirmed published",overview?.sections?.social_production?.metrics?.published_verified],
  ["Recorded positive outcomes",overview?.sections?.prospects?.metrics?.positive_outcomes]
 ];
 for(const [name,value] of cards)host.append(stat(name,liveMetric(value),
  name==="Posts confirmed published"?{snapshot:true}:{}));
 const observations=[
  ["New enquiries",overview?.sections?.customers?.metrics?.enquiries],
  ["Messages accepted by Lark",overview?.sections?.prospects?.metrics?.provider_accepted],
  ["Posts confirmed published",overview?.sections?.social_production?.metrics?.published_verified],
  ["Unsubscribes",overview?.sections?.prospects?.metrics?.unsubscribes]
 ];
 const changed=observations.filter(([,v])=>v&&typeof v.current==="number"&&
  typeof v.previous==="number"&&v.current!==v.previous).slice(0,2);
 const summary=$("business-observation");
 if(changed.length){
  summary.textContent=changed.map(([name,v])=>String(name)+
   (v.current>v.previous?" increased from ":" decreased from ")+
   count.format(v.previous)+" to "+count.format(v.current)+".").join(" ")+
   " These are recorded activities, not proof of sales.";
 }else{
  const comparable=observations.filter(([,v])=>v&&typeof v.current==="number"&&typeof v.previous==="number");
  summary.textContent=comparable.length?
   "The comparable headline activities shown here did not change. Results such as revenue or customer satisfaction may still differ.":
   "A trustworthy week-on-week or month-on-month summary is not available from the checked records.";
 }
}
async function read(path){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
  throw Error("Sign in to your business system to see your figures.");
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error||"Figures are temporarily unavailable");
 return body;
}
let mode="week",latestRequest=0,cachedLifetime=null;
function dateRange(period){
 if(!period)return "Current and previous dates could not be verified.";
 const display=record=>{
  const start=new Date(record.start),end=new Date(record.end);
  if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime()))return "Not verified";
  return date.format(start)+" – "+dateTime.format(end);
 };
 return "Current: "+display(period.current)+" · Previous: "+display(period.previous)+
  ". Both cover matching elapsed time.";
}
async function load(force=false){
 const request=++latestRequest;
 $("refresh").disabled=true;
 $("status").textContent="Checking genuine business results…";
 const overviewPromise=read("/api/crm/business-overview?period="+mode);
 const historyPromise=force||!cachedLifetime?read("/api/crm/business-performance"):Promise.resolve(cachedLifetime);
 const [current,history]=await Promise.allSettled([overviewPromise,historyPromise]);
 if(request!==latestRequest)return;
 const overview=current.status==="fulfilled"&&current.value.ok===true?current.value:null;
 const historic=history.status==="fulfilled"?history.value:null;
 if(historic?.totals)cachedLifetime=historic;
 $("business-dates").textContent=dateRange(overview?.period);
 for(const key of Object.keys(renderTargets))renderSection(key,overview,cachedLifetime);
 renderGlance(overview);
 const n=overview?.verified_sections;
 $("status").textContent=overview?
  "Business records checked. "+n+" section"+(n===1?"":"s")+" with current source figures; missing measures are shown as Not verified.":
  "Some business results could not be checked. Missing values are shown as Not verified, not zero.";
 if(!overview&&current.status==="rejected")$("status").textContent+=
  " "+String(current.reason?.message||"Please check the connection.");
 $("refresh").disabled=false;
}
function selectMode(next){
 if(mode===next)return;
 mode=next;
 $("period-week").setAttribute("aria-pressed",String(mode==="week"));
 $("period-month").setAttribute("aria-pressed",String(mode==="month"));
 void load();
}
$("period-week").addEventListener("click",()=>selectMode("week"));
$("period-month").addEventListener("click",()=>selectMode("month"));
$("refresh").addEventListener("click",()=>void load(true));
void load();

