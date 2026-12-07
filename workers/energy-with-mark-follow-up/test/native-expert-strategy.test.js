import test from "node:test";
import assert from "node:assert/strict";
import {rankEwmOpportunity} from "../../../functions/native-expert-strategy.mjs";
test("research direction responds to evidence and real replies, not name count alone",()=>{
 const ranked=rankEwmOpportunity([
 {sector:"club",prospects:300,emails:0,consent_supported:0,replies:0},
 {sector:"business",prospects:35,emails:20,consent_supported:5,replies:2},
 {sector:"industrial",prospects:8,emails:4,consent_supported:0,replies:0}
 ]);
 assert.equal(ranked.selected.sector,"business");
 assert.ok(ranked.ranked.every(x=>x.score>=0));
 assert.ok(ranked.selected.rationale.includes("not a sales forecast"));
});
test("no evidence means no claim of consent or contacts",()=>{
 const r=rankEwmOpportunity([{sector:"club",prospects:3,emails:0,consent_supported:0,replies:0}]);
 assert.equal(r.selected.stage,"discover_published_business_contacts");
 assert.equal(r.selected.consent_supported,0);
});