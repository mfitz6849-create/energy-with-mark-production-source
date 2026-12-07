// The ONE live CRM posting job. This page does not schedule, publish or approve content.
import {buildPublicationWorkZip} from "../social/work-publication-zip.mjs";
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x};
const note=text=>{$("publish-status").textContent=String(text)};
const localTime=iso=>new Date(iso).toLocaleString("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"full",timeStyle:"short"});
const providerNames={metricool:"Metricool",buffer:"Buffer",socialchamp:"Social Champ",native:"Native platform / ChatGPT Work",manual:"Post manually myself"};
const platformDestinations={facebook:"https://www.facebook.com/",instagram:"https://www.instagram.com/",
 tiktok:"https://www.tiktok.com/",youtube:"https://www.youtube.com/",linkedin:"https://www.linkedin.com/"};
const read=async(path)=>{
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
 if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))throw Error("Sign into the live CRM first.");
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error||"Could not verify the current posting job");
 return body;
};
const send=async(path,payload)=>{
 const response=await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",
 headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(payload)});
 if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))throw Error("Sign into the live CRM first.");
 const body=await response.json().catch(()=>({}));
 if(!response.ok||!body.ok)throw Error(body.error||"The live CRM did not save your report.");
 return body;
};
function download(name,blob){
 const href=URL.createObjectURL(blob),a=el("a");
 a.href=href;a.download=name;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(href),60000);
}
function safeMedia(item){
 try{
  const url=new URL(item.owner_media_url,location.origin);
  if(url.origin!==location.origin||!url.pathname.startsWith("/api/crm/"))return null;
  return url.toString();
 }catch{return null;}
}
function workInstructions(item,provider){
 const route=providerNames[provider];
 return [
 "ENERGY WITH MARK — ONE APPROVED POST — CHATGPT WORK PUBLISHING HANDOFF",
 "The only owner-facing business system is https://energywithmark.com.au/crm/today/.",
 "This is an approved exact MEDIA AND CAPTION package, NOT evidence of an existing provider schedule.",
 "Requested route: "+route+". Do NOT silently use another route. If unavailable, return a HELD receipt.",
 "Check the authenticated live provider destination, exact account, monthly quota, existing scheduled and published entries, approved time, and matching caption/media before any scheduling.",
 "If the post is already scheduled, do not submit it again. Return evidence and hold for reconciliation instead.",
 provider==="metricool"?"For November 2026 the owner previously reported Metricool capacity full. Do not schedule unless the provider now independently shows a free permitted slot. Otherwise HOLD.":"Do not presume a connected service or free quota without provider readback.",
 "Use the original SHA-256-verified file from media/ in this ZIP. Never replace it, alter approved captions, invent rights evidence, or change time.",
 "Schedule ONLY this one immutable item if all checks pass. Do not publish early, add platforms or reschedule another owner's post.",
 "After any attempted action return exactly one WORK_RECEIPTS.json based on WORK_RECEIPTS_TEMPLATE.json. Include exact batch_id, item_id, item_sha256, action_key and platform.",
 "For a real scheduled item, use outcome 'scheduled', provider '"+(provider==="native"?"native":provider)+"', actual HTTPS provider_url, actual post ID if shown, approved scheduled_at and checked_at ISO. Do not invent URLs, timestamps or IDs.",
 "For a real published item, require actual public post URL and post ID and separately verify provider publication. A scheduling queue alone is not publication.",
 "If unable to act, return outcome 'held', checked_at and actual reason, without a fake provider ID.",
 "Return WORK_RECEIPTS.json to the same live CRM page /crm/publish/ using 'Return a posting receipt from ChatGPT Work'. The CRM validates it against the immutable approval and saves as reported_unverified pending provider readback.",
 "Do not call a calendar proposal an approved post. Do not edit or delete existing provider schedules. No paid subscription or new account.",
 "",
 "Approved platform: "+item.platform,
 "Account: "+item.account_label+" ("+item.account_id+")",
 "Time Australia/Melbourne: "+item.melbourne_time,
 "Approved asset SHA-256: "+item.asset_sha256,
 "Approved action key: "+item.action_key,
 "Approved exact copy:",
 item.body
 ].join("\n");
}
function workManifest(item){
 return {schema:"ewm-approved-chrome-direct-publishing-v1",timezone:"Australia/Melbourne",
  source:"Energy With Mark Production CRM — immutable owner-approved item",status:"approved_handoff_only_not_scheduled",
  generated_at:new Date().toISOString(),items:[item]};
}
async function prepareWork(item,provider,button){
 button.disabled=true;note("Verifying the approved original and preparing one Work package…");
 try{
  const result=await buildPublicationWorkZip({
   items:[item],instructions:workInstructions(item,provider),manifest:workManifest(item),
   schedule:["platform,melbourne_time,title,action_key,asset_sha256",
    [item.platform,item.melbourne_time,item.title,item.action_key,item.asset_sha256]
     .map(x=>'"'+String(x??"").replaceAll('"','""')+'"').join(",")].join("\r\n"),
   onProgress:message=>note(message)
  });
  download("Energy_With_Mark_One_Approved_Post_Work.zip",result.blob);
  note("One verified original and its exact approved instructions downloaded. Give this ZIP to ChatGPT Work. Nothing has been scheduled by the CRM.");
  $("publish-return").open=true;
 }catch(error){
  note("Work file not created: "+(error.message||"Unable to verify the original")+". This item remains unscheduled.");
 }finally{button.disabled=false;}
}
function drawApproved(item,allCount,heldCount,reportOnly=false){
 const host=$("publish-job");host.replaceChildren();
 const row=el("div",undefined,"publish-heading");
 row.append(el("strong",item.title||"Approved post"),el("span",item.platform.toUpperCase(),"publish-platform"));
 host.append(row);
 host.append(el("p",localTime(item.publish_at)+" (Melbourne) · "+item.account_label,"muted"));
 host.append(el("p",allCount+" currently eligible approved post"+(allCount===1?"":"s")+" checked. "+heldCount+
  " additional work orders held for correction or confirmation.","muted small"));
 const mediaUrl=safeMedia(item);
 if(mediaUrl){
  const media=item.media_type==="video"?el("video"):el("img");
  media.src=mediaUrl;media.className="publish-preview";
  if(item.media_type==="video"){media.controls=true;media.preload="metadata";media.playsInline=true;}
  else {media.alt=item.alt_text||"The exact approved post image";media.loading="lazy";}
  host.append(media);
 }else host.append(el("p","Owner media preview cannot be verified on this page. Do not submit a new schedule until the original is accessible.","notice"));
 host.append(el("h2","Approved caption"),el("p",item.body,"publish-copy"));
 if(item.hashtags?.length)host.append(el("p",item.hashtags.join(" "),"muted"));
 const copy=el("button","Copy exact approved caption");copy.type="button";
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(item.body||"");note("Exact approved caption copied.");}
 catch{note("Clipboard unavailable. Select and copy the approved caption above.");}};
 host.append(copy);
 host.append(el("p",reportOnly?
  "This approved time has PASSED. Do not schedule or publish a new post. You may only confirm an earlier manual action that really happened.":
  "This exact approval is only eligible for a NEW schedule after checking the actual platform planner. Existing booked posts must not be submitted twice.","notice"));
 const routeLabel=el("label","How would you like to post this?","publish-label");
 const select=el("select");select.id="publish-route";
 for(const [value,label] of Object.entries(providerNames)){
  const option=el("option",label);option.value=value;
  if(item.route==="direct_chrome_work"&&value==="metricool")option.textContent="Metricool (capacity reported full — live check required)";
  select.append(option);
 }
 select.value=reportOnly?"manual":item.route==="direct_chrome_work"?"native":"metricool";
 if(reportOnly)select.disabled=true;
 routeLabel.append(select);host.append(routeLabel);
 const controls=el("div",undefined,"publish-action");
 host.append(controls);
 const renderRoute=()=>{
  controls.replaceChildren();
  if(select.value==="manual"){
   const target=platformDestinations[item.platform];
   if(target){const a=el("a","Open "+item.platform+" to post","btn");a.href=target;a.target="_blank";a.rel="noopener noreferrer";controls.append(a);}
   controls.append(el("p","Use the exact media, caption, platform account and approved time above. Before posting, check that it is not already booked.","muted"));
   const outcomeLabel=el("label","What did you actually do?");
   const outcome=el("select");for(const [value,name] of [["scheduled","I scheduled it for the approved time"],["published","I posted it live"]]){
    const o=el("option",name);o.value=value;outcome.append(o)}
   outcomeLabel.append(outcome);controls.append(outcomeLabel);
   const urlLabel=el("label","Link to the scheduled or published post (optional)");
   const url=el("input");url.type="url";url.placeholder="https://…";url.maxLength=1500;urlLabel.append(url);controls.append(urlLabel);
   const idLabel=el("label","Platform post ID (optional)");
   const providerId=el("input");providerId.type="text";providerId.maxLength=250;idLabel.append(providerId);controls.append(idLabel);
   const checkLabel=el("label",undefined,"publish-check");
   const check=el("input");check.type="checkbox";
   checkLabel.append(check,document.createTextNode("I actually completed this on the platform. I am not just preparing it."));
   controls.append(checkLabel);
   const submit=el("button","Confirm my manual result","primary");submit.type="button";submit.disabled=true;
   check.onchange=()=>{submit.disabled=!check.checked||(!mediaUrl&&!reportOnly);};
   submit.onclick=async()=>{
    submit.disabled=true;note("Checking the original approval and saving your manual report…");
    try{
     const result=await send("/api/crm/social-manual-report",{batch_id:item.batch_id,
      item_id:item.item_id,item_sha256:item.item_sha256,action_key:item.action_key,
      outcome:outcome.value,provider_url:url.value.trim(),provider_post_id:providerId.value.trim(),confirmed:true});
     note(result.already_recorded?"This manual report was already saved. A repeat posting was not requested.":
       "Manual result saved as OWNER-REPORTED, not provider-verified. No duplicate posting will be requested. Opening the next job…");
     await load();
    }catch(e){note(e.message||"Could not save. Please do not repeat the platform action.");submit.disabled=!check.checked;}
   };
   controls.append(submit,el("p","The checkbox saves your report and moves to the next job. It does NOT independently verify publication.","muted small"));
  }else{
   const button=el("button","Download this one verified Work package","primary");button.type="button";
   if(!mediaUrl)button.disabled=true;
   button.onclick=()=>void prepareWork(item,select.value,button);
   controls.append(button,
    el("p","Give the ZIP to ChatGPT Work to use your chosen provider. Work must check for duplicates and return the actual provider receipt. The CRM does not post by downloading files.","muted"));
  }
 };
 select.onchange=renderRoute;renderRoute();
}
async function load(){
 const host=$("publish-job");host.replaceChildren(el("p","Checking exact approved work and past provider records…","muted"));
 try{
  const [result,receipts,manualDue]=await Promise.all([
   read("/api/crm/social-direct-handoff"),read("/api/crm/social-work-receipts"),
   read("/api/crm/social-manual-due").catch(()=>({pending:[],unavailable:true}))
  ]);
  const items=[...(result.ready||[]),...(result.metricool_first||[])];
  const unique=new Map();
  for(const item of items){if(item?.action_key&&!unique.has(item.action_key))unique.set(item.action_key,item);}
  const ready=[...unique.values()].sort((a,b)=>String(a.publish_at).localeCompare(String(b.publish_at)));
  const manualCount=Array.isArray(receipts.manual_reports)?receipts.manual_reports.length:0;
  const pendingReports=Array.isArray(manualDue.pending)?manualDue.pending:[];
  if(pendingReports.length){
   drawApproved(pendingReports[0],pendingReports.length,(result.held||[]).length,true);
   note("Confirm the earlier manual posting ONLY if you really completed it. This expired item is not eligible for another schedule.");
  }else if(!ready.length){
   host.replaceChildren();
   host.append(el("h2","No new approved posting job is ready"));
   host.append(el("p","This does not mean your existing provider schedules are empty. No current approved original passed the live new-scheduling checks, so nothing will be posted twice.","muted"));
   if(result.held?.length)host.append(el("p",result.held.length+" work orders are held for correction or provider verification.","notice"));
   if(manualCount)host.append(el("p",manualCount+" owner-reported manual result(s) are saved privately and awaiting independent provider confirmation.","muted"));
   const a=el("a","Review finished posts","btn primary");a.href="/crm/social/#view=review";host.append(a);
   note("No new verified handoff ready. "+manualCount+" owner-reported manual result(s) saved. Existing scheduled posts and reports remain untouched.");
  }else{
   drawApproved(ready[0],ready.length,(result.held||[]).length);
   const count=(receipts.receipts||[]).filter(x=>["scheduled","published"].includes(x.outcome)).length;
   note("Exact owner approval checked. "+ready.length+" item(s) eligible for a new provider check. "+
    count+" saved Work schedule/publication report(s) and "+manualCount+" manual owner reports await independent provider verification.");
  }
 }catch(e){
  host.replaceChildren(el("p","The live approved posting queue could not be checked. No new posting action is allowed.","notice"));
  note("Publishing held: "+(e.message||"Owner session or provider evidence unavailable"));
 }
}
$("publish-upload-receipt").onclick=async()=>{
 const file=$("publish-receipt-file").files?.[0],message=$("publish-receipt-result");
 if(!file){message.textContent="Choose the actual WORK_RECEIPTS.json file returned by ChatGPT Work.";return}
 if(file.size>80000){message.textContent="The file exceeds the permitted 80 KB limit.";return}
 const button=$("publish-upload-receipt");button.disabled=true;
 try{
  const body=JSON.parse(await file.text());
  const result=await send("/api/crm/social-work-receipts",body);
  message.textContent=result.accepted+" receipt(s) saved, "+
   result.already_recorded+" already recorded. Provider verification remains pending.";
  $("publish-receipt-file").value="";await load();
 }catch(e){message.textContent="Receipt not saved: "+(e.message||"Invalid file")+". Do not re-post an attempted item.";}
 finally{button.disabled=false;}
};
void load();
