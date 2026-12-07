import {reconcileNationalResearch} from "./national-research-bridge.mjs?v=20261030-run108sync";
import {parseResearchCsv} from "./research-csv-import.mjs";
const statusNode=document.querySelector("#acquisition-status"),prospectList=document.querySelector("#prospect-list"),campaignList=document.querySelector("#campaign-list"),reengagementList=document.querySelector("#reengagement-list"),reengagementCoverage=document.querySelector("#reengagement-coverage"),draftList=document.querySelector("#draft-list"),metricsNode=document.querySelector("#acq-metrics"),freshnessNode=document.querySelector("#acq-freshness"),capabilityNode=document.querySelector("#acq-capability");
let workspaceData=null;
const states={ACT:"Australian Capital Territory",NSW:"New South Wales",NT:"Northern Territory",QLD:"Queensland",SA:"South Australia",TAS:"Tasmania",VIC:"Victoria",WA:"Western Australia"};
const text=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=String(value??"");if(cls)n.className=cls;return n;};
async function post(body){const r=await fetch("/api/crm/acquisition-workspace",{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify(body)}),data=await r.json();if(!r.ok)throw new Error(data.error||"The update could not be saved.");return data;}
function card(title,detail,state){const a=document.createElement("article");a.className="acquisition-card";a.append(text("strong",title),text("p",detail),text("span",state,"acquisition-state"));return a;}
function render(d){
 freshnessNode.textContent="Observed "+new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"}).format(new Date(d.observed_at))+" Melbourne time.";
 metricsNode.replaceChildren();const ev=new Map((d.event_metrics||[]).map(x=>[x.event_type+":"+x.evidence_class,Number(x.total)]));
 for(const [label,value] of [["Research records in CRM",Number(d.prospect_totals?.total||0)],["Research records missing contact basis",Number(d.prospect_totals?.needs_permission||0)],["Business emails recorded (not send-cleared)",Number(d.prospect_totals?.with_business_email||0)],["Campaigns",(d.campaigns||[]).length],["Visitor-attributed enquiries",(d.campaigns||[]).reduce((sum,c)=>sum+Number(c.visitor_attributed_enquiry_count||0),0)],["Owner-reported send entries",ev.get("message_sent:owner_reported")||0],["Provider-confirmed sends",ev.get("message_sent:provider_confirmed")||0],["Provider-confirmed deliveries",ev.get("delivery_confirmed:provider_confirmed")||0],["Customer-confirmed replies",ev.get("reply_received:customer_confirmed")||0],["Owner-reported consultations",ev.get("consultation_booked:owner_reported")||0],["Owner-reported assessments",ev.get("assessment_requested:owner_reported")||0],["Owner-reported proposals",ev.get("proposal_issued:owner_reported")||0],["Owner-reported wins",ev.get("customer_won:owner_reported")||0],["Recorded unsubscribes",ev.get("unsubscribed:owner_reported")||0]]){const m=document.createElement("div");m.className="today-metric";m.append(text("strong",Number(value).toLocaleString("en-AU")),text("span",label));metricsNode.append(m);}
 capabilityNode.textContent=d.send_capability?.reason||"No provider send result is recorded.";
 campaignList.replaceChildren();for(const c of d.campaigns||[]){const item=card(c.name,c.audience+" · "+c.channel+" · "+c.prospect_count+" linked prospects · "+Number(c.visitor_attributed_enquiry_count||0)+" visitor-attributed enquiries",c.status);if(c.channel==="email"&&c.status!=="complete"){const action=document.createElement("div"),button=text("button",c.status==="active"?"Pause automatic sending":"Activate email campaign");button.type="button";button.disabled=c.status!=="active"&&!d.send_capability?.enabled;button.title=c.status==="active"?"Pause future campaign sends":"Mark the campaign active; Worker sending must be separately enabled and verified";button.addEventListener("click",async()=>{const next=c.status==="active"?"paused":"active";if(next==="active"&&!window.confirm("Activate this campaign? If the separate Production Worker acquisition switch is enabled, eligible drafts could be sent automatically from mark@energywithmark.com.au during Melbourne business hours (up to 10 in any rolling 24 hours), after permission and suppression checks. This CRM cannot verify that Worker switch."))return;try{await post({action:"set_campaign_status",campaign_id:c.id,status:next});statusNode.textContent=next==="active"?"Campaign marked active. Eligible drafts may send only if the separate Production Worker switch is enabled; its state is not verified on this page.":"Campaign paused; no further campaign messages will be sent.";await load();}catch(e){statusNode.textContent=e instanceof Error?e.message:"Campaign status could not be changed.";}});action.className="acquisition-controls";action.append(button);item.append(action);}campaignList.append(item);}
 prospectList.replaceChildren();for(const p of d.prospects||[]){const when=p.source_checked_at?new Intl.DateTimeFormat("en-AU",{dateStyle:"medium"}).format(new Date(p.source_checked_at)):"date unavailable";const basis=p.contact_basis==="none"?"No contact basis recorded":"Basis: "+p.contact_basis+" · evidence: "+(p.contact_evidence||"missing")+(p.contact_basis==="verified_business_relevance"?" · address source: "+(p.contact_address_source_url||"missing")+" · expectation: "+(p.contact_expectation_evidence||"missing"):"");const detail=[p.sector,states[p.state]||p.state,p.verified_facts,"Hypothesis: "+(p.hypotheses||"none recorded"),"Source checked "+when+" · "+p.source_url,basis,p.crm_person_id?"Matched to existing CRM contact":"No existing CRM person match"].filter(Boolean).join(" · ");const item=card(p.organization_name,detail,p.status+(p.contact_suppressed?" · suppressed":""));if(/^[0-9a-f-]{36}$/i.test(p.id)){item.dataset.prospectId=p.id;item.id="prospect-"+p.id;}const controls=document.createElement("div"),select=document.createElement("select"),label=document.createElement("label"),button=text("button","Prepare unsent draft for approval");label.append(document.createTextNode("Campaign "),select);select.append(new Option("Choose a campaign…",""));for(const c of d.campaigns||[])if(c.channel==="email")select.append(new Option(c.name,c.id));button.type="button";button.disabled=!p.contact_email||Number(p.contact_suppressed)===1;button.addEventListener("click",async()=>{try{await post({action:"prepare_draft",prospect_id:p.id,campaign_id:select.value});statusNode.textContent="Personal email prepared and held for review. It uses the five questions and a short verified research fact. Check the message before approval. Nothing was sent.";await load();}catch(e){statusNode.textContent=e instanceof Error?e.message:"Draft could not be prepared.";}});controls.className="acquisition-controls";controls.append(label,button);item.append(controls);if(p.source_type==="customer_reengagement"){const follow=document.createElement("form"),why=document.createElement("input"),due=document.createElement("input"),schedule=text("button","Schedule contextual follow-up");follow.className="acquisition-controls";why.placeholder="Why is this follow-up useful now?";why.maxLength=400;why.minLength=20;why.required=true;due.type="datetime-local";due.required=true;schedule.type="submit";follow.append(why,due,schedule);follow.addEventListener("submit",async e=>{e.preventDefault();if(!select.value){statusNode.textContent="Choose the active email campaign first.";return;}try{const data=await post({action:"schedule_reengagement_followup",prospect_id:p.id,campaign_id:select.value,reason:why.value,send_after:new Date(due.value).toISOString()});statusNode.textContent="Contextual follow-up "+data.follow_up_number+" scheduled; it will send only if all current safeguards still pass.";follow.reset();await load();}catch(err){statusNode.textContent=err instanceof Error?err.message:"Follow-up could not be scheduled.";}});item.append(follow);}const outcome=document.createElement("form"),eventSelect=document.createElement("select"),evidence=document.createElement("input"),save=text("button","Log owner-reported outcome");outcome.className="acquisition-controls";eventSelect.setAttribute("aria-label","Owner-reported outcome");eventSelect.append(new Option("Log an owner-reported outcome…",""));for(const [value,labelText] of [["message_sent","Message genuinely sent"],["delivery_confirmed","Delivery confirmed"],["reply_received","Customer replied"],["declined","Declined"],["consultation_booked","Consultation booked"],["assessment_requested","Assessment requested"],["proposal_issued","Proposal issued"],["customer_won","Customer won"],["bounce","Bounced"],["provider_blocked","Provider blocked"],["partner_introduction","Partner introduction"]])eventSelect.append(new Option(labelText,value));evidence.placeholder="Reference (not independently verified)";evidence.maxLength=240;evidence.required=true;save.type="submit";outcome.append(eventSelect,evidence,save);outcome.addEventListener("submit",async e=>{e.preventDefault();try{await post({action:"record_outcome",prospect_id:p.id,event_type:eventSelect.value,source_reference:evidence.value});statusNode.textContent="Owner-reported update recorded; no provider or customer receipt was verified.";await load();}catch(err){statusNode.textContent=err instanceof Error?err.message:"Outcome could not be recorded.";}});item.append(outcome);prospectList.append(item);}
 draftList.replaceChildren();
 for(const x of d.drafts||[]){
  let snapshot={};
  try{snapshot=JSON.parse(x.eligibility_snapshot_json||"{}");}catch{}
  const pendingApproval=x.status==="held"&&snapshot.owner_approval_pending===true&&!x.delivery_status&&Number(x.follow_up_number||0)===0;
  const heldLegacyFollowup=x.status==="held"&&snapshot.legacy_reapproval_required===true&&Number(x.follow_up_number||0)>0;
  const state=x.delivery_status==="sent"?"Lark confirmed sent":
   x.delivery_status==="uncertain"?"Send outcome uncertain — do not retry blindly":
   x.delivery_status==="held"?"Held after provider/eligibility check":
   pendingApproval?"Held — owner message approval required":
   heldLegacyFollowup?"Older follow-up held — requires separate contextual review":
   x.status==="held"?"Held for eligibility or review":
   x.status==="review_ready"?"Approved for release — not evidence of send":
   x.status==="cancelled"?"Cancelled":"Not sent";
  const item=card(x.subject,x.organization_name+" · "+x.campaign_name+" · "+state,state);
  const details=document.createElement("details");
  details.append(text("summary","Read exact message"),text("pre",x.body));
  if(snapshot.personalisation_quality?.standard==="ewm-five-questions-v1")details.append(text("p","Short personal email · answers who, what, why, when and how · "+Number(snapshot.personalisation_quality.main_message_word_count||0)+" main-message words. The saved fact still needs checking before release.","crm-meta"));
  item.append(details);
  if(pendingApproval){
   const action=document.createElement("div");
   action.className="acquisition-controls";
   const approve=text("button","Approve this exact message for possible sending");
   approve.type="button";
   approve.disabled=x.campaign_status!=="active";
   if(approve.disabled)approve.title="Keep this draft held until its email campaign is active.";
   approve.addEventListener("click",async()=>{
    if(!window.confirm("Release the reviewed message for "+x.organization_name+" in campaign "+x.campaign_name+"? The exact message shown here may be sent automatically from Energy With Mark by an enabled Production Worker. This action does not itself prove delivery. Only approve after checking the recipient, message, source and unsubscribe."))return;
    approve.disabled=true;
    try{
     const result=await post({action:"approve_prepared_draft",draft_id:x.id,expected_body_sha256:x.body_sha256,owner_acknowledges_possible_automatic_send:true});
     if(result.status!=="review_ready"||result.mail_sent!==false||result.approved_by_owner!==true)throw Error("Draft approval was not confirmed by the CRM.");
     statusNode.textContent="Individual message released with owner approval. No send is confirmed. Check Lark/provider evidence before recording a contact attempt.";
     await load();
    }catch(e){statusNode.textContent=e instanceof Error?e.message:"Message approval was not saved.";approve.disabled=x.campaign_status!=="active";}
   });
   action.append(approve);
   if(x.campaign_status!=="active")action.append(text("p","This campaign is not active. The draft remains held; activating a campaign alone will not approve this draft."));
   item.append(action);
  }
  draftList.append(item);
 }
 if(!(d.drafts||[]).length)draftList.append(text("p","No campaign drafts have been prepared.","crm-empty"));
 reengagementList.replaceChildren();
 for (const p of d.reengagement_candidates || []) {
  const reason = String(p.eligibility_reason || "Eligibility could not be confirmed.");
  const eligible = p.eligible_for_reengagement === true && p.record_type === "enquiry" && Boolean(p.enquiry_id);
  const item = card(p.name, p.interest + " · prior " + p.record_type + " · " + reason, eligible ? "Eligible for owner review" : "Held · " + reason);
  if (eligible) {
   const btn = text("button", "Add to re-engagement review");
   btn.type = "button";
   btn.addEventListener("click", async () => {
    try {
     await post({action:"create_reengagement", enquiry_id:p.enquiry_id});
     statusNode.textContent = "Prior relationship added for contextual review.";
     await load();
    } catch (e) {
     statusNode.textContent = e instanceof Error ? e.message : "Re-engagement record could not be added.";
    }
   });
   item.append(btn);
  }
  reengagementList.append(item);
 }
 if (!(d.reengagement_candidates || []).length) reengagementList.append(text("p", "No relationship history is available.", "crm-empty"));
 reengagementCoverage.textContent = Number(d.reengagement_history_total || 0).toLocaleString("en-AU") + " relationship records in history; " + Number(d.reengagement_candidate_total || 0).toLocaleString("en-AU") + " eligible for review. Showing " + (d.reengagement_candidates || []).length + " oldest-first. Every held record shows its reason."

 if (d.reengagement_next_cursor) {
  const more = text("button", "Load next 100 relationship records");
  more.type = "button";
  more.addEventListener("click", async () => {
   more.disabled = true;
   try {
    await load(d.reengagement_next_cursor, true);
   } catch (e) {
    statusNode.textContent = e instanceof Error ? e.message : "Older re-engagement records are unavailable.";
    more.disabled = false;
   }
  });
  reengagementList.append(more);
 }
 const eligibleOnPage = (d.reengagement_candidates || []).filter(p => p.eligible_for_reengagement === true && p.record_type === "enquiry" && Boolean(p.enquiry_id)).length;
 statusNode.textContent = "Loaded " + (d.prospects || []).length + " recent research records of " + Number(d.prospect_totals?.total||0).toLocaleString("en-AU") + " total, " + (d.campaigns || []).length + " campaigns and " + (d.reengagement_candidates || []).length + " relationship records; " + eligibleOnPage + " are eligible for review.";
 document.dispatchEvent(new CustomEvent("ewm:acquisition-loaded"));
}
async function load(cursor=null,append=false){try{const r=await fetch("/api/crm/acquisition-workspace",{headers:{accept:"application/json"},cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Acquisition records are unavailable.");const page=await post({action:"list_reengagement",cursor:append?cursor:null});d.reengagement_candidates=append?[...(workspaceData?.reengagement_candidates||[]),...(page.reengagement_candidates||[])]:page.reengagement_candidates||[];d.reengagement_next_cursor=page.reengagement_next_cursor;d.reengagement_candidate_total=page.reengagement_candidate_total;d.reengagement_history_total=page.reengagement_history_total;workspaceData=d;render(d);}catch(e){statusNode.textContent=e instanceof Error?e.message:"Acquisition records are unavailable.";if(append)throw e;}}
document.querySelector("#prospect-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget;try{await post({action:"record_prospect",prospect:Object.fromEntries(new FormData(f))});f.reset();statusNode.textContent="Research record saved; existing customer notes were not replaced.";await load();}catch(err){statusNode.textContent=err instanceof Error?err.message:"Prospect could not be saved."; }});
document.querySelector("#campaign-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget;try{await post({action:"create_campaign",...Object.fromEntries(new FormData(f))});f.reset();statusNode.textContent="Campaign saved as draft. No message was sent.";await load();}catch(err){statusNode.textContent=err instanceof Error?err.message:"Campaign could not be saved."; }});
load();
const csvFile=document.querySelector("#research-csv-file");
const csvReview=document.querySelector("#research-csv-review");
const csvImport=document.querySelector("#research-csv-import");
const csvStatus=document.querySelector("#research-csv-status");
const csvIssues=document.querySelector("#research-csv-issues");
let reviewedResearchRows=null;
function showCsvIssues(issues){
 csvIssues.replaceChildren();
 for(const item of issues.slice(0,20))csvIssues.append(text("li",item));
 if(issues.length>20)csvIssues.append(text("li","And "+(issues.length-20)+" further issues. Correct the source file and review it again."));
}
csvFile?.addEventListener("change",()=>{
 reviewedResearchRows=null;csvImport.disabled=true;
 csvStatus.textContent="CSV selection changed. Review the new file before importing.";
 csvIssues.replaceChildren();
});
csvReview?.addEventListener("click",async()=>{
 csvReview.disabled=true;csvImport.disabled=true;reviewedResearchRows=null;csvIssues.replaceChildren();
 try{
  const file=csvFile.files?.[0];
  if(!file||file.size>5000000)throw Error("Select a CSV no larger than 5 MB.");
  const rows=parseResearchCsv(await file.text());
  for(const row of rows){
   if(!["none","verified_business_relevance"].includes(row.contact_basis))throw Error("Bulk research permits only an unverified basis or evidence-backed public business relevance. Record direct permissions individually.");
   if(row.source_type!=="public_business_source")throw Error("Bulk import is for public business sources only. Other source types need individual review.");
  }
  reviewedResearchRows=rows;
  csvStatus.textContent=rows.length.toLocaleString("en-AU")+" records parsed. Review the source facts and dates. Importing creates research records only; no emails or campaigns.";
  csvImport.disabled=false;
 }catch(error){showCsvIssues([error instanceof Error?error.message:"The CSV could not be reviewed."]);csvStatus.textContent="No records imported.";}
 finally{csvReview.disabled=false;}
});
csvImport?.addEventListener("click",async()=>{
 const rows=reviewedResearchRows;
 if(!rows?.length)return;
 if(!confirm("Import "+rows.length+" reviewed research records into the existing CRM? Missing permission stays unverified. No email or campaign will be started."))return;
 csvImport.disabled=true;csvReview.disabled=true;
 let imported=0,duplicates=0,invalid=0,completed=0;
 const issues=[];
 try{
  for(let offset=0;offset<rows.length;offset+=25){
   const data=await post({action:"import_research_batch",rows:rows.slice(offset,offset+25)});
   imported+=Number(data.imported||0);duplicates+=Number(data.duplicates||0);invalid+=Number(data.skipped_invalid||0);
   for(const issue of data.issues||[])issues.push("CSV record "+(offset+Number(issue.index)+2)+": "+issue.reason);
   completed+=Number(data.received||0);
   csvStatus.textContent="Reviewed "+completed+" of "+rows.length+": "+imported+" saved, "+duplicates+" duplicates, "+invalid+" needing source/evidence correction. No sends.";
  }
  showCsvIssues(issues);
  reviewedResearchRows=null;
  csvStatus.textContent="Import finished: "+imported+" saved, "+duplicates+" duplicates, "+invalid+" not imported (see issues). No customer enquiries, campaigns or emails were created.";
  await load();
 }catch(error){
  showCsvIssues([...issues,error instanceof Error?error.message:"Import interrupted."]);
  csvStatus.textContent="Import stopped after "+completed+" rows: "+imported+" saved, "+duplicates+" duplicates, "+invalid+" invalid. Previously saved records remain; reimporting safely checks for duplicates.";
 }finally{csvReview.disabled=false;csvImport.disabled=!reviewedResearchRows;}
});

const nationalMaster=document.querySelector("#national-master"),nationalEvidence=document.querySelector("#national-evidence");
const nationalReview=document.querySelector("#national-review"),nationalImport=document.querySelector("#national-import");
const nationalSummary=document.querySelector("#national-summary"),nationalHolds=document.querySelector("#national-holds");
let matchedNational=null;
function renderNationalHolds(issues){
 nationalHolds.replaceChildren();
 for(const issue of issues.slice(0,30))nationalHolds.append(text("li",issue.reference+": "+issue.reason));
 if(issues.length>30)nationalHolds.append(text("li","Further held records remain in the original source ledgers."));
}
for(const field of [nationalMaster,nationalEvidence])field?.addEventListener("change",()=>{
 matchedNational=null;nationalImport.disabled=true;nationalHolds.replaceChildren();
 nationalSummary.textContent="Source file changed; reconcile again before importing.";
});
nationalReview?.addEventListener("click",async()=>{
 nationalReview.disabled=true;nationalImport.disabled=true;matchedNational=null;
 try{
  const a=nationalMaster.files?.[0],b=nationalEvidence.files?.[0];
  if(!a||!b||a.size>6000000||b.size>6000000)throw Error("Choose both national CSV files, each smaller than 6 MB.");
  const result=reconcileNationalResearch(await a.text(),await b.text());
  matchedNational=result.rows;renderNationalHolds(result.issues);
  nationalSummary.textContent=result.summary.master_rows+" original research rows scanned; "+result.summary.matched+" have matched dated evidence; "+result.summary.held+" held. Contact emails imported: 0. Send-cleared: 0. No records changed.";
  nationalImport.disabled=!matchedNational.length;
 }catch(e){nationalSummary.textContent=e instanceof Error?e.message:"Could not match national evidence.";nationalHolds.replaceChildren();}
 finally{nationalReview.disabled=false;}
});
nationalImport?.addEventListener("click",async()=>{
 if(!matchedNational?.length)return;
 const rows=matchedNational;
 if(!window.confirm("Import "+rows.length+" researched organisations with dated source evidence? No email addresses, contact permissions, customer enquiries or outreach will be created."))return;
 nationalImport.disabled=true;nationalReview.disabled=true;
 let imported=0,duplicates=0,invalid=0,completed=0;
 const holds=[];
 try{
  for(let offset=0;offset<rows.length;offset+=25){
   const data=await post({action:"import_research_batch",rows:rows.slice(offset,offset+25)});
   imported+=Number(data.imported||0);duplicates+=Number(data.duplicates||0);
   invalid+=Number(data.skipped_invalid||0);completed+=Number(data.received||0);
   for(const issue of data.issues||[])holds.push({reference:"Matched row "+(offset+Number(issue.index)+1),reason:issue.reason});
   nationalSummary.textContent="Checked "+completed+" of "+rows.length+": "+imported+" saved, "+duplicates+" duplicates, "+invalid+" held. No email sent.";
  }
  renderNationalHolds(holds);
  nationalSummary.textContent="Research import complete: "+imported+" saved, "+duplicates+" duplicates, "+invalid+" still held. Original Library files unchanged. No customer or email created.";
  matchedNational=null;await load();
 }catch(e){
  holds.push({reference:"Import interrupted",reason:e instanceof Error?e.message:"Unspecified error"});
  renderNationalHolds(holds);
  nationalSummary.textContent="Stopped after "+completed+" rows with "+imported+" saved. Retry safely; saved organisations are deduplicated.";
 }finally{nationalReview.disabled=false;nationalImport.disabled=!matchedNational;}
});

document.addEventListener("ewm:research-contact-reviewed",()=>void load());
document.addEventListener("ewm:contact-basis-reviewed",()=>void load());
document.addEventListener("ewm:acquisition-audit-changed",()=>void load());
