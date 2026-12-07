import {isAcceptancePreviewHost} from './preview-assessment-test.mjs';
const enquiry='027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224',handoff='facb10f0-121a-47bc-abb7-2d796abb53b1';
const form=document.querySelector('#report-test'),status=document.querySelector('#test-status'),id=document.querySelector('#report-id'),feedback=document.querySelector('#review-status');
async function main(){
 if(!isAcceptancePreviewHost(location.hostname)){form.hidden=true;status.textContent='Available only in Preview.';return;}
 // Distinguish isolated Preview readiness from genuine owner sign-in.
 // Never enable test writes if either gate fails.
 const previewHealth=await fetch('/api/preview-readiness',{credentials:'same-origin',cache:'no-store'});
 if(!previewHealth.ok){
   let reason='Preview D1 isolation has not been verified.';
   try{reason+=' Status: '+String((await previewHealth.json()).status||'unavailable')+'.';}catch{}
   status.textContent=reason+' No files were uploaded.';
   return;
 }
 const response=await fetch('/api/crm/enquiries',{credentials:'same-origin',cache:'no-store'});
 if(!response.ok){
   status.textContent=response.status===401?'Owner sign-in is required for this Preview. No files were uploaded.':response.status===423?'Preview security policy is blocking this test. No files were uploaded.':'Owner access check failed (HTTP '+response.status+'). No files were uploaded.';
   if(response.status===401){
     const login=document.createElement('a');
     login.href='/api/crm/owner-session?return=%2Fcrm%2Fpreview-report-test';
     login.textContent='Sign in to this Preview with Cloudflare Access';
     login.id='preview-owner-login';
     status.insertAdjacentElement('afterend',login);
   }
   return;
 }
 id.value=sessionStorage.getItem('ewm-stage3c-report-id')||'';
 // Read-only: diagnose whether a previous HTTP 503 nevertheless stored the report.
 const reportStatus=document.createElement('p');
 reportStatus.id='stored-report-status';
 form.insertAdjacentElement('afterend',reportStatus);
 try{
   const r=await fetch('/api/crm/assessment-report?enquiry_id='+enquiry,{credentials:'same-origin',cache:'no-store'});
   if(r.ok){
     const data=await r.json();
     const existing=(data.reports||[]).find(x=>x.handoff_id===handoff);
     reportStatus.textContent=existing?'Existing synthetic report: '+existing.id+' — '+existing.status:'No synthetic report saved yet.';
     if(existing&&!id.value){id.value=existing.id;sessionStorage.setItem('ewm-stage3c-report-id',id.value);}
   }else reportStatus.textContent='Read-only report check: HTTP '+r.status;
 }catch{reportStatus.textContent='Read-only report check unavailable.';}
 const buttons=['hold','revision','bad-review','approve'].map(key=>document.querySelector('#'+key));
 const enable=()=>buttons.forEach(button=>button.disabled=!id.value);enable();form.querySelector('button').disabled=false;status.textContent='Owner session verified. Stage 3C must separately be enabled by the operator.';
 form.addEventListener('submit',async event=>{event.preventDefault();if(!form.reportValidity())return;const button=form.querySelector('button');button.disabled=true;
  try{const [pdfResponse,manifestResponse]=await Promise.all([fetch('/crm/fixtures/stage3c-fictional-report.pdf',{cache:'no-store'}),fetch('/crm/fixtures/stage3c-fictional-manifest.json',{cache:'no-store'})]);if(!pdfResponse.ok||!manifestResponse.ok)throw Error('Fixture unavailable');let bytes=new Uint8Array(await pdfResponse.arrayBuffer()),manifest=await manifestResponse.text();const mode=document.querySelector('#test-case').value;
   if(mode==='modified_pdf'){const changed=new Uint8Array(bytes.length);changed.set(bytes);changed[bytes.length-1]^=1;bytes=changed;}
   if(['wrong_hash','unsafe'].includes(mode)){const m=JSON.parse(manifest);if(mode==='wrong_hash')m.handoff_sha256='0'.repeat(64);else m.proposal_readiness.requested_evidence[0].title='Climb onto the roof and remove electrical covers';manifest=JSON.stringify(m);}
   const data=new FormData();data.set('enquiry_id',mode==='wrong_id'?'f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9':enquiry);data.set('handoff_id',handoff);data.set('report',new File([bytes],'SYNTHETIC-NOT-FOR-DELIVERY.pdf',{type:'application/pdf'}));data.set('manifest',new File([manifest],'SYNTHETIC-manifest.json',{type:'application/json'}));if(mode==='extra')data.set('extra','denied');
   const r=await fetch('/api/crm/assessment-report',{method:'POST',credentials:'same-origin',body:data});const result=await r.json();status.textContent=JSON.stringify({http_status:r.status,...result});if(r.ok&&result.report?.id){id.value=result.report.id;sessionStorage.setItem('ewm-stage3c-report-id',id.value);enable();}
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
 });
 async function review(decision,bad=false,approval=false){const reason=bad?'UNAPPROVED SYNTHETIC REVIEW':'EWM STAGE3C FICTIONAL TEST ONLY - '+(decision==='hold'?'HOLD FOR EVIDENCE':'REQUEST REVISION');const body=approval?{report_id:id.value}:{report_id:id.value,decision,reason};const r=await fetch(approval?'/api/crm/assessment-approve':'/api/crm/assessment-review',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body)});feedback.textContent=JSON.stringify({http_status:r.status,...await r.json()});}
 document.querySelector('#hold').addEventListener('click',()=>void review('hold'));document.querySelector('#revision').addEventListener('click',()=>void review('request_revision'));document.querySelector('#bad-review').addEventListener('click',()=>void review('hold',true));document.querySelector('#approve').addEventListener('click',()=>void review('hold',false,true));
}
void main().catch(error=>status.textContent=error.message);
