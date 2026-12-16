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
