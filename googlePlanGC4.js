/* GC4: transient read-only Google projection for the existing calendar.
 * No note storage, no reminders, no Google writes, no persistent external cache.
 */
(() => {
  'use strict';
  function dayKey(d){
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function parseDay(key){
    if(typeof key!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(key))return null;
    const [y,m,d]=key.split('-').map(Number), date=new Date(y,m-1,d);
    return dayKey(date)===key?date:null;
  }
  function nextDay(date){return new Date(date.getFullYear(),date.getMonth(),date.getDate()+1);}
  function clock(d){return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
  function eventForDay(event,key){
    const day=parseDay(key);if(!day||!event?.start||!event?.end)return null;
    if(event.start.date&&event.end.date){
      if(!parseDay(event.start.date)||!parseDay(event.end.date)||key<event.start.date||key>=event.end.date)return null;
      return {plannedAt:key+'T00:00',timeKind:'allDay'};
    }
    const start=new Date(event.start.dateTime||''),end=new Date(event.end.dateTime||'');
    if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<start)return null;
    if(start>=nextDay(day)||(end<=day&&!(+end===+start&&+start===+day)))return null;
    const begins=dayKey(start)===key,ends=dayKey(end)===key;
    return {plannedAt:key+'T'+(begins?clock(start):'00:00'),timeKind:begins?'timed':'continues',startTime:begins?clock(start):null,endTime:ends?clock(end):null};
  }
  function project(records,key){
    if(!parseDay(key))return [];
    const result=[];
    for(const r of records){
      const e=r.data;
      if(r.kind==='event'){
        if(e.status==='cancelled'||e.eventType==='workingLocation')continue;
        const timing=eventForDay(e,key);if(!timing)continue;
        result.push({...timing,id:r.id,text:e.title||'',sourceType:'google-event',account:r.account,source:r.source,completed:false});
      }else if(r.kind==='task'&&e.dueDate===key&&e.status!=='completed'){
        result.push({plannedAt:key+'T00:00',timeKind:'dateOnly',id:r.id,text:e.title||'',sourceType:'google-task',account:r.account,source:r.source,completed:false});
      }
    }
    return result;
  }
  async function allPages(fetchPage,limit=60){
    const result=[],seen=new Set();let pageToken=null;
    for(let i=0;i<limit;i++){
      const d=await fetchPage(pageToken);
      if(!Array.isArray(d?.items))throw Error('INVALID_PAGE');
      result.push(...d.items);
      const next=d.nextPageToken;
      if(!next)return result;
      if(typeof next!=='string'||seen.has(next))throw Error('INVALID_PAGE');
      seen.add(next);pageToken=next;
    }
    throw Error('TOO_MANY_PAGES');
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={dayKey,eventForDay,project,allPages};return;}
  if(typeof window==='undefined'||typeof document==='undefined')return;
  const screen=document.getElementById('calendarScreen'),detail=document.getElementById('dayDetailScreen');
  if(!screen||!detail)return;
  const endpoint='https://api.lubanote.com/functions/v1/lubanote-google-calendar';
  const cs=()=>/^(cs|sk)/i.test(window.LubaNoteI18n?.ziskejLocale?.()||document.documentElement.lang||'cs');
  const tr=(c,e)=>cs()?c:e;
  const active=()=>!screen.hidden||!detail.hidden;
  let generation=0,controller=null,ownerId='',records=[],loadedKey='',requestKey='',state='idle',sourceCount=0;
  let clientRef=null,subscription=null,lastAttempt=0;
  const bars=[];
  function make(tag,text,cls){const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
  for(const anchor of [document.getElementById('calendarDayItems'),document.getElementById('dayDetailItems')]){
    if(!anchor)continue;
    const bar=make('div','','lnGC4Status'),label=make('span'),refresh=make('button','','lnGC4Refresh');
    bar.setAttribute('role','group');label.setAttribute('role','status');
    refresh.type='button';refresh.addEventListener('click',()=>ensure(true));
    bar.append(label,refresh);anchor.before(bar);bars.push({bar,label,refresh});
  }
  function status(){
    let text='';
    switch(state){
      case 'loading':text=tr('Google · Načítám…','Google · Loading…');break;
      case 'ready':break;
      case 'offline':text=tr('Google · Offline, data nejsou dostupná','Google · Offline, data unavailable');break;
      case 'auth':text=tr('Google · Je potřeba přihlášení do LubaNote','Google · Sign into LubaNote');break;
      case 'backend':text=tr('Google · Dostupné na LubaServeru PROD','Google · Available on LubaServer PROD');break;
      case 'reconnect':text=tr('Google · Obnov připojení účtu v Nastavení','Google · Reconnect the account in Settings');break;
      case 'error':text=tr('Google · Načtení se nezdařilo, zkus obnovit','Google · Could not load, try refresh');break;
    }
    for(const {bar,label,refresh} of bars){
      bar.hidden=!text;label.textContent=text;refresh.textContent=tr('Zkusit znovu','Retry');refresh.hidden=!['error','reconnect','offline','auth'].includes(state);refresh.disabled=state==='loading';
    }
  }
  function redraw(){
    status();
    if(active()&&typeof renderCalendar==='function')renderCalendar();
  }
  function invalidate(){
    generation++;controller?.abort();controller=null;
    records=[];loadedKey='';requestKey='';ownerId='';sourceCount=0;state='idle';
    document.querySelectorAll('.lnGC4Row').forEach(n=>n.remove());status();
  }
  function currentRange(){
    const m=calendarCurrentDate,selected=calendarSelectedDay;
    const from=new Date(m.getFullYear(),m.getMonth(),1),to=new Date(m.getFullYear(),m.getMonth()+1,1);
    const ranges=[{timeMin:from.toISOString(),timeMax:to.toISOString()}];
    // Existing Planner can retain a selected day outside the displayed month.
    // Request just that extra day rather than an unbounded interval.
    if(selected<from||selected>=to){
      const d=new Date(selected.getFullYear(),selected.getMonth(),selected.getDate());
      ranges.push({timeMin:d.toISOString(),timeMax:nextDay(d).toISOString()});
    }
    return {key:JSON.stringify(ranges),ranges};
  }
  function profile(){
    const p=window.LubaNoteBackendConfig?.nactiAktivniProfil?.();
    if(p?.backendId!=='lubaserver'||String(p.url).replace(/\/$/,'')!=='https://api.lubanote.com')throw Error('BACKEND');
    return p;
  }
  const confirmed=()=>window.LubaNoteSupabase?.jeAktivniUcetPotvrzenProTentoBeh?.()===true;
  function check(g){if(g!==generation||!active()||!confirmed())throw Error('STALE');}
  async function getSession(g){
    if(!navigator.onLine)throw Error('OFFLINE');
    const p=profile();
    const ready=await window.LubaNoteSupabase?.pripravClient?.();
    check(g);
    const c=typeof supabaseClient!=='undefined'?supabaseClient:window.supabaseClient;
    if(!ready||!c?.auth?.getSession)throw Error('AUTH');
    if(c!==clientRef){
      subscription?.unsubscribe?.();clientRef=c;
      subscription=c.auth.onAuthStateChange?.((event,s)=>{
        if(event==='SIGNED_OUT'||(ownerId&&s?.user?.id!==ownerId)){
          invalidate();state='auth';if(active())requestKey=currentRange().key;redraw();
        }
      })?.data?.subscription;
    }
    const {data,error}=await c.auth.getSession();check(g);
    const s=data?.session;
    if(error||!s?.user?.id||!s.access_token)throw Error('AUTH');
    if(ownerId&&ownerId!==s.user.id)throw Error('AUTH');
    ownerId=s.user.id;
    return {s,key:p.publishableKey};
  }
  async function api(g,action,extra={}){
    const {s,key}=await getSession(g),parent=controller.signal;
    const ctl=new AbortController(),abort=()=>ctl.abort();
    parent.addEventListener('abort',abort,{once:true});if(parent.aborted)abort();
    const timer=setTimeout(abort,25000);
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.access_token,apikey:key},body:JSON.stringify({action,...extra}),cache:'no-store',credentials:'omit',signal:ctl.signal});
      const data=await response.json();check(g);
      if(!response.ok||data?.ok!==true)throw Error(data?.error||'FAILED');
      return data;
    }finally{clearTimeout(timer);parent.removeEventListener('abort',abort);}
  }
  async function load(g,range){
    try{
      if(!confirmed())throw Error('AUTH');
      const d=await api(g,'accounts');
      if(!Array.isArray(d.accounts))throw Error('INVALID_PAGE');
      const jobs=[];
      for(const a of d.accounts){
        const accountId=a.google_sub,account=a.email||'Google';
        for(const id of a.selected_calendars||[]){
          jobs.push({kind:'event',accountId,account,source:id,ranges:range.ranges});
        }
        for(const id of a.selected_tasklists||[]){
          jobs.push({kind:'task',accountId,account,source:id});
        }
      }
      sourceCount=jobs.length;
      const snapshot=new Map();let cursor=0;
      // At most three independent source requests in flight. All pages must succeed.
      async function worker(){
        while(cursor<jobs.length){
          const j=jobs[cursor++];check(g);
          const base={accountId:j.accountId};
          const sets=j.kind==='event'?j.ranges:[null];
          for(const r of sets){
            const args=j.kind==='event'?{...base,calendarId:j.source,...r}:{...base,tasklistId:j.source};
            const data=await allPages(pageToken=>api(g,j.kind==='event'?'events':'tasks',{...args,...(pageToken?{pageToken}:{})}));
            for(const item of data){
              if(typeof item?.id!=='string')continue;
              const id=JSON.stringify([j.kind,j.accountId,j.source,item.id]);
              snapshot.set(id,{id,kind:j.kind,account:j.account,source:j.source,data:item});
            }
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(3,jobs.length)},()=>worker()));
      await getSession(g);check(g);
      records=[...snapshot.values()];loadedKey=range.key;state='ready';redraw();
    }catch(e){
      if(g!==generation)return;
      controller?.abort();records=[];loadedKey='';
      const code=e?.message;
      state=code==='OFFLINE'?'offline':code==='BACKEND'?'backend':code==='AUTH'||code==='STALE'||code==='AUTH_REQUIRED'?'auth':code==='RECONNECT_REQUIRED'?'reconnect':'error';
      redraw();
    }
  }
  function ensure(force=false){
    if(!active())return;
    const range=currentRange();
    if(requestKey===range.key&&(!force||state==='loading'))return;
    if(force&&loadedKey===range.key&&state==='ready'&&confirmed()){
      generation++;controller?.abort();
    }else invalidate();
    requestKey=range.key;state='loading';controller=new AbortController();lastAttempt=Date.now();
    const g=generation;status();
    // renderCalendar invokes ensure at its end; defer redraw to avoid recursion.
    queueMicrotask(()=>{if(g===generation){redraw();void load(g,range);}});
  }
  function itemsForDay(key){
    if(!active()||!confirmed()||!['ready','loading'].includes(state)||loadedKey!==currentRange().key)return [];
    return project(records,key);
  }
  // GC5: independent layout, not a child of the native three-column swipe grid.
  function sourceIcon(task,type){
    const ns='http://www.w3.org/2000/svg';
    const icon=document.createElementNS(ns,'svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('class','lnGC5SourceIcon');
    icon.setAttribute('aria-hidden','true');
    const path=(d,fill)=>{
      const p=document.createElementNS(ns,'path');p.setAttribute('d',d);p.setAttribute('fill',fill);icon.append(p);
    };
    if(task){
      path('M12 2a10 10 0 1 0 10 10 10 10 0 0 0-10-10Z','#4285F4');
      const check=document.createElementNS(ns,'path');
      check.setAttribute('d','m7 12 3.2 3.2L17 8.5');
      check.setAttribute('fill','none');check.setAttribute('stroke','#fff');
      check.setAttribute('stroke-width','2.3');check.setAttribute('stroke-linecap','round');check.setAttribute('stroke-linejoin','round');icon.append(check);
    }else{
      path('M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3-4.3 3-7.3z','#4285F4');
      path('M12 22c2.7 0 5-1 6.6-2.5l-3.2-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z','#34A853');
      path('M6.4 13.8a6 6 0 0 1 0-3.6V7.6H3.1a10 10 0 0 0 0 8.8z','#FBBC05');
      path('M12 6.1c1.5 0 2.8.5 3.9 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.9 5.6l3.3 2.6C7.2 7.9 9.4 6.1 12 6.1z','#EA4335');
    }
    const host=make('span','','lnGC5Source');
    host.setAttribute('role','img');host.setAttribute('aria-label',type);
    host.title=type;host.append(icon);return host;
  }
  function renderRow(target,item){
    const row=make('div','','calendarAgendaItem lnGC4Row lnGC5Row');
    const time=make('div','','calendarAgendaTime lnGC5Time');
    const task=item.sourceType==='google-task';
    const type=task?tr('Google Úkol','Google Task'):tr('Google Kalendář','Google Calendar');
    const title=make('div',item.text||tr('Bez názvu','Untitled'),'lnGC5Title');
    title.title=title.textContent;
    const label=item.timeKind==='allDay'?tr('Celý den','All day'):item.timeKind==='dateOnly'?tr('Bez času','No time'):item.timeKind==='continues'?tr('Pokračuje','Continues'):item.startTime||'';
    time.append(make('span',label,'lnGC5Start'));
    if(item.endTime&&item.timeKind!=='allDay'){
      time.append(make('span',item.endTime,'lnGC5End'));
    }
    // Account remains available as accessible context / hover, not repeated in visible rows.
    row.title=type+(item.account?' · '+item.account:'');
    const actions=make('div','','lnGC7Actions');
    actions.append(sourceIcon(task,type));
    const menu=make('button','','calendarAgendaMenu lubaIconOnlyButton lnGC7Menu');
    menu.type='button';
    menu.setAttribute('aria-label',tr('Podrobnosti Google položky','Google item details'));
    menu.textContent='⋮';
    window.LubaNoteIcons?.nastavJenIkonu?.(menu,'vice',['calendarAgendaMenuIcon']);
    menu.addEventListener('click',()=>{
      if(!itemsForDay(dayKey(calendarSelectedDay)).some(x=>x.id===item.id))return;
      window.otevriVyberovyModal?.({
        nadpis:item.text||type,
        popis:type+' · '+label+(item.endTime?' – '+item.endTime:'')+' · '+tr('Zatím pouze čtení. Úpravy a připomínky budou doplněny později.','Read-only for now. Editing and reminders will be added later.'),
        moznosti:[{hodnota:'close',popisek:tr('Zavřít','Close')}]
      });
    });
    actions.append(menu);row.append(time,title,actions);
    target.append(row);
  }
  let wasActive=active();
  const observer=new MutationObserver(()=>{
    const visible=active();if(visible===wasActive)return;wasActive=visible;
    if(visible)ensure();else invalidate();
  });
  for(const node of [screen,detail])observer.observe(node,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('lubanote:auth-required',()=>{invalidate();state='auth';if(active())requestKey=currentRange().key;redraw();});
  window.addEventListener('lubanote:account-active',()=>{invalidate();if(active())ensure();});
  window.addEventListener('offline',()=>{invalidate();state='offline';if(active()){requestKey=currentRange().key;redraw();}});
  window.addEventListener('online',()=>{if(active())ensure(true);});
  window.addEventListener('lubanote:google-sources-changed',()=>{invalidate();if(active())ensure();});
  function refreshIfDue(){
    if(active()&&!document.hidden&&navigator.onLine&&confirmed()&&state!=='loading'&&Date.now()-lastAttempt>=60000)ensure(true);
  }
  document.addEventListener('visibilitychange',refreshIfDue);
  window.addEventListener('focus',refreshIfDue);
  setInterval(refreshIfDue,5*60000);
  window.addEventListener('lubanote:language-change',status);
  window.LubaNoteGooglePlanGC4=Object.freeze({ensure,itemsForDay,hasDay:key=>itemsForDay(key).length>0,renderRow});
  if(active())ensure();
})();
