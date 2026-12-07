// Read-only presentation of owner-added business research requests.
const panel=document.getElementById("owner-manual-records");
const list=document.getElementById("owner-manual-list");
const status=document.getElementById("owner-manual-status");
const more=document.getElementById("owner-manual-more");
const search=document.getElementById("acq-queue-search");
const stage=document.getElementById("acq-queue-stage");
let query="",offset=0,run=0,loading=false;
const mk=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);if(cls)e.className=cls;return e;};
const labels={pending_research:"Awaiting AI research",researching:"Research in progress",identity_hold:"Business identity needs checking",research_complete:"Verified research linked",linked_existing:"Already in CRM"};
function card(item){
 const a=mk("article",undefined,"owner-manual-card");
 a.append(mk("strong",item.organization_name||"Unnamed business"));
 const hint=[item.locality,item.state,item.sector_hint,item.preferred_campaign_name].filter(Boolean).join(" · ");
 if(hint)a.append(mk("p",hint,"owner-manual-sub"));
 a.append(mk("p",labels[item.status]||"Research request saved","owner-manual-stage"));
 const detail=mk("div",undefined,"owner-manual-detail");
 detail.hidden=true;
 for(const [label,value] of [
  ["Website",item.website_url],["Email supplied",item.business_email],["Phone supplied",item.contact_phone],
  ["Location",item.address_text],["Where discovered",item.discovery_source],["Your notes",item.owner_notes]
 ]){
  if(!value)continue;
  const line=mk("p",undefined,"owner-manual-fact");
  line.append(mk("b",label+": "),document.createTextNode(String(value)));
  detail.append(line);
 }
 detail.append(mk("p","These are owner-provided clues, not independently checked public facts. Contact permission has not been established.","owner-manual-sub"));
 if(item.linked_prospect_id)detail.append(mk("p","A researched CRM record has been linked. Open the researched-business list below for verified information.","owner-manual-sub"));
 const toggle=mk("button","View saved details","owner-manual-toggle");toggle.type="button";
 toggle.setAttribute("aria-expanded","false");
 toggle.addEventListener("click",()=>{
  const opening=detail.hidden;
  for(const el of list.querySelectorAll(".owner-manual-detail"))el.hidden=true;
  for(const el of list.querySelectorAll(".owner-manual-toggle"))el.setAttribute("aria-expanded","false");
  detail.hidden=!opening;toggle.setAttribute("aria-expanded",String(opening));
  toggle.textContent=opening?"Hide saved details":"View saved details";
 });
 if(["pending_research","researching","identity_hold"].includes(item.status)){
  const edit=document.createElement("a");
  edit.href="/crm/acquisition/add-business/?edit="+encodeURIComponent(item.id);
  edit.textContent="Edit this discovery";
  edit.className="owner-manual-edit";
  detail.append(edit);
 }
 a.append(toggle,detail);
 return a;
}
async function load(reset=false){
 if(!panel)return;
 if(reset){offset=0;list.replaceChildren();}
 const mine=++run;loading=true;more.disabled=true;
 status.textContent="Checking businesses you added…";
 try{
  const u=new URL("/api/crm/owner-business-intake",location.origin);
  if(query)u.searchParams.set("q",query);
  u.searchParams.set("offset",String(offset));
  const r=await fetch(u,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))throw Error("Sign in to your owner CRM.");
  const data=await r.json();
  if(!r.ok||!data.ok||!Array.isArray(data.records)||data.legal_send_clearance_verified!==false||data.external_emails_sent!==0)
   throw Error(data.error||"Research requests could not be verified.");
  if(mine!==run)return;
  if(!offset)list.replaceChildren();
  for(const item of data.records)list.append(card(item));
  if(offset===0&&!data.records.length)list.append(mk("p","No businesses you added match this search. You can add one above.","owner-manual-sub"));
  const shown=offset+data.records.length;
  status.textContent=String(data.total)+" owner-added research request(s) match · showing "+shown+".";
  more.hidden=!data.has_more;
  more.disabled=false;
 }catch(e){
  if(mine===run){status.textContent=e instanceof Error?e.message:"Could not load manual research requests.";more.hidden=true;}
 }finally{if(mine===run)loading=false;}
}
document.getElementById("acq-queue-filter")?.addEventListener("submit",()=>{
 query=search?.value.trim()||"";void load(true);
});
stage?.addEventListener("change",()=>{query=search?.value.trim()||"";void load(true);});
document.getElementById("acq-queue-refresh")?.addEventListener("click",()=>{query=search?.value.trim()||"";void load(true);});
more?.addEventListener("click",()=>{if(loading)return;offset+=25;void load();});
if(panel)void load(true);
