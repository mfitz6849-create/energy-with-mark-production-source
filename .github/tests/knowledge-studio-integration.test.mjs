import {readPrivateResearch,privateDataTest} from "./private-research-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseStudioManifest} from "../../crm/library/library-manifest.mjs";
import {validateStudioLibraryItem,heldStudioMetadata} from "../../functions/studio-library-intake.mjs";
import {privateStudioCatalogues,privateStudioTest,originalStudioSource} from "./private-studio-catalogue-audit.mjs";
const {HISTORICAL_KNOWLEDGE_SOURCES,STUDIO_REFERENCE_PACKS,PUBLIC_KNOWLEDGE_SOURCES}=privateStudioCatalogues?.["studio-knowledge-catalog"]?.values||{};
const video={video_id:"EWM_VIDEO_053",title:"Farm solar: one power bill is not the whole year",video_library_path:"/Energy With Mark/Social Media Studio/EWM_VIDEO_053_Farm.mp4",review_status:"PENDING_OWNER_REVIEW",publishing_status:"NOT_PUBLISHED"};
test("actual hourly video manifest is read as a held source, not a media upload or approval",()=>{
 const data=parseStudioManifest(JSON.stringify(video),"EWM_VIDEO_053_Import_Manifest_2026-10-30.json");
 assert.equal(data.length,1);assert.equal(data[0].source_id,"EWM_VIDEO_053");
 assert.equal(validateStudioLibraryItem(data[0]).ok,true);
 const meta=heldStudioMetadata(data[0]);
 assert.match(meta.caveats_json,/NO SCHEDULE, NO PUBLICATION/);
 assert.deepEqual(JSON.parse(meta.research_json),[]);
});
test("actual Batch 06 and V66 source CSV layouts become unique held artwork entries",()=>{
 const h="index,campaign,platform,current_candidate_file,candidate_sha256,import_allowed,publish_allowed\n";
 const csv=h+"0,EWM_B06_01,FACEBOOK_FEED,ARTWORK_CANDIDATES/EWM_B06_01.png,"+"a".repeat(64)+",NO,NO\n";
 const rows=parseStudioManifest(csv,"V64_36_ASSET_APPROVAL_LOCKED_MANIFEST.csv");
 assert.equal(rows.length,1);assert.equal(rows[0].kind,"static_artwork");
 assert.equal(validateStudioLibraryItem(rows[0]).ok,true);
 const c="index,carousel_id,slide,png_filename,png_sha256,owner_approval\n0,EWM_C02,1,EWM_C02_Slide_01.png,"+"b".repeat(64)+",NO\n";
 const next=parseStudioManifest(c,"V66_20_SLIDE_RELEASE_BLOCKED_MANIFEST.csv");
 assert.equal(next[0].source_id,"EWM_C02-S01");assert.equal(validateStudioLibraryItem(next[0]).ok,true);
});
test("source path traversal, unrelated paths, invalid media/hash and repeated IDs are rejected",()=>{
 for(const v of [
 {...parseStudioManifest(JSON.stringify(video),"source.json")[0],library_path:"/Users/sensitive/private.mp4"},
 {...parseStudioManifest(JSON.stringify(video),"source.json")[0],library_path:"/Energy With Mark/Social Media Studio/../../secret.mp4"},
 {...parseStudioManifest(JSON.stringify(video),"source.json")[0],source_sha256:"bad"},
 {...parseStudioManifest(JSON.stringify(video),"source.json")[0],kind:"static_artwork"}
 ])assert.equal(validateStudioLibraryItem(v).ok,false);
 assert.throws(()=>parseStudioManifest("video_id,video_library_path,title\nEWM_VIDEO_053,x,y\nEWM_VIDEO_053,x,y\n","video.csv"));
});
test("production bridge is authenticated and persists only held, reviewable Social records",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/studio-library.ts",import.meta.url),"utf8");
 const page=readFileSync(new URL("../../crm/library/index.html",import.meta.url),"utf8");
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/request\.headers\.get\("origin"\)!==url\.origin/);
 assert.match(api,/VALUES \(\?,1,\?,\?,\?,\?,\?,\?,'held',\?\)/);
 assert.match(api,/ON CONFLICT\(id,revision\) DO NOTHING/);
 assert.doesNotMatch(api,/action\\s*===\\s*["'](?:save_variant|approve_batch|record_provider_report)/);
 assert.match(page,/Original source archives and protected historical references have not been deleted/);
 assert.match(page,/Find older files and research/);
 assert.match(page,/href="\/crm\/social\/#view=files"/);
 assert.match(page,/The existing transfer checks the actual file/);
 assert.match(api,/await loadPrivateStudioCatalogues\(env\.EWM_MEDIA\)/);
});
privateStudioTest(test,"Historical knowledge catalogue preserves official sources and private handling",()=>{
 const publicHub=originalStudioSource("studio-knowledge-catalog");
 assert.match(publicHub,/energy\.gov\.au/);
 assert.match(publicHub,/ACCC|accc\.gov\.au/);
 assert.match(publicHub,/privacy:"internal_only"/);
 assert.match(publicHub,/PUBLIC_KNOWLEDGE_SOURCES/);
});
privateStudioTest(test,"previous knowledge sources are references, not 900 verified published articles",()=>{
 assert.ok(HISTORICAL_KNOWLEDGE_SOURCES.some(x=>x.id==="v5-research"&&x.status==="recovered_900_structured_entries_historical_not_fact_checked"));
 assert.ok(STUDIO_REFERENCE_PACKS.some(x=>x.id==="B06-V64"&&/approval_does_not_transfer/.test(x.status)));
 assert.equal(PUBLIC_KNOWLEDGE_SOURCES.length,5);
});

privateDataTest(test,"900 historical V5 knowledge entries indexed privately without asserting current or public approval",()=>{
 const corpus=JSON.parse(readPrivateResearch("functions/v5-historical-research.json"));
 const endpoint=readFileSync(new URL("../../functions/api/crm/v5-knowledge.ts",import.meta.url),"utf8");
 assert.equal(corpus.research_items.length,900);
 assert.equal(new Set(corpus.research_items.map(x=>x.id)).size,900);
 assert.equal(corpus.source_register.length,24);
 assert.equal(corpus.second_stage_evidence_plan.length,20);
 assert.deepEqual(Object.values(corpus.counts.category_counts),Array(9).fill(100));
 assert.ok(corpus.research_items.every(x=>x.public_approved===false&&x.marketing_send_cleared===false));
 assert.match(endpoint,/requireOwner\(request,env\)/);
 assert.match(endpoint,/public_articles_authorized:0,marketing_contacts_authorized:0/);
 assert.doesNotMatch(endpoint,/\.run\(|\.batch\(/);
});

privateStudioTest(test,"verified Library inventory includes all 45 existing MP4, 36 Batch 06 candidate artworks, and 20 held carousel slides",async()=>{
 const {EXISTING_HELD_STUDIO_SOURCES,INVENTORY_OBSERVED_AT}=privateStudioCatalogues["studio-source-inventory"].values;
 assert.equal(INVENTORY_OBSERVED_AT,"2026-10-30");
 assert.equal(EXISTING_HELD_STUDIO_SOURCES.length,101);
 assert.deepEqual(["video","batch06","carousel"].map(g=>EXISTING_HELD_STUDIO_SOURCES.filter(x=>x.source_group===g).length),[45,36,20]);
 assert.equal(new Set(EXISTING_HELD_STUDIO_SOURCES.map(x=>x.source_id)).size,101);
 assert.ok(EXISTING_HELD_STUDIO_SOURCES.every(x=>validateStudioLibraryItem(x).ok));
 assert.ok(EXISTING_HELD_STUDIO_SOURCES.filter(x=>x.source_group==="video").every(x=>x.source_sha256===""));
 assert.ok(EXISTING_HELD_STUDIO_SOURCES.filter(x=>x.source_group!=="video").every(x=>/^[a-f0-9]{64}$/.test(x.source_sha256)));
 const owner=readFileSync(new URL("../../functions/api/crm/studio-library.ts",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../../crm/library/library.js",import.meta.url),"utf8");
 assert.match(owner,/source_inventory:EXISTING_HELD_STUDIO_SOURCES/);
 assert.match(ui,/source_group===group/);
 assert.match(ui,/setPending\(selected\)/);
});
