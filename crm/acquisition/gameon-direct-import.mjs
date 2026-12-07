const form=document.getElementById("gameon-direct-form");
const field=document.getElementById("gameon-direct-json");
const status=document.getElementById("gameon-direct-status");
const LIMIT=24576,MAX_CONTACTS=8;
function splitPacket(packet){
 if(!Array.isArray(packet?.contacts)||!packet.contacts.length)throw Error("The packet needs at least one contact.");
 const sourceBatch=packet.source_batch_id||packet.batch_id;
 const groups=[];let current=[];
 for(const contact of packet.contacts){
  if(!contact||typeof contact!=="object")throw Error("A contact entry is invalid.");
  const candidate=[...current,contact];
  const chunk={...packet,batch_id:crypto.randomUUID(),source_batch_id:sourceBatch,contacts:candidate};
  if(candidate.length>MAX_CONTACTS||new TextEncoder().encode(JSON.stringify(chunk)).length>LIMIT){
   if(!current.length)throw Error("One contact is larger than the CRM intake limit. Its evidence is preserved; shorten the evidence packet without removing checked facts.");
   groups.push(current);current=[contact];
   const single={...packet,batch_id:crypto.randomUUID(),source_batch_id:sourceBatch,contacts:current};
   if(new TextEncoder().encode(JSON.stringify(single)).length>LIMIT)throw Error("One contact is larger than the CRM intake limit. Its evidence is preserved; shorten the evidence packet without removing checked facts.");
  }else current=candidate;
 }
 if(current.length)groups.push(current);
 return groups.map(contacts=>({...packet,batch_id:crypto.randomUUID(),source_batch_id:sourceBatch,contacts}));
}
form?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!field?.value.trim())return;
 const button=form.querySelector("button[type=submit]");
 let packet,packets;
 try{packet=JSON.parse(field.value);packets=splitPacket(packet);}
 catch(error){status.textContent=error.message||"The packet is not valid JSON. Keep the original evidence packet.";return;}
 button.disabled=true;status.textContent="Saving checked contacts to the CRM…";
 try{
  const totals={auto_qualified:0,prepared:0,duplicates:0,held:0,decisions:[]};
  for(let i=0;i<packets.length;i++){
   status.textContent="Saving checked contacts to the CRM… packet "+(i+1)+" of "+packets.length+".";
   const response=await fetch("/api/crm/gameon-preview-import",{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"content-type":"application/json",accept:"application/json"},
    body:JSON.stringify(packets[i])
   });
   if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))
    throw Error("Sign in to the owner CRM.");
   const data=await response.json();
   if(!response.ok||!data.ok)throw Error(data.error||"Game On intake could not be verified. Keep the original packet to retry.");
   for(const key of ["auto_qualified","prepared","duplicates","held"])totals[key]+=Number(data[key]||0);
   totals.decisions.push(...(data.decisions||[]));
  }
  const summary="Ready for sender checks: "+totals.auto_qualified+
   "; saved on hold: "+totals.prepared+"; duplicates/suppressed: "+totals.duplicates+
   "; needs attention: "+totals.held+". No customer emails sent.";
  const details=totals.decisions.map(item=>
   (item.business||"Unnamed contact")+(item.email?" — "+item.email:"")+": "+item.status+
   (item.reason?" ("+item.reason+")":"")).join("\n");
  status.textContent=summary+(details?"\n"+details:"");
  field.value="";
 }catch(error){status.textContent=error.message||"Intake incomplete; keep the original packet before retrying.";}
 finally{button.disabled=false;}
});