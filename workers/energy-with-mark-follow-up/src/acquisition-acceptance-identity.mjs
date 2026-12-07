// Distinguish an SMTP RFC Message-ID from a provider-issued Lark Mail ID.
// An SMTP 250 confirms acceptance for relay only; no provider message ID,
// Sent-folder match or recipient-delivery assertion can be inferred.
export function acceptedOutreachIdentity({smtpMode,messageId=null,rfcMessageId=null}={}){
 if(smtpMode){
  if(typeof rfcMessageId!=="string"||
     !/^<ewm\.[0-9a-f]{32}@energywithmark\.com\.au>$/.test(rfcMessageId))
   throw Error("smtp_rfc_message_id_invalid");
  return {
   providerMessageId:null,
   sourceReference:rfcMessageId,
   details:{
    provider:"lark_smtp",transport:"smtp",provider_message_id:null,
    rfc_message_id:rfcMessageId,status:"accepted_by_provider",
    sent_folder_confirmed:false,recipient_delivery_confirmed:false
   }
  };
 }
 if(typeof messageId!=="string"||!messageId.trim())throw Error("lark_provider_id_missing");
 return {
  providerMessageId:messageId,
  sourceReference:messageId,
  details:{
   provider:"lark_mail",transport:"lark_api",provider_message_id:messageId,
   rfc_message_id:null,status:"accepted_by_provider",
   sent_folder_confirmed:false,recipient_delivery_confirmed:false
  }
 };
}
