import {loadProtectedArchive} from "./private-research-archives.mjs";
export const PRIVATE_SOCIAL_SCHEDULE=Object.freeze({"key":"owner/repository-privacy/20261207/historical-social-schedule/462da9644d9911973f64c5b454383eef4f0b894afaf4bb750f6d2e5a081154e8.json","sha256":"462da9644d9911973f64c5b454383eef4f0b894afaf4bb750f6d2e5a081154e8","bytes":13796,"schema":"ewm-private-historical-social-schedule-v1","field":null,"count":null});
export function validHistoricalSocialSchedule(x){
 return !!x&&Array.isArray(x.metricool?.records)&&x.metricool.records.length===29&&Array.isArray(x.ownerPlan?.records)&&x.ownerPlan.records.length===20&&Array.isArray(x.publishingEvidence)&&x.publishingEvidence.length===1;
}
export async function loadPrivateSocialSchedule(bucket){
 const x=await loadProtectedArchive(bucket,PRIVATE_SOCIAL_SCHEDULE);
 return validHistoricalSocialSchedule(x)?x:null;
}
