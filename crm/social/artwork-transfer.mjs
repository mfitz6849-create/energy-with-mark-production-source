import {transferWithRetry} from "./transfer-request.mjs";
// One owner action transfers exact Studio PNG/JPEG originals or a saved ZIP
// into the existing private Cloudflare R2 bucket. No artwork is released,
// posted, approved, claimed to have rights clearance, or used as a platform
// variant by this flow.
import {matchStudioArtworkFiles} from "./artwork-zip-intake.mjs";
const root=document.getElementById("ewm-artwork-transfer");
if(root){
 const status=document.getElementById("ewm-artwork-transfer-status");
 const list=document.getElementById("ewm-artwork-transfer-list");
 const choose=document.getElementById("ewm-artwork-transfer-file");
 const button=document.getElementById("ewm-artwork-transfer-submit");
 const refresh=document.getElementById("ewm-artwork-transfer-refresh");
 const el=(tag,value)=>{
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=String(value);
  return node;
 };
 let items=[],configured=false,busy=false;
 async function json(url,options={}){
  const r=await transferWithRetry(url,{
   credentials:"same-origin",cache:"no-store",headers:{accept:"application/json",...(options.headers||{})},...options
  });
  if(r.redirected||!(r.headers.get("content-type")||"").includes("application/json"))
   throw Error("Please sign in to your Energy With Mark business system.");
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(data.error||"Private artwork storage is unavailable.");
  return data;
 }
 function render(){
  list.replaceChildren();
  const current=items.filter(x=>!x.ambiguous_hash);
  const hosted=current.filter(x=>x.hosted).length;
  const note=current.length+" current original artwork sources · "+hosted+
   " privately stored · "+current.filter(x=>!x.hosted).length+
   " still needing the genuine image file. All remain held from publication.";
  status.textContent=note;
  for(const item of current.slice(0,16)){
   const card=el("article");card.className="ewm-artwork-entry";
   card.append(el("strong",item.title),el("p",item.hosted?
    "Original image fingerprint matched and privately stored. It is NOT yet an approved post.":
    "Original image file not yet available in the business system."));
   if(item.owner_preview_url){
    const link=el("a","Preview privately");link.href=item.owner_preview_url;
    link.target="_blank";link.rel="noopener noreferrer";card.append(link);
   }
   list.append(card);
  }
  if(current.length>16)list.append(el("p",(current.length-16)+" older artwork sources are also in the saved Studio register."));
 }
 async function load(){
  if(busy)return;
  status.textContent="Checking original artwork and private storage…";
  button.disabled=true;list.replaceChildren();
  try{
   const data=await json("/api/crm/artwork-staging");
   configured=data.configured===true;items=Array.isArray(data.items)?data.items:[];
   render();
   if(!configured)status.textContent=(data.reason||"Artwork storage is unavailable.")+" No artwork was transferred.";
   button.disabled=!configured||!choose.files?.length;
  }catch(error){
   configured=false;items=[];
   status.textContent=(error instanceof Error?error.message:"Could not check artwork.")+" Nothing was published.";
  }
 }
 choose?.addEventListener("change",()=>{
  button.disabled=!configured||busy||!choose.files?.length;
  if(choose.files?.length)status.textContent="Original artwork chosen. One click will check its source fingerprint and privately store matching files. No posts will be published.";
 });
 button?.addEventListener("click",async()=>{
  if(busy||!configured||!choose.files?.length)return;
  busy=true;button.disabled=true;choose.disabled=true;
  let stored=0,already=0;const errors=[];
  try{
   status.textContent="Checking your original Studio ZIP or images. Unmatched files stay on this device…";
   const selected=await matchStudioArtworkFiles(choose.files,items);
   errors.push(...selected.errors);
   for(const item of selected.files){
    status.textContent="Checking and securely storing "+item.source.title+"…";
    try{
     const r=await json("/api/crm/artwork-staging",{
      method:"POST",
      headers:{"content-type":item.type,"x-ewm-source-id":item.source.source_id},
      body:item.bytes
     });
     if(r.ok===true&&r.private_held===true&&r.approved===false&&r.published===false){
      if(r.already_hosted)already++;else stored++;
     }else errors.push(item.source.source_id+": exact transfer was not confirmed.");
    }catch(error){
     errors.push(item.source.title+": "+(error instanceof Error?error.message:"Could not store original"));
    }
   }
   choose.value="";
   // Keep the actual transfer outcomes on screen rather than hiding failures
   // under a count that looks like publication or consent approval.
   const outcome=stored+" original artwork file"+(stored===1?"":"s")+
    " privately stored · "+already+" already stored · "+errors.length+" held or unmatched.";
   busy=false;await load();
   status.textContent=outcome+" "+(errors.length?errors.slice(0,3).join(" "):
    "Artwork is still held for design, rights, facts, caption and final post approval. Nothing was scheduled.");
   document.dispatchEvent(new Event("ewm-social-updated"));
  }catch(error){
   status.textContent=(error instanceof Error?error.message:"Artwork package could not be checked.")+
    " Original Studio files remain unchanged; no post was approved.";
  }finally{busy=false;choose.disabled=false;button.disabled=!configured||!choose.files?.length;}
 });
 refresh?.addEventListener("click",()=>void load());
 void load();
}
