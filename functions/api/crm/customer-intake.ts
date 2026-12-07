// One real owner-only Customer intake and manual-contact record in the existing D1 CRM.
// No fabricated email, consent, enquiry or provider communication.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
type E=Env&{DB:D1Database};
const send=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const states=new Set(["","VIC","NSW","QLD","ACT","SA","WA","TAS","NT"]);
const customerTypes=new Set(["individual","household","business","farm","community","partner","unknown"]);
const channels=new Set(["in_person","incoming_call","sms","unmonitored_email","referral","other"]);
const activities=new Set(["incoming_call","outgoing_call","incoming_sms","outgoing_sms","incoming_email","meeting","bill_received_elsewhere","note","other"]);
const interests=new Set(["solar","battery","solar_battery","energy_assessment","bill_review","commercial_solar","roofreturn","ev_charging","hot_water","other"]);
const t=(x:unknown,max:number)=>typeof x==="string"?x.trim().slice(0,max+1):"";
const validate=(x:string,n:number)=>x.length<=n&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(x);
const getBody=async(req:Request)=>{
 if(!req.headers.get("content-type")?.includes("application/json")||Number(req.headers.get("content-length")||0)>8000)throw Error("invalid_body");
 const raw=await req.text();if(raw.length>8000)throw Error("invalid_body");
 const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error("invalid_body");
 return parsed as Record<string,unknown>;
};
const owner=async(req:Request,env:E)=>{
 if(!isOwnerApplicationHost(new URL(req.url).hostname))return null;
 return await requireOwner(req,env);
};
const event=(env:E,customer:string,actor:string,eventType:"customer_created"|"customer_updated",details:Record<string,unknown>,at:string)=>{
 return env.DB.prepare("INSERT INTO customer_relationship_events(id,customer_id,actor_email,event_type,subject_type,subject_id,details_json,occurred_at) VALUES(?,?,?,?,?,?,?,?)")
 .bind(crypto.randomUUID(),customer,actor,eventType,"customer",customer,JSON.stringify(details),at);
};
const publicResult=(result:D1Result[]|undefined,expected:number)=>!!result&&result.length===expected&&result.every(r=>r.success!==false);
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const actor=await owner(request,env);
 if(!actor)return send({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return send({error:"Open this inside your signed-in CRM."},403);
 if(!env.DB)return send({error:"Customer database unavailable."},503);
 let b:Record<string,unknown>;
 try{b=await getBody(request)}catch{return send({error:"Please provide a valid, short customer record."},400)}
 const action=t(b.action,40);
 if(action==="record_contact"){
  const customer=t(b.customer_id,200),kind=t(b.kind,30),note=t(b.note,2000);
  if(!customer||!activities.has(kind)||!note||!validate(note,2000)||!UUID.test(customer)&&!/^customer:[0-9a-f-]{36}$/i.test(customer))
   return send({error:"Choose the customer, contact type and a short description."},400);
  const existing=await env.DB.prepare("SELECT id FROM customers WHERE id=? LIMIT 1").bind(customer).first();
  if(!existing)return send({error:"Customer record was not found."},404);
  const at=new Date().toISOString();
  const detail={record_kind:"manual_contact",channel:kind,note,source:"owner_entered",happened_at:at,
   owner_reported:true,independent_provider_verification:false};
  const row=await event(env,customer,actor.email,"customer_updated",detail,at).run();
  if(!row.success)return send({error:"The note could not be saved."},503);
  return send({ok:true,customer_id:customer,recorded_at:at,verification:"owner_reported",
   note:"Saved to the customer's CRM history. No SMS, email, appointment or marketing consent was created."});
 }
 if(action!=="create_intake")return send({error:"Unknown customer action."},400);
 const name=t(b.name,160),contact=t(b.contact_name,160),email=t(b.email,254).toLowerCase(),phone=t(b.phone,60),
  type=t(b.customer_type,30)||"unknown",channel=t(b.source,40)||"other",
  address=t(b.address,220),suburb=t(b.suburb,120),state=t(b.state,3).toUpperCase(),postcode=t(b.postcode,4),
  notes=t(b.notes,2000),other=t(b.other_interest,160);
 const requested=Array.isArray(b.interests)?b.interests.map(x=>t(x,45)):[];
 const wants=[...new Set(requested)].filter(x=>x);
 if(!name||!validate(name,160)||!customerTypes.has(type)||!channels.has(channel)||!states.has(state)||
  ![name,contact,email,phone,address,suburb,postcode,notes,other].every((x,i)=>validate(x,[160,160,254,60,220,120,4,2000,160][i]))||
  (email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||
  (postcode&&!/^\d{4}$/.test(postcode))||
  (phone&&!/^[+\d\s().-]{4,60}$/.test(phone))||
  wants.some(x=>!interests.has(x))||wants.length>10)
  return send({error:"Please check the name, contact details, state and requested service."},400);
 if((address||suburb||postcode)&&!state)return send({error:"Choose the state for the property."},400);
 if(email){
  const existing=await env.DB.prepare("SELECT p.id,p.full_name,c.id AS customer_id FROM people p LEFT JOIN customer_contacts cc ON cc.person_id=p.id AND cc.is_primary=1 LEFT JOIN customers c ON c.id=cc.customer_id WHERE lower(p.email)=? LIMIT 1").bind(email).first<any>();
  if(existing)return send({error:"This email already belongs to an existing contact. Open that record instead.",duplicate:true,
   existing_customer_id:existing.customer_id,existing_name:existing.full_name},409);
 }
 // A name or phone similarity requires owner review; it must not silently merge two individuals.
 if(b.ignore_name_match!==true){
  const similar=await env.DB.prepare(`SELECT c.id,c.display_name FROM customers c
   WHERE lower(trim(c.display_name))=lower(?) OR EXISTS(
    SELECT 1 FROM customer_contacts cc JOIN people p ON p.id=cc.person_id
    WHERE cc.customer_id=c.id AND ?<>'' AND replace(replace(p.phone,' ',''),'-','')=replace(replace(?,' ',''),'-','')
   ) LIMIT 4`).bind(name,phone,phone).all<any>();
  if(similar.results?.length)return send({error:"A similar customer already exists. Open and check the record before adding another.",
   duplicate:true,matches:similar.results},409);
 }
 const id=crypto.randomUUID(),at=new Date().toISOString(),customerId=email?"customer:"+id:id;
 const details={record_kind:"manual_customer_intake",source:channel,customer_name:name,contact_name:contact||null,
  email:email||null,phone:phone||null,address:address||null,suburb:suburb||null,state:state||null,
  postcode:postcode||null,interests:wants,other_interest:other||null,notes:notes||null,
  marketing_consent:"not_recorded",outreach_authorised:false,created_at:at};
 const statements:D1PreparedStatement[]=[];
 if(email){
  // Existing people bootstrap trigger builds the canonical customer/contact relationship.
  statements.push(env.DB.prepare("INSERT INTO people(id,full_name,email,phone,do_not_contact,created_at) VALUES(?,?,?,?,0,?)")
   .bind(id,contact||name,email,phone||null,at));
  statements.push(env.DB.prepare("UPDATE customers SET display_name=?,customer_type=?,updated_at=? WHERE id=?")
   .bind(name,type,at,customerId));
  if(address||suburb||state||postcode){
   const propertyId=crypto.randomUUID(),propertyType=type==="farm"?"farm":type==="business"?"business":type==="community"?"club":"home";
   statements.push(env.DB.prepare(`INSERT INTO properties(id,person_id,property_type,property_name,address_line,suburb,state,postcode,match_status,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,'unverified',?,?)`).bind(propertyId,id,propertyType,type==="business"||type==="farm"||type==="community"?name:null,
    address||null,suburb||null,state||null,postcode||null,at,at));
  }
 }else{
  // An unknown email must remain UNKNOWN, not a fabricated address in the people table.
  statements.push(env.DB.prepare("INSERT INTO customers(id,customer_type,display_name,created_at,updated_at) VALUES(?,?,?,?,?)")
   .bind(customerId,type,name,at,at));
 }
 statements.push(event(env,customerId,actor.email,"customer_created",details,at));
 try{
  const rows=await env.DB.batch(statements);
  if(!publicResult(rows,statements.length))return send({error:"Customer save could not be confirmed. Search before retrying."},503);
  return send({ok:true,customer_id:customerId,has_structured_contact:!!email,
   note:"Customer saved, with original notes and interests. No message was sent or marketing consent assumed."},201);
 }catch(error){
  console.error("Owner customer intake failed",error instanceof Error?error.name:"unknown");
  return send({error:"Customer was not confirmed saved. Search existing records before retrying."},503);
 }
};
