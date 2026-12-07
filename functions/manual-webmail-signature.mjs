// Manual Lark webmail handoff only. The CRM-approved body and SHA remain unchanged.
// The owner has an existing rich HTML signature with portrait in Lark.
import {APPROVED_EMAIL_SIGNATURE,withApprovedEmailSignature} from "./owner-signature.mjs";
import {GAME_ON_SIGNATURE} from "./campaign-message.mjs";
const STANDARD_SUFFIX="\n\nKind regards,\n\n"+APPROVED_EMAIL_SIGNATURE;
const GAME_ON_UNSUB="\n\nIf you'd rather not receive another email from me, unsubscribe: ";
const UNSUB_URL=/^https:\/\/energywithmark\.com\.au\/api\/acquisition-unsubscribe\?token=[A-Za-z0-9_-]+$/;
export function messageForNativeLarkSignature(approvedBody){
 if(typeof approvedBody!=="string")return null;
 const text=approvedBody.replace(/\r\n?/g,"\n").trim();
 if(!text||withApprovedEmailSignature(text)!==text)return null;
 if(text.endsWith(STANDARD_SUFFIX)){
  const message=text.slice(0,-STANDARD_SUFFIX.length).trimEnd();
  return message.includes("acquisition-unsubscribe?token=")?message+"\n\nKind regards,":null;
 }
 // Game On's current *approved* renderer places its known plain-text identity
 // signature before the recipient-specific unsubscribe link. Remove only that
 // exact identity block for the Lark composer, retaining all approved content
 // and the exact unsubscribe link. Neither the stored body nor its hash change.
 const index=text.lastIndexOf(GAME_ON_UNSUB);
 if(index<0)return null;
 const link=text.slice(index+GAME_ON_UNSUB.length);
 if(!UNSUB_URL.test(link))return null;
 const before=text.slice(0,index);
 const identity="\n\n"+GAME_ON_SIGNATURE;
 if(!before.endsWith(identity))return null;
 const message=before.slice(0,-identity.length).trimEnd();
 if(!message||!/[\w]/.test(message))return null;
 return message+GAME_ON_UNSUB+link;
}
