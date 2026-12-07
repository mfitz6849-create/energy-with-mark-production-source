// One-click owner workflow: copy production brief, schedule manually, tick provider confirmations.
const $=id=>document.getElementById(id);
const make=(tag,content,cls)=>{const e=document.createElement(tag);if(content!==undefined)e.textContent=String(content);if(cls)e.className=cls;return e;};
const id=new URLSearchParams(location.search).get("id");
const workChats={
 social:"https://chatgpt.com/c/6af46375-3f88-83ec-a487-d956975097e0",
 video:"https://chatgpt.com/c/6af4649c-4c78-83ec-8cf7-b66ded19c554"
};
let current=null,busy=false;
function status(message,error=false){$("job-status").textContent=message;$("job-status").className=error?"error":"";}
async function request(path,body){
 const options={credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}};
 if(body){options.method="POST";options.headers["content-type"]="application/json";options.body=JSON.stringify(body);}
 const response=await fetch(path,options);
 if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))throw Error("Sign in to the CRM to use your job.");
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.ok)throw Error(data.error||"Could not save this job.");
 return data;
}
async function copyPrompt(){
 if(!current)return;
 try{
  if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(current.prompt);
  else{$("prompt-text").open=true;$("prompt-text").select();if(!document.execCommand("copy"))throw Error("Clipboard unavailable");}
  status("Work prompt copied. Paste it into the existing Work task in Chrome.");
 }catch{status("Browser clipboard unavailable. Open 'View the full production prompt' and copy the text.",true);}
}
function platformRow(slot){
 const row=make("div",undefined,"manual-platform");
 const label=make("div");
 label.append(make("strong",slot.label),make("small",slot.format));
 const dateBox=make("label","Date");
 const date=make("input");date.type="date";date.value=slot.local_date;date.min=current.day;
 date.max=new Date(Date.parse(current.day+"T12:00:00Z")+30*86400000).toISOString().slice(0,10);
 date.setAttribute("aria-label",slot.label+" scheduled date");dateBox.append(date);
 const timeBox=make("label","Melbourne time");
 const clock=make("input");clock.type="time";clock.value=slot.local_time;
 clock.setAttribute("aria-label",slot.label+" scheduled time");timeBox.append(clock);
 const checkBox=make("label",undefined,"check");
 const tick=make("input");tick.type="checkbox";tick.checked=!!slot.scheduled;
 tick.setAttribute("aria-label",slot.label+" scheduled and confirmed");
 checkBox.append(tick,document.createTextNode("Scheduled"));
 if(current.status==="completed"){date.disabled=true;clock.disabled=true;tick.disabled=true;}
 async function save(scheduled){
  if(busy)return;
  busy=true;date.disabled=true;clock.disabled=true;tick.disabled=true;
  status("Saving "+slot.label+" confirmation…");
  try{
   const response=await request("/api/crm/manual-social-jobs",{
    action:"set_platform",id:current.id,platform:slot.platform,
    scheduled,local_date:date.value,local_time:clock.value,confirmed:true
   });
   current=response.job;
   render();
   status(scheduled?slot.label+" scheduled confirmation saved.":"Updated "+slot.label+" planned time; schedule again before ticking.");
  }catch(e){status(e.message||"Not saved.",true);await load();}
  finally{busy=false;}
 }
 tick.addEventListener("change",()=>void save(tick.checked));
 const changed=()=>{if(slot.scheduled)void save(false);else status("Planned date or time changed. Tick Scheduled after the native platform confirms it.");};
 date.addEventListener("change",changed);clock.addEventListener("change",changed);
 row.append(label,dateBox,timeBox,checkBox);return row;
}
function render(){
 $("job-title").textContent=(current.kind==="video"?"Video":"Social post")+" — "+current.title;
 $("job-intro").textContent="For "+current.audience+" · "+current.day+" · owner-managed manual scheduling";
 $("prompt-text").value=current.prompt;
 $("copy-prompt").disabled=false;
 const link=$("open-work");link.href=workChats[current.kind];link.removeAttribute("aria-disabled");
 const host=$("platforms");host.replaceChildren(...current.platforms.map(platformRow));
 const count=current.platforms.filter(x=>x.scheduled).length;
 $("progress").textContent=count+" of "+current.platforms.length+" required platforms marked scheduled by you. This is not a publication receipt.";
 const done=current.status==="completed";
 const button=$("complete-job");button.disabled=busy||done||count!==current.platforms.length;
 button.textContent=done?"Job completed":"Complete job";
 $("completion-note").textContent=done?
  "Completed "+new Date(current.completed_at).toLocaleString("en-AU",{timeZone:"Australia/Melbourne",dateStyle:"medium",timeStyle:"short"})+
  ". The CRM recorded your scheduling confirmations only; publication remains unverified.":"";
}
async function load(){
 try{
  if(!id||!/^(social|video):20\d\d-\d\d-\d\d$/.test(id))throw Error("Open a production job from Today or the Content calendar.");
  const response=await request("/api/crm/manual-social-jobs?id="+encodeURIComponent(id));
  current=response.job;render();status("Calendar job loaded. No provider posts have been changed.");
 }catch(e){status(e.message||"Could not load this job.",true);}
}
$("copy-prompt").addEventListener("click",()=>void copyPrompt());
$("complete-job").addEventListener("click",async()=>{
 if(busy||!current||current.status==="completed")return;
 if(current.platforms.some(x=>!x.scheduled)){status("Tick all required platforms first.",true);return;}
 busy=true;$("complete-job").disabled=true;status("Recording your completed scheduling job…");
 try{
  const response=await request("/api/crm/manual-social-jobs",{
   action:"complete",id:current.id,confirmed:true
  });
  current=response.job;render();
  status("Complete. Your scheduling job is saved and will disappear from Today.");
  $("completion-note").className="success";
 }catch(e){status(e.message||"Could not complete the job.",true);$("complete-job").disabled=false;}
 finally{busy=false;}
});
void load();
