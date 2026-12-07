// One user-authorised setup step. This page never sends a Facebook message,
// reads a private Manychat account, stores credentials or changes a CRM record.
(() => {
 "use strict";
 const status=document.getElementById("pilot-copy-status");
 document.querySelectorAll("[data-copy]").forEach(button=>{
  button.addEventListener("click",async()=>{
   const target=document.getElementById(button.dataset.copy);
   if(!(target instanceof HTMLTextAreaElement))return;
   try{
    await navigator.clipboard.writeText(target.value);
    if(status)status.textContent=button.dataset.copy==="pilot-reply"?
      "Reply copied. Paste it into the Messenger automation.":
      "Assessment link copied. Paste it into the Manychat button.";
   }catch{
    target.focus();target.select();
    if(status)status.textContent="Clipboard permission is unavailable. The text is selected so you can copy it manually.";
   }
  });
 });
})();
