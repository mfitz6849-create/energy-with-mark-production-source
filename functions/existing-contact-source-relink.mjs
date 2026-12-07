// Narrow source-relink path for an already-saved, unsuppressed, unassigned
// prospect whose original official domain has changed or contact role was
// recorded inaccurately. DOES NOT record permission or approve a marketing send.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY=/^intake-research-[0-9a-f]{32}$/i;
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+\.[^\s@<>]+$|^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const ROLES=new Set(["President","Club Secretary","Treasurer","CEO","GM","General Manager","Vice President","Administration","General enquiries"]);
const key="original-contact-source-relink:v1:";
function secureUrl(s){
 try{const u=new URL(String(s||"").trim());return u.protocol==="https:"&&!u.username&&!u.password&&u.hostname.includes(".")&&
  !/^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(u.hostname)?u:null;
 }catch{return null;}
}
const host=s=>s.hostname.toLowerCase().replace(/^www\./,"");
export function checkSourceRelinkInput(v,now=new Date()){
 if(!v||typeof v!=="object"||Array.isArray(v))return{ok:false,error:"Provide exact existing prospect source evidence."};
 const allowed=new Set(["action","prospect_id","organization_name","existing_email","existing_role","original_source_url",
  "new_main_source_url","new_contact_source_url","new_role","identity_evidence","contact_evidence",
  "checked_on","checked_organization","checked_published_address","no_solicitation_notice","understand_not_consent"]);
 if(Object.keys(v).some(k=>!allowed.has(k))||v.action!=="refresh_existing_contact_source")
  return{ok:false,error:"Unsupported original-source correction."};
 const id=String(v.prospect_id||"").trim();
 const org=String(v.organization_name||"").trim(),email=String(v.existing_email||"").trim().toLowerCase();
 const oldrole=String(v.existing_role||"").trim(),role=String(v.new_role||"").trim();
 const old=secureUrl(v.original_source_url),main=secureUrl(v.new_main_source_url),contact=secureUrl(v.new_contact_source_url);
 const identity=String(v.identity_evidence||"").trim(),evidence=String(v.contact_evidence||"").trim();
 const day=String(v.checked_on||""),ms=/^\d{4}-\d{2}-\d{2}$/.test(day)?Date.parse(day+"T00:00:00Z"):NaN;
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Australia/Melbourne",day:"2-digit",month:"2-digit",year:"numeric"}).formatToParts(now).map(x=>[x.type,x.value]));
 const today=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day));
 if(!(UUID.test(id)||LEGACY.test(id))||org.length<3||org.length>160||!EMAIL.test(email)||
  oldrole.length<2||oldrole.length>120||!ROLES.has(role)||
  !old||!main||!contact||host(main)!==host(contact)||
  identity.length<65||identity.length>450||evidence.length<65||evidence.length>450||
  !evidence.toLowerCase().includes(email)||
  !Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day||ms>today||today-ms>90*86400000||
  v.checked_organization!==true||v.checked_published_address!==true||
  v.no_solicitation_notice!==false||v.understand_not_consent!==true)
  return{ok:false,error:"An exact first-party identity, address, role, source and current check are required."};
 return{ok:true,value:{id,org,email,oldrole,role,old:old.toString(),main:main.toString(),contact:contact.toString(),
   identity,evidence,day}};
}
export async function refreshExistingContactSource(env,requestBody,now=new Date()){
 const checked=checkSourceRelinkInput(requestBody,now);
 if(!checked.ok)return{status:400,...checked};
 const p=checked.value,db=env.DB;
 const row=await db.prepare(
  "SELECT * FROM acquisition_prospects WHERE id=? AND campaign_id IS NULL LIMIT 1"
 ).bind(p.id).first();
 if(!row)return{ok:false,status:404,error:"Original unassigned prospect unavailable."};
 const normalize=v=>{try{return new URL(String(v)).toString()}catch{return""}};
 if(row.organization_name!==p.org||String(row.contact_email||"").trim().toLowerCase()!==p.email||
  String(row.contact_role||"")!==p.oldrole||normalize(row.source_url)!==p.old||
  row.contact_basis!=="none"||Number(row.contact_suppressed)!==0||
  !["needs_permission","researched"].includes(row.status)||
  row.contact_address_source_url)
  return{ok:false,status:409,error:"Original research record has changed or already has a reviewed address source."};
 const [draft,person,events,mail,delivery,other]=await Promise.all([
  db.prepare("SELECT 1 FROM acquisition_outreach_drafts WHERE prospect_id=? LIMIT 1").bind(p.id).first(),
  db.prepare("SELECT 1 FROM people WHERE lower(email)=? AND do_not_contact=1 LIMIT 1").bind(p.email).first(),
  db.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','message_sent','consultation_booked') LIMIT 1").bind(p.id).first(),
  db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=? OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) j WHERE lower(json_extract(j.value,'$.mail_address'))=?)) LIMIT 1").bind(p.email,p.email).first(),
  db.prepare("SELECT 1 FROM acquisition_outreach_deliveries v JOIN acquisition_prospects x ON x.id=v.prospect_id WHERE lower(x.contact_email)=? LIMIT 1").bind(p.email).first(),
  db.prepare("SELECT 1 FROM acquisition_prospects WHERE lower(contact_email)=? AND id<>? LIMIT 1").bind(p.email,p.id).first()
 ]);
 if(draft||person||events||mail||delivery||other)
  return{ok:false,status:409,error:"The recipient has a prior draft, contact or suppression; research cannot overwrite it."};
 const value=("RESEARCH ONLY — NOT CONSENT. Current first-party address and role verified "+p.day+
  ". "+p.evidence).slice(0,500);
 const eventDetail=JSON.stringify({kind:"original_official_contact_source_refresh_v1",
  original_organization_name:row.organization_name,original_source_url:row.source_url,
  original_contact_role:row.contact_role,old_source_checked_at:row.source_checked_at,
  new_main_source_url:p.main,new_contact_source_url:p.contact,new_role:p.role,
  original_research_key:row.idempotency_key,identity_evidence:p.identity,
  contact_evidence:p.evidence,verified_at:p.day,marketing_permission:false,
  campaign_assigned:false,draft_created:false,customer_email_sent:false});
 const results=await db.batch([
  db.prepare(
   "UPDATE acquisition_prospects SET source_url=?,website_url=?,source_checked_at=?,contact_address_source_url=?,contact_role=?,contact_evidence=?,"+
   "contact_basis='none',status='needs_permission',updated_at=CURRENT_TIMESTAMP "+
   "WHERE id=? AND organization_name=? AND lower(contact_email)=? AND contact_role=? AND source_url=? "+
   "AND campaign_id IS NULL AND contact_basis='none' AND contact_suppressed=0 "+
   "AND (contact_address_source_url IS NULL OR trim(contact_address_source_url)='') "+
   "AND status IN ('needs_permission','researched') "+
   "AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id)"
  ).bind(p.main,p.main,p.day+"T00:00:00.000Z",p.contact,p.role,value,
   p.id,p.org,p.email,p.oldrole,row.source_url),
  db.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) VALUES (?,?,'research_logged',?,?,?,'system:original_contact_source_refresh','owner_reported')")
   .bind(crypto.randomUUID(),p.id,p.contact,eventDetail,key+p.id)
 ]);
 if(results.some(r=>!r?.success)||Number(results[0]?.meta?.changes)!==1||Number(results[1]?.meta?.changes)!==1)
  return{ok:false,status:503,error:"Original source correction needs a database readback; no recipient was approved."};
 const saved=await db.prepare(
  "SELECT id,source_url,contact_address_source_url,contact_role,contact_basis,contact_email,campaign_id,status FROM acquisition_prospects WHERE id=?"
 ).bind(p.id).first();
 if(saved?.source_url!==p.main||saved?.contact_address_source_url!==p.contact||
  saved?.contact_role!==p.role||saved?.contact_basis!=="none"||saved?.campaign_id!==null||
  String(saved.contact_email||"").toLowerCase()!==p.email)
  return{ok:false,status:503,error:"Saved original source did not pass exact readback."};
 return{ok:true,status:200,prospect_id:p.id,review_stage:"current_original_source_verified",
  legal_marketing_permission:"not_established",draft_created:false,emails_sent:0,
  next:"Review case-specific role relevance and marketing basis separately under the existing CRM permission process."};
}