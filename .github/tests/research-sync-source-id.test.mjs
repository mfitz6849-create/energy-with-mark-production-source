import {readPrivateResearch,privateDataTest} from "./private-research-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reconcileNationalResearch} from "../../crm/acquisition/national-research-bridge.mjs";

const source=readPrivateResearch("functions/national-research-snapshot.json")||"null";
const snapshot=JSON.parse(source);
privateDataTest(test,"Run108 source screen accounts for all original rows without claiming marketing eligibility",()=>{
 assert.equal(snapshot.run,108);
 assert.equal(snapshot.counts.retained_source_rows,1929);
 assert.equal(snapshot.counts.evidence_matched_import_candidates,619);
 assert.equal(snapshot.counts.research_rows_held_by_source_screen,1310);
 assert.equal(snapshot.counts.research_holds_unmatched_evidence+snapshot.counts.research_holds_potential_alias,1310);
 assert.equal(snapshot.counts.send_cleared,0);
 assert.equal(snapshot.counts.verified_distinct_legal_organisations,null);
});
test("the existing national evidence matcher suppresses email addresses from imported facts",()=>{
 const master="Unified ID,Organisation,Country,State / Territory,Reason to Offer Assessment (hypothesis),Potential Overlap,Public Business Email\nNAT-00123,Example Bakery,Australia,VIC,Check ovens near info@example.com,,info@example.com";
 const evidence="Checked date,Unified ID / watch key,Organisation,Evidence type,Original URL,Claim supported / caveat,Source authority,Marketing clearance\n2026-10-30,NAT-00123,Example Bakery,First party,https://bakery.example/about,Production ovens and bakery contact owner@example.com appear on the website,Company,HOLD";
 const x=reconcileNationalResearch(master,evidence,new Date("2026-10-30T00:00:00Z"));
 assert.equal(x.rows.length,1);
 assert.equal(x.rows[0].contact_email,"");
 assert.equal(x.rows[0].contact_basis,"none");
 assert.doesNotMatch(x.rows[0].verified_facts,/@/);
 assert.doesNotMatch(x.rows[0].hypotheses,/@/);
 assert.match(x.rows[0].verified_facts,/Research ID NAT-00123/);
});
test("unresolved aliases remain excluded, not silently merged",()=>{
 const master="Unified ID,Organisation,Country,State / Territory,Reason to Offer Assessment (hypothesis),Potential Overlap\nNAT-00123,Example Bakery,Australia,VIC,Check energy bills,possible duplicate";
 const evidence="Checked date,Unified ID / watch key,Organisation,Evidence type,Original URL,Claim supported / caveat,Source authority,Marketing clearance\n2026-10-30,NAT-00123,Example Bakery,First party,https://bakery.example/about,Company has a known bakery production facility,Company,HOLD";
 const x=reconcileNationalResearch(master,evidence,new Date("2026-10-30T00:00:00Z"));
 assert.equal(x.rows.length,0);
 assert.equal(x.summary.reasons.overlap,1);
});
test("server import uses stable source IDs, denies national contacts and checks conflicts",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/acquisition-workspace.ts",import.meta.url),"utf8");
 assert.match(api,/key=nationalId\?"national:"\+nationalId/);
 assert.match(api,/key=nationalId\?"national:"\+nationalId/);
 assert.match(api,/National research import cannot carry contact details/);
 assert.match(api,/p.contact_basis!=="none"/);
 assert.match(api,/p.contact_basis_checked_at/);
 assert.match(api,/National source identity conflicts/);
 assert.match(api,/rows.length>25/);
 assert.match(api,/await env.DB.batch\(statements\)/);
 assert.match(api,/imported_status:"research_only"/);
 assert.match(api,/contacts_emailed:0,campaigns_activated:0/);
});
test("protected research pulse checks real production D1 research-tagged counts",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/research-pulse.ts",import.meta.url),"utf8");
 assert.match(api,/requireOwner/);
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/FROM acquisition_prospects WHERE verified_facts LIKE 'Research ID NAT-%'/);
 assert.match(api,/crm_research_sync/);
 assert.match(api,/unexpected_email_rows/);
 assert.match(api,/worker_research_sync_verified:false/);
 assert.doesNotMatch(api,/onRequestPost/);
});
test("owner displays actual D1 count separately from all Run108 candidate counts",()=>{
 const client=readFileSync(new URL("../../crm/shared/research-pulse.mjs",import.meta.url),"utf8");
 assert.match(client,/distinct national research IDs currently recorded in the production CRM/);
 assert.match(client,/source\/alias holds/);
 assert.match(client,/earlier runs may be included|Older runs may be included/);
 assert.match(client,/original protected national import/);
 assert.doesNotMatch(client,/method\s*:\s*["'](?:POST|PATCH|PUT|DELETE)["']/);
});
