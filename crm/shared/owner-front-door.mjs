// A simpler owner view of existing Production workflows. Presentation only:
// no automatic approval, sending, scheduling, record changes or consent changes.
const main=document.querySelector("main.ewm-owner-page");
if(main){
 const area=main.dataset.ewmArea;
 const home=main.querySelector(".ewm-simple-home");
 const banner=main.querySelector(".ewm-simple-focus");
 const title=main.querySelector("[data-ewm-title]");
 const intro=main.querySelector("[data-ewm-intro]");
 const configs={
 social:{
   review:{title:"Review finished posts",desc:"Watch the finished video and see the four captions together. One click approves the whole post. The system handles technical checks. Your approval gives permission to publish.",selector:"#social-advanced",focus:"Single-click post approval"},
   ideas:{title:"Plan this week's posts",desc:"Choose ideas for different types of customers. This makes a plan; it does not publish anything.",selector:"#studio-weekly"},
   film:{title:"Make a presenter video",desc:"Choose a topic. You'll get a script and clear filming instructions you can save or print.",selector:"#studio-presenter"},
   edit:{title:"Upload a presenter video",desc:"Upload raw takes or a finished video into private business storage. Files are not approved or published by uploading.",selector:"#studio-footage"},
   work:{title:"Prepared posts for ChatGPT Work",desc:"When Metricool is full, download the exact approved media links, captions and Melbourne publishing schedule for direct posting through your authorised Chrome tabs.",selector:"#ewm-work-publishing"},
   artwork:{title:"See new artwork and videos",desc:"Review existing media and register suitable items for further checking. Registered does not mean approved or published.",selector:"#studio-production-inbox"},
   files:{title:"Find my videos and artwork",desc:"Search privately stored finished files and earlier source references. Preview verified media, or add a missing original with one click.",selector:"#ewm-social-file-finder"},
   "video-file":{title:"Add a missing video",desc:"Choose the genuine original MP4. The system checks its exact contents and saves it privately; nothing is approved or published.",selector:"#studio-production-inbox",kind:"video-transfer"},
   "artwork-file":{title:"Add missing artwork",desc:"Choose the original image or ZIP. The system matches and stores real images without needing you to extract every file.",selector:"#studio-production-inbox",kind:"artwork-transfer"},
   approved:{title:"Check approved content",desc:"See the posts recorded as approved and copy an approved handover if needed. Scheduling and publishing need a separate confirmed step.",selector:"#studio-home"}
 },
 acquisition:{
   businesses:{title:"Research in progress",desc:"Ordinary business research does not need your approval. See what is saved, what needs contact discovery and what the research team should update.",selector:"#prospect-screening"},
   contact:{title:"Contact decisions",desc:"Routine fact checks stay with research. Review only contact evidence and the specific permission needed before a marketing email.",selector:"#prospect-screening"},
   browse:{title:"Research Records",desc:"Search businesses you discovered and verified CRM research. Open a business to see its history and next action, or add a new opportunity.",selector:"#acq-full-queue",kind:"nested"},
   progress:{title:"Research progress",desc:"See how much research is saved. A researched business is not necessarily ready or lawful to contact.",selector:'[data-research-pulse="acquisition"]'},
   campaigns:{title:"Review prepared emails",desc:"Read the exact recipient and message. A separate explicit approval may allow later automatic sending; nothing is sent simply by opening this screen.",selector:"#owner-outreach-decisions"}
 }
 };
 const map=configs[area]||{};
 function clear(){
  main.querySelectorAll("[data-ewm-active]").forEach(n=>n.removeAttribute("data-ewm-active"));
  main.querySelectorAll("[data-ewm-child-hidden]").forEach(n=>n.removeAttribute("data-ewm-child-hidden"));
  const advanced=main.querySelector("#social-advanced");
  if(advanced&&advanced.dataset.ewmOpenedByUs==="yes"){advanced.open=false;delete advanced.dataset.ewmOpenedByUs;}
 }
 function directRoot(node){
  let item=node;
  while(item&&item.parentElement!==main)item=item.parentElement;
  return item||null;
 }
 function setView(view,changeHash=true){
  clear();
  const details=map[view];
  if(view==="all"){
   main.classList.remove("ewm-simple-mode");
   home.hidden=true;banner.hidden=false;
   title.textContent="All tools and detailed records";
   intro.textContent="This full workspace is for detailed checks. Choose Back to simple view whenever you want the everyday options.";
   main.dataset.ewmView="all";
   const shortcut=main.querySelector("#ewm-add-business-shortcut");if(shortcut)shortcut.hidden=true;
  }else if(!details){
   main.classList.add("ewm-simple-mode");
   home.hidden=false;banner.hidden=true;
   main.dataset.ewmView="home";
   const shortcut=main.querySelector("#ewm-add-business-shortcut");if(shortcut)shortcut.hidden=true;
  }else{
   const target=main.querySelector(details.selector);
   const root=target&&directRoot(target);
   if(!root){setView("all",false);return}
   main.classList.add("ewm-simple-mode");
   home.hidden=true;banner.hidden=false;
   title.textContent=details.title;intro.textContent=details.desc;
   main.dataset.ewmView=view;
   const shortcut=main.querySelector("#ewm-add-business-shortcut");if(shortcut)shortcut.hidden=view!=="browse";
   root.setAttribute("data-ewm-active","");
   for(let node=target;node&&node!==main;node=node.parentElement){
    if(node.tagName==="DETAILS"&&!node.open){node.open=true;node.dataset.ewmOpenedByUs="yes";}
   }
   if(area==="social"&&(details.kind==="video-transfer"||details.kind==="artwork-transfer")){
    const targetId=details.kind==="video-transfer"?"ewm-media-transfer":"ewm-artwork-transfer";
    for(const child of root.children){
     if(child.id===targetId||child.tagName==="H2")continue;
     child.setAttribute("data-ewm-child-hidden","");
    }
   }
   if(area==="social"&&view==="review"){
    const body=target.querySelector(".social-advanced-body");
    if(body){
     for(const section of body.children){
      if(section.tagName!=="SECTION")continue;
      const heading=section.querySelector("h2");
      const value=heading?.textContent?.trim()||"";
      if(value!=="Posts to review")section.setAttribute("data-ewm-child-hidden","");
     }
    }
   }
   if(area==="acquisition"&&(details.kind==="nested"||details.kind==="guide")){
    const guide=main.querySelector("#growth-owner-guide");
    if(guide&&details.kind==="nested"){
     for(const section of guide.children){
      if(section===target||section.contains(target))continue;
      if(!section.hasAttribute("hidden"))section.setAttribute("data-ewm-child-hidden","");
     }
    }
    if(guide&&details.kind==="guide"){
     for(const section of guide.children){
      const heading=section.querySelector("h2")?.textContent||"";
      // Keep source-backed shortlist, recommendations and any forms unhidden by the original workflow.
      if(!section.hidden&&(!/Who should we approach|Recommended businesses/i.test(heading)))section.setAttribute("data-ewm-child-hidden","");
     }
    }
   }
  }
  if(changeHash){
   const suffix=view==="home"?"":(view==="all"?"#tools":"#view="+encodeURIComponent(view));
   history.replaceState(null,"",location.pathname+location.search+suffix);
  }
  requestAnimationFrame(()=>window.scrollTo({top:0,behavior:"instant"}));
 }
 main.querySelectorAll("[data-ewm-open]").forEach(button=>button.addEventListener("click",()=>setView(button.dataset.ewmOpen)));
 main.querySelectorAll("[data-ewm-back]").forEach(button=>button.addEventListener("click",()=>setView("home")));
 function initial(){
  const raw=decodeURIComponent(location.hash.slice(1));
  if(raw==="tools"||new URLSearchParams(location.search).get("advanced")==="1")return "all";
  if(raw.startsWith("view="))return raw.slice(5);
  if(area==="social"){
   if(raw==="batch-list"||raw==="batch-review")return "review";
   if(raw==="studio-presenter")return "film";
   if(raw==="studio-production-inbox")return "artwork";
  }
  if(area==="acquisition"){
   if(raw==="acq-full-queue")return "browse";
   if(raw==="growth-legal-review"||raw==="growth-owner-guide")return "contact";
  }
  return "home";
 }
 setView(initial(),false);
 window.addEventListener("hashchange",()=>setView(initial(),false));
}
