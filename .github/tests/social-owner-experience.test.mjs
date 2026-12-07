import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {makeWeeklyPlan,makeFilmingBrief,makeEditHandoff} from "../../crm/social/owner-studio.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("owner homepage preserves all approval guards and truthful publication stages",()=>{
 const html=read("../../crm/social/index.html");
 const js=read("../../crm/social/social.js");
 assert.match(html,/id="studio-home"/);
 assert.match(html,/id="studio-presenter"/);
 assert.match(html,/id="studio-raw-files"/);
 assert.match(html,/id="social-advanced"/);
 assert.match(html,/id="batch-review"/);
 assert.match(html,/id="provider-status"/);
 assert.match(html,/id="studio-download-plan"/);
 assert.match(html,/id="studio-download-brief"/);
 assert.match(html,/id="studio-print-brief"/);
 assert.match(html,/id="studio-download-edit"/);
 assert.match(html,/id="studio-help-status"/);
 assert.match(html,/id="studio-pack-download"/);
 assert.match(html,/id="studio-local-previews"/);
 assert.ok(html.indexOf('id="social-advanced"') < html.indexOf("PUBLISHING SERVICE"));
 assert.match(html,/This CRM step does not upload or edit your footage/);
 assert.match(js,/approve_batch/);
 assert.match(js,/state\.batches\.filter/);
 assert.match(js,/state\.variants\.length/);
});
test("weekly concepts have seven visual formats and genuinely rotate topics",()=>{
 const first=makeWeeklyPlan(new Date("2026-10-30T00:00:00Z"));
 const second=makeWeeklyPlan(new Date("2026-11-06T00:00:00Z"));
 assert.equal(first.length,7);
 assert.equal(new Set(first.map(i=>i.format)).size,7);
 assert.notDeepEqual(first.map(i=>i.topic),second.map(i=>i.topic));
 const weeks=[0,7,14,21].map(offset=>makeWeeklyPlan(new Date(Date.parse("2026-10-26T12:00:00Z")+offset*86400000)));
 assert.equal(new Set(weeks.flatMap(w=>w.map(i=>i.topic))).size,28);
 assert.deepEqual(makeWeeklyPlan(new Date("2026-10-27T03:00:00Z")),weeks[0]);
 for(const value of ["Photorealistic image","Ideogram","Infographic","Illustrative chart","Carousel","Current-style non-presenter video","Presenter video"])
  assert.ok(first.some(i=>i.format===value),value);
});
test("presenter briefs have a complete practical Android filming and editing handoff",()=>{
 for(const topic of ["battery","business","solar","farm","club","bill","wait"]){
  const brief=makeFilmingBrief(topic);
  for(const marker of ["OPENING HOOK","WORDS TO SAY","HOW TO FILM","SHOT LIST","Take 1","Take 2","HELPFUL VISUAL INSERTS","EDITING INSTRUCTIONS","SRT","SUGGESTED CAPTION","Do not publish"])
   assert.ok(brief.includes(marker),topic+" "+marker);
 }
 assert.throws(()=>makeFilmingBrief("unknown"));
});
test("raw video handoff is not a false promise of upload or posting",()=>{
 const text=makeEditHandoff(["take1.mp4","take2.mov"]);
 assert.match(text,/NOT uploaded/);
 assert.match(text,/HELD FOR OWNER REVIEW/);
 assert.match(text,/Do not publish or schedule/);
 const app=read("../../crm/social/owner-studio.mjs");
 const html=read("../../crm/social/index.html");
 assert.match(html,/Save filming brief/);
 assert.match(app,/URL\.createObjectURL/);
 assert.match(app,/makeEditHandoff/);
 assert.throws(()=>makeEditHandoff(["contacts.csv"]));
 assert.throws(()=>makeEditHandoff([]));
});
