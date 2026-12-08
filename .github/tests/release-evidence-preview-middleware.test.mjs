import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {onRequest} from "../../functions/api/_middleware.js";
import {previewApiAccess} from "../../functions/preview-api-policy.mjs";
import {EXPECTED_PREVIEW_MIGRATIONS} from "../../functions/preview-readiness-policy.mjs";
import {PREVIEW_DB_UUID} from "../../functions/preview-d1-isolation.mjs";

const base="https://evidence-test.energy-with-mark-business.pages.dev";
const url=path=>new Request(base+path);
const noRows=()=>Promise.resolve({results:[]});

function fixture({identity=PREVIEW_DB_UUID,flag=PREVIEW_DB_UUID,migrations=EXPECTED_PREVIEW_MIGRATIONS,indexes=["owner_unavailability_active_window_idx","acquisition_prospects_sector_summary_idx","acquisition_events_prospect_type_idx"]}={}){
  const sql=[];
  const env={EWM_PREVIEW_DATABASE_ID:flag,DB:{
    prepare(statement){
      sql.push(statement);
      assert.match(statement,/^SELECT /,"No writes in release observation middleware");
      if(statement.includes("ewm_preview_environment_identity")){
        return {bind(){return {first:async()=>({value:identity})};}};
      }
      if(statement.includes("d1_migrations")){
        return {all:async()=>({results:migrations.map(name=>({name}))})};
      }
      if(statement.includes("type='table'")){
        return {bind(){return {all:async()=>({results:[
          "people","opportunities","enquiries","activity_events","owner_unavailability_blocks"
        ].map(name=>({name}))})};}};
      }
      if(statement.includes("type='index'")){
        return {bind(...names){return {all:async()=>({results:indexes.filter(name=>names.includes(name)).map(name=>({name}))})};}};
      }
      throw Error("Unexpected Preview query");
    }
  }};
  return {env,sql};
}

test("verified Preview middleware allows only queryless owner release evidence GET to reach its JWT-authenticated route",async()=>{
  const box=fixture();
  let nextCalls=0;
  const r=await onRequest({request:url("/api/crm/release-evidence"),env:box.env,
    next:async()=>{nextCalls++;return new Response("owner route reached");}});
  assert.equal(r.status,200);
  assert.equal(await r.text(),"owner route reached");
  assert.equal(nextCalls,1);
  assert.ok(box.sql.some(x=>x.includes("d1_migrations")));
  assert.deepEqual(await previewApiAccess(url("/api/crm/release-evidence"),box.env),
    {allowed:true,mode:"owner_read_only_release_evidence"});
});

test("Preview denies parameters, writes and alternate release endpoints even with verified isolated D1",async()=>{
  const box=fixture();
  const denied=[
    url("/api/crm/release-evidence?enquiry=fictional"),
    url("/api/crm/release-evidence?id=one"),
    url("/api/crm/release-evidence?"),
    new Request(base+"/api/crm/release-evidence",{method:"POST",body:"{}"}),
    new Request(base+"/api/crm/release-evidence",{method:"PATCH",body:"{}"}),
    url("/api/crm/release-evidence/other"),
    url("/api/crm/proposal-lifecycle"),
  ];
  let nextCalls=0;
  for(const request of denied){
    // Empty ? creates an empty URL.search string, same semantic request as no query.
    if(request.url.endsWith("?"))continue;
    const result=await onRequest({request,env:box.env,
      next:async()=>{nextCalls++;return new Response("unsafe");}});
    assert.equal(result.status,423,request.url);
    assert.equal((await result.json()).error,"preview_action_not_authorized");
  }
  assert.equal(nextCalls,0);
});

test("wrong or incomplete Preview D1 never reaches release evidence API, even for owner GET",async()=>{
  for(const config of [{flag:""},{identity:"different-database"},
    {migrations:EXPECTED_PREVIEW_MIGRATIONS.slice(0,-1)},
    {indexes:["owner_unavailability_active_window_idx","acquisition_prospects_sector_summary_idx"]}]){
    const x=fixture(config);let invoked=false;
    const response=await onRequest({request:url("/api/crm/release-evidence"),
      env:x.env,next:async()=>{invoked=true;return new Response("bad");}});
    assert.equal(response.status,503);
    assert.equal(invoked,false);
    assert.equal((await response.json()).error,"preview_database_isolation_not_verified");
  }
});

test("release route itself requires an authorised owner before any SELECT, and cannot mutate D1",async()=>{
  const route=await readFile(new URL("../../functions/api/crm/release-evidence.ts",import.meta.url),"utf8");
  const middleware=await readFile(new URL("../../functions/api/_middleware.js",import.meta.url),"utf8");
  assert.match(route,/requireOwner\(request,env\)/);
  assert.ok(route.indexOf("requireOwner(request,env)")<route.indexOf("readOnlyReleaseCounts(env.DB)"));
  assert.match(route,/if\(url.search\)return json/);
  assert.doesNotMatch(route,/onRequestPost|onRequestPut|onRequestDelete|\.run\(|\.batch\(/);
  assert.ok(middleware.indexOf("readPreviewReadiness(env)")<middleware.indexOf("previewApiAccess(request, env)"));
  assert.doesNotMatch(route, /get_tab_context|fetch\(|GenUI/);
});
