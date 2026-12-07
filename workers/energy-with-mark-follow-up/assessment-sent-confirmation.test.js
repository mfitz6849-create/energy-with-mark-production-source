import test from "node:test";
import assert from "node:assert/strict";
import {assessmentSentFolderMatch,confirmAssessmentSentMessage,syncSentMessages}
  from "./src/index.js";
import {nextAssessmentOwnerReviewAt} from "./src/assessment-owner-task.js";

const approvedAt="2026-10-29T02:00:00.000Z";
const message={
  message_id:"provider-msg-123",
  from_email:"mark@energywithmark.com.au",
  recipients:["customer@example.com"],
  subject:"Your Energy With Mark assessment",
  sent_at:"2026-10-29T02:03:00.000Z",
};
const accepted={
  request_id:"assessment:fixture:a123",enquiry_id:"enquiry-fixture",opportunity_id:"opportunity-fixture",
  report_sha256:"a".repeat(64),recipient_email:"customer@example.com",
  subject:message.subject,provider_message_id:message.message_id,receipt_message_id:message.message_id,
  queue_status:"accepted_by_lark",receipt_status:"accepted_by_lark",approved_at:approvedAt,
};
function fakeDb(candidate=accepted,{batchFailure=false,verified=true}={}){
  const sql=[],calls=[];
  return {
    sql,calls,
    prepare(query){
      return {bind(...args){
        sql.push(query);calls.push(args);
        return {
          all:async()=>({results:candidate?[candidate]:[]}),
          first:async()=>verified?{
            queue_status:"sent_confirmed",receipt_status:"sent_confirmed",
            report_status:"sent",
            confirmation_id:"assessment-delivery-sent-confirmed:"+accepted.request_id
          }:null
        };
      }};
    },
    batch:async(statements)=>{
      if(batchFailure)throw Error("D1 commit failed");
      assert.equal(statements.length,7);
      const q=statements.map(s=>s).length;
      assert.equal(q,7);
      return statements.map(()=>({success:true,meta:{changes:1}}));
    }
  };
}
test("only an exact provider message, sender, single recipient, subject and plausible time qualify",()=>{
  assert.equal(assessmentSentFolderMatch(accepted,message),true);
  for(const variation of [
    {...message,message_id:"another-provider-id"},
    {...message,from_email:"other@example.com"},
    {...message,recipients:["customer@example.com","other@example.com"]},
    {...message,recipients:["another@example.com"]},
    {...message,subject:"Unrelated email"},
    {...message,sent_at:"2026-10-28T12:00:00.000Z"},
    {...message,sent_at:"not-a-date"}
  ]) assert.equal(assessmentSentFolderMatch(accepted,variation),false,JSON.stringify(variation));
  assert.equal(assessmentSentFolderMatch({...accepted,receipt_status:"sent_confirmed"},message),false);
  assert.equal(assessmentSentFolderMatch({...accepted,queue_status:"held"},message),false);
});
test("the exact approved assessment becomes confirmed only after the atomic proof write and reread",async()=>{
  const db=fakeDb();
  assert.equal(await confirmAssessmentSentMessage({DB:db},message),true);
  assert.ok(db.sql.some(s=>s.includes("UPDATE assessment_delivery_receipts SET status='sent_confirmed'")));
  assert.ok(db.sql.some(s=>s.includes("UPDATE assessment_reports SET status='sent'")));
  assert.ok(db.sql.some(s=>s.includes("'assessment_delivery_sent_confirmed'")));
  assert.ok(db.sql.some(s=>s.includes("'assessment_sent'")));
  assert.ok(db.sql.some(s=>s.includes("'assessment_follow_up_planning_required'")));
  assert.ok(db.sql.some(s=>s.includes("owner_follow_up_updated")));
  assert.ok(db.sql.some(s=>s.includes("Review sent assessment and arrange customer follow-up")));
    assert.ok(db.sql.some(s=>s.includes("SELECT q.status AS queue_status")));
});
test("no matching accepted provider receipt or ambiguous results never advance customer history",async()=>{
  for(const candidate of [null,{...accepted,subject:"Different subject"},{...accepted,provider_message_id:"other"},{
    ...accepted,receipt_status:"sent_confirmed"
  }]) {
    const db=fakeDb(candidate);
    assert.equal(await confirmAssessmentSentMessage({DB:db},message),false);
    assert.equal(db.sql.filter(s=>s.startsWith("UPDATE")).length,0);
  }
});
test("failed D1 write and absent readback proof cannot claim a sent confirmation",async()=>{
  const failed=fakeDb(accepted,{batchFailure:true});
  await assert.rejects(confirmAssessmentSentMessage({DB:failed},message),/D1 commit failed/);
  assert.equal(await confirmAssessmentSentMessage({DB:fakeDb(accepted,{verified:false})},message),false);
});
test("Sent sync invokes exact matching before ambiguous email ownership is considered",async()=>{
  const code=await import("node:fs/promises").then(({readFile})=>
    readFile(new URL("./src/index.js",import.meta.url),"utf8"));
  const start=code.indexOf("export async function syncSentMessages");
  const end=code.indexOf("function melbourneParts",start);
  const sync=code.slice(start,end);
  assert.ok(sync.includes("confirmAssessmentSentMessage(env,"));
  assert.ok(sync.indexOf("confirmAssessmentSentMessage(env,")<sync.indexOf("const [people, enquiries]"));
  assert.ok(sync.includes("assessment_sent_confirmed: assessmentConfirmed"));
  assert.ok(!sync.includes("recipient_email LIKE"));
  assert.equal(typeof syncSentMessages,"function");
});

test("owner planning task is next Melbourne weekday at 10 AM and never automatically emails",()=>{
  const examples=[
    ["2026-10-30T03:00:00Z","Mon","02","Nov"],
    ["2026-10-26T02:00:00Z","Tue","27","Oct"],
    ["2026-04-03T10:00:00Z","Mon","06","Apr"]
  ];
  const fmt=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",
    weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  for(const [sent,weekday,day,month] of examples){
    const due=nextAssessmentOwnerReviewAt(sent);
    const parts=Object.fromEntries(fmt.formatToParts(new Date(due)).map(x=>[x.type,x.value]));
    assert.equal(parts.weekday,weekday);
    assert.equal(parts.day,day);
    assert.equal(parts.month,month);
    assert.equal(parts.hour,"10");
    assert.equal(parts.minute,"00");
  }
  assert.throws(()=>nextAssessmentOwnerReviewAt("not-a-date"),/invalid_assessment_sent_time/);
});
