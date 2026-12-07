// Owner-only historical source inventory, searched on demand; no duplicate Hub.
const detail=document.getElementById("library-research-source-register");
if(detail){
 const get=id=>document.getElementById(id);
 const input=get("library-research-q"),category=get("library-research-category"),go=get("library-research-go"),
  status=get("library-research-status"),counter=get("library-research-count"),
  results=get("library-research-results"),more=get("library-research-more");
 const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n};
 let offset=0,current="",currentCategory="",total=0,busy=false;
 async function load(append=false){
  if(busy)return;
  busy=true;go.disabled=true;more.disabled=true;
  const q=input.value.trim().slice(0,100);
  if(!append){offset=0;current=q;currentCategory=category.value;results.replaceChildren();}
  status.textContent="Checking saved source references…";
  try{
   const url="/api/crm/research-archive?"+new URLSearchParams({q:current,category:currentCategory,offset:String(offset)});
   const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(res.redirected||!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Please sign in to view private research.");
   const data=await res.json();
   if(!res.ok||!data.ok||!data.inventory_complete)throw Error(data.error||"Private research inventory not verified.");
   total=data.matched;
   counter.textContent=data.catalogued_source_files+" original source files catalogued; "+(data.recovery?data.recovery.snapshotted_original_files+" source contents privately recovered ("+data.recovery.pending_specialist_review+" awaiting review, "+data.recovery.completed_review_jobs+" jobs completed). ":"Recovery progress unavailable. ")+
    data.historical_knowledge.v5_items+" separate V5 historical items are already searchable above.";
   for(const x of data.sources||[]){
    const row=el("article");row.className="ewm-knowledge-result";
    row.append(el("strong",x.file_name),el("p","Saved in ChatGPT Library: "+x.library_path),
      el("small",x.recovery_status==="catalogued_only"?"Catalogue only — original content not yet staged":x.recovery_status==="completed"?"Source-content review job completed — downstream use still needs evidence":"Original content privately recovered; specialist review pending. Current facts and sales eligibility are unverified."));
    if(x.recovery_status!=="catalogued_only"&&/^file_[0-9a-f]{32}$/.test(x.source_id||"")){
     const a=el("a","Download privately recovered original");
     a.href="/api/crm/research-archive?"+new URLSearchParams({download:"source",source_id:x.source_id});
     row.append(a);
    }
    results.append(row);
   }
   offset+=data.sources?.length||0;
   more.hidden=offset>=total;
   more.textContent="Show more records ("+(total-offset)+" remaining)";
   status.textContent=total+" matching saved source references. No customer emails, public claims or approvals have been created.";
   if(total===0)results.append(el("p","No matching source names. Try a shorter term."));
  }catch(err){status.textContent=(err instanceof Error?err.message:"Research register unavailable.")+" No source records were changed.";}
  finally{busy=false;go.disabled=false;more.disabled=false;}
 }
 detail.addEventListener("toggle",()=>{if(detail.open&&!counter.dataset.loaded){counter.dataset.loaded="true";void load();}});
 go.addEventListener("click",()=>void load());
 category.addEventListener("change",()=>void load());
 input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();void load();}});
 more.addEventListener("click",()=>void load(true));
}
