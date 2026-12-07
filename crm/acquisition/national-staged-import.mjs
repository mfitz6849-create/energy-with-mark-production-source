// Owner-authorised research-only import when a signed-in owner opens this CRM page. Safe to pause/retry; never sends.
// No email/contact/consent payload is sent. Uses the original guarded CRM batch importer.
const wrap=document.getElementById("national-staged-import");
const start=document.getElementById("national-staged-start");
const stop=document.getElementById("national-staged-stop");
const status=document.getElementById("national-staged-status");
const summary=document.getElementById("national-staged-summary");
const progress=document.getElementById("national-staged-progress");
const BATCH=25,COUNT=619,RUN=108;
let inProgress=false,stopRequested=false;
function say(message){status.textContent=message;}
async function ownerJSON(path,init={}){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{"accept":"application/json",...(init.headers||{})},...init});
 const ct=response.headers.get("content-type")||"";
 if(response.status===401)throw Error("Your owner sign-in is needed. Open My Business Today and sign in.");
 if(response.redirected||!ct.toLowerCase().includes("application/json"))throw Error("The protected CRM returned an unexpected response. Import progress is not verified.");
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data.ok!==true)throw Error(data.error||"The live research source could not be checked.");
 return data;
}
function showCounts(data){
 if(!data||data.staged_run!==RUN||data.staged_total!==COUNT)throw Error("The staged research readback does not match Run108.");
 summary.textContent=
  data.exact_id_and_name_verified+" of "+data.staged_total+" source IDs and business names are in the live CRM. "+
  data.remaining+" remain unconfirmed. "+
  Number(data.research_only||0)+" research-only; "+
  Number(data.contact_evidence_recorded||0)+" with checked contact research; "+
  Number(data.owner_reviewed_basis_recorded||0)+" with owner-recorded publication evidence; "+
  Number(data.other_basis_recorded||0)+" with other evidence; "+
  Number(data.suppressed||0)+" suppressed. "+
  (data.scheduled_research_intake?"Scheduled job saved "+Number(data.scheduled_research_intake.observed_saved_records||0)+" of these source records; last saved: "+(data.scheduled_research_intake.last_saved_record_at||"not yet recorded")+". ":"") +
  (data.incremental_research_intake?"Newer research saved by the scheduled job: "+
    Number(data.incremental_research_intake.observed_saved_records||0)+
    "; still research-only: "+Number(data.incremental_research_intake.still_research_only||0)+
    "; latest saved: "+(data.incremental_research_intake.last_saved_record_at||"not yet recorded")+". ":"")+
  "None of these counts establishes legal send clearance. "+
  (data.identity_conflicts>0?data.identity_conflicts+" source-identity conflicts need review. ":"")+
  (data.all_staged_records_present?"All source IDs are present, including later enriched records.":"Unconfirmed rows may be missing, held as duplicates, or require identity review.");
}
async function refresh(){
 const d=await ownerJSON("/api/crm/national-research-sync");
 showCounts(d);
 return d;
}
const AUTOKEY="ewm-run108-research-only-sync-attempt-v1";
let pageAutoAttempted=false;
function mayAutoTry(){
 try{if(["running","attempted","paused","failed"].includes(sessionStorage.getItem(AUTOKEY)))return false;}
 catch{}return !pageAutoAttempted;
}
function remember(flag){
 pageAutoAttempted=true;
 try{sessionStorage.setItem(AUTOKEY,flag);}catch{}
}
async function begin({automatic=false,baseline=null}={}){
 if(inProgress)return;
 // Reserve before the first await: manual and automatic entry points cannot overlap.
 inProgress=true;stopRequested=false;start.disabled=true;stop.disabled=false;
 remember("running");
 let examined=0,inserted=0,duplicates=0,held=0,completed=false;
 try{
  baseline=baseline||await refresh();
  if(stopRequested){say("Research sync paused before any batch. No import attempted.");return;}
  if(!baseline||baseline.staged_run!==RUN||baseline.staged_total!==COUNT||
    !Number.isSafeInteger(baseline.exact_id_and_name_verified)||baseline.exact_id_and_name_verified<0||
    baseline.exact_id_and_name_verified>COUNT){
   throw Error("The trusted research source could not be matched to Production. No import attempted.");
  }
  if(baseline.all_staged_records_present){
   completed=true;
   say("The exact reviewed research IDs are already present in the production CRM. No import was needed.");return;
  }
  // Owner-approved autonomous research-only intake; never grants permission or sends mail.
  for(let offset=0;offset<COUNT;offset+=BATCH){
   if(stopRequested)break;
   say("Checking research batch "+(Math.floor(offset/BATCH)+1)+" of "+Math.ceil(COUNT/BATCH)+"…");
   const result=await ownerJSON("/api/crm/acquisition-workspace",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({action:"import_prepared_national_run108_batch",offset})
   });
   if(result.staged_run!==RUN||result.staged_offset!==offset||result.staged_total!==COUNT||result.imported_status!=="research_only"||
      result.contacts_emailed!==0||result.campaigns_activated!==0||
      result.received!==Math.min(BATCH,COUNT-offset)||
      ![result.imported,result.duplicates,result.skipped_invalid].every(n=>Number.isSafeInteger(n)&&n>=0)||
      result.imported+result.duplicates+result.skipped_invalid!==result.received)
    throw Error("The CRM did not confirm the expected research-only batch result. Review the live database before retrying.");
   examined+=Number(result.received||0);
   inserted+=Number(result.imported||0);
   duplicates+=Number(result.duplicates||0);
   held+=Number(result.skipped_invalid||0);
   progress.value=examined;
   say("Checked "+examined+" of 619. New research records: "+inserted+"; existing duplicates: "+duplicates+"; held for review: "+held+". No contact attempted.");
  }
  const live=await refresh();
  completed=true;
  if(stopRequested){
   say("Import stopped after "+examined+" rows. Saved records remain in Production. Resume safely using the same button; repeated IDs are not resent or re-created.");
  }else if(live.all_staged_records_present){
   say("Production CRM confirms all 619 exact reviewed source IDs are present. "+
    "New records in this run: "+inserted+"; duplicates: "+duplicates+". No marketing permission or messages created.");
  }else{
   say("Checked all "+examined+" staged rows, but only "+live.exact_id_and_name_verified+
    " exact IDs are confirmed in Production. "+live.remaining+
    " still need duplicate, source or identity review. Import has NOT been certified complete.");
  }
 }catch(e){
  if(!stopRequested)remember("failed");
  say("Stopped safely at "+examined+" checked rows: "+(e instanceof Error?e.message:"Unknown error")+
   ". Refresh the readback before retrying. No mail or campaign actions were requested.");
  try{await refresh();}catch{}
 }finally{
  if(!stopRequested&&completed)remember("attempted");
  inProgress=false;start.disabled=false;stop.disabled=true;
  if(examined>0)document.dispatchEvent(new CustomEvent("ewm:national-research-imported"));
 }
}
start?.addEventListener("click",()=>void begin());
stop?.addEventListener("click",()=>{stopRequested=true;remember("paused");stop.disabled=true;say("Stopping after this research-only batch. It will stay paused in this browser session until you choose to resume.");});
if(wrap)void refresh().then(baseline=>{
 if(baseline.all_staged_records_present){
  say("All 619 reviewed research source IDs are already recorded in the live CRM. No import needed.");
  return;
 }
 if(mayAutoTry()){
  say("Automatically checking and saving missing reviewed business research. No contact details, marketing permission or emails will be created.");
  void begin({automatic:true,baseline});
 }else{
  say("Research sync has already been attempted or paused in this browser session. Choose 'Resume research sync' to check again.");
 }
}).catch(e=>say(e instanceof Error?e.message:"The current CRM source is unavailable. No research import started."));
