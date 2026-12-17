const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto');
const load=()=>import('../server/google-calendar/lubanote-google-calendar/gc10b.mjs');
const digest=async s=>crypto.createHash('sha256').update(s).digest('hex');
const now=Date.parse('2026-12-15T07:00:00+01:00');
const event=(id,start,extra={})=>({id,summary:id,start:{dateTime:new Date(now+start*60000).toISOString()},...extra});
const entry=(e,calendarId='c',accountId='a')=>({event:e,calendarId,accountId});
const plan=async (events,overrides=[],minutes=10,enabled=true)=>(await load()).buildProjection({enabled,minutes,events,overrides,now,digest});
test('GC10B absolute lead time, custom override, off and global off',async()=>{
 const events=[entry(event('normal',30)),entry(event('custom',45)),entry(event('off',60))];
 const o=[{google_sub:'a',calendar_id:'c',event_id:'custom',mode:'custom',minutes_before:17},{google_sub:'a',calendar_id:'c',event_id:'off',mode:'off'}];
 const rows=await plan(events,o);
 assert.deepEqual(rows.map(x=>[x[3],(x[2]-now)/60000]),[['normal',20],['custom',28]]);
 assert.deepEqual(await plan(events,o,10,false),[]);
});
test('GC10B excludes cancelled, declined, workingLocation, all-day and started events',async()=>{
 const rows=await plan([
 entry(event('cancel',30,{status:'cancelled'})),entry(event('work',30,{eventType:'workingLocation'})),entry(event('vacation',30,{eventType:'outOfOffice'})),
 entry(event('declined',30,{attendees:[{self:true,responseStatus:'declined'}]})),
 entry(event('all',30,{start:{date:'2026-12-15'}})),entry(event('past',-1)),entry(event('late',200)),entry(event('good',20))
 ]);
 assert.deepEqual(rows.map(x=>x[3]),['good']);
});
test('GC10B duplicate invitation collapses; recurring occurrence keeps its identity on move',async()=>{
 const a=event('a',30,{iCalUID:'invite',recurringEventId:'r',originalStartTime:{dateTime:new Date(now+30*60000).toISOString()}});
 const b={...a,id:'b'};
 const initial=await plan([entry(a),entry(b,'d')]);assert.equal(initial.length,1);
 const moved=await plan([entry({...a,start:{dateTime:new Date(now+55*60000).toISOString()}})]);
 assert.equal(moved[0][0],initial[0][0]);assert.equal(moved[0][2],now+45*60000);
 assert.deepEqual(await plan([entry(a),entry(b,'d')],[{google_sub:'a',calendar_id:'d',event_id:'b',mode:'off'}]),[]);
});
test('GC10B complete projection is kept until meeting begins; 24h lead and bounded horizon',async()=>{
 const rows=await plan([entry(event('upcoming',5)),entry(event('tomorrow',1450)),entry(event('outside',1550))],[],1440);
 assert.deepEqual(rows.map(x=>x[3]),['upcoming','tomorrow']);
 assert.equal(rows[0][2],now-1435*60000);
});
test('GC10B multi-part payload is byte bounded and empty snapshot explicit',async()=>{
 const {splitSnapshot}=await load();
 const rows=await plan(Array.from({length:80},(_,i)=>entry(event(String(i),30,{summary:'ř'.repeat(95)}))));
 const parts=splitSnapshot(rows);
 assert.ok(parts.length>1&&parts.length<=12);
 assert.ok(parts.every(s=>Buffer.byteLength(s,'utf8')<=2700));
 assert.deepEqual(parts.flatMap(s=>JSON.parse(s)),rows);
 assert.deepEqual(splitSnapshot([]),['[]']);
 await assert.rejects(plan(Array.from({length:81},(_,i)=>entry(event(String(i),30)))),/PROJECTION_LIMIT/);
});
test('GC10B worker sends only full snapshots; updates, cancellation, retry and disabled',async()=>{
 const {createWorker}=await load();
 const uid='00000000-0000-0000-0000-000000000001',token='test-token-012345678901234567890123456789';
 const tokenHash=await digest(token);
 let enabled=true,events=[event('one',30)],failure=false,sendFailure=false,health={},clock=now,sent=[],pages=0;
 const db=async (p,method='GET',body)=>{
   if(p.startsWith('rpc/'))return true;
   if(p.startsWith('lubanote_google_alarm_lease_gc10b'))return null;
   if(p.startsWith('lubanote_google_reminder_preferences?select=user_id'))return [{user_id:uid}];
   if(p.startsWith('lubanote_google_reminder_preferences?'))return [{enabled,minutes_before:10,updated_at:'x'}];
   if(p.startsWith('lubanote_google_calendar_accounts?'))return [{google_sub:'a',selected_calendars:['c']}];
   if(p.startsWith('lubanote_google_event_reminder_preferences?'))return [];
   if(p.startsWith('lubanote_google_alarm_devices_gc10b?'))return [{device_id:'device123',token_hash:tokenHash}];
   if(p.startsWith('lubanote_fcm_tokens?'))return [{device_id:'device123',token}];
   if(p.startsWith('lubanote_google_alarm_state_gc10b?')){
     if(method==='POST'){health={...health,...body};return null;}
     return Object.keys(health).length?[health]:[];
   }
   throw Error('unhandled '+p);
 };
 const worker=createWorker({db,digest,clock:()=>clock,accessFor:async()=>({a:{selected_calendars:['c']},access:'fake'}),google:async url=>{
   pages++;
   if(failure){if(url.includes('pageToken='))throw Error('GOOGLE_API_FAILED');return {items:events,nextPageToken:'next'};}
   return {items:events};
 },oauthToken:async()=>({token:'fake'}),send:async(t,a,payload)=>{sent.push(payload);return {ok:!sendFailure,invalid:false};}});
 assert.equal((await worker.tick('l1')).ok,true);assert.equal(sent.length,1);
 const first=JSON.parse(sent[0].rows)[0];
 clock+=60000;assert.equal((await worker.tick('l2')).ok,true);assert.equal(sent.length,1);
 failure=true;clock+=60000;assert.equal((await worker.tick('l3')).ok,false);assert.equal(sent.length,1);assert.equal(health.last_error,'GOOGLE_API_FAILED');
 failure=false;events=[event('one',50)];clock+=60000;assert.equal((await worker.tick('l4')).ok,true);
 const moved=JSON.parse(sent[1].rows)[0];assert.equal(moved[0],first[0]);assert.notEqual(moved[2],first[2]);
 events=[];clock+=60000;sendFailure=true;assert.equal((await worker.tick('l5')).ok,false);assert.deepEqual(JSON.parse(sent[2].rows),[]);
 sendFailure=false;clock+=60000;assert.equal((await worker.tick('l6')).ok,true);assert.deepEqual(JSON.parse(sent[3].rows),[]);
 enabled=false;events=[event('one',60)];const before=pages;clock+=60000;assert.equal((await worker.tick('l7')).ok,true);assert.equal(pages,before);
 // A real worker revision removes the scheduled occurrence on decline
 // and restores it on acceptance, without touching reminder preferences.
 enabled=true;events=[event('one',60,{attendees:[{self:true,responseStatus:'accepted'}]})];
 clock+=60000;assert.equal((await worker.tick('l8')).ok,true);
 const accepted=JSON.parse(sent.at(-1).rows);assert.equal(accepted.length,1);
 events=[{...events[0],attendees:[{self:true,responseStatus:'declined'}]}];
 clock+=60000;assert.equal((await worker.tick('l9')).ok,true);
 assert.deepEqual(JSON.parse(sent.at(-1).rows),[]);
 const declineRevision=Number(sent.at(-1).revision);
 events=[{...events[0],attendees:[{self:true,responseStatus:'accepted'}]}];
 clock+=60000;assert.equal((await worker.tick('l10')).ok,true);
 assert.deepEqual(JSON.parse(sent.at(-1).rows),accepted);
 assert.ok(Number(sent.at(-1).revision)>declineRevision);
 assert.equal(sent.every(x=>x.kind==='lubanote_google_alarm_gc10b'),true);
});
test('GC10B native routing uses existing queue and isolates note handoff',()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const base='android/app/src/main/java/cz/luban/notes2go/';
 const n=read(base+'LubaNoteRemoteAlarm692O.java'),m=read(base+'LubaNoteFcmMessagingService.java'),b=read('lubaFcmBridge692M.js');
 assert.match(n,/if\(googleIdGC10B\(id\)\)continue; \/\/ GC10B: no native-note handoff/);
 assert.match(n,/if\(parts.length\(\)!=total\)/);
 assert.match(n,/rev<=p.getLong\(GOOGLE_REVISION/);
 assert.match(n,/googleOwnedGC10B\(ctx,row\)/);
 assert.match(n,/LubaNoteNotificationQueue699DCW.postRemote/);
 assert.match(m,/LubaNoteRemoteAlarm692O.applyGoogleGC10B/);
 assert.match(b,/registerGoogleAlarmDevice/);
 assert.match(b,/if\(String\(tap.noteId\).startsWith\('gc10b:'\)\)/);
 assert.match(b,/resolveRemoteOccurrence699DAQ/);
});


test('GC11D only the calendar copy RSVP suppresses alarms; reacceptance restores custom lead and same ID',async()=>{
 const {isDeclined}=await load();
 const accepted=event('meeting',40,{attendees:[{self:true,responseStatus:'accepted'},{email:'guest@example.invalid',responseStatus:'declined'}]});
 const declined={...accepted,attendees:[{self:true,responseStatus:'declined'},{responseStatus:'accepted'}]};
 const override=[{google_sub:'a',calendar_id:'c',event_id:'meeting',mode:'custom',minutes_before:17}];
 assert.equal(isDeclined(accepted),false);
 assert.equal(isDeclined(declined),true);
 assert.equal(isDeclined({}),false);
 assert.equal(isDeclined({attendees:[{responseStatus:'declined'}]}),false);
 assert.equal(isDeclined({attendees:[{self:true,responseStatus:'tentative'}]}),false);
 const first=await plan([entry(accepted)],override);
 assert.equal(first.length,1);assert.equal(first[0][2],now+23*60000);
 assert.deepEqual(await plan([entry(declined)],override),[]);
 assert.deepEqual(await plan([entry(accepted)],override),first);
});
