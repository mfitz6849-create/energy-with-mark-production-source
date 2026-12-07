// Read-only source-to-receipt comparison. A Library manifest is NOT proof of
// actual sent, arrived, public, approved or scheduled original media.
import {screenRecentStudioCandidates} from "./studio-candidate-version-policy.mjs";
export function reconcilePrivateStudioReceipts(catalogue,receipts){
 if(!Array.isArray(catalogue)||catalogue.length>200||
    !Array.isArray(receipts)||receipts.length>300)throw Error("Unbounded transfer comparison.");
 const sources=screenRecentStudioCandidates(catalogue);
 const exact=new Map();
 for(const x of receipts){
  if(!x||!["social_video","social_artwork"].includes(x.kind))continue;
  const key=x.kind+"|"+String(x.source_id||"")+"|"+String(x.sha256||"").toLowerCase();
  if(!exact.has(key))exact.set(key,x);
 }
 const sources_status=sources.map(x=>{
  const expectedKind=x.kind==="video"?"social_video":"social_artwork";
  const key=expectedKind+"|"+x.source_id+"|"+String(x.source_sha256).toLowerCase();
  const match=exact.get(key);
  const state=!x.eligible_for_owner_intake?"superseded":
   !match?"not_confirmed":
   match.state==="verified_private"?"verified_private":
   match.state==="held"?"held":"blocked";
  return {source_id:x.source_id,title:x.title,kind:x.kind,
   source_file:String(x.library_path).split("/").pop(),
   state,received_at:match?.received_at||null,receipt_state:match?.state||null,
   current_source:x.eligible_for_owner_intake===true};
 });
 const current=sources_status.filter(x=>x.current_source);
 const confirmed=current.filter(x=>x.state==="verified_private");
 const pending=current.filter(x=>x.state==="not_confirmed");
 const held=current.filter(x=>x.state==="held"||x.state==="blocked");
 return {source_count:sources_status.length,current_source_count:current.length,
  confirmed_private_count:confirmed.length,not_confirmed_count:pending.length,
  blocked_or_held_count:held.length,superseded_count:sources_status.length-current.length,
  sources:sources_status,
  limitations:"Source inventory is the trusted Studio catalogue snapshot, not every file or draft in ChatGPT Library. An unconfirmed receipt is not proof a transfer was attempted, failed or lost. Sending state is unavailable here. No approval or publication follows from receipt."};
}
