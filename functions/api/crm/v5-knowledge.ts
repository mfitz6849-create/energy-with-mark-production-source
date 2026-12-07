import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {V5_ARCHIVE,loadProtectedArchive} from "../../private-research-archives.mjs";
const respond=(x:unknown,s=200)=>Response.json(x,{status:s,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||!(await requireOwner(request,env)))return respond({error:"Owner access required."},401);
 const archive=await loadProtectedArchive(env.EWM_MEDIA,V5_ARCHIVE);
 if(!archive)return respond({error:"Private historical archive unavailable."},503);
 const q=String(url.searchParams.get("q")||"").trim().toLowerCase().slice(0,110);
 const category=String(url.searchParams.get("category")||"").trim();
 const available=Object.keys(archive.counts.category_counts);
 if(category&&!available.includes(category))return respond({error:"Choose a valid research category."},400);
 const n=Number(url.searchParams.get("offset")||0),offset=Number.isSafeInteger(n)&&n>=0&&n<=900?n:0;
 const matched=archive.research_items.filter(e=>(!category||e.category===category)&&
  (!q||(e.id+" "+e.question_or_situation+" "+e.research_note).toLowerCase().includes(q)));
 return respond({source:archive.source_document,source_date:archive.source_date,status:"historical_untested",
  total_corpus:900,total_matches:matched.length,offset,limit:30,entries:matched.slice(offset,offset+30),
  categories:archive.counts.category_counts,source_register_count:24,second_stage_evidence_plan_count:20,
  public_articles_authorized:0,marketing_contacts_authorized:0,customer_data:0,
  warning:"These older research answers must be checked with current authoritative evidence, any relevant property context and owner approval before use."});
};
