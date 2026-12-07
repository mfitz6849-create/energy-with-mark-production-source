import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { groupLinkedProperties } from "../../functions/api/crm/property-links-policy.mjs";

test("canonical property links are grouped, deduplicated and bounded", () => {
  const rows = [
    {opportunity_id:"o1",property_id:"p1",property_type:"business",match_status:"owner_verified"},
    {opportunity_id:"o1",property_id:"p1",property_type:"business",match_status:"owner_verified"},
    {opportunity_id:"o1",property_id:"p2",property_type:"farm",match_status:"unverified"},
    {opportunity_id:"o2",property_id:"p3",property_type:"home",match_status:"needs_review"},
  ];
  const grouped = groupLinkedProperties(rows, 1);
  assert.deepEqual(grouped.get("o1").map(x => x.id), ["p1"]);
  assert.deepEqual(grouped.get("o2").map(x => x.id), ["p3"]);
  assert.equal(grouped.get("o1")[0].match_status, "owner_verified");
});
test("owner-only CRM separates verified links from submitted sites while retaining calculator and consent", async () => {
  const api = await readFile(new URL("../../functions/api/crm/enquiries.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../../crm.js", import.meta.url), "utf8");
  assert.match(api, /requireOwner\(request, env\)/);
  assert.match(api, /JOIN properties p ON p.id = x.property_id AND p.person_id = x.person_id/);
  assert.match(api, /linked_properties: linkedPropertiesByOpportunity.get\(item.opportunity_id\)/);
  assert.match(api, /calculator_snapshot: calculatorSnapshot/);
  assert.match(api, /assessmentAiSharingDecision\(item\.assessment_ai_handoff_permission_details_json\)/);
  const policy=await import("../../functions/assessment-ai-handoff.js");
  assert.equal(policy.assessmentAiSharingDecision(JSON.stringify({allowed:false,evidence_source:"customer_withdrew"})).allowed,false);
  assert.equal(policy.assessmentAiSharingDecision("{}").mode,"deidentified_assessment_only");
  assert.match(api, /validateOwnerTaskCompletion/);
  assert.match(ui, /CRM-linked properties/);
  assert.match(ui, /Sites supplied/);
});
