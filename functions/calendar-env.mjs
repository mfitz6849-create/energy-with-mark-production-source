// Owner-selected sole business Calendar account. Not a credential.
const APPROVED_CALENDAR_EMAIL="mark.fitzpatrick@classaenergy.com.au";
// Calendar settings adapter: reuse the existing OAuth client pair only when both
// values come from the same generation. Never reveal secret values to the browser.
const current=["GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET"];
const legacy=["GOOGLE_OAUTH_CLIENT_ID","GOOGLE_OAUTH_CLIENT_SECRET"];
const nonempty=value=>typeof value==="string"&&value.trim().length>0;
export function resolveCalendarSettings(env){
 const pair=current.every(name=>nonempty(env?.[name]))?current:
   legacy.every(name=>nonempty(env?.[name]))?legacy:null;
 const key=nonempty(env?.GOOGLE_CALENDAR_TOKEN_KEY)?"GOOGLE_CALENDAR_TOKEN_KEY":
   nonempty(env?.GOOGLE_OAUTH_TOKEN_KEY)?"GOOGLE_OAUTH_TOKEN_KEY":null;
 const account=nonempty(env?.GOOGLE_CALENDAR_ALLOWED_EMAIL)?"GOOGLE_CALENDAR_ALLOWED_EMAIL":
   nonempty(env?.EWM_GOOGLE_ACCOUNT_EMAIL)?"EWM_GOOGLE_ACCOUNT_EMAIL":null;
 const accountMismatch=Boolean(account&&env[account].trim().toLowerCase()!==APPROVED_CALENDAR_EMAIL);
 const settings={
   client_id:pair?env[pair[0]].trim():"",
   client_secret:pair?env[pair[1]].trim():"",
   token_key:key?env[key].trim():"",
   allowed_email:APPROVED_CALENDAR_EMAIL
 };
 const present={client_id:Boolean(pair),client_secret:Boolean(pair),token_key:Boolean(key),allowed_email:!accountMismatch};
 const source={client_id:pair?(pair===current?"current":"legacy"):"missing",
 client_secret:pair?(pair===current?"current":"legacy"):"missing",
 token_key:key?(key==="GOOGLE_CALENDAR_TOKEN_KEY"?"current":"legacy"):"missing",
 allowed_email:accountMismatch?"conflict":account?(account==="GOOGLE_CALENDAR_ALLOWED_EMAIL"?"current":"legacy"):"owner_approved"};
 const missing=[];
 if(!pair)missing.push("GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET (matching OAuth pair)");
 if(!key)missing.push("GOOGLE_CALENDAR_TOKEN_KEY");
 if(accountMismatch)missing.push("GOOGLE_CALENDAR_ALLOWED_EMAIL (must match the approved Calendar account)");
 return {settings,source,present,missing,configured:missing.length===0};
}
export const CALENDAR_CALLBACK_URL="https://energywithmark.com.au/api/crm/calendar/callback";
