const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const base='https://www.googleapis.com/auth/';
const helpers=import('../server/google-calendar/lubanote-google-calendar/gc11a.mjs');
test('ordinary connection asks only for original read scopes',async()=>{
  const h=await helpers;assert.deepEqual(h.requestedScopes(false),['openid','email',base+'calendar.calendarlist.readonly',base+'calendar.events.readonly',base+'tasks.readonly']);
});
test('explicit upgrade only extends Calendar event permission',async()=>{
  const h=await helpers;const scopes=h.requestedScopes(true);
  assert(scopes.includes(base+'calendar.events'));assert(scopes.includes(base+'tasks.readonly'));
  assert(!scopes.includes(base+'tasks'));assert(!scopes.includes(base+'calendar'));
});
test('read permission remains sufficient for ordinary connect',async()=>{
  const h=await helpers;const g=h.grantedScopes(h.requestedScopes(false).join(' '));
  assert(h.validGrant(g,false));assert(!h.validGrant(g,true));
});
test('write scope implies event read but not task or list access',async()=>{
  const h=await helpers;const g=h.grantedScopes(h.requestedScopes(true).join(' '));
  assert(h.validGrant(g,true));g.delete(base+'tasks.readonly');assert(!h.validGrant(g,true));
  g.add(base+'tasks.readonly');g.delete(base+'calendar.calendarlist.readonly');assert(!h.validGrant(g,true));
});
test('missing scopes fail and account mismatch fails',async()=>{
  const h=await helpers;assert(!h.validGrant(h.grantedScopes(undefined),true));
  assert(!h.sameUpgradeAccount('a','b'));assert(!h.sameUpgradeAccount(null,null));assert(h.sameUpgradeAccount('a','a'));
});
test('server keeps upgrade bound to account and requires returned grant',()=>{
  const s=fs.readFileSync(path.join(root,'server/google-calendar/lubanote-google-calendar/index.ts'),'utf8');
  assert.match(s,/stateHash\(previous\.refresh_cipher\)!==s\.requested_refresh_hash/);
  assert.match(s,/if\(upgrade&&!sameUpgradeAccount\(s\.requested_account_sub,g\.sub\)\)return page\(false\)/);
  assert.match(s,/if\(!validGrant\(granted,upgrade\)\)return page\(false\)/);
  assert.match(s,/if\(updated\?\.length!==1\)return page\(false\)/);
  assert.match(s,/requested_account_sub:expectedSub,requested_refresh_hash:expectedHash/);
});
test('client only offers upgrade on supporting server',()=>{
  const s=fs.readFileSync(path.join(root,'googleAccountsGC3.js'),'utf8');
  assert.match(s,/d\.calendarWriteConsentAvailable===true/);
  assert.match(s,/api\(g,'startCalendarWrite',\{accountId\}\)/);
  assert.match(s,/if\(writeConsentAvailable\)/);
});
