const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const h=import('../server/google-calendar/lubanote-google-calendar/gc11b.mjs');
const ui=require('../googleEventEditorGC11.js');
test('valid timed event, whitelist only',async()=>{const {eventBody}=await h;
  const payload=eventBody({title:' Test ',description:'text',allDay:false,start:'2026-12-16T08:00:00.000Z',end:'2026-12-16T09:00:00.000Z',attendees:[{}]});
  assert.deepEqual(payload,{summary:'Test',description:'text',start:{dateTime:'2026-12-16T08:00:00.000Z'},end:{dateTime:'2026-12-16T09:00:00.000Z'}});
});
test('all day exclusive end, rejects invalid date and backwards time',async()=>{const {eventBody}=await h;
  const b={title:'Test',description:'',allDay:true,start:'2026-12-16',end:'2026-12-17'};
  assert.deepEqual(eventBody(b).end,{date:'2026-12-17'});
  for(const x of [{...b,end:b.start},{...b,start:'2026-02-30'},{...b,title:' '},{...b,allDay:false,start:'2026-12-16T09:00:00Z',end:'2026-12-16T08:00:00Z'}])assert.throws(()=>eventBody(x));
});
test('deny invitations recurring and special metadata',async()=>{const {editable,writableRole}=await h;
  const e={etag:'"a"',organizer:{self:true},eventType:'default'};
  assert(editable(e));for(const delta of [{organizer:{self:false}},{recurringEventId:'r'},{recurrence:['RRULE']},{attendees:[{}]},{attendeesOmitted:true},{eventType:'workingLocation'},{conferenceData:{}},{attachments:[{}]},{locked:true},{status:'cancelled'}])assert(!editable({...e,...delta}));
  assert(writableRole('owner'));assert(writableRole('writer'));assert(!writableRole('reader'));
});
test('stable insert ID and inclusive UI dates',async()=>{const {createId}=await h;
  assert(createId('ln'+'a'.repeat(32)));assert(!createId('bad'));
  assert.equal(ui.draftPayload('a','',true,'2026-12-31','2026-12-31').end,'2027-01-01');
  assert.throws(()=>ui.draftPayload('a','',true,'2026-12-31','2026-12-30'));
});
test('server uses actual token scope, calendar selection, freeze and ETag',()=>{
  const s=fs.readFileSync(path.resolve(__dirname,'../server/google-calendar/lubanote-google-calendar/index.ts'),'utf8');
  assert.match(s,/grantedScopes\(current\.scope\)\.has\(EVENTS_WRITE\)/);
  assert.match(s,/if\(!a\.selected_calendars\.includes\(id\)\)/);
  assert.match(s,/if\(!editable\(old\)\)/);
  assert.match(s,/headers\['If-Match'\]=etag/);
  assert.match(s,/await assertWriteActive\(\)/);
});
test('existing add buttons not replaced; Google mutations use independent editor',()=>{
  const s=fs.readFileSync(path.resolve(__dirname,'../googlePlanGC4.js'),'utf8');
  assert.match(s,/plus\.before\(b\)/);
  assert.match(s,/d\.calendarEventWriteAvailable===true/);
  const editor=fs.readFileSync(path.resolve(__dirname,'../googleEventEditorGC11.js'),'utf8');
  assert.match(editor,/const action=isNew\?'createCalendarEvent'/);
});

test('projection does not expose edit/delete for non-editable event',()=>{
  const {project}=require('../googlePlanGC4.js');
  const data={id:'a',start:{date:'2026-12-16'},end:{date:'2026-12-17'}};
  const item=editable=>project([{kind:'event',id:'a',data:{...data,editable}}],'2026-12-16')[0];
  assert.equal(item(true).editable,true);assert.equal(item(false).editable,false);
  const s=fs.readFileSync(path.resolve(__dirname,'../googlePlanGC4.js'),'utf8');
  assert.match(s,/item\.editable!==true/);
});
test('unchanged local date/time preserves original seconds',()=>{
  const original='2026-12-16T08:11:35.000Z';
  assert.equal(ui.toInstant(ui.localValue(new Date(original)),original),original);
});

test('calendar label does not duplicate primary account email',()=>{
  assert.equal(ui.calendarLabel('test@example.com','test@example.com'),'test@example.com');
  assert.equal(ui.calendarLabel(' TEST@example.com ','test@example.com'),'test@example.com');
  assert.equal(ui.calendarLabel('Práce','test@example.com'),'Práce · test@example.com');
  assert.equal(ui.calendarLabel('','test@example.com'),'test@example.com');
});

test('Google editor uses shared LubaNote pickers and keyboard fields',()=>{
  const s=fs.readFileSync(path.resolve(__dirname,'../googleEventEditorGC11.js'),'utf8');
  assert.match(s,/window\.otevriVlastniVyberData/);
  assert.match(s,/window\.otevriVlastniVyberCasu/);
  assert.match(s,/povolOpakovani:false/);
  assert.doesNotMatch(s,/input\('(datetime-local|date|time)'/);
  assert.match(s,/data-luba-keyboard-field/);
  assert.match(s,/google-event-title/);
  assert.match(s,/google-event-description/);
});

test('all-day conversion keeps inclusive local dates and midnight boundary',()=>{
  assert.deepEqual(ui.timedDays('2026-12-16T18:00','2026-12-17T00:00'),['2026-12-16','2026-12-16']);
  assert.deepEqual(ui.timedDays('2026-12-16T18:00','2026-12-17T19:00'),['2026-12-16','2026-12-17']);
  assert.deepEqual(ui.daysTimed('2026-12-16','2026-12-16','2026-12-16T18:00','2026-12-17T00:00'),['2026-12-16T18:00','2026-12-17T00:00']);
  assert.deepEqual(ui.daysTimed('2026-12-17','2027-01-05','2026-12-16T09:00','2026-12-16T10:00'),['2026-12-17T09:00','2027-01-05T10:00']);
});
test('conversion PATCH clears obsolete date fields only on transition',async()=>{
  const {eventPatch,eventBody}=await h;
  const day={title:'Test',description:'',allDay:true,start:'2026-12-16',end:'2026-12-17'};
  const timed={title:'Test',description:'',allDay:false,start:'2026-12-16T08:00:00.000Z',end:'2026-12-16T09:00:00.000Z'};
  assert.deepEqual(eventPatch(day,{start:{dateTime:timed.start}}).start,{date:day.start,dateTime:null,timeZone:null});
  assert.deepEqual(eventPatch(timed,{start:{date:day.start}}).end,{dateTime:timed.end,date:null,timeZone:null});
  assert.deepEqual(eventPatch(day,{start:{date:day.start}}),eventBody(day));
  assert.deepEqual(eventPatch(timed,{start:{dateTime:timed.start}}),eventBody(timed));
});
