import test from "node:test";
import assert from "node:assert/strict";
import { renderMailDecisions } from "../../crm/today/work-controls.mjs";

function node(tag="div") {
 return {
  tagName:tag.toUpperCase(), children:[], events:{}, textContent:"", className:"",
  append(...items){this.children.push(...items)},
  replaceChildren(...items){this.children=[...items]},
  addEventListener(name,callback){this.events[name]=callback},
  setAttribute(name,value){this[name]=value}
 };
}
function descendants(root) {
 return [root,...root.children.flatMap(descendants)];
}

test("Today shows No review needed on pending email and saves a non-destructive decision",async()=>{
 const originalDocument=globalThis.document,originalFetch=globalThis.fetch;
 const elements=Object.fromEntries(["email-jobs","dismissed-jobs","setup-controls"].map(id=>[id,node()]));
 const calls=[];
 globalThis.document={
  getElementById:id=>elements[id],
  createElement:tag=>node(tag)
 };
 globalThis.fetch=async(path,opts)=>{
  calls.push({path,opts});
  return {ok:true,json:async()=>({ok:true,stored:true,mail_unchanged:true})};
 };
 try{
  let refreshed=0;
  const result=renderMailDecisions(
   {review_controls_ready:true,items:[
    {message_id:"inbox-pending",subject:"Payment failed — action required",from_email:"sender@example.com",review_decision:null},
    {message_id:"inbox-closed",subject:"Old newsletter",from_email:"newsletter@example.com",review_decision:"not_required"},
    {message_id:"inbox-routine",subject:"Routine update",from_email:"noreply@example.com",review_decision:null}
   ]},
   {queue:[{source:"mail",source_id:"inbox-pending"},{source:"mail",source_id:"inbox-routine"}]},
   async()=>{refreshed++}
  );
  assert.equal(result.pending,1);
  assert.equal(result.dismissed,1);
  const pendingButtons=descendants(elements["email-jobs"]).filter(x=>x.tagName==="BUTTON");
  assert.equal(pendingButtons.length,1);
  assert.equal(pendingButtons[0].textContent,"No review needed");
  const dismissedButtons=descendants(elements["dismissed-jobs"]).filter(x=>x.tagName==="BUTTON");
  assert.equal(dismissedButtons.length,1);
  assert.equal(dismissedButtons[0].textContent,"Restore review");
  await pendingButtons[0].events.click();
  assert.equal(refreshed,1);
  assert.equal(calls.length,1);
  assert.equal(calls[0].path,"/api/crm/communications/review-decision");
  assert.equal(calls[0].opts.method,"POST");
  assert.deepEqual(JSON.parse(calls[0].opts.body),{message_id:"inbox-pending",decision:"not_required"});
 }finally{
  globalThis.document=originalDocument;
  globalThis.fetch=originalFetch;
 }
});
