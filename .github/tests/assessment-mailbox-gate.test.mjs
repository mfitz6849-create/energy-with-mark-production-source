import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {assessmentMailboxCapability,readAssessmentDeliveryMailbox} from "../../functions/assessment-delivery-mailbox.mjs";

const valid={status:"connected",granted_scopes:"mail:user_mailbox.message:read mail:user_mailbox.message:send"};
const makeEnv=(row,secret="configured")=>({
 LARK_APP_SECRET:secret,
 DB:{prepare(sql){
  assert.match(sql,/SELECT status,granted_scopes FROM lark_mail_connection/);
  return {first:async()=>row};
 }}
});
test("assessment delivery requires both a connected mailbox and a recorded send scope",async()=>{
 assert.deepEqual(assessmentMailboxCapability(valid,true),{ready:true,reason:null});
 assert.equal((await readAssessmentDeliveryMailbox(makeEnv(valid))).ready,true);
 assert.equal((await readAssessmentDeliveryMailbox(makeEnv(valid,null))).reason,"mailbox_app_not_configured");
 assert.equal((await readAssessmentDeliveryMailbox(makeEnv({...valid,status:"expired"}))).reason,"mailbox_not_connected");
 assert.equal((await readAssessmentDeliveryMailbox(makeEnv(null))).reason,"mailbox_not_connected");
 assert.equal((await readAssessmentDeliveryMailbox(makeEnv({...valid,granted_scopes:"mail:user_mailbox.message:read"}))).reason,"send_scope_missing");
 assert.equal((await readAssessmentDeliveryMailbox({
  LARK_APP_SECRET:"configured",
  DB:{prepare(){return {first:async()=>{throw Error("private database error")}}}}
 })).reason,"mailbox_capability_unavailable");
});
test("owner preflight and approval enforce the same mailbox gate before any send queue",()=>{
 const pre=readFileSync(new URL("../../functions/api/crm/assessment-approval-readiness.ts",import.meta.url),"utf8");
 const approval=readFileSync(new URL("../../functions/api/crm/assessment-approve.ts",import.meta.url),"utf8");
 assert.match(pre,/const mailbox=await readAssessmentDeliveryMailbox\(env\)/);
 assert.match(pre,/mailboxReady:mailbox.ready/);
 assert.match(pre,/mailbox_check:mailbox.ready/);
 assert.match(approval,/const mailbox=await readAssessmentDeliveryMailbox\(env\)/);
 assert.match(approval,/if\(!mailbox.ready\)return j/);
 const capabilityIndex=approval.indexOf("const mailbox=await readAssessmentDeliveryMailbox(env)");
 const queueIndex=approval.indexOf("INSERT INTO assessment_delivery_queue");
 assert.ok(queueIndex>capabilityIndex,"the queue must not be written before the mailbox capability check");
});
