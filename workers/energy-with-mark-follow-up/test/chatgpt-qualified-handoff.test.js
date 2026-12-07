import test from "node:test";
import { warmupSendLimit } from "../../../functions/outreach-warmup-policy.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyChatGptHandoff,validateCompletedOutreach,processChatGptOutreachMessages,validateOwnerDirectHandoff,importOwnerDirectQualifiedHandoff}
 from "../src/chatgpt-qualified-handoff.js";
const uuid="71cc83bd-2733-4423-a9fe-30818402c48d";
const entry=()=>({
 business:"Example Bakery",email:"office@example-bakery.com",sector:"business",
 website:"https://example-bakery.com/",state:"VIC",role:"business enquiries",
 source_url:"https://example-bakery.com/about",email_source_url:"https://example-bakery.com/contact",
 checked_at:"2026-11-06",why:"Example Bakery makes baked goods for shops and local community events",
 contact_basis:"verified_business_relevance",
 contact_evidence:"The first-party contact page displays this work address for business enquiries and no no-marketing restriction was shown.",
 role_relevance:"The published business enquiries office handles operational questions and the message offers a free energy-cost review.",
 source_verified_by_chatgpt:true,no_solicitation_statement_checked:true,
 recipient_role_relevance_confirmed:true,public_evidence_type:"first_party_contact_page",
 subject:"A practical power question for Example Bakery",
 body:"Hi there,\n\nI saw that Example Bakery makes baked goods for local shops and community events. The time of day you bake can matter when looking at solar. I help businesses with a free check of their power bills and solar options. Would you like to compare the options for your business? You can start at energywithmark.com.au."
});
const message=()=>({
 message_id:"test-msg-01",subject:"EWM QUALIFIED OUTREACH V1 "+uuid,
 head_from:{mail_address:"mark.fitzpatrick@classaenergy.com.au"},
 to:[{mail_address:"mark@energywithmark.com.au"}]
});
const batch=()=>JSON.stringify({schema:"ewm-chatgpt-qualified-outreach-v1",
 batch_id:uuid,producer_checks_complete:true,contacts:[entry()]});
test("direct intake requires the same finished qualified-batch schema and never bypasses validation",async()=>{
 const valid=JSON.parse(batch());
 assert.equal(validateOwnerDirectHandoff(valid).ok,true);
 assert.equal(validateOwnerDirectHandoff({...valid,producer_checks_complete:false}).ok,false);
 assert.equal(validateOwnerDirectHandoff({...valid,contacts:[]}).ok,false);
 assert.equal(validateOwnerDirectHandoff({...valid,contacts:Array(9).fill(entry())}).ok,false);
 assert.equal(validateOwnerDirectHandoff({...valid,batch_id:"not-a-uuid"}).ok,false);
 const env={EWM_WORKER_PREVIEW:"isolated",DB:{prepare(){throw Error("unexpected DB access")}}};
 assert.equal((await importOwnerDirectQualifiedHandoff(env,valid)).status,"preview_disabled");
});
test("only the exact internal sender, receiver and fixed schema are accepted",()=>{
 assert.equal(classifyChatGptHandoff(message(),batch()).ok,true);
 assert.equal(classifyChatGptHandoff({...message(),head_from:{mail_address:"other@example.com"}},batch()).ok,false);
 assert.equal(classifyChatGptHandoff({...message(),to:[]},batch()).ok,false);
 assert.equal(classifyChatGptHandoff(message(),JSON.stringify({schema:"other",batch_id:uuid,contacts:[entry()]})).ok,false);
 assert.equal(classifyChatGptHandoff({...message(),subject:"Normal customer email"},batch()).ignore,true);
});
test("upstream-verified business details and complete email qualify without duplicative research",()=>{
 const ok=validateCompletedOutreach(entry(),new Date("2026-11-06T09:00:00Z"));
 assert.equal(ok.ok,true);
 assert.equal(ok.prospect.contact_email,"office@example-bakery.com");
 assert.equal(ok.subject,"A practical power question for Example Bakery");
 const missing={...entry(),contact_basis:"none"};
 assert.equal(validateCompletedOutreach(missing,new Date("2026-11-06T09:00:00Z")).ok,false);
 assert.equal(validateCompletedOutreach({...entry(),source_verified_by_chatgpt:false},new Date("2026-11-06T09:00:00Z")).ok,false);
});
test("isolated preview and unrelated inbox messages never write to production",async()=>{
 let calls=0;
 const env={DB:{prepare(){calls++;throw Error("Unexpected DB access");}},EWM_WORKER_PREVIEW:"isolated"};
 assert.equal((await processChatGptOutreachMessages(env,[message()],()=>batch())).status,"preview_disabled");
 assert.equal(calls,0);
 const noMessages=await processChatGptOutreachMessages({DB:{prepare(){calls++;throw Error("Unexpected DB access");}}},[],()=>"",new Date());
 assert.equal(noMessages.ready,0);assert.equal(calls,0);
});
test("actual scheduled Lark sender retains unsubscribe, duplicate, send cap and upstream release",()=>{
 const src=readFileSync(new URL("../src/acquisition-outreach.js",import.meta.url),"utf8");
 assert.match(src,/warmupSendLimit\(/);
 assert.equal(warmupSendLimit().cap,20);
 assert.match(src,/upstream_owner_authorized_release/);
 assert.match(src,/withApprovedEmailSignature/);
 assert.match(src,/contact_suppressed/);
 assert.match(src,/lark_mail_messages/);
 assert.match(src,/acquisition_outreach_deliveries/);
});

test("Unknown, negative or ambiguous contact labels never confer marketing permission",()=>{
 const now=new Date("2026-11-06T09:00:00Z");
 for(const contact_basis of ["unknown","not permitted","no solicitation","hold for review","permission not recorded","published address only"]){
  assert.equal(validateCompletedOutreach({...entry(),contact_basis},now).ok,false,contact_basis);
 }
 for(const public_evidence_type of ["unverified public directory","not official","third-party club listing"]){
  assert.equal(validateCompletedOutreach({...entry(),public_evidence_type},now).ok,false,public_evidence_type);
 }
 assert.equal(validateCompletedOutreach(entry(),now).ok,true);
});
