// Owner-friendly Social Studio. Planning only; no media upload, publishing or consent changes.
import {buildPresenterVideoPack,validateVideoPack} from "./presenter-pack.mjs";
const TOPICS = {
 battery:["When is a home battery worth exploring?","Homeowners","A battery is not right for every home.","I'm Mark from Energy With Mark. A battery is not right for every home. Before you buy, check when you use electricity, what your solar makes, and what you want a battery to do. The right answer depends on your own situation. I help people understand their bills and look at options in plain English. My advice is free to you. Send me a message if you would like to talk it through.","Home solar, daylight-to-evening diagram, generic battery illustration."],
 business:["Power use in a small business","Bakeries, shops and workshops","When does your business use most of its electricity?","When does your business use most of its electricity? I'm Mark from Energy With Mark. A bakery or workshop often uses power differently from a home. Before looking at solar or a battery, I'd check the bill, when equipment is running and what happens after closing. That helps us explore useful options without guessing. I offer free energy advice. If you'd like a second look at your business power, send me a message.","Generic bakery or workshop, clock, simple daytime-demand illustration."],
 solar:["Do you need a bigger solar system?","Homes and businesses","More panels are not always the best answer.","More solar panels are not always the best answer. I'm Mark from Energy With Mark. The right setup depends on when you use electricity, your roof, your existing equipment and what happens to spare solar power. Sometimes a different system, or no change at all, makes more sense. I help people understand their options in plain English. My advice is free to you. Send me a message if you would like to check your property.","Roof panels, power use diagram, person reading an electricity bill."],
 farm:["Energy planning for rural properties","Farm and rural owners","A farm's power needs can change across the day.","A farm's power needs can change across the day. I'm Mark from Energy With Mark. Pumps, sheds, cooling and the home might all use power at different times. Before talking about solar size, it helps to check the right meters and the busy periods. That gives us a better starting point for looking at solar and battery options. I offer free energy advice. Send me a message if you'd like to look at your rural property's needs.","Generic farm scene, pump or shed, clear diagram of different power uses."],
 club:["Solar questions for community clubs","Sporting and community clubs","A club has more to think about than just the roof.","A club has more to think about than just the roof. I'm Mark from Energy With Mark. Before looking at solar, check when the lights and rooms are used, who pays the power bill and who can approve building work. That helps the committee make an informed choice. Solar or batteries may be worth exploring, but each club is different. My energy advice is free to you. If your club would like to look at the options, send me a message.","Generic community clubhouse, lights, simple committee decisions diagram."],
 bill:["Three things to check on an electricity bill","All property types","Your power bill tells you more than the amount due.","Your electricity bill tells you more than the amount due. I'm Mark from Energy With Mark. Look at how much power you used, the rate you pay and any fixed daily charge. If your bill shows when power was used, check that too. These are useful starting points, not the whole story. I help people make sense of their bills and explore solar or battery options. My advice is free to you. Send me a message if you'd like help.","Sample bill without private details, icons for use, rate and daily charge."],
 wait:["When the best energy advice is to wait","Homes and businesses","Sometimes the best advice is not to buy anything yet.","Sometimes the best advice is not to buy anything yet. I'm Mark from Energy With Mark. Before spending money on solar or batteries, it is worth checking your power use, your current setup and what you want to achieve. Sometimes you need more information before you can make a good decision. My role is to help you understand the options, not push the biggest system. My advice is free to you. If you're unsure what to do, send me a message.","Mark with an electricity bill, simple checklist, no sales claims."]
};
const PLANS=[
 [
  ["Small business daytime power","Small businesses","Photorealistic image","Australian workshop scene, without invented power figures."],
  ["How batteries shift solar power","Homeowners","Ideogram","Sunlight → solar → household → evening battery."],
  ["Rural energy questions","Farm properties","Infographic","Pumps, homes and sheds; note meter and usage questions."],
  ["Day versus night electricity use","Existing solar owners","Illustrative chart","Concept-only chart clearly marked NOT measured customer data."],
  ["Is bigger solar always better?","Homes","Carousel","Five short questions, one per slide."],
  ["Understanding your electricity bill","Businesses","Current-style non-presenter video","Animated bill components with plain captions."],
  ["When is a battery worth exploring?","Homes","Presenter video","Mark directly explaining three questions."]
 ],
 [
  ["Community club energy decisions","Sport and community","Photorealistic image","Australian club scene, not a claimed EWM project."],
  ["Steps in a free energy assessment","All properties","Ideogram","Bill → questions → options → choice."],
  ["Power use after business hours","Small businesses","Infographic","Show daytime and overnight operating questions."],
  ["Self-use versus export","Existing solar owners","Illustrative chart","Label all example bars as illustration, not customer results."],
  ["When not to buy a battery","Homes","Carousel","Five reasons to check facts first."],
  ["Solar planning for rural sites","Farms","Current-style non-presenter video","Visual questions about load, location and metering."],
  ["Three things to check on your bill","All properties","Presenter video","Mark explains bill-reading steps."]
 ],
 [
  ["Bakery electricity starts before customers arrive","Bakeries","Photorealistic image","Believable Australian bakery preparation; no implied client or measured bill."],
  ["Who decides on solar in a rental building?","Landlords and tenants","Ideogram","Separate owner, tenant, electricity account and consent questions."],
  ["What makes a commercial energy review useful?","Manufacturing and commercial","Infographic","Explain metering, operating hours and site needs in three visual steps."],
  ["How electricity needs change through the day","All property types","Illustrative chart","Clearly labelled example only, not a customer's metered profile."],
  ["Questions before adding battery storage","Existing solar owners","Carousel","Practical questions on use, battery purpose, existing system and warranties."],
  ["Solar planning for workshops","Industrial and trade businesses","Current-style non-presenter video","Show realistic equipment and explain checking daytime use before system size."],
  ["When it makes sense to wait","Homes and businesses","Presenter video","Mark explains why reviewing bills and equipment can come before buying."]
 ],
 [
  ["A rural workshop and its power needs","Farms and regional businesses","Photorealistic image","Realistic rural workshop setting, not an identified customer's premises."],
  ["The simple steps from enquiry to advice","All property types","Ideogram","Quick check → review bill → discuss needs → consider options."],
  ["Planning solar for a sporting club","Community and clubs","Infographic","Illustrate bill payer, site owner and committee approval steps."],
  ["Why seasons matter for an energy discussion","Homes and commercial","Illustrative chart","Illustrative summer/winter shapes, no claims of actual measured consumption."],
  ["What backup power does and does not mean","Battery buyers","Carousel","Five plain-language questions to ask an installer about supported loads."],
  ["Understanding daytime electricity demand","Manufacturing and businesses","Current-style non-presenter video","Animated production-day scenario with no invented savings figures."],
  ["How to start with an electricity bill","Homes and businesses","Presenter video","Mark offers simple practical next steps without sales pressure."]
 ]
];
export function makeWeeklyPlan(d=new Date()){
 const date=new Date(d);
 if(!Number.isFinite(date.getTime()))throw Error("Invalid date");
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
  timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(date).map(p=>[p.type,p.value]));
 const day=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
 // Monday 26 October 2026 anchors the content week in Melbourne, independent of DST.
 const monday=Date.UTC(2026,9,26);
 const week=Math.floor((day-monday)/604800000);
 const index=((week%PLANS.length)+PLANS.length)%PLANS.length;
 return PLANS[index].map((r,i)=>({number:i+1,topic:r[0],audience:r[1],format:r[2],visual:r[3]}));
}
export function makeFilmingBrief(topic="battery",seconds=45){
 const v=TOPICS[topic];
 if(!v||![30,45,60].includes(Number(seconds)))throw Error("Choose a valid topic and video length.");
 return [
  "ENERGY WITH MARK — COMPLETE PRESENTER FILMING BRIEF",
  "TITLE: "+v[0],"AUDIENCE: "+v[1],"TARGET: Around "+seconds+" seconds",
  "GOAL: Helpful, friendly video that builds trust; avoid unverified financial claims.",
  "OPENING HOOK: "+v[2],"","WORDS TO SAY:",
  v[3],"","HOW TO FILM ON YOUR PHONE:",
  "1. Set your Android phone to vertical (9:16), 1080p and 30 fps if those options are available.",
  "2. Put the phone on a stable stand at eye level, about an arm's length away. Frame your chest to a little above your head.",
  "3. Stand or sit facing soft light, about 45 degrees from the window or lamp. Check for distracting reflections in your glasses.",
  "4. Keep the background tidy and still. Avoid bright windows, moving fans or other distractions behind you.",
  "5. Record in a quiet room. Turn off the TV, music and fans; use a clip-on microphone if available.",
  "6. Record a 10-second sound and picture test, play it back, and check speech, brightness and glasses reflections.",
  "7. Wear a plain top with good contrast against the background; look at the camera lens, not your own image.",
  "8. Leave two seconds of silence before and after each take, and speak in a natural, conversational tone.",
  "9. Record two complete takes. If you stumble, pause briefly and repeat the whole sentence.",
  "10. Do not display private customer information or improvise prices, rebates or savings claims.",
  "","SHOT LIST:",
  "Take 1: Full script, steady head-and-shoulders shot.",
  "Take 2: Full script again, slower and more relaxed.",
  "Optional: 5–10 seconds of a relevant safe background or prop.",
  "HELPFUL VISUAL INSERTS: "+v[4],
  "","EDITING INSTRUCTIONS:",
  "Use the best genuine takes, remove mistakes, and retain the actual meaning.",
  "Add accurate captions, simple upper-third diagrams or photo-realistic B-roll where useful.",
  "Add a short hook, original/licensed quiet music and an Energy With Mark end-card.",
  "Keep video vertical with safe text margins. Export playable MP4, SRT captions, transcript,",
  "thumbnail and platform-specific captions for Facebook, Instagram, TikTok and Shorts.",
  "All charts must say when data is illustrative. Check any changing claims.",
  "Keep the edit HELD for owner approval. Do not publish or schedule from this brief.",
  "","SUGGESTED CAPTION:",
  v[2]+" I'm Mark from Energy With Mark. I provide free energy advice to homes, businesses",
  "and community groups. My service is free to you; I may earn an installer commission if you proceed.",
  "Message me if you would like to understand your options.",
  "","STATUS: Brief only. Nothing recorded, uploaded, edited, approved or posted."
 ].join("\n");
}
export function makeEditHandoff(names,filming=""){
 if(!Array.isArray(names)||names.length<1||names.length>10)throw Error("Select 1–10 raw video files.");
 const clean=names.map(n=>String(n||"").replace(/[\r\n]/g," ").slice(0,180));
 if(clean.some(n=>!/\.((mp4)|(mov)|(webm))$/i.test(n)))throw Error("Only MP4, MOV or WebM allowed.");
 return [
  "ENERGY WITH MARK — PRESENTER VIDEO EDITING HANDOFF",
  "File selection has NOT uploaded video to the CRM. Upload the original clips to the existing ChatGPT Social Media Studio.",
  "RAW TAKES:",...clean.map((n,i)=>String(i+1)+". "+n),"",
  "Use actual supplied raw clips, select best honest takes, trim pauses and mistakes.",
  "Preserve real speech. Never invent spoken words, savings, grants or customer outcomes.",
  "Create a vertical 9:16 video with readable accurate captions, gentle music and EWM end card.",
  "Add relevant photorealistic scenes, ideograms, infographics or illustrative charts only as needed.",
  "Deliver playable MP4, SRT, transcript, thumbnail, storyboard and platform-specific post copy.",
  "Provide clear provenance/rights and verify playback before returning the video.",
  "Leave all media HELD FOR OWNER REVIEW. Do not publish or schedule.",
  "If any raw file cannot be opened, report it rather than claiming a finished video.",
  "", filming?"ORIGINAL FILMING BRIEF:\n"+filming:"No filming brief attached; preserve exactly what was spoken."
 ].join("\n");
}
if(typeof document!=="undefined"){
 const $=id=>document.getElementById(id);
 const planBtn=$("studio-make-plan"),briefBtn=$("studio-create-brief"),files=$("studio-raw-files");
 let planText="",briefText="",editText="";
 let previewUrls=[];
 const clearPreviews=()=>{
  for(const u of previewUrls)URL.revokeObjectURL(u);
  previewUrls=[];
  const holder=$("studio-video-previews");if(holder)holder.replaceChildren();
 };
 window.addEventListener("pagehide",clearPreviews);
 const notify=message=>{const el=$("studio-help-status");if(el)el.textContent=message;};
 const copy=async(text,field)=>{
  if(!text)return notify("Create the instructions first.");
  try{
   if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);notify("Copied. Paste into the existing Social Video Production conversation.");return;}
  }catch{}
  const box=$(field);
  if(box){box.focus();box.select();
   try{if(document.execCommand("copy"))return notify("Copied. Paste into your existing ChatGPT conversation.");}catch{}
  }
  notify("Copy is unavailable in this browser. Use the Save button instead.");
 };
 const save=(text,filename)=>{
  if(!text)return notify("Create the content first.");
  const blob=new Blob([text],{type:"text/plain;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
  notify("Saved a text copy. Keep the original raw videos with your filming brief.");
 };
 const printFilming=()=>{
  if(!briefText)return notify("Create a filming brief first.");
  const page=window.open("","_blank");
  if(!page)return notify("The print window was blocked. Use Save filming brief instead.");
  page.document.title="Energy With Mark — Presenter filming brief";
  const meta=page.document.createElement("meta");meta.name="viewport";meta.content="width=device-width, initial-scale=1";page.document.head.append(meta);
  const style=page.document.createElement("style");
  style.textContent="body{margin:30px;max-width:780px;font:16px/1.55 Arial,sans-serif;color:#142c3d}pre{white-space:pre-wrap;font:inherit}";
  page.document.head.append(style);
  const body=page.document.createElement("pre");body.textContent=briefText;page.document.body.append(body);
  page.focus();page.print();
 };
 if(planBtn){
 const prepareCurrentPlan=()=>{
  const rows=makeWeeklyPlan();
  planText="ENERGY WITH MARK — WEEKLY CREATIVE IDEAS ONLY (NOT APPROVED OR SCHEDULED)\n\n"+
  rows.map(r=>"Idea "+r.number+": "+r.topic+"\nAudience: "+r.audience+"\nFormat: "+r.format+"\nVisual: "+r.visual).join("\n\n")+
  "\n\nUse Years 5–7 English, varied visuals, current checked facts and one natural CTA. No fake figures or made-up customers. Return completed content for owner review.";
  const target=$("studio-plan-output");target.replaceChildren();
  for(const r of rows){
   const card=document.createElement("article");card.className="studio-plan-item";
   const heading=document.createElement("h3");heading.textContent="Idea "+r.number+": "+r.topic;card.append(heading);
   for(const line of [r.audience,r.format,r.visual]){const p=document.createElement("p");p.textContent=line;card.append(p);}
   target.append(card);
  }
  $("studio-copy-plan").disabled=false;$("studio-download-plan").disabled=false;notify("Seven topic ideas are available. The creative team prepares finished posts; this plan is not scheduled or published.");
 };
 planBtn.addEventListener("click",prepareCurrentPlan);
 prepareCurrentPlan();
 }
 if($("studio-copy-plan"))$("studio-copy-plan").addEventListener("click",()=>copy(planText));
 if($("studio-download-plan"))$("studio-download-plan").addEventListener("click",()=>save(planText,"Energy_With_Mark_Weekly_Social_Plan.txt"));
 if(briefBtn)briefBtn.addEventListener("click",()=>{
  try{briefText=makeFilmingBrief($("studio-presenter-topic").value,Number($("studio-presenter-length").value));
   $("studio-filming-brief").value=briefText;$("studio-copy-brief").disabled=false;$("studio-download-brief").disabled=false;$("studio-print-brief").disabled=false;notify("Filming instructions are ready. You can copy, save or print them.");
  }catch(error){$("studio-filming-brief").value=error.message;}
 });
 if($("studio-copy-brief"))$("studio-copy-brief").addEventListener("click",()=>copy(briefText,"studio-filming-brief"));
 if($("studio-download-brief"))$("studio-download-brief").addEventListener("click",()=>save(briefText,"Energy_With_Mark_Presenter_Filming_Brief.txt"));
 if($("studio-print-brief"))$("studio-print-brief").addEventListener("click",printFilming);
 if(files)files.addEventListener("change",()=>{
  const list=Array.from(files.files||[]);
  const check=validateVideoPack(list);
  $("studio-file-status").textContent=check.ok?
   list.length+" raw video file(s) ready on this computer ("+Math.ceil(check.total_bytes/(1024*1024))+" MB). Nothing uploaded.":
   check.error+" No footage was uploaded.";
  clearPreviews();
  const preview=$("studio-local-previews"),holder=$("studio-video-previews");
  if(preview)preview.hidden=!check.ok;
  if(check.ok&&holder){
   for(const file of list){
    const card=document.createElement("article");card.className="studio-plan-item";
    const label=document.createElement("p");
    label.textContent=file.name+" ("+Math.ceil(file.size/(1024*1024))+" MB)";
    const player=document.createElement("video");
    player.controls=true;player.preload="metadata";player.playsInline=true;
    player.setAttribute("aria-label","Preview "+file.name);
    const u=URL.createObjectURL(file);previewUrls.push(u);player.src=u;
    card.append(label,player);holder.append(card);
   }
  }
  $("studio-prepare-edit").disabled=!check.ok;
  $("studio-copy-edit").disabled=!check.ok;
  $("studio-download-edit").disabled=!check.ok;
  $("studio-pack-download").disabled=!check.ok;
  $("studio-pack-status").textContent=check.ok?"Ready to make one ZIP containing your clips and editing notes.":"Select valid video clips to make the complete editing ZIP.";
  if(check.ok){
   editText=makeEditHandoff(list.map(f=>f.name),briefText);
   $("studio-edit-brief").value=editText;
  }else{
   $("studio-edit-brief").value="";editText="";
  }
 });
 if($("studio-prepare-edit"))$("studio-prepare-edit").addEventListener("click",()=>{
  try{editText=makeEditHandoff(Array.from(files.files).map(f=>f.name),briefText);
   $("studio-edit-brief").value=editText;$("studio-copy-edit").disabled=false;$("studio-download-edit").disabled=false;notify("Editing instructions are ready. Supply the real clips separately in ChatGPT.");
  }catch(error){$("studio-edit-brief").value=error.message;}
 });
 if($("studio-copy-edit"))$("studio-copy-edit").addEventListener("click",()=>copy(editText,"studio-edit-brief"));
 if($("studio-download-edit"))$("studio-download-edit").addEventListener("click",()=>save(editText,"Energy_With_Mark_Presenter_Video_Edit_Request.txt"));

 if($("studio-pack-download"))$("studio-pack-download").addEventListener("click",async()=>{
  const button=$("studio-pack-download"),note=$("studio-pack-status");
  const chosen=Array.from(files?.files||[]);
  const check=validateVideoPack(chosen);
  if(!check.ok){note.textContent=check.error;button.disabled=true;return;}
  // All package creation happens locally; no upload or CRM action is made.
  button.disabled=true;button.textContent="Preparing your package…";
  note.textContent="Reading your raw clips on this computer. Do not close this tab.";
  try{
   const instructions=makeEditHandoff(chosen.map(f=>f.name),briefText);
   const result=await buildPresenterVideoPack({
    files:chosen,
    filmingBrief:briefText,
    editingInstructions:instructions,
    onProgress:({file,read_bytes,total_bytes})=>{
     if(file==="complete")note.textContent="Complete. Your ZIP is ready to save.";
     else if(total_bytes>0)note.textContent="Preparing ZIP: "+Math.min(100,Math.floor(read_bytes/total_bytes*100))+"% read. Nothing uploaded.";
    }
   });
   const u=URL.createObjectURL(result.blob),link=document.createElement("a");
   link.href=u;link.download=result.filename;document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(u),60000);
   note.textContent="ZIP prepared locally with "+result.clipCount+" raw clips, filming brief and editing instructions. Next: attach the ZIP to your existing ChatGPT video-production conversation. No footage was uploaded or edited.";
   notify("One complete presenter editing package prepared. The ZIP is a source package, not a finished video.");
  }catch(error){
   note.textContent=(error instanceof Error?error.message:"The video pack could not be prepared.")+" Your original clips are unchanged.";
  }finally{button.disabled=false;button.textContent="Download my complete video editing pack (ZIP)";}
 });
 document.querySelectorAll("[data-open-social]").forEach(link=>link.addEventListener("click",()=>{
  const advanced=$("social-advanced");if(advanced)advanced.open=true;
 }));
}
