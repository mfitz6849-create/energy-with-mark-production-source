import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
const read=path=>readFile(new URL("../../"+path,import.meta.url),"utf8");
test("private transfer status is read-only and hides resolved errors without erasing the audit",async()=>{
 const s=await read("functions/api/crm/internal-transfer-status.ts");
 assert.match(s,/onRequestGet/);
 assert.doesNotMatch(s,/onRequestPost|DELETE FROM ewm_internal_transfer_errors/);
 assert.match(s,/WHERE NOT EXISTS \(SELECT 1 FROM ewm_internal_transfer_receipts r/);
 assert.match(s,/WHERE EXISTS \(SELECT 1 FROM ewm_internal_transfer_receipts r/);
 assert.match(s,/r\.state IN \('held','verified_private'\)/);
 for(const x of ["social_videos_verified_private","social_artwork_verified_private",
  "social_packages_held","knowledge_hub_files_held","research_files_received_held",
  "unresolved_transfer_error_records"])assert.ok(s.includes(x),x);
 assert.match(s,/approvals_granted:0,emails_sent:0,social_posts_published:0/);
});
test("My Business and owner area summaries link to existing reviews without issuing actions",async()=>{
 const [business,health,client]=await Promise.all([
  read("crm/business/index.html"),read("crm/system-health/index.html"),
  read("crm/shared/internal-transfer-status.mjs")]);
 assert.match(business,/href="\/crm\/system-health\/">System health and file transfers/);
 assert.doesNotMatch(business,/data-ewm-private-transfer-status|internal-transfer-status\.mjs/);
 assert.match(health,/data-ewm-private-transfer-status/);
 assert.match(health,/internal-transfer-status\.mjs/);
 assert.match(client,/\/api\/crm\/internal-transfer-status/);
 assert.match(client,/\/crm\/social\/#view=review/);
 assert.match(client,/\/crm\/library\//);
 assert.match(client,/\/crm\/acquisition\//);
 assert.doesNotMatch(client,/method:\s*["']POST|approve_batch|publish_post|send_email/);
 assert.match(client,/document\.createElement\("a"\)/);
});
