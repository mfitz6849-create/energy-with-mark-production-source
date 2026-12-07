// One owner-controlled workflow: calendar -> Work brief -> manual scheduling -> CRM checks.
// No code in this module publishes, approves, or contacts a social provider.
import {addDays} from "./production-calendar-engine.mjs";
export const MANUAL_START="2026-11-16";
export const MANUAL_PREFIX="social/manual-production-jobs/v1/";
export const RUN_PATTERN=/^(social|video):(20\d{2}-\d{2}-\d{2})$/;
export const VALID_DATE=/^20\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
export const VALID_TIME=/^([01]\d|2[0-3]):[0-5]\d$/;
const runDays={social:[1,3,5],video:[2,4]};
const protectedSlots=new Set([
 "facebook|2026-11-18|09:30", // Existing bakery schedule: preserve it.
 "instagram|2026-11-19|11:15", // Existing bakery schedule: preserve it.
 "facebook|2026-11-20|09:30", // Existing Workshop Power Hours native receipt.
 "instagram|2026-11-20|10:00"
]);
export const isValidDay=day=>VALID_DATE.test(day)&&!Number.isNaN(Date.parse(day+"T12:00:00Z"))&&new Date(day+"T12:00:00Z").toISOString().slice(0,10)===day;
export const dayNumber=day=>new Date(day+"T12:00:00Z").getUTCDay();
export const runKindForDay=day=>!isValidDay(day)||day<MANUAL_START?null:
 (runDays.social.includes(dayNumber(day))?"social":runDays.video.includes(dayNumber(day))?"video":null);
export const parseRunId=id=>{
 const match=RUN_PATTERN.exec(String(id||""));
 if(!match||!isValidDay(match[2])||runKindForDay(match[2])!==match[1])return null;
 return {kind:match[1],day:match[2],id:match[0]};
};
export const recordKey=id=>{
 const r=parseRunId(id);
 if(!r)throw Error("Invalid production job ID");
 return MANUAL_PREFIX+r.kind+"/"+r.day+".json";
};
export function listRunIds(from,to){
 if(!isValidDay(from)||!isValidDay(to)||from>to)throw Error("Invalid calendar range");
 const ids=[];
 for(let day=from;day<=to;day=addDays(day,1)){
  const kind=runKindForDay(day);
  if(kind)ids.push(kind+":"+day);
  if(ids.length>40)throw Error("Calendar range too large");
 }
 return ids;
}
function scheduleSlots(kind,day){
 const dow=dayNumber(day);
 const specs=kind==="social"?
  (dow===1?[["facebook",8,"09:30"],["instagram",8,"11:15"],["linkedin",9,"08:30"]]:
   dow===3?[["facebook",9,"09:30"],["instagram",9,"11:15"],["linkedin",12,"08:30"]]:
           [["facebook",11,"09:30"],["instagram",11,"11:15"],["linkedin",12,"08:30"]]):
  (dow===2?[["facebook",9,"14:30"],["instagram",9,"16:15"],["linkedin",10,"08:30"],["youtube",10,"17:30"],["tiktok",10,"18:00"]]:
           [["facebook",11,"14:30"],["instagram",11,"16:15"],["linkedin",12,"08:30"],["youtube",12,"17:30"],["tiktok",12,"18:00"]]);
 const names={facebook:"Facebook",instagram:"Instagram",linkedin:"LinkedIn",youtube:"YouTube",tiktok:"TikTok"};
 return specs.map(([platform,offset,time])=>{
  let date=addDays(day,offset),at=time;
  if(protectedSlots.has(platform+"|"+date+"|"+at)){
   const hour=Number(at.slice(0,2))+3;
   at=String(hour).padStart(2,"0")+at.slice(2);
  }
  return {platform,label:names[platform],format:kind==="video"?
   ({facebook:"Reel",instagram:"Reel",linkedin:"Video post",youtube:"Short",tiktok:"Vertical video"}[platform]):
   ({facebook:"Feed image or carousel",instagram:"Feed image or carousel",linkedin:"Professional feed post"}[platform]),
   local_date:date,local_time:at,timezone:"Australia/Melbourne",
   scheduled:false,recorded_at:null,confirmation:"not_confirmed"};
 });
}
const promptStandards=[
 "Act as a coordinated team of expert Australian renewable-energy advisers, senior social media strategists, professional graphic/video creators, editors and production QA specialists.",
 "Use original, polished Energy With Mark branding: Solar • Batteries • Energy Advice. Clear practical guidance in plain Year 5–7 reading-level English; strong question-led headline, concise advice, useful CTA and accurate accessible text.",
 "Source or verify material technical claims. Never invent testimonials, customers, installations, outcomes, savings, payback, rebates or funding eligibility. Explain site-specific assumptions and uncertainty. Include partner-installation commission disclosure where relevant.",
 "Use high-quality realistic Australian homes, businesses and workplaces. Original media or clearly verified commercial rights only; no fake before/after results. Preserve established approved bakery/café visual benchmark quality. Use the approved logo and portrait where appropriate.",
 "On EVERY graphic panel, story, cover or thumbnail show energywithmark.com.au tastefully within safe zones. For VIDEO show the website on the closing end card only, while any separate cover or thumbnail must carry the website.",
 "For VIDEO deliver a finished usable MP4 (prefer vertical 9:16 1080x1920, around 30–40 seconds where suitable), engaging on-screen opening, simple diagrams/graphs when useful, legible safe-zone captions and an end card. No voiceover. Use music only if usage rights are expressly cleared; silence is acceptable.",
 "For SOCIAL deliver complete original usable image(s), photo-led graphic, infographic or carousel as appropriate (prefer 4:5 feed art and suitable platform variations). Do not submit a draft concept in place of the actual final media.",
 "Supply platform-specific finished captions, titles, descriptions, hashtags and accessibility/alt text. Routine Facebook and Instagram captions must contain NO raw URL, domain or shortener; use 'Search Energy With Mark' instead. Other platform descriptions should follow their native norms.",
 "Complete all factual, brand, format, claims, rights, safe-zone and output-file checks ONCE before handoff. Do not publish, schedule, approve, email or modify any provider or CRM records. The owner schedules manually and checks each platform in the CRM."
];
export function buildJob(kind,day,month,record=null){
 if(runKindForDay(day)!==kind)throw Error("Not a scheduled owner production day");
 const rows=Array.isArray(month?.placements)?month.placements.filter(x=>x.kind===kind):[];
 const aligned=rows.filter(x=>x.local_date>=day&&x.local_date<=addDays(day,2));
 const pool=aligned.length?aligned:rows;
 const source=pool.length?pool[0]:null;
 const title=source?.title||(kind==="video"?"Solar and batteries: practical energy advice":"Check your actual energy use first");
 const audience=source?.audience||"Australian property owners";
 const slots=scheduleSlots(kind,day);
 const saved=record?.platforms&&typeof record.platforms==="object"?record.platforms:{};
 for(const slot of slots){
  const entry=saved[slot.platform];
  if(!entry||typeof entry!=="object")continue;
  if(entry.scheduled===true){
   slot.scheduled=true;slot.recorded_at=entry.recorded_at||null;
   slot.confirmation="owner_manual_confirmation";
  }
  if(isValidDay(entry.local_date)&&VALID_TIME.test(entry.local_time||"")){
   slot.local_date=entry.local_date;slot.local_time=entry.local_time;
  }
 }
 const kindName=kind==="video"?"VIDEO":"SOCIAL IMAGE / CAROUSEL";
 const details=slots.map(x=>"- "+x.label+" ("+x.format+"): "+x.local_date+" at "+x.local_time+" Melbourne time").join("\n");
 const prompt=[
  "ENERGY WITH MARK — MANUAL PRODUCTION MODE. AUTHORITATIVE OWNER OVERRIDE FOR THIS RUN.",
  "This instruction supersedes earlier automated scheduling, browser-control, provider publishing and receipt-handoff instructions for this run. Create the finished media and copy only; never attempt to schedule or publish.",
  "FINISH ONE "+kindName+" POSTING PACKAGE",
  "Job: "+kind+":"+day,
  "Theme: "+title,
  "Audience: "+audience,
  "Calendar source: "+(source?.id||"owner calendar editorial fallback"),
  "Produce ONE coherent asset/package adapted for the required platforms, not five unrelated productions.",
  "PLANNED MANUAL SCHEDULING (owner will do this; do NOT schedule):",
  details,
  "QUALITY, RIGHTS AND FORMAT REQUIREMENTS:",
  ...promptStandards.map((x,i)=>String(i+1)+". "+x),
  "MANDATORY DELIVERY FORMAT - the result is not finished until the owner can download actual final media files and copy the exact platform captions directly from your reply.",
  "1. FINAL DOWNLOADS FIRST: Provide one VERIFIED downloadable ZIP archive containing ALL finished media files plus one UTF-8 posting-copy-and-checklist file (prefer .txt or .md). Inside that file include the exact platform captions, titles, descriptions, hashtags, alt text or captions/subtitles as appropriate, and the listed Melbourne publishing dates and times. Also provide a SEPARATE, working download link for each finished media file and for the copy file. Use actual downloadable file attachments or verified download links, not just blue-looking titles, filenames, Library references or claimed sandbox paths. Check that every file exists, opens and is readable before linking; avoid broken or made-up links. No ZIP-only handoff: supply BOTH the ZIP and the individual downloads.",
  "2. IMAGE/CAROUSEL JOB: Provide the complete production-ready PNG/JPG panels at suitable platform dimensions and preserve the correct panel order in the ZIP and the reply. If one coordinated carousel is suitable for all assigned platforms, reuse the same finished panels rather than producing unrelated posts.",
  "3. VIDEO JOB: Provide the actual playable, final MP4 master (vertical for Reels, Shorts and TikTok unless the job specifies otherwise); include any required alternate platform exports, cover/thumbnail image and captions/subtitle file where applicable. Ensure audio/music rights and on-screen titles are QA checked. Include all of these in the ZIP and provide individual downloads.",
  "4. EASY COPY-AND-PASTE PLATFORM COPY: Immediately below the download links, create a separate visibly labeled section for EACH assigned platform in the order listed. Show its exact scheduled local date/time and content type OUTSIDE the copy block. Put the COMPLETE ready-to-paste caption or post text with relevant hashtags, CTA and required disclosure INSIDE ONE dedicated one-click-copy text block per platform. In ChatGPT use a separate social_post WritingBlock for each platform if available (as used for the Energy With Mark Facebook / Instagram / LinkedIn posting copy); otherwise use a separate plain-text fenced code block per platform. Do NOT combine captions into one large block, bury them only inside the ZIP, or place editorial notes/instructions inside the copied caption.",
  "5. PLATFORM DETAILS: For YouTube provide a separate easy-copy TITLE block and DESCRIPTION block with hashtags and disclosure, and include tags where appropriate. For Facebook and Instagram Reels provide short native captions; for TikTok provide its native caption and hashtags; for LinkedIn provide a professional complete post. Provide platform-specific alt text for still images and short-video accessibility/subtitle details in the copy/checklist file; show them in additional labeled copy blocks only when useful.",
  "6. TRUTHFUL COMPLETION CHECK: Before claiming finished, verify all file names against the real downloadable files and verify all requested platform copy sections are present. If the environment cannot actually attach or link a deliverable, say exactly which final files cannot be delivered and treat the task as incomplete; do not tell the owner the package is finished or that a nonexistent download is available. No automated publishing, no native provider action, no CRM scheduling confirmation; these remain owner-controlled.",
  "FINAL REPLY ORDER: (a) Download complete posting package ZIP, (b) individual final media and posting-copy downloads, (c) separate easy-copy Facebook, Instagram, LinkedIn, YouTube and/or TikTok copy blocks ONLY for platforms assigned above, (d) short owner manual scheduling checklist. Do not claim scheduling or publication has occurred."
 ].join("\n\n");
 return {schema:"ewm-manual-social-job-v1",id:kind+":"+day,kind,day,
  title, audience,source_calendar_id:source?.id||null,
  status:record?.status==="completed"?"completed":"open",completed_at:record?.completed_at||null,
  prompt,platforms:slots,
  warning:"Times are CRM recommendations, not bookings. Check each native provider for existing posts before scheduling. Tick only after scheduling yourself.",
  optimisation_basis:"Five owner production sessions each week (three social, two video), topic rotation from the CRM 30-day calendar, at least seven days of scheduling lead time, platform-appropriate formats and Melbourne-time default windows. Posting performance is not claimed without verified platform data."};
}
