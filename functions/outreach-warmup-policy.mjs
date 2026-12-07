// Safe prospect sender warm-up policy. Source-of-truth eligibility never changes.
// The published Lark Starter allowance is NOT proof of this mailbox's limit.
// Without verified account allowance AND deliverability evidence, stay at 20 attempts per Melbourne calendar day.
export const WARMUP_LEVELS=[20,30,45,65,90,120,150];
export function warmupSendLimit(config={},now=new Date()){
 const allowance=Number(config?.verified_external_recipients_per_day);
 const verified=typeof config?.account_limit_verified_at==="string"?
  Date.parse(config.account_limit_verified_at):NaN;
 const healthAt=typeof config?.deliverability_verified_at==="string"?
  Date.parse(config.deliverability_verified_at):NaN;
 const stage=Number(config?.approved_stage);
 const known=Number.isInteger(allowance)&&allowance>=30&&allowance<=6000&&
  Number.isFinite(verified)&&verified<=now.getTime()&&now.getTime()-verified<=30*86400000&&
  Number.isFinite(healthAt)&&healthAt<=now.getTime()&&now.getTime()-healthAt<=7*86400000&&
  Number.isInteger(stage)&&stage>=0&&stage<WARMUP_LEVELS.length&&
  config?.provider_health==="verified_healthy";
 if(!known)return {cap:20,status:"warmup_verified_allowance_or_health_pending",level:0};
 const maxSafe=Math.max(20,Math.floor(allowance*.8));
 const cap=Math.max(20,Math.min(WARMUP_LEVELS[stage],maxSafe));
 return {cap,status:"verified_staged_limit",level:stage,
  note:"A cap is not a target; existing sender permissions and suppression checks remain mandatory."};
}
