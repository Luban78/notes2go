// GC11A: permission scope helpers, no token storage or network.
const prefix='https://www.googleapis.com/auth/';
export const READ_SCOPES=Object.freeze(['openid','email',prefix+'calendar.calendarlist.readonly',prefix+'calendar.events.readonly',prefix+'tasks.readonly']);
export const EVENTS_WRITE=prefix+'calendar.events';
export function requestedScopes(upgrade){
  return upgrade ? READ_SCOPES.map(s=>s===prefix+'calendar.events.readonly'?EVENTS_WRITE:s) : [...READ_SCOPES];
}
export function grantedScopes(value){
  return new Set(typeof value==='string'?value.trim().split(/\s+/).filter(Boolean):[]);
}
export function hasReadScopes(granted){
  return granted.has(prefix+'calendar.calendarlist.readonly') &&
    (granted.has(prefix+'calendar.events.readonly')||granted.has(EVENTS_WRITE)) &&
    granted.has(prefix+'tasks.readonly');
}
export function validGrant(granted,upgrade){
  return hasReadScopes(granted) && (!upgrade||granted.has(EVENTS_WRITE));
}
export function sameUpgradeAccount(expected,actual){
  return typeof expected==='string' && expected.length>0 && expected===actual;
}
