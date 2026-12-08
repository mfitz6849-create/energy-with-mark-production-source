// Section 3: owner-only read-only evidence of actual customer progress.
const host=document.querySelector("#assessment-activation");
const status=host?.querySelector("#assessment-activation-status");
const metrics=host?.querySelector("#assessment-activation-metrics");
const cases=host?.querySelector("#assessment-activation-cases");
const refresh=host?.querySelector("#assessment-activation-refresh");
const make=(tag,value,style="")=>{
  const el=document.createElement(tag);el.textContent=value??"";
  if(style)el.className=style;return el;
};
const priorities={
  delivery_held:0,delivery_uncertain:0,closed_delivery_review:0,approval_unconfirmed:1,sent_without_receipt:1,
  owner_review:2,revision:2,handoff:3,facts_reviewed:4,bill_received:5,
  delivery_queued:6,delivery_sending:6,delivery_accepted_by_lark:6,
  sent_confirmed:7,follow_up_planned:8,intake:9
};
export function selectAssessmentAttention(items){
  return (Array.isArray(items)?items:[])
    .filter(x=>x?.key!=="closed"&&/^[0-9a-f-]{36}$/i.test(String(x?.enquiry_id||"")))
    .slice().sort((a,b)=>(priorities[a.key]??8)-(priorities[b.key]??8)).slice(0,12);
}
export function displayAssessmentActivation(data){
  if(!host||!status||!metrics||!cases)return;
  metrics.replaceChildren();cases.replaceChildren();
  const m=data.counts||{};
  for(const [label,value] of [
    ["Enquiries checked",m.enquiries],["Active enquiries",m.active_enquiries],["Closed enquiries",m.closed_enquiries],["Bills received",m.with_bills],
    ["Bill figures reviewed",m.checked],["ChatGPT briefs prepared",m.handoffs],
    ["Real PDFs returned",m.returned],["Reports approved",m.approved_or_queued],
    ["Sent confirmed",m.sent_confirmed],["Follow-up reviews flagged",m.follow_up_review_flags??m.follow_up_planned]
  ]){
    const tile=make("div","","today-metric");
    tile.append(make("strong",Number.isFinite(Number(value))?String(value):"—"),
      make("span",label));
    metrics.append(tile);
  }
  const items=selectAssessmentAttention(data.cases);
  if(!items.length)cases.append(make("p",Number(m.closed_enquiries)>0?"No active assessment or delivery-review action in these saved records.":"No saved enquiry assessment journey is available in this view.","crm-meta"));
  else{
    const list=make("ol","","assessment-activation-list");
    for(const item of items){
      const li=make("li","","assessment-activation-item");
      const link=make("a",item.reference||"View enquiry");
      link.href="#crm-enquiry-"+encodeURIComponent(item.enquiry_id);
      li.append(link,make("strong",item.label),make("p",item.next,"crm-meta"));
      list.append(li);
    }
    cases.append(list);
  }
  const notes=["Read-only evidence from existing CRM records. No customer message sent."];
  if(data.truncated)notes.push("Only the latest 200 enquiries are counted.");
  if(!data.delivery_available)notes.push("Delivery tables unavailable; confirmation cannot be established.");
  if(!Number(m.sent_confirmed))notes.push("No real customer assessment is confirmed in Lark Sent for these enquiries.");
  if(data.observed_at)notes.push("Checked "+new Date(data.observed_at).toLocaleString("en-AU",{
    timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"})+".");
  status.textContent=notes.join(" ");
}
export async function loadAssessmentActivation(){
  if(!host||!status||!metrics||!cases)return;
  status.textContent="Checking saved assessment evidence…";
  if(refresh)refresh.disabled=true;
  try{
    const response=await fetch("/api/crm/assessment-activation",{
      credentials:"same-origin",cache:"no-store"
    });
    const data=await response.json();
    if(!response.ok)throw Error(data.error||"Assessment evidence is unavailable.");
    displayAssessmentActivation(data);
  }catch(error){
    metrics.replaceChildren();cases.replaceChildren();
    status.textContent=(error instanceof Error?error.message:"Progress unavailable.")+
      " No production assessment counts can be confirmed.";
  }finally{if(refresh)refresh.disabled=false;}
}
if(refresh)refresh.addEventListener("click",()=>{void loadAssessmentActivation();});
if(host)void loadAssessmentActivation();
