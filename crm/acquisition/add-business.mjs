// Owner-only discovery request. No prospect qualification, sending or consent changes.
const form=document.getElementById("add-business-form");
const result=document.getElementById("business-result");
const save=document.getElementById("save-business");
const saved=document.getElementById("business-saved");
const campaign=document.getElementById("business-campaign");
const campaignStatus=document.getElementById("campaign-loading");
let requestToken=crypto.randomUUID();
const editing=new URLSearchParams(location.search).get("edit")||"";
const validId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function readCampaigns(){
 try{
  const r=await fetch("/api/crm/campaign-directions",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))throw Error("Owner sign-in needed.");
  const data=await r.json();
  if(!r.ok||!data.ok||!Array.isArray(data.plan?.campaigns))throw Error(data.error||"Campaign list unavailable.");
  const list=data.plan.campaigns.filter(c=>["research","active"].includes(c.status));
  for(const c of list){
   const o=document.createElement("option");o.value=c.id;o.textContent=c.name;
   campaign.append(o);
  }
  campaignStatus.textContent=list.length?"Choose a current campaign, or let AI decide.":"No current campaign selected; AI will check the appropriate route.";
 }catch{
  campaignStatus.textContent="Current campaign choices could not be verified. You can still save for AI research without choosing one.";
  campaign.value="";
 }
}
form?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(save.disabled)return;
 const entries=Object.fromEntries(new FormData(form));
 const body=editing&&validId.test(editing)?{action:"update",id:editing,...entries}:{action:"create",submission_token:requestToken,...entries};
 save.disabled=true;result.textContent="Saving this business for research…";
 try{
  const r=await fetch("/api/crm/owner-business-intake",{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body)});
  if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))throw Error("Owner sign-in is required.");
  const data=await r.json();
  if(!r.ok||!data.ok)throw Error(data.error||"The business could not be saved.");
  if(data.external_emails_sent!==0||data.contact_basis!=="not_established")throw Error("The save was not confirmed as research-only. Check the record.");
  result.textContent=editing?"Your discovery was updated and returned to the AI research queue. No emails sent.":data.duplicate?
   "This business is already in your research requests. Nothing was duplicated or sent.":
   "Business saved for research. No emails sent and no permission changed.";
  if(data.potential_existing_records)result.textContent+=" The research team will check possible existing records before creating a verified prospect.";
  saved.hidden=false;save.hidden=true;
 }catch(error){result.textContent=error instanceof Error?error.message:"Could not verify save. Check Research Records before retrying.";}
 finally{save.disabled=false;}
});
document.getElementById("add-another")?.addEventListener("click",()=>{
 if(editing){window.location.assign("/crm/acquisition/add-business/");return;}
 form.reset();requestToken=crypto.randomUUID();result.textContent="";saved.hidden=true;save.hidden=false;
 form.elements.namedItem("organization_name").focus();
});
async function editExisting(){
 if(!editing)return;
 if(!validId.test(editing)){result.textContent="Invalid business edit link.";save.disabled=true;return;}
 try{
  const response=await fetch("/api/crm/owner-business-intake?id="+encodeURIComponent(editing),{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))throw Error("Owner sign-in is required.");
  const data=await response.json();
  if(!response.ok||!data.ok||!data.record)throw Error(data.error||"Cannot read this business.");
  for(const [key,value] of Object.entries(data.record)){
   const input=form.elements.namedItem(key);
   if(input&&"value" in input)input.value=value||"";
  }
  if(data.record.preferred_campaign_id)campaign.value=data.record.preferred_campaign_id;
  document.querySelector("h1").textContent="Edit business discovery";
  save.textContent="Save changes";
  if(!["pending_research","researching","identity_hold"].includes(data.record.status)){
   result.textContent="This research has been completed. Open its verified record for further changes.";save.disabled=true;
  }
 }catch(e){result.textContent=e instanceof Error?e.message:"Business unavailable.";save.disabled=true;}
}
void readCampaigns().then(()=>void editExisting());
