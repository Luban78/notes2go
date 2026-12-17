// GC11B: simple event write allowlist. Recurrence uses dedicated actions.
export function writableRole(role){return role==='owner'||role==='writer';}
export function editable(e){
  return !!e && e.status!=='cancelled' && (e.eventType||'default')==='default' &&
    e.organizer?.self===true && !e.locked && !e.recurringEventId &&
    !e.recurrence?.length && !e.attendees?.length && !e.attendeesOmitted &&
    !e.conferenceData && !e.hangoutLink && !e.attachments?.length &&
    typeof e.etag==='string' && e.etag.length>0;
}
export function validId(id){return typeof id==='string'&&id.length>0&&id.length<=1024&&id!=='.'&&id!=='..'&&!/[\u0000-\u001f]/.test(id);}
export function createId(id){return typeof id==='string'&&/^ln[0-9a-f]{32}$/.test(id);}
function day(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s<'1900-01-01'||s>'2200-12-31')return false;
  const n=Date.parse(s+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s;
}
function instant(s){
  if(typeof s!=='string'||! /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s)||!day(s.slice(0,10)))return false;
  const n=Date.parse(s);return Number.isFinite(n)&&new Date(n).toISOString()===s.replace(/Z$/,s.includes('.')?'Z':'.000Z');
}
export function eventBody(body){
  if(typeof body?.title!=='string'||!body.title.trim()||body.title.length>500||
     typeof body.description!=='string'||body.description.length>10000||typeof body.allDay!=='boolean')throw Error('BAD_REQUEST');
  const payload={summary:body.title.trim(),description:body.description};
  if(body.allDay){
    if(!day(body.start)||!day(body.end)||body.end<=body.start)throw Error('BAD_REQUEST');
    return {...payload,start:{date:body.start},end:{date:body.end}};
  }
  if(!instant(body.start)||!instant(body.end)||Date.parse(body.end)<=Date.parse(body.start))throw Error('BAD_REQUEST');
  return {...payload,start:{dateTime:body.start},end:{dateTime:body.end}};
}
// PATCH merges nested objects. Explicitly clear the opposite representation
// on conversion; other event fields are still not part of the write allowlist.
export function eventPatch(body,old){
  const payload=eventBody(body);
  if((typeof old.start?.date==='string')===body.allDay)return payload;
  if(body.allDay){
    payload.start={...payload.start,dateTime:null,timeZone:null};
    payload.end={...payload.end,dateTime:null,timeZone:null};
  }else{
    payload.start={...payload.start,date:null,timeZone:null};
    payload.end={...payload.end,date:null,timeZone:null};
  }
  return payload;
}
// GC11C: separate allowlist for app-created out-of-office events. Google
// deliberately uses an unknown organizer for this event type.
export function vacationEditable(e){
  return !!e&&e.eventType==='outOfOffice'&&createId(e.id)&&e.status!=='cancelled'&&
    !e.locked&&!e.recurringEventId&&!e.recurrence?.length&&!e.attendees?.length&&!e.attendeesOmitted&&
    !e.conferenceData&&!e.hangoutLink&&!e.attachments?.length&&typeof e.etag==='string'&&e.etag.length>0&&
    typeof e.start?.dateTime==='string'&&typeof e.end?.dateTime==='string';
}
export function vacationBody(body,creating){
  const modes=['declineNone','declineOnlyNewConflictingInvitations','declineAllConflictingInvitations'];
  if(body?.allDay!==false||!modes.includes(body.declineMode)||typeof body.declineMessage!=='string'||
    body.declineMessage.length>1000||(body.declineMode!=='declineNone'&&body.confirmDecline!==true))throw Error('BAD_REQUEST');
  const payload=eventBody(body);
  return {...payload,...(creating?{eventType:'outOfOffice'}:{}),transparency:'opaque',
    outOfOfficeProperties:{autoDeclineMode:body.declineMode,declineMessage:body.declineMessage}};
}
export function publicVacation(e){return {...publicEvent(e),eventType:'outOfOffice',editable:vacationEditable(e),
  declineMode:e.outOfOfficeProperties?.autoDeclineMode||'declineNone',
  declineMessage:String(e.outOfOfficeProperties?.declineMessage||'')};}
export function publicEvent(e){return {id:e.id,title:String(e.summary||''),description:String(e.description||''),start:e.start,end:e.end,etag:e.etag,editable:editable(e)};}


// GC11E/F: dedicated operations for personal recurrence. Guest invitations,
// shared writer calendars and special event types stay protected.
function personalRecurrence(e){
  return !!e&&validId(e.id)&&e.status!=='cancelled'&&(e.eventType||'default')==='default'&&
    e.organizer?.self===true&&!e.locked&&!e.attendeesOmitted&&
    (e.attendees==null||(Array.isArray(e.attendees)&&e.attendees.every(a=>a?.self===true&&a.organizer===true&&!a.resource)))&&
    !e.conferenceData&&!e.hangoutLink&&!e.attachments?.length&&typeof e.etag==='string'&&e.etag.length>0;
}
function recurrenceTime(t){
  if(typeof t?.date==='string'&&day(t.date)&&!t.dateTime)return {kind:'date',ms:Date.parse(t.date+'T00:00:00Z')};
  if(typeof t?.dateTime==='string'&&/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(t.dateTime)&&!t.date){
    const ms=Date.parse(t.dateTime);if(Number.isFinite(ms))return {kind:'time',ms};
  }
  return null;
}
export function recurringOccurrence(e){
  return personalRecurrence(e)&&validId(e.recurringEventId)&&e.recurringEventId!==e.id&&
    !e.recurrence?.length&&!!recurrenceTime(e.originalStartTime)&&!!recurrenceTime(e.start);
}
export function recurringMaster(master,instance){
  return recurringOccurrence(instance)&&personalRecurrence(master)&&master.id===instance.recurringEventId&&
    !master.recurringEventId&&Array.isArray(master.recurrence)&&master.recurrence.length>0&&
    !!recurrenceTime(master.start)&&typeof master.iCalUID==='string'&&!!master.iCalUID&&master.iCalUID===instance.iCalUID;
}
// For an ordinary RRULE the end is inclusive; trim immediately BEFORE the
// selected original occurrence. Never guess a rewrite of COUNT, RDATE,
// multiple RRULEs, floating times or moved instances. Those can still use
// "this occurrence" or "all" when eligible.
export function recurringTailPlan(master,instance){
  if(!recurringMaster(master,instance))return null;
  const first=recurrenceTime(master.start),original=recurrenceTime(instance.originalStartTime),actual=recurrenceTime(instance.start);
  if(first.kind!==original.kind||actual.kind!==original.kind||actual.ms!==original.ms||original.ms<first.ms)return null;
  if(master.recurrence.length!==1||typeof master.recurrence[0]!=='string'||!/^RRULE:[A-Z0-9=;,+-]+$/.test(master.recurrence[0]))return null;
  const parts=master.recurrence[0].slice(6).split(';');
  const keys=new Set();
  for(const part of parts){
    const [key,value,...extra]=part.split('=');
    if(!value||extra.length||keys.has(key)||!['FREQ','INTERVAL','BYDAY','BYMONTHDAY','BYMONTH','BYSETPOS','WKST','UNTIL','BYYEARDAY','BYWEEKNO','BYHOUR','BYMINUTE','BYSECOND'].includes(key))return null;
    keys.add(key);
  }
  if(!keys.has('FREQ'))return null;
  if(original.ms===first.ms)return {method:'DELETE'};
  if(original.kind==='time'&&original.ms-first.ms<1000)return null;
  const cut=new Date(original.ms-(original.kind==='date'?86400000:1000)).toISOString();
  const until=original.kind==='date'?cut.slice(0,10).replace(/-/g,''):cut.slice(0,19).replace(/[-:]/g,'')+'Z';
  const previous=parts.find(p=>p.startsWith('UNTIL='))?.slice(6);
  if(previous&&(previous.length!==until.length||!/^\d{8}(?:T\d{6}Z)?$/.test(previous)||previous<until))return null;
  return {method:'PATCH',payload:{recurrence:['RRULE:'+parts.filter(p=>!p.startsWith('UNTIL=')).concat('UNTIL='+until).join(';')]}};
}
// Listing non-expanded by iCalUID includes the master and exceptions without
// enumerating the infinite series. Reject incomplete or unsafe bulk changes.
export function recurringBulkSafe(master,entries){
  if(!Array.isArray(entries)||!entries.some(e=>e?.id===master.id&&e.etag===master.etag))return false;
  return entries.every(e=>e&&typeof e.id==='string'&&(e.recurringEventId!==master.id||e.status==='cancelled'||
    (recurringOccurrence(e)&&e.iCalUID===master.iCalUID)));
}
function safeTail(master,instance,entries){
  if(!recurringBulkSafe(master,entries))return null;
  const plan=recurringTailPlan(master,instance);
  if(!plan)return null;
  // Do not rewrite a series if a moved exception crosses the boundary.
  const boundary=recurrenceTime(instance.originalStartTime);
  for(const e of entries){
    if(e?.recurringEventId!==master.id||e.status==='cancelled')continue;
    const a=recurrenceTime(e.originalStartTime),b=recurrenceTime(e.start);
    if(!a||!b||a.kind!==boundary.kind||b.kind!==boundary.kind||(a.ms<boundary.ms)!==(b.ms<boundary.ms))return null;
  }
  return plan;
}
// Dependency-injected for tests; all write targets are derived from fresh
// Google reads, never from a client-supplied parent ID or RRULE.
export async function recurringDeleteAction(body,{get,seriesEntries,remove,patch,assertWriteActive}){
  if(!validId(body.eventId))throw Error('BAD_REQUEST');
  const preview=body.action==='getRecurringDelete';
  if(!preview&&(body.action!=='deleteRecurringEvent'||body.confirmDelete!==true||!['this','following','all'].includes(body.scope)))throw Error('BAD_REQUEST');
  const instance=await get(body.eventId);
  if(instance?.id!==body.eventId||!recurringOccurrence(instance))throw Error('EVENT_READ_ONLY');
  const master=await get(instance.recurringEventId);
  if(!recurringMaster(master,instance))throw Error('EVENT_READ_ONLY');
  if(!preview&&(body.etag!==instance.etag||body.seriesEtag!==master.etag))throw Error('EVENT_CONFLICT');
  let entries=null,bulk=false,tail=null;
  if(preview||body.scope!=='this'){
    // A failed bulk inspection does not disable a safe single-occurrence
    // operation; do not claim that broader choices are available.
    try{
      entries=await seriesEntries(master.iCalUID);
      bulk=recurringBulkSafe(master,entries);tail=bulk?safeTail(master,instance,entries):null;
    }catch(e){if(!preview)throw e;}
  }
  if(preview)return {event:{id:instance.id,title:String(instance.summary||''),start:instance.start,originalStartTime:instance.originalStartTime,etag:instance.etag},
    seriesEtag:master.etag,scopes:['this',...(tail?['following']:[]),...(bulk?['all']:[])]};
  if(body.scope==='all'&&!bulk||body.scope==='following'&&!tail)throw Error('RECURRENCE_SCOPE_UNAVAILABLE');
  await assertWriteActive();
  if(body.scope==='this')await remove(instance.id,instance.etag);
  else if(body.scope==='all'||tail.method==='DELETE')await remove(master.id,master.etag);
  else {
    const updated=await patch(master.id,tail.payload,master.etag);
    const cutoff=tail.payload.recurrence[0].split(';').at(-1);
    if(updated?.id!==master.id||updated.recurrence?.length!==1||
       !updated.recurrence[0].split(';').includes(cutoff))throw Error('GOOGLE_API_FAILED');
  }
  return {deleted:true,scope:body.scope};
}

// GC11F: structured personal recurrence; never accept an arbitrary RRULE from
// the client. A timed series needs an IANA expansion zone to stay at the same
// wall-clock time across daylight-saving changes.
const repeatFrequencies={daily:'DAILY',weekdays:'WEEKLY',weekly:'WEEKLY',monthly:'MONTHLY',yearly:'YEARLY'};
const weekdays=['MO','TU','WE','TH','FR'];
const weekCodes=['SU','MO','TU','WE','TH','FR','SA'];
function validZone(zone){
  if(typeof zone!=='string'||zone.length>100||!/^[A-Za-z0-9_+/-]+$/.test(zone))return false;
  try{new Intl.DateTimeFormat('en-US',{timeZone:zone});return true;}catch{return false;}
}
function zonedParts(ms,zone){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
  return {day:parts.year+'-'+parts.month+'-'+parts.day,clock:parts.hour+':'+parts.minute+':'+parts.second};
}
const shiftDate=(value,n)=>new Date(Date.parse(value+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
function localDayEnd(value,zone){
  // First millisecond of the next local date. The time-zone offset and DST
  // are resolved by Intl rather than reusing the start day's UTC offset.
  const next=shiftDate(value,1),base=Date.parse(next+'T00:00:00Z');
  let low=base-2*86400000,high=base+2*86400000;
  while(high-low>1){const mid=Math.floor((high+low)/2);if(zonedParts(mid,zone).day<next)low=mid;else high=mid;}
  if(zonedParts(high-1,zone).day!==value)throw Error('BAD_RECURRENCE');
  return new Date(Math.floor((high-1)/1000)*1000).toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';
}
function normalizeRepeat(raw,allDay){
  if(!raw||!Object.hasOwn(repeatFrequencies,raw.frequency)||!Number.isInteger(raw.interval)||raw.interval<1||raw.interval>99||
    !['never','until','count'].includes(raw.endMode))throw Error('BAD_RECURRENCE');
  const r={frequency:raw.frequency,interval:raw.interval,endMode:raw.endMode};
  if(raw.endMode==='until'){if(!day(raw.untilDate))throw Error('BAD_RECURRENCE');r.untilDate=raw.untilDate;}
  if(raw.endMode==='count'){if(!Number.isInteger(raw.count)||raw.count<1||raw.count>999)throw Error('BAD_RECURRENCE');r.count=raw.count;}
  if(!allDay){if(!validZone(raw.timeZone))throw Error('BAD_RECURRENCE');r.timeZone=raw.timeZone;}
  return r;
}
export function recurringEventBody(body){
  const payload=eventBody(body),r=normalizeRepeat(body.repeat,body.allDay);
  const localStart=body.allDay?body.start:zonedParts(Date.parse(body.start),r.timeZone).day;
  const weekday=weekCodes[new Date(localStart+'T00:00:00Z').getUTCDay()];
  if(r.frequency==='weekdays'&&!weekdays.includes(weekday))throw Error('RECURRENCE_WEEKDAY_START');
  let rule='RRULE:FREQ='+repeatFrequencies[r.frequency];
  if(r.interval!==1)rule+=';INTERVAL='+r.interval;
  if(r.frequency==='weekdays')rule+=';BYDAY='+weekdays.join(',')+';WKST=MO';
  if(r.endMode==='count')rule+=';COUNT='+r.count;
  if(r.endMode==='until'){
    if(r.untilDate<localStart)throw Error('BAD_RECURRENCE');
    rule+=';UNTIL='+(body.allDay?r.untilDate.replace(/-/g,''):localDayEnd(r.untilDate,r.timeZone));
  }
  if(!body.allDay){payload.start.timeZone=r.timeZone;payload.end.timeZone=r.timeZone;}
  return {...payload,recurrence:[rule]};
}
// Only rules that our form can represent without approximation are offered
// for whole-series editing; opaque rules may still edit a single occurrence.
export function readRepeat(master){
  try{
    if(!Array.isArray(master?.recurrence)||master.recurrence.length!==1||
       typeof master.recurrence[0]!=='string'||!/^RRULE:[A-Z0-9=;,+-]+$/.test(master.recurrence[0]))return null;
    const allDay=typeof master.start?.date==='string';
    const zone=master.start?.timeZone;
    if(allDay?!day(master.start.date)||!day(master.end?.date||''):
      !validZone(zone)||master.end?.timeZone!==zone||!recurrenceTime(master.start)||!recurrenceTime(master.end))return null;
    const startDay=allDay?master.start.date:zonedParts(Date.parse(master.start.dateTime),zone).day;
    const anchor=weekCodes[new Date(startDay+'T00:00:00Z').getUTCDay()];
    const map=new Map();
    for(const part of master.recurrence[0].slice(6).split(';')){
      const [k,v,...rest]=part.split('=');
      if(!v||rest.length||map.has(k)||!['FREQ','INTERVAL','BYDAY','WKST','BYMONTHDAY','BYMONTH','COUNT','UNTIL'].includes(k))return null;
      map.set(k,v);
    }
    const freq=map.get('FREQ');
    let frequency=Object.keys(repeatFrequencies).find(k=>k!=='weekdays'&&repeatFrequencies[k]===freq);
    if(!frequency)return null;
    const byday=map.get('BYDAY');
    if(byday){
      const values=byday.split(',');
      if(freq!=='WEEKLY')return null;
      if(values.length===5&&weekdays.every(d=>values.includes(d))&&weekdays.includes(anchor))frequency='weekdays';
      else if(values.length!==1||values[0]!==anchor)return null;
    }
    if(map.has('WKST')&&(freq!=='WEEKLY'||!weekCodes.includes(map.get('WKST'))))return null;
    // A non-Monday week start changes the meaning of multi-week weekdays.
    if(map.has('WKST')&&map.get('WKST')!=='MO'&&frequency==='weekdays'&&Number(map.get('INTERVAL')||1)>1)return null;
    if(map.has('BYMONTHDAY')&&(!['monthly','yearly'].includes(frequency)||Number(map.get('BYMONTHDAY'))!==Number(startDay.slice(8))))return null;
    if(map.has('BYMONTH')&&(frequency!=='yearly'||Number(map.get('BYMONTH'))!==Number(startDay.slice(5,7))))return null;
    const config={frequency,interval:Number(map.get('INTERVAL')||1),endMode:'never',...(allDay?{}:{timeZone:zone})};
    if(map.has('COUNT')&&map.has('UNTIL'))return null;
    if(map.has('COUNT')){config.endMode='count';config.count=Number(map.get('COUNT'));}
    if(map.has('UNTIL')){
      const u=map.get('UNTIL');let untilDate;
      if(allDay&&/^\d{8}$/.test(u))untilDate=u.slice(0,4)+'-'+u.slice(4,6)+'-'+u.slice(6,8);
      else if(!allDay&&/^\d{8}T\d{6}Z$/.test(u)){
        const utc=u.slice(0,4)+'-'+u.slice(4,6)+'-'+u.slice(6,8)+'T'+u.slice(9,11)+':'+u.slice(11,13)+':'+u.slice(13,15)+'Z';
        if(!instant(utc))return null;
        const cut=zonedParts(Date.parse(utc),zone),clock=zonedParts(Date.parse(master.start.dateTime),zone).clock;
        untilDate=cut.clock<clock?shiftDate(cut.day,-1):cut.day;
      }else return null;
      if(!day(untilDate)||untilDate<startDay)return null;
      config.endMode='until';config.untilDate=untilDate;
    }
    return normalizeRepeat(config,allDay);
  }catch{return null;}
}
function sameTiming(body,old){
  return body.allDay?body.start===old.start?.date&&body.end===old.end?.date:
    Date.parse(body.start)===Date.parse(old.start?.dateTime)&&Date.parse(body.end)===Date.parse(old.end?.dateTime);
}
function seriesEditConfig(master,entries){
  // Calendar may reset exceptions when changing a recurrence rule or its
  // anchor. Do not silently restore deleted/moved occurrences.
  if(!recurringBulkSafe(master,entries)||entries.some(e=>e.recurringEventId===master.id))return null;
  return readRepeat(master);
}
export async function recurringEditAction(body,{get,seriesEntries,patch,assertWriteActive}){
  if(!validId(body.eventId))throw Error('BAD_REQUEST');
  const preview=body.action==='getRecurringEdit';
  if(!preview&&(body.action!=='updateRecurringEvent'||body.confirmEdit!==true||!['this','all'].includes(body.scope)))throw Error('BAD_REQUEST');
  const instance=await get(body.eventId);
  if(instance?.id!==body.eventId||!recurringOccurrence(instance)||!recurrenceTime(instance.end))throw Error('EVENT_READ_ONLY');
  const master=await get(instance.recurringEventId);
  if(!recurringMaster(master,instance))throw Error('EVENT_READ_ONLY');
  if(!preview&&(body.etag!==instance.etag||body.seriesEtag!==master.etag))throw Error('EVENT_CONFLICT');
  let config=null;
  if(preview||body.scope==='all'){
    try{config=seriesEditConfig(master,await seriesEntries(master.iCalUID));}
    catch(e){if(!preview)throw e;}
  }
  if(preview)return {instance:publicEvent(instance),seriesEtag:master.etag,series:config?{...publicEvent(master),repeat:config}:null};
  const old=body.scope==='this'?instance:master;
  if(body.allDay!==(typeof old.start?.date==='string'))throw Error('EVENT_TYPE_CHANGE');
  let payload;
  if(body.scope==='this'){
    if(body.repeat!=null)throw Error('BAD_RECURRENCE');
    payload=eventBody(body);
    if(sameTiming(body,old)){delete payload.start;delete payload.end;}
    else if(!body.allDay){
      if(validZone(old.start?.timeZone))payload.start.timeZone=old.start.timeZone;
      if(validZone(old.end?.timeZone))payload.end.timeZone=old.end.timeZone;
    }
  }else{
    if(!config)throw Error('RECURRENCE_SCOPE_UNAVAILABLE');
    const proposed=normalizeRepeat(body.repeat,body.allDay);
    if(proposed.timeZone!==config.timeZone)throw Error('BAD_RECURRENCE');
    // Preserve the original rule byte-for-byte when no recurrence/date edit
    // was requested (e.g. Google used an explicit BYDAY/WKST or a precise UNTIL).
    payload=recurringEventBody(body);
    if(sameTiming(body,old)&&JSON.stringify(proposed)===JSON.stringify(config)){
      delete payload.recurrence;delete payload.start;delete payload.end;
    }
  }
  await assertWriteActive();
  const updated=await patch(old.id,payload,old.etag);
  if(updated?.id!==old.id)throw Error('GOOGLE_API_FAILED');
  return {event:publicEvent(updated),scope:body.scope};
}
