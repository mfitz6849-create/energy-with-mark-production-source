// One customer, one confirmed consultation, one owner booking action.
// The page never sends customer email, SMS or Calendar invitations.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const node=(tag,text,cls)=>{
 const item=document.createElement(tag);
 if(text!==undefined)item.textContent=String(text);
 if(cls)item.className=cls;
 return item;
};
const melbourneTime=value=>new Date(value).toLocaleString("en-AU",{
 timeZone:"Australia/Melbourne",weekday:"short",day:"numeric",month:"short",
 year:"numeric",hour:"numeric",minute:"2-digit"
});
export async function renderConsultationJob(job,{host,actionArea,request,feedback,finish}){
 const enquiryId=String(job.origin?.id||"");
 if(!UUID.test(enquiryId)){
  feedback("The current job does not identify an exact saved enquiry. Open the customer record.",true);
  return;
 }
 try{
  const data=await request("/api/crm/consultations?enquiry_id="+encodeURIComponent(enquiryId));
  if(data.ok!==true||data.enquiry_id!==enquiryId)
   throw Error("The saved customer did not match the booking source.");
  host.append(node("p","Customer reference: "+String(data.reference||"Not verified"),"proof"));
  if(data.booking?.verified===true){
   host.append(node("p","Confirmed appointment: "+melbourneTime(data.booking.start)+
    ". Calendar and CRM records agree.","job-success"));
   if(data.booking.today_reconciled!==true)
    host.append(node("p","Your previous Today action was preserved rather than overwritten. Review it if it still says to book this appointment.","safety-notice"));
   feedback("Already booked. No duplicate appointment or invitation is needed.");
   return;
  }
  if(data.can_book!==true){
   host.append(node("p",String(data.reason||"Booking is not yet permitted."),"safety-notice"));
   feedback("No customer appointment has been created or confirmed.");
   return;
  }
  const slots=Array.isArray(data.slots)?data.slots:[];
  if(!slots.length){
   host.append(node("p","No open consultation times were confirmed. Check Calendar availability later.","waiting"));
   feedback("No booking was created.");
   return;
  }
  host.append(node("p","Choose a time only after speaking with the customer. The system checks Google Calendar and your private blocked time.","help"));
  const form=node("form");
  const selector=document.createElement("select");
  selector.required=true;
  const empty=document.createElement("option");empty.value="";empty.textContent="Choose an available time…";
  selector.append(empty);
  for(const slot of slots){
   if(!slot||typeof slot.slot_id!=="string"||!Number.isFinite(Date.parse(slot.start)))continue;
   const choice=document.createElement("option");
   choice.value=slot.slot_id;choice.textContent=melbourneTime(slot.start);
   selector.append(choice);
  }
  const label=node("label","Available 45-minute times (Melbourne)","field");
  label.append(selector);
  const agree=document.createElement("input");agree.type="checkbox";agree.required=true;
  const consent=node("label","The customer personally agreed to this exact appointment time.","field");
  consent.prepend(agree);
  const noInvite=document.createElement("input");noInvite.type="checkbox";noInvite.required=true;
  const notification=node("label","I understand this adds an internal Calendar event without emailing or inviting the customer.","field");
  notification.prepend(noInvite);
  const save=node("button","Book this confirmed consultation","primary");save.type="submit";
  form.append(label,consent,notification,save);
  form.addEventListener("submit",async event=>{
   event.preventDefault();
   if(!selector.value||!agree.checked||!noInvite.checked){
    feedback("Choose an offered time and confirm the customer's agreement.",true);return;
   }
   save.disabled=true;
   feedback("Rechecking Calendar availability and saving the actual appointment…");
   try{
    const dataSaved=await request("/api/crm/consultations",{method:"POST",body:JSON.stringify({
     enquiry_id:enquiryId,expected_reference:data.reference,slot_id:selector.value,
     owner_confirmed_customer_agreement:true,owner_acknowledges_no_invitation:true
    })});
    if(dataSaved.ok!==true||dataSaved.status!=="confirmed"||
      dataSaved.enquiry_id!==enquiryId||dataSaved.start!==selector.value||
      dataSaved.verified!==true||dataSaved.customer_notified!==false)
      throw Error("The booking result was not independently confirmed. Do not click again.");
    const rechecked=await request("/api/crm/consultations?enquiry_id="+encodeURIComponent(enquiryId));
    if(rechecked.booking?.verified!==true||
      rechecked.booking?.event_id!==dataSaved.event_id||
      rechecked.booking?.start!==dataSaved.start)
      throw Error("Calendar and CRM do not yet agree. Check the saved event before repeating.");
    finish(dataSaved.today_reconciled===true
      ?"The consultation is confirmed in Calendar and CRM. Today now shows Prepare confirmed consultation brief. No customer invitation was sent."
      :"The consultation is confirmed in Calendar and CRM. Your previous Today task was preserved; review it if necessary. Do not book again. No customer invitation was sent.");
   }catch(error){
    feedback(error instanceof Error?error.message:"The booking could not be verified.",true);
    save.disabled=false;
   }
  });
  actionArea.append(form);
  feedback("No appointment will be created until you press Book and confirm the customer actually agreed.");
 }catch(error){
  host.append(node("p","The customer or Calendar could not be checked. Nothing has been booked.","waiting"));
  feedback(error instanceof Error?error.message:"The source is unavailable.",true);
 }
}
