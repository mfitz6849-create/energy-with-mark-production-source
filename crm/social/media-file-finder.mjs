import {getPrivateMediaIndex,searchMediaRecords} from "../shared/media-file-index.mjs";
const $=id=>document.getElementById(id);
const root=$("ewm-social-file-finder");
if(root){
 const search=$("ewm-file-search"),type=$("ewm-file-type"),status=$("ewm-file-status"),
  results=$("ewm-file-results"),more=$("ewm-file-more");
 let index=null,loading=false,visible=18;
 const el=(tag,content,className)=>{
  const n=document.createElement(tag);
  if(content!==undefined)n.textContent=String(content);
  if(className)n.className=className;
  return n;
 };
 function openTransfer(kind){
  const view=kind==="video"?"video-file":"artwork-file";
  const button=document.querySelector('[data-ewm-open="'+view+'"]');
  if(button)button.click();
  else location.hash="#view="+view;
  requestAnimationFrame(()=>{
   const target=$(kind==="video"?"ewm-media-transfer-files":"ewm-artwork-transfer-file");
   target?.scrollIntoView({block:"center",behavior:"instant"});
   target?.focus({preventScroll:true});
  });
 }
 function display(){
  if(!index)return;
  const matching=searchMediaRecords(index.items,search.value,type.value);
  const shown=matching.slice(0,visible);
  more.hidden=shown.length===matching.length;
  more.textContent="Show more matching files ("+(matching.length-shown.length)+" remaining)";
  results.replaceChildren();
  for(const item of shown){
   const card=el("article",undefined,"ewm-file-finder-card");
   card.append(el("strong",item.title||item.source_id),
    el("p",item.kind==="video"?"Video":"Artwork","ewm-file-finder-type"));
   const state=item.hosted?"File saved and checked · private preview available":
    item.blocked?"Previous or disputed source · check the latest production version":
    "File not confirmed in this CRM · source reference only";
   card.append(el("p",state,"ewm-file-finder-state"));
   const controls=el("div",undefined,"ewm-file-finder-actions");
   if(item.hosted&&item.preview_url){
    const link=el("a","View saved "+(item.kind==="video"?"video":"image"));
    link.href=item.preview_url;link.target="_blank";link.rel="noopener noreferrer";
    controls.append(link);
   }else if(item.transfer_available&&!item.blocked){
    const upload=el("button","Add missing "+(item.kind==="video"?"video":"artwork"));
    upload.type="button";upload.addEventListener("click",()=>openTransfer(item.kind));
    controls.append(upload);
   }else if(!item.hosted){
    const note=el("span",item.blocked?
     "This version is held for correction; do not upload it.":"Older source only; production must provide a current supported version.");
    note.className="ewm-file-finder-action-note";
    controls.append(note);
   }
   card.append(controls);results.append(card);
  }
  if(!matching.length)results.append(el("p","No matching file or source record. Try a shorter description such as bakery, roof or battery."));
  status.textContent=matching.length+" matching records · "+index.verified_hosted+
   " exact files confirmed privately across the index · "+index.reference_only+
   " source-only references. "+(index.video_storage_checked&&index.artwork_storage_checked?
    "Both media stores checked.":"Some storage checks were unavailable; do not assume missing files are lost.");
 }
 async function refresh(){
  if(loading)return;
  loading=true;status.textContent="Checking existing artwork, videos and private-file receipts…";
  try{
   index=await getPrivateMediaIndex();
   visible=18;display();
  }catch(err){
   status.textContent=(err instanceof Error?err.message:"Could not read the source register.")+
    " No media has been changed or published.";
  }finally{loading=false;}
 }
 $("ewm-file-search-button").addEventListener("click",()=>{visible=18;display();});
 search.addEventListener("keydown",event=>{
  if(event.key==="Enter"){event.preventDefault();visible=18;display();}
 });
 type.addEventListener("change",()=>{visible=18;display();});
 more.addEventListener("click",()=>{visible+=18;display();});
 $("ewm-file-refresh").addEventListener("click",()=>void refresh());
 const launch=()=>{if(!index)void refresh();};
 document.querySelectorAll('[data-ewm-open="files"]').forEach(x=>x.addEventListener("click",launch));
 window.addEventListener("hashchange",()=>{if(location.hash==="#view=files")launch();});
 if(location.hash==="#view=files")launch();
}
