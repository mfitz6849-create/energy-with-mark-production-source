// Archive only. New social content is authored and approved in /crm/social/.
// Historical batches remain readable but cannot be modified here.
const status=document.querySelector("#content-status");
const list=document.querySelector("#content-batches");
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=String(value);return n;};
async function load(){
 try{
  const r=await fetch("/api/crm/content-calendar",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"Earlier batch history could not be read.");
  list.replaceChildren();
  for(const batch of data.batches||[]){
   const item=el("article",undefined,"content-batch");
   item.append(el("h3",batch.name),el("p",batch.items.length+" posts · "+batch.state+" · fingerprint "+batch.sha256));
   for(const post of batch.items||[]){
    const line=el("div",undefined,"content-batch-item");
    line.append(el("strong",post.platform+" · "+post.audience+" · "+post.publish_at),el("p",post.title),el("p",post.caption));
    item.append(line);
   }
   if(batch.approval)item.append(el("p","Historical approval: "+batch.approval.approved_at+" · no provider scheduling is verified here."));
   list.append(item);
  }
  if(!data.batches?.length)list.append(el("p","No previous content calendar batches were found."));
  status.textContent="Previous content records displayed read-only. Use the Social workspace for all new work.";
 }catch(error){
  status.textContent=error instanceof Error?error.message:"Could not load previous content batches.";
  if(/owner access/i.test(status.textContent)){
   const a=el("a","Sign in to view saved content");a.href="/api/crm/owner-session?return=%2Fcrm%2Fcontent%2F";status.append(" ",a);
  }
 }
}
load();
