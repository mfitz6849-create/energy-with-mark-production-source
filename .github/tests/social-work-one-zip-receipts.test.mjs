import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const path=(name)=>readFileSync(new URL("../../"+name,import.meta.url),"utf8");
const html=path("crm/social/index.html");
const client=path("crm/social/direct-work-handoff.mjs");
const zip=path("crm/social/work-publication-zip.mjs");
const receipts=path("functions/api/crm/social-work-receipts.ts");
const handoff=path("functions/api/crm/social-direct-handoff.ts");

test("Simple Work page has ONE ZIP download, Work link and receipt upload, no old competing buttons",()=>{
 assert.match(html,/id="ewm-work-zip"/);
 assert.match(html,/Download one complete Work ZIP/);
 assert.match(html,/ChatGPT Work and attach the ZIP/);
 assert.match(html,/id="ewm-work-receipts-file"/);
 assert.match(html,/id="ewm-work-receipts-upload"/);
 assert.match(html,/Return scheduling receipts \(Work uploads these\)/);
 assert.doesNotMatch(html,/id="ewm-work-files"/);
 assert.doesNotMatch(html,/id="ewm-work-copy"/);
 assert.doesNotMatch(html,/id="ewm-work-refresh"/);
 assert.match(html,/direct-work-handoff\.mjs\?v=20261110-social-reconciliation1/);
 assert.match(client,/Record provider schedule check/);
 assert.match(client,/provider ID remains separately unverified/);
 assert.match(client,/Buffer or Social Champ/i);
 assert.match(client,/NATIVE platform scheduler/);
 assert.match(client,/WORK_RECEIPTS\.json/);
 assert.match(client,/\/api\/crm\/social-work-receipts/);
 assert.match(zip,/WORK_RECEIPTS_TEMPLATE\.json/);
 assert.match(zip,/APPROVED_PUBLISHING_SCHEDULE\.csv/);
 assert.match(zip,/media\//);
});
test("Live receipt endpoint requires authenticated Production owner and preserves exact approved identities",()=>{
 assert.match(receipts,/isOwnerApplicationHost/);
 assert.match(receipts,/requireOwner/);
 assert.match(receipts,/request\.headers\.get\("origin"\)/);
 assert.match(receipts,/approved_pending_handoff/);
 assert.match(receipts,/b\.manifest_json/);
 assert.match(receipts,/await sha256\(b\.manifest_json\)/);
 assert.match(receipts,/item\.item_sha256!==v\.item_sha256/);
 assert.match(receipts,/item\.action_key!==v\.action_key/);
 assert.match(receipts,/item\.platform!==v\.platform/);
 assert.match(receipts,/validateReceiptSchedule\(v,item\)/);
 assert.match(receipts,/PROVIDERS=new Set\(\["metricool","buffer","socialchamp","native"\]\)/);
 assert.match(receipts,/evidence_class:"work_reported_unverified"/);
 assert.match(receipts,/await env\.EWM_MEDIA\.put/);
 assert.doesNotMatch(receipts,/INSERT INTO social_provider_receipts/);
});
test("Scheduling an item removes only THAT exact job from future Work ZIPs; held may be retried",()=>{
 assert.match(handoff,/SELECT item_id FROM social_provider_receipts/);
 assert.match(handoff,/alreadyRecorded\.has\(item\.item_id\)/);
 assert.match(handoff,/social\/work-schedule-receipts\/v1/);
 assert.match(handoff,/\["scheduled","published"\]/);
 assert.match(handoff,/if\(!checked\.length\)continue/);
});

test("User clicks one ZIP then Work receipts upload in same UI",async()=>{
 const elements=new Map(),events={};
 const node=(id)=>({
  id,disabled:false,hidden:true,textContent:"",files:[],value:"",
  children:[],events:{},append(...args){this.children.push(...args);},
  replaceChildren(...args){this.children=[...args];},
  setAttribute(){},
  addEventListener(name,fn){this.events[name]=fn;},
  click(){this.clicked=true;},
  remove(){},
 });
 for(const id of ["ewm-work-status","ewm-work-list","ewm-work-zip",
   "ewm-work-publish-controls","ewm-work-next","ewm-work-receipt-summary","ewm-work-receipt-records",
   "ewm-work-receipts-file","ewm-work-receipts-upload","ewm-work-receipts-status"])
  elements.set(id,node(id));
 const section={querySelector(selector){return elements.get(selector.slice(1))}};
 const doc={getElementById:id=>id==="ewm-work-publishing"?section:null,
  createElement:tag=>node(tag),
  body:{append(){}},
  addEventListener(name,fn){events[name]=fn;}
 };
 const item={batch_id:"7c4a9bbb-b9ec-4c9c-b50d-393d38e54cb0",item_id:"9cf5002d-0dae-4cd6-8037-5a4c63025bda",
  item_sha256:"a".repeat(64),action_key:"b".repeat(64),asset_sha256:"c".repeat(64),
  platform:"facebook",title:"Business power hours",melbourne_time:"2026-11-20T09:30:00"};
 let downloadCalls=0,posted=null,gets=0,blobDownloads=0;
 const context={
  document:doc,
  Blob:class {},
  URL:{createObjectURL:()=>{blobDownloads++;return "blob:test"},revokeObjectURL(){}},
  fetch:async(url,opts)=>{
   if(opts?.method==="POST"){
    posted=JSON.parse(opts.body);
    return {ok:true,status:200,redirected:false,headers:{get:()=>"application/json"},
     json:async()=>({ok:true,accepted:1,already_recorded:0})};
   }
   gets++;
   if(url==="/api/crm/social-work-receipts")return {ok:true,status:200,redirected:false,
    headers:{get:()=>"application/json"},json:async()=>({ok:true,
     receipts:posted?[{...posted.receipts[0],stored_at:"2026-11-06T12:00:00Z",
      provider_verified:false,awaiting_provider_id:false}]:[],saved_count:posted?1:0})};
   return {ok:true,status:200,redirected:false,headers:{get:()=>"application/json"},
    json:async()=>({ready:[item],work_ready:true,generated_at:"2026-11-06T10:00:00Z",
     november_2026:{confirmed_scheduled_count:20},held:[],metricool_first_count:0})};
  },
  buildPublicationWorkZip:async()=>{downloadCalls++;return {blob:new Blob(),mediaCount:1}},
  structuredClone,
  setTimeout(){},
  console
 };
 const vmSource=client.replace(/^import \{buildPublicationWorkZip\} from "\.\/work-publication-zip\.mjs";\s*$/m,"");
 runInNewContext(vmSource,context);
 await new Promise(resolve=>setImmediate(resolve));
 const button=elements.get("ewm-work-zip");
 assert.equal(button.disabled,false);
 assert.equal(elements.get("ewm-work-publish-controls").hidden,false);
 assert.equal(elements.get("ewm-work-next").hidden,true);
 await button.events.click();
 assert.equal(downloadCalls,1);
 assert.equal(blobDownloads,1);
 assert.match(elements.get("ewm-work-status").textContent,/One ZIP downloaded/);
 const payload={schema:"ewm-social-work-receipts-v1",receipts:[{batch_id:item.batch_id,
  item_id:item.item_id,action_key:item.action_key,item_sha256:item.item_sha256,
  platform:"facebook",provider:"buffer",provider_post_id:"12345",
  provider_url:"https://publish.buffer.com/",outcome:"scheduled",
  scheduled_at:"2026-11-20T09:30:00+11:00",checked_at:"2026-11-06T12:00:00Z"}]};
 elements.get("ewm-work-receipts-file").files=[{size:1000,text:async()=>JSON.stringify(payload)}];
 await elements.get("ewm-work-receipts-upload").events.click();
 assert.deepEqual(posted,payload);
 assert.match(elements.get("ewm-work-receipts-status").textContent,/1 Work receipt\(s\) saved in the live CRM/);
 assert.equal(gets,4); // Work queue and saved-receipt reads on initial load and successful upload
});

