import { hasAssessmentAiHandoffConsent } from './assessment-ai-handoff.js';
import { validateReturnedAssessmentManifest } from './assessment-report-quality.mjs';
import { isProjectPreviewHost } from './preview-d1-isolation.mjs';

export const STAGE3C = Object.freeze({
  enquiry: '027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224',
  handoff: 'facb10f0-121a-47bc-abb7-2d796abb53b1',
  handoffSha: '021d6a2b50c823429e4067b2a0751a4871b5c359403f136a321293fdd7d90190',
  pdfSha: '48b13d3f2c99b7c2ceffdcf5175fd0bc7e0563b004dc4f5f2a65c8d338f217ca',
  pdfBytes: 3417,
  manifestSha: 'fb66345450575d6ecdd335d565eab2d2a331be4b25d9e0301bd8e05d553bdf23',
  manifestCanonicalSha: 'c1eb2244099e18d17764975db354eae2b5c84e2d4664d462236966f28a68a96c',
  marker: 'EWM STAGE3C FICTIONAL TEST ONLY',
  holdReason: 'EWM STAGE3C FICTIONAL TEST ONLY - HOLD FOR EVIDENCE',
  revisionReason: 'EWM STAGE3C FICTIONAL TEST ONLY - REQUEST REVISION',
});
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
const stringHash=text=>digest(new TextEncoder().encode(text));
async function limited(request,max){const reader=request.body?.getReader();if(!reader)throw Error('body missing');const chunks=[];let n=0;for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){void reader.cancel().catch(()=>{});throw Error('body limit');}chunks.push(value);}const bytes=new Uint8Array(n);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return bytes;}
async function fixtureIdentity(env){
  const row=await env.DB.prepare('SELECT name,email,phone,message,marketing_consent,interest FROM enquiries WHERE id=? LIMIT 1').bind(STAGE3C.enquiry).first();
  if(row?.name!=='EWM FICTIONAL TEST ASSESSMENT'||row.email!=='ewm-fictional-assessment-stage3b@example.invalid'||row.phone!==null||Number(row.marketing_consent)!==0||row.interest!=='Free personal energy assessment'||!String(row.message).startsWith('FICTIONAL PREVIEW TEST - NO CONTACT'))return false;
  const consent=await env.DB.prepare("SELECT details_json FROM activity_events WHERE enquiry_id=? AND event_type='customer_assessment_chatgpt_handoff_permission' ORDER BY occurred_at DESC,id DESC LIMIT 1").bind(STAGE3C.enquiry).first();
  if(!hasAssessmentAiHandoffConsent(consent?.details_json))return false;
  const handoffs=await env.DB.prepare("SELECT details_json,occurred_at FROM activity_events WHERE enquiry_id=? AND event_type='assessment_chatgpt_handoff_prepared' ORDER BY occurred_at DESC,id DESC LIMIT 100").bind(STAGE3C.enquiry).all();
  const handoff=(handoffs.results||[]).find(event=>{try{const d=JSON.parse(event.details_json);return d.handoff_id===STAGE3C.handoff&&d.payload_sha256===STAGE3C.handoffSha&&d.automatic_external_send===false&&Number.isFinite(Date.parse(event.occurred_at));}catch{return false;}});
  if(!handoff)return false;
  const stale=await env.DB.prepare("SELECT 1 AS stale WHERE EXISTS(SELECT 1 FROM bill_documents WHERE enquiry_id=? AND julianday(created_at)>julianday(?)) OR EXISTS(SELECT 1 FROM activity_events WHERE enquiry_id=? AND event_type IN ('customer_bill_documents_received','owner_bill_document_removed') AND julianday(occurred_at)>julianday(?)) OR EXISTS(SELECT 1 FROM lark_mail_messages m JOIN enquiries e ON e.person_id=m.person_id WHERE e.id=? AND m.received_at IS NOT NULL AND lower(trim(m.from_email))=lower(trim(e.email)) AND julianday(m.received_at)>julianday(?)) LIMIT 1").bind(STAGE3C.enquiry,handoff.occurred_at,STAGE3C.enquiry,handoff.occurred_at,STAGE3C.enquiry,handoff.occurred_at).first();
  return !stale;
}
export function isStage3cReportContext(url,env,enquiry,handoff,sha){return isProjectPreviewHost(new URL(url).hostname)&&env?.EWM_PREVIEW_STAGE3C_REPORT_REVIEW==='enabled'&&enquiry===STAGE3C.enquiry&&handoff===STAGE3C.handoff&&sha===STAGE3C.pdfSha;}
// Observational Stage 3C diagnostic: never writes or returns any real-customer data.
export async function stage3cReadReportList(url,env){
  if(env?.EWM_PREVIEW_STAGE3C_REPORT_REVIEW!=='enabled'||
     !isProjectPreviewHost(url.hostname)||
     url.pathname!=='/api/crm/assessment-report'||
     url.searchParams.size!==1||
     url.searchParams.get('enquiry_id')!==STAGE3C.enquiry)return false;
  try { return await fixtureIdentity(env); } catch { return false; }
}
export async function stage3cAccess(request,env){
  const url=new URL(request.url);
  if(env?.EWM_PREVIEW_STAGE3C_REPORT_REVIEW!=='enabled'||!isProjectPreviewHost(url.hostname)||request.method!=='POST'||url.search||request.headers.get('origin')!==url.origin)return false;
  try{
    if(url.pathname==='/api/crm/assessment-report'){
      if(!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;'))return false;
      const raw=await limited(request.clone(),64000);
      const form=await new Request(url,{method:'POST',headers:request.headers,body:raw}).formData();
      const entries=[...form.entries()];const keys=new Set(entries.map(([key])=>key));
      if(entries.length!==4||keys.size!==4||[...keys].some(k=>!['enquiry_id','handoff_id','report','manifest'].includes(k))||form.get('enquiry_id')!==STAGE3C.enquiry||form.get('handoff_id')!==STAGE3C.handoff)return false;
      const pdf=form.get('report'),manifest=form.get('manifest');
      if(!(pdf instanceof File)||!(manifest instanceof File)||pdf.type!=='application/pdf'||manifest.type!=='application/json'||pdf.size!==STAGE3C.pdfBytes||manifest.size>12000)return false;
      if(await digest(await pdf.arrayBuffer())!==STAGE3C.pdfSha||await digest(await manifest.arrayBuffer())!==STAGE3C.manifestSha)return false;
      const content=JSON.parse(await manifest.text());
      if(content.handoff_id!==STAGE3C.handoff||content.handoff_sha256!==STAGE3C.handoffSha||content.synthetic_test_marker!==STAGE3C.marker||!validateReturnedAssessmentManifest(content).ok)return false;
      return await fixtureIdentity(env);
    }
    if(url.pathname==='/api/crm/assessment-review'){
      if(!request.headers.get('content-type')?.toLowerCase().includes('application/json'))return false;
      const body=JSON.parse(new TextDecoder().decode(await limited(request.clone(),4096)));
      if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==3||Object.keys(body).some(k=>!['report_id','decision','reason'].includes(k))||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.report_id??'')||!['hold','request_revision'].includes(body.decision)||body.reason!==(body.decision==='hold'?STAGE3C.holdReason:STAGE3C.revisionReason))return false;
      const row=await env.DB.prepare('SELECT id,enquiry_id,handoff_id,handoff_sha256,sha256,byte_size,file_bytes,manifest_json,status FROM assessment_reports WHERE id=? LIMIT 1').bind(body.report_id).first();
      if(row?.enquiry_id!==STAGE3C.enquiry||row.handoff_id!==STAGE3C.handoff||row.handoff_sha256!==STAGE3C.handoffSha||row.sha256!==STAGE3C.pdfSha||row.byte_size!==STAGE3C.pdfBytes||row.status!=='owner_review'||await digest(new Uint8Array(row.file_bytes))!==STAGE3C.pdfSha)return false;
      const manifest=JSON.parse(row.manifest_json);if(manifest.report_sha256!==STAGE3C.pdfSha)return false;delete manifest.report_sha256;
      if(await stringHash(JSON.stringify(manifest))!==STAGE3C.manifestCanonicalSha||!validateReturnedAssessmentManifest(manifest).ok||!await fixtureIdentity(env))return false;
      const events=await env.DB.prepare("SELECT details_json FROM activity_events WHERE enquiry_id=? AND event_type='assessment_report_owner_review_decision' ORDER BY occurred_at DESC,id DESC").bind(STAGE3C.enquiry).all();
      const reviews=(events.results||[]).flatMap(x=>{try{return [JSON.parse(x.details_json)];}catch{return [];}}).filter(x=>x.report_id===body.report_id);
      if(reviews.some(x=>x.decision===body.decision))return false;
      return body.decision==='hold'?reviews.length===0:reviews.length===1&&reviews[0].decision==='hold'&&reviews[0].reason===STAGE3C.holdReason;
    }
  }catch{return false;}
  return false;
}
