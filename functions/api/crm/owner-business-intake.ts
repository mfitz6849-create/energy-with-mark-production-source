// Owner-only manual business discoveries. No verified facts, contact consent, drafts or sends.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
type E=Env&{EWM_MEDIA?:R2Bucket};
const PLAN_KEY="owner/campaign-direction/v1/current.json";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const fail=(error:string,status=400)=>json({ok:false,error,contact_permission_changed:false,external_emails_sent:0},status);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const states=new Set(["ACT","NSW","NT","QLD","SA","TAS","VIC","WA"]);
const sectors=new Set(["business","industrial","farm","club","community","partner"]);
const safeText=(input:unknown,max:number)=>{
 if(input===undefined||input===null||input==="")return "";
 if(typeof input!=="string")return null;
 const v=input.trim().replace(/\s+/g," ");
 return v.length<=max&&!/[\x00-\x08\x0b-\x1f\x7f]/.test(v)?v:null;
};
const cleanUrl=(raw:string)=>{
 if(!raw)return "";
 try{
  const u=new URL(raw);
  if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes(".")||
     /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(u.hostname))return null;
  u.hash="";return u.toString();
 }catch{return null;}
};
async function owner(request:Request,env:E){
 return isOwnerApplicationHost(new URL(request.url).hostname)?await requireOwner(request,env):null;
}
async function campaignChoice(env:E,id:string){
 if(!id)return {id:null,name:null};
 if(!env.EWM_MEDIA)return null;
 const obj=await env.EWM_MEDIA.get(PLAN_KEY);
 if(!obj)return null;
 const plan=await obj.json<{campaigns?:Array<{id:string;name:string;status:string}>}>();
 const campaign=plan.campaigns?.find(x=>x.id===id&&["active","research"].includes(x.status));
 return campaign&&typeof campaign.name==="string"?{id:campaign.id,name:campaign.name}:null;
}
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!(await owner(request,env)))return fail("Owner sign-in required.",401);
 const u=new URL(request.url),q=safeText(u.searchParams.get("q")||"",80);
 if(q===null)return fail("Search is too long.");
 if(u.searchParams.has("id")){
  const intakeId=u.searchParams.get("id")||"";
  if(!uuid.test(intakeId))return fail("Invalid research request.");
  try{
   const row=await env.DB.prepare("SELECT id,organization_name,website_url,business_email,contact_phone,address_text,discovery_source,locality,state,sector_hint,owner_notes,preferred_campaign_id,status,updated_at FROM acquisition_owner_business_intake WHERE id=? LIMIT 1").bind(intakeId).first<any>();
   if(!row)return fail("That business discovery was not found.",404);
   return json({ok:true,record:row,contact_basis:"not_established",external_emails_sent:0});
  }catch{return fail("The saved business could not be checked.",503);}
 }
 if(u.searchParams.has("prospect_id")){
  const prospectId=u.searchParams.get("prospect_id")||"";
  if(!uuid.test(prospectId))return fail("Invalid business identifier.");
  try{
   const p=await env.DB.prepare("SELECT id,organization_name,sector,state,website_url,contact_email,verified_facts,source_url,source_checked_at,contact_basis,contact_suppressed,campaign_id,status,created_at,updated_at FROM acquisition_prospects WHERE id=? LIMIT 1").bind(prospectId).first<any>();
   if(!p)return fail("That researched business was not found.",404);
   const [events,drafts]=await Promise.all([
    env.DB.prepare("SELECT event_type,source_reference,occurred_at FROM acquisition_events WHERE prospect_id=? ORDER BY occurred_at DESC LIMIT 25").bind(prospectId).all(),
    env.DB.prepare("SELECT d.id,d.subject,d.status,d.created_at,c.name AS campaign_name,x.status AS delivery_status,x.sent_at FROM acquisition_outreach_drafts d LEFT JOIN acquisition_campaigns c ON c.id=d.campaign_id LEFT JOIN acquisition_outreach_deliveries x ON x.draft_id=d.id WHERE d.prospect_id=? ORDER BY d.created_at DESC LIMIT 20").bind(prospectId).all()
   ]);
   return json({ok:true,prospect:p,events:events.results||[],drafts:drafts.results||[],note:"Draft ready is not proof of sending; provider status is shown separately."});
  }catch{return fail("Could not verify this business history.",503);}
 }
 const offset=Number(u.searchParams.get("offset")||0);
 if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return fail("Invalid research page.");
 const query="%"+q.toLowerCase()+"%";
 try{
  const [records,number]=await Promise.all([
   env.DB.prepare("SELECT id,organization_name,website_url,business_email,contact_phone,address_text,discovery_source,locality,state,sector_hint,owner_notes,preferred_campaign_name,status,linked_prospect_id,created_at FROM acquisition_owner_business_intake WHERE (?='' OR lower(organization_name) LIKE ? OR lower(coalesce(business_email,'')) LIKE ? OR lower(coalesce(locality,'')) LIKE ? OR lower(coalesce(state,'')) LIKE ? OR lower(coalesce(preferred_campaign_name,'')) LIKE ?) ORDER BY created_at DESC,id DESC LIMIT 26 OFFSET ?")
    .bind(q,query,query,query,query,query,offset).all(),
   env.DB.prepare("SELECT COUNT(*) AS n FROM acquisition_owner_business_intake WHERE (?='' OR lower(organization_name) LIKE ? OR lower(coalesce(business_email,'')) LIKE ? OR lower(coalesce(locality,'')) LIKE ? OR lower(coalesce(state,'')) LIKE ? OR lower(coalesce(preferred_campaign_name,'')) LIKE ?)")
    .bind(q,query,query,query,query,query).first<{n:number}>()
  ]);
  const rows=(records.results||[]).slice(0,25) as any[];
  return json({ok:true,records:rows,total:Number(number?.n||0),offset,has_more:(records.results||[]).length>25,read_only:true,
   legal_send_clearance_verified:false,external_emails_sent:0});
 }catch{return fail("Manual business research records are unavailable.",503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const actor=await owner(request,env);
 if(!actor)return fail("Owner sign-in required.",401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return fail("Save from the signed-in business system.",403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return fail("JSON required.",415);
 if(Number(request.headers.get("content-length")||0)>10000)return fail("This business note is too large.",413);
 let raw:Record<string,unknown>;
 try{
  const body=await request.text();if(body.length>10000)throw Error();
  const parsed=JSON.parse(body);
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error();
  raw=parsed;
 }catch{return fail("The business details could not be read.");}
 if(raw.action==="link_research"){
  // Research completion can only point at a separately verified CRM research record.
  // This action does not create or alter verified facts, contacts or marketing authority.
  const rid=String(raw.id||""),pid=String(raw.prospect_id||"");
  if(!uuid.test(rid)||!uuid.test(pid))return fail("Choose valid saved research records.");
  try{
   const exists=await env.DB.prepare("SELECT id,organization_name,website_url,contact_email FROM acquisition_prospects WHERE id=? LIMIT 1").bind(pid).first();
   if(!exists)return fail("A verified existing research record is required.",409);
   const requestRow=await env.DB.prepare("SELECT organization_name,website_url,business_email FROM acquisition_owner_business_intake WHERE id=? LIMIT 1").bind(rid).first<any>();
   if(!requestRow)return fail("The owner research request was not found.",404);
   const sameName=String(requestRow.organization_name||"").trim().toLowerCase()===String((exists as any).organization_name||"").trim().toLowerCase();
   const sameSite=Boolean(requestRow.website_url)&&String(requestRow.website_url).toLowerCase()===String((exists as any).website_url||"").toLowerCase();
   const sameEmail=Boolean(requestRow.business_email)&&String(requestRow.business_email).toLowerCase()===String((exists as any).contact_email||"").toLowerCase();
   if(!sameName&&!sameSite&&!sameEmail)return fail("The two business identities do not match. Keep the request pending.",409);
   const res=await env.DB.prepare("UPDATE acquisition_owner_business_intake SET linked_prospect_id=?,status='research_complete',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('pending_research','researching','identity_hold')").bind(pid,rid).run();
   if(Number(res.meta?.changes||0)!==1)return fail("The intake request is no longer available to complete.",409);
   return json({ok:true,id:rid,linked_prospect_id:pid,status:"research_complete",external_emails_sent:0});
  }catch{return fail("Could not link verified research. Nothing was sent.",503);}
 }
 const updating=raw.action==="update";
 if(!updating&&raw.action!=="create")return fail("Unsupported research action.");
 if(updating&&!uuid.test(String(raw.id||"")))return fail("Choose a valid owner discovery to edit.");
 const allowed=new Set(["action","id","submission_token","organization_name","website_url","business_email","contact_phone","address_text","discovery_source","locality","state","sector_hint","owner_notes","campaign_id"]);
 if(Object.keys(raw).some(k=>!allowed.has(k)))return fail("Only the requested business details may be saved.");
 const token=String(raw.submission_token||"");
 if(!updating&&!uuid.test(token))return fail("This form needs a unique save reference. Refresh and retry.");
 const name=safeText(raw.organization_name,160),websiteRaw=safeText(raw.website_url,600),
  emailRaw=safeText(raw.business_email,254),phone=safeText(raw.contact_phone,60),address=safeText(raw.address_text,240),discovery=safeText(raw.discovery_source,20),locality=safeText(raw.locality,120),
  state=safeText(raw.state,3),sector=safeText(raw.sector_hint,20),notes=safeText(raw.owner_notes,1600),
  campaignId=safeText(raw.campaign_id,36);
 if([name,websiteRaw,emailRaw,phone,address,discovery,locality,state,sector,notes,campaignId].includes(null)||!name||name.length<2)
  return fail("Enter a business name (2–160 characters) and keep the optional details concise.");
 const website=cleanUrl(websiteRaw!);
 if(website===null)return fail("Use an HTTPS business website, or leave it blank.");
 const email=(emailRaw||"").toLowerCase();
 if(email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))return fail("Enter a valid business email, or leave it blank.");
 if(state&&!states.has(state))return fail("Choose an Australian state or leave it unknown.");
 if(sector&&!sectors.has(sector))return fail("Choose a supported business category or let AI investigate.");
 if(discovery&&!["in_person","recommendation","website","event","other"].includes(discovery))return fail("Choose a valid discovery source.");
 if(campaignId&&!uuid.test(campaignId))return fail("Choose a current campaign.");
 let campaign:{id:string|null;name:string|null}|null;
 try{campaign=await campaignChoice(env,campaignId||"");}
 catch{return fail("The selected campaign could not be checked. No business saved.",503);}
 if(!campaign)return fail("That campaign is no longer open for research. Refresh the campaign list.",409);
 const normalized=name.toLowerCase().replace(/\s+/g," ");
 if(updating){
  const requestId=String(raw.id);
  try{
   const current=await env.DB.prepare("SELECT status FROM acquisition_owner_business_intake WHERE id=?").bind(requestId).first<{status:string}>();
   if(!current)return fail("This business research request could not be found.",404);
   if(!["pending_research","researching","identity_hold"].includes(current.status))
    return fail("Research is already linked to a verified record. Use that record for further changes.",409);
   const duplicate=await env.DB.prepare("SELECT id FROM acquisition_owner_business_intake WHERE id<>? AND ((business_email IS NOT NULL AND business_email<>'' AND business_email=?) OR (website_url IS NOT NULL AND website_url<>'' AND website_url=?) OR ((?<>'' OR ?<>'') AND normalized_name=? AND coalesce(state,'')=? AND coalesce(locality,'')=?)) LIMIT 1")
    .bind(requestId,email,website,state||"",locality||"",normalized,state||"",locality||"").first();
   if(duplicate)return fail("These details already belong to a different saved research request. Review that record before changing this one.",409);
   const updated=await env.DB.prepare("UPDATE acquisition_owner_business_intake SET organization_name=?,normalized_name=?,website_url=?,business_email=?,contact_phone=?,address_text=?,discovery_source=?,locality=?,state=?,sector_hint=?,owner_notes=?,preferred_campaign_id=?,preferred_campaign_name=?,status='pending_research',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('pending_research','researching','identity_hold')")
    .bind(name,normalized,website||null,email||null,phone||null,address||null,discovery||null,locality||null,state||null,sector||null,notes||"",campaign.id,campaign.name,requestId).run();
   if(Number(updated.meta?.changes||0)!==1)return fail("The research request changed; reopen it before editing.",409);
   return json({ok:true,id:requestId,status:"pending_research",contact_basis:"not_established",external_emails_sent:0,
    message:"The owner-supplied research clues were updated. No permission, campaign or message was changed."});
  }catch{return fail("The research request could not be updated. No email sent.",503);}
 }
 try{
  const prior=await env.DB.prepare("SELECT id,status,linked_prospect_id FROM acquisition_owner_business_intake WHERE submission_token=? LIMIT 1").bind(token).first<any>();
  if(prior)return json({ok:true,duplicate:true,id:prior.id,status:prior.status,linked_prospect_id:prior.linked_prospect_id,
   contact_basis:"not_established",external_emails_sent:0});
  // Exact email/site or same name+location are safe duplicate *signals*, never permission to overwrite another business.
  const existing=await env.DB.prepare("SELECT id,status FROM acquisition_owner_business_intake WHERE (business_email IS NOT NULL AND business_email<>'' AND business_email=?) OR (website_url IS NOT NULL AND website_url<>'' AND website_url=?) OR ((?<>'' OR ?<>'') AND normalized_name=? AND coalesce(state,'')=? AND coalesce(locality,'')=?) ORDER BY created_at DESC LIMIT 1")
   .bind(email,website,state||"",locality||"",normalized,state||"",locality||"").first<any>();
  if(existing)return json({ok:true,duplicate:true,id:existing.id,status:existing.status,
   message:"This business already has an owner research request. Its existing details were kept unchanged.",contact_basis:"not_established",external_emails_sent:0});
  const matches=await env.DB.prepare("SELECT id,organization_name FROM acquisition_prospects WHERE (?<>'' AND lower(contact_email)=?) OR (?<>'' AND lower(website_url)=?) OR lower(organization_name)=? LIMIT 5")
   .bind(email,email,website,website,normalized).all();
  const id=crypto.randomUUID();
  const inserted=await env.DB.prepare("INSERT INTO acquisition_owner_business_intake (id,submission_token,organization_name,normalized_name,website_url,business_email,contact_phone,address_text,discovery_source,locality,state,sector_hint,owner_notes,preferred_campaign_id,preferred_campaign_name,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
   .bind(id,token,name,normalized,website||null,email||null,phone||null,address||null,discovery||null,locality||null,state||null,sector||null,notes||"",campaign.id,campaign.name,actor.email).run();
  if(!inserted.success)return fail("The business could not be saved.",503);
  return json({ok:true,id,status:"pending_research",potential_existing_records:(matches.results||[]).length,
   contact_basis:"not_established",campaign_assigned:false,external_emails_sent:0,
   message:"Saved for AI research. Your notes are unverified; no campaign or contact permission was activated."},201);
 }catch(error){
  console.error("Owner business intake failed",error instanceof Error?error.name:"database_error");
  return fail("Could not confirm the save. Reopen Research Records to check before retrying.",503);
 }
};
