// GC11B: explicit event write allowlist. No guest/series mutations.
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


// GC11E: deletion of personal recurrence only. Editing recurrence, guest
// invitations, shared writer calendars and special event types stay read-only.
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
