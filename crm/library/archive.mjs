import {getPrivateMediaIndex,searchMediaRecords} from "../shared/media-file-index.mjs";
const root=document.getElementById("library-media-archive");
if(root){
 const q=document.getElementById("library-media-q"),run=document.getElementById("library-media-go"),
  status=document.getElementById("library-media-status"),results=document.getElementById("library-media-results"),
  more=document.getElementById("library-media-more");
 let index=null,shown=20,busy=false,matching=[];
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
 function render(){
  results.replaceChildren();
  for(const x of matching.slice(0,shown)){
   const card=node("article",undefined,"ewm-knowledge-result");
   card.append(node("strong",x.title),
    node("p",x.kind==="source_pack"?"Historical source pack reference only; the original archive is preserved separately and cannot be downloaded from this CRM listing.":
      x.hosted?"Actual file confirmed in private storage.":"Historical or current source reference only; original file not confirmed in storage."),
    node("small",(x.kind==="source_pack"?"Older source pack":x.kind==="video"?"Video":"Artwork")+" · "+(x.current?"Current source":"Earlier saved source")+
     (x.registered?" · Registered as held":" · Source record")));
   if(x.kind==="source_pack"){
    const detail=node("details"),summary=node("summary","Show original archive reference");
    const p=node("p",x.filename||"Source path not recorded");
    detail.append(summary,p);card.append(detail);
   }
   if(x.preview_url){
    const a=node("a","View privately stored file");a.href=x.preview_url;a.target="_blank";a.rel="noopener noreferrer";card.append(a);
   }
   const open=node("a",x.hosted?"Open Social Media review":x.transfer_available?"Add the genuine original in Social Media":"See production records in Social Media");
   open.href="/crm/social/#view=files";card.append(open);
   results.append(card);
  }
  if(!matching.length)results.append(node("p","No matching sources. Try another term or open Social Media to review all available files."));
  more.hidden=shown>=matching.length;
  more.textContent="Show more records ("+(matching.length-shown)+" remaining)";
  status.textContent=matching.length+" matching source record(s); "+matching.filter(x=>x.hosted).length+
   " have a verified private file. Older records are preserved, not approved or posted.";
 }
 async function search(){
  const text=q.value.trim().slice(0,120);
  if(text.length<2){status.textContent="Enter two or more letters to find an older video or picture.";return;}
  if(busy)return;
  busy=true;run.disabled=true;status.textContent="Searching protected source records and checking file availability…";
  try{
   if(!index)index=await getPrivateMediaIndex();
   const packs=index.reference_packs.map(p=>({
     kind:"source_pack",source_id:p.id,title:p.title,filename:p.source_path,
     registered:true,current:false,hosted:false,preview_url:null,transfer_available:false
   }));
   matching=searchMediaRecords([...index.items,...packs],text);shown=20;render();
  }catch(err){status.textContent=(err instanceof Error?err.message:"Archive unavailable.")+" No files were changed.";}
  finally{busy=false;run.disabled=false;}
 }
 run.addEventListener("click",()=>void search());
 q.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();void search();}});
 more.addEventListener("click",()=>{shown+=20;render();});
 // Keep old /crm/library/?q=topic bookmarks usable for either research or media.
 const old=new URLSearchParams(location.search).get("q");
 if(old&&old.length<=120){q.value=old;void search();}
}
