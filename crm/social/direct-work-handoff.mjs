// The owner's entire Work publishing handoff is ONE downloadable ZIP.
// Work schedules only previously approved exact posts and returns real provider
// receipts into the existing authenticated CRM. Nothing is published by this UI.
import {buildPublicationWorkZip} from "./work-publication-zip.mjs";
const section=document.getElementById("ewm-work-publishing");
if(section){
 const status=section.querySelector("#ewm-work-status"),
  publishControls=section.querySelector("#ewm-work-publish-controls"),
  nextAction=section.querySelector("#ewm-work-next"),
  list=section.querySelector("#ewm-work-list"),
  zip=section.querySelector("#ewm-work-zip"),
  receiptFile=section.querySelector("#ewm-work-receipts-file"),
  receiptUpload=section.querySelector("#ewm-work-receipts-upload"),
  receiptStatus=section.querySelector("#ewm-work-receipts-status"),
  receiptSummary=section.querySelector("#ewm-work-receipt-summary"),
  receiptRecords=section.querySelector("#ewm-work-receipt-records");
 const api="/api/crm/social-direct-handoff",
  receiptApi="/api/crm/social-work-receipts",
  nativeApi="/api/crm/social-native-receipts",
  nativeStatus=section.querySelector("#ewm-native-receipt-status"),
  nativeRecords=section.querySelector("#ewm-native-receipt-records");
 let work=null,zipping=false,uploading=false;
 // Actual signed-in browser observation; never repeat the GETs or send PII.
 let queueEvidence=null,receiptEvidence=null,browserEvidenceSent=false;
 function recordLiveOwnerEvidence(){
  if(browserEvidenceSent||!queueEvidence||!receiptEvidence)return;
  browserEvidenceSent=true;
  const results={
   queue_readable:queueEvidence.readable,
   receipts_readable:receiptEvidence.readable,
   ready_count:Math.min(12,queueEvidence.count),
   receipts_count:Math.min(20,receiptEvidence.count),
   zip_controls_hidden:publishControls.hidden,
   next_action_visible:!nextAction.hidden,
   receipt_details_visible:receiptEvidence.count===0||
    receiptStatus.textContent.includes("Work receipt(s) saved")
  };
  setTimeout(()=>{
   try{void fetch("/api/crm/operational-assurance-observation",{
    method:"POST",credentials:"same-origin",keepalive:true,
    headers:{"content-type":"application/json"},
    body:JSON.stringify({schema:"ewm-assurance-owner-browser-v1",
     section:"social_work",observed_at:new Date().toISOString(),results})
   }).catch(()=>{});}catch{/* Never interrupt social work for telemetry. */}
  },650);
 }
 const make=(tag,str)=>{const el=document.createElement(tag);if(str!==undefined)el.textContent=String(str);return el;};
 async function loadNativeReceipts(){
  if(!nativeStatus||!nativeRecords)return;
  try{
   const response=await fetch(nativeApi,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Owner sign-in needed.");
   const data=await response.json();
   if(!response.ok||!data.ok||!Array.isArray(data.receipts))
    throw Error(data.error||"Native booking reports unavailable.");
   nativeRecords.replaceChildren();
   nativeStatus.textContent=data.receipts.length+" native booking report(s) saved; "+
    Number(data.published_reports_unverified||0)+" reported publications await platform verification. No CRM approval required.";
   for(const p of data.receipts.slice(0,30)){
    const card=make("article");card.className="ewm-work-receipt-item";
    card.append(make("strong",String(p.platform).toUpperCase()+" · "+String(p.account_id||"")+" · "+p.reported_state));
    card.append(make("p","Scheduled: "+melbourneTime(p.scheduled_at)+" · Provider: "+
     String(p.provider||"")+" · Post ID: "+String(p.provider_post_id||"not supplied")));
    card.append(make("p","Work-reported native booking; publication not independently verified."));
    if(typeof p.provider_url==="string"&&p.provider_url.startsWith("https://")){
     const a=make("a","Open provider record");a.href=p.provider_url;
     a.rel="noopener noreferrer";a.target="_blank";card.append(a);
    }
    nativeRecords.append(card);
   }
  }catch(e){nativeStatus.textContent="Native report readback unavailable: "+(e.message||"unknown error")+
   ". Existing platform bookings are unaffected.";nativeRecords.replaceChildren();}
 }
 const csv=value=>'"'+String(value??"").replaceAll('"','""')+'"';
 const melbourneTime=value=>{
  const date=new Date(value);
  return Number.isFinite(date.getTime())?new Intl.DateTimeFormat("en-AU",{
   timeZone:"Australia/Melbourne",weekday:"short",day:"numeric",month:"short",year:"numeric",
   hour:"numeric",minute:"2-digit"}).format(date)+" Melbourne":"Time not verified";
 };
 function showReceiptSummary(data,receipts){
  const s=data.reconciliation||{};
  receiptRecords.replaceChildren();
  if(receiptSummary)receiptSummary.textContent=
   "Raw receipt records: "+Number(s.raw_receipt_records||0)+". Unique scheduled posts: "+
   Number(s.unique_scheduled_posts||0)+". Provider schedules confirmed: "+
   Number(s.provider_confirmed_schedules||0)+". Provider IDs verified: "+
   Number(s.provider_ids_verified||0)+"; owner-reported IDs unverified: "+
   Number(s.owner_reported_ids_unverified||0)+"; IDs not supplied: "+
   Number(s.provider_ids_not_supplied||0)+". Published posts confirmed: "+
   Number(s.publications_confirmed||0)+".";
  for(const receipt of receipts){
   const card=make("article");card.className="ewm-work-receipt-item";
   card.append(make("strong",(receipt.title||"Approved post")+" · "+String(receipt.platform||"post").toUpperCase()));
   card.append(make("p","Expected schedule: "+melbourneTime(receipt.approved_scheduled_at||receipt.scheduled_at)));
   card.append(make("p","Schedule: "+(receipt.schedule_status==="provider_confirmed"?
    "confirmed in provider view":"reported; provider readback not recorded")+
    ". Provider ID: "+(receipt.provider_identifier_verified?"verified against provider evidence":"not independently verified")+
    ". Owner-reported ID: "+String(receipt.owner_reported_id_status||receipt.identifier_status||"not supplied").replaceAll("_"," ")+
    ". Publication: "+
    (receipt.publication_status==="provider_confirmed"?"confirmed":"not confirmed published")+"."));
   if(receipt.provider_schedule_confirmed){
    card.append(make("p","Provider schedule check recorded · "+
     melbourneTime(receipt.provider_readback?.checked_at||receipt.schedule_verified_at)));
   }else{
    const label=make("label");
    const check=make("input");check.type="checkbox";
    label.append(check,make("span"," I checked this exact platform, caption and scheduled time in the provider."));
    const button=make("button","Record provider schedule check");button.type="button";button.disabled=true;
    const feedback=make("p","");feedback.setAttribute("role","status");feedback.setAttribute("aria-live","polite");
    check.addEventListener("change",()=>{button.disabled=!check.checked;});
    button.addEventListener("click",async()=>{
     if(!check.checked||button.disabled)return;
     button.disabled=true;feedback.textContent="Saving the readback…";
     try{
      const response=await fetch(receiptApi,{method:"POST",credentials:"same-origin",cache:"no-store",
       headers:{"content-type":"application/json",accept:"application/json"},
       body:JSON.stringify({schema:"ewm-social-provider-readback-v1",batch_id:receipt.batch_id,
        item_id:receipt.item_id,action_key:receipt.action_key,item_sha256:receipt.item_sha256,
        platform:receipt.platform,provider:receipt.provider,provider_url:receipt.provider_url,
        scheduled_at:receipt.approved_scheduled_at,observed_text_sha256:receipt.approved_text_sha256,
        confirm_exact_match:true})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok||!result.ok)throw Error(result.error||"The provider check could not be saved.");
      feedback.textContent=result.status==="already_recorded"?"This provider check is already recorded.":"Provider schedule check saved. The provider ID remains separately unverified.";
      check.checked=false;
      await loadStoredReceipts();
     }catch(error){feedback.textContent=error.message||"The provider check could not be saved.";button.disabled=!check.checked;}
    });
    card.append(label,button,feedback);
   }
   receiptRecords.append(card);
  }
 }
 function packageFor(data){
  const items=data.ready||[];
  const payload={
   schema:"ewm-approved-chrome-direct-publishing-v1",
   timezone:"Australia/Melbourne",generated_at:data.generated_at,
   source:"Energy With Mark Production CRM — exactly approved unscheduled posts",
   status:"approved_handoff_only_not_scheduled",
   items
  };
  const instructions=[
   "ENERGY WITH MARK — CHATGPT WORK: POST THE APPROVED CONTENT, THEN UPLOAD RECEIPTS",
   "The user has already approved every exact item in this ZIP. Do not ask for another owner approval or repeat the creative checks.",
   "Unzip and use APPROVED_WORK_ORDERS.json, APPROVED_PUBLISHING_SCHEDULE.csv and the original SHA-verified media/ files. Do not ask the owner to supply three other files.",
   "The approved work order determines the exact platform, account, copy, hashtags, CTA, media file and scheduled Melbourne date/time. Do not change these or publish early.",
   "PUBLISHING ROUTE FOR EACH JOB:",
   "First try the existing authenticated BUFFER or SOCIAL CHAMP scheduling account. Choose whichever supports the approved social destination, connected account, available quota, media format and exact time.",
   "Use only one scheduling provider for each exact item. Before creating anything, check its current scheduled and published posts against action_key, platform, exact account, caption/title and time. Preserve all existing schedules and avoid duplicates.",
   "If neither Buffer nor Social Champ is available for this destination, try the verified authenticated NATIVE platform scheduler (Meta/Facebook/Instagram, TikTok, YouTube or LinkedIn as applicable).",
   "If all methods are unavailable, the browser current URL cannot be verified, a platform login fails or the approved time has passed, mark the job HELD with its real reason. Do not claim it was scheduled.",
   "Use the exact original video/image in media/ identified by APPROVED_WORK_ORDERS.json.media_files[asset_sha256]. It has already been hash-verified while building this ZIP. Do not regenerate, replace or edit the media or captions.",
   "AFTER EACH PLATFORM ACTION, open the provider's scheduled item or published post and capture the actual scheduling time, scheduler URL and provider post ID IF AVAILABLE. Never invent an ID. Record checked_at ISO time.",
   "Prepare ONE WORK_RECEIPTS.json based on WORK_RECEIPTS_TEMPLATE.json, schema ewm-social-work-receipts-v1. Its receipts array must contain only actually attempted jobs, each retaining EXACT batch_id, item_id, item_sha256, action_key and platform from the approved order.",
   "For scheduled items, set outcome='scheduled', provider='buffer'|'socialchamp'|'native', the real provider_url and scheduled_at (approved exact time). If Social Champ only shows its queue, provider_post_id may be null and the queue URL may be recorded provisionally. No second scheduling attempt.",
   "For actual publication with verified public post URL, set outcome='published' with the same real provider fields. A scheduled post is NOT yet confirmed published.",
   "For an item that could not be scheduled, set outcome='held' and a brief reason, with checked_at. Do not enter any fake provider ID or URL. Keep existing approvals intact.",
   "MANDATORY RETURN TO THE LIVE CRM: When Work has provider results, open https://energywithmark.com.au/crm/social/#view=work in the owner's existing authenticated browser, expand 'Return scheduling receipts', select WORK_RECEIPTS.json and click 'Upload Work receipts'.",
   "After upload, verify the CRM's success response includes the count and exact item IDs. The CRM saves provider reports privately as Work-reported/unverified until the provider readback; never describe upload as independent provider verification.",
   "If your Work browser cannot verify the CRM URL, do not bypass browser safety. Return the original WORK_RECEIPTS.json to the owner. The live CRM accepts both ewm-social-work-receipts-v1 receipts[] and energy-with-mark-publishing-receipts-v1 items[]. Missing Social Champ IDs are retained as provisional evidence.",
   "Do not upload receipts for an unattempted post and do not rerun a scheduled item because the page was not refreshed. Check existing provider and CRM receipts first.",
   "Never change or delete another scheduled post; no paid plan, new account, ad spend or additional approval is authorised.",
   "FINISH: report actual scheduled/published/held counts, provider IDs, and whether the CRM acknowledged each receipt. Do not claim success until those results are observed.",
   "",
   "Approved jobs:",
   ...items.map((x,i)=>String(i+1)+". "+x.platform.toUpperCase()+" | "+x.melbourne_time+
    " Melbourne | "+(x.title||x.item_id)+" | batch "+x.batch_id+
    " | action_key "+x.action_key+" | original SHA-256 "+x.asset_sha256)
  ].join("\n");
  const columns=["platform","melbourne_time","title","batch_id","item_id","item_sha256",
   "action_key","asset_sha256","media_type","account_label","account_id","body","cta_url"];
  const sheet=[columns.map(csv).join(","),...items.map(item=>
   columns.map(key=>csv(item[key])).join(","))].join("\r\n");
  return {payload,instructions,sheet};
 }
 async function loadStoredReceipts(){
  try{
   const response=await fetch(receiptApi,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Owner sign-in required.");
   const data=await response.json();
   if(!response.ok||!data.ok)throw Error(data.error||"Readback failed.");
   const receipts=Array.isArray(data.receipts)?data.receipts:[];
   receiptEvidence={readable:true,count:receipts.length};
   showReceiptSummary(data,receipts);
   if(!receipts.length){
    if(receiptSummary)receiptSummary.textContent="No Work receipt records are saved. No schedule or publication has been confirmed.";
    receiptStatus.textContent="No Work scheduling receipts saved in the CRM yet. Upload the original WORK_RECEIPTS.json.";
    return;
   }
   receiptStatus.textContent=receipts.length+" Work receipt(s) saved in the live CRM. "+
    Number(data.reconciliation?.provider_confirmed_schedules||0)+" schedule(s) confirmed from provider readbacks; "+
    Number(data.reconciliation?.provider_ids_verified||0)+" provider ID(s) verified; "+
    Number(data.reconciliation?.publications_confirmed||0)+" publication(s) confirmed.";
  }catch(err){
   receiptEvidence={readable:false,count:0};
   if(receiptSummary)receiptSummary.textContent="Schedule and provider receipt status could not be verified. Existing records were not changed.";
   receiptRecords.replaceChildren();
   receiptStatus.textContent="Saved Work receipt readback failed: "+(err.message||"unknown issue")+
    ". This does not mean stored receipts were deleted.";
  }finally{recordLiveOwnerEvidence();}
 }
 async function load(){
  if(zipping||uploading)return;
  publishControls.hidden=true;
  nextAction.hidden=true;
  zip.disabled=true;
  status.textContent="Checking finished approved posts…";
  try{
   const response=await fetch(api,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}});
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Sign in to the live CRM to prepare the approved Work ZIP.");
   const data=await response.json();
   if(!response.ok||!Array.isArray(data.ready))throw Error(data.error||"Approved posts could not be checked.");
   queueEvidence={readable:true,count:data.ready.length};
   list.replaceChildren();
   work=data.work_ready&&data.ready.length>0?packageFor(data):null;
   if(work){
    publishControls.hidden=false;
    status.textContent=data.ready.length+" approved platform job"+(data.ready.length===1?"":"s")+
     " ready. Download one ZIP, attach it to ChatGPT Work and say: 'Follow WORK_INSTRUCTIONS.txt'.";
    for(const item of data.ready){
     const paragraph=make("p",(item.title||"Approved post")+" — "+item.platform+
      " — "+String(item.melbourne_time||"").replace("T"," ").slice(0,16)+" Melbourne");
     list.append(paragraph);
    }
    zip.disabled=false;
   }else{
    nextAction.hidden=false;
    status.textContent="No approved posts are waiting in the legacy Work ZIP. New native publishing requires no CRM approval.";
    if(data.held?.length)list.append(make("p",data.held.length+" earlier work order(s) remain held for correction."));
   }
  }catch(err){
   queueEvidence={readable:false,count:0};
   work=null;list.replaceChildren();
   status.textContent=err.message||"Could not prepare the Work ZIP. No posts changed.";
  }finally{recordLiveOwnerEvidence();}
 }
 zip.addEventListener("click",async()=>{
  if(!work||zipping)return;
  zipping=true;zip.disabled=true;
  try{
   const result=await buildPublicationWorkZip({
    items:work.payload.items,instructions:work.instructions,
    manifest:structuredClone(work.payload),schedule:work.sheet,
    onProgress:message=>{status.textContent=message;}
   });
   const url=URL.createObjectURL(result.blob),link=make("a");
   link.href=url;link.download="Energy_With_Mark_ChatGPT_Work_Publishing.zip";
   document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   status.textContent="One ZIP downloaded with "+result.mediaCount+
    " verified original media file(s), approved work orders, schedule, Work instructions and receipt template. Attach it to ChatGPT Work. No posts were scheduled here.";
  }catch(err){
   status.textContent=(err.message||"The original media could not be verified.")+
    " A complete ZIP was not produced. Correct the source before scheduling; do not use an incomplete handoff.";
  }finally{zipping=false;zip.disabled=!work;}
 });
 receiptUpload.addEventListener("click",async()=>{
  if(uploading)return;
  const file=receiptFile.files?.[0];
  if(!file){receiptStatus.textContent="Choose a native provider receipt or previous WORK_RECEIPTS.json.";return;}
  uploading=true;receiptUpload.disabled=true;
  try{
   if(file.size>80000)throw Error("Receipt file is too large.");
   const payload=JSON.parse(await file.text());
   if(!payload||typeof payload!=="object")
    throw Error("The selected file must contain a Work receipts JSON object.");
   // The Production endpoint validates both supported schemas and reports the
   // exact item error; never reject Social Champ's items[] format here.
   const directNative=payload.receipt_type==="energy_with_mark_direct_native_social_scheduling"||
    payload.schema==="ewm-native-schedule-receipts-v1";
   const response=await fetch(directNative?nativeApi:receiptApi,{method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"content-type":"application/json","accept":"application/json"},
    body:JSON.stringify(payload)});
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Sign in to the live CRM before uploading Work receipts.");
   const result=await response.json();
   if(!response.ok||!result.ok)throw Error(result.error||"The CRM did not accept the receipts.");
   const ids=(result.results||[]).map(r=>r.item_id||r.provider_post_id).filter(Boolean);
   receiptStatus.textContent="CRM saved "+result.accepted+(directNative?" native booking report(s)":" Work receipt(s)")+
    (result.already_recorded?" · "+result.already_recorded+" already saved":"")+
    (ids.length?" · Item IDs: "+ids.join(", "):"")+
    (result.awaiting_provider_confirmation?" · "+result.awaiting_provider_confirmation+" awaiting post IDs":"")+
    ". Booking reports saved; CRM did not authorise or perform publication.";
   receiptFile.value="";
   // Release the upload lock before reloading: load() intentionally refuses
   // to run during an active upload and otherwise leaves a stale ZIP list.
   uploading=false;receiptUpload.disabled=false;
   await load();
   await loadStoredReceipts();
   await loadNativeReceipts();
  }catch(err){receiptStatus.textContent=err.message||"Could not save provider receipts. No success is claimed.";}
  finally{uploading=false;receiptUpload.disabled=false;}
 });
 document.addEventListener("ewm-social-updated",()=>{void load();void loadStoredReceipts();void loadNativeReceipts();});
 void load();
 void loadStoredReceipts();
 void loadNativeReceipts();
}
