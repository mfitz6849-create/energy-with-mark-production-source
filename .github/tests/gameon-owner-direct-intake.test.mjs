import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateOwnerDirectGameOnPacket,importOwnerDirectGameOnPreview} from "../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js";
const code=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const good={
 schema:"ewm-gameon-qualified-preview-v2",
 batch_id:"9b74a2e6-3c18-4f52-8d90-6a1e7b43c205",
 source_batch_id:"2d7a4e91-5c38-4f62-9b10-8e6a73d2c945",
 campaign_id:"f6b74e38-48ae-472e-94ac-e4e8075f4102",
 instruction_revision:14,producer_checks_complete:true,contacts:[{business:"Example"}]
};
test("Only structurally valid campaign-specific Game On V2 packets are accepted",()=>{
 assert.equal(validateOwnerDirectGameOnPacket(good).ok,true);
 for(const bad of [
  {...good,schema:"ewm-chatgpt-qualified-outreach-v1"},
  {...good,producer_checks_complete:false},
  {...good,contacts:[]},
  {...good,contacts:Array.from({length:9},()=>({}))},
  {...good,campaign_id:"e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506"},
  {...good,instruction_revision:"14"},
  {...good,source_batch_id:"not-a-uuid"},
  {...good,batch_id:"bad"}
 ])assert.equal(validateOwnerDirectGameOnPacket(bad).ok,false);
});
test("Owner-only direct import fails closed in Preview or without private storage",async()=>{
 assert.equal((await importOwnerDirectGameOnPreview({},good)).status,"storage_unavailable");
 assert.equal((await importOwnerDirectGameOnPreview({EWM_WORKER_PREVIEW:"isolated"},good)).status,"preview_disabled");
 assert.equal((await importOwnerDirectGameOnPreview({},({...good,contacts:[]}))).status,"invalid_gameon_contract");
});
test("Game On owner import retains owner authorization, verification, suppression and no-send guardrails",()=>{
 const api=code("../../functions/api/crm/gameon-preview-import.ts");
 const core=code("../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js");
 const ui=code("../../crm/acquisition/gameon-direct-import.mjs");
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/request\.headers\.get\("origin"\)/);
 assert.match(api,/24576/);
 assert.match(api,/external_emails_sent:0|owner_direct_gameon_processed/);
 assert.match(core,/packet\.instruction_revision!==plan\.revision/);
 assert.match(core,/const verified=validateCompletedOutreach\(item,now\)/);
 assert.match(core,/const policy=await env\.DB\.prepare/);
 assert.match(core,/lower\(trim\(organization_name\)\)=lower\(trim\(\?\)\)/);
 assert.match(core,/external_emails_sent:0/);
 assert.doesNotMatch(core,/owner_direct_gameon_processed[\s\S]*fetch\("https:\/\/open\.larksuite\.com/);
 assert.match(ui,/Game On/);
});
