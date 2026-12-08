import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {exactSentFolderMatch,summarizeSentFolderEvidence} from "../../functions/business-overview-email-evidence.mjs";
import {DatabaseSync} from "node:sqlite";

const valid={provider_message_id:"lark-message-1",message_id:"lark-message-1",folder_id:"SENT",
 expected_subject:"Game On funding",sent_subject:"Game On funding",contact_email:"Club@example.org",
 to_json:JSON.stringify([{mail_address:"club@example.org"}])};

test("Sent-folder confirmation requires the same provider ID, recipient and subject",()=>{
 assert.equal(exactSentFolderMatch(valid),true);
 assert.equal(exactSentFolderMatch({...valid,message_id:"different-id"}),false);
 assert.equal(exactSentFolderMatch({...valid,to_json:JSON.stringify([{mail_address:"other@example.org"}])}),false);
 assert.equal(exactSentFolderMatch({...valid,sent_subject:"Different subject"}),false);
 assert.equal(exactSentFolderMatch({...valid,folder_id:"INBOX"}),false);
 assert.equal(exactSentFolderMatch({...valid,to_json:"not-json"}),false);
});

test("Business overview exposes acceptance separately from the synced Sent folder",async()=>{
 const [api,ui]=await Promise.all([
  readFile(new URL("../../functions/api/crm/business-overview.ts",import.meta.url),"utf8"),
  readFile(new URL("../../crm/business/business.mjs",import.meta.url),"utf8")
 ]);
 assert.match(api,/provider_accepted:\{\.\.\.asPair\(deliveries/);
 assert.match(api,/sent_folder_confirmed:metric\(sentFolderCounts/);
 assert.match(api,/m\.message_id=d\.provider_message_id AND m\.folder_id='SENT'/);
 assert.ok(api.includes('AND (${inside("d.sent_at","current")} OR ${inside("d.sent_at","previous")})'));
 assert.match(ui,/Messages accepted by Lark/);
 assert.match(ui,/Messages matched in Lark Sent/);
 assert.doesNotMatch(ui,/Prospecting emails recorded sent/);
});

test("Failed, incomplete, duplicated or mismatched Sent evidence remains unknown rather than zero",()=>{
 const period={current:{start:"2026-11-09T00:00:00Z",end:"2026-11-10T00:00:00Z"},previous:{start:"2026-11-02T00:00:00Z",end:"2026-11-03T00:00:00Z"}};
 const current={...valid,id:"d1",sent_at:"2026-11-09T01:00:00Z"},previous={...valid,id:"d2",sent_at:"2026-11-02T01:00:00Z",message_id:null};
 const accepted={current:1,previous:1},unknown={current:null,previous:null,verified:false};
 assert.deepEqual(summarizeSentFolderEvidence({success:true,results:[current,previous]},period,accepted),{current:1,previous:0,verified:true});
 assert.deepEqual(summarizeSentFolderEvidence({success:true,results:[]},period,{current:0,previous:0}),{current:0,previous:0,verified:true});
 for(const result of [null,{success:false,results:[]},{success:true},{success:true,results:[current]},{success:true,results:[current,current]},{success:true,results:[current,{...previous,sent_at:"invalid"}]}])assert.deepEqual(summarizeSentFolderEvidence(result,period,accepted),unknown);
 assert.deepEqual(summarizeSentFolderEvidence({success:true,results:[current,previous]},period,{current:null,previous:1}),unknown);
});
test("Business totals exclude audit-labelled names and references without excluding real customers",async()=>{
 const api=await readFile(new URL("../../functions/api/crm/business-overview.ts",import.meta.url),"utf8");
 const predicate="e.reference NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'";
 assert.ok(api.includes(predicate));
 const db=new DatabaseSync(":memory:");try{db.exec("CREATE TABLE enquiries(reference TEXT,name TEXT)");const add=db.prepare("INSERT INTO enquiries VALUES(?,?)");add.run("EWM-REAL-1","Genuine");add.run("EWM-REAL-2",null);add.run("EWM-AUDIT-TEST-1","Synthetic");add.run("EWM-OLD-1","EWM-AUDIT-TEST-20261203 Synthetic");assert.equal(db.prepare("SELECT COUNT(*) n FROM enquiries e WHERE "+predicate).get().n,2);}finally{db.close();}
});
