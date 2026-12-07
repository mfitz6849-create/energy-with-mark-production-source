// Single live readback for My Business and Social Media. This is not a
// second content approval or a publishing action.
const sections=[...document.querySelectorAll("[data-ewm-social-lifecycle]")];
const label={
 awaiting_owner_approval:"Needs your approval",
 approved_awaiting_schedule:"Approved · needs scheduling",
 approval_time_expired:"Approved time expired · system recovery",
 publishing_route_blocked:"Publishing route needs recovery",
 scheduled_reported_unverified:"Schedule reported · not yet confirmed",
 published_reported_unverified:"Publication reported · not confirmed",
 scheduled_provider_confirmed:"Scheduled · provider confirmed",
 published_provider_confirmed:"Published · provider confirmed",
 producer_correction_requested:"Changes requested · back in production",
 archived_or_cancelled:"Archived"
};
const create=(tag,value,cls)=>{
 const e=document.createElement(tag);
 if(value!==undefined)e.textContent=String(value);
 if(cls)e.className=cls;
 return e;
};
async function read(){
 const response=await fetch("/api/crm/social-lifecycle",{credentials:"same-origin",
  cache:"no-store",headers:{accept:"application/json"}});
 if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
  throw Error("Owner sign-in is needed.");
 const body=await response.json();
 if(!response.ok||body.schema!=="ewm-social-lifecycle-v1")
  throw Error(body.error||"Social status could not be verified.");
 return body;
}
async function refresh(root){
 const status=root.querySelector("[data-ewm-social-lifecycle-status]");
 const host=root.querySelector("[data-ewm-social-lifecycle-content]");
 const button=root.querySelector("[data-ewm-social-lifecycle-refresh]");
 if(!status||!host)return;
 if(button)button.disabled=true;
 status.textContent="Checking the actual approval and publishing records…";
 try{
  const data=await read(),s=data.summary||{};
  const cards=create("div",undefined,"ewm-lifecycle-cards");
  const card=(name,value,detail)=>{
   const e=create("div",undefined,"ewm-lifecycle-card");
   e.append(create("strong",Number.isSafeInteger(value)?String(value):"Not verified"),
    create("span",name),create("small",detail));
   cards.append(e);
  };
  const receipt=data.receipt_reconciliation||{};
  card("Ready for your approval",s.approval_decisions_needed||0,"One decision per finished post");
  card("Approved, waiting for scheduling",(s.approved_awaiting_schedule||0)+
   (s.approval_time_expired||0)+(s.publishing_route_blocked||0),
   "System/publisher work, not another creative approval");
  card("Scheduling reported",(s.scheduled_reported_unverified||0)+
   (s.published_reported_unverified||0),
   "Provisional until the provider confirms");
  card("Unique scheduled posts",receipt.unique_scheduled_posts,
   String(receipt.raw_receipt_records??"Not verified")+" saved Work receipt record(s)");
  card("Schedules confirmed in provider",receipt.provider_confirmed_schedules,
   "Exact platform, content and scheduled-time readback");
  card("Provider IDs verified",receipt.provider_ids_verified,
   String(receipt.owner_reported_ids_unverified??"Not verified")+" owner-reported ID(s) still unverified · "+
    String(receipt.provider_ids_not_supplied??"Not verified")+" not supplied");
  card("Publication reports still unverified",receipt.published_reports_unverified,
   "A Work report is not provider evidence");
  card("Published posts confirmed",receipt.publications_confirmed,
   "A scheduled post does not count as published");
  const description=create("p","The website may have other posts already scheduled or published. "+
    "These figures concern finished posts in this CRM, not all historical social accounts.",
   "ewm-lifecycle-help");
  const list=create("div",undefined,"ewm-lifecycle-items");
  const actionable=(data.posts||[]).filter(x=>[
   "awaiting_owner_approval","approved_awaiting_schedule","publishing_route_blocked",
   "approval_time_expired","scheduled_reported_unverified","published_reported_unverified",
   "producer_correction_requested"].includes(x.state)).slice(0,12);
  for(const post of actionable){
   const e=create("div",undefined,"ewm-lifecycle-item");
   e.append(create("strong",post.title+" · "+post.platform),
    create("span",label[post.state]||post.state),
    create("small",post.next_action));
   list.append(e);
  }
  if(!actionable.length)list.append(create("p","No posts currently need a new approval or recovery action.",
   "ewm-lifecycle-help"));
  const links=create("div",undefined,"ewm-lifecycle-links");
  if(Number(s.approval_decisions_needed||0)>0){
   const a=create("a","Review finished posts");a.href="/crm/work/?job=batch%3Asocial";links.append(a);
  }
  if((s.system_scheduling_work||0)+(s.reports_needing_provider_readback||0)>0){
   const a=create("a","View approved publishing and receipts");
   a.href="/crm/social/#view=work";links.append(a);
  }
  host.replaceChildren(cards,description,list,links);
  const warning=(data.issues||[]).length;
  status.textContent="Read from live CRM · "+
   (warning?warning+" record(s) need source reconciliation. ":"")+
   "Schedule confirmation and provider-ID verification are separate; a scheduled post is not counted as published.";
 }catch(error){
  host.replaceChildren();
  status.textContent=(error instanceof Error?error.message:"Could not read the social system")+
   " No counts or publication results have been assumed.";
 }finally{if(button)button.disabled=false;}
}
for(const root of sections){
 const btn=root.querySelector("[data-ewm-social-lifecycle-refresh]");
 if(btn)btn.addEventListener("click",()=>void refresh(root));
 document.addEventListener("ewm-social-updated",()=>void refresh(root));
 void refresh(root);
}

