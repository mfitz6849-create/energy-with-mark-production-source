import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openSolarLink,safeEmailIntro,validatedAiSummary,lifecycleStage,proposalEmailTail} from "../../functions/proposal-presentation-policy.mjs";
const src=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("Only genuine secure OpenSolar links are accepted, no phishing or internal origins",()=>{
 assert.ok(openSolarLink("https://app.opensolar.com/projects/123"));
 assert.ok(openSolarLink("https://proposal.opensolar.com/customer/xyz"));
 assert.ok(openSolarLink("https://app.opensolar.com/#/customer/proposal"));
 for(const bad of ["http://app.opensolar.com/project","https://opensolar.com.evil.example/file","https://user:pass@opensolar.com/x","https://localhost/x","","javascript:alert(1)"])assert.equal(openSolarLink(bad),null,bad);
});
test("A safe template introduces a proposal and never invents a price or deposit",()=>{
 const url="https://app.opensolar.com/customer/proposal";
 const body=safeEmailIntro({firstName:"Taylor Smith",customerUrl:url});
 assert.match(body,/Hi Taylor/);
 assert.ok(body.includes(url));
 assert.match(body,/signing/);
 assert.match(body,/deposit applies/);
 assert.match(body,/no purchase obligation/i);
 assert.match(body,/talk you through the proposal personally/);
 assert.doesNotMatch(body,/\$\s*\d+/);
});
test("AI summary only retains figures present verbatim in extracted PDF evidence",()=>{
 assert.equal(validatedAiSummary("The proposed 6.6 kW solar array is outlined in your proposal.","A 6.6 kW solar system has been quoted." )?.includes("6.6"),true);
 assert.equal(validatedAiSummary("The proposal guarantees $8,000 in savings.","4.4 kW solar"),null);
 assert.equal(validatedAiSummary("This package costs $21,000.","Quote $17,000"),null);
 assert.equal(validatedAiSummary("Visit https://suspicious.example for savings.","Proposal summary"),null);
});
test("Owner journey only moves to Class A after actual acceptance",()=>{
 const base={email_subject:"Your proposal",email_body:"Body",send_status:"not_sent",accepted_at:null,class_a_status:"not_recorded"};
 assert.equal(lifecycleStage(null),"not_uploaded");
 assert.equal(lifecycleStage({...base,email_subject:null}),"prepare_email");
 assert.equal(lifecycleStage(base),"review_email");
 assert.equal(lifecycleStage({...base,send_status:"sending"}),"send_uncertain");
 assert.equal(lifecycleStage({...base,send_status:"accepted_by_lark"}),"customer_discussion");
 assert.equal(lifecycleStage({...base,send_status:"accepted_by_lark",accepted_at:"2026-11-09"}),"class_a_check");
 assert.equal(lifecycleStage({...base,send_status:"accepted_by_lark",accepted_at:"2026-11-09",class_a_status:"no_issue_reported"}),"post_contract_follow_up");
 assert.equal(lifecycleStage({...base,send_status:"accepted_by_lark",accepted_at:"2026-11-09",class_a_status:"issue_reported"}),"class_a_issue");
});
test("Private customer-linked PDF and one-owner-approval endpoints preserve send permissions",()=>{
 const upload=src("functions/api/crm/proposal-presentation.ts");
 const send=src("functions/api/crm/proposal-presentation-send.ts");
 const pdf=src("functions/api/crm/proposal-presentation-file.ts");
 const schema=src("migrations/0034_customer_proposal_presentation.sql");
 assert.match(schema,/UNIQUE\(enquiry_id,pdf_sha256,customer_proposal_url\)/);
 assert.match(schema,/REFERENCES enquiries\(id\)/);
 assert.match(upload,/requireOwner/);
 assert.match(upload,/pdf_r2_key/);
 assert.match(upload,/EWM_MEDIA\.put/);
 assert.match(upload,/email_generation/);
 assert.match(upload,/class_a_status/);
 assert.match(upload,/owner_confirmed:true/);
 assert.match(upload,/formal_engineering_acknowledgement:false/);
 assert.match(pdf,/requireOwner/);
 assert.match(pdf,/SHA-256/);
 assert.match(send,/approved!==true/);
 assert.match(send,/contact_consent!==1/);
 assert.match(send,/do_not_contact!==0/);
 assert.match(send,/contact_preference!=="email"/);
 assert.match(send,/UPDATE proposal_presentations SET send_status='sending'/);
 assert.match(send,/send_status='uncertain'/);
 assert.match(send,/Content-Disposition: attachment/);
 assert.match(send,/accepted_by_lark/);
 assert.match(send,/Synthetic test addresses cannot be sent proposals/);
});
test("Owner page uses one job and retains specialist evidence forms separately",()=>{
 const page=src("crm/proposals/index.html");
 const ui=src("crm/proposals/proposal-sales.mjs");
 for(const id of ["proposal-simple-upload","proposal-simple-email","proposal-simple-accept","proposal-classa-no-issue","proposal-classa-issue-form","proposal-specialist-tools","proposal-workspace-tools"])
  assert.ok(page.includes('id="'+id+'"'),id);
 assert.ok(page.includes("Approve &amp; send email and PDF"));
 assert.match(page,/owner-ui\.css/);
 assert.match(ui,/if\(!busy&&!preparing\.has\(p\.id\)\)/);
 assert.match(ui,/if\(active\?\.stage==="prepare_email"\)draw\(\)/);
 assert.match(ui,/saved proposal version/);
});
test("Original pre-contract Class A review is not required by legacy approval path",()=>{
 const lifecycle=src("functions/api/crm/proposal-lifecycle.ts");
 const prepare=lifecycle.slice(lifecycle.indexOf('if (parsed.value.action === "ready_to_send")'),lifecycle.indexOf('if (!proposalCustomerContactPermitted(',lifecycle.indexOf('if (parsed.value.action === "ready_to_send")')));
 assert.ok(!prepare.includes("matchingQualifiedProposalReview"));
 const oldClient=src("crm/proposals/proposals.js");
 assert.ok(oldClient.includes('lifecycleCanPrepare && Boolean(versionDraft)'));
 assert.ok(!oldClient.includes('lifecycleCanPrepare && Boolean(versionDraft) && Boolean(versionReview)'));
});
test("Project milestones accept owner-recorded no-issue status without falsely calling it engineering approval",()=>{
 const ms=src("functions/api/crm/project-milestones.ts");
 const guide=src("crm/proposals/project-guide-policy.mjs");
 assert.ok(ms.includes('postContract?.class_a_status==="no_issue_reported"'));
 assert.ok(ms.includes('proposal_presentations WHERE enquiry_id=? AND internal_project_ref=?'));
 assert.ok(guide.includes("Class A post-contract status recorded"));
 assert.ok(!guide.includes('else if(!review)stage="classA"'));
});
test("Saved PDF can be located in the existing private customer record",()=>{
 const customer=src("functions/api/crm/customer-relationships.ts");
 const page=src("crm/customer/index.html");
 const ui=src("crm/customer/customer-record.mjs");
 assert.match(customer,/proposal_presentations pp JOIN enquiries e/);
 assert.match(page,/id="customer-proposals"/);
 assert.match(ui,/\/api\/crm\/proposal-presentation-file\?id=/);
});
