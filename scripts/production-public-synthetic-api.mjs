// Controlled, anonymous real-Production calculator boundary tests.
// No person, customer, CRM record, email, address, publication or payment.
// The selected paths return before PVGIS and do not persist enquiry data.
import assert from "node:assert/strict";

const base="https://energywithmark.com.au";
const common={property_type:"home",postcode:"3000",bill:350,billing_frequency:"monthly",usage_timing:"mixed",existing_solar:"no"};
async function submit(data){
  const r=await fetch(base+"/api/solar-estimate",{
    method:"POST",headers:{"origin":base,"content-type":"application/json","accept":"application/json"},
    body:JSON.stringify(data),redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(15000)
  });
  return {status:r.status,data:await r.json()};
}
const tests=[
  ["existing home solar without inverter readings is safely limited",{...common,existing_solar:"yes"},200,"limited"],
  ["uncertain existing solar does not assume a blank roof",{...common,existing_solar:"unsure"},200,"limited"],
  ["farm first look does not invent residential savings",{...common,property_type:"farm",existing_solar:"no"},200,"limited"],
  ["malformed postcode is rejected",{...common,postcode:"3"},400,null]
];
let passed=0;
for(const [name,payload,wanted,status] of tests){
 let result;
 for(let attempt=0;attempt<8;attempt++){
   result=await submit(payload);
   if(result.status===wanted)break;
   if(attempt<7)await new Promise(resolve=>setTimeout(resolve,8000));
 }
 assert.equal(result.status,wanted,`${name}: expected HTTP ${wanted}, got ${result.status}: ${JSON.stringify(result.data)}`);
 if(status){
   assert.equal(result.data.status,status,name);
   assert.equal(result.data.financial_estimate_available,false,name);
   assert.ok(result.data.annual_bill_aud>0,name);
   assert.ok(typeof result.data.message==="string"&&result.data.message.length>25,name);
 }
 console.log("PASS "+name);
 passed++;
}
// Also verify a complete first-look estimate with a synthetic anonymous household.
// Unlike the limited cases, this requires the genuine external PVGIS resource.
let complete=null;
for(let attempt=0;attempt<2;attempt++){
  complete=await submit(common);
  if(complete.status===200 && complete.data.status==="estimate")break;
  if(attempt===0)await new Promise(resolve=>setTimeout(resolve,5000));
}
assert.equal(complete.status,200,
  "Complete synthetic quick check could not reach PVGIS or the calculator: "+JSON.stringify(complete.data));
assert.equal(complete.data.status,"estimate",
  "Complete synthetic quick check did not yield a normal estimate: "+JSON.stringify(complete.data));
for(const name of ["annual_savings_range_aud","system_size_range_kw","installed_price_range_aud","remaining_bill_range_aud"]){
  const range=complete.data[name];
  assert.ok(Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]>=0&&range[1]>=range[0],
    "Estimate has invalid "+name);
}
assert.ok(complete.data.annual_savings_range_aud[1] <= complete.data.annual_bill_aud,
  "Model must never claim annual savings exceeding the annual bill");
console.log("PASS complete synthetic home estimate through live PVGIS and model");
console.log(`PUBLIC SYNTHETIC ESTIMATE API: ${passed+1}/${tests.length+1} passed; no named enquiry or customer data submitted.`);
