// One source lookup, embedded where the evidence is needed. Read-only.
// Current source-linked findings are not automatically proof of a current
// incentive opening, legal eligibility, public publishing or customer advice.
const add=(tag,text,cls)=>{
 const n=document.createElement(tag);
 if(text!==undefined)n.textContent=String(text);
 if(cls)n.className=cls;
 return n;
};
async function dataFrom(url){
 const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
  throw Error("Please sign in to search private business research.");
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(String(data.error||"Source records could not be checked.").slice(0,240));
 return data;
}
function sourceLink(raw){
 try{
  const link=new URL(String(raw||""));
  return ["https:","http:"].includes(link.protocol)&&!link.username&&!link.password?link.href:null;
 }catch{return null;}
}
for(const root of document.querySelectorAll("[data-ewm-knowledge-finder]")){
 const input=root.querySelector('[data-knowledge-q]'),search=root.querySelector('[data-knowledge-go]'),
  status=root.querySelector('[data-knowledge-status]'),current=root.querySelector('[data-knowledge-current]'),
  history=root.querySelector('[data-knowledge-history]'),more=root.querySelector('[data-knowledge-more]');
 const includeHistory=root.dataset.includeHistory==="true";
 let key="",offset=0,total=0,running=false;
 function renderNative(items){
  current.replaceChildren();
  if(!items?.length){current.append(add("p","No source-linked research matches. Try a broader topic.","muted"));return;}
  for(const item of items){
   const card=add("article",undefined,"ewm-knowledge-result");
   card.append(add("strong",item.title||"Research finding"),
    add("p",item.summary||"Source-linked finding; check the original guidance."),
    add("small",[item.category||"",item.status||"status not independently checked",
      item.source_checked_at?"Source checked "+item.source_checked_at:"Date not known"].filter(Boolean).join(" · ")));
   const link=sourceLink(item.source_url);
   if(link){const a=add("a","Open original source");a.href=link;a.target="_blank";a.rel="noopener noreferrer";card.append(a);}
   current.append(card);
  }
 }
 async function historyPage(query,append=false){
  if(!includeHistory)return;
  const url="/api/crm/v5-knowledge?"+new URLSearchParams({q:query,offset:String(append?offset:0)});
  const result=await dataFrom(url);
  if(!append){offset=0;history.replaceChildren();}
  for(const item of result.entries||[]){
   const card=add("article",undefined,"ewm-knowledge-result");
   card.append(add("strong",item.question_or_situation),
    add("p",item.research_note||"Historical research prompt"),
    add("small","Historical V5 research · September 2026 · must be rechecked before use"));
   history.append(card);
  }
  offset+=result.entries?.length||0;total=Number(result.total_matches||0);
  more.hidden=offset>=total;more.textContent="Show more older research ("+(total-offset)+" remaining)";
  if(!total)history.append(add("p","No older research matches."));
 }
 async function run(){
  if(running)return;
  const q=input.value.trim().slice(0,110);
  if(q.length<2){status.textContent="Enter at least two letters to find research, such as bakery, battery, rebate or tariff.";return;}
  key=q;running=true;search.disabled=true;
  status.textContent="Checking current source-linked research and historical reference notes…";
  try{
   const live=await dataFrom("/api/crm/native-agents?view=knowledge&q="+encodeURIComponent(q));
   if(key!==input.value.trim().slice(0,110))return;
   renderNative(live.findings||[]);
   let extra="";
   if(includeHistory){
    try{await historyPage(q);extra=" · "+total+" historical V5 research matches";}
    catch{history.replaceChildren(add("p","Historical reference lookup unavailable; current findings are still displayed."));more.hidden=true;}
   }
   status.textContent=(live.findings||[]).length+" source-linked findings"+extra+
    ". Check the original source and date before relying on a changing rebate, rule, price or customer claim.";
  }catch(err){
   status.textContent=(err instanceof Error?err.message:"Research search unavailable.")+" No information was changed.";
  }finally{running=false;search.disabled=false;}
 }
 search.addEventListener("click",()=>void run());
 input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();void run();}});
 more?.addEventListener("click",()=>{if(!running&&offset<total)void historyPage(key,true).catch(()=>{
  status.textContent="Couldn't load more older research. The original records remain unchanged.";
 });});
 const query=new URLSearchParams(location.search).get("q");
 if(query&&query.length<=110){
  input.value=query;
  if(root.closest("#native-knowledge")||root.dataset.autosearch==="true")void run();
 }
}
