// Explicit signed-owner control for the one remaining additive index migration.
// Page load performs read-only GETs only. A click can submit exactly one approved batch.
const API="/api/crm/production-migrations";
const CONFIRM="APPLY APPROVED PRODUCTION MIGRATION";
const EXPECTED_APPLIED=28;
const EXPECTED_COUNT=29;
const NEXT_MIGRATION="0029_acquisition_inbox_reply_indexes.sql";
const checkbox=document.querySelector("#production-upgrade-understood");
const phrase=document.querySelector("#production-upgrade-confirmation");
const start=document.querySelector("#production-upgrade-start");
const current=document.querySelector("#production-upgrade-current");
const progress=document.querySelector("#production-upgrade-progress");
let running=false;
let state=null;
function isExpectedNext(value){
 return value?.ready===true&&value.completed===false&&
  value.applied===EXPECTED_APPLIED&&value.next===NEXT_MIGRATION;
}
function enableButton(){
 start.disabled=running||checkbox?.checked!==true||
  phrase?.value?.trim()!==CONFIRM||!isExpectedNext(state);
}
async function readState(){
 const response=await fetch(API,{method:"GET",credentials:"same-origin",
  cache:"no-store",headers:{"accept":"application/json"}});
 const json=await response.json().catch(()=>({}));
 if(!response.ok||typeof json.status?.ready!=="boolean")
  throw Error("The owner release route is unavailable. No update was submitted.");
 return json.status;
}
async function check(){
 try{
  state=await readState();
  if(state.completed===true&&state.applied===EXPECTED_COUNT){
   current.textContent="All 29 approved migration names are recorded. Check the post-migration integrity report.";
  }else if(isExpectedNext(state)){
   current.textContent="28 of 29 migrations recorded. The only pending update is 0029, which adds two indexes for inbound email replies.";
  }else{
   current.textContent="Observed "+String(state.applied)+" migration records. This page only permits 0029 when the exact 28-migration history is present; no update is enabled.";
  }
 }catch(error){
  state=null;
  current.textContent=error instanceof Error?error.message:"Database status unavailable.";
 }finally{enableButton();}
}
checkbox?.addEventListener("change",enableButton);
phrase?.addEventListener("input",enableButton);
start?.addEventListener("click",async()=>{
 if(running||checkbox?.checked!==true||phrase?.value?.trim()!==CONFIRM||!isExpectedNext(state))return;
 running=true;enableButton();
 progress.textContent="Rechecking the live Production migration history and recovery conditions…";
 try{
  state=await readState();
  if(!isExpectedNext(state))throw Error("Production history changed. No migration was submitted.");
  progress.textContent="Submitting only migration 0029. The server rechecks index definitions and the D1 recovery bookmark, then commits the indexes and ledger entry atomically.";
  const response=await fetch(API,{
   method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{"content-type":"application/json","accept":"application/json"},
   body:JSON.stringify({confirmation:CONFIRM,expectedApplied:EXPECTED_APPLIED,migration:NEXT_MIGRATION})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.applied_migration!==NEXT_MIGRATION||result.applied_count!==EXPECTED_COUNT)
   throw Error(result.error||"Migration 0029 was not confirmed. Stop and inspect the owner release report; no retry was attempted.");
  state=await readState();
  if(state.applied!==EXPECTED_COUNT||state.completed!==true||state.next!==null)
   throw Error("The database did not confirm the expected 29-migration history. Stop and reconcile before retrying.");
  current.textContent="29 of 29 migrations recorded; 0029 is the latest.";
  progress.textContent="Migration 0029 applied. Refreshing the read-only post-migration integrity report. The business system is not certified operational by this database change.";
  document.querySelector("#production-release-refresh")?.click();
 }catch(error){
  progress.textContent=error instanceof Error?error.message:"Migration stopped. No automatic retries.";
  await check();
 }finally{
  running=false;
  if(checkbox)checkbox.checked=false;
  if(phrase)phrase.value="";
  enableButton();
 }
});
void check();
