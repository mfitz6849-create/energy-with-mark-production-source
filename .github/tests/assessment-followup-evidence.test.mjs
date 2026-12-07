import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {assessmentFollowUpEvidence} from "../../crm/job/delivery-evidence.mjs";
const sha="a".repeat(64);
const old="2026-10-30T06:00:00.000Z";
const report=(status,delivery=[])=>({status,sha256:sha,delivery});
test("never treat a case stage, queued approval or provider acceptance as Sent confirmation",()=>{
  for(const candidate of [
    null,report("approved"),report("sent"),report("sent",[{status:"accepted_by_lark",sent_confirmed_at:old}]),
    report("sent",[{status:"sent_confirmed",sent_confirmed_at:null}]),
    report("sent",[{status:"sent_confirmed",sent_confirmed_at:"invalid"}]),
    report("sent",[{status:"queued",sent_confirmed_at:old}]),
    {status:"sent",sha256:"broken",delivery:[{status:"sent_confirmed",sent_confirmed_at:old}]}
  ])assert.equal(assessmentFollowUpEvidence(candidate).confirmed,false);
});
test("a matching dated exact-report receipt is required before continuing",()=>{
 const result=assessmentFollowUpEvidence(report("sent",[{status:"sent_confirmed",sent_confirmed_at:old}]));
 assert.equal(result.confirmed,true);
 assert.equal(result.confirmedAt,old);
});
test("synthetic enquiry remains excluded even when fixture claims a Sent receipt",()=>{
 const result=assessmentFollowUpEvidence(report("sent",[{status:"sent_confirmed",sent_confirmed_at:old}]),true);
 assert.equal(result.confirmed,false);
 assert.match(result.reason,/synthetic/);
});
test("a future-dated claimed confirmation cannot allow follow-up",()=>{
 const future=new Date(Date.now()+86400_000).toISOString();
 assert.equal(assessmentFollowUpEvidence(report("sent",[{status:"sent_confirmed",sent_confirmed_at:future}])).confirmed,false);
});
test("guided UI does not advance follow-up from the case row label",async()=>{
 const src=await readFile(new URL("../../crm/job/job.mjs",import.meta.url),"utf8");
 const start=src.indexOf('if(step==="delivery")');
 const end=src.indexOf('if(step==="return")',start);
 const body=src.slice(start,end);
 assert.match(body,/assessmentFollowUpEvidence\(report,isTest\)/);
 assert.match(body,/if\(receipt.confirmed\)/);
 assert.doesNotMatch(body,/caseRow\.key\s*\)/);
 assert.match(body,/No matching Sent-folder receipt was confirmed/);
 assert.match(body,/Check delivery status/);
});
