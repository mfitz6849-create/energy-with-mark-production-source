import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

// Explicit owner safeguard: these four production policy files remain byte-locked.
// Owner-directed reconciliation on 19 November 2026 traced the original baseline
// to approved committed changes, without editing any of the four protected files:
// acquisition-policy: 13 Nov verified copy/CTA update (fc78b09), not consent logic;
// qualified-handoff: 16 Nov owner-secured direct CRM route (2db302f);
// eligibility review: 18 Nov original archived research-ID recognition (8c8008c),
// retaining all existing consent and source checks;
// campaign-autopilot: existing 10 Nov committed policy, unchanged on main.
// Future changes still require a NEW separate owner-authorised source review;
// never weaken this test or automatically calculate expected hashes at runtime.
const LOCKED_POLICY_BLOBS=Object.freeze({
 "functions/acquisition-policy.mjs":"5cf7d776d79d007ff50bfaf5ee47da3249ce884e",
 "workers/energy-with-mark-follow-up/src/chatgpt-qualified-handoff.js":"c03e8bc853a9c09fbfdd00827828a97137788092",
 "functions/acquisition-eligibility-review-policy.mjs":"11d60f110b94ae1783e32bdbfc24c5cc5cf4aecc",
 "functions/campaign-autopilot-policy.mjs":"842faeff30820d1775ad8b892ea4f827a1256e48"
});
const blobHash=source=>{
 const text=source.replace(/\r\n/g,"\n");
 const bytes=Buffer.from(text,"utf8");
 return createHash("sha1").update(Buffer.from("blob "+bytes.length+"\0")).update(bytes).digest("hex");
};
for(const [path,lockedSha] of Object.entries(LOCKED_POLICY_BLOBS))
 test("UNCHANGED contact-ready and approval policy: "+path,()=>{
  const source=readFileSync(new URL("../../"+path,import.meta.url),"utf8");
  assert.equal(blobHash(source),lockedSha,"DO NOT edit previously approved prospecting evidence or eligibility under campaign redesign");
 });
test("New research intake cannot generate a send-approved outreach draft",()=>{
 const file=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/campaign-research-handoff.js",import.meta.url),"utf8");
 assert.doesNotMatch(file,/acquisition_outreach_drafts|INSERT INTO acquisition_prospects|acquisition_events|contact_basis=/i);
 assert.match(file,/status:"research_only_unapproved_for_sending"/);
});
