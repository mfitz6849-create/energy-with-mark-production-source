import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const guides = [
  {path:"learn/farm-irrigation-pump-energy/", title:"Farm irrigation pumps", focus:"pump"},
  {path:"learn/sporting-club-energy/", title:"Sporting club energy", focus:"club"},
  {path:"learn/cafe-restaurant-energy/", title:"Cafe and restaurant electricity", focus:"hospitality"},
  {path:"learn/should-i-buy-home-battery/", title:"Should you buy a home solar battery", focus:"battery"},
  {path:"learn/solar-quotes-compare/", title:"How to compare solar quotes", focus:"quote"},
  {path:"learn/is-solar-worth-it-home/", title:"Is solar worth it for an Australian home?", focus:"solar"},
  {path:"learn/what-size-solar-system/", title:"What size solar system does your home need?", focus:"system"},
  {path:"learn/battery-backup-blackouts/", title:"Do solar batteries work during blackouts?", focus:"blackout"},
  {path:"learn/high-electricity-bill-with-solar/", title:"Why is my bill high when I have solar?", focus:"bill"},
  {path:"learn/business-demand-charges/", title:"Business demand charges explained", focus:"demand"},
  {path:"learn/solar-panel-direction-shading/", title:"Solar panel direction, roof angle and shade", focus:"shade"},
  {path:"learn/solar-with-electric-vehicle/", title:"Solar panels and electric vehicle charging", focus:"vehicle"},
  {path:"learn/solar-for-home-office/", title:"Solar for households working from home", focus:"home"},
  {path:"learn/solar-system-low-output/", title:"Why is my solar system producing less electricity?", focus:"solar"},
  {path:"learn/solar-for-older-roofs/", title:"Installing solar on an older roof", focus:"roof"},
  {path:"learn/battery-size-for-home/", title:"What size battery does a home need?", focus:"battery"},
  {path:"learn/battery-for-existing-solar/", title:"Adding a battery to existing solar", focus:"battery"},
  {path:"learn/solar-battery-payback/", title:"Home battery payback", focus:"battery"},
  {path:"learn/virtual-power-plants/", title:"Virtual power plants", focus:"battery"},
  {path:"learn/battery-safety-installation/", title:"Home battery installation and safety", focus:"battery"},
  {path:"learn/business-energy-audit-first-steps/", title:"How to start a business energy audit", focus:"audit"},
  {path:"learn/pub-hotel-energy/", title:"Energy costs for pubs, hotels and hospitality venues", focus:"hotel"},
  {path:"learn/retail-shop-air-conditioning-energy/", title:"Air conditioning and solar for retail shops", focus:"retail"},
  {path:"learn/supermarket-display-fridges-energy/", title:"Display fridges and supermarket electricity use", focus:"fridge"},
  {path:"learn/laundromat-energy/", title:"Energy costs for laundromats and commercial laundry", focus:"laundry"},
  {path:"learn/welding-fabrication-energy/", title:"Energy use in welding and fabrication workshops", focus:"welding"},
  {path:"learn/childcare-energy/", title:"Energy costs for childcare and early learning centres", focus:"childcare"},
  {path:"learn/church-energy/", title:"Energy costs for churches and places of worship", focus:"worship"},
  {path:"learn/school-energy/", title:"How schools can review energy costs", focus:"school"},
  {path:"learn/community-facility-energy/", title:"Energy costs for community facilities", focus:"community"},
  {path:"learn/hairdresser-salon-electricity/", title:"How hairdressers and beauty salons can manage energy costs", focus:"hairdresser"},
  {path:"learn/dairy-shed-electricity/", title:"Dairy shed electricity: where to start", focus:"dairy"},
  {path:"learn/poultry-shed-power/", title:"Poultry shed power: ventilation, heating and backup", focus:"poultry"},
  {path:"learn/farm-packing-shed-solar/", title:"Solar and energy use in a farm packing shed", focus:"packing"},
  {path:"learn/rural-off-grid-solar-battery/", title:"Rural off-grid solar and battery systems: a planning guide", focus:"off-grid"},
  {path:"learn/farm-pump-solar-vs-diesel/", title:"Solar or diesel for farm pumping: what should you compare?", focus:"diesel"},
  {path:"learn/oval-lighting-electricity/", title:"Sports ground and oval lighting costs: what should a club check?", focus:"oval"},
  {path:"learn/community-hall-solar/", title:"Solar for a community hall: is it worth exploring?", focus:"hall"},
  {path:"learn/sports-club-night-time-battery/", title:"Battery for a sporting club used at night: what should you check?", focus:"battery"},
  {path:"learn/solar-for-rented-business/", title:"Can a business install solar on rented premises?", focus:"lease"},
  {path:"learn/landlord-tenant-rooftop-solar/", title:"Landlord and tenant solar arrangements: what to agree", focus:"landlord"},
  {path:"learn/commercial-roof-solar-readiness/", title:"Is a commercial roof ready for solar?", focus:"roof"},
  {path:"learn/solar-battery-rebates-vic-nsw/", title:"Solar and battery incentives in Victoria and NSW", focus:"incentives"},
  {path:"learn/solar-installation-and-warranties/", title:"Solar installation, warranties and aftercare", focus:"warranty"},
  {path:"learn/free-energy-assessment-what-to-expect/", title:"What happens during a free energy assessment?", focus:"assessment"},
];

test("published guide pages have distinct canonical metadata and useful content", async()=>{
  const css=await readFile(new URL("public-guides-v1.css",root),"utf8");
  assert.match(css,/@media\(max-width:860px\)/);
  assert.match(css,/body\.ewm-public\{margin:0;color:#eff6f8\}/);
  assert.match(css,/\.ewm-public \.topbar nav a:not\(\.button\)\{color:#f0f5f8\}/);
  for(const guide of guides){
    const html=await readFile(new URL(`${guide.path}index.html`,root),"utf8");
    const url=`https://energywithmark.com.au/${guide.path}`;
    assert.match(html,/<html lang="en-AU">/);
    assert.match(html,new RegExp(`<link rel="canonical" href="${url.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}">`));
    assert.ok(html.includes(`<meta property="og:url" content="${url}">`));
  assert.ok(html.includes('/public-guides-v1.css?v=20261104-editorial-2'),guide.path+" must use the current shared guide style");
  const batch10Paths=["learn/landlord-tenant-rooftop-solar/","learn/commercial-roof-solar-readiness/","learn/solar-battery-rebates-vic-nsw/","learn/solar-installation-and-warranties/","learn/free-energy-assessment-what-to-expect/"];
  if(batch10Paths.includes(guide.path)){
    const callout=html.match(/<aside class="guide-visual" aria-label="([^"]+)"><h2>([^<]+)<\/h2><ul>([\s\S]*?)<\/ul><\/aside>/);
    assert.ok(callout,guide.path+" needs a separate callout heading and checklist");
    assert.equal(callout[1],callout[2],guide.path+" callout label must match its heading");
    assert.ok((callout[3].match(/<li>/g)||[]).length>=3,guide.path+" callout needs a useful checklist");
  }
  if(guide.path==="learn/solar-battery-rebates-vic-nsw/"){
    const revised=html.includes('"dateModified":"2026-11-23"');
    const reviewNote=revised ? "Most information checked 4 November 2026; NSW Home Energy Saver loan threshold updated 23 November 2026." : "Information checked 4 November 2026.";
    assert.equal(html.split(reviewNote).length-1,1,"incentives page should show its precise review note once");
    if(revised)assert.ok(html.includes("The NSW Home Energy Saver loan income threshold was checked again on 23 November 2026."),"revised guide must distinguish the updated eligibility rule from older checks");
  }
    assert.equal((html.match(/<h1\b/g)||[]).length,1,guide.path);
    assert.ok((html.match(/<section\b/g)||[]).length>=5,guide.path+" needs substantive sections");
    assert.ok(html.includes("mark@energywithmark.com.au"),guide.path+" contact identity");
    assert.ok(html.includes("/free-assessment/?request=assessment#enquire"),guide.path+" assessment CTA");
    const reviewDate=guide.path==="learn/solar-battery-rebates-vic-nsw/"&&html.includes('"dateModified":"2026-11-23"')?"2026-11-23":"2026-11-04";
    assert.match(html,new RegExp(`"dateModified"\\s*:\\s*"${reviewDate}"`),guide.path+" reviewed date");
    assert.match(html,/energy\.gov\.au|accc\.gov\.au|agriculture\.vic\.gov\.au|cer\.gov\.au|solar\.vic\.gov\.au|energy\.nsw\.gov\.au/);
    assert.ok(html.toLowerCase().includes(guide.focus),guide.path+" subject focus");
    if(guide.path==="learn/solar-battery-rebates-vic-nsw/"){
      for(const source of ["cer.gov.au","solar.vic.gov.au","energy.nsw.gov.au"])assert.ok(html.includes(source),source+" must support current incentive details");
    }else{
      if(guide.path==="learn/solar-battery-payback/"){
        const examples=html.match(/<section class="ewm-decision-example"[\s\S]*?<\/section>/g)||[];
        assert.equal(examples.length,1,"retain the approved worked example");
        assert.match(examples[0],/Assumptions<\/dt><dd>\$7,000 installed, 5 kWh delivered per operating day, 90% round-trip efficiency, 300 operating days\/year, 5¢\/kWh forgone export\./);
        assert.match(examples[0],/Daily value ≈ \$1\.22, annual value ≈ \$367 and simple payback ≈ 19 years\./);
        assert.match(examples[0],/Daily value ≈ \$1\.97, annual value ≈ \$592 and simple payback ≈ 12 years\. Excludes finance, degradation, maintenance and replacement\./);
        assert.doesNotMatch(html.replace(examples[0],""),/\$\s*\d|\b\d+%\b/,"no unsupported figures outside the example");
      }else assert.doesNotMatch(html,/\$\s*\d|\b\d+%\b/,guide.path+" must not invent price or savings figures");
    }
    assert.doesNotMatch(html,/classaenergy|mark\.fitzpatrick@/i);
    assert.equal((html.match(/<section\b/g)||[]).length,(html.match(/<\/section>/g)||[]).length,guide.path+" section tags balance");
  }
});

test("published guide routes are discoverable and consent covered",async()=>{
  const hub=await readFile(new URL("learn/index.html",root),"utf8");
  const business=await readFile(new URL("learn/business-energy/index.html",root),"utf8");
  const sitemap=await readFile(new URL("sitemap.xml",root),"utf8");
  const analytics=await readFile(new URL("public-analytics.js",root),"utf8");
  for(const guide of guides){
    const url=`https://energywithmark.com.au/${guide.path}`;
    assert.ok(hub.includes(`href="/${guide.path}"`),guide.path+" missing from hub");
    assert.ok(sitemap.includes(`<loc>${url}</loc>`),guide.path+" missing from sitemap");
    assert.ok(analytics.includes(`"/${guide.path}"`),guide.path+" missing from consented analytics allowlist");
  }
  for(const path of ["/learn/farm-irrigation-pump-energy/","/learn/sporting-club-energy/","/learn/cafe-restaurant-energy/","/learn/business-demand-charges/"])
    assert.ok(business.includes(`href="${path}"`),path+" missing from business guide links");
});

test("shared guide layout keeps the title, introduction and first action compact",async()=>{
  const css=await readFile(new URL("public-guides-v1.css",root),"utf8");
  assert.match(css,/\.ewm-guide\{[^}]*padding:16px 22px 76px/);
  assert.match(css,/\.guide-crumb\{margin:2px 0 10px/);
  assert.match(css,/font:700 clamp\(2rem,4\.2vw,3\.1rem\)\/1\.12 Georgia,serif/);
  assert.match(css,/@media\(max-width:860px\)/);
  assert.match(css,/\.guide-actions \.button\{[^}]*min-height:44px/);
});

test("guide text and call-to-action colours meet WCAG AA contrast",()=>{
  const luminance=hex=>{
    const rgb=hex.match(/[0-9a-f]{2}/gi).map(value=>parseInt(value,16)/255).map(value=>value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4);
    return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
  };
  const ratio=(a,b)=>{const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+0.05)/(values[1]+0.05);};
  for(const [text,bg] of [["#eff6f8","#071a2d"],["#d7ed9b","#071a2d"],["#d7ed9b","#102d40"],["#f9e0aa","#102d40"],["#f1cb78","#162b40"],["#c7dae2","#102d40"],["#162d3d","#f3f9fb"]])
    assert.ok(ratio(text,bg)>=4.5,`${text} on ${bg} must meet WCAG AA for normal text`);
});

test("guide paragraphs use short plain-language sentences",async()=>{
  for(const guide of guides){
    const html=await readFile(new URL(`${guide.path}index.html`,root),"utf8");
    const sectionHtml=[...html.matchAll(/<section class="guide-section[^"]*">([\s\S]*?)<\/section>/g)].map(match=>match[1]);
    const textBlocks=sectionHtml.flatMap(section=>[...section.matchAll(/<(?:p|li|summary)>[\s\S]*?<\/(?:p|li|summary)>/g)].map(match=>match[0].replace(/<[^>]+>/g," ").replace(/&[^;]+;/g," ")));
    const sentences=textBlocks.flatMap(block=>block.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[]).filter(sentence=>/[A-Za-z]/.test(sentence));
    const counts=sentences.map(sentence=>(sentence.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g)||[]).length);
    const average=counts.reduce((sum,count)=>sum+count,0)/counts.length;
    assert.ok(average<=16,`${guide.path} averages ${average.toFixed(1)} words per sentence`);
    assert.ok(Math.max(...counts)<=40,`${guide.path} contains a sentence over 40 words`);
    const visible=sectionHtml.join(" ").replace(/<[^>]+>/g," ").replace(/&[^;]+;/g," ");
    assert.doesNotMatch(visible,/what the what|power plan plans|a irrigation|an full/i,guide.path+" contains an editing error");
  }
});
