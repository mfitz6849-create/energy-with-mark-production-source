import test from "node:test";
import assert from "node:assert/strict";
import {collectOwnerWork} from "../../../crm/today/whole-day-policy.mjs";
test("routine proposal readbacks and provider diagnostics stay with specialists",()=>{
 const work={ordered_plan:{items:[]},source_failures:[]};
 const agents={source_failures:[],queue:[
  {id:"proposal:1",source:"proposals",source_id:"1",title:"Check provider receipt",approval:"provider_and_customer_readback"},
  {id:"diagnostic:1",source:"diagnostics",source_id:"1",title:"Diagnose source",approval:"internal_review_only"},
  {id:"integration:1",source:"integrations",source_id:"lark-mail",title:"Check Lark",approval:"credential_and_provider_confirmation",detail:"Recorded connection state: connected. A background check is stale."},
  {id:"finance:1",source:"finance",source_id:"1",title:"Verify commission evidence",approval:"owner_verified_payment_and_commission_evidence"}
 ]};
 const result=collectOwnerWork(work,agents,{items:[]},"2026-11-02");
 assert.equal(result.owner.some(x=>x.source==="proposals"),false);
 assert.equal(result.owner.some(x=>x.source==="diagnostics"),false);
 assert.equal(result.owner.some(x=>x.source==="integrations"),false);
 assert.ok(result.owner.some(x=>x.source==="finance"));
 assert.equal(result.delegated.length,3);
});
test("actual expired owner credentials still interrupt Today",()=>{
 const result=collectOwnerWork({ordered_plan:{items:[]}},{source_failures:[],queue:[
 {id:"integration:reauth",source:"integrations",source_id:"lark-mail",title:"Reconnect mail",approval:"credential_and_provider_confirmation",detail:"Recorded connection state: reauthorization_required"}
 ]},{items:[]},"2026-11-02");
 assert.ok(result.owner.some(x=>x.source==="integrations"));
});