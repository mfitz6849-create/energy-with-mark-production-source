import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
const {EXISTING_HELD_STUDIO_SOURCES,INVENTORY_OBSERVED_AT}=privateStudioCatalogues?.["studio-source-inventory"]?.values||{};
import {validateStudioLibraryItem} from "../../functions/studio-library-intake.mjs";
import {parseStudioManifest} from "../../crm/library/library-manifest.mjs";
const {RECENT_HELD_STUDIO_CANDIDATES,RECENT_LIBRARY_SOURCE_OBSERVED_AT}=privateStudioCatalogues?.["studio-recent-library-candidates"]?.values||{};
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
privateStudioTest(test,"all earlier verified-source references can enter safely as HELD without duplicate IDs",()=>{
 assert.equal(INVENTORY_OBSERVED_AT,"2026-10-30");
 assert.equal(EXISTING_HELD_STUDIO_SOURCES.length,101);
 assert.equal(new Set(EXISTING_HELD_STUDIO_SOURCES.map(r=>r.source_id)).size,101);
 const groups=Object.groupBy(EXISTING_HELD_STUDIO_SOURCES,r=>r.source_group);
 assert.equal(groups.video.length,45);
 assert.equal(groups.batch06.length,36);
 assert.equal(groups.carousel.length,20);
 for(const record of EXISTING_HELD_STUDIO_SOURCES)
  assert.equal(validateStudioLibraryItem(record).ok,true,record.source_id);
});
test("latest video or image intake manifest stays held and does not inherit approvals",()=>{
 const entry={kind:"video",source_id:"EWM_VIDEO_073",title:"Solar Hot Water Timing",
  library_path:"/Energy With Mark/Social Media Studio/EWM_VIDEO_073.mp4",asset_member:"",
  source_sha256:"a".repeat(64)};
 const text=JSON.stringify({schema:"ewm-studio-intake-v1",items:[entry]});
 assert.deepEqual(parseStudioManifest(text,"EWM_STUDIO_INTAKE_VIDEO_073.json"),[entry]);
 assert.equal(validateStudioLibraryItem(entry).ok,true);
 const api=read("../../functions/api/crm/studio-library.ts");
 assert.match(api,/status.*held/);
 assert.match(api,/asset_bytes_imported:0/);
 assert.match(api,/posts_scheduled:0,posts_published:0/);
 assert.match(api,/Same-origin owner action required/);
});
test("simple Social home has an existing media inbox and explicit owner-confirmed import",()=>{
 const h=read("../../crm/social/index.html");
 const js=read("../../crm/social/production-inbox.mjs");
 assert.match(h,/id="studio-production-inbox"/);
 assert.match(h,/id="studio-inbox-manifest"/);
 assert.match(h,/id="studio-inbox-manifest-import"/);
 assert.match(h,/id="studio-inbox-copy-fallback"/);
 assert.match(h,/production-inbox.mjs/);
 assert.match(js,/window\.confirm/);
 assert.match(js,/intake_library_candidates/);
 assert.match(js,/items:batches\[i\]/);
 assert.match(js,/Copy review instructions/);
 assert.match(js,/No scheduling or publishing/);
 assert.match(js,/credentials:"same-origin"/);
 assert.doesNotMatch(js,/createScheduledPost|publishTo|uploadVideo/);
});

privateStudioTest(test,"latest studio catalogued media sources remain source-checked and held-only",()=>{
 assert.match(RECENT_LIBRARY_SOURCE_OBSERVED_AT,/^2026-11-0[6-9]$/);
 assert.ok(RECENT_HELD_STUDIO_CANDIDATES.length>=18);
 assert.ok(RECENT_HELD_STUDIO_CANDIDATES.filter(x=>x.kind==="video").length>=3);
 assert.ok(RECENT_HELD_STUDIO_CANDIDATES.filter(x=>x.kind==="static_artwork").length>=15);
 assert.equal(new Set(RECENT_HELD_STUDIO_CANDIDATES.map(x=>x.source_id)).size,RECENT_HELD_STUDIO_CANDIDATES.length);
 for(const candidate of RECENT_HELD_STUDIO_CANDIDATES){
  assert.equal(validateStudioLibraryItem(candidate).ok,true,candidate.source_id);
  assert.match(candidate.intake_file,/^EWM_.*\.(?:json|zip)$/);
 }
 const api=read("../../functions/api/crm/studio-library.ts");
 assert.match(api,/recent_source_candidates/);
 assert.match(api,/registeredIds\.has\(stable\)/);
 assert.match(api,/media_bytes_transferred:false/);
 const ui=read("../../crm/social/production-inbox.mjs");
 const html=read("../../crm/social/index.html");
 assert.match(html,/id="studio-import-recent"/);
 assert.match(ui,/recent\.filter\(v=>!v\.registered&&v\.eligible_for_owner_intake===true\)/);
 assert.match(ui,/genuine recent Library media sources/);
});
