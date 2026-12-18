const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const h=import('../server/google-calendar/lubanote-google-calendar/gc11b.mjs');
const ui=require('../googleEventEditorGC11.js');
const zone='Europe/Prague';
const repeat=(frequency='daily',overrides={})=>({frequency,interval:1,endMode:'never',timeZone:zone,...overrides});
const body=(overrides={})=>({title:'Inbox',description:'routine',allDay:false,start:'2026-12-18T05:00:00.000Z',end:'2026-12-18T05:20:00.000Z',repeat:repeat(),...overrides});
const master={
 id:'master',etag:'master-etag',iCalUID:'master@calendar',eventType:'default',organizer:{self:true},
 summary:'Inbox',description:'routine',start:{dateTime:'2026-12-01T06:00:00+01:00',timeZone:zone},
 end:{dateTime:'2026-12-01T06:20:00+01:00',timeZone:zone},recurrence:['RRULE:FREQ=WEEKLY;BYDAY=TU;WKST=MO']
};
const instance={
 ...master,id:'instance',etag:'instance-etag',recurringEventId:master.id,recurrence:undefined,
 start:{dateTime:'2026-12-15T06:00:00+01:00',timeZone:zone},end:{dateTime:'2026-12-15T06:20:00+01:00',timeZone:zone},
 originalStartTime:{dateTime:'2026-12-15T06:00:00+01:00',timeZone:zone}
};
const previewReq={action:'getRecurringEdit',eventId:instance.id};
const edit=(scope,overrides={})=>({action:'updateRecurringEvent',eventId:instance.id,scope,confirmEdit:true,etag:instance.etag,seriesEtag:master.etag,...body({repeat:undefined}),...overrides});
function fixture({m=master,i=instance,entries=[m],failList=false,frozen=false}={}){
 const calls=[];
 const deps={
  get:async id=>{calls.push(['get',id]);return id===i.id?i:id===m.id?m:null;},
  seriesEntries:async uid=>{calls.push(['entries',uid]);if(failList)throw Error('GOOGLE_API_FAILED');return entries;},
  assertWriteActive:async()=>{calls.push(['freeze']);if(frozen)throw Error('MIGRATION_FROZEN');},
  patch:async(id,payload,tag)=>{calls.push(['patch',id,payload,tag]);return {...(id===i.id?i:m),...payload,id};}
 };
 return {deps,calls,writes:()=>calls.filter(c=>c[0]==='patch')};
}

test('GC11F creates all five recurrence presets, intervals and a strict event payload',async()=>{
 const {recurringEventBody}=await h;
 for(const [key,freq] of [['daily','DAILY'],['weekly','WEEKLY'],['monthly','MONTHLY'],['yearly','YEARLY']]){
  const p=recurringEventBody(body({repeat:repeat(key,{interval:2}),attendees:[{}],recurrence:['EVIL']}));
  assert.deepEqual(p.recurrence,['RRULE:FREQ='+freq+';INTERVAL=2']);
  assert.equal(p.start.timeZone,zone);assert.equal(p.end.timeZone,zone);assert.equal(p.attendees,undefined);
 }
 assert.deepEqual(recurringEventBody(body({repeat:repeat('weekdays')})).recurrence,['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;WKST=MO']);
 assert.deepEqual(recurringEventBody(body({repeat:repeat('daily',{endMode:'count',count:10})})).recurrence,['RRULE:FREQ=DAILY;COUNT=10']);
 const all=recurringEventBody(body({allDay:true,start:'2026-12-18',end:'2026-12-19',repeat:repeat('daily',{endMode:'until',untilDate:'2026-12-31'})}));
 assert.deepEqual(all.start,{date:'2026-12-18'});assert.deepEqual(all.end,{date:'2026-12-19'});
 assert.deepEqual(all.recurrence,['RRULE:FREQ=DAILY;UNTIL=20261231']);
});

test('GC11F UNTIL is inclusive in the recurrence zone, respecting DST and not UTC midnight',async()=>{
 const {recurringEventBody}=await h;
 const make=(untilDate,start='2026-12-18T05:00:00.000Z',end='2026-12-18T05:20:00.000Z')=>recurringEventBody(body({start,end,repeat:repeat('daily',{endMode:'until',untilDate})})).recurrence[0];
 assert.equal(make('2026-12-18'),'RRULE:FREQ=DAILY;UNTIL=20261218T225959Z');
 assert.equal(make('2027-03-28'),'RRULE:FREQ=DAILY;UNTIL=20270328T215959Z');
 assert.equal(make('2027-10-31'),'RRULE:FREQ=DAILY;UNTIL=20271031T225959Z');
});

test('GC11F rejects invalid recurrence, weekday weekend start, zones, count, malformed raw rules',async()=>{
 const {recurringEventBody}=await h;
 for(const r of [null,repeat('custom'),repeat('daily',{interval:0}),repeat('weekly',{interval:100}),repeat('monthly',{interval:1.5}),repeat('daily',{timeZone:'invalid-zone'}),repeat('daily',{endMode:'count',count:0}),repeat('daily',{endMode:'until',untilDate:'2026-12-17'}),repeat('daily',{endMode:'until',untilDate:'2026-02-30'})]){
  assert.throws(()=>recurringEventBody(body({repeat:r})),/BAD_RECURRENCE/);
 }
 assert.throws(()=>recurringEventBody(body({repeat:repeat('weekdays'),start:'2026-12-19T05:00:00.000Z',end:'2026-12-19T05:20:00.000Z'})),/RECURRENCE_WEEKDAY_START/);
 // Friday UTC but Saturday in Prague: weekday matching is local to the event.
 assert.throws(()=>recurringEventBody(body({repeat:repeat('weekdays'),start:'2026-12-18T23:10:00.000Z',end:'2026-12-18T23:20:00.000Z'})),/RECURRENCE_WEEKDAY_START/);
});

test('GC11F parses supported Google normalized rules without guessing unsupported ones',async()=>{
 const {readRepeat}=await h;
 assert.deepEqual(readRepeat(master),repeat('weekly'));
 assert.deepEqual(readRepeat({...master,recurrence:['RRULE:FREQ=WEEKLY;BYDAY=FR,TH,WE,TU,MO;WKST=MO']}),repeat('weekdays'));
 assert.deepEqual(readRepeat({...master,recurrence:['RRULE:FREQ=DAILY;COUNT=15']}),repeat('daily',{endMode:'count',count:15}));
 assert.deepEqual(readRepeat({...master,recurrence:['RRULE:FREQ=DAILY;UNTIL=20261218T045959Z']}),repeat('daily',{endMode:'until',untilDate:'2026-12-17'}));
 assert.deepEqual(readRepeat({...master,recurrence:['RRULE:FREQ=MONTHLY;BYMONTHDAY=1']}),repeat('monthly'));
 for(const rules of [['RRULE:FREQ=WEEKLY;BYDAY=MO,WE'],['RRULE:FREQ=MONTHLY;BYDAY=1TU'],['RRULE:FREQ=DAILY;COUNT=4;UNTIL=20261218T050000Z'],['RRULE:FREQ=DAILY','EXDATE:20261218T050000Z'],['RRULE:FREQ=MONTHLY;BYMONTHDAY=5']])assert.equal(readRepeat({...master,recurrence:rules}),null);
 const all={...master,start:{date:'2026-12-01'},end:{date:'2026-12-02'},recurrence:['RRULE:FREQ=DAILY;UNTIL=20261231']};
 assert.deepEqual(readRepeat(all),{frequency:'daily',interval:1,endMode:'until',untilDate:'2026-12-31'});
});

test('GC11F preview offers one occurrence and safe whole-series edit without writes',async()=>{
 const {recurringEditAction}=await h;
 const f=fixture();const p=await recurringEditAction(previewReq,f.deps);
 assert.equal(p.instance.id,instance.id);assert.equal(p.series.id,master.id);assert.equal(p.seriesEtag,master.etag);assert.deepEqual(p.series.repeat,repeat('weekly'));assert.deepEqual(f.writes(),[]);
 for(const spec of [{entries:[master,{id:'cancelled',recurringEventId:master.id,status:'cancelled'}]},{entries:[master,instance]},{entries:[]},{failList:true},{m:{...master,recurrence:['RRULE:FREQ=MONTHLY;BYDAY=1TU']}}]){
  const f2=fixture(spec);assert.equal((await recurringEditAction(previewReq,f2.deps)).series,null);
  assert.deepEqual(f2.writes(),[]);
 }
});

test('GC11F edit only this occurrence on fresh instance, preserves recurrence and original identity',async()=>{
 const {recurringEditAction}=await h;
 const f=fixture();
 const req=edit('this',{start:'2026-12-15T06:00:00.000Z',end:'2026-12-15T06:20:00.000Z',title:'Inbox moved'});
 const response=await recurringEditAction(req,f.deps);
 assert.equal(response.event.id,instance.id);assert.equal(response.scope,'this');
 assert.deepEqual(f.writes(),[['patch',instance.id,{summary:'Inbox moved',description:'routine',start:{dateTime:req.start,timeZone:zone},end:{dateTime:req.end,timeZone:zone}},instance.etag]]);
 assert.equal(f.calls.at(-2)[0],'freeze');
 const same=fixture();
 await recurringEditAction(edit('this',{start:'2026-12-15T05:00:00.000Z',end:'2026-12-15T05:20:00.000Z'}),same.deps);
 assert.deepEqual(same.writes()[0][2],{summary:'Inbox',description:'routine'});
});

test('GC11F whole series edits safe master, preserving old recurrence for a text-only edit',async()=>{
 const {recurringEditAction}=await h;
 const f=fixture();
 const req=edit('all',{repeat:repeat('weekly'),start:'2026-12-01T05:00:00.000Z',end:'2026-12-01T05:20:00.000Z',title:'Inbox changed'});
 const result=await recurringEditAction(req,f.deps);
 assert.equal(result.event.id,master.id);assert.equal(result.scope,'all');
 assert.deepEqual(f.writes(),[['patch',master.id,{summary:'Inbox changed',description:'routine'},master.etag]]);
 const f2=fixture();
 await recurringEditAction({...req,repeat:repeat('daily',{interval:2,endMode:'count',count:12})},f2.deps);
 assert.deepEqual(f2.writes()[0],['patch',master.id,{summary:'Inbox changed',description:'routine',start:{dateTime:req.start,timeZone:zone},end:{dateTime:req.end,timeZone:zone},recurrence:['RRULE:FREQ=DAILY;INTERVAL=2;COUNT=12']},master.etag]);
});

test('GC11F rejects unsafe edit scope, changed ETags, guest exception, wrong zone, type change, DB freeze',async()=>{
 const {recurringEditAction}=await h;
 for(const [req,error] of [[edit('following'),/BAD_REQUEST/],[edit('this',{confirmEdit:false}),/BAD_REQUEST/],[edit('this',{etag:'stale'}),/EVENT_CONFLICT/],[edit('all',{seriesEtag:'stale'}),/EVENT_CONFLICT/],[edit('this',{repeat:repeat()}),/BAD_RECURRENCE/],[edit('this',{allDay:true,start:'2026-12-18',end:'2026-12-19'}),/EVENT_TYPE_CHANGE/],[edit('all',{repeat:repeat('daily',{timeZone:'UTC'})}),/BAD_RECURRENCE/]]){
  const f=fixture();await assert.rejects(recurringEditAction(req,f.deps),error);assert.deepEqual(f.writes(),[]);
 }
 for(const spec of [{entries:[master,{id:'cancelled',recurringEventId:master.id,status:'cancelled'}]},{entries:[master,{...instance,id:'guest',attendees:[{}]}]},{entries:[]}]){
  const f=fixture(spec);await assert.rejects(recurringEditAction(edit('all',{repeat:repeat()}),f.deps),/RECURRENCE_SCOPE_UNAVAILABLE/);assert.deepEqual(f.writes(),[]);
 }
 const frozen=fixture({frozen:true});await assert.rejects(recurringEditAction(edit('this'),frozen.deps),/MIGRATION_FROZEN/);assert.deepEqual(frozen.writes(),[]);
 const guest=fixture({i:{...instance,attendees:[{}]}});await assert.rejects(recurringEditAction(previewReq,guest.deps),/EVENT_READ_ONLY/);
});

test('GC11F client draft keeps ordinary creation default, structures recurrence without raw RRULEs',()=>{
 assert.equal(ui.repeatDraft('none','1','never','',10,zone,false),null);
 assert.deepEqual(ui.repeatDraft('weekly','2','never','',10,zone,false),repeat('weekly',{interval:2}));
 assert.deepEqual(ui.repeatDraft('daily','1','count','',12,zone,true),{frequency:'daily',interval:1,endMode:'count',count:12});
 assert.throws(()=>ui.repeatDraft('daily','0','never','',10,zone,false),/BAD_RECURRENCE/);
 assert.throws(()=>ui.repeatDraft('daily','1','count','','1000',zone,false),/BAD_RECURRENCE/);
 const source=fs.readFileSync(path.join(__dirname,'../googleEventEditorGC11.js'),'utf8');
 assert.match(source,/initial\?\.frequency\|\|'none'/);assert.match(source,/isNew&&payload\.repeat\?'createRecurringEvent'/);
 assert.match(source,/ctx\.recurringWriteAvailable===true/);
 const api=fs.readFileSync(path.join(__dirname,'../server/google-calendar/lubanote-google-calendar/index.ts'),'utf8');
 assert.match(api,/if\(action==='createRecurringEvent'\)\{\s*if\(!owner\)throw Error\('GOOGLE_WRITE_DENIED'\)/);
 assert.match(api,/calendarRecurringWriteAvailable:true/);
});

test('GC11F recurrence form selects structured options, hides details by default and locks during save',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../googleEventEditorGC11.js'),'utf8');
 const block=source.slice(source.indexOf('  function repeatSelect'),source.indexOf('  function form(root'));
 class Node{
  constructor(tag,text='',cls=''){this.tag=tag;this.textContent=text;this.cls=cls;this.children=[];this.attrs={};this.hidden=false;this.disabled=false;this.value='';}
  append(...nodes){this.children.push(...nodes);}
  addEventListener(event,fn){this[event]=fn;}
  setAttribute(key,val){this.attrs[key]=val;}
  dispatchEvent(e){this[e.type]?.();}
  querySelectorAll(tag){return flatten(this).filter(n=>n.tag===tag);}
 }
 const flatten=n=>[n,...n.children.flatMap(flatten)];
 const root=new Node('root');
 const make=(...a)=>new Node(...a);
 const input=(type,value)=>Object.assign(new Node('input'),{type,value});
 const btn=(text,click,cls)=>Object.assign(new Node('button',text,cls),{click});
 const dateTimeControl=(root,label,node)=>root.append(make('button',label),node);
 const control=(label,node,root)=>root.append(make('span',label),node);
 const controlFactory=new Function('make','btn','tr','keyboardField','input','dateTimeControl','control','shiftDay','repeatDraft',block+';return recurrenceControl;')(
  make,btn,(c,e)=>c,()=>{throw Error('Recurrence must not open the keyboard');},input,dateTimeControl,control,ui.shiftDay,ui.repeatDraft);
 const form=controlFactory(root,{},null,'2026-12-18',true,()=> '2026-12-18');
 const section=root.children[0],detail=section.children[1];
 assert.equal(detail.hidden,true);assert.equal(form.read(false),null);
 const nodes=flatten(root);
 const stepper=(label,all=nodes)=>all.find(n=>n.attrs['role']==='group'&&n.attrs['aria-label']===label).children;
 const [minus,interval,plus]=stepper('Jak často');
 const [countMinus,count,countPlus]=stepper('Počet výskytů');
 nodes.find(n=>n.value==='daily').click();
 assert.equal(interval.textContent,'Každý den');
 assert.deepEqual(form.read(false),{frequency:'daily',interval:1,endMode:'never',timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone});
 assert.equal(minus.disabled,true);minus.click();assert.equal(form.read(true).interval,1);
 plus.click();assert.equal(interval.textContent,'Každé 2 dny');assert.equal(form.read(true).interval,2);
 minus.click();assert.equal(interval.textContent,'Každý den');
 nodes.find(n=>n.value==='weekdays').click();assert.equal(detail.hidden,false);
 assert.equal(interval.textContent,'Každý týden');
 nodes.find(n=>n.value==='count').click();
 assert.deepEqual(form.read(true),{frequency:'weekdays',interval:1,endMode:'count',count:10});
 countPlus.click();assert.equal(count.textContent,'11');assert.equal(form.read(true).count,11);
 countMinus.click();assert.equal(count.textContent,'10');
 form.lock(true);assert.equal(nodes.find(n=>n.value==='weekly').disabled,true);
 assert.equal(plus.disabled,true);assert.equal(countPlus.disabled,true);plus.click();countPlus.click();
 assert.deepEqual(form.read(true),{frequency:'weekdays',interval:1,endMode:'count',count:10});
 nodes.find(n=>n.value==='weekly').click();assert.equal(form.read(true).frequency,'weekdays');
 form.lock(false);nodes.find(n=>n.value==='weekly').click();assert.equal(form.read(true).frequency,'weekly');
 for(let i=0;i<101;i++)plus.click();
 assert.equal(form.read(true).interval,99);assert.equal(plus.disabled,true);
 for(let i=0;i<1001;i++)countPlus.click();
 assert.equal(form.read(true).count,999);assert.equal(countPlus.disabled,true);
 for(let i=0;i<1001;i++)countMinus.click();
 assert.equal(form.read(true).count,1);assert.equal(countMinus.disabled,true);
 const existingRoot=new Node('root');
 const existing=controlFactory(existingRoot,{}, {frequency:'monthly',interval:3,endMode:'count',count:27,timeZone:'Europe/Prague'},'2026-12-18',false);
 const existingNodes=flatten(existingRoot);
 assert.equal(stepper('Jak často',existingNodes)[1].textContent,'Každé 3 měsíce');
 assert.equal(stepper('Počet výskytů',existingNodes)[1].textContent,'27');
 assert.deepEqual(existing.read(false),{frequency:'monthly',interval:3,endMode:'count',count:27,timeZone:'Europe/Prague'});
});

test('GC11F event menu exposes edit scope as well as existing recurring delete and reminders',async()=>{
 const src=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.js'),'utf8');
 const fn=src.slice(src.indexOf('  function renderRow'),src.indexOf('  let wasActive'));
 class Node{
  constructor(tag,text,cls){this.tag=tag;this.textContent=text;this.children=[];this.classList={add:()=>{}};this.isConnected=true;}
  append(...children){this.children.push(...children);}
  setAttribute(){}
  addEventListener(event,fn){this[event]=fn;}
 }
 const opened=[],edited=[],item={id:'row',sourceType:'google-event',timeKind:'timed',startTime:'06:00',endTime:'06:20',text:'Inbox',accountId:'a',eventId:'instance',source:'c',recurringDeletable:true,recurringEditable:true,editable:false};
 const win={otevriVyberovyModal:d=>opened.push(d),zavriVyberovyModal:()=>{},LubaNoteGoogleEventEditorGC11:{deleteRecurring:async()=>{},editRecurring:async(ctx,ids)=>edited.push(ids)}};
 const render=new Function('make','tr','window','itemsForDay','dayKey','calendarSelectedDay','ownerId','generation','active','confirmed','api','writeAccounts','writeAvailable','editorContext',fn+';return renderRow;')(
  (...a)=>new Node(...a),(c,e)=>c,win,()=>[item],()=>'',new Date(),'a',1,()=>true,()=>true,async()=>({}),[{google_sub:'a',calendar_write_granted:true}],true,()=>({valid:()=>true}));
 const root=new Node('root');render(root,item);
 const flatten=n=>[n,...n.children.flatMap(flatten)];flatten(root).find(n=>n.tag==='button').click();
 assert.deepEqual(opened[0].moznosti.map(m=>m.hodnota),['editRecurring','reminder','deleteRecurring']);
 await opened[0].poVyberu('editRecurring');assert.deepEqual(edited,[{accountId:'a',calendarId:'c',eventId:'instance'}]);
});

test('GC11F a moved recurring instance retains its alarm identity, recalculating the lead',async()=>{
 const {buildProjection}=await import('../server/google-calendar/lubanote-google-calendar/gc10b.mjs');
 const crypto=require('node:crypto'),now=Date.parse('2026-12-15T04:00:00Z');
 const build=event=>buildProjection({enabled:true,minutes:5,events:[{accountId:'a',calendarId:'c',event}],overrides:[],now,digest:async s=>crypto.createHash('sha256').update(s).digest('hex')});
 const before=await build(instance);
 const after=await build({...instance,start:{dateTime:'2026-12-15T05:10:00Z'},end:{dateTime:'2026-12-15T05:30:00Z'}});
 assert.equal(before.length,1);assert.equal(after.length,1);assert.equal(before[0][0],after[0][0]);assert.equal(after[0][2]-before[0][2],600000);
});

test('GC11F editor scope preview uses the original instance ID even when displaying the master',async()=>{
 const src=fs.readFileSync(path.join(__dirname,'../googleEventEditorGC11.js'),'utf8');
 const block=src.slice(src.indexOf('  async function editRecurring'),src.indexOf('  window.LubaNoteGoogleEventEditorGC11='));
 const root={items:[],replaceChildren(...nodes){this.items=nodes;},append(...nodes){this.items.push(...nodes);}};
 const opened=[],ids={accountId:'a',calendarId:'c',eventId:instance.id};
 const ctx={api:async(action,args)=>{
  assert.equal(action,'getRecurringEdit');assert.deepEqual(args,ids);
  return {instance:{...instance,title:'Inbox'},seriesEtag:master.etag,series:{...master,title:'Inbox',repeat:repeat('weekly')}};
 }};
 const run=new Function('modal','info','tr','isOpen','make','btn','dayKey','form','close','message',block+';return editRecurring;')(
  ()=>root,()=>{},(c,e)=>c,()=>true,(tag,text)=>({tag,text}),(text,click)=>({text,click}),ui.dayKey,(...args)=>opened.push(args),()=>{},e=>e.message);
 await run(ctx,ids);
 root.items.find(n=>n.text==='Všechny výskyty (celá série)').click();
 assert.equal(opened[0][4].recurringScope,'all');assert.equal(opened[0][4].ids.eventId,instance.id);
 assert.equal(opened[0][4].event.id,master.id);assert.equal(opened[0][4].instanceEtag,instance.etag);
});
