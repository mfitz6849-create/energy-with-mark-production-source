function normalAddress(value){return String(value||"").trim().toLowerCase()}

// A Lark send response confirms provider acceptance. Confirm a Sent-folder
// entry only when the synced provider row agrees on message ID, folder,
// recipient and subject. This does not claim recipient delivery or readership.
export function exactSentFolderMatch(row){
 if(!row||!row.provider_message_id||row.provider_message_id!==row.message_id||row.folder_id!=="SENT")return false;
 if(!row.expected_subject||row.expected_subject!==row.sent_subject)return false;
 if(!normalAddress(row.contact_email))return false;
 let recipients;
 try{recipients=JSON.parse(row.to_json||"[]")}catch{return false}
 if(!Array.isArray(recipients))return false;
 return recipients.some(item=>normalAddress(item?.mail_address)===normalAddress(row.contact_email));
}
