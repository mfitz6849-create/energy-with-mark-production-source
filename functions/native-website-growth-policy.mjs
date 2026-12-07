// Native website-growth cadence. Does not invent Google/GA4 or AI-search data.
export const WEBSITE_ROUTES=Object.freeze([
 {path:"/",label:"Homepage",critical:true},
 {path:"/energy-check/",label:"60-second check",critical:true},
 {path:"/free-assessment/",label:"Free assessment",critical:true},
 {path:"/learn/business-energy/",label:"Business energy guide"},
 {path:"/learn/bakery-energy/",label:"Bakery energy guide"},
 {path:"/learn/mechanical-workshop-energy/",label:"Mechanical workshop energy guide"},
 {path:"/learn/understand-your-bill/",label:"Electricity bill guide"},
 {path:"/about/",label:"About Mark"},
 {path:"/learn/",label:"Knowledge Hub"}
]);
export function melbourneWebsiteCadence(now=new Date()){
 const d=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",
  year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",weekday:"short",
  hour12:false}).formatToParts(now).map(x=>[x.type,x.value]));
 const hour=Number(d.hour)%24,day=d.year+"-"+d.month+"-"+d.day;
 const weekday= !["Sat","Sun"].includes(d.weekday);
 return {day,hour,weekday,monitor:hour>=7&&hour<=19,
  daily_audit:hour===7,daily_improvement:weekday&&hour===8,check_funnel:weekday&&(hour===9||hour===15),
  weekly_strategy:weekday&&d.weekday==="Mon"&&hour===10,
  monthly_review:weekday&&d.weekday==="Mon"&&Number(d.day)<=7&&hour===10,
  window_key:day+"-"+String(hour).padStart(2,"0")};
}
// A published industry guide should remain discoverable from its parent pages.
const REQUIRED_GUIDE_LINKS=Object.freeze({
 "/learn/":["/learn/mechanical-workshop-energy/"],
 "/learn/business-energy/":["/learn/bakery-energy/","/learn/mechanical-workshop-energy/"]
});
export function inspectLandingPage(path,html,httpStatus){
 const issues=[];
 if(httpStatus!==200){issues.push("http_status");return issues;}
 const s=String(html||"").slice(0,450000);
 if(!/<title\b[^>]*>[^<]{7,160}<\/title>/i.test(s))issues.push("missing_title");
 if(!/<h1\b[^>]*>[\s\S]{5,2000}<\/h1>/i.test(s))issues.push("missing_h1");
 if(!/<meta\b[^>]*name=["']description["'][^>]*content=["'][^"']{30,300}["']/i.test(s))issues.push("missing_description");
 const canonical=s.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
 if(!canonical||canonical[1]!=="https://energywithmark.com.au"+path)issues.push("canonical_mismatch");
 if(/<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(s))issues.push("unexpected_noindex");
 if(!/href=["']\/(?:energy-check|free-assessment)\//i.test(s)&&path!=="/energy-check/")
  issues.push("missing_funnel_link");
 for(const target of REQUIRED_GUIDE_LINKS[path]||[]){
  if(!s.includes('href="'+target+'"')&&!s.includes("href='"+target+"'"))issues.push("missing_guide_link:"+target);
 }
 return issues;
}
export function conversionPulse({starts=0,completes=0,assessmentSelections=0,publicEnquiries=0}={}){
 const safe=x=>Math.max(0,Number(x||0));
 const a=safe(starts),b=safe(completes),c=safe(assessmentSelections),e=safe(publicEnquiries);
 return {check_starts:a,check_completions:b,assessment_selections:c,public_enquiries:e,
  check_completion_percent:a?Math.round(100*b/a):null,
  verified_sessions:null,verified_search_clicks:null,verified_ai_search_referrals:null,
  attribution:"anonymous_funnel_events_and_CRM_enquiry_records_not_visitor_sessions",
  source:"production_d1_anonymous_analytics_and_public_enquiry_events"};
}
export function decideWebsiteFocus({issues=[],pulse={},priorPulse=null,topic="bakeries"}={}){
 const broken=issues.filter(x=>["http_status","unexpected_noindex","canonical_mismatch","missing_funnel_link"].includes(x.issue)||String(x.issue||"").startsWith("missing_guide_link:"));
 if(broken.length)return {kind:"site_conversion_repair",priority:1,
  title:(String(broken[0].issue).startsWith("missing_guide_link:")?"Restore industry guide discovery on ":"Restore search and enquiry access to ")+broken[0].path,
  detail:"The public page check recorded "+broken[0].issue+". Investigate the exact live page, correct it safely and verify the funnel link. No site change has yet been made."};
 if((pulse.check_starts||0)>=10&&pulse.check_completion_percent!==null&&pulse.check_completion_percent<50)
  return {kind:"funnel_research",priority:2,title:"Improve the 60-second check completion",
   detail:"The recorded check completion ratio is "+pulse.check_completion_percent+"% for the observed window. Investigate real friction and test a small improvement; this is not a visitor conversion rate."};
 if(priorPulse&&pulse.public_enquiries<priorPulse.public_enquiries&&priorPulse.public_enquiries>=3)
  return {kind:"enquiry_research",priority:2,title:"Review lower recorded enquiry volume",
   detail:"Current recorded public enquiries are lower than the comparison window. Check channel attribution and website usability; do not assume SEO caused the change."};
 return {kind:"industry_growth_research",priority:2,title:"Improve "+topic+" search-to-enquiry journey",
  detail:"Review one substantial Australian industry question with official source evidence, useful personal experience, accessible visuals and a direct free-assessment link. Do not mass-publish thin pages or invent traffic."};
}
