const box=document.getElementById("native-knowledge");
if(box){
 const status=document.getElementById("native-knowledge-status");
 const list=document.getElementById("native-knowledge-list");
 const search=document.getElementById("native-knowledge-search");
 const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n};
 async function load(){
  try{
   const r=await fetch("/api/crm/native-agents?view=knowledge&q="+encodeURIComponent(search?.value||""),{cache:"no-store",credentials:"same-origin"});
   const data=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(data.code==="native_agent_schema_pending"?"Shared Knowledge Hub awaiting first Production Worker run.":"Research records unavailable.");
   list.replaceChildren();
   for(const item of data.findings||[]){
    const section=make("article"),title=make("h3",item.title),p=make("p",item.summary);
    const meta=make("p",item.category+" · "+item.status+" · source checked "+item.source_checked_at);
    const link=make("a","View original government or industry source");
    link.href=item.source_url;link.target="_blank";link.rel="noopener noreferrer";
    section.className="library-entry";section.append(title,p,meta,link);list.append(section);
   }
   status.textContent=(data.findings||[]).length+" source-linked records available. An official source check does not establish grant status, eligibility or permission to publish. Review the original guidance before use.";
   if(!(data.findings||[]).length)list.append(make("p","No source-linked findings match this search."));
  }catch(e){status.textContent=e instanceof Error?e.message:"Knowledge Hub unavailable.";list.replaceChildren();}
 }
 document.getElementById("native-knowledge-refresh")?.addEventListener("click",load);
 search?.addEventListener("change",load);
 void load();
}