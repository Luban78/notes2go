/* GC10B – bounded, complete Google alarm projection. No ordinary note writes.
 * A snapshot is only published after every selected calendar page succeeds.
 * All dates use absolute milliseconds; the device converts to local display.
 */
const MIN=60000, DAY=1440*MIN;
export const DEVICE_TABLE='lubanote_google_alarm_devices_gc10b';
export const HEALTH_TABLE='lubanote_google_alarm_state_gc10b';
const PREF_TABLE='lubanote_google_reminder_preferences';
const OVERRIDE_TABLE='lubanote_google_event_reminder_preferences';
const ACCOUNT_TABLE='lubanote_google_calendar_accounts';
const LEASE_TABLE='lubanote_google_alarm_lease_gc10b';
const enc=new TextEncoder();
const eq=encodeURIComponent;
const validMinutes=n=>Number.isInteger(n)&&n>=1&&n<=1440;
const tuple=(...a)=>JSON.stringify(a);
// The attendee for this calendar copy is the only relevant RSVP; other
// guests declining must never silence the user's own reminder.
export function isDeclined(e){
  return Array.isArray(e?.attendees)&&e.attendees.some(a=>a?.self===true&&a.responseStatus==='declined');
}
export async function buildProjection({enabled,minutes,events,overrides,now,digest}){
  if(!enabled)return [];
  if(!validMinutes(minutes)||!Number.isSafeInteger(now))throw Error('BAD_PREFERENCE');
  const overrideMap=new Map(overrides.map(r=>[tuple(r.google_sub,r.calendar_id,r.event_id),r]));
  const groups=new Map();
  for(const entry of events){
    const e=entry.event;
    if(!e||typeof e.id!=='string'||e.status==='cancelled'||['workingLocation','outOfOffice'].includes(e.eventType)||
       typeof e.start?.dateTime!=='string'||isDeclined(e))continue;
    const start=Date.parse(e.start.dateTime);
    if(!Number.isSafeInteger(start)||start<=now||start>now+DAY+90*MIN)continue;
    const source=tuple(entry.accountId,entry.calendarId,e.id);
    // Copies of the same invitation share iCalUID; recurring occurrences need
    // originalStartTime so moving an occurrence does not create another ID.
    const original=e.recurringEventId?(e.originalStartTime?.dateTime||e.start.dateTime):'';
    const originalMs=original?Date.parse(original):null;
    const identity=typeof e.iCalUID==='string'&&e.iCalUID
      ?tuple('ical',e.iCalUID,original?(Number.isFinite(originalMs)?originalMs:original):'')
      :tuple('source',source);
    const group=groups.get(identity)||{identity,candidates:[],overrides:[]};
    group.candidates.push({e,start,source});
    const o=overrideMap.get(source);if(o)group.overrides.push(o);
    groups.set(identity,group);
  }
  const rows=[];
  for(const g of groups.values()){
    // An explicit off on any selected copy suppresses the same invitation.
    if(g.overrides.some(o=>o.mode==='off'))continue;
    const custom=g.overrides.filter(o=>o.mode==='custom').map(o=>o.minutes_before);
    if(custom.some(n=>!validMinutes(n)))throw Error('BAD_PREFERENCE');
    const lead=custom.length?Math.max(...custom):minutes;
    g.candidates.sort((a,b)=>(Date.parse(b.e.updated||'')||0)-(Date.parse(a.e.updated||'')||0)||a.source.localeCompare(b.source));
    const {e,start}=g.candidates[0],at=start-lead*MIN;
    if(at>now+90*MIN)continue;
    // Keep an already-due occurrence until its start, so a later identical
    // snapshot cannot cancel/recreate a delivered alert. The native route
    // permits at most ten minutes of catch-up for a newly seen occurrence.
    const id='gc10b:'+(await digest(g.identity)).slice(0,40);
    const title=String(e.summary||'Google Kalendář').replace(/\s+/g,' ').trim().slice(0,96).replace(/[\uD800-\uDBFF]$/,'');
    rows.push([id,start,at,title]);
  }
  rows.sort((a,b)=>a[2]-b[2]||a[0].localeCompare(b[0]));
  if(rows.length>80||new Set(rows.map(r=>r[0])).size!==rows.length)throw Error('PROJECTION_LIMIT');
  return rows;
}
export function splitSnapshot(rows){
  const parts=[];let current=[];
  for(const row of rows){
    const candidate=[...current,row];
    if(enc.encode(JSON.stringify(candidate)).length>2700){
      if(!current.length)throw Error('PROJECTION_LIMIT');
      parts.push(JSON.stringify(current));current=[row];
      if(enc.encode(JSON.stringify(current)).length>2700)throw Error('PROJECTION_LIMIT');
    }else current=candidate;
  }
  parts.push(JSON.stringify(current));
  if(parts.length>12)throw Error('PROJECTION_LIMIT');
  return parts;
}
const userFilter=(table,uid)=>table+'?user_id=eq.'+eq(uid);
const assertLimit=(rows,limit)=>{if(!Array.isArray(rows)||rows.length>limit)throw Error('PROJECTION_LIMIT');return rows;};
export function createWorker({db,google,accessFor,digest,oauthToken,send,clock=Date.now}){
  const iso=()=>new Date(clock()).toISOString();
  async function register(uid,body){
    const {deviceId,token}=body;
    if(typeof deviceId!=='string'||! /^[\w:-]{8,128}$/.test(deviceId)||
       typeof token!=='string'||token.length<30||token.length>4096)throw Error('BAD_REQUEST');
    const r=await db(userFilter('lubanote_fcm_tokens',uid)+'&device_id=eq.'+eq(deviceId)+'&select=token&limit=1');
    if(r?.length!==1||r[0].token!==token)throw Error('DEVICE_NOT_REGISTERED');
    await db(DEVICE_TABLE+'?on_conflict=user_id,device_id','POST',{user_id:uid,device_id:deviceId,token_hash:await digest(token),updated_at:iso()},'resolution=merge-duplicates,return=minimal');
    return {registered:true};
  }
  async function config(uid){
    const p=(await db(userFilter(PREF_TABLE,uid)+'&select=enabled,minutes_before,updated_at&limit=1'))?.[0];
    const pref={enabled:p?.enabled===true,minutes:p?.minutes_before??10,updated:p?.updated_at??null};
    if(!pref.enabled)return {pref,accounts:[],overrides:[]};
    const accounts=assertLimit(await db(userFilter(ACCOUNT_TABLE,uid)+'&select=google_sub,selected_calendars&order=google_sub.asc&limit=21'),20);
    const count=accounts.reduce((n,a)=>n+(Array.isArray(a.selected_calendars)?a.selected_calendars.length:0),0);
    if(count>12)throw Error('SOURCE_LIMIT');
    const overrides=assertLimit(await db(userFilter(OVERRIDE_TABLE,uid)+'&select=google_sub,calendar_id,event_id,mode,minutes_before&order=google_sub.asc,calendar_id.asc,event_id.asc&limit=501'),500);
    return {pref,accounts,overrides};
  }
  async function devices(uid){
    const capabilities=assertLimit(await db(userFilter(DEVICE_TABLE,uid)+'&select=device_id,token_hash&limit=21'),20);
    const rows=assertLimit(await db(userFilter('lubanote_fcm_tokens',uid)+'&select=device_id,token&limit=21'),20);
    const map=new Map(capabilities.map(c=>[c.device_id,c.token_hash]));
    const out=[];
    for(const d of rows){
      const fingerprint=await digest(d.token);
      if(map.get(d.device_id)===fingerprint)out.push({...d,fingerprint});
    }
    return out.sort((a,b)=>a.device_id.localeCompare(b.device_id));
  }
  async function readAll(uid,cfg,now,deadline){
    const jobs=[];
    for(const a of cfg.accounts){
      if(!a.selected_calendars?.length)continue;
      if(clock()>deadline)throw Error('SCAN_TIMEOUT');
      const grant=await accessFor(uid,a.google_sub);
      if(JSON.stringify(grant.a.selected_calendars)!==JSON.stringify(a.selected_calendars))throw Error('CONFIG_CHANGED');
      for(const calendarId of a.selected_calendars)jobs.push({accountId:a.google_sub,calendarId,access:grant.access});
    }
    let cursor=0;const out=[];
    async function read(){
      while(cursor<jobs.length){
        const j=jobs[cursor++];let next='';const seen=new Set();
        for(let i=0;i<20;i++){
          if(clock()>deadline)throw Error('SCAN_TIMEOUT');
          const q=new URLSearchParams({maxResults:'250',singleEvents:'true',showDeleted:'false',orderBy:'startTime',timeMin:new Date(now).toISOString(),timeMax:new Date(now+DAY+90*MIN).toISOString()});
          if(next)q.set('pageToken',next);
          const data=await google('https://www.googleapis.com/calendar/v3/calendars/'+eq(j.calendarId)+'/events?'+q,j.access);
          if(!Array.isArray(data?.items))throw Error('INVALID_PAGE');
          for(const event of data.items)out.push({accountId:j.accountId,calendarId:j.calendarId,event});
          if(out.length>4000)throw Error('PROJECTION_LIMIT');
          next=data.nextPageToken||'';
          if(!next)break;
          if(typeof next!=='string'||seen.has(next)||i===19)throw Error('INVALID_PAGE');
          seen.add(next);
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(3,jobs.length)},()=>read()));
    return out;
  }
  async function state(uid,fields){
    await db(HEALTH_TABLE+'?on_conflict=user_id','POST',{user_id:uid,...fields},'resolution=merge-duplicates,return=minimal');
  }
  async function sync(uid,deadline){
    const now=clock();
    const ds=await devices(uid);
    if(!ds.length){await state(uid,{last_scan_at:iso(),last_error:'NO_DEVICE',device_count:0,alarm_count:0});return 'NO_DEVICE';}
    const cfg=await config(uid);
    const events=cfg.pref.enabled?await readAll(uid,cfg,now,deadline):[];
    const rows=await buildProjection({enabled:cfg.pref.enabled,minutes:cfg.pref.minutes,events,overrides:cfg.overrides,now,digest});
    const parts=splitSnapshot(rows);
    // Recheck preferences, selection and device token ownership AFTER Google
    // fetches; don't send an already obsolete projection on a settings race.
    if(JSON.stringify(await config(uid))!==JSON.stringify(cfg))throw Error('CONFIG_CHANGED');
    if(JSON.stringify((await devices(uid)).map(d=>d.fingerprint))!==JSON.stringify(ds.map(d=>d.fingerprint)))throw Error('CONFIG_CHANGED');
    if(clock()>deadline)throw Error('SCAN_TIMEOUT');
    const fingerprint=await digest(JSON.stringify([rows,ds.map(d=>[d.device_id,d.fingerprint])]));
    const previous=(await db(userFilter(HEALTH_TABLE,uid)+'&select=snapshot_hash,last_sent_at&limit=1'))?.[0];
    const resend=!previous||previous.snapshot_hash!==fingerprint||clock()-(Date.parse(previous.last_sent_at)||0)>=5*MIN;
    if(resend){
      const auth=await oauthToken(),owner=(await digest(uid)).slice(0,16),revision=String(clock());
      const jobs=[];
      for(const d of ds)for(let part=0;part<parts.length;part++)jobs.push({d,part});
      let index=0,failed=0;
      async function push(){
        while(index<jobs.length){
          const {d,part}=jobs[index++];
          if(clock()>deadline)throw Error('SCAN_TIMEOUT');
          // Revalidate this exact device immediately before sending. A token
          // re-registered by another account must not receive the old projection.
          const current=await db(userFilter('lubanote_fcm_tokens',uid)+'&device_id=eq.'+eq(d.device_id)+'&select=token&limit=1');
          if(current?.length!==1||current[0].token!==d.token){failed++;continue;}
          const result=await send(d.token,auth,{kind:'lubanote_google_alarm_gc10b',v:'1',owner,revision,part:String(part),total:String(parts.length),rows:parts[part]},'300s');
          if(!result.ok){
            failed++;
            if(result.invalid)await db(userFilter(DEVICE_TABLE,uid)+'&device_id=eq.'+eq(d.device_id)+'&token_hash=eq.'+eq(d.fingerprint),'DELETE');
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(4,jobs.length)},()=>push()));
      if(failed)throw Error('FCM_SEND_FAILED');
      await state(uid,{snapshot_hash:fingerprint,last_sent_at:iso(),last_scan_at:iso(),last_error:null,device_count:ds.length,alarm_count:rows.length});
    }else await state(uid,{last_scan_at:iso(),last_error:null,device_count:ds.length,alarm_count:rows.length});
    return 'OK';
  }
  const knownErrors=new Set(['NO_DEVICE','SCAN_TIMEOUT','CONFIG_CHANGED','SOURCE_LIMIT','PROJECTION_LIMIT','RECONNECT_REQUIRED','GOOGLE_API_FAILED','GOOGLE_TOKEN_FAILED','DB_FAILED','INVALID_PAGE','BAD_PREFERENCE','FCM_SEND_FAILED']);
  async function tick(leaseId){
    if(await db('rpc/lubanote_google_alarm_claim_gc10b','POST',{p_lease_id:leaseId})!==true)return {ok:true,busy:true};
    const deadline=clock()+45000;let scanned=0,failed=0;
    try{
      // Include disabled preferences, so disabling explicitly publishes an
      // empty authoritative snapshot. Never silently truncate a user list.
      const users=assertLimit(await db(PREF_TABLE+'?select=user_id&order=updated_at.asc&limit=11'),10);
      // Oldest scan first. One slow account may not starve the rest.
      const health=assertLimit(await db(HEALTH_TABLE+'?select=user_id,last_scan_at&limit=101'),100);
      const scannedAt=new Map(health.map(x=>[x.user_id,Date.parse(x.last_scan_at)||0]));
      users.sort((a,b)=>(scannedAt.get(a.user_id)||0)-(scannedAt.get(b.user_id)||0));
      for(const u of users){
        if(clock()>deadline)break;
        try{const result=await sync(u.user_id,deadline);if(result!=='OK')failed++;}
        catch(e){
          failed++;
          const code=knownErrors.has(e?.message)?e.message:'SCAN_FAILED';
          await state(u.user_id,{last_scan_at:iso(),last_error:code});
        }
        scanned++;
      }
      return {ok:failed===0&&scanned===users.length,scanned,failed,remaining:users.length-scanned};
    }finally{
      await db(LEASE_TABLE+'?singleton=eq.true&lease_id=eq.'+eq(leaseId),'DELETE');
    }
  }
  async function health(uid,enabled){
    if(!enabled)return {deliveryActive:false,deliveryStatus:'SERVER_DISABLED',lastScanAt:null,deviceCount:0};
    const r=(await db(userFilter(HEALTH_TABLE,uid)+'&select=last_scan_at,last_error,device_count&limit=1'))?.[0];
    const recent=!!r?.last_scan_at&&clock()-Date.parse(r.last_scan_at)<3*MIN;
    return {deliveryActive:true,deliveryStatus:recent?(r.last_error||'READY'):'NOT_SYNCED',lastScanAt:r?.last_scan_at||null,deviceCount:r?.device_count||0};
  }
  return {register,tick,health};
}
