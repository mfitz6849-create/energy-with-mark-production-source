import type { Env } from "../_auth";
const page=(content:string,status=200)=>new Response("<!doctype html><html lang=\"en-AU\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><meta name=\"robots\" content=\"noindex,nofollow\"><title>Email preferences | Energy With Mark</title><body style=\"font:18px system-ui;max-width:44rem;margin:3rem auto;padding:1rem;color:#10213b\"><h1>Email preferences</h1>"+content+"</body></html>",{status,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"}});
async function hash(token:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const token=new URL(request.url).searchParams.get("token")||"";
 if(!/^[A-Za-z0-9_-]{40,50}$/.test(token))return page("<p>This unsubscribe link is invalid or has expired.</p>",404);
 const row=await env.DB.prepare("SELECT used_at FROM acquisition_unsubscribe_tokens WHERE token_sha256=?").bind(await hash(token)).first<{used_at:string|null}>();
 if(!row)return page("<p>This unsubscribe link is invalid or has expired.</p>",404);
 if(row.used_at)return page("<p>This address is already unsubscribed from campaign email.</p>");
 return page("<p>Confirm that you no longer want Energy With Mark marketing emails.</p><form method=\"post\" action=\"/api/acquisition-unsubscribe\"><input type=\"hidden\" name=\"token\" value=\""+token+"\"><button type=\"submit\">Unsubscribe</button></form><p>This does not change replies to a request you made.</p>");
};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/x-www-form-urlencoded"))return page("<p>Confirm using the unsubscribe button on the page.</p>",415);
 const token=new URLSearchParams(await request.text()).get("token")||"";
 if(!/^[A-Za-z0-9_-]{40,50}$/.test(token))return page("<p>This unsubscribe link is invalid or has expired.</p>",404);
 const digest=await hash(token),row=await env.DB.prepare("SELECT prospect_id,used_at FROM acquisition_unsubscribe_tokens WHERE token_sha256=?").bind(digest).first<{prospect_id:string;used_at:string|null}>();
 if(!row)return page("<p>This unsubscribe link is invalid or has expired.</p>",404);
 if(row.used_at)return page("<p>This address is already unsubscribed from campaign email.</p>");
 const p=await env.DB.prepare("SELECT crm_person_id,contact_email FROM acquisition_prospects WHERE id=?").bind(row.prospect_id).first<{crm_person_id:string|null;contact_email:string|null}>();
 const email=String(p?.contact_email||"").trim().toLowerCase();
 const statements=[env.DB.prepare("UPDATE acquisition_unsubscribe_tokens SET used_at=CURRENT_TIMESTAMP WHERE token_sha256=? AND used_at IS NULL").bind(digest),
 // One unsubscribe applies to this email address across all matching prospect records.
 env.DB.prepare("UPDATE acquisition_prospects SET contact_suppressed=1,status='disqualified',updated_at=CURRENT_TIMESTAMP WHERE id=? OR (?<>'' AND lower(trim(contact_email))=?)").bind(row.prospect_id,email,email),
 env.DB.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,crm_person_id,event_type,details_json,idempotency_key,created_by) SELECT ?,?,crm_person_id,'unsubscribed','{}',?,'system:unsubscribe' FROM acquisition_prospects WHERE id=?").bind(crypto.randomUUID(),row.prospect_id,"unsubscribe:"+row.prospect_id,row.prospect_id)];
 if(email)statements.push(env.DB.prepare("UPDATE people SET do_not_contact=1 WHERE lower(trim(email))=?").bind(email));
 if(p?.crm_person_id)statements.push(env.DB.prepare("UPDATE people SET do_not_contact=1 WHERE id=?").bind(p.crm_person_id));
 await env.DB.batch(statements);
 return page("<p>Your address has been unsubscribed from Energy With Mark campaign email. We will not send further Energy With Mark marketing email to this address.</p>");
};
