import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {PRIVATE_SOCIAL_SCHEDULE,validHistoricalSocialSchedule} from "../../functions/private-social-schedule.mjs";
const path=process.env.EWM_PRIVATE_SOCIAL_SCHEDULE_FILE;
if(process.env.EWM_REQUIRE_PRIVATE_SOCIAL==="1"&&!path)throw Error("Private social schedule audit requires the protected archive");
export const privateSocialSchedule=path?(()=>{const b=readFileSync(path);if(b.length!==PRIVATE_SOCIAL_SCHEDULE.bytes||createHash("sha256").update(b).digest("hex")!==PRIVATE_SOCIAL_SCHEDULE.sha256)throw Error("Private social archive hash mismatch");const x=JSON.parse(b);if(x.schema!==PRIVATE_SOCIAL_SCHEDULE.schema||!validHistoricalSocialSchedule(x))throw Error("Private social archive invalid");return x;})():null;
export function privateSocialTest(test,name,fn){return test(name,{skip:!privateSocialSchedule?"Private social evidence audit only; not certified by public CI":false},fn);}
