import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {checkedSourceNote,missingCheckNote,appendOwnerNote} from "../../crm/customers/customer-draft-notes.mjs";
const read=path=>readFile(new URL("../../"+path,import.meta.url),"utf8");
const sha="a".repeat(64),other="b".repeat(64);
const valid={
 source_documents:[{id:"bill-1",sha256:sha,filename:"Electricity account.pdf"}],
 verified_bill_facts:[
  {field:"billed_days",value:"365",source_sha256:sha},
  {field:"total_amount_due",value:"$5,250.70",source_sha256:sha},
  {field:"total_usage_kwh",value:"16785.25",source_sha256:sha},
  {field:"retailer",value:"Sample Retailer",source_sha256:sha}
 ],
 evidence_quality:{unresolved_questions:["Check complete source pages and tariffs.","Confirm any operating hours and seasonal loads."]}
};
test("source notes use reviewed individual source fields without inventing calculations",()=>{
 const note=checkedSourceNote(valid);
 assert.ok(note.includes("Electricity account.pdf"));
 assert.ok(note.includes("Days billed: 365"));
 assert.ok(note.includes("Total amount due: $5,250.70"));
 assert.ok(note.includes("Electricity used: 16785.25"));
 assert.match(note,/Only these listed fields have source-review evidence/);
 assert.match(note,/No savings, system size or final price is confirmed/);
 assert.ok(!note.includes("annual_savings")&&!note.includes("payback"));
});
test("notes refuse multiple files, stale source hashes or missing checked source facts",()=>{
 assert.equal(checkedSourceNote({...valid,source_documents:[...valid.source_documents,{id:"bill-2",sha256:other}]}),null);
 assert.equal(checkedSourceNote({...valid,verified_bill_facts:valid.verified_bill_facts.map(f=>({...f,source_sha256:other}))}),null);
 assert.equal(checkedSourceNote({...valid,verified_bill_facts:[]}),null);
 assert.equal(checkedSourceNote({source_documents:[],verified_bill_facts:[]}),null);
});
test("missing checks stay clearly labelled as incomplete, optional and editable",()=>{
 const x=missingCheckNote(valid);
 assert.ok(x.startsWith("Checks still to complete before making a recommendation:"));
 assert.match(x,/These items are not confirmed facts/);
 assert.ok(x.includes("Check complete source pages and tariffs."));
 assert.equal(missingCheckNote({...valid,evidence_quality:{unresolved_questions:[]}}),null);
});
test("append retains the owner's prior notes and never silently overwrites or duplicates",()=>{
 const add=checkedSourceNote(valid);
 const first=appendOwnerNote("Owner's reviewed notes",add);
 assert.equal(first.ok,true);
 assert.ok(first.value.startsWith("Owner's reviewed notes"));
 const second=appendOwnerNote(first.value,add);
 assert.equal(second.ok,false);
 assert.equal(second.value,first.value);
 const tooLong=appendOwnerNote("a".repeat(3590),add);
 assert.equal(tooLong.ok,false);
 assert.equal(tooLong.value.length,3590);
});
test("private UI offers the note helpers only after selecting eligible owner-protected evidence",async()=>{
 const [html,js,draft,api,styles]=await Promise.all([
 "crm/customers/guide/index.html","crm/customers/customer-guide.mjs",
 "crm/customers/customer-draft-prep.mjs","functions/api/crm/assessment-brief.ts",
 "crm/customers/customer-guide.css"].map(read));
 for(const id of ["customer-draft-use-source","customer-draft-use-questions","customer-draft-helper-status"])assert.ok(html.includes('id="'+id+'"'));
 assert.ok(js.includes('checkedSourceNote,missingCheckNote,appendOwnerNote'));
 assert.ok(js.includes('brief.record?.enquiry_id!==selected.id'));
 assert.ok(js.includes('!draftEligibilityFromBrief(brief).allowed'));
 assert.ok(js.includes('currentEnergyBrief=null;'));
 assert.ok(js.includes('owner_checked'));
 assert.ok(!js.includes('method:"POST"'));
 assert.ok(draft.includes('bill_storage_consent!==true')&&draft.includes('service_response_consent!==true'));
 assert.ok(api.includes('requireOwner(request, env)'));
 assert.ok(styles.includes('.customer-draft-helper'));
});
