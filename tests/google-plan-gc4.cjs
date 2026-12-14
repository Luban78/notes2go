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

test('GC5 Google rows have independent direct time, icon and title layout',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../googlePlanGC4.css'),'utf8');
 const render=js.slice(js.indexOf('  function renderRow'),js.indexOf('  let wasActive'));
 assert.match(render,/row\.append\(time,sourceIcon\(task,type\),title\)/);
 assert.doesNotMatch(render,/calendarAgendaSwipeContent|lnGC4Account|make\('div',item\.account/);
 assert.match(css,/#calendarDayItems > \.calendarAgendaItem\.lnGC5Row,/);
 assert.match(css,/#dayDetailItems > \.calendarAgendaItem\.lnGC5Row/);
 assert.match(css,/grid-template-columns: minmax\(4\.5rem, max-content\) 20px minmax\(0, 1fr\)!important/);
});
