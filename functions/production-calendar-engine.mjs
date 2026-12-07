// Shared zero-extra-cost, native CRM editorial calendar.
// These are planning proposals only: never approvals, finished files or provider schedules.
export const CALENDAR_ROOT="social/content-calendar/v2/";
export const FIRST_MONTH="2026-11-15";
export const MONTH_DAYS=30;
export const PLACEMENTS_PER_MONTH=71;
const topics=[
 ["Bakeries","Find out when ovens and cool rooms use power"],
 ["Homes","Check when household electricity use peaks"],
 ["Mechanical workshops","Check if a compressor runs when nobody is working"],
 ["Farms","Review pump use alongside daytime solar hours"],
 ["Cafes","Check fridges, coffee machines and operating hours"],
 ["Community clubs","Match lights and heating to the real booking calendar"],
 ["Manufacturing","Find energy use outside factory production hours"],
 ["Landlords","Talk through ownership, consent and who benefits from solar"],
 ["Cold storage","Check defrost cycles and door openings"],
 ["Existing solar","Read the usage profile before adding a battery"],
 ["Regional businesses","Check site-specific network and tariff conditions"],
 ["Homeowners","Questions to ask before accepting a battery quote"],
 ["Offices","Check base-load use overnight and on weekends"],
 ["Hospitality","Review ventilation and kitchen equipment schedules"],
 ["Sports facilities","Check when hot water and change rooms are used"],
 ["Solar buyers","Compare practical roof options, not just panel counts"],
 ["Vehicle workshops","Review lighting zones and safe equipment shutdown"],
 ["Warehouses","Check loading, refrigeration and daytime demand"],
 ["Rural properties","Check seasonal usage before buying equipment"],
 ["Families","Understand electricity bills without confusing jargon"],
 ["Strata properties","Start with ownership and shared meter questions"],
 ["Small manufacturers","Look at compressed air leaks and maintenance"],
 ["Farm sheds","Check power loads before proposing rooftop solar"],
 ["Shop owners","Separate daytime cooling from evening power"],
 ["Existing battery owners","Check tariffs and battery settings with the installer"],
 ["Food businesses","Check overnight refrigeration baseline"],
 ["Solar installers and customers","What a good assessment should include"],
 ["Home renovators","Plan for future appliances before choosing capacity"],
 ["Commercial owners","Know when not to buy extra solar or storage"],
 ["All Australian property owners","Questions about real savings, caveats and options"]
];
const socialSurfaces=[
 ["facebook_feed","Facebook feed","photo-led post"],
 ["instagram_feed","Instagram feed","carousel"],
 ["instagram_story","Instagram Story","vertical visual story"],
 ["linkedin_feed","LinkedIn feed","industry advice post"],
 ["threads_feed","Threads","short practical note"],
 ["pinterest_pin","Pinterest","original vertical explanatory graphic"]
];
const videoSurfaces=[
 ["facebook_reels","Facebook Reels","9:16 short video"],
 ["instagram_reels","Instagram Reels","9:16 short video"],
 ["tiktok_video","TikTok","9:16 short video"],
 ["youtube_shorts","YouTube Shorts","9:16 short video"],
 ["linkedin_video","LinkedIn video","caption-led short video"]
];
export const addDays=(day,n)=>{
 const d=new Date(day+"T12:00:00.000Z");if(!Number.isFinite(d.getTime()))throw Error("Invalid day");
 d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);
};
const dayDelta=(a,b)=>Math.round((Date.parse(a+"T12:00:00Z")-Date.parse(b+"T12:00:00Z"))/86400000);
export const melbourneDay=(instant=new Date())=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(instant).map(x=>[x.type,x.value]));
 return [p.year,p.month,p.day].join("-");
};
export function periodFor(day){
 const elapsed=dayDelta(day,FIRST_MONTH),offset=Math.max(0,Math.floor(elapsed/MONTH_DAYS));
 const start=addDays(FIRST_MONTH,offset*MONTH_DAYS),end=addDays(start,MONTH_DAYS-1);
 return {start,end,next_start:addDays(end,1),next_due:addDays(end,-7)};
}
export const calendarKey=start=>CALENDAR_ROOT+start+".json";
export const weekKey=start=>CALENDAR_ROOT+"week-preparation/"+start+".json";
export function generateCalendar(start){
 const end=addDays(start,MONTH_DAYS-1);
 const placements=[];
 for(let i=0;i<PLACEMENTS_PER_MONTH;i++){
  const date=addDays(start,Math.floor(i*MONTH_DAYS/PLACEMENTS_PER_MONTH));
  const isVideo=i%2===0,options=isVideo?videoSurfaces:socialSurfaces;
  const surface=options[Math.floor(i/2)%options.length];
  const topic=topics[(i*13+Math.floor(i/9))%topics.length];
  const time=["10:15","12:30","15:45"][i%3];
  const format=isVideo?"video":(i%5===1?"carousel":"image");
  placements.push({
   id:"EWM-PLAN-"+start.replaceAll("-","")+"-"+String(i+1).padStart(3,"0"),
   local_date:date,local_time:time,timezone:"Australia/Melbourne",
   kind:isVideo?"video":"social",surface:surface[0],platform_surface:surface[1],
   format:isVideo?surface[2]:(format==="carousel"?"carousel / photo sequence":surface[2]),
   title:topic[1],audience:topic[0],
   production_brief:isVideo?
    "Use original realistic Australian scenes and moving visuals. No voiceover. Use on-screen captions that avoid platform interface zones. Music only with documented commercial-use clearance; otherwise no music. Never present an AI scene as an actual customer installation.":
    "Produce original realistic Australian photography or helpful clear artwork; vary carousel, infographic and photo-led treatments. Do not invent customer sites or results.",
   editorial_check:"Practical original advice, plain English, current sourced facts where necessary; no promised savings or unverified rebates. Exact platform copy, media, rights and owner approval required separately.",
   proposed_cta:/facebook|instagram/.test(surface[0])?"Search Energy With Mark for free energy advice.":"Find Energy With Mark for a free energy check.",
   media_status:"not_produced",approval_status:"not_approved",
   provider_status:"not_scheduled_unverified",owner_review_required:true,
   provenance:"fresh_native_crm_proposal_not_original_planner_import"
  });
 }
 const kinds={social:placements.filter(x=>x.kind==="social").length,video:placements.filter(x=>x.kind==="video").length};
 return {schema:"ewm-native-content-calendar-v2",start,end,next_due:addDays(end,-7),
  timezone:"Australia/Melbourne",source:"native_proposal_rebuilt_from_owner_rules",
  original_separate_planner_imported:false,placements,
  summary:{planned_placements:placements.length,platform_surfaces:new Set(placements.map(x=>x.surface)).size,kinds,
   confirmed_provider_schedules:0,provider_readback_included:false},
  safety:{posting_enabled:false,approval_granted:false,
   existing_meta_schedules_protected:["Facebook 2026-11-18 09:30 AEDT","Instagram 2026-11-19 11:15 AEDT"],
   note:"These are production ideas, not verified copies of the earlier separate site's 71 placements. Check CRM owner approval and provider schedules before any execution."}};
}
export function weeksForCalendar(month){
 const weeks=[];let cursor=month.start,number=0;
 while(cursor<=month.end){
  const length=number===0?5:7,end=addDays(cursor,length-1)>month.end?month.end:addDays(cursor,length-1);
  const placements=month.placements.filter(x=>x.local_date>=cursor&&x.local_date<=end);
  weeks.push({id:"EWM-WEEK-"+cursor.replaceAll("-",""),start:cursor,end,
   due:addDays(cursor,-7),count:placements.length,placement_ids:placements.map(x=>x.id),
   label:cursor+" to "+end});
  cursor=addDays(end,1);number++;
 }
 return weeks;
}
export async function loadOrCreateMonth(bucket,start){
 const key=calendarKey(start),saved=await bucket.get(key);
 if(saved){
  const month=await saved.json();
  if(month.schema!=="ewm-native-content-calendar-v2"||month.start!==start)throw Error("Existing calendar version is not compatible");
  return {month,created:false};
 }
 const month=generateCalendar(start);
 await bucket.put(key,JSON.stringify(month),{httpMetadata:{contentType:"application/json"}});
 return {month,created:true};
}
export async function refreshNativeCalendar(env,instant=new Date()){
 if(!env?.EWM_MEDIA)throw Error("EWM_MEDIA binding missing");
 const local=melbourneDay(instant),period=periodFor(local);
 const current=await loadOrCreateMonth(env.EWM_MEDIA,period.start);
 let next=null;
 if(local>=period.next_due)next=await loadOrCreateMonth(env.EWM_MEDIA,period.next_start);
 return {checked_on:local,period,current_created:current.created,
  next_created:next?.created||false,next_ready:!!next,month:current.month,
  next_month:next?.month||null};
}
export async function weeklyState(bucket,week){
 const obj=await bucket.get(weekKey(week.start));
 if(!obj)return {prepared_at:null,chosen_route:null,reference:null};
 const data=await obj.json();
 return {prepared_at:typeof data.prepared_at==="string"?data.prepared_at:null,
  chosen_route:typeof data.chosen_route==="string"?data.chosen_route:null,
  reference:typeof data.reference==="string"?data.reference:null};
}
export async function nextWeeklyJob(bucket,month,day){
 for(const week of weeksForCalendar(month)){
  if(day<week.due)continue;
  const record=await weeklyState(bucket,week);
  if(record.prepared_at)continue;
  return {...week,preparation:record,status:day>week.end?"overdue_preparation":"preparation_due"};
 }
 return null;
}
