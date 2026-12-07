// Owner-only proposal journey. Existing specialist forms and safeguards remain intact.
const $=id=>document.getElementById(id);
const select=$("proposal-enquiry"),status=$("proposal-job-status"),container=$("proposal-job-content");
const panels=["proposal-upload-stage","proposal-prepare-stage","proposal-email-stage","proposal-sent-stage",
 "proposal-classa-stage","proposal-finished-stage","proposal-uncertain-stage"];
const API="/api/crm/proposal-presentation";
let enquiry="",active=null,records=[],busy=false,requestSeq=0,preparing=new Set(),showRevision=false;
const stage=(id)=>{for(const key of panels)$(key).hidden=key!==id;};
const display=msg=>{status.textContent=msg;};
function setBusy(value){busy=value;for(const button of container.querySelectorAll("button"))button.disabled=value;}
async function call(url,options={}){
 const response=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json",...(options.headers||{})},...options});
 if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
  throw Error("Owner sign-in is required.");
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data.ok===false)throw Error(data.error||"This proposal action could not be confirmed.");
 return data;
}
const escaped=val=>String(val||"").trim();
const melbourneDay=()=>{
 const v=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(p=>[p.type,p.value]));
 return v.year+"-"+v.month+"-"+v.day;
};
async function refresh(){
 const id=select.value,seq=++requestSeq;
 enquiry=id;active=null;records=[];container.hidden=true;showRevision=false;
 if(!/^[a-f0-9-]{36}$/i.test(id)){display("Choose a customer to see the next proposal job.");return;}
 display("Reading this customer's proposal records…");
 try{
  const data=await call(API+"?enquiry="+encodeURIComponent(id));
  if(seq!==requestSeq||select.value!==id)return;
  records=data.records||[];active=records[0]||null;
  container.hidden=false;
  display(data.customer.reference+" · "+data.customer.name+" · "+(records.length?records.length+" saved proposal version(s)":"No proposal uploaded yet")+
   (data.contact_permitted?"":" · Customer contact restrictions are recorded; sending will be blocked until legitimately resolved."));
  draw();
 }catch(err){if(seq===requestSeq)display(err instanceof Error?err.message:"Cannot load proposal records.");}
}
function drawHistory(){
 const box=$("proposal-saved-history");box.replaceChildren();
 if(!records.length){box.textContent="No earlier proposals for this customer.";return;}
 for(const rec of records){
  const item=document.createElement("div");item.className="proposal-history-row";
  const link=document.createElement("a");link.textContent=rec.pdf_filename+" · "+rec.proposal_version;link.href=rec.download_url;
  const tag=document.createElement("span");tag.textContent=rec.stage.replace(/_/g," ");
  const open=document.createElement("button");open.textContent="Open this version";open.type="button";
  open.addEventListener("click",()=>{active=rec;showRevision=false;draw();});
  item.append(link,tag,open);box.append(item);
 }
}
function draw(){
 if(!enquiry)return;
 drawHistory();
 if(showRevision||!active){stage("proposal-upload-stage");return;}
 const p=active;
 if(p.stage==="prepare_email"){
  stage("proposal-prepare-stage");
  if(!busy&&!preparing.has(p.id)){preparing.add(p.id);void prepareEmail(p.id);}
 }else if(p.stage==="review_email"){
  stage("proposal-email-stage");
  $("proposal-email-source").textContent=p.email_generation==="ai_generated"?
   "AI-prepared wording based on the PDF · Please verify all claims against the attachment.":
   "Conservative draft prepared · "+(p.generation_notice||"AI source details could not be independently confirmed. Review carefully.");
  $("proposal-saved-filename").textContent=p.pdf_filename+" · "+p.proposal_version;
  $("proposal-pdf-download").href=p.download_url;
  $("proposal-ai-subject").value=p.email_subject||"";
  $("proposal-ai-body").value=p.email_body||"";
 }else if(p.stage==="customer_discussion"){
  stage("proposal-sent-stage");
  $("proposal-sent-receipt").textContent="Provider accepted: "+(p.provider_message_id||"receipt unavailable")+
   " · This is not proof the customer read or accepted.";
  $("proposal-simple-accept").elements.namedItem("acceptance_date").value=melbourneDay();
 }else if(p.stage==="class_a_check"){
  stage("proposal-classa-stage");
 }else if(p.stage==="class_a_issue"){
  stage("proposal-finished-stage");$("proposal-finished-title").textContent="Class A issue reported";
  $("proposal-finished-message").textContent=p.class_a_note||"Coordinate the reported concern with Class A before booking installation. The case remains on hold.";
 }else if(p.stage==="post_contract_follow_up"){
  stage("proposal-finished-stage");$("proposal-finished-title").textContent="No Class A issue reported";
  $("proposal-finished-message").textContent="Your observation has been recorded. This is not a formal engineering sign-off. Coordinate the real installation booking with Class A when confirmed.";
 }else if(p.stage==="send_uncertain"){
  stage("proposal-uncertain-stage");
 }else stage("proposal-prepare-stage");
}
async function prepareEmail(id){
 if(busy)return;
 setBusy(true);display("Your PDF is saved. Preparing the customer email from its contents…");
 try{
  const result=await call(API,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"prepare",id})});
  if(select.value!==enquiry)return;
  display(result.mode==="ai_generated"?"AI draft prepared. Please check the PDF and the email before sending.":
   "PDF saved. A conservative draft was prepared because a source-supported AI summary was unavailable.");
  await loadCurrent();
 }catch(err){
  display((err instanceof Error?err.message:"AI preparation unavailable.")+" Your PDF is still saved. You can retry without uploading it again.");
  preparing.delete(id);
 }finally{setBusy(false);}
}
async function loadCurrent(){
 const id=enquiry,seq=++requestSeq;
 const data=await call(API+"?enquiry="+encodeURIComponent(id));
 if(seq!==requestSeq||select.value!==id)return;
 records=data.records||[];active=records.find(x=>x.id===active?.id)||records[0]||null;
 showRevision=false;container.hidden=false;draw();
}
$("proposal-simple-upload").addEventListener("submit",async event=>{
 event.preventDefault();if(busy||!enquiry)return;
 const form=event.currentTarget,file=form.elements.namedItem("pdf").files?.[0];
 if(!file||file.size>8_000_000){display("Choose the completed OpenSolar PDF (maximum 8 MB).");return;}
 const body=new FormData(form);body.set("action","upload");body.set("enquiry_id",enquiry);
 setBusy(true);display("Saving this PDF privately to the selected customer record…");
 try{
  const result=await call(API,{method:"POST",body});
  display(result.duplicate?"This exact PDF is already saved. Opening it…":"Proposal saved to this customer. Preparing the email…");
  form.reset();
  active={id:result.id,stage:"prepare_email"};
  showRevision=false;
  await loadCurrent();
 }catch(err){display(err instanceof Error?err.message:"PDF was not saved.");}
 finally{setBusy(false);if(active?.stage==="prepare_email")draw();}
});
$("proposal-prepare-retry").addEventListener("click",()=>{
 if(!active||busy)return;preparing.delete(active.id);preparing.add(active.id);void prepareEmail(active.id);
});
$("proposal-simple-email").addEventListener("submit",async event=>{
 event.preventDefault();if(busy||!active)return;
 const id=active.id,subject=escaped($("proposal-ai-subject").value),body=escaped($("proposal-ai-body").value);
 if(!subject||!body.includes(active.customer_proposal_url)){display("Keep the actual OpenSolar viewing link in the email before approval.");return;}
 setBusy(true);display("Recording your one approval and sending this exact email with the saved PDF…");
 try{
  await call(API,{method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({action:"save_email",id,subject,body})});
  const sent=await call("/api/crm/proposal-presentation-send",{method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({action:"approve_and_send",id,approved:true})});
  display(sent.already_sent?"The provider had already accepted this exact proposal. Nothing was sent twice.":
   "Lark accepted your approved email and PDF. No second approval is needed. Inbox delivery is not yet verified.");
  await loadCurrent();
 }catch(err){
  display(err instanceof Error?err.message:"The delivery was not confirmed.");
  // Always reload the guarded state before allowing another owner action.
  await loadCurrent().catch(()=>{});
 }finally{setBusy(false);}
});
$("proposal-simple-accept").addEventListener("submit",async event=>{
 event.preventDefault();if(busy||!active)return;
 const inputs=Object.fromEntries(new FormData(event.currentTarget));
 setBusy(true);display("Checking and recording the actual signed OpenSolar contract reference…");
 try{await call(API,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"accept",id:active.id,...inputs})});
  display("Customer acceptance recorded. The next step is the Class A post-contract check.");await loadCurrent();
 }catch(err){display(err instanceof Error?err.message:"Acceptance not saved.");}
 finally{setBusy(false);}
});
$("proposal-classa-no-issue").addEventListener("click",async()=>{
 if(busy||!active)return;
 setBusy(true);display("Recording your observation: no Class A issue reported after customer acceptance…");
 try{await call(API,{method:"POST",headers:{"content-type":"application/json"},
  body:JSON.stringify({action:"class_a_status",id:active.id,status:"no_issue_reported"})});
  display("Recorded. This does not claim a formal engineering sign-off or installation booking.");await loadCurrent();
 }catch(err){display(err instanceof Error?err.message:"Class A status not saved.");}
 finally{setBusy(false);}
});
$("proposal-classa-issue-form").addEventListener("submit",async event=>{
 event.preventDefault();if(busy||!active)return;
 const note=escaped(event.currentTarget.elements.namedItem("note").value);
 setBusy(true);display("Recording the issue you were advised of…");
 try{await call(API,{method:"POST",headers:{"content-type":"application/json"},
  body:JSON.stringify({action:"class_a_status",id:active.id,status:"issue_reported",note})});
  display("Class A issue recorded for follow-up. No installation approval is assumed.");await loadCurrent();
 }catch(err){display(err instanceof Error?err.message:"Class A issue not saved.");}
 finally{setBusy(false);}
});
$("proposal-upload-revision").addEventListener("click",()=>{showRevision=true;stage("proposal-upload-stage");$("proposal-sales-job").scrollIntoView({block:"start"});});
select.addEventListener("change",()=>void refresh());
document.addEventListener("ewm:proposal-enquiry-selected",()=>void refresh());
if(select.value)void refresh();
