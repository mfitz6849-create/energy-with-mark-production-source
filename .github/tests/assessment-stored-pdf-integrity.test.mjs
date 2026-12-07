import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {verifyStoredAssessmentPdf} from "../../crm/job/pdf-check.mjs";

const pdf = new TextEncoder().encode("%PDF-1.4\n% safe internal integrity test\n%%EOF\n");
const digest = createHash("sha256").update(pdf).digest("hex");
const metadata = {byte_size:pdf.length,sha256:digest};
const response = (data=pdf,mime="application/pdf",status=200) =>
 new Response(data,{status,headers:{"content-type":mime}});

test("matching exact protected PDF bytes passes one read-only integrity check",async()=>{
 const result=await verifyStoredAssessmentPdf(response(),metadata);
 assert.equal(result.ok,true);
 assert.equal(result.byte_size,pdf.length);
 assert.equal(result.sha256,digest);
});
test("modified PDF is not accepted as the original saved report",async()=>{
 const mutated=pdf.slice();mutated[14]^=1;
 const result=await verifyStoredAssessmentPdf(response(mutated),metadata);
 assert.equal(result.ok,false);
 assert.match(result.reason,/checksum/);
});
test("missing/truncated file and metadata tampering fail closed",async()=>{
 assert.equal((await verifyStoredAssessmentPdf(response(pdf.slice(0,-3)),metadata)).ok,false);
 assert.equal((await verifyStoredAssessmentPdf(response(),{...metadata,byte_size:metadata.byte_size+1})).ok,false);
 assert.equal((await verifyStoredAssessmentPdf(response(),{...metadata,sha256:"x".repeat(64)})).ok,false);
});
test("unauthenticated redirects, HTML, and missing PDF are never accepted",async()=>{
 assert.equal((await verifyStoredAssessmentPdf(response("<html>login</html>","text/html"),metadata)).ok,false);
 assert.equal((await verifyStoredAssessmentPdf(response(pdf,"application/pdf",401),metadata)).ok,false);
 const redirected={status:200,redirected:true,headers:new Headers({"content-type":"application/pdf"})};
 assert.equal((await verifyStoredAssessmentPdf(redirected,metadata)).ok,false);
});
test("guided owner review always verifies the stored bytes before showing approval",async()=>{
 const src=await readFile(new URL("../../crm/job/job.mjs",import.meta.url),"utf8");
 const check=src.indexOf("await verifyStoredAssessmentPdf(downloaded,details.report)");
 const summary=src.indexOf("makeOwnerAssessmentReviewSummary(details.report.manifest)");
 const approval=src.indexOf("Approve this PDF and schedule delivery");
 assert.ok(check>0 && check<summary && summary<approval);
 assert.match(src,/Status: owner_review/);
 assert.match(src,/if\(!pdfCheck\.ok\)throw Error\(pdfCheck\.reason\)/);
 assert.match(src,/savedPdfUrl/);
 assert.match(src,/crypto|verifyStoredAssessmentPdf/);
});
