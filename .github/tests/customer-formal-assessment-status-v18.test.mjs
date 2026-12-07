import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {formalReportSummary} from "../../crm/customers/customer-formal-status.mjs";
const read=p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
const report={id:"11111111-1111-4111-8111-111111111111",status:"owner_review",review_hold:false,created_at:"2026-10-30T04:00:00Z",delivery:[]};
const withReport=(r,available=true)=>({delivery_monitoring_available:available,reports:[r]});
test("private printable worksheet never becomes a formal returned customer report",()=>{
 const x=formalReportSummary({delivery_monitoring_available:true,reports:[]});
 assert.equal(x.kind,"neutral");
 assert.match(x.title,/No formal assessment report returned/);
 assert.match(x.description,/private printable draft/);
 assert.ok(x.actions.some(step=>step.includes("PDF")&&step.includes("JSON manifest")));
 assert.throws(()=>formalReportSummary({}),/could not be read reliably/);
 assert.throws(()=>formalReportSummary(null),/could not be read reliably/);
});
test("formal report review and hold do not imply approval",()=>{
 const review=formalReportSummary(withReport(report));
 assert.equal(review.kind,"review");
 assert.match(review.description,/not evidence of approval or customer delivery/);
 const hold=formalReportSummary(withReport({...report,review_hold:true}));
 assert.equal(hold.kind,"hold");
 assert.match(hold.description,/No approval or delivery is allowed/);
});
test("approval, queue, accepted-by-Lark and a sent label cannot prove a sent confirmation",()=>{
 for(const status of ["approved","sent"]){
  const p=formalReportSummary(withReport({...report,status},false));
  assert.equal(p.kind,"pending");
  assert.doesNotMatch(p.title,/email sent — confirmed/i);
 }
 for(const state of ["queued","sending","accepted_by_lark"]){
  const p=formalReportSummary(withReport({...report,status:"approved",delivery:[{status:state}]}));
  assert.equal(p.kind,"pending");
  assert.match(p.description,/not a verified sent delivery/);
 }
 for(const state of ["uncertain","held","cancelled"]){
  assert.equal(formalReportSummary(withReport({...report,status:"approved",delivery:[{status:state}]})).kind,"hold");
 }
});
test("only a linked sent-confirmed delivery receipt for the latest report counts as confirmed",()=>{
 const delivery={status:"sent_confirmed",sent_confirmed_at:"2026-10-30T12:10:00Z"};
 assert.equal(formalReportSummary(withReport({...report,status:"sent",delivery:[delivery]})).kind,"confirmed");
 assert.notEqual(formalReportSummary(withReport({...report,status:"sent",delivery:[{status:"sent_confirmed"}]})).kind,"confirmed");
 const previous={...report,status:"sent",delivery:[delivery]};
 const latest={...report,id:"22222222-2222-4222-8222-222222222222",status:"owner_review"};
 const p=formalReportSummary({delivery_monitoring_available:true,reports:[latest,previous]});
 assert.equal(p.kind,"review");
 assert.equal(p.count,2);
});
test("customer status is owner-only readback and correctly focuses actual original CRM workflow",async()=>{
 const [html,js,api,style]=await Promise.all(["crm/customers/guide/index.html","crm/customers/customer-guide.mjs","functions/api/crm/assessment-report.ts","crm/customers/customer-guide.css"].map(read));
 for(const id of ["customer-formal-report","customer-formal-status","customer-formal-refresh","customer-formal-explanation","customer-formal-steps","customer-formal-open"])assert.ok(html.includes('id="'+id+'"'),"missing "+id);
 assert.ok(js.includes('request("/api/crm/assessment-report?enquiry_id="+encodeURIComponent(enquiryId))'));
 assert.ok(js.includes('selected?.id!==enquiryId'));
 assert.ok(js.includes('formalStatusVersion++'));
 assert.ok(js.includes("g.original_href"));
 assert.ok((await read("crm/customers/customer-guide-policy.mjs")).includes('original_href:"/crm/?focus_enquiry="'));
 assert.ok(js.includes('void refreshFormalReportStatus(enquiryId)'));
 assert.ok(!js.includes('request("/api/crm/assessment-approve"'));
 assert.ok(!js.includes('method:"POST"'));
 assert.ok(api.includes("requireOwner"));
 assert.ok(style.includes(".customer-formal-status.confirmed"));
});
