import test from "node:test";
import assert from "node:assert/strict";
import {acceptedOutreachIdentity} from "./acquisition-acceptance-identity.mjs";

const rfc="<ewm.123e4567e89b42d3a456426614174000@energywithmark.com.au>";
test("SMTP acceptance has RFC correlation but NO invented provider ID or delivery evidence",()=>{
 const event=acceptedOutreachIdentity({smtpMode:true,rfcMessageId:rfc});
 assert.equal(event.providerMessageId,null);
 assert.equal(event.sourceReference,rfc);
 assert.equal(event.details.provider,"lark_smtp");
 assert.equal(event.details.transport,"smtp");
 assert.equal(event.details.provider_message_id,null);
 assert.equal(event.details.rfc_message_id,rfc);
 assert.equal(event.details.status,"accepted_by_provider");
 assert.equal(event.details.sent_folder_confirmed,false);
 assert.equal(event.details.recipient_delivery_confirmed,false);
});
test("Lark API retains genuine provider ID and is never labeled SMTP",()=>{
 const event=acceptedOutreachIdentity({smtpMode:false,messageId:"provider-123"});
 assert.equal(event.providerMessageId,"provider-123");
 assert.equal(event.sourceReference,"provider-123");
 assert.equal(event.details.provider,"lark_mail");
 assert.equal(event.details.transport,"lark_api");
 assert.equal(event.details.rfc_message_id,null);
});
test("Bad/missing evidence fails closed rather than fabricating IDs",()=>{
 assert.throws(()=>acceptedOutreachIdentity({smtpMode:true,rfcMessageId:"provider-123"}),/smtp_rfc_message_id_invalid/);
 assert.throws(()=>acceptedOutreachIdentity({smtpMode:true}),/smtp_rfc_message_id_invalid/);
 assert.throws(()=>acceptedOutreachIdentity({smtpMode:false}),/lark_provider_id_missing/);
});
