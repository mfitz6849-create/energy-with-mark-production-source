// Owner-visible connection readiness from recorded configuration only.
// NO provider API calls; never mistake granted scope or OAuth record for
// a successful provider read/send/book operation.
export function connectionScopes(value) {
 let values=[];
 if(Array.isArray(value))values=value;
 else if(typeof value==="string"){
  try{const j=JSON.parse(value);values=Array.isArray(j)?j:value.split(/[\s,]+/);}
  catch{values=value.split(/[\s,]+/);}
 }
 const safe=values.filter(x=>typeof x==="string"&&x.length<=160&&/^(?:[A-Za-z][A-Za-z0-9._:-]*|https:\/\/www\.googleapis\.com\/auth\/[A-Za-z0-9._/-]+)$/.test(x));
 return [...new Set(safe)].slice(0,24);
}
const hasScope=(scopes,value)=>scopes.includes(value);
const validFuture=(value,now)=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&Date.parse(value)>now.getTime();
export function recordedLarkHealth(row,configured,now=new Date()){
 const scopes=connectionScopes(row?.granted_scopes);
 const connected=Boolean(configured&&row?.status==="connected");
 const refreshExpired=Boolean(row?.refresh_token_expires_at && !validFuture(row.refresh_token_expires_at,now));
 const base=connected&&!refreshExpired;
 const inbox=base&&["mail:user_mailbox.message:readonly","mail:user_mailbox.folder:read","mail:user_mailbox.message.body:read"].every(x=>hasScope(scopes,x));
 const send=base&&hasScope(scopes,"mail:user_mailbox.message:send");
 const drafts=base&&hasScope(scopes,"mail:user_mailbox.message:modify");
 const syncAge=row?.last_synced_at&&Date.parse(row.last_synced_at);
 const ageHours=syncAge&&Number.isFinite(syncAge)?Math.max(0,(now.getTime()-syncAge)/3600000):null;
 let reason=!configured?"Mail application configuration missing":
  !row||row.status!=="connected"?"Lark account connection is not recorded as connected":
  refreshExpired?"Recorded refresh token has expired; reconnect the mailbox":
  !inbox?"Lark Inbox read permissions are not fully recorded":
  !send?"Lark message-send permission is not recorded":
  "Recorded permissions permit a live provider attempt; successful syncing and sending are separate checks";
 return {connected,ready_for_inbox_attempt:inbox,ready_for_send_attempt:send,ready_for_draft_attempt:drafts,
  refresh_expired:refreshExpired,has_sync_evidence:Boolean(row?.last_synced_at),sync_over_48_hours:ageHours!==null&&ageHours>48,
  provider_verified_now:false,reason,scopes};
}
export function recordedCalendarHealth(row,settings){
 const configured=Boolean(settings&&[settings.client_id,settings.client_secret,settings.token_key,settings.allowed_email].every(x=>typeof x==="string"&&x.trim()));
 const match=Boolean(row?.provider_email&&settings?.allowed_email&&String(row.provider_email).trim().toLowerCase()===String(settings.allowed_email).trim().toLowerCase());
 const scopes=connectionScopes(row?.scopes);
 const connected=Boolean(configured&&row?.status==="connected"&&match);
 const availability=connected&&hasScope(scopes,"https://www.googleapis.com/auth/calendar.events.freebusy");
 const booking=availability&&hasScope(scopes,"https://www.googleapis.com/auth/calendar.events.owned");
 const reason=!configured?"Calendar configuration missing":
  !row||row.status!=="connected"?"Calendar OAuth connection is not recorded as connected":
  !match?"Calendar account does not match the approved owner account":
  !availability?"Calendar free/busy scope is missing":
  !booking?"Calendar booking scope is missing":
  "Recorded scopes permit a live Calendar check; a provider response is still required";
 return {connected,ready_for_availability_attempt:availability,ready_for_booking_attempt:booking,
  provider_verified_now:false,reason,scopes};
}
