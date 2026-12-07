// Owner-only Game On approved research preparation; never sends customer mail.
const button=document.getElementById("gameon-prepare");
const status=document.getElementById("gameon-prepare-status");
button?.addEventListener("click",async()=>{
 if(button.disabled)return;
 button.disabled=true;
 status.textContent="Checking the original official-source facts, owner-approved campaign and duplicate records…";
 try{
  const response=await fetch("/api/crm/gameon-recovery",{method:"POST",
   credentials:"same-origin",cache:"no-store",
   headers:{accept:"application/json","content-type":"application/json"},
   body:JSON.stringify({action:"prepare_verified_gameon",owner_confirmed:true})});
  if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))
   throw Error("Sign in to the owner CRM first.");
  const data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.error||data.status||"Game On preparation blocked.");
  status.textContent="New approved Game On drafts: "+Number(data.created||0)+
   ". Checked: "+Number(data.reviewed||0)+", held by safeguards: "+Number(data.skipped||0)+
   ". No emails sent. Click Refresh backup status to view the next eligible message.";
 }catch(error){status.textContent=error.message||"Research preparation not verified; no emails sent.";}
 finally{button.disabled=false;}
});
