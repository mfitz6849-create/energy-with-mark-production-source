// Owner-only readback across My Business, Social Media and Find Customers.
// Received is not approved, published, customer-delivered or legally contact-ready.
const targets=[...document.querySelectorAll("[data-ewm-private-transfer-status]")];
if(targets.length){
 const here="/api/crm/internal-transfer-status";
 const whole=n=>Math.max(0,Number.isFinite(Number(n))?Math.trunc(Number(n)):0);
 const plural=(n,one,many=one+"s")=>n===1?one:many;
 const links=[
  {category:"media",href:"/crm/social/#view=review",title:"Review finished posts"},
  {category:"knowledge",href:"/crm/library/",title:"Open Knowledge Hub"},
  {category:"prospects",href:"/crm/acquisition/",title:"Open Find More Customers"}
 ];
 function addLinks(target,enabled){
  const host=target.closest("details")||target.parentElement;
  if(!host)return;
  let nav=host.querySelector("[data-ewm-private-transfer-links]");
  if(!nav){nav=document.createElement("nav");nav.setAttribute("data-ewm-private-transfer-links","");
   nav.setAttribute("aria-label","Received files: next steps");target.insertAdjacentElement("afterend",nav);}
  nav.replaceChildren();
  for(const item of links){
   if(!enabled.has(item.category))continue;
   const a=document.createElement("a");a.href=item.href;a.textContent=item.title;
   a.style.marginRight="1rem";nav.append(a);
  }
 }
 async function refresh(){
  for(const t of targets)t.textContent="Checking received files…";
  try{
   const response=await fetch(here,{credentials:"same-origin",cache:"no-store",
    headers:{accept:"application/json"}});
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Owner sign-in is required.");
   const x=await response.json();
   if(!response.ok)throw Error("Receipts unavailable.");
   if(x.status!=="readback_available"){
    for(const t of targets){t.textContent="No verified file delivery yet.";addLinks(t,new Set());}
    renderRegister(null);
    return;
   }
   const received=whole(x.receipts),videos=whole(x.social_videos_verified_private),
    images=whole(x.social_artwork_verified_private),packages=whole(x.social_packages_held),
    knowledge=whole(x.knowledge_hub_files_held),archives=whole(x.library_archives_verified_private),prospects=whole(x.research_files_received_held),
    assessments=whole(x.assessment_manifests_held);
   const issues=Array.isArray(x.transfer_errors)?x.transfer_errors.reduce((n,a)=>n+whole(a.count),0):0;
   const parts=[received+" "+plural(received,"file")+" received"];
   if(videos+images)parts.push((videos+images)+" "+plural(videos+images,"video or image","videos or images")+" saved privately");
   if(packages)parts.push(packages+" social "+plural(packages,"package")+" held for review");
   if(knowledge)parts.push(knowledge+" Knowledge Hub "+plural(knowledge,"file")+" awaiting checks");
   if(archives)parts.push(archives+" complete source "+plural(archives,"archive")+" stored privately (not imported)");
   if(prospects)parts.push(prospects+" prospect research "+plural(prospects,"file")+" awaiting checks");
   if(assessments)parts.push(assessments+" private assessment "+plural(assessments,"manifest")+" held");
   if(issues)parts.push(issues+" "+plural(issues,"transfer")+" still blocked");
   const enabled=new Set();
   if(videos+images+packages)enabled.add("media");
   if(knowledge)enabled.add("knowledge");
   if(prospects)enabled.add("prospects");
   const summary=parts.join(" · ")+". Nothing was published or sent to customers by the transfer.";
   for(const target of targets){target.textContent=summary;addLinks(target,enabled);}
   renderRegister(x.studio_file_register?{...x.studio_file_register,recent_received_files:x.recent_received_files}:null);
  }catch{
   for(const t of targets){t.textContent="Could not check received files. Do not assume a transfer succeeded.";addLinks(t,new Set());}
   renderRegister(null);
  }
 }
 const fileViews=[...document.querySelectorAll("[data-ewm-private-transfer-register]")];
 function renderRegister(data){
  for(const host of fileViews){
   host.replaceChildren();
   const add=(tag,message,parent=host)=>{
    const node=document.createElement(tag);node.textContent=message;parent.append(node);return node;
   };
   if(!data||data.receipt_scan_complete!==true){
    add("p","Full file-by-file receipt check is not available. Do not assume everything arrived.");continue;
   }
   const count=n=>whole(n);
   add("p",count(data.confirmed_private_count)+" of "+count(data.current_source_count)+
    " catalogued current images/videos confirmed in private storage. "+
    count(data.not_confirmed_count)+" not yet confirmed.");
   if(count(data.blocked_or_held_count))
    add("p",count(data.blocked_or_held_count)+" privately held or blocked — needs technical checking.");
   const recent=Array.isArray(data.recent_received_files)?data.recent_received_files:[];
   if(recent.length){
    add("h3","Recently received originals");
    const ul=document.createElement("ul");host.append(ul);
    for(const file of recent.slice(0,12)){
     const type=String(file.kind||"").replaceAll("_"," ");
     const arrival=String(file.received_at||"").slice(0,16).replace("T"," ");
     add("li",String(file.filename||"File")+
      " — "+(file.state==="verified_private"?"verified privately":"held for checking")+
      " ("+type+(arrival?", "+arrival:"")+")",ul);
    }
   }
   const pending=Array.isArray(data.sources)?data.sources.filter(s=>s.current_source&&s.state==="not_confirmed"):[];
   if(pending.length){
    const details=document.createElement("details");host.append(details);
    add("summary","View files not yet confirmed ("+pending.length+")",details);
    add("p","These are catalogue records, not proof the files were sent or lost. No action is needed from you.",details);
    const ul=document.createElement("ul");details.append(ul);
    for(const file of pending.slice(0,25))add("li",String(file.title||file.source_id)+
      " — "+String(file.source_file||"Original not named"),ul);
    if(pending.length>25)add("p",(pending.length-25)+" more catalogue items not displayed.",details);
   }
   add("p","This covers the current Studio catalogue only. Saved Library drafts, old ZIPs, research files, posting approvals and platform delivery have separate checks.");
  }
 }
 document.addEventListener("ewm-social-updated",refresh);
 void refresh();
}
