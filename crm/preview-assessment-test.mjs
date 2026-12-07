export const assessmentTestFixture = Object.freeze({
  submission_id: '6ea70b37-d96a-4e8a-95bc-6b84322fd32e',
  name: 'EWM FICTIONAL TEST ASSESSMENT',
  email: 'ewm-fictional-assessment-stage3b@example.invalid',
  interest: 'Free personal energy assessment', property_type: 'farm',
  property_name: 'EWM TEST SITE ASSESSMENT', message: 'FICTIONAL PREVIEW TEST - NO CONTACT',
  contact_preference: 'email', marketing_consent: 'no',
  assessment_ai_handoff_consent: 'yes', consent: 'yes', website: '',
});
export function isAcceptancePreviewHost(host) {
  return String(host).toLowerCase().replace(/\.$/, '').endsWith('.energy-with-mark-business.pages.dev');
}
async function mount() {
  const form=document.querySelector('#fixture-form'),status=document.querySelector('#test-status');
  const button=form.querySelector('button'),link=document.querySelector('#handoff-download');
  if(!isAcceptancePreviewHost(location.hostname)){status.textContent='This control is available only in Preview.';form.hidden=true;return;}
  document.querySelector('#fixture').textContent=JSON.stringify(assessmentTestFixture,null,2);
  const readOwnerItems=async()=>{const response=await fetch('/api/crm/enquiries',{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error('Signed owner access is required.');return (await response.json()).items||[];};
  const showHandoff=items=>{const item=items.find(x=>x.name===assessmentTestFixture.name&&x.email===assessmentTestFixture.email);if(item){link.href='/api/crm/assessment-brief?'+new URLSearchParams({enquiry:item.id,handoff:'chatgpt'});link.hidden=false;return item.id;}return null;};
  try{showHandoff(await readOwnerItems());button.disabled=false;status.textContent='Owner session verified. The server must separately enable Stage 3B.';}catch(error){status.textContent=error.message;return;}
  form.addEventListener('submit',async event=>{event.preventDefault();if(!form.reportValidity())return;button.disabled=true;
    try{await readOwnerItems();const response=await fetch('/api/enquiries',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(assessmentTestFixture)});const result=await response.json();const enquiryId=response.ok?showHandoff(await readOwnerItems()):null;status.textContent=JSON.stringify({http_status:response.status,...result,enquiry_id:enquiryId});}
    catch(error){status.textContent=error.message;}finally{button.disabled=false;}
  });
}
if(typeof document!=='undefined'&&document.querySelector('#fixture-form'))void mount();
