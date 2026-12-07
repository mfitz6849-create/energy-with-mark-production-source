// Simple owner-first customer directory, backed only by the existing CRM.
const $=id=>document.getElementById(id);
const node=(tag,content,cls)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=String(content);if(cls)n.className=cls;return n};
const status=msg=>{$("customer-list-status").textContent=msg};
let seq=0,timer;
async function load(){
 const id=++seq,q=$("customer-search").value.trim(),mode=$("customer-view").value;
 if(q.length===1){status("Type at least two characters to search.");return}
 const root=$("customer-results");root.replaceChildren();status("Searching your saved customer records…");
 try{
  const response=await fetch("/api/crm/customers-directory?mode="+encodeURIComponent(mode)+"&q="+encodeURIComponent(q),
   {credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
  if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))throw Error("Sign in to view your customers.");
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw Error(data.error||"Customer records unavailable");
  if(seq!==id)return;
  const items=data.customers||[];
  status(items.length+" customer"+(items.length===1?"":"s")+" shown"+
   (items.length===data.limit?" · More may be available through search.":"."));
  if(!items.length){root.append(node("p","No matching records found. Check the spelling or choose Add customer.","muted"));return}
  for(const item of items){
   const row=node("a",undefined,"customer-row");
   row.href="/crm/customer/?id="+encodeURIComponent(item.id);
   const left=node("div");
   left.append(node("strong",item.display_name));
   const detail=[item.email||item.phone,item.interest].filter(Boolean).join(" · ");
   if(detail)left.append(node("small",detail));
   const right=node("div",undefined,"customer-row-side");
   const status=item.lifecycle_status||"active",followup=item.followup_day;
   const due=status==="follow_up_later"&&followup&&followup<=data.day;
   if(due)right.append(node("span","Follow-up due","customer-needs"));
   else if(status==="follow_up_later")right.append(node("span","Follow up "+(followup||"later"),"customer-waiting"));
   else if(status==="closed")right.append(node("span","Closed","customer-muted"));
   else if(status==="do_not_contact")right.append(node("span","Do not contact","customer-needs"));
   else if(item.next_action_at&&Date.parse(item.next_action_at)<=Date.now())right.append(node("span","Action due","customer-needs"));
   else if(Number(item.active_opportunities)>0)right.append(node("span","Active opportunity","customer-active"));
   else right.append(node("span","Recent record","customer-muted"));
   right.append(node("span","Open record ›","customer-open"));
   row.append(left,right);root.append(row);
  }
 }catch(e){if(seq!==id)return;status(e.message||"Could not check records. This does not mean there are no customers.");}
}
const legacy=new URLSearchParams(location.search).get("focus_enquiry");
if(legacy&&/^[0-9a-f-]{36}$/i.test(legacy)){
 location.replace("/crm/customers/guide/?focus_enquiry="+encodeURIComponent(legacy));
}else{
 $("customer-search").addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>void load(),280)});
 $("customer-view").addEventListener("change",()=>void load());
 $("customer-refresh").addEventListener("click",()=>void load());
 void load();
}
