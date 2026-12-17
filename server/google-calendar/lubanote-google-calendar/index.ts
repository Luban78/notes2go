// GC11A: optional Calendar event write consent; Google mutation APIs are not enabled yet.
import {createWorker,isDeclined} from './gc10b.mjs';
import {requestedScopes,grantedScopes,validGrant,sameUpgradeAccount,EVENTS_WRITE} from './gc11a.mjs';
import {writableRole,editable,validId,createId,eventBody,eventPatch,publicEvent,vacationEditable,vacationBody,publicVacation,recurringOccurrence,recurringDeleteAction,recurringEventBody,recurringEditAction} from './gc11b.mjs';
const env=(key:string)=>Deno.env.get(key)||'';
const base=env('SUPABASE_URL').replace(/\/$/,'');
const anon=env('SUPABASE_ANON_KEY'), service=env('SUPABASE_SERVICE_ROLE_KEY');
const client=env('GOOGLE_CALENDAR_CLIENT_ID'), secret=env('GOOGLE_CALENDAR_CLIENT_SECRET');
const redirect=env('GOOGLE_CALENDAR_REDIRECT_URI'), keyB64=env('GOOGLE_CALENDAR_TOKEN_KEY_BASE64');
const origins=new Set(['https://app.lubanote.com','https://test.lubanote.com','https://www.lubanote.com','https://localhost','http://localhost','capacitor://localhost']);
const accountTable='lubanote_google_calendar_accounts', stateTable='lubanote_google_calendar_states';
const enc=new TextEncoder(), dec=new TextDecoder();
const eq=(s:string)=>encodeURIComponent(s);
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
function b64(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unb64(s:string){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));}
async function hash(s:string){return new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));}
async function stateHash(s:string){return Array.from(await hash(s),b=>b.toString(16).padStart(2,'0')).join('');}
function cors(req:Request){const o=req.headers.get('origin')||'';return {'Access-Control-Allow-Origin':origins.has(o)?o:'null','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};}
function json(req:Request,status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers:{...cors(req),'content-type':'application/json'}});}
function page(ok:boolean){const message=ok?'Google účet je připojen. Vrať se do LubaNote a obnov seznam účtů.':'Připojení nebylo dokončeno. Vrať se do LubaNote a zkus to znovu.';
  return new Response('<!doctype html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LubaNote</title><body><h1>LubaNote – Google Kalendář</h1><p>'+message+'</p></body></html>',{status:ok?200:400,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'x-content-type-options':'nosniff'}});}
async function db(path:string,method='GET',body?:unknown,prefer?:string){
  const headers:Record<string,string>={apikey:service,authorization:'Bearer '+service,'content-type':'application/json'};
  if(prefer)headers.Prefer=prefer;
  const r=await fetch(base+'/rest/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('DB_FAILED');
  const raw=await r.text();return raw.trim()?JSON.parse(raw):null;
}
async function owner(req:Request){
  const authorization=req.headers.get('authorization')||'';
  if(!/^Bearer\s+\S+$/i.test(authorization))return null;
  const r=await fetch(base+'/auth/v1/user',{headers:{authorization,apikey:anon},signal:AbortSignal.timeout(7000)});
  if(!r.ok)return null;
  const u=await r.json();return typeof u.id==='string'&&/^[0-9a-f-]{36}$/i.test(u.id)?u.id:null;
}
async function tokenKey(){
  const raw=unb64(keyB64);
  if(raw.length!==32)throw Error('NOT_CONFIGURED');
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
const aad=(uid:string,sub:string)=>enc.encode('LubaNote/GC1/'+uid+'/'+sub);
async function seal(value:string,uid:string,sub:string){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(uid,sub)},await tokenKey(),enc.encode(value));
  return 'v1.'+b64(iv)+'.'+b64(new Uint8Array(ct));
}
async function open(cipher:string,uid:string,sub:string){
  const [v,iv,ct]=cipher.split('.');
  if(v!=='v1'||!iv||!ct)throw Error('TOKEN_INVALID');
  return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:aad(uid,sub)},await tokenKey(),unb64(ct)));
}
async function token(params:Record<string,string>){
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...params,client_id:client,client_secret:secret}),signal:AbortSignal.timeout(15000)});
  if(!r.ok){const e=await r.json().catch(()=>({}));throw Error(e.error==='invalid_grant'?'RECONNECT_REQUIRED':'GOOGLE_TOKEN_FAILED');}
  const d=await r.json();if(typeof d.access_token!=='string')throw Error('GOOGLE_TOKEN_FAILED');return d;
}
async function google(url:string,access:string){
  const r=await fetch(url,{headers:{authorization:'Bearer '+access},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error(r.status===401?'RECONNECT_REQUIRED':'GOOGLE_API_FAILED');return r.json();
}
const accountFilter=(uid:string,sub:string)=>accountTable+'?user_id=eq.'+eq(uid)+'&google_sub=eq.'+eq(sub);
async function getAccount(uid:string,sub:string){
  const rows=await db(accountFilter(uid,sub)+'&select=google_sub,email,refresh_cipher,selected_calendars,selected_tasklists,calendar_write_granted&limit=1');
  if(!rows?.length)throw Error('ACCOUNT_NOT_FOUND');return rows[0];
}
async function accessFor(uid:string,sub:string){
  const a=await getAccount(uid,sub);
  const t=await token({grant_type:'refresh_token',refresh_token:await open(a.refresh_cipher,uid,sub)});
  if(typeof t.refresh_token==='string'&&t.refresh_token){
    await db(accountFilter(uid,sub)+'&refresh_cipher=eq.'+eq(a.refresh_cipher),'PATCH',{refresh_cipher:await seal(t.refresh_token,uid,sub)});
  }
  return {a,access:t.access_token as string,scope:t.scope};
}
async function calendars(uid:string,sub:string){
  const {a,access}=await accessFor(uid,sub);
  const result=[];let next='';
  for(let page=0;page<20;page++){
    const p=new URLSearchParams({maxResults:'250',minAccessRole:'reader',showHidden:'true'});
    if(next)p.set('pageToken',next);
    const data=await google('https://www.googleapis.com/calendar/v3/users/me/calendarList?'+p,access);
    for(const c of data.items||[]) if(typeof c.id==='string'&&!c.deleted) result.push({id:c.id,name:String(c.summaryOverride||c.summary||c.id),color:c.backgroundColor||null,primary:c.primary===true,timeZone:c.timeZone||null,accessRole:c.accessRole||null,selected:a.selected_calendars.includes(c.id)});
    next=data.nextPageToken||'';if(!next)return result;
  }
  throw Error('CALENDAR_LIST_TOO_LARGE');
}
// A bounded page is returned to the caller, which must fetch every page
// before replacing its snapshot. No silent truncation or partial-success claims.
function pageToken(body:any){
  const value=body?.pageToken??'';
  if(typeof value!=='string'||value.length>8192)throw Error('BAD_REQUEST');
  return value;
}
async function tasklists(uid:string,sub:string){
  const {a,access}=await accessFor(uid,sub);
  const items=[];let next='';
  for(let i=0;i<20;i++){
    const p=new URLSearchParams({maxResults:'100'});if(next)p.set('pageToken',next);
    const data=await google('https://tasks.googleapis.com/tasks/v1/users/@me/lists?'+p,access);
    for(const l of data.items||[])if(typeof l.id==='string')items.push({id:l.id,name:String(l.title||''),selected:a.selected_tasklists.includes(l.id)});
    next=data.nextPageToken||'';if(!next)return items;
  }
  throw Error('TASKLIST_TOO_LARGE');
}
async function readTasks(uid:string,sub:string,body:any){
  const {a,access}=await accessFor(uid,sub);
  const id=body.tasklistId;
  if(typeof id!=='string'||!a.selected_tasklists.includes(id))throw Error('SOURCE_NOT_SELECTED');
  const p=new URLSearchParams({maxResults:'100',showCompleted:'true',showHidden:'true',showDeleted:'false'});
  const next=pageToken(body);if(next)p.set('pageToken',next);
  const d=await google('https://tasks.googleapis.com/tasks/v1/lists/'+eq(id)+'/tasks?'+p,access);
  const items=(d.items||[]).filter((t:any)=>typeof t.id==='string'&&!t.deleted).map((t:any)=>({
    id:t.id,title:String(t.title||''),status:t.status==='completed'?'completed':'needsAction',
    // Google Tasks API exposes a date, not the actual task reminder time.
    dueDate:typeof t.due==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(t.due)?t.due.slice(0,10):null,
    updated:t.updated||null,completed:t.completed||null,parent:t.parent||null
  }));
  return {items,nextPageToken:d.nextPageToken||null};
}
async function readEvents(uid:string,sub:string,body:any){
  const {a,access}=await accessFor(uid,sub);
  const id=body.calendarId;
  if(typeof id!=='string'||!a.selected_calendars.includes(id))throw Error('SOURCE_NOT_SELECTED');
  const min=typeof body.timeMin==='string'?Date.parse(body.timeMin):NaN,max=typeof body.timeMax==='string'?Date.parse(body.timeMax):NaN;
  if(!Number.isFinite(min)||!Number.isFinite(max)||max<=min||max-min>366*86400000)throw Error('BAD_REQUEST');
  const p=new URLSearchParams({maxResults:'250',singleEvents:'true',showDeleted:'false',orderBy:'startTime',timeMin:new Date(min).toISOString(),timeMax:new Date(max).toISOString()});
  const next=pageToken(body);if(next)p.set('pageToken',next);
  const d=await google('https://www.googleapis.com/calendar/v3/calendars/'+eq(id)+'/events?'+p,access);
  const items=(d.items||[]).filter((e:any)=>typeof e.id==='string'&&e.status!=='cancelled'&&e.eventType!=='workingLocation'&&e.start&&e.end).map((e:any)=>({
    id:e.id,title:String(e.summary||''),start:e.start,end:e.end,updated:e.updated||null,status:e.status||null,eventType:e.eventType||'default',
    declined:isDeclined(e),
    recurringEventId:e.recurringEventId||null,originalStartTime:e.originalStartTime||null,
    editable:(writableRole(d.accessRole)&&editable(e))||(d.accessRole==='owner'&&vacationEditable(e)),
    recurringDeletable:d.accessRole==='owner'&&recurringOccurrence(e),
    recurringEditable:d.accessRole==='owner'&&recurringOccurrence(e),
    reminders:e.reminders?.useDefault===true?{useDefault:true,overrides:d.defaultReminders||[]}:{useDefault:false,overrides:e.reminders?.overrides||[]}
  }));
  return {items,nextPageToken:d.nextPageToken||null,timeZone:d.timeZone||null};
}
// GC11B: Google is the only event store. Fail closed on missing consent,
 // calendar role, version, unsupported event types and DB freeze.
async function assertWriteActive(){
  if(await db('rpc/lubanote_google_write_allowed_gc11b','POST',{})!==true)throw Error('MIGRATION_FROZEN');
}
async function googleWrite(url:string,access:string,method='GET',body?:unknown,etag?:string){
  const headers:Record<string,string>={authorization:'Bearer '+access,'content-type':'application/json'};
  if(etag)headers['If-Match']=etag;
  const r=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(r.status===412||r.status===409)throw Error('EVENT_CONFLICT');
  if(r.status===404||r.status===410)throw Error('EVENT_MISSING');
  if(r.status===403)throw Error('GOOGLE_WRITE_DENIED');
  if(r.status===401)throw Error('RECONNECT_REQUIRED');
  if(!r.ok)throw Error('GOOGLE_API_FAILED');
  return r.status===204?null:await r.json();
}
async function writeAccess(uid:string,sub:string){
  const a=await getAccount(uid,sub);
  if(a.calendar_write_granted!==true)throw Error('WRITE_CONSENT_REQUIRED');
  // Require the current access-token scope, not just the saved UI indicator.
  const current=await accessFor(uid,sub);
  if(current.a.calendar_write_granted!==true)throw Error('WRITE_CONSENT_REQUIRED');
  if(!grantedScopes(current.scope).has(EVENTS_WRITE))throw Error('WRITE_CONSENT_REQUIRED');
  return current;
}
async function writeCalendar(uid:string,sub:string,body:any){
  const id=body.calendarId;
  if(!validId(id))throw Error('BAD_REQUEST');
  const {a,access}=await writeAccess(uid,sub);
  if(!a.selected_calendars.includes(id))throw Error('SOURCE_NOT_SELECTED');
  const info=await googleWrite('https://www.googleapis.com/calendar/v3/users/me/calendarList/'+eq(id),access);
  if(!writableRole(info?.accessRole)||info.deleted)throw Error('GOOGLE_WRITE_DENIED');
  return {access,owner:info.accessRole==='owner',primary:info.primary===true&&info.accessRole==='owner',url:'https://www.googleapis.com/calendar/v3/calendars/'+eq(id)+'/events'};
}
async function calendarMutation(uid:string,sub:string,body:any){
  await assertWriteActive();
  const action=body.action;
  const {access,url,primary,owner}=await writeCalendar(uid,sub,body);
  if(['getRecurringDelete','deleteRecurringEvent','getRecurringEdit','updateRecurringEvent'].includes(action)){
    if(!owner)throw Error('GOOGLE_WRITE_DENIED');
    const eventPath=(id:string)=>url+'/'+eq(id);
    const recurringAction=action==='getRecurringEdit'||action==='updateRecurringEvent'?recurringEditAction:recurringDeleteAction;
    return recurringAction(body,{
      get:(id:string)=>googleWrite(eventPath(id),access),
      // Do not expand an infinite series. Query its master and stored exceptions.
      seriesEntries:async (iCalUID:string)=>{
        const p=new URLSearchParams({iCalUID,singleEvents:'false',showDeleted:'true',showHiddenInvitations:'true',maxResults:'2500'});
        const entries=[],seen=new Set();
        for(let i=0;i<3;i++){
          const data=await googleWrite(url+'?'+p,access);
          if(!Array.isArray(data?.items))throw Error('GOOGLE_API_FAILED');
          entries.push(...data.items);
          const next=data.nextPageToken;
          if(!next)return entries;
          if(typeof next!=='string'||seen.has(next))break;
          seen.add(next);p.set('pageToken',next);
        }
        throw Error('RECURRENCE_SCOPE_UNAVAILABLE');
      },
      remove:(id:string,etag:string)=>googleWrite(eventPath(id)+'?sendUpdates=none',access,'DELETE',undefined,etag),
      patch:(id:string,payload:unknown,etag:string)=>googleWrite(eventPath(id)+'?sendUpdates=none',access,'PATCH',payload,etag),
      assertWriteActive
    });
  }
  if(action==='createOutOfOffice'){
    if(!primary)throw Error('OOO_PRIMARY_REQUIRED');
    if(!createId(body.eventId))throw Error('BAD_REQUEST');
    const payload={...vacationBody(body,true),id:body.eventId};
    await assertWriteActive();
    const e=await googleWrite(url+'?sendUpdates=none',access,'POST',payload);
    if(e?.id!==body.eventId||e?.eventType!=='outOfOffice')throw Error('GOOGLE_API_FAILED');
    return {event:publicVacation(e)};
  }
  if(action==='createRecurringEvent'){
    if(!owner)throw Error('GOOGLE_WRITE_DENIED');
    if(!createId(body.eventId))throw Error('BAD_REQUEST');
    const payload={...recurringEventBody(body),id:body.eventId};
    await assertWriteActive();
    const e=await googleWrite(url+'?sendUpdates=none',access,'POST',payload);
    if(e?.id!==body.eventId||!Array.isArray(e.recurrence)||!e.recurrence.length)throw Error('GOOGLE_API_FAILED');
    return {event:publicEvent(e)};
  }
  if(action==='createCalendarEvent'){
    if(!createId(body.eventId))throw Error('BAD_REQUEST');
    const payload={...eventBody(body),id:body.eventId};
    await assertWriteActive();
    const e=await googleWrite(url+'?sendUpdates=none',access,'POST',payload);
    if(e?.id!==body.eventId)throw Error('GOOGLE_API_FAILED');
    return {event:publicEvent(e)};
  }
  if(!validId(body.eventId))throw Error('BAD_REQUEST');
  const eventUrl=url+'/'+eq(body.eventId);
  const old=await googleWrite(eventUrl,access);
  if(old?.eventType==='outOfOffice'){
    if(!primary||!vacationEditable(old))throw Error('EVENT_READ_ONLY');
    if(action==='getCalendarEvent')return {event:publicVacation(old)};
    if(!['updateOutOfOffice','deleteOutOfOffice'].includes(action))throw Error('EVENT_READ_ONLY');
    if(typeof body.etag!=='string'||body.etag!==old.etag)throw Error('EVENT_CONFLICT');
    if(action==='deleteOutOfOffice'){
      await assertWriteActive();
      await googleWrite(eventUrl+'?sendUpdates=none',access,'DELETE',undefined,body.etag);
      return {deleted:true};
    }
    const payload=vacationBody(body,false);
    await assertWriteActive();
    const e=await googleWrite(eventUrl+'?sendUpdates=none',access,'PATCH',payload,body.etag);
    if(e?.id!==body.eventId||e?.eventType!=='outOfOffice')throw Error('GOOGLE_API_FAILED');
    return {event:publicVacation(e)};
  }
  if(['updateOutOfOffice','deleteOutOfOffice'].includes(action))throw Error('EVENT_READ_ONLY');
  if(!editable(old))throw Error('EVENT_READ_ONLY');
  if(action==='getCalendarEvent')return {event:publicEvent(old)};
  if(typeof body.etag!=='string'||body.etag!==old.etag)throw Error('EVENT_CONFLICT');
  await assertWriteActive();
  if(action==='deleteCalendarEvent'){
    await googleWrite(eventUrl+'?sendUpdates=none',access,'DELETE',undefined,body.etag);
    return {deleted:true};
  }
  // Patch only user-editable fields. Preserve all remaining Google metadata.
  const payload=eventPatch(body,old);
  const e=await googleWrite(eventUrl+'?sendUpdates=none',access,'PATCH',payload,body.etag);
  if(e?.id!==body.eventId)throw Error('GOOGLE_API_FAILED');
  return {event:publicEvent(e)};
}
// GC10A: preferences only. Read scopes remain unchanged; no notification delivery.
const prefsTable='lubanote_google_reminder_preferences', eventPrefsTable='lubanote_google_event_reminder_preferences';
function validMinutes(value:unknown):value is number {
  return typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=1440;
}
async function reminderPreferences(uid:string){
  const rows=await db(prefsTable+'?user_id=eq.'+eq(uid)+'&select=enabled,minutes_before&limit=1');
  const r=rows?.[0];
  return {enabled:r?.enabled===true,minutes:validMinutes(r?.minutes_before)?r.minutes_before:10};
}
async function saveReminderPreferences(uid:string,body:any){
  if(typeof body.enabled!=='boolean'||!validMinutes(body.minutes))throw Error('BAD_REQUEST');
  await db(prefsTable+'?on_conflict=user_id','POST',{user_id:uid,enabled:body.enabled,minutes_before:body.minutes,updated_at:new Date().toISOString()},'resolution=merge-duplicates,return=minimal');
  return reminderPreferences(uid);
}
function eventPrefsFilter(uid:string,sub:string,calendarId:string,eventId:string){
  return eventPrefsTable+'?user_id=eq.'+eq(uid)+'&google_sub=eq.'+eq(sub)+'&calendar_id=eq.'+eq(calendarId)+'&event_id=eq.'+eq(eventId);
}
async function checkedTimedEvent(uid:string,sub:string,body:any){
  const calendarId=body.calendarId,eventId=body.eventId;
  if(typeof calendarId!=='string'||!calendarId||calendarId.length>1024||typeof eventId!=='string'||!eventId||eventId.length>1024)throw Error('BAD_REQUEST');
  const {a,access}=await accessFor(uid,sub);
  if(!a.selected_calendars.includes(calendarId))throw Error('SOURCE_NOT_SELECTED');
  const e=await google('https://www.googleapis.com/calendar/v3/calendars/'+eq(calendarId)+'/events/'+eq(eventId),access);
  if(e?.id!==eventId||e.status==='cancelled'||['workingLocation','outOfOffice'].includes(e.eventType)||isDeclined(e)||typeof e.start?.dateTime!=='string')throw Error('EVENT_NOT_ELIGIBLE');
  const start=Date.parse(e.start.dateTime);
  if(!Number.isFinite(start))throw Error('EVENT_NOT_ELIGIBLE');
  return {calendarId,eventId,startAt:new Date(start).toISOString()};
}
async function readEventReminderPreference(uid:string,sub:string,body:any,save=false){
  if(save&&(!['default','off','custom'].includes(body.mode)||(body.mode==='custom'&&!validMinutes(body.minutes))))throw Error('BAD_REQUEST');
  const e=await checkedTimedEvent(uid,sub,body);
  const filter=eventPrefsFilter(uid,sub,e.calendarId,e.eventId);
  if(save){
    if(body.mode==='default')await db(filter,'DELETE');
    else await db(eventPrefsTable+'?on_conflict=user_id,google_sub,calendar_id,event_id','POST',
      {user_id:uid,google_sub:sub,calendar_id:e.calendarId,event_id:e.eventId,mode:body.mode,minutes_before:body.mode==='custom'?body.minutes:null,updated_at:new Date().toISOString()},'resolution=merge-duplicates,return=minimal');
  }
  const rows=await db(filter+'&select=mode,minutes_before&limit=1');
  const row=rows?.[0];
  return {preferences:await reminderPreferences(uid),override:{mode:row?.mode||'default',minutes:row?.mode==='custom'?row.minutes_before:null},startAt:e.startAt,...await alarmHealth(uid)};
}
function b64url(bytes: Uint8Array): string {
  let binary = ''; for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function str64(value: object) {return b64url(new TextEncoder().encode(JSON.stringify(value)));}
let cachedOAuth: {accessToken: string, until: number} | null = null;
async function oauthToken(): Promise<{token: string, projectId: string}> {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') || (() => {
    const b64 = Deno.env.get('FCM_SERVICE_ACCOUNT_BASE64');
    return b64 ? atob(b64) : '';
  })();
  if (!raw) throw new Error('FCM_NOT_CONFIGURED');
  const sa = JSON.parse(raw);
  if (typeof sa.client_email !== 'string' || typeof sa.private_key !== 'string' || typeof sa.project_id !== 'string') throw new Error('FCM_BAD_SERVICE_ACCOUNT');
  if (cachedOAuth && Date.now() < cachedOAuth.until) return {token:cachedOAuth.accessToken, projectId:sa.project_id};
  const parts = sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const der = Uint8Array.from(atob(parts), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, {name:'RSASSA-PKCS1-v1_5', hash:'SHA-256'}, false, ['sign']);
  const now = Math.floor(Date.now()/1000);
  const unsigned = `${str64({alg:'RS256',typ:'JWT'})}.${str64({iss:sa.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3500})}`;
  const signed = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const jwt = `${unsigned}.${b64url(signed)}`;
  const resp = await fetch('https://oauth2.googleapis.com/token', {method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt}), signal:AbortSignal.timeout(10000)});
  if (!resp.ok) throw new Error(`FCM_OAUTH_${resp.status}`);
  const data = await resp.json();
  if (typeof data.access_token !== 'string') throw new Error('FCM_BAD_OAUTH_RESPONSE');
  cachedOAuth = {accessToken:data.access_token, until:Date.now() + Math.max(60,Number(data.expires_in||3600)-180)*1000};
  return {token:cachedOAuth.accessToken, projectId:sa.project_id};
}
async function ownerHash(userId: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(userId)));
  return Array.from(bytes.slice(0,8), x=>x.toString(16).padStart(2,'0')).join('');
}
async function send(token: string, auth: {token: string, projectId: string}, payload: Record<string,string>, ttl: string) {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(auth.projectId)}/messages:send`, {
    method:'POST', headers:{authorization:`Bearer ${auth.token}`,'content-type':'application/json'},
    body:JSON.stringify({message:{token,data:payload,android:{priority:'HIGH',ttl}}}),
    signal:AbortSignal.timeout(10000)
  });
  if (response.ok) return {ok:true, invalid:false};
  const detail = await response.json().catch(() => ({}));
  const codes = (detail?.error?.details || []).map((x: any) => x?.errorCode).filter(Boolean);
  return {ok:false, invalid:codes.includes('UNREGISTERED') || codes.includes('INVALID_ARGUMENT') && response.status === 404};
}

const alarmWorker=createWorker({db,google,accessFor,digest:stateHash,oauthToken,send});
const alarmPilotEnabled=()=>env('GOOGLE_REMINDER_GC10B_ENABLED')==='true';
const alarmHealth=(uid:string)=>alarmWorker.health(uid,alarmPilotEnabled());
async function callback(req:Request){
  const p=new URL(req.url).searchParams, state=p.get('state')||'';
  if(!/^[A-Za-z0-9_-]{43}$/.test(state))return page(false);
  // One-time atomic consume; no owner ID from the browser is trusted.
  const rows=await db(stateTable+'?state_hash=eq.'+await stateHash(state)+'&expires_at=gt.'+eq(new Date().toISOString()),'DELETE',undefined,'return=representation');
  if(rows?.length!==1||p.has('error')||!p.get('code'))return page(false);
  const s=rows[0];
  const upgrade=typeof s.requested_account_sub==='string' && s.requested_account_sub.length>0;
  let previous:any=null;
  if(upgrade){
    previous=await getAccount(s.user_id,s.requested_account_sub);
    if(await stateHash(previous.refresh_cipher)!==s.requested_refresh_hash)return page(false);
  }
  const t=await token({grant_type:'authorization_code',code:p.get('code')!,redirect_uri:redirect,code_verifier:s.verifier});
  if(typeof t.refresh_token!=='string'||!t.refresh_token)return page(false);
  const granted=grantedScopes(t.scope);
  if(!validGrant(granted,upgrade))return page(false);
  const g=await google('https://openidconnect.googleapis.com/v1/userinfo',t.access_token);
  if(typeof g.sub!=='string'||!g.sub||typeof g.email!=='string'||g.email_verified!==true)return page(false);
  if(upgrade&&!sameUpgradeAccount(s.requested_account_sub,g.sub))return page(false);
  // Only install a durable new grant after it is confirmed. An omitted scope
  // on refresh means unchanged; an explicit reduced scope is rejected.
  let refresh=t.refresh_token;
  if(upgrade){
    const checked=await token({grant_type:'refresh_token',refresh_token:refresh});
    if(checked.scope!==undefined&&!validGrant(grantedScopes(checked.scope),true))return page(false);
    if(typeof checked.refresh_token==='string'&&checked.refresh_token)refresh=checked.refresh_token;
  }
  const change={email:g.email,refresh_cipher:await seal(refresh,s.user_id,g.sub),calendar_write_granted:upgrade,updated_at:new Date().toISOString()};
  if(upgrade){
    // No upsert: a disconnected account must not be resurrected by an old grant.
    // Compare the old cipher to avoid overwriting a concurrent reconnection.
    const updated=await db(accountFilter(s.user_id,g.sub)+'&refresh_cipher=eq.'+eq(previous.refresh_cipher),'PATCH',change,'return=representation');
    if(updated?.length!==1)return page(false);
  }else{
    // Preserve selected sources on normal reconnection. Read-only connection
    // intentionally clears the UI write flag, even if Google retains consent.
    await db(accountTable+'?on_conflict=user_id,google_sub','POST',{user_id:s.user_id,google_sub:g.sub,...change},'resolution=merge-duplicates,return=minimal');
  }
  return page(true);
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors(req)});
  const configured=base&&anon&&service&&client&&secret&&redirect.startsWith('https://')&&keyB64;
  if(req.method==='GET'){
    if(!configured)return page(false);
    try{return await callback(req);}catch{return page(false);}
  }
  if(req.method!=='POST')return json(req,405,{ok:false,error:'METHOD_NOT_ALLOWED'});
  if(!configured)return json(req,503,{ok:false,error:'NOT_CONFIGURED'});
  try{
    const raw=await req.text();if(raw.length>64000)return json(req,413,{ok:false,error:'PAYLOAD_TOO_LARGE'});
    let body;try{body=JSON.parse(raw);}catch{return json(req,400,{ok:false,error:'BAD_REQUEST'});}
    // Worker cannot be invoked using a normal user's JWT or anon key.
    if(body?.action==='gc10bTick'){
      if(!service||req.headers.get('authorization')!=='Bearer '+service)return json(req,403,{ok:false,error:'FORBIDDEN'});
      if(!alarmPilotEnabled())return json(req,409,{ok:false,error:'PILOT_DISABLED'});
      const result=await alarmWorker.tick(random());
      return json(req,result.ok?200:503,result);
    }
    const uid=await owner(req);if(!uid)return json(req,401,{ok:false,error:'AUTH_REQUIRED'});
    if(body?.action==='start'||body?.action==='startCalendarWrite'){
      const upgrade=body.action==='startCalendarWrite';
      let expectedSub:string|null=null, expectedHash:string|null=null, hint='';
      if(upgrade){
        const sub=body.accountId;
        if(typeof sub!=='string'||!sub||sub.length>255)return json(req,400,{ok:false,error:'BAD_ACCOUNT'});
        const a=await getAccount(uid,sub);
        expectedSub=sub;expectedHash=await stateHash(a.refresh_cipher);hint=a.email;
      }
      await tokenKey();const state=random(),verifier=random();
      await db(stateTable+'?on_conflict=user_id','POST',{user_id:uid,state_hash:await stateHash(state),verifier,expires_at:new Date(Date.now()+10*60000).toISOString(),requested_account_sub:expectedSub,requested_refresh_hash:expectedHash},'resolution=merge-duplicates,return=minimal');
      const p=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',scope:requestedScopes(upgrade).join(' '),access_type:'offline',prompt:'consent select_account',state,code_challenge:b64(await hash(verifier)),code_challenge_method:'S256'});
      if(upgrade){p.set('include_granted_scopes','true');if(hint)p.set('login_hint',hint);}
      return json(req,200,{ok:true,url:'https://accounts.google.com/o/oauth2/v2/auth?'+p});
    }
    if(body?.action==='accounts'){
      const accounts=await db(accountTable+'?user_id=eq.'+eq(uid)+'&select=google_sub,email,selected_calendars,selected_tasklists,updated_at,calendar_write_granted&order=email.asc');
      return json(req,200,{ok:true,accounts,calendarWriteConsentAvailable:true,calendarEventWriteAvailable:true,calendarRecurringWriteAvailable:true});
    }
    if(body?.action==='registerGoogleAlarmDevice')return json(req,200,{ok:true,...await alarmWorker.register(uid,body)});
    if(body?.action==='reminderPreferences')return json(req,200,{ok:true,preferences:await reminderPreferences(uid),...await alarmHealth(uid)});
    if(body?.action==='saveReminderPreferences')return json(req,200,{ok:true,preferences:await saveReminderPreferences(uid,body),...await alarmHealth(uid)});
    const sub=body?.accountId;
    if(typeof sub!=='string'||!sub||sub.length>255)return json(req,400,{ok:false,error:'BAD_ACCOUNT'});
    if(['getCalendarEvent','createCalendarEvent','updateCalendarEvent','deleteCalendarEvent','createOutOfOffice','updateOutOfOffice','deleteOutOfOffice','getRecurringDelete','deleteRecurringEvent','createRecurringEvent','getRecurringEdit','updateRecurringEvent'].includes(body.action))return json(req,200,{ok:true,...await calendarMutation(uid,sub,body)});
    if(body.action==='eventReminderPreference')return json(req,200,{ok:true,...await readEventReminderPreference(uid,sub,body)});
    if(body.action==='saveEventReminderPreference')return json(req,200,{ok:true,...await readEventReminderPreference(uid,sub,body,true)});
    if(body.action==='calendars')return json(req,200,{ok:true,calendars:await calendars(uid,sub)});
    if(body.action==='tasklists')return json(req,200,{ok:true,tasklists:await tasklists(uid,sub)});
    if(body.action==='tasks')return json(req,200,{ok:true,...await readTasks(uid,sub,body)});
    if(body.action==='events')return json(req,200,{ok:true,...await readEvents(uid,sub,body)});
    if(body.action==='selectTasklists'){
      if(!Array.isArray(body.ids)||body.ids.length>250||!body.ids.every((id:unknown)=>typeof id==='string'&&id.length>0&&id.length<=1024))return json(req,400,{ok:false,error:'BAD_TASKLISTS'});
      const available=new Set((await tasklists(uid,sub)).map(t=>t.id));
      const ids=[...new Set<string>(body.ids)];if(ids.some(id=>!available.has(id)))return json(req,400,{ok:false,error:'BAD_TASKLISTS'});
      const updated=await db(accountFilter(uid,sub),'PATCH',{selected_tasklists:ids,updated_at:new Date().toISOString()},'return=representation');
      if(!updated?.length)throw Error('ACCOUNT_NOT_FOUND');
      return json(req,200,{ok:true,selected:ids});
    }
    if(body.action==='select'){
      if(!Array.isArray(body.ids)||body.ids.length>250||!body.ids.every((id:unknown)=>typeof id==='string'&&id.length>0&&id.length<=1024))return json(req,400,{ok:false,error:'BAD_CALENDARS'});
      const available=new Set((await calendars(uid,sub)).map(c=>c.id));
      const ids=[...new Set<string>(body.ids)];if(ids.some(id=>!available.has(id)))return json(req,400,{ok:false,error:'BAD_CALENDARS'});
      const updated=await db(accountFilter(uid,sub),'PATCH',{selected_calendars:ids,updated_at:new Date().toISOString()},'return=representation');
      if(!updated?.length)throw Error('ACCOUNT_NOT_FOUND');
      return json(req,200,{ok:true,selected:ids});
    }
    if(body.action==='disconnect'){
      await db(accountFilter(uid,sub),'DELETE');return json(req,200,{ok:true});
    }
    return json(req,400,{ok:false,error:'UNKNOWN_ACTION'});
  }catch(e){
    const code=e instanceof Error?e.message:'FAILED';
    const safe=['NOT_CONFIGURED','ACCOUNT_NOT_FOUND','RECONNECT_REQUIRED','GOOGLE_API_FAILED','GOOGLE_TOKEN_FAILED','CALENDAR_LIST_TOO_LARGE','TASKLIST_TOO_LARGE','SOURCE_NOT_SELECTED','BAD_REQUEST','DB_FAILED','TOKEN_INVALID','EVENT_NOT_ELIGIBLE','DEVICE_NOT_REGISTERED','MIGRATION_FROZEN','WRITE_CONSENT_REQUIRED','GOOGLE_WRITE_DENIED','EVENT_CONFLICT','EVENT_MISSING','EVENT_READ_ONLY','EVENT_TYPE_CHANGE','OOO_PRIMARY_REQUIRED','RECURRENCE_SCOPE_UNAVAILABLE','BAD_RECURRENCE','RECURRENCE_WEEKDAY_START'];
    return json(req,code==='ACCOUNT_NOT_FOUND'||code==='EVENT_MISSING'?404:['SOURCE_NOT_SELECTED','WRITE_CONSENT_REQUIRED','GOOGLE_WRITE_DENIED','EVENT_READ_ONLY'].includes(code)?403:['EVENT_CONFLICT','MIGRATION_FROZEN'].includes(code)?409:code==='BAD_REQUEST'||code==='EVENT_NOT_ELIGIBLE'||code==='EVENT_TYPE_CHANGE'||code==='OOO_PRIMARY_REQUIRED'||['RECURRENCE_SCOPE_UNAVAILABLE','BAD_RECURRENCE','RECURRENCE_WEEKDAY_START'].includes(code)?400:503,{ok:false,error:safe.includes(code)?code:'CALENDAR_SERVICE_FAILED'});
  }
});
