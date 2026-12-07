// First-party outreach engagement. Never infer inbox placement from an image.
export const TRACKING_PREFIX="https://energywithmark.com.au/api/outreach-track/";
export const GENERAL_LANDING="https://energywithmark.com.au/free-assessment/?request=assessment&utm_source=email&utm_medium=outreach&utm_campaign=general_business";
export const GAME_ON_LANDING="https://energywithmark.com.au/free-assessment/?request=assessment&utm_source=email&utm_medium=outreach&utm_campaign=game_on";
const GENERAL_CAMPAIGN_ID="e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506";
const ALLOWED_TOKEN=/^[A-Za-z0-9_-]{32,64}$/;
const scanner=/bot\b|crawler|spider|scan(?:ner)?\b|linkchecker|safe.?links|proofpoint|mimecast|barracuda|security|urlscan|virustotal|headless|googleimageproxy|applemail|cloudmark/i;
export function isValidToken(t){return typeof t==="string"&&ALLOWED_TOKEN.test(t);}
export function newTrackingToken(){
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
export async function hashTrackingToken(token){
 if(!isValidToken(token))throw Error("Invalid token");
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),
  b=>b.toString(16).padStart(2,"0")).join("");
}
export function engagementClassification(kind,agent=""){
 if(kind==="open")return scanner.test(agent)?"proxy_open":"open_signal";
 if(kind==="click")return scanner.test(agent)?"scanner_click":"click_signal";
 throw Error("Unknown engagement type");
}
export function landingUrl(campaignId){
 return campaignId===GENERAL_CAMPAIGN_ID?GENERAL_LANDING:GAME_ON_LANDING;
}
export function subjectStyle(subject){
 if(/electricity|power bill|energy bill/i.test(subject))return "bill_specific";
 if(/quick question/i.test(subject))return "quick_question";
 return "other";
}
export function ctaVariant(body){
 const first=String(body||"").split(/kind regards|cheers|regards|unsubscribe/i)[0];
 return /would .*free.*review|would .*free.*check|reply to this email/i.test(first)?"reply_first":"website_first";
}
const esc=text=>String(text).replaceAll("&","&amp;").replaceAll("<","&lt;")
 .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
function htmlFromPlain(body,token){
 const link=TRACKING_PREFIX+"click?t="+encodeURIComponent(token);
 // Linkify only Energy With Mark website links. Never track unsubscribe URLs.
 const regex=/https?:\/\/energywithmark\.com\.au\/[^\s<>]*|(?<!@)\benergywithmark\.com\.au(?:\/[^\s<>]*)?/gi;
 const raw=String(body);
 let html="",from=0;
 for(const match of raw.matchAll(regex)){
  const rawLink=match[0],start=match.index;
  html+=esc(raw.slice(from,start));
  const unsub=/api\/acquisition-unsubscribe/i.test(rawLink);
  const href=unsub?rawLink:link;
  html+='<a href="'+esc(href)+'" style="color:#174f83">'+esc(rawLink)+'</a>';
  from=start+rawLink.length;
 }
 html+=esc(raw.slice(from));
 return html;
}
export function buildTrackedMime({from,to,subject,body,token,encode64}){
 if(!isValidToken(token)||/[\r\n]/.test(from+to+subject))throw Error("Unsafe MIME input");
 const boundary="ewm-alt-"+crypto.randomUUID().replaceAll("-","");
 const html='<!doctype html><html><body><div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#142739;white-space:pre-wrap">'+
  htmlFromPlain(body,token)+'</div><p style="font:11px Arial,sans-serif;color:#777">'+
  'This message uses a small image to estimate opens and a first-party link to count visits. '+
  '<a href="https://energywithmark.com.au/privacy/">Privacy details</a>.</p>'+
  '<img src="'+TRACKING_PREFIX+'open?t='+encodeURIComponent(token)+'" width="1" height="1" alt="" style="display:none;border:0"></body></html>';
 const b64=value=>(encode64(new TextEncoder().encode(value)).match(/.{1,76}/g)||[]).join("\r\n");
 return ["From: "+from,"To: "+to,"Subject: "+subject,"MIME-Version: 1.0",
  'Content-Type: multipart/alternative; boundary="'+boundary+'"',"",
  "--"+boundary,'Content-Type: text/plain; charset="UTF-8"',
  "Content-Transfer-Encoding: base64","",b64(body),"",
  "--"+boundary,'Content-Type: text/html; charset="UTF-8"',
  "Content-Transfer-Encoding: base64","",b64(html),"",
  "--"+boundary+"--",""].join("\r\n");
}
export async function recordEngagement(db,token,kind,agent,now=new Date()){
 if(!isValidToken(token))return false;
 const hash=await hashTrackingToken(token);
 const candidate=await db.prepare("SELECT t.token_hash FROM acquisition_message_tracking t "+
  "JOIN acquisition_outreach_deliveries d ON d.draft_id=t.draft_id AND d.status='sent' "+
  "WHERE t.token_hash=? AND datetime(t.created_at)>=datetime(?,'-90 days') LIMIT 1")
  .bind(hash,now.toISOString()).first();
 if(!candidate)return false;
 const dayParts=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",
   year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(p=>[p.type,p.value]));
 const melbourneDay=dayParts.year+"-"+dayParts.month+"-"+dayParts.day;
 const result=await db.prepare("INSERT OR IGNORE INTO acquisition_message_engagement_events "+
  "(token_hash,event_kind,melbourne_day) VALUES (?,?,?)")
  .bind(hash,engagementClassification(kind,agent),melbourneDay).run();
 return Number(result.meta?.changes||0)===1;
}
