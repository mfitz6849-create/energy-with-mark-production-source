import {assessmentReportBatchWasWritten} from "../../functions/assessment-report-storage-result.mjs";
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
import {STAGE3C,stage3cAccess,isStage3cReportContext} from '../../functions/preview-stage3c-policy.mjs';
import {previewApiAccess} from '../../functions/preview-api-policy.mjs';
import {validateReturnedAssessmentManifest} from '../../functions/assessment-report-quality.mjs';
const origin='https://integration-one-system-20261.energy-with-mark-business.pages.dev';
const pdf=fs.readFileSync(new URL('../../crm/fixtures/stage3c-fictional-report.pdf',import.meta.url));
const manifest=fs.readFileSync(new URL('../../crm/fixtures/stage3c-fictional-manifest.json',import.meta.url));
const parsed=JSON.parse(manifest),id='cb313c50-2034-4208-ad21-a9cbb4b741c9';
const consent={allowed:true,scope:'assessment_draft_brief_for_chatgpt',consent_text_version:'assessment-chatgpt-handoff-v1',recorded_at:'2026-10-27T23:57:20Z'};
function env(options={}){return {EWM_PREVIEW_STAGE3C_REPORT_REVIEW:options.flag??'enabled',DB:{prepare(sql){return {bind(){return {
 first:async()=>sql.includes('AS stale')?(options.stale?{stale:1}:null):sql.includes('FROM enquiries')?(options.row??{name:'EWM FICTIONAL TEST ASSESSMENT',email:'ewm-fictional-assessment-stage3b@example.invalid',phone:null,marketing_consent:0,interest:'Free personal energy assessment',message:'FICTIONAL PREVIEW TEST - NO CONTACT'}):sql.includes("event_type='customer_assessment")?{details_json:JSON.stringify(options.consent??consent)}:sql.includes('FROM assessment_reports')?{id,enquiry_id:STAGE3C.enquiry,handoff_id:STAGE3C.handoff,handoff_sha256:STAGE3C.handoffSha,sha256:STAGE3C.pdfSha,byte_size:pdf.length,file_bytes:[...pdf],manifest_json:JSON.stringify({...parsed,report_sha256:STAGE3C.pdfSha}),status:options.status??'owner_review'}:null,
 all:async()=>({results:sql.includes("event_type='assessment_chatgpt_handoff_prepared'")?[{details_json:JSON.stringify({handoff_id:STAGE3C.handoff,payload_sha256:options.handoffSha??STAGE3C.handoffSha,automatic_external_send:false}),occurred_at:'2026-10-27T23:57:58Z'}]:(options.reviews??[]).map(x=>({details_json:JSON.stringify({report_id:id,...x})}))})
 };}};}}};}
function upload(options={}){const data=new FormData();data.set('enquiry_id',options.enquiry??STAGE3C.enquiry);data.set('handoff_id',options.handoff??STAGE3C.handoff);data.set('report',new File([options.pdf??pdf],'fictional.pdf',{type:'application/pdf'}));data.set('manifest',new File([options.manifest??manifest],'fixture.json',{type:'application/json'}));if(options.extra)data.append('extra','denied');if(options.duplicate)data.append('enquiry_id',STAGE3C.enquiry);return new Request(origin+'/api/crm/assessment-report',{method:'POST',headers:{origin:options.origin??origin},body:data});}
const review=(decision='hold',extra={})=>new Request(origin+'/api/crm/assessment-review',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({report_id:id,decision,reason:decision==='hold'?STAGE3C.holdReason:STAGE3C.revisionReason,...extra})});
test('preapproved PDF and JSON bytes are pinned and quality-valid',()=>{assert.equal(crypto.createHash('sha256').update(pdf).digest('hex'),STAGE3C.pdfSha);assert.equal(pdf.length,STAGE3C.pdfBytes);assert.equal(crypto.createHash('sha256').update(manifest).digest('hex'),STAGE3C.manifestSha);assert.equal(validateReturnedAssessmentManifest(parsed).ok,true);assert.equal(isStage3cReportContext(origin,env(),STAGE3C.enquiry,STAGE3C.handoff,STAGE3C.pdfSha),true);assert.equal(isStage3cReportContext('https://energywithmark.com.au',env(),STAGE3C.enquiry,STAGE3C.handoff,STAGE3C.pdfSha),false);});
test('only exact pinned upload with current fictional consent, original hash and no stale evidence is allowed',async()=>{
 assert.equal(await stage3cAccess(upload(),env()),true);
 const changed=Buffer.from(pdf);changed[100]^=1;
 const badManifest=change=>Buffer.from(JSON.stringify(change(structuredClone(parsed))));
 for(const options of [{pdf:changed},{pdf:Buffer.alloc(65000)},{manifest:badManifest(m=>{delete m.handoff_sha256;return m;})},{manifest:badManifest(m=>({...m,handoff_sha256:'0'.repeat(64)}))},{manifest:badManifest(m=>({...m,decision_answers:{...m.decision_answers,annual_savings:'Guaranteed fictional savings claim'}}))},{manifest:badManifest(m=>{m.proposal_readiness.requested_evidence[0].title='Climb roof and remove electrical covers';return m;})},{manifest:badManifest(m=>({...m,report_sections:[]}))},{manifest:Buffer.from('not-json')},{extra:true},{duplicate:true},{enquiry:'98e40050-b473-4e1e-9046-99f63a1763d4'},{enquiry:'f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9'},{handoff:'00000000-0000-0000-0000-000000000000'},{origin:'https://different.example.invalid'}])assert.equal(await stage3cAccess(upload(options),env()),false);
 for(const options of [{flag:'disabled'},{stale:true},{consent:{...consent,allowed:false}},{consent:{...consent,scope:'other'}},{consent:{...consent,consent_text_version:'other'}},{consent:{...consent,recorded_at:'invalid'}},{handoffSha:'0'.repeat(64)},{row:{name:'Other',email:'other@example.invalid',phone:null,marketing_consent:0}}])assert.equal(await stage3cAccess(upload(),env(options)),false);
});
test('hold then revision only; duplicate hold, arbitrary reason, approval and external sends denied',async()=>{
 assert.equal(await stage3cAccess(review(),env()),true);
 assert.equal(await stage3cAccess(review('request_revision'),env()),false);
 const held={reviews:[{decision:'hold',reason:STAGE3C.holdReason}]};assert.equal(await stage3cAccess(review('request_revision'),env(held)),true);assert.equal(await stage3cAccess(review(),env(held)),false);
 for(const request of [review('approve'),review('hold',{reason:'Unapproved'}),review('hold',{email:'person@example.com'}),new Request(origin+'/api/crm/assessment-review',{method:'POST',headers:{origin,'content-type':'application/json'},body:'not-json'})])assert.equal(await stage3cAccess(request,env()),false);
 assert.equal(await stage3cAccess(review(),env({status:'rejected'})),false);
 for(const path of ['/api/crm/assessment-approve','/api/crm/communications/send','/api/crm/calendar/events','/api/crm/social-workspace','/api/crm/proposal-lifecycle','/api/crm/bill-text-extract'])assert.equal((await previewApiAccess(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'}),env())).allowed,false);
});
test('normal upload handler retains owner, origin, current consent, late evidence, PDF digest and duplicate checks',()=>{const route=fs.readFileSync(new URL('../../functions/api/crm/assessment-report.ts',import.meta.url),'utf8');for(const text of ['requireOwner(request,env)','Same-origin upload required.','assessmentAiSharingDecision(permission?.details_json).allowed','New customer evidence arrived','crypto.subtle.digest("SHA-256",bytes)','A report is already saved for this handoff.'])assert.ok(route.includes(text),text);});


test('synthetic report status diagnostic is signed-owner-handler GET only in Stage 3C Preview',async()=>{
 const path='/api/crm/assessment-report?enquiry_id='+STAGE3C.enquiry;
 const ok=await previewApiAccess(new Request(origin+path,{method:'GET'}),env());
 assert.deepEqual(ok,{allowed:true,mode:'synthetic_stage3c_report_list'});
 for(const invalid of [
   {url:origin+path,env:env({flag:'disabled'})},
   {url:origin+'/api/crm/assessment-report?enquiry_id=98e40050-b473-4e1e-9046-99f63a1763d4',env:env()},
   {url:origin+path+'&extra=1',env:env()},
   {url:origin+'/api/crm/assessment-report?id='+STAGE3C.enquiry,env:env()},
   {url:origin+path+'&enquiry_id='+STAGE3C.enquiry,env:env()},
   {url:'https://energywithmark.com.au'+path,env:env()},
   {url:origin+path,env:env({consent:{...consent,allowed:false}})},
 ]){
   const denied=await previewApiAccess(new Request(invalid.url,{method:'GET'}),invalid.env);
   assert.equal(denied.allowed,false,invalid.url);
 }
 const source=fs.readFileSync(new URL('../../functions/api/crm/assessment-report.ts',import.meta.url),'utf8');
 assert.match(source,/let diagnosticStage="request_body"/);
 assert.match(source,/diagnosticStage="database_batch"/);
 assert.match(source,/isProjectPreviewHostForDiagnostic\(url.hostname\)/);
 assert.match(source,/diagnostic_stage:safeStage/);
});


test('Stage 3C diagnostic does not shadow Stage 2 synthetic report list',async()=>{
  const earlier="f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9";
  const oldFixture={
    name:"EWM FICTIONAL TEST ACCEPTANCE 28OCT",
    email:"ewm-fictional-acceptance-20261028@example.invalid",
    phone:null,marketing_consent:0,message:"FICTIONAL PREVIEW TEST - NO CONTACT"
  };
  const stage2Env={
    EWM_PREVIEW_STAGE2_READS:"enabled",
    EWM_PREVIEW_STAGE3C_REPORT_REVIEW:"disabled",
    DB:{prepare(sql){
      assert.match(sql,/FROM enquiries WHERE id=\?/);
      return {bind(id){
        assert.equal(id,earlier);
        return {first:async()=>oldFixture};
      }};
    }},
  };
  const path="/api/crm/assessment-report?enquiry_id="+earlier;
  assert.deepEqual(await previewApiAccess(new Request(origin+path),stage2Env),
    {allowed:true,mode:"synthetic_stage2_read"});
  const wrong=await previewApiAccess(new Request(origin+path),env({flag:"disabled"}));
  assert.equal(wrong.allowed,false);
});

test('D1 report insert trigger may count multiple changes without falsely reporting HTTP 503',()=>{
  // First INSERT also updates assessment_report_storage_usage via an AFTER INSERT trigger.
  assert.equal(assessmentReportBatchWasWritten([
    {success:true,meta:{changes:2}},
    {success:true,meta:{changes:1}},
  ]),true);
  assert.equal(assessmentReportBatchWasWritten([
    {success:true,meta:{changes:1}},
    {success:true,meta:{changes:1}},
  ]),true);
  for(const failure of [
    [],
    [{success:true,meta:{changes:2}}],
    [{success:true,meta:{changes:0}},{success:true,meta:{changes:1}}],
    [{success:true,meta:{changes:2}},{success:true,meta:{changes:0}}],
    [{success:false,meta:{changes:2}},{success:true,meta:{changes:1}}],
    [{success:true,meta:{}},{success:true,meta:{changes:1}}],
    [{success:true,meta:{changes:-1}},{success:true,meta:{changes:1}}],
  ])assert.equal(assessmentReportBatchWasWritten(failure),false);
  const handler=fs.readFileSync(new URL('../../functions/api/crm/assessment-report.ts',import.meta.url),'utf8');
  assert.ok(handler.includes('commitAssessmentReport(env.DB,{'));
  const storage=fs.readFileSync(new URL('../../functions/assessment-report-storage-result.mjs',import.meta.url),'utf8');
  assert.ok(storage.includes('assessmentReportBatchWasWritten(results)'));
  assert.ok(storage.includes('assessmentReportCommittedPairMatches(report, audit, expected)'));
  assert.ok(!handler.includes('meta?.changes??0)!==1'));
});
