import test from "node:test";
import assert from "node:assert/strict";
import {generateCalendar} from "../functions/production-calendar-engine.mjs";
import {chatTaskHref} from "../crm/today/work-chat-policy.mjs";
import {MANUAL_START,runKindForDay,listRunIds,parseRunId,buildJob,recordKey} from "../functions/manual-social-job-engine.mjs";
const month=generateCalendar("2026-11-15");
test("Today recognises owner-work-runs chat_url and rejects unsafe links",()=>{
 const url="https://chatgpt.com/c/6af46375-3f88-83ec-a487-d956975097e0";
 assert.equal(chatTaskHref({chat_url:url}),url);
 assert.equal(chatTaskHref({href:url}),url);
 assert.equal(chatTaskHref({chat_url:"https://evil.example/c/6af46375-3f88-83ec-a487-d956975097e0"}),null);
 assert.equal(chatTaskHref({chat_url:url+"?next=1"}),null);
 assert.equal(chatTaskHref({}),null);
});
test("five weekly production jobs, exactly three social and two video",()=>{
 const ids=listRunIds("2026-11-16","2026-11-22");
 assert.equal(ids.length,5);
 assert.deepEqual(ids.map(x=>x.split(":")[0]),["social","video","social","video","social"]);
 assert.equal(runKindForDay("2026-11-14"),null);
 assert.equal(runKindForDay("2026-11-21"),null);
 assert.equal(MANUAL_START,"2026-11-16");
});
test("calendar covers all five networks with format-appropriate media",()=>{
 const ids=listRunIds("2026-11-16","2026-11-22");
 const jobs=ids.map(id=>{const r=parseRunId(id);return buildJob(r.kind,r.day,month);});
 const covered=new Set(jobs.flatMap(j=>j.platforms.map(x=>x.platform)));
 assert.deepEqual([...covered].sort(),["facebook","instagram","linkedin","tiktok","youtube"]);
 for(const job of jobs){
  assert.equal(job.platforms.length,job.kind==="video"?5:3);
  assert(job.prompt.includes("ENERGY WITH MARK"));
  assert(job.prompt.includes(job.title));
  for(const platform of job.platforms){
   assert(job.prompt.includes(platform.label));
   assert.equal(platform.timezone,"Australia/Melbourne");
   assert.equal(platform.scheduled,false);
  }
 }
});
test("preserves known Meta commitments and schedules nothing",()=>{
 for(const id of listRunIds("2026-11-16","2026-11-20")){
  const r=parseRunId(id),j=buildJob(r.kind,r.day,month);
  for(const x of j.platforms){
   assert.notEqual(x.platform+"|"+x.local_date+"|"+x.local_time,"facebook|2026-11-18|09:30");
   assert.notEqual(x.platform+"|"+x.local_date+"|"+x.local_time,"instagram|2026-11-19|11:15");
   assert.notEqual(x.platform+"|"+x.local_date+"|"+x.local_time,"facebook|2026-11-20|09:30");
   assert.notEqual(x.platform+"|"+x.local_date+"|"+x.local_time,"instagram|2026-11-20|10:00");
  }
 }
});
test("every proposed booking gives the owner at least seven days of scheduling lead time",()=>{
 for(const id of listRunIds("2026-11-16","2026-12-14")){
  const r=parseRunId(id),job=buildJob(r.kind,r.day,month);
  for(const platform of job.platforms){
   const difference=(Date.parse(platform.local_date+"T12:00:00Z")-Date.parse(r.day+"T12:00:00Z"))/86400000;
   assert(difference>=7,platform.label+" "+r.day+" lead time "+difference);
  }
 }
});
test("Work prompt requires finished deliverables, rights, accessibility, no native publishing",()=>{
 for(const kind of ["social","video"]){
  const day=kind==="social"?"2026-11-16":"2026-11-17";
  const j=buildJob(kind,day,month);
  for(const phrase of ["finished", "commission", "safe zones", "Year 5", "NO raw URL", "Do not publish", "actual final media", "energywithmark.com.au"]){
   assert(j.prompt.includes(phrase),phrase);
  }
  if(kind==="video")for(const phrase of ["MP4","No voiceover","cleared","closing end card"])assert(j.prompt.includes(phrase),phrase);
 }
});
test("both Work jobs require verified ZIP + separate media downloads and easy-copy platform blocks",()=>{
 for(const [kind,day] of [["social","2026-11-16"],["video","2026-11-17"]]){
  const job=buildJob(kind,day,month),prompt=job.prompt;
  for(const phrase of [
   "VERIFIED downloadable ZIP archive","SEPARATE, working download link",
   "each finished media file","posting-copy-and-checklist","one-click-copy",
   "social_post WritingBlock","plain-text fenced code block","EACH assigned platform",
   "exact scheduled local date/time","incomplete","do not tell the owner",
   "No automated publishing","No ZIP-only handoff","FINAL REPLY ORDER"
  ])assert(prompt.includes(phrase),kind+" missing "+phrase);
  for(const slot of job.platforms){
   assert(prompt.includes(slot.label+" ("),kind+" missing platform "+slot.label);
   assert(prompt.includes(slot.local_date+" at "+slot.local_time+" Melbourne time"),
     kind+" missing "+slot.label+" schedule");
  }
  assert(prompt.includes("Do not claim scheduling or publication has occurred."));
  if(kind==="social"){
   assert(prompt.includes("PNG/JPG panels"));
   assert(!job.platforms.some(x=>["youtube","tiktok"].includes(x.platform)));
  }else{
   for(const phrase of ["final MP4 master","YouTube","TikTok",
    "TITLE block","DESCRIPTION block","Reels, Shorts and TikTok","captions/subtitle file"]){
    assert(prompt.includes(phrase),phrase);
   }
  }
 }
});
test("new handoff instructions preserve existing completed owner confirmations",()=>{
 const completed="2026-11-16T03:15:00.000Z";
 const saved={schema:"ewm-manual-social-job-v1",id:"social:2026-11-16",
  status:"completed",completed_at:completed,platforms:{
   facebook:{scheduled:true,local_date:"2026-11-24",local_time:"09:30",recorded_at:completed}
  }};
 const job=buildJob("social","2026-11-16",month,saved);
 assert.equal(job.status,"completed");
 assert.equal(job.completed_at,completed);
 assert.equal(job.platforms.find(x=>x.platform==="facebook").scheduled,true);
 assert.equal(job.platforms.find(x=>x.platform==="facebook").recorded_at,completed);
 assert.equal(saved.status,"completed");
 assert.equal(saved.platforms.facebook.scheduled,true);
});
test("stored owner confirmations round-trip into job without publication claims",()=>{
 const id="video:2026-11-17",base=buildJob("video","2026-11-17",month);
 const record={schema:"ewm-manual-social-job-v1",id,status:"open",platforms:{
  facebook:{scheduled:true,local_date:"2026-11-19",local_time:"14:45",recorded_at:"2026-11-17T01:00:00Z"}
 }};
 const saved=buildJob("video","2026-11-17",month,record);
 assert.equal(saved.platforms.find(x=>x.platform==="facebook").scheduled,true);
 assert.equal(saved.platforms.find(x=>x.platform==="facebook").local_time,"14:45");
 assert.equal(saved.platforms.find(x=>x.platform==="instagram").scheduled,false);
 assert.equal(saved.status,"open");
 assert.equal(recordKey(id),"social/manual-production-jobs/v1/video/2026-11-17.json");
 assert.equal(parseRunId("social:2026-11-17"),null);
});
