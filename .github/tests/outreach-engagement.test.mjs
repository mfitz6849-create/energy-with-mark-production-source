import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {
 newTrackingToken,isValidToken,hashTrackingToken,buildTrackedMime,
 engagementClassification,recordEngagement,landingUrl,GENERAL_LANDING,
 subjectStyle,ctaVariant
} from "../../functions/outreach-engagement.mjs";
import {campaignEngagementReport} from "../../functions/outreach-engagement-report.mjs";
import {recordOutreachConversion} from "../../functions/outreach-conversion.mjs";
const migration=readFileSync(new URL("../../migrations/0035_acquisition_engagement_tracking.sql",import.meta.url),"utf8");
const sample="https://energywithmark.com.au/api/acquisition-unsubscribe?token=valid-example-token";
const draftId="c0100101-0000-4000-8000-000000000001";
const prospectId="c0100101-0000-4000-8000-000000000002";
const campaignId="e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506";
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE acquisition_campaigns(id TEXT PRIMARY KEY); "+
  "CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,contact_email TEXT,campaign_id TEXT); "+
  "CREATE TABLE acquisition_outreach_drafts(id TEXT PRIMARY KEY); "+
  "CREATE TABLE acquisition_outreach_deliveries(draft_id TEXT,prospect_id TEXT,campaign_id TEXT, status TEXT,sent_at TEXT); "+
  "CREATE TABLE enquiries(id TEXT,submission_id TEXT,interest TEXT,email TEXT);");
 db.exec(migration);
 const t=new Date().toISOString();
 db.prepare("INSERT INTO acquisition_campaigns VALUES (?)").run(campaignId);
 db.prepare("INSERT INTO acquisition_prospects VALUES (?,?,?)").run(prospectId,"info@examplebusiness.com.au",campaignId);
 db.prepare("INSERT INTO acquisition_outreach_drafts VALUES (?)").run(draftId);
 db.prepare("INSERT INTO acquisition_outreach_deliveries VALUES (?,?,?,?,?)").run(draftId,prospectId,campaignId,"sent",t);
 const wrapped={
  prepare(sql){
   const stmt=db.prepare(sql);
   return{bind(...args){return{
    first:async()=>stmt.get(...args),
    all:async()=>({results:stmt.all(...args)}),
    run:async()=>({meta:{changes:stmt.run(...args).changes}})
   }}};
  }
 };
 return {db,wrapped};
}
test("new tracking tokens are random, opaque and sha-256 indexed",async()=>{
 const a=newTrackingToken(),b=newTrackingToken();
 assert.notEqual(a,b);assert.ok(isValidToken(a));assert.equal((await hashTrackingToken(a)).length,64);
 assert.equal(isValidToken("email@example.com"),false);
});
test("MIME keeps the approved plain text, one unsubscribe and first-party image",()=>{
 const token=newTrackingToken(),body="Hi there,\n\nWould a free bill review be useful? Reply, or visit https://energywithmark.com.au/free-assessment/?request=assessment\n\n"+
  "Kind regards,\nMark Fitzpatrick\nhttps://energywithmark.com.au/\n\nUnsubscribe: "+sample;
 const raw=buildTrackedMime({
  from:"mark@energywithmark.com.au",to:"info@examplebusiness.com.au",subject:"A bill question",
  body,token,encode64:bytes=>Buffer.from(bytes).toString("base64")
 });
 assert.match(raw,/multipart\/alternative/);
 const matches=[...raw.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)(?=\r\n\r\n--ewm-alt-)/g)];
 assert.equal(matches.length,2);
 for(const part of matches)assert.ok(part[1].trim().split("\r\n").every(line=>line.length<=76),"MIME base64 must wrap at 76 characters");
 const plain=Buffer.from(matches[0][1],"base64").toString("utf8");
 const html=Buffer.from(matches[1][1],"base64").toString("utf8");
 assert.equal(plain,body);
 assert.match(html,/<img src="https:\/\/energywithmark\.com\.au\/api\/outreach-track\/open\?t=/);
 assert.match(html,/<a href="https:\/\/energywithmark\.com\.au\/api\/outreach-track\/click\?t=/);
 assert.match(html,/https:\/\/energywithmark\.com\.au\/api\/acquisition-unsubscribe\?token=valid-example-token/);
 assert.equal(html.split(sample).length-1,2); // untracked href and link text
 assert.match(html,/Privacy details/);
 assert.equal((plain.match(/Mark Fitzpatrick/g)||[]).length,1);
 assert.equal((plain.match(/valid-example-token/g)||[]).length,1);
});
test("daily signal counting deduplicates, classifies proxies, and never captures IP or agent",async()=>{
 const {db,wrapped}=fixture(),token=newTrackingToken(),digest=await hashTrackingToken(token);
 db.prepare("INSERT INTO acquisition_message_tracking (token_hash,draft_id,prospect_id,campaign_id,sector,subject_style,cta_variant) VALUES (?,?,?,?,?,?,?)")
  .run(digest,draftId,prospectId,campaignId,"business","bill_specific","reply_first");
 assert.equal(await recordEngagement(wrapped,token,"open","Mozilla/5.0"),true);
 assert.equal(await recordEngagement(wrapped,token,"open","Mozilla/5.0"),false);
 assert.equal(await recordEngagement(wrapped,token,"open","GoogleImageProxy"),true);
 assert.equal(await recordEngagement(wrapped,token,"click","Proofpoint link scanner"),true);
 assert.equal(await recordEngagement(wrapped,token,"click","Mozilla/5.0"),true);
 const rows=db.prepare("SELECT event_kind FROM acquisition_message_engagement_events ORDER BY event_kind").all();
 assert.deepEqual(rows.map(x=>x.event_kind),["click_signal","open_signal","proxy_open","scanner_click"]);
 assert.ok(!JSON.stringify(rows).includes("Mozilla"));
 const report=await campaignEngagementReport(wrapped,campaignId,new Date(Date.now()-3600000).toISOString());
 assert.equal(report.tracked_sends,1);
 assert.equal(report.open_signals,1);
 assert.equal(report.proxy_opens,1);
 assert.equal(report.likely_clicks,1);
 assert.equal(report.scanner_clicks,1);
 assert.equal(report.open_signal_rate_pct,100);
 assert.equal(report.variants[0].subject_style,"bill_specific");
 db.close();
});
test("form conversions match only a single recent sent email address, once",async()=>{
 const {db,wrapped}=fixture(),id="d0100101-0000-4000-8000-000000000001";
 db.prepare("INSERT INTO enquiries VALUES (?,?,?,?)").run("enquiry1",id,"Free personal energy assessment","info@examplebusiness.com.au");
 const value={submissionId:id,email:"info@examplebusiness.com.au",interest:"Free personal energy assessment"};
 assert.equal(await recordOutreachConversion(wrapped,value),true);
 assert.equal(await recordOutreachConversion(wrapped,value),false);
 const x=db.prepare("SELECT conversion_kind,attribution_basis FROM acquisition_message_conversions").get();
 assert.equal(x.conversion_kind,"assessment_requested");
 assert.equal(x.attribution_basis,"exact_submitted_email_and_unique_recent_send");
 const report=await campaignEngagementReport(wrapped,campaignId,new Date(Date.now()-3600000).toISOString());
 assert.equal(report.assessment_requests_attributed,1);
 db.close();
});
test("safe landing URLs contain no recipient identifiers",()=>{
 assert.equal(landingUrl(campaignId),GENERAL_LANDING);
 assert.ok(GENERAL_LANDING.includes("utm_campaign=general_business"));
 assert.ok(!GENERAL_LANDING.includes("token="));
 assert.equal(subjectStyle("A quick electricity bill question"),"bill_specific");
 assert.equal(ctaVariant("Would a free review be useful? Simply reply."),"reply_first");
 assert.equal(engagementClassification("open","GoogleImageProxy"),"proxy_open");
 assert.equal(engagementClassification("click","Mozilla"),"click_signal");
});

test("90-day cleanup expires old token mappings even after recent proxy opens",()=>{
 const worker=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/index.js",import.meta.url),"utf8");
 assert.match(worker,/token_hash IN/);
 const {db}=fixture();
 db.exec("PRAGMA foreign_keys=ON");
 const token="a".repeat(64);
 const old=new Date(Date.now()-92*86400000).toISOString();
 db.prepare("INSERT INTO acquisition_message_tracking (token_hash,draft_id,prospect_id,campaign_id,sector,subject_style,cta_variant,created_at) VALUES (?,?,?,?,?,?,?,?)")
  .run(token,draftId,prospectId,campaignId,"business","bill_specific","reply_first",old);
 db.prepare("INSERT INTO acquisition_message_engagement_events (token_hash,event_kind,melbourne_day,occurred_at) VALUES (?,?,?,?)")
  .run(token,"proxy_open","2026-11-13",new Date().toISOString());
 db.exec("DELETE FROM acquisition_message_engagement_events WHERE "+
  "datetime(occurred_at)<datetime('now','-90 days') OR token_hash IN "+
  "(SELECT token_hash FROM acquisition_message_tracking WHERE datetime(created_at)<datetime('now','-90 days'))");
 db.exec("DELETE FROM acquisition_message_tracking WHERE datetime(created_at)<datetime('now','-90 days')");
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM acquisition_message_tracking").get().n,0);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM acquisition_message_engagement_events").get().n,0);
 db.close();
});
