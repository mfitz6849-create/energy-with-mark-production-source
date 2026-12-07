import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {exactSentFolderMatch} from "../../functions/business-overview-email-evidence.mjs";

const valid={provider_message_id:"lark-message-1",message_id:"lark-message-1",folder_id:"SENT",
 expected_subject:"Game On funding",sent_subject:"Game On funding",contact_email:"Club@example.org",
 to_json:JSON.stringify([{mail_address:"club@example.org"}])};

test("Sent-folder confirmation requires the same provider ID, recipient and subject",()=>{
 assert.equal(exactSentFolderMatch(valid),true);
 assert.equal(exactSentFolderMatch({...valid,message_id:"different-id"}),false);
 assert.equal(exactSentFolderMatch({...valid,to_json:JSON.stringify([{mail_address:"other@example.org"}])}),false);
 assert.equal(exactSentFolderMatch({...valid,sent_subject:"Different subject"}),false);
 assert.equal(exactSentFolderMatch({...valid,folder_id:"INBOX"}),false);
 assert.equal(exactSentFolderMatch({...valid,to_json:"not-json"}),false);
});

test("Business overview exposes acceptance separately from the synced Sent folder",async()=>{
 const [api,ui]=await Promise.all([
  readFile(new URL("../../functions/api/crm/business-overview.ts",import.meta.url),"utf8"),
  readFile(new URL("../../crm/business/business.mjs",import.meta.url),"utf8")
 ]);
 assert.match(api,/provider_accepted:\{\.\.\.asPair\(deliveries/);
 assert.match(api,/sent_folder_confirmed:metric\(sentFolderCounts/);
 assert.match(api,/m\.message_id=d\.provider_message_id AND m\.folder_id='SENT'/);
 assert.match(ui,/Messages accepted by Lark/);
 assert.match(ui,/Messages matched in Lark Sent/);
 assert.doesNotMatch(ui,/Prospecting emails recorded sent/);
});
