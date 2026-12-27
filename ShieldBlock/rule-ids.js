// Stable action-specific ID namespaces make debug-match accounting accurate
// across list refreshes without retaining a 28,000-entry mapping in memory.
export const MAX_COMMUNITY=28000;
export const MAX_CUSTOM=500;
export const isCommunityId=id=>Number.isInteger(id)&&((id>=1000&&id<50000)||(id>=100000&&id<100000+MAX_COMMUNITY));
export const isCustomId=id=>Number.isInteger(id)&&((id>=60000&&id<60000+MAX_CUSTOM)||(id>=61000&&id<61000+MAX_CUSTOM));
export const PREFERENCE_IDS=[50000,50001,50002,50003,50004,50005,50006];
export const CUSTOM_IDS=[...Array.from({length:MAX_CUSTOM},(_,i)=>60000+i),...Array.from({length:MAX_CUSTOM},(_,i)=>61000+i)];
export function assignCommunityIds(rules){
  let blocked=1000,allowed=100000;
  return rules.slice(0,MAX_COMMUNITY).map(r=>({...r,id:r.action.type==='block'?blocked++:allowed++}));
}
export function assignCustomIds(rules){
  let blocked=60000,allowed=61000;
  return rules.map(r=>({...r,id:r.action.type==='block'?blocked++:allowed++}));
}
export function isBlockedMatch(rule,communityReady=true){
  const id=rule?.ruleId,rs=rule?.rulesetId;
  if(!Number.isInteger(id))return false;
  if(rs==='base')return id>=1&&id<=49;
  if(rs==='streaming')return id>=200&&id<=229;
  if(rs==='community')return id>=1000&&id<1000+MAX_COMMUNITY;
  if(rs==='primevideo')return id===450||id===451;
  if(rs==='navigation')return id>=400&&id<=419;
  return rs==='_dynamic'&&((communityReady&&id>=1000&&id<1000+MAX_COMMUNITY)||(id>=60000&&id<60000+MAX_CUSTOM));
}
