const test=require('node:test');
const assert=require('node:assert/strict');
const {eventForDay,project,allPages}=require('../googlePlanGC4.js');
test('all-day end is exclusive and no invented time',()=>{
 const e={start:{date:'2026-12-14'},end:{date:'2026-12-16'}};
 assert.equal(eventForDay(e,'2026-12-14').timeKind,'allDay');
 assert.equal(eventForDay(e,'2026-12-15').timeKind,'allDay');
 assert.equal(eventForDay(e,'2026-12-16'),null);
});
test('timed event uses local date and covers midnight without extra day',()=>{
 const e={start:{dateTime:'2026-12-14T23:00:00'},end:{dateTime:'2026-12-15T00:00:00'}};
 assert.equal(eventForDay(e,'2026-12-14').startTime,'23:00');
 assert.equal(eventForDay(e,'2026-12-15'),null);
});
test('multi-day event continuation and local end time',()=>{
 const e={start:{dateTime:'2026-12-14T23:00:00'},end:{dateTime:'2026-12-15T10:00:00'}};
 assert.deepEqual(eventForDay(e,'2026-12-15'),{plannedAt:'2026-12-15T00:00',timeKind:'continues',startTime:null,endTime:'10:00'});
});
test('only active dated tasks; cancelled events not rendered',()=>{
 const wrap=(kind,data)=>({kind,id:data.id,account:'test',source:'source',data});
 const records=[wrap('task',{id:'a',dueDate:'2026-12-14',status:'needsAction'}),wrap('task',{id:'b',dueDate:'2026-12-14',status:'completed'}),wrap('task',{id:'c'}),wrap('event',{id:'d',status:'cancelled',start:{date:'2026-12-14'},end:{date:'2026-12-15'}})];
 const rows=project(records,'2026-12-14');assert.equal(rows.length,1);assert.equal(rows[0].timeKind,'dateOnly');assert.equal(rows[0].sourceType,'google-task');
});
test('page traversal and refusal of partial result',async()=>{
 const rows=await allPages(async token=>token?{items:[2]}:{items:[1],nextPageToken:'next'});
 assert.deepEqual(rows,[1,2]);
 await assert.rejects(allPages(async()=>({items:[1],nextPageToken:'repeat'})),/INVALID_PAGE/);
 await assert.rejects(allPages(async()=>({items:[1],nextPageToken:'next'}),1),/TOO_MANY_PAGES/);
 await assert.rejects(allPages(async token=>{if(token)throw Error('failed');return {items:[1],nextPageToken:'next'};}),/failed/);
});

test('GC9 timeline uses start gutter and card metadata; native rows keep swipe menu',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.css'),'utf8');
 const render=js.slice(js.indexOf('  function renderRow'),js.indexOf('  let wasActive'));
 assert.match(render,/row\.append\(time,card\)/);
 assert.match(render,/body\.append\(title,meta\)/);
 assert.match(render,/card\.append\(body,actions\)/);
 assert.match(render,/actions\.append\(menu\)/);
 assert.match(render,/tr\('do ','until '\)\+item\.endTime/);
 assert.match(render,/if\(item\.endTime&&item\.timeKind!=='allDay'\)/);
 assert.doesNotMatch(render,/calendarAgendaSwipeContent|lnGC4Account|time\.append\([^;]*item\.endTime/);
 assert.match(css,/#calendarDayItems > \.calendarAgendaItem\.lnGC8Row,/);
 assert.match(css,/#dayDetailItems > \.calendarAgendaItem\.lnGC8Row/);
 assert.match(css,/grid-template-columns:var\(--ln-gc8-time\) minmax\(0,1fr\)!important/);
 assert.match(css,/#dayDetailItems > \.calendarAgendaItem\.lnGC9Native > \.calendarAgendaSwipeContent/);
 assert.match(css,/align-items:stretch!important/);
 assert.match(css,/\.calendarAgendaTime::before/);
 assert.match(css,/\.calendarAgendaTime::after/);
 assert.match(css,/\.lnGC8Card\.lnGC8Task/);
});

test('GC6 detail arrows keep detail open, advance month/year and update selected date',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../calendar.js'),'utf8');
 const fn=source.slice(source.indexOf('function posunDetailDneGC6('),source.indexOf('document.getElementById("dayDetailPrevDay")'));
 const run=new Function('calendarSelectedDay','krok','hidden', 'let calendarCurrentDate;const dayDetailScreen={hidden};const dayDetailItems={scrollTop:99};let renders=0;function renderCalendar(){renders++;}'+fn+';posunDetailDneGC6(krok);return {day:calendarSelectedDay,month:calendarCurrentDate,renders,scroll:dayDetailItems.scrollTop,hidden:dayDetailScreen.hidden};');
 const a=run(new Date(2026,11,31),1,false);
 assert.equal(a.day.getFullYear(),2027);assert.equal(a.day.getMonth(),0);assert.equal(a.day.getDate(),1);
 assert.equal(a.month.getDate(),1);assert.equal(a.renders,1);assert.equal(a.scroll,0);assert.equal(a.hidden,false);
 const b=run(new Date(2028,2,1),-1,false);assert.equal(b.day.getDate(),29);assert.equal(b.month.getMonth(),1);
 const c=run(new Date(2026,11,14),1,true);assert.equal(c.day.getDate(),14);assert.equal(c.renders,0);
 assert.match(source,/dayDetailTitle\.textContent = formatCalendarDate\(calendarSelectedDay\)/);
});

test('GC7 only workingLocation is hidden, ordinary all-day event with same name remains',()=>{
 const wrap=(eventType,id)=>({kind:'event',id,account:'test',data:{id,eventType,title:'Kancelář',start:{date:'2026-12-14'},end:{date:'2026-12-15'}}});
 assert.deepEqual(project([wrap('workingLocation','work'),wrap('default','real'),wrap('outOfOffice','away')],'2026-12-14').map(x=>x.id),['real','away']);
});
test('GC7 three header buttons in agreed order, date is not a button',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const h=html.slice(html.indexOf('<div class="dayDetailHeader lnGC6DayHeader">'),html.indexOf('<div id="dayDetailItems"'));
 assert.deepEqual([...h.matchAll(/<button id="([^"]+)"/g)].map(x=>x[1]),['dayDetailPrevDay','dayDetailAddTaskButton','dayDetailNextDay']);
 assert.match(h,/<span id="dayDetailTitle">/);
 assert.equal(h.includes('dayDetailBackButton'),false);
});
test('GC7 successful status is hidden, refresh is foreground only and source changes invalidate',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const s=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.js'),'utf8');
 assert.match(s,/case 'ready':break;/);
 assert.match(s,/bar\.hidden=!text/);
 assert.match(s,/active\(\)&&!document\.hidden&&navigator\.onLine/);
 assert.match(s,/lubanote:google-sources-changed/);
});

test('GC9 native cards preserve swipe block, action handler, completion state and use textual metadata',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../calendar.js'),'utf8');
 const r=source.slice(source.indexOf('function renderCalendarItems('),source.indexOf('function renderCalendarAgenda('));
 assert.match(r,/calendarAgendaItem lnGC9Native/);
 assert.match(r,/lnGC8Card lnGC9NativeCard/);
 assert.match(r,/card\.append\(text, menuButton\)/);
 assert.match(r,/swipeContent\.append\(time, card\)/);
 assert.match(r,/row\.append\(swipeContent\)/);
 assert.match(r,/LubaNoteSwipe\?\.pridejHotovo/);
 assert.match(r,/otevriMenuPlanovace/);
 assert.match(r,/prepniDokonceniPolozkyGestem/);
 assert.match(r,/otevriSmazaniPolozkyGestem/);
 assert.match(r,/openTaskEditorById/);
 assert.match(r,/row\.classList\.add\("completed"\)/);
 assert.match(r,/meta\.textContent = \["LubaNote", typ,/);
 assert.doesNotMatch(r,/vytvorHostitele|calendarAgendaMetaIcon/);
});

test('GC10A preferences validate presets, custom and midnight crossing without creating alarms',()=>{
 const {validMinutes,parseChoice,previewAt}=require('../googleReminderPrefsGC10.js');
 assert.equal(validMinutes(5),true);assert.equal(validMinutes(1440),true);
 assert.equal(validMinutes(0),false);assert.equal(validMinutes(1.5),false);assert.equal(validMinutes('10'),false);assert.equal(validMinutes(1441),false);
 assert.deepEqual(parseChoice('default'),{mode:'default'});assert.deepEqual(parseChoice('off'),{mode:'off'});
 assert.deepEqual(parseChoice('17'),{mode:'custom',minutes:17});
 assert.equal(previewAt('2026-12-15T00:05:00+01:00',10),Date.parse('2026-12-14T23:55:00+01:00'));
 assert.equal(previewAt('invalid',10),null);assert.equal(previewAt('2026-12-15T08:00:00+01:00',0),null);
});
test('GC10A event identity is scoped to account/calendar/occurrence',()=>{
 const e={id:'instance_20261215',title:'Meeting',start:{dateTime:'2026-12-15T08:00:00'},end:{dateTime:'2026-12-15T09:00:00'}};
 const rows=project([{kind:'event',id:'r',accountId:'a',source:'c',data:e}],'2026-12-15');
 assert.equal(rows[0].accountId,'a');assert.equal(rows[0].source,'c');assert.equal(rows[0].eventId,e.id);
});
test('GC10A preferences are service-only; GC10B delivery requires explicit pilot activation',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const sql=read('server/google-calendar/GC10A_schema.sql');
 const backend=read('server/google-calendar/lubanote-google-calendar/index.ts');
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/FROM PUBLIC,anon,authenticated/);
 assert.match(sql,/FOREIGN KEY \(user_id,google_sub\)/);assert.match(sql,/ON DELETE CASCADE/);
 assert.match(backend,/if\(!a\.selected_calendars\.includes\(calendarId\)\)/);
 assert.match(backend,/e\.eventType!=='workingLocation'/);
 assert.match(backend,/\['workingLocation','outOfOffice'\]\.includes\(e\.eventType\)/);
 assert.match(backend,/GOOGLE_REMINDER_GC10B_ENABLED.*==='true'/);
 assert.match(backend,/req\.headers\.get\('authorization'\)!=='Bearer '\+service/);
 assert.doesNotMatch(backend,/calendar\.events\.readonly.*calendar\.events['"]/);
});


test('GC11D invitation RSVP is independent of task completion, including all-day and multi-day rows',()=>{
 const data={id:'meeting',title:'Meeting',start:{date:'2026-12-17'},end:{date:'2026-12-19'}};
 const rows=declined=>project([{kind:'event',id:'r',accountId:'a',source:'c',data:{...data,declined}}],'2026-12-18');
 assert.equal(rows(true)[0].declined,true);
 assert.equal(rows(true)[0].completed,false);
 assert.equal(rows(false)[0].declined,false);
 assert.equal(rows(undefined)[0].declined,false); // older server
 assert.equal(rows('true')[0].declined,false);
});
test('GC11D declined row has a status and cannot open reminder preferences; accepted row remains normal',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.css'),'utf8');
 const fn=js.slice(js.indexOf('  function renderRow'),js.indexOf('  let wasActive'));
 class Node{
   constructor(tag,text,cls){this.tag=tag;this.textContent=text;this.children=[];this.classes=new Set((cls||'').split(' '));this.classList={add:c=>this.classes.add(c)};this.isConnected=true;}
   append(...children){this.children.push(...children);}
   setAttribute(){}
   addEventListener(event,fn){this[event]=fn;}
 }
 const notices=[],calls=[];
 const item={id:'test',sourceType:'google-event',timeKind:'timed',startTime:'08:00',endTime:'09:00',text:'Meeting',accountId:'a',eventId:'e',source:'c'};
 const run=(declined)=>{
   const current={...item,declined},target=new Node('root');
   const window={otevriVyberovyModal:d=>notices.push(d),LubaNoteGoogleReminderPrefsGC10:{openEvent:()=>calls.push('prefs')}};
   const render=new Function('make','tr','window','itemsForDay','dayKey','calendarSelectedDay','ownerId','generation','active','confirmed','api','writeAccounts','writeAvailable',fn+';return renderRow;')(
     (...a)=>new Node(...a),(c,e)=>c,window,()=>[current],()=>'',new Date(),'a',1,()=>true,()=>true,async()=>({deliveryActive:true}),[],false);
   render(target,current);return target.children[0];
 };
 const declined=run(true),normal=run(false);
 assert.equal(declined.classes.has('lnGC11Declined'),true);
 assert.equal(normal.classes.has('lnGC11Declined'),false);
 const flatten=n=>[n,...n.children.flatMap(flatten)];
 const children=flatten(declined);
 assert.equal(children.some(n=>n.textContent==='Odmítnuto'),true);
 assert.equal(flatten(normal).some(n=>n.textContent==='Odmítnuto'),false);
 children.find(n=>n.tag==='button').click();
 assert.match(notices[0].popis,/Upozornění je pozastaveno/);
 assert.deepEqual(calls,[]);
 flatten(normal).find(n=>n.tag==='button').click();
 await Promise.resolve();
 assert.deepEqual(calls,['prefs']);
 assert.match(css,/\.lnGC11Declined \.lnGC8Card \.lnGC5Title/);
 assert.match(css,/text-decoration:line-through/);
});
test('GC11D API projects only the decline flag and rejects declined reminder preference requests',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const backend=fs.readFileSync(path.join(__dirname,'../server/google-calendar/lubanote-google-calendar/index.ts'),'utf8');
 const read=backend.slice(backend.indexOf('async function readEvents'),backend.indexOf('async function assertWriteActive'));
 assert.match(read,/declined:isDeclined\(e\)/);
 assert.doesNotMatch(read,/attendees\s*:/);
 const pref=backend.slice(backend.indexOf('async function checkedTimedEvent'),backend.indexOf('async function readEventReminderPreference'));
 assert.match(pref,/isDeclined\(e\).*EVENT_NOT_ELIGIBLE/);
});
