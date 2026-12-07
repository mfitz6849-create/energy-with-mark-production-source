const form=document.getElementById("qualified-direct-form");
const input=document.getElementById("qualified-direct-json");
const status=document.getElementById("qualified-direct-status");
form?.addEventListener("submit",async event=>{
 event.preventDefault();
 const button=form.querySelector("button[type=submit]");
 if(!input?.value.trim())return;
 let parsed;
 try{parsed=JSON.parse(input.value);}catch{status.textContent="Invalid JSON. Copy the complete original qualified batch.";return;}
 button.disabled=true;status.textContent="Validating verified source and contact evidence in CRM…";
 try{
  const response=await fetch("/api/crm/qualified-outreach-import",{method:"POST",
   credentials:"same-origin",headers:{"content-type":"application/json",accept:"application/json"},
   body:JSON.stringify(parsed)});
  if(response.redirected||!response.headers.get("content-type")?.includes("application/json"))
   throw Error("Sign in to the owner CRM.");
  const data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.error||"CRM did not accept this research batch.");
  status.textContent="Saved for sender review: "+(data.ready||0)+"; duplicates: "+(data.duplicate||0)+
   "; held: "+(data.held||0)+"; errors: "+(data.errors||0)+". No customer emails sent.";
  input.value="";
 }catch(e){status.textContent=e.message||"Import unsuccessful; retain the source batch.";}
 finally{button.disabled=false;}
});
