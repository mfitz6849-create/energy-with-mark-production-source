// Read-only, owner-only preview of the saved Game On template against an existing
// unsent first-contact record. It never creates a prospect, draft or unsubscribe token.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {checkPlan} from "../../campaign-directions.mjs";
import {GAME_ON_MESSAGE_CAMPAIGN_ID,campaignMessage,renderCampaignMessage} from "../../campaign-message.mjs";
import {inspectGameOnPreview} from "../../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js";
type E=Env&{EWM_MEDIA?:R2Bucket};
const KEY="owner/campaign-direction/v1/current.json";
const URL_TOKEN=/https:\/\/energywithmark\.com\.au\/api\/acquisition-unsubscribe\?token=[A-Za-z0-9_-]+/;
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||!(await requireOwner(request,env)))
  return respond({ok:false,error:"Owner sign-in required."},401);
 if(url.searchParams.get("campaign_id")!==GAME_ON_MESSAGE_CAMPAIGN_ID)
  return respond({ok:false,error:"Choose the existing Game On campaign."},400);
 const prospectId=url.searchParams.get("prospect_id");
 const draftId=url.searchParams.get("draft_id");
 const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
 if((prospectId&&!uuid.test(prospectId))||(draftId&&!uuid.test(draftId)))
  return respond({ok:false,error:"The preview record identifier is invalid."},400);
 if(!env.DB?.prepare||!env.EWM_MEDIA?.get)
  return respond({ok:false,error:"The live campaign preview source is unavailable."},503);
 try{
  const stored=await env.EWM_MEDIA.get(KEY);
  if(!stored)return respond({ok:false,error:"The saved campaign template could not be verified."},503);
  const plan=await stored.json<any>();
  if(checkPlan(plan))return respond({ok:false,error:"The saved campaign directions could not be verified."},503);
  const campaign=plan.campaigns.find((item:any)=>item.id===GAME_ON_MESSAGE_CAMPAIGN_ID);
  if(!campaign||!campaignMessage(campaign))
   return respond({ok:false,error:"The Game On email instructions are unavailable."},409);
  const row=await env.DB.prepare(`SELECT d.id,d.prospect_id,d.status,d.body,d.follow_up_number,
      p.organization_name,p.contact_name,p.contact_email,p.contact_role,p.website_url,
      p.sector,p.state,p.source_type,p.source_checked_at,p.verified_facts,p.contact_basis,
      p.contact_evidence,p.contact_basis_checked_at,p.contact_address_source_url,
      p.contact_expectation_evidence,p.source_url
    FROM acquisition_outreach_drafts d
    JOIN acquisition_prospects p ON p.id=d.prospect_id
    WHERE d.campaign_id=? AND p.campaign_id=? AND d.follow_up_number=0
      AND d.status IN ('held','review_ready') AND p.contact_suppressed=0
      AND (? IS NULL OR p.id=?) AND (? IS NULL OR d.id=?)
      AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x
        WHERE x.draft_id=d.id AND x.status IN ('sent','sending','uncertain'))
    ORDER BY d.created_at DESC LIMIT 1`)
   .bind(GAME_ON_MESSAGE_CAMPAIGN_ID,GAME_ON_MESSAGE_CAMPAIGN_ID,
    prospectId,prospectId,draftId,draftId).first<any>();
  if(!row)return respond({ok:false,error:"No matching existing unsent Game On example is available."},404);
  const unsubscribeUrl=String(row.body||"").match(URL_TOKEN)?.[0];
  if(!unsubscribeUrl)return respond({ok:false,error:"The saved example has no CRM-generated unsubscribe token."},409);
  if(url.searchParams.get("test_v2")==="1"){
   const messageTemplate=campaignMessage(campaign);
   if(!messageTemplate)return respond({ok:false,error:"The saved Game On message is unavailable."},409);
   const fact=String(row.verified_facts||"").trim().replace(/[.!?]+$/,"");
   const values={club_name:String(row.organization_name||""),first_name:"there",
    verified_fact_sentence:fact?"I noticed "+fact+".":"",site_url:"https://energywithmark.com.au/"};
   const substitute=(value:string)=>String(value).replace(/{{(club_name|first_name|verified_fact_sentence|site_url)}}/g,
    (_match:string,key:string)=>values[key as keyof typeof values]||"");
   const contact={
    business:row.organization_name,contact_name:row.contact_name||"",email:row.contact_email,
    role:row.contact_role||"",website:row.website_url||"",sector:row.sector||"club",
    state:row.state||null,source_url:row.source_url,email_source_url:row.contact_address_source_url||"",
    checked_at:String(row.source_checked_at||"").slice(0,10),why:row.verified_facts||"",
    contact_basis:row.contact_basis||"",contact_evidence:row.contact_evidence||"",
    role_relevance:row.contact_expectation_evidence||"",
    source_verified_by_chatgpt:true,no_solicitation_statement_checked:true,
    recipient_role_relevance_confirmed:true,public_evidence_type:"official_website",
    subject:substitute(messageTemplate.subject),body:substitute(messageTemplate.body)
   };
   const batchId=crypto.randomUUID();
   const packet={schema:"ewm-gameon-qualified-preview-v2",batch_id:batchId,
    campaign_id:GAME_ON_MESSAGE_CAMPAIGN_ID,instruction_revision:plan.revision,
    producer_checks_complete:true,contacts:[contact]};
   const internalMessage={message_id:"read-only-v2-preview-"+batchId,
    subject:"EWM GAMEON OUTREACH PREVIEW V2 "+batchId,
    head_from:{mail_address:"mark.fitzpatrick@classaenergy.com.au"},
    to:[{mail_address:"mark@energywithmark.com.au"}]};
   const inspected=inspectGameOnPreview(internalMessage,JSON.stringify(packet),plan,new Date());
   if(!inspected.ok)return respond({ok:false,error:"V2 test handoff held: "+inspected.reason,
    preview_only:true,saved:false,external_email_sent:false},409);
   const checked=inspected.contacts[0]?.checked;
   if(!checked?.ok)return respond({ok:false,error:"V2 test did not pass the existing contact-readiness check: "+(checked?.reason||"no eligible contact"),
    preview_only:true,saved:false,external_email_sent:false},409);
   const rendered=renderCampaignMessage(inspected.campaign,checked.prospect,
    checked.prospect.verified_facts,unsubscribeUrl);
   const signatureCount=(rendered.body.match(/Mark Fitzpatrick/g)||[]).length;
   const unsubscribeCount=(rendered.body.match(URL_TOKEN)||[]).length;
   const emailProse=rendered.body.replace(/https?:\/\/\S+/g,"");
   const checks={
    game_on_funding_subject:/Game On funding/i.test(rendered.subject),
    club_personalised:rendered.subject.includes(String(row.organization_name))&&rendered.body.includes(String(row.organization_name)),
    verified_club_fact:fact.length>=16&&rendered.body.includes(fact),
    program_description:rendered.body.includes("Game On: Teaming Up for Climate Action is an Australian Government funding program helping eligible sporting clubs improve their facilities through upgrades such as solar, batteries and energy-efficient equipment."),
    round1_grant_range:/In Round 1, grants of \$25,000 to \$100,000 were available to eligible clubs/.test(rendered.body),
    round2_expected_early_2027:/Round 2 is expected to open in early 2027/.test(rendered.body)&&/final funding amounts and conditions still to be confirmed/.test(rendered.body),
    round1_experience:/After helping several clubs apply for funding in Round 1/.test(rendered.body),
    early_preparation:/begin preparing early/.test(rendered.body)&&/Having quotes, necessary approvals and supporting documentation ready before applications open/.test(rendered.body),
    qualified_application_order:/Round 1 closed ahead of schedule because of high demand/.test(rendered.body)&&
     /When available funding was oversubscribed, applications were considered in the order they were received/.test(rendered.body)&&
     /provided they met the program requirements/.test(rendered.body)&&/Applying early did not guarantee funding/.test(rendered.body),
    facilities_and_accounts_qualifier:/I don't know which facilities, buildings or electricity accounts/.test(rendered.body),
    free_review_question:/Would a free, no-obligation initial review of any facilities or electricity accounts/.test(rendered.body)&&
     (emailProse.match(/\?/g)||[]).length===1,
    single_signature:signatureCount===1,
    recipient_unsubscribe_once:unsubscribeCount===1&&rendered.body.includes(unsubscribeUrl)
   };
   if(!Object.values(checks).every(Boolean))
    return respond({ok:false,error:"The V2 preview did not pass every required Game On message check.",
     preview_only:true,saved:false,external_email_sent:false,checks},409);
   return respond({ok:true,preview_only:true,test_only:true,saved:false,prospect_created:false,
    external_email_sent:false,generation_path:"Game On V2 parser → current instruction revision → existing V1 contact-readiness validator → current saved Game On message renderer",
    test_batch_id:batchId,instruction_revision:plan.revision,draft_id:row.id,prospect_id:row.prospect_id,
    organization_name:row.organization_name,contact_email:row.contact_email,source_url:row.source_url,
    template_revision:rendered.revision,checks,subject:rendered.subject,body:rendered.body});
  }
  const rendered=renderCampaignMessage(campaign,row,row.verified_facts,unsubscribeUrl);
  return respond({ok:true,preview_only:true,saved:false,external_email_sent:false,
   campaign_id:GAME_ON_MESSAGE_CAMPAIGN_ID,draft_id:row.id,prospect_id:row.prospect_id,
   organization_name:row.organization_name,contact_email:row.contact_email,
   source_url:row.source_url,template_revision:rendered.revision,
   subject:rendered.subject,body:rendered.body});
 }catch(error){
  const message=error instanceof Error?error.message:"The preview could not be generated.";
  return respond({ok:false,error:message},409);
 }
};
