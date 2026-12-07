import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("owner CRM supports one narrow focused enquiry outside its 200-row list",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/enquiries.ts",import.meta.url),"utf8");
 assert.match(api,/if \(!\(await isOwnerAccess\(request, env\)\)\) return json\(\{ error: "Owner access required\." \}, 401\)/);
 assert.match(api,/searchParams\.get\("focus_enquiry"\)/);
 assert.match(api,/WHERE e\.id = \?/);
 assert.match(api,/statement\.bind\(focusEnquiry\)\.all<Enquiry>\(\)/);
 assert.match(api,/focused_found:/);
 assert.match(api,/CASE WHEN o\.next_action_at IS NULL THEN 1 ELSE 0 END/);
 assert.match(api,/lower\(o\.stage\) IN \('closed', 'closed_not_proceeding', 'declined', 'complete'\)/);
});
test("both Today priority surfaces navigate to the one focused owner record",()=>{
 const verified=readFileSync(new URL("../../crm/today-summary-view.mjs",import.meta.url),"utf8");
 const plan=readFileSync(new URL("../../crm/today-plan.mjs",import.meta.url),"utf8");
 const crm=readFileSync(new URL("../../crm.js",import.meta.url),"utf8");
 assert.match(verified,/\/crm\/\?focus_enquiry=/);
 assert.match(plan,/window\.location\.assign\("\/crm\/\?focus_enquiry="/);
 assert.match(crm,/fetch\("\/api\/crm\/enquiries\?focus_enquiry="/);
 assert.match(crm,/enquiries = \[focused\.items\[0\], \.\.\.enquiries\]/);
 assert.match(crm,/window\.requestAnimationFrame/);
 assert.match(crm,/focused\.focused_found/);
});
