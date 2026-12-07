import {classifyMail} from "./mail-priority-policy.mjs";
// Mail-first owner CRM. All provider requests are owner-authenticated; this UI never sends automatically.
const $=id=>document.getElementById(id);
const list=$("mail-message-list"),status=$("mail-list-status"),more=$("mail-more");
const reader=$("mail-reader"),editor=$("mail-editor"),search=$("mail-search"),searchLabel=document.querySelector(".mail-search-label");
const folderNames={priority:"Priority Inbox",inbox:"All Inbox",other:"Other Mail",internal:"System Reports",sent:"Sent",drafts:"Drafts"};
const descriptions={
 priority:"Customer requests and urgent business issues, excluding routine reports and platform mail",
 inbox:"All incoming email, including normal correspondence and newsletters",
 other:"Newsletters, promotions and routine platform notifications (nothing deleted)",
 internal:"Automated EWM campaign research, outreach previews and internal production reports",
 sent:"All messages available in Lark Sent, not just CRM-linked customer emails",
 drafts:"Lark drafts. Existing drafts can be edited in Lark Mail"
};
const state={view:"priority",folder:"INBOX",items:[],next:null,hasMore:false,partial:false,seq:0,selected:null,source:null,composeMode:"new",busy:false,loading:false};
const api="/api/crm/communications/";
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined&&text!==null)x.textContent=String(text);if(cls)x.className=cls;return x;};
async function readJson(url,options={}){
 const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json",...(options.headers||{})},...options});
 if(r.redirected||!r.headers.get("content-type")?.toLowerCase().includes("application/json"))throw Error("Owner sign-in required. Open the CRM from your authenticated browser.");
 const b=await r.json().catch(()=>({}));
 if(!r.ok||b.ok===false){const code=typeof b.diagnostic==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(b.diagnostic)?" (diagnostic: "+b.diagnostic+")":"";throw Error(String(b.error||"The mailbox could not complete this request.")+code);}
 return b;
}
const when=x=>{
 if(!x)return "Date unavailable";
 const n=new Date(x);
 return Number.isFinite(n.getTime())?n.toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short",timeZone:"Australia/Melbourne"}):"Date unavailable";
};
function updateNav(){
 for(const button of document.querySelectorAll("[data-mail-view]")){
  if(button.dataset.mailView===state.view)button.setAttribute("aria-current","page");
  else button.removeAttribute("aria-current");
 }
 $("mail-view-title").textContent=folderNames[state.view];
 $("mail-view-desc").textContent=descriptions[state.view];
 $("mail-priority-count").textContent=state.folder==="INBOX"?"":"";
}
const folderFor=view=>view==="sent"?"SENT":view==="drafts"?"DRAFTS":"INBOX";
function showList(){
 reader.hidden=true;editor.hidden=true;list.hidden=false;
 search.hidden=false;searchLabel.hidden=false;
 more.hidden=!state.hasMore;
 $("mail-list-status").hidden=false;
 renderList();
}
function filtered(){
 const q=search.value.trim().toLowerCase();
 return state.items.filter(item=>{
  if(state.view==="priority"&&item.priority!=="important")return false;
  if(state.view==="other"&&(item.priority!=="other"||item.mail_category==="internal"))return false;
  if(state.view==="internal"&&item.mail_category!=="internal")return false;
  if(!q)return true;
  return [item.from_name,item.from_email,item.subject,item.preview,...(item.to||[])].some(x=>String(x||"").toLowerCase().includes(q));
 });
}
function renderList(){
 if(!list||list.hidden)return;
 list.replaceChildren();
 const rawRows=filtered();
 // Gmail-style conversation grouping only when Lark provides an exact thread ID.
 // Never merge unrelated messages by sender or subject.
 const groups=new Map();
 for(const item of rawRows){
  const key=item.thread_id?"thread:"+item.thread_id:"message:"+item.id;
  if(!groups.has(key))groups.set(key,{...item,thread_count:1});
  else groups.get(key).thread_count++;
 }
 const rows=[...groups.values()];
 const countPriority=state.items.filter(i=>i.priority==="important").length;
 $("mail-priority-count").textContent=state.folder==="INBOX"&&countPriority?"("+countPriority+" checked)":"";
 status.textContent=state.loading?"Reading live Lark mail…":
  rows.length+" conversation"+(rows.length===1?"":"s")+" from "+state.items.length+" loaded messages"+
  " · "+(state.hasMore?"Older pages still available":"All currently available pages checked")+
  (state.view==="priority"?" · Important is suggested, not verified as needing a reply":"")+(state.partial?" · Additional pages could not be checked":"");
 if(!rows.length){
  const p=el("p",state.loading?"Reading messages…":
   state.items.length?"No messages match this view. Check All Inbox or adjust your search.":"No messages were found in this Lark page. This is not proof the entire mailbox is empty.","mail-muted");
  list.append(p);return;
 }
 for(const item of rows){
  const row=el("button",null,"mail-message-row");row.type="button";
  const sender=el("span",item.folder==="SENT"?item.to?.join(", ")||"Recipient unavailable":
   item.from_name||item.from_email||"Unknown sender","mail-sender");
  const body=el("span",null,"mail-preview-cell");
  body.append(el("span",(item.subject||"(No subject)")+(item.thread_count>1?" ("+item.thread_count+" in thread)":""),"mail-subject"),el("span",item.preview||"Open message to read","mail-snippet"));
  const date=el("span",when(item.received_at),"mail-date");
  if(item.priority==="important"&&state.folder==="INBOX")sender.append(el("span","  ●","mail-priority-flag"));
  row.append(sender,body,date);
  row.addEventListener("click",()=>void openMessage(item));
  list.append(row);
 }
}
async function loadMail({append=false}={}){
 const folder=state.folder,seq=++state.seq;
 state.loading=true;
 if(!append){state.items=[];state.next=null;state.hasMore=false;state.partial=false;showList();}
 status.hidden=false;status.textContent="Reading "+folder+" from Lark…";
 more.disabled=true;
 try{
  // Priority searches a small, bounded number of older pages automatically.
  // A 20-message newest page full of internal reports must not hide real customer mail.
  // Provider batch-get requests stay at <=20 IDs and scanning never changes any mail.
  const priorityScan=folder==="INBOX"&&state.view==="priority"&&!search.value.trim();
  const maxPages=priorityScan?3:1;
  for(let page=0;page<maxPages;page++){
   if(seq!==state.seq||state.folder!==folder)return;
   const u=new URL(api+"mailbox",location.origin);u.searchParams.set("folder",folder);
   if((append||page>0)&&state.next)u.searchParams.set("page_token",state.next);
   const data=await readJson(u.toString());
   if(seq!==state.seq||state.folder!==folder)return;
   if(!Array.isArray(data.items)||data.folder!==folder)throw Error("Lark returned an unexpected mail list.");
   const seen=new Set(state.items.map(i=>i.id));
   for(const item of data.items){if(item?.id&&!seen.has(item.id)){state.items.push(item);seen.add(item.id);}}
   state.next=typeof data.next_page_token==="string"?data.next_page_token:null;
   state.hasMore=!!data.has_more&&!!state.next;
   if(data.notice)$("mail-connection-state").textContent="Live Lark mailbox connected · "+data.notice;
   const importantCount=state.items.filter(x=>x.priority==="important").length;
   if(!priorityScan||state.view!=="priority"||importantCount>=5||!state.hasMore||!data.items.length)break;
   status.textContent="Checking older messages for actual customer requests and important notices…";
  }
 }catch(error){
  const reason=error instanceof Error?error.message:"Lark is unavailable.";
  if(state.items.length&&state.items[0].source!=="cached_snapshot"){
   state.partial=true;
   $("mail-connection-state").textContent="Live Lark partially loaded · "+reason+" · Earlier pages remain unverified.";
   // Keep the successfully read live messages; never overwrite them with an old snapshot.
   return;
  }
  // The original CRM's safe, read-only snapshot stays available if Lark's live API fails.
  // This is NOT represented as a current mailbox or a complete Sent folder.
  if(folder==="INBOX"||folder==="SENT"){
   try{
    const cached=await readJson(api+"messages?folder="+folder);
    if(seq!==state.seq||state.folder!==folder)return;
    if(Array.isArray(cached.items)&&cached.items.length){
     state.items=cached.items.map(m=>{
      const body=String(m.body_text||"").slice(0,15000);
      const subj=String(m.subject||"");
      const sender=String(m.from_email||"");
      const triage=classifyMail({subject:subj,from_email:sender,body_preview:body.slice(0,220),enquiry_id:m.enquiry_id});
      const priority=m.review_decision==="not_required"?"other":triage.priority;
      let recipients=[];
      try{const parsed=JSON.parse(m.to_json||"[]");if(Array.isArray(parsed))recipients=parsed.map(x=>String(x.mail_address||"").slice(0,254));}catch{}
      return {id:m.message_id,thread_id:m.thread_id||"",folder,subject:subj,from_email:sender,from_name:m.from_name||"",
        to:recipients,received_at:m.received_at,body,preview:body.slice(0,220).replace(/\s+/g," "),
        priority,mail_category:triage.category,priority_reason:"Saved CRM snapshot (not live): "+triage.reason,enquiry_id:m.enquiry_id||null,source:"cached_snapshot"};
     });
     state.next=null;state.hasMore=false;
     $("mail-connection-state").textContent="Saved CRM snapshot only · Last sync "+when(cached.last_synced_at)+
      " · Live reader error: "+reason+" · Newer messages and unmatched Sent mail may be missing.";
     status.textContent=reason+" · Displaying the latest saved CRM snapshot only.";
     return;
    }
   }catch{}
  }
  status.textContent=reason;
  if(!state.items.length)list.replaceChildren(el("p","Live mailbox unavailable. No messages were changed. You can check Lark Mail directly.","mail-muted"));
  state.next=null;state.hasMore=false;
 }finally{if(seq===state.seq){state.loading=false;more.disabled=false;more.hidden=!state.hasMore;if(state.items.length||!list.children.length)renderList();}}
}
function setView(view){
 if(!folderNames[view]||state.busy)return;
 const folder=folderFor(view);
 const changed=folder!==state.folder;
 state.view=view;state.folder=folder;
 updateNav();
 if(changed||!state.items.length)void loadMail();
 else{showList();if(view==="priority"&&state.hasMore&&state.items.filter(x=>x.priority==="important").length<5)void loadMail({append:true});}
}
function openReader(){
 list.hidden=true;more.hidden=true;search.hidden=true;searchLabel.hidden=true;
 status.hidden=true;editor.hidden=true;reader.hidden=false;
 reader.scrollIntoView({block:"nearest"});
}
async function openMessage(item){
 state.selected=item;
 openReader();
 $("mail-reader-title").textContent=item.subject||"(No subject)";
 $("mail-reader-meta").textContent=(item.folder==="SENT"?"To: "+(item.to||[]).join(", "):"From: "+(item.from_name||item.from_email)+" <"+item.from_email+">")+
  " · "+when(item.received_at);
 $("mail-reader-flag").textContent=item.priority_reason||"Classification not confirmed";
 $("mail-priority-change").value=item.priority||"normal";
 $("mail-priority-state").textContent="Important/Other mail controls change CRM display only, not your Lark mailbox.";
 $("mail-reader-body").textContent="Loading the complete plain-text message…";
 $("mail-reader-attachments").replaceChildren();
 $("mail-reply").hidden=item.folder!=="INBOX";
 $("mail-forward").hidden=item.folder==="DRAFTS";
 if(item.folder==="DRAFTS")$("mail-reader-flag").textContent="Draft saved in Lark. Open Lark Mail to edit or send the existing draft.";
 try{
  if(item.source==="cached_snapshot"){
   $("mail-reader-body").textContent=item.body||item.preview||"(No cached body available.)";
   $("mail-priority-state").textContent="Saved CRM copy, not the current Lark mailbox. Verify before replying.";
   return;
  }
  const url=new URL(api+"mailbox",location.origin);
  url.searchParams.set("folder",state.folder);url.searchParams.set("message_id",item.id);
  const data=await readJson(url.toString());
  if(state.selected?.id!==item.id)return;
  const full=data.message;
  $("mail-reader-body").textContent=full.body||full.preview||"(No plain-text content was supplied by Lark.)";
  state.selected={...item,...full,priority:item.priority,priority_reason:item.priority_reason};
  for(const att of full.attachments||[]){
   const row=el("p",att.filename||"Attachment","mail-reader-attachment");
   row.append(el("span"," · Stored in Lark; use the customer-specific attachment tools if this is customer evidence."));
   $("mail-reader-attachments").append(row);
  }
 }catch(err){
  $("mail-reader-body").textContent=item.preview||"Message content unavailable.";
  $("mail-priority-state").textContent=err instanceof Error?err.message:"Full message unavailable.";
 }
}
function openComposer(mode="new"){
 state.composeMode=mode;
 state.source=mode==="reply"?state.selected:null;
 reader.hidden=true;list.hidden=true;more.hidden=true;status.hidden=true;search.hidden=true;searchLabel.hidden=true;editor.hidden=false;
 $("mail-compose-form").reset();
 $("mail-compose-title").textContent=mode==="reply"?"Reply to message":mode==="forward"?"Forward message":"New email";
 $("mail-compose-status").textContent="";
 const item=state.selected;
 if(mode==="reply"&&item){
  $("mail-to").value=item.from_email||"";
  $("mail-subject").value=/^(?:re|aw|sv)\s*:/i.test(item.subject)?item.subject:"Re: "+(item.subject||"(No subject)");
 }
 if(mode==="forward"&&item){
  $("mail-subject").value=/^fwd:/i.test(item.subject)?item.subject:"Fwd: "+(item.subject||"(No subject)");
  $("mail-body").value="\n\n--- Forwarded message ---\nFrom: "+(item.from_email||"")+"\nDate: "+when(item.received_at)+
    "\nSubject: "+(item.subject||"")+"\n\n"+(item.body||item.preview||"");
 }
 editor.scrollIntoView({block:"nearest"});
 $("mail-to").focus();
}
async function submitMail(action){
 const form=$("mail-compose-form");
 if(state.busy||!form.reportValidity())return;
 if(!$("mail-existing-relationship").checked){$("mail-compose-status").textContent="Confirm this is legitimate existing business correspondence, not marketing.";return;}
 const to=$("mail-to").value.trim(),subject=$("mail-subject").value.trim(),body=$("mail-body").value.trim();
 if(state.composeMode==="reply"&&to.toLowerCase()!==String(state.source?.from_email||"").toLowerCase()){
  $("mail-compose-status").textContent="The reply recipient no longer matches the original sender. Start a new message instead.";return;
 }
 if(action==="send"){
  const confirmText="Send the exact reviewed message from mark@energywithmark.com.au?\n\nTo: "+to+"\nSubject: "+subject+
   "\n\nThis is one-to-one correspondence, not marketing or prospecting. Lark acceptance does not prove inbox delivery.";
  if(!window.confirm(confirmText))return;
 }
 const payload={action,confirmed:action==="send",purpose:"business_correspondence",relationship_confirmed:true,
  to,subject,body,...(state.composeMode==="reply"&&state.source?{source_message_id:state.source.id}:{})};
 const fingerprint=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(payload)));
 const key="ewm-manual-mail-v1:"+Array.from(new Uint8Array(fingerprint),x=>x.toString(16).padStart(2,"0")).join("");
 let requestId=sessionStorage.getItem(key);
 if(!requestId){requestId=crypto.randomUUID();sessionStorage.setItem(key,requestId);}
 payload.request_id=requestId;
 state.busy=true;$("mail-send-now").disabled=true;$("mail-save-draft").disabled=true;
 $("mail-compose-status").textContent=action==="send"?"Submitting reviewed message to Lark…":"Saving the draft in Lark…";
 try{
  const linkedReply=action==="send"&&state.composeMode==="reply"&&Boolean(state.source?.enquiry_id);
  const endpoint=linkedReply?"reply":"manual-mail";
  const requestBody=linkedReply?{request_id:requestId,confirmed:true,message_id:state.source.id,body}:payload;
  const data=await readJson(api+endpoint,{method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify(requestBody)});
  $("mail-compose-status").textContent=action==="send"?
   (data.already_sent?"Lark already accepted this exact request; no duplicate sent.":"Lark accepted the message. Provider message ID: "+data.provider_message_id+". Inbox delivery not confirmed.") :
   (data.already_drafted?"This draft is already saved in Lark.":"Draft saved in Lark; no email sent.");
  if(action==="send")state.source=null;
  $("mail-compose-form").reset();
 }catch(err){
  $("mail-compose-status").textContent=(err instanceof Error?err.message:"Could not confirm the outcome.")+
   " If the outcome is uncertain, check Lark before trying again.";
 }finally{state.busy=false;$("mail-send-now").disabled=false;$("mail-save-draft").disabled=false;}
}
document.querySelectorAll("[data-mail-view]").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.mailView)));
$("mail-compose-button").addEventListener("click",()=>openComposer("new"));
$("mail-refresh").addEventListener("click",()=>void loadMail());
$("mail-more").addEventListener("click",()=>void loadMail({append:true}));
search.addEventListener("input",renderList);
$("mail-back").addEventListener("click",showList);
$("mail-close-editor").addEventListener("click",showList);
$("mail-reply").addEventListener("click",()=>openComposer("reply"));
$("mail-forward").addEventListener("click",()=>openComposer("forward"));
$("mail-compose-form").addEventListener("submit",e=>{e.preventDefault();void submitMail("send");});
$("mail-save-draft").addEventListener("click",()=>void submitMail("save_draft"));
$("mail-priority-change").addEventListener("change",async()=>{
 if(!state.selected||state.folder!=="INBOX"){ $("mail-priority-state").textContent="Priority is available on Inbox mail.";return;}
 const chosen=$("mail-priority-change").value,id=state.selected.id;
 $("mail-priority-change").disabled=true;$("mail-priority-state").textContent="Saving owner priority…";
 try{
  const b=await readJson(api+"mail-priority",{method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({message_id:id,priority:chosen})});
  if(b.message_id!==id||b.mail_unchanged!==true)throw Error("Priority readback could not be verified.");
  state.selected.priority=chosen;
  const found=state.items.find(x=>x.id===id);if(found){found.priority=chosen;found.manual_priority=true;found.priority_reason="Owner choice";}
  $("mail-priority-state").textContent="Priority saved. The original email remains in Lark.";
 }catch(err){$("mail-priority-state").textContent=err instanceof Error?err.message:"Priority was not saved.";}
 finally{$("mail-priority-change").disabled=false;}
});
const legacy=$("mail-legacy-tools");
let legacyLoaded=false;
function loadOriginalTools(){
 if(legacyLoaded)return;
 legacyLoaded=true;
 const script=document.createElement("script");script.src="/communications.js?v=20261104-lark-refresh2";
 script.addEventListener("load",()=>void import("./owner-mail-guide.mjs?v=20261031-followup-inbox1"),{once:true});
 script.addEventListener("error",()=>{$("mail-connection-state").textContent="Customer specialist tools could not load. Email messages were not changed.";},{once:true});
 document.head.append(script);
}
legacy?.addEventListener("toggle",()=>{if(legacy.open)loadOriginalTools();});
const focus=new URLSearchParams(location.search);
if(focus.has("focus_message")||focus.has("focus_enquiry")||location.hash.startsWith("#ack=")){
 legacy.open=true;loadOriginalTools();
}
(async()=>{
 try{
  const b=await readJson(api+"status");
  $("mail-connection-state").textContent=b.status==="connected"?
    "Connected mailbox: "+b.mailbox+" · Live read and send require active Lark permissions.":
    "Lark mailbox needs attention. Open Lark Mail or the customer-specific tools below.";
 }catch{$("mail-connection-state").textContent="Mailbox connection status unavailable. No messages were changed.";}
})();
updateNav();
void loadMail();
