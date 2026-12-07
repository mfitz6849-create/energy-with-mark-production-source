import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {searchMediaRecords,getPrivateMediaIndex} from "../../crm/shared/media-file-index.mjs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("Library is an owner-only Today-style search/archive, not a duplicate media import workspace",()=>{
 const page=read("crm/library/index.html");
 for(const text of ['id="native-knowledge"','id="v5-search-title"','id="library-media-archive"',
  'href="/crm/social/#view=files"','href="/crm/agents/#knowledge-search"',
  'href="/crm/customers/"','/crm/shared/owner-ui.css?v=20261109-unified2',
  '/crm/shared/owner-ui.js?v=20261109-unified1','/crm/owner-simple.css?'])
  assert.ok(page.includes(text),text);
 assert.ok(!page.includes('src="/crm/library/library.js'));
 for(const old of ['id="library-import"','id="library-file"','id="existing-videos"','id="existing-batch06"'])
  assert.ok(!page.includes(old),old);
 assert.match(page,/held.*scheduled production Worker/);
 assert.match(page,/does not retrieve file bytes or publish anything/);
});
test("Social is the sole everyday media file finder with verified previews and one-click missing original actions",()=>{
 const page=read("crm/social/index.html"),ui=read("crm/social/media-file-finder.mjs");
 for(const id of ["ewm-social-file-finder","ewm-file-search","ewm-file-type","ewm-file-results",
  "ewm-file-more","ewm-file-status"])assert.ok(page.includes('id="'+id+'"'),id);
 for(const type of ["files","video-file","artwork-file"])assert.ok(page.includes('data-ewm-open="'+type+'"'),type);
 assert.match(ui,/getPrivateMediaIndex/);
 assert.match(ui,/if\(item\.hosted&&item\.preview_url\)/);
 assert.match(ui,/source reference only/);
 assert.match(ui,/openTransfer\(item.kind\)/);
 assert.match(ui,/item.transfer_available\&\&!item.blocked/);
 assert.doesNotMatch(ui,/fetch\(.+POST|\.innerHTML\s*=/s);
});
test("Private-media lookup never mistakes a source name or old approval for actual stored media",()=>{
 const source=read("crm/shared/media-file-index.mjs");
 for(const term of ["/api/crm/studio-library","/api/crm/media-staging","/api/crm/artwork-staging",
  'x.hosted===true&&Boolean(preview)','registered:true,hosted:false',
  'verified_hosted','reference_only'])
   assert.ok(source.includes(term),term);
 assert.ok(!source.includes('fetch("/api/crm/studio-library",{method:"POST"'));
 assert.ok(!source.includes('approved:true'));
 const items=[
  {kind:"video",title:"Flat roof solar",source_id:"EWM_VIDEO_085",hosted:false,filename:"old.mp4"},
  {kind:"static_artwork",title:"Bakery energy image",source_id:"EWM_BAKERY",hosted:true,filename:"bakery.png"},
  {kind:"video",title:"Bakery energy video",source_id:"EWM_VIDEO_091",hosted:true,filename:"new.mp4"}
 ];
 assert.equal(searchMediaRecords(items,"bakery").length,2);
 assert.equal(searchMediaRecords(items,"bakery","video").length,1);
 assert.equal(searchMediaRecords(items,"flat roof","video").length,1);
 assert.equal(searchMediaRecords(items,"nonexistent").length,0);
});
test("File index merges current source metadata with genuine same-origin private staging evidence",async()=>{
 const originalFetch=globalThis.fetch,originalLocation=globalThis.location;
 const sha="a".repeat(64),other="b".repeat(64);
 const response=x=>new Response(JSON.stringify(x),{status:200,headers:{"content-type":"application/json"}});
 globalThis.location={origin:"https://energywithmark.com.au"};
 globalThis.fetch=async url=>{
  if(String(url)==="/api/crm/studio-library")return response({
   crm_imports:[{id:"lib-1",title:"Bakery original",caveats:["Library provenance ID: EWM_VIDEO_091 ; candidate asset SHA-256 "+sha]}],
   recent_source_candidates:[{kind:"video",source_id:"EWM_VIDEO_091",title:"Bakery original",source_sha256:sha,registered:true,eligible_for_owner_intake:true}],
   reference_packs:[{id:"old-pack",title:"Historical video pack",source_path:"/Energy With Mark/Social Media Studio/Old.zip",manifest:"Old.json",status:"historical"}]
  });
  if(String(url)==="/api/crm/media-staging")return response({items:[{
   kind:"video",source_id:"EWM_VIDEO_091",title:"Bakery original",sha256:sha,hosted:true,
   url:"https://energywithmark.com.au/api/crm/media-preview/"+sha+".mp4"}]});
  if(String(url)==="/api/crm/artwork-staging")return response({items:[{
   kind:"static_artwork",source_id:"EWM_IMAGE_01",title:"Untrusted preview origin",sha256:other,hosted:true,
   owner_preview_url:"https://not-energywithmark.example/api/crm/artwork-preview/"+other+".png"}]});
  throw Error("Unexpected mock endpoint "+url);
 };
 try{
  const data=await getPrivateMediaIndex();
  assert.equal(data.verified_hosted,1,"Only exact same-origin staged media is verified");
  assert.equal(data.items.length,2,"Duplicate manifest and video staging record collapse into one source");
  const video=data.items.find(x=>x.source_id==="EWM_VIDEO_091");
  assert.equal(video.hosted,true);
  assert.equal(video.registered,true);
  assert.equal(video.transfer_available,true);
  const picture=data.items.find(x=>x.source_id==="EWM_IMAGE_01");
  assert.equal(picture.hosted,false);
  assert.equal(picture.preview_url,null);
  assert.equal(data.reference_packs.length,1);
 }finally{globalThis.fetch=originalFetch;
  if(originalLocation===undefined)delete globalThis.location;else globalThis.location=originalLocation;}
});
test("Existing Social source registration, actual-byte uploads and final approval controls are preserved",()=>{
 const source=read("crm/social/production-inbox.mjs");
 const media=read("crm/social/media-transfer.mjs");
 const artwork=read("crm/social/artwork-transfer.mjs");
 const worker=read("workers/energy-with-mark-follow-up/src/studio-held-intake.js");
 const workerMain=read("workers/energy-with-mark-follow-up/src/index.js");
 assert.match(source,/refreshAndRegisterTrustedSources/);
 assert.match(worker,/runScheduledStudioHeldIntake/);
 assert.match(worker,/ON CONFLICT/);
 assert.match(workerMain,/runScheduledStudioHeldIntake\(env\)/);
 assert.match(media,/\/api\/crm\/media-staging/);
 assert.match(artwork,/\/api\/crm\/artwork-staging/);
 assert.match(media,/crypto\.subtle\.digest/);
 assert.match(artwork,/matchStudioArtworkFiles/);
 const social=read("crm/social/index.html");
 for(const id of ["ewm-media-transfer","ewm-artwork-transfer","social-advanced",
  "studio-inbox-manifest","ewm-media-transfer-files","ewm-artwork-transfer-file"])
 assert.ok(social.includes('id="'+id+'"'),id);
});
test("Front door keeps one-job file finder and one-step focused upload actions",()=>{
 const guide=read("crm/shared/owner-front-door.mjs");
 for(const part of ['files:{title:"Find my videos and artwork"',
   '"video-file":{title:"Add a missing video"',
   '"artwork-file":{title:"Add missing artwork"',
   'child.id===targetId','child.setAttribute("data-ewm-child-hidden","")'])
  assert.ok(guide.includes(part),part);
});
test("Original source research is searchable from AI Team; historical V5 is identified as unverified",()=>{
 const agents=read("crm/agents/index.html");
 const library=read("crm/library/index.html");
 const source=read("crm/shared/knowledge-finder.mjs");
 assert.ok(agents.includes('id="knowledge-search"'));
 assert.ok(agents.includes('data-ewm-knowledge-finder'));
 assert.ok(agents.includes('src="/crm/shared/knowledge-finder.mjs'));
 assert.ok(library.includes('data-include-history="true"'));
 assert.ok(library.includes('data-autosearch="true"'));
 for(const term of ["/api/crm/native-agents?view=knowledge","/api/crm/v5-knowledge?",
  "source_checked_at","Open original source","Historical V5 research","must be rechecked"])
  assert.ok(source.includes(term),term);
 assert.doesNotMatch(source,/fetch\(.+POST/s);
});
test("Everyday primary/secondary owner navigation no longer contains Library and history remains accessible from My Business",()=>{
 const nav=read("crm/shared/owner-ui.js");
 const business=read("crm/business/index.html");
 assert.ok(!nav.includes('label:"Media library"'));
 assert.ok(business.includes('id="business-source-archive"'));
 assert.ok(business.includes('/crm/library/'));
 assert.ok(business.includes('/crm/social/#view=files'));
});
test("Routine held research no longer creates a fictitious owner approval in Today",()=>{
 const today=read("crm/today/whole-day-policy.mjs");
 assert.ok(today.includes('if(source==="knowledge"){for(const notice of group)add(notice,delegated);continue;}'));
 assert.ok(today.includes('source==="social"&&!verifiedVideoPosts&&!finishedBatches'));
 assert.ok(today.includes('source:"social"'));
 assert.ok(!read("crm/library/index.html").includes('Approve & publish'));
});
