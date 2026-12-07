// Owner imports one complete, sourced Studio image+captions package.
// This prepares a single immutable batch for ONE later owner approval; no
// scheduling, public release, provider writes or customer contact happens here.
const box=document.getElementById("ewm-complete-image-package");
if(box){
 const file=document.getElementById("ewm-complete-image-file");
 const button=document.getElementById("ewm-complete-image-prepare");
 const status=document.getElementById("ewm-complete-image-status");
 let busy=false;
 const update=message=>{status.textContent=message;};
 const validFile=()=>{
  const f=file?.files?.[0];
  return f&&file.files.length===1&&/\.json$/i.test(f.name)&&
   f.size>=40&&f.size<=22000&&
   (!f.type||f.type==="application/json"||f.type==="text/json");
 };
 file?.addEventListener("change",()=>{
  button.disabled=!validFile()||busy;
  update(validFile()?"Finished post package selected. Prepare it for review; no approval or publication happens yet.":
   "Choose one complete Energy With Mark post-package JSON file (under 22 KB).");
 });
 button?.addEventListener("click",async()=>{
  if(busy||!validFile())return;
  busy=true;button.disabled=true;
  update("Checking original artwork, current source evidence, brand notes and platform captions…");
  try{
   const text=await file.files[0].text();
   if(text.length>22000)throw Error("The finished post package is too large.");
   let packageData;
   try{packageData=JSON.parse(text);}catch{throw Error("The finished post file could not be read as JSON.");}
   if(!packageData||packageData.schema!=="ewm-social-complete-image-post-v1"||
      !Array.isArray(packageData.platform_posts)||!packageData.artwork)
    throw Error("This is not a complete Energy With Mark image-and-captions post package.");
   const response=await fetch("/api/crm/social-workspace",{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{accept:"application/json","content-type":"application/json"},
    body:JSON.stringify({action:"prepare_complete_image_post",post_package:packageData})
   });
   if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
    throw Error("Please sign in to the Energy With Mark owner workspace.");
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(data.error||"The post could not be prepared safely.");
   if(data.status!=="pending_owner_approval"||data.owner_approval_required!==true||
      data.publishing_authorized!==false||data.provider_execution!=="not_started")
    throw Error("The system could not confirm that this post remains unapproved.");
   file.value="";
   update("Complete post prepared. Review the finished picture and all platform captions below, then approve once if correct. Nothing has been scheduled or published.");
   document.dispatchEvent(new Event("ewm-social-updated"));
   document.getElementById("ewm-standard-post-pending")?.scrollIntoView({block:"start",behavior:"smooth"});
  }catch(error){
   update((error instanceof Error?error.message:"The post could not be checked.")+
    " Nothing was approved, scheduled or published.");
  }finally{busy=false;button.disabled=!validFile();}
 });
}
