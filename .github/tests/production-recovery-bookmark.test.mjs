import test from "node:test";
import assert from "node:assert/strict";
import {inspectD1RecoveryBookmark} from "../../functions/production-recovery-bookmark.mjs";
const history={state:"migrations_pending",history:{applied_count:16,latest:"0016_assessment_reports.sql",pending_names:["0017_acquisition_pipeline.sql"]}};
const bookmark="00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683";
function db({count=16,last="0016_assessment_reports.sql",bm=bookmark,throws=false}={}){
  return {withSession(mode){
    assert.equal(mode,"first-primary");
    return {prepare(sql){
      assert.match(sql,/^SELECT /);
      return {async first(){
        if(throws)throw Error("d1 session unavailable");
        if(sql.includes("COUNT(*)"))return {total:count};
        if(sql.includes("ORDER BY id DESC"))return {name:last};
        throw Error("unexpected SQL");
      }};
    },getBookmark(){return bm}};
  }};
}
test("a primary D1 session returns candidate only, never authorizes restore",async()=>{
 const x=await inspectD1RecoveryBookmark(db(),history);
 assert.equal(x.state,"primary_session_bookmark_observed");
 assert.equal(x.bookmark,null);
 assert.equal(x.bookmark_observed,true);
 assert.ok(!JSON.stringify(x).includes(bookmark),"Do not send sensitive restore bookmark over owner web API");
 assert.equal(x.restore_tested,false);
 assert.equal(x.database_backend_verified,false);
 assert.equal(x.observed_migrations,16);
});
test("missing Session support fails closed",async()=>{
 const x=await inspectD1RecoveryBookmark({},history);
 assert.equal(x.state,"sessions_api_unavailable");
 assert.equal(x.bookmark,null);
});
test("changing history rejects candidate even if bookmarks exist",async()=>{
 const x=await inspectD1RecoveryBookmark(db({count:15}),history);
 assert.equal(x.state,"history_changed_during_check");
 assert.equal(x.bookmark,null);
});
test("missing bookmark returns no recovery claim",async()=>{
 const x=await inspectD1RecoveryBookmark(db({bm:null}),history);
 assert.equal(x.state,"session_bookmark_missing");
 assert.equal(x.bookmark,null);
});
test("query errors fail closed and only read-only SQL is accepted",async()=>{
 const x=await inspectD1RecoveryBookmark(db({throws:true}),history);
 assert.equal(x.state,"bookmark_query_unavailable");
 assert.equal(x.bookmark,null);
});
test("diverged or unknown migration inventory blocks bookmark read",async()=>{
 const x=await inspectD1RecoveryBookmark({withSession(){throw Error("should not inspect")}},{
   state:"history_diverged",history:{applied_count:16,latest:"0016_assessment_reports.sql"}
 });
 assert.equal(x.state,"history_not_eligible");
 assert.equal(x.bookmark,null);
});

test("D1 Sessions returns the bookmark as a string, not a REST response object",async()=>{
 const x=await inspectD1RecoveryBookmark(db({bm:{bookmark}}),history);
 assert.equal(x.state,"session_bookmark_missing");
 assert.equal(x.bookmark,null);
});

test("the exact pending 0028 migration may observe a primary bookmark",async()=>{
 const at27={state:"migrations_pending",history:{applied_count:27,latest:"0027_lark_mail_review_decisions.sql",pending_names:["0028_acquisition_sector_summary_indexes.sql"]}};
 const x=await inspectD1RecoveryBookmark(db({count:27,last:"0027_lark_mail_review_decisions.sql"}),at27);
 assert.equal(x.state,"primary_session_bookmark_observed");
 assert.equal(x.observed_migrations,27);
 assert.equal(x.restore_tested,false);
});
test("the complete 28-migration history may observe a bookmark without certifying release",async()=>{
 const at28={state:"history_observed_not_certified",history:{applied_count:28,latest:"0028_acquisition_sector_summary_indexes.sql",pending_names:[]}};
 const x=await inspectD1RecoveryBookmark(db({count:28,last:"0028_acquisition_sector_summary_indexes.sql"}),at28);
 assert.equal(x.state,"primary_session_bookmark_observed");
 assert.equal(x.observed_migrations,28);
 assert.equal(x.restore_tested,false);
});

test("the exact pending index-only 0029 migration can observe a primary bookmark",async()=>{
 const at28={state:"migrations_pending",history:{
   applied_count:28,latest:"0028_acquisition_sector_summary_indexes.sql",
   pending_names:["0029_acquisition_inbox_reply_indexes.sql"]}};
 const x=await inspectD1RecoveryBookmark(db({count:28,last:"0028_acquisition_sector_summary_indexes.sql"}),at28);
 assert.equal(x.state,"primary_session_bookmark_observed");
 assert.equal(x.observed_migrations,28);
 assert.equal(x.restore_tested,false);
});
test("the completed 29-migration ledger can observe a bookmark without certifying a restore",async()=>{
 const at29={state:"history_observed_not_certified",history:{
   applied_count:29,latest:"0029_acquisition_inbox_reply_indexes.sql",pending_names:[]}};
 const x=await inspectD1RecoveryBookmark(db({count:29,last:"0029_acquisition_inbox_reply_indexes.sql"}),at29);
 assert.equal(x.state,"primary_session_bookmark_observed");
 assert.equal(x.observed_migrations,29);
 assert.equal(x.restore_tested,false);
});
