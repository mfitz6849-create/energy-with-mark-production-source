import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseResearchCsv,researchCsvHeaders} from "../../crm/acquisition/research-csv-import.mjs";
const api=readFileSync(new URL("../../functions/api/crm/acquisition-workspace.ts",import.meta.url),"utf8");
const ui=readFileSync(new URL("../../crm/acquisition/acquisition.js",import.meta.url),"utf8");
test("reviewed CSV preserves commas, quoted newlines, blank permission and UTF8",()=>{
 const rows=parseResearchCsv("organization_name,sector,source_url,source_checked_at,verified_facts,contact_email\n\"Sample, Bakery\",business,https://example.com,2026-10-29,\"Manufactures bread,\nand employs staff\",\n");
 assert.equal(rows.length,1);
 assert.equal(rows[0].organization_name,"Sample, Bakery");
 assert.equal(rows[0].verified_facts,"Manufactures bread,\nand employs staff");
 assert.equal(rows[0].contact_basis,"none");
 assert.equal(rows[0].source_type,"public_business_source");
});
test("refuse unknown fields, missing factual evidence, malformed rows or unclosed quotes",()=>{
 for(const value of ["name,sector\nA,business","organization_name,sector,source_url,source_checked_at,verified_facts,hidden\nA,business,https://x,2026-10-29,fact,secret","organization_name,sector,source_url,source_checked_at,verified_facts\nA,business","organization_name,sector,source_url,source_checked_at,verified_facts\n\"unclosed,business,https://x,2026-10-29,fact"])
 assert.throws(()=>parseResearchCsv(value));
});
test("bulk imports never form campaigns or approve sending and audit every new prospect",()=>{
 assert.match(api,/if\(action==="import_research_batch"\)/);
 assert.match(api,/rows.length>25/);
 assert.match(api,/row.source_type!=="public_business_source"/);
 assert.match(api,/validateProspect\(\{\.\.\.row,contact_basis:/);
 assert.match(api,/INSERT INTO acquisition_prospects/);
 assert.match(api,/type:"research_logged"/);
 assert.match(api,/await env.DB.batch\(statements\)/);
 assert.match(api,/imported_status:"research_only"/);
 assert.match(api,/contacts_emailed:0,campaigns_activated:0/);
 const html=readFileSync(new URL("../../crm/acquisition/advanced/index.html",import.meta.url),"utf8");
 assert.match(html,/<button id="research-csv-import" type="button" disabled>Import reviewed research records<\/button>/);
 assert.match(ui,/Import "\+rows\.length\+" reviewed research records into the existing CRM/);
 assert.match(ui,/for\(let offset=0;offset<rows.length;offset\+=25\)/);
 assert.ok(researchCsvHeaders.includes("contact_address_source_url"));
});

test("the owner workspace cannot certify a separate Worker feature flag from Lark mailbox readiness",()=>{
 assert.match(api,/scheduled_worker_status:"not_independently_verified_from_pages"/);
 assert.match(api,/automatic_sending_verified:false/);
 assert.match(api,/production_worker_switch:"unverified_from_this_request"/);
 const html=readFileSync(new URL("../../crm/acquisition/advanced/index.html",import.meta.url),"utf8");
 assert.match(html,/might send through the separate Production Worker/);
 assert.match(api,/scheduled_worker_status:"not_independently_verified_from_pages",automatic_sending_verified:false,production_worker_switch:"unverified_from_this_request"/);
 assert.match(ui,/This CRM cannot verify that Worker switch/);
 assert.match(ui,/its state is not verified on this page/);
});

test("national research evidence join leaves HOLD email addresses and marketing permission out",async()=>{
 const {reconcileNationalResearch}=await import("../../crm/acquisition/national-research-bridge.mjs");
 const master="Unified ID,Organisation,Country,State / Territory,Reason to Offer Assessment (hypothesis),Potential Overlap,Public Business Email\nNAT-00991,Example Seafood Pty Ltd,Australia,SA,Possible refrigeration,,contact1@seafood.example.org\nNAT-00992,Unknown Co,Australia,VIC,Unverified,,";
 const evidence="Checked date,Unified ID / watch key,Organisation,Evidence type,Original URL,Claim supported / caveat,Source authority,Marketing clearance\n2026-10-30,NAT-00991,Example Seafood Pty Ltd,First party,https://seafood.example.org/about-us,First party confirms seafood processing operations,Company,HOLD";
 const d=new Date("2026-10-30T00:00:00Z");
 assert.throws(()=>reconcileNationalResearch(master.replace("VIC,Unverified,,","VIC,Unverified,"),evidence,d),/wrong number of columns/);
 const ok=reconcileNationalResearch(master,evidence,d);
 assert.equal(ok.rows.length,1);assert.equal(ok.summary.held,1);
 assert.equal(ok.rows[0].contact_email,"");assert.equal(ok.rows[0].contact_basis,"none");assert.equal(ok.summary.lawfully_cleared,0);
 const nonAuthoritative=reconcileNationalResearch(master,evidence.replace(",HOLD",",CLEARED"),d);
 assert.equal(nonAuthoritative.rows[0].contact_email,"");assert.equal(nonAuthoritative.rows[0].contact_basis,"none");assert.equal(nonAuthoritative.summary.lawfully_cleared,0);
 assert.equal(ok.rows[0].source_checked_at,"2026-10-30");assert.match(ok.rows[0].verified_facts,/NAT-00991/);
 assert.equal(reconcileNationalResearch(master,evidence.replace("2026-10-30","2026-01-01"),d).rows.length,0);
 assert.equal(reconcileNationalResearch(master,evidence.replace("Example Seafood Pty Ltd,First party","Other Business,First party"),d).rows.length,0);
});
