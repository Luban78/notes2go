const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const helper=import('../server/google-calendar/lubanote-google-calendar/gc11b.mjs');
const normal={id:'series',iCalUID:'series@calendar',eventType:'default',organizer:{self:true},etag:'"master-1"',start:{dateTime:'2026-12-01T06:00:00+01:00'},end:{dateTime:'2026-12-01T06:20:00+01:00'},recurrence:['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR']};
const current={id:'series_20261218T050000Z',iCalUID:normal.iCalUID,recurringEventId:normal.id,eventType:'default',summary:'Inbox',organizer:{self:true},etag:'"occurrence-1"',start:{dateTime:'2026-12-18T06:00:00+01:00'},end:{dateTime:'2026-12-18T06:20:00+01:00'},originalStartTime:{dateTime:'2026-12-18T06:00:00+01:00'}};
const getRequest={action:'getRecurringDelete',eventId:current.id};
const request=(scope,overrides={})=>({...getRequest,action:'deleteRecurringEvent',scope,confirmDelete:true,etag:current.etag,seriesEtag:normal.etag,...overrides});
function fixture({master=normal,instance=current,entries=[master],failList=false,frozen=false}={}){
  const calls=[];
  const deps={
    get:async id=>{calls.push(['get',id]);return id===instance.id?instance:id===master.id?master:null;},
    seriesEntries:async uid=>{calls.push(['entries',uid]);if(failList)throw Error('GOOGLE_API_FAILED');return entries;},
    assertWriteActive:async()=>{calls.push(['freeze']);if(frozen)throw Error('MIGRATION_FROZEN');},
    remove:async(id,etag)=>{calls.push(['delete',id,etag]);},
    patch:async(id,payload,etag)=>{calls.push(['patch',id,payload,etag]);return {id,...payload};}
  };
  return {deps,calls,writes:()=>calls.filter(c=>['delete','patch'].includes(c[0]))};
}

test('GC11E recurring eligibility rejects non-personal, guest, protected and fake parent events',async()=>{
 const {recurringOccurrence,recurringMaster,editable}=await helper;
 assert.equal(recurringOccurrence(current),true);assert.equal(recurringMaster(normal,current),true);
 assert.equal(editable(current),false); // editing series is still disabled
 assert.equal(recurringOccurrence({...current,attendees:[{self:true,organizer:true}]}),true);
 for(const delta of [{organizer:{self:false}},{recurringEventId:''},{recurringEventId:current.id},{status:'cancelled'},{locked:true},{attendees:[{self:false}]},{attendeesOmitted:true},{eventType:'outOfOffice'},{attachments:[{}]},{conferenceData:{}},{etag:''},{originalStartTime:null}])assert.equal(recurringOccurrence({...current,...delta}),false,JSON.stringify(delta));
 assert.equal(recurringMaster({...normal,id:'other'},current),false);
 assert.equal(recurringMaster({...normal,iCalUID:'other'},current),false);
 assert.equal(recurringMaster({...normal,attendees:[{}]},current),false);
});

test('GC11E tail truncates the RRULE just before the original timed occurrence, preserving weekdays',async()=>{
 const {recurringTailPlan}=await helper;
 assert.deepEqual(recurringTailPlan(normal,current),{method:'PATCH',payload:{recurrence:['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20261218T045959Z']}});
 const oldUntil={...normal,recurrence:['RRULE:FREQ=DAILY;UNTIL=20270101T050000Z']};
 assert.deepEqual(recurringTailPlan(oldUntil,current).payload.recurrence,['RRULE:FREQ=DAILY;UNTIL=20261218T045959Z']);
 const first={...current,start:normal.start,originalStartTime:normal.start};
 assert.deepEqual(recurringTailPlan(normal,first),{method:'DELETE'});
 // A recurring date is not a UTC timestamp: cut yesterday, not one second earlier.
 const master={...normal,start:{date:'2026-12-01'},recurrence:['RRULE:FREQ=DAILY']};
 const instance={...current,start:{date:'2026-12-18'},originalStartTime:{date:'2026-12-18'}};
 assert.deepEqual(recurringTailPlan(master,instance).payload.recurrence,['RRULE:FREQ=DAILY;UNTIL=20261217']);
});

test('GC11E tail refuses complex COUNT/RDATE, moved occurrence, earlier UNTIL and mixed date types',async()=>{
 const {recurringTailPlan}=await helper;
 for(const recurrence of [['RRULE:FREQ=DAILY;COUNT=40'],['RRULE:FREQ=DAILY','RDATE:20261218T050000Z'],['RDATE:20261218T050000Z'],['RRULE:FREQ=DAILY;UNTIL=20261201T050000Z'],['RRULE:FREQ=DAILY;FREQ=WEEKLY']])assert.equal(recurringTailPlan({...normal,recurrence},current),null);
 assert.equal(recurringTailPlan(normal,{...current,start:{dateTime:'2026-12-18T08:00:00+01:00'}}),null);
 assert.equal(recurringTailPlan(normal,{...current,start:{date:'2026-12-18'},originalStartTime:{date:'2026-12-18'}}),null);
 assert.equal(recurringTailPlan({...normal,recurrence:['RRULE:FREQ=DAILY','RDATE:20261101T050000Z']},{...current,start:normal.start,originalStartTime:normal.start}),null);
});

test('GC11E preview is read only, each scope writes exactly the correct Google target once',async()=>{
 const {recurringDeleteAction}=await helper;
 const p=fixture();
 const preview=await recurringDeleteAction(getRequest,p.deps);
 assert.deepEqual(preview.scopes,['this','following','all']);assert.equal(preview.event.id,current.id);assert.equal(preview.seriesEtag,normal.etag);
 assert.deepEqual(p.writes(),[]);assert.equal(preview.event.attendees,undefined);
 for(const scope of ['this','following','all']){
  const f=fixture();assert.deepEqual(await recurringDeleteAction(request(scope),f.deps),{deleted:true,scope});
  assert.equal(f.writes().length,1);assert.equal(f.calls.at(-2)[0],'freeze');
  if(scope==='this')assert.deepEqual(f.writes()[0],['delete',current.id,current.etag]);
  if(scope==='all')assert.deepEqual(f.writes()[0],['delete',normal.id,normal.etag]);
  if(scope==='following')assert.deepEqual(f.writes()[0],['patch',normal.id,{recurrence:['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20261218T045959Z']},normal.etag]);
 }
});

test('GC11E rejects absent consent, invalid scope, stale occurrence/series ETag and frozen DB',async()=>{
 const {recurringDeleteAction}=await helper;
 for(const [req,err] of [[request('all',{confirmDelete:false}),/BAD_REQUEST/],[request('bad'),/BAD_REQUEST/],[request('all',{etag:'stale'}),/EVENT_CONFLICT/],[request('all',{seriesEtag:'stale'}),/EVENT_CONFLICT/]]){
  const f=fixture();await assert.rejects(recurringDeleteAction(req,f.deps),err);assert.deepEqual(f.writes(),[]);
 }
 const frozen=fixture({frozen:true});await assert.rejects(recurringDeleteAction(request('all'),frozen.deps),/MIGRATION_FROZEN/);assert.deepEqual(frozen.writes(),[]);
 const f=fixture();await assert.rejects(recurringDeleteAction(request('all',{eventId:normal.id}),f.deps),/EVENT_READ_ONLY/);assert.deepEqual(f.writes(),[]);
});

test('GC11E protects guest exceptions and incomplete inspection, but one personal occurrence stays available',async()=>{
 const {recurringDeleteAction}=await helper;
 const guest={...current,id:'guest-instance',attendees:[{email:'guest@example.invalid'}]};
 const cancelled={id:'cancelled',recurringEventId:normal.id,status:'cancelled'};
 for(const spec of [{entries:[normal,guest]},{entries:[]},{entries:[{...normal,etag:'changed'}]},{failList:true}]){
  const f=fixture(spec);assert.deepEqual((await recurringDeleteAction(getRequest,f.deps)).scopes,['this']);
  await assert.rejects(recurringDeleteAction(request('all'),f.deps),/RECURRENCE_SCOPE_UNAVAILABLE|GOOGLE_API_FAILED/);assert.deepEqual(f.writes(),[]);
  await recurringDeleteAction(request('this'),f.deps);assert.deepEqual(f.writes(),[['delete',current.id,current.etag]]);
 }
 const good=fixture({entries:[normal,cancelled]});assert.deepEqual((await recurringDeleteAction(getRequest,good.deps)).scopes,['this','following','all']);
 const moved={...current,id:'moved',originalStartTime:{dateTime:'2026-12-17T06:00:00+01:00'},start:{dateTime:'2026-12-19T06:00:00+01:00'}};
 const cross=fixture({entries:[normal,moved]});assert.deepEqual((await recurringDeleteAction(getRequest,cross.deps)).scopes,['this','all']);
 await assert.rejects(recurringDeleteAction(request('following'),cross.deps),/RECURRENCE_SCOPE_UNAVAILABLE/);assert.deepEqual(cross.writes(),[]);
});

test('GC11E flags only server-approved recurring rows, no ordinary edit or reminder regression',()=>{
 const {project}=require('../googlePlanGC4.js');
 const rows=flag=>project([{kind:'event',id:'r',data:{...current,recurringDeletable:flag,title:'Inbox'}}],'2026-12-18');
 assert.equal(rows(true)[0].recurringDeletable,true);
 assert.equal(rows(true)[0].editable,false);
 assert.equal(rows(undefined)[0].recurringDeletable,false);
 const src=fs.readFileSync(path.join(__dirname,'../server/google-calendar/lubanote-google-calendar/index.ts'),'utf8');
 assert.match(src,/recurringDeletable:d\.accessRole==='owner'&&recurringOccurrence\(e\)/);
 assert.match(src,/if\(!owner\)throw Error\('GOOGLE_WRITE_DENIED'\)/);
 assert.match(src,/getRecurringDelete','deleteRecurringEvent'(?:,'[A-Za-z]+')*\]\.includes\(body.action\)/);
});

test('GC11E confirmation UI starts with no selected scope and sends exactly one explicit confirmed request',async()=>{
 const src=fs.readFileSync(path.join(__dirname,'../googleEventEditorGC11.js'),'utf8');
 const fn=src.slice(src.indexOf('  function recurringDeleteForm'),src.indexOf('  async function deleteRecurring'));
 class Node{
   constructor(tag,text='',cls=''){this.tag=tag;this.textContent=text;this.cls=cls;this.children=[];this.attrs={};this.isConnected=true;this.disabled=false;}
   append(...children){this.children.push(...children);}
   replaceChildren(...children){this.children=children;}
   setAttribute(key,val){this.attrs[key]=val;}
 }
 const root=new Node('root'),requests=[],ids={accountId:'a',calendarId:'c',eventId:current.id};
 let closed=0,refresh=0;
 const ctx={api:async(action,body)=>{requests.push([action,body]);return {deleted:true,scope:body.scope};},refresh:()=>refresh++};
 const render=new Function('make','btn','tr','localValue','isOpen','current','close','message',fn+';return recurringDeleteForm;')(
  (...a)=>new Node(...a),(label,click,cls)=>Object.assign(new Node('button',label,cls),{click}),
  (c,e)=>c,d=>d.toISOString().slice(0,16),()=>true,root,()=>closed++,e=>e.message);
 render(root,ctx,ids,{event:{...current,title:'Inbox'},seriesEtag:normal.etag,scopes:['this','following','all']});
 const flatten=n=>[n,...n.children.flatMap(flatten)];
 const nodes=flatten(root),save=nodes.find(n=>n.cls==='choiceDialogSave');
 assert.equal(save.disabled,true);assert.equal(nodes.filter(n=>n.attrs['aria-pressed']==='false').length,3);
 await save.click();assert.deepEqual(requests,[]);
 const all=nodes.find(n=>n.value==='all');all.click();
 assert.equal(all.attrs['aria-pressed'],'true');assert.equal(save.disabled,false);
 assert.equal(nodes.some(n=>n.textContent.includes('včetně minulých i budoucích')),true);
 await save.click();
 assert.deepEqual(requests,[['deleteRecurringEvent',{...ids,scope:'all',confirmDelete:true,etag:current.etag,seriesEtag:normal.etag}]]);
 assert.equal(closed,1);assert.equal(refresh,1);
});

test('GC11E deleting a recurring occurrence removes only its own alarm identity in complete snapshot',async()=>{
 const {buildProjection}=await import('../server/google-calendar/lubanote-google-calendar/gc10b.mjs');
 const crypto=require('node:crypto'),now=Date.parse('2026-12-18T04:00:00Z');
 const e1={...current,start:{dateTime:'2026-12-18T05:00:00Z'},originalStartTime:{dateTime:'2026-12-18T05:00:00Z'}};
 const e2={...current,id:'second',start:{dateTime:'2026-12-18T05:15:00Z'},originalStartTime:{dateTime:'2026-12-18T05:15:00Z'}};
 const build=events=>buildProjection({enabled:true,minutes:5,events:events.map(event=>({accountId:'a',calendarId:'c',event})),overrides:[],now,digest:async s=>crypto.createHash('sha256').update(s).digest('hex')});
 const initial=await build([e1,e2]);assert.equal(initial.length,2);
 assert.deepEqual(await build([{...e1,status:'cancelled'},e2]),[initial[1]]);
 assert.deepEqual(await build([]),[]);
});

test('GC11E recurring event menu offers delete and reminder, not unsupported series edit',async()=>{
 const src=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.js'),'utf8');
 const fn=src.slice(src.indexOf('  function renderRow'),src.indexOf('  let wasActive'));
 class Node{
   constructor(tag,text,cls){this.tag=tag;this.textContent=text;this.children=[];this.classList={add:()=>{}};this.isConnected=true;}
   append(...children){this.children.push(...children);}
   setAttribute(){}
   addEventListener(event,fn){this[event]=fn;}
 }
 const opened=[],writes=[],item={id:'row',sourceType:'google-event',timeKind:'timed',startTime:'06:00',endTime:'06:20',text:'Inbox',accountId:'a',eventId:'instance',source:'c',recurringDeletable:true,editable:false};
 const win={otevriVyberovyModal:d=>opened.push(d),zavriVyberovyModal:()=>{},LubaNoteGoogleEventEditorGC11:{deleteRecurring:async(ctx,ids)=>writes.push(ids)}};
 const render=new Function('make','tr','window','itemsForDay','dayKey','calendarSelectedDay','ownerId','generation','active','confirmed','api','writeAccounts','writeAvailable','editorContext',fn+';return renderRow;')(
  (...a)=>new Node(...a),(c,e)=>c,win,()=>[item],()=>'',new Date(),'a',1,()=>true,()=>true,async()=>({}),[{google_sub:'a',calendar_write_granted:true}],true,()=>({valid:()=>true}));
 const root=new Node('root');render(root,item);
 const flatten=n=>[n,...n.children.flatMap(flatten)];flatten(root).find(n=>n.tag==='button').click();
 assert.deepEqual(opened[0].moznosti.map(m=>m.hodnota),['reminder','deleteRecurring']);
 await opened[0].poVyberu('deleteRecurring');
 assert.deepEqual(writes,[{accountId:'a',calendarId:'c',eventId:'instance'}]);
});
