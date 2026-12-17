/* GC11B: independent Google editor, using the existing choice modal. */
(() => {
  'use strict';
  function dayKey(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
  function localValue(d){return dayKey(d)+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
  function shiftDay(s,n){
    const [y,m,d]=s.split('-').map(Number),x=new Date(y,m-1,d+n);return dayKey(x);
  }
  function toInstant(value,original){
    if(original&&localValue(new Date(original))===value)return new Date(original).toISOString();
    if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))throw Error('BAD_REQUEST');
    const d=new Date(value);if(!Number.isFinite(+d)||localValue(d)!==value)throw Error('BAD_REQUEST');
    return d.toISOString();
  }
  function draftPayload(title,description,allDay,start,end,original){
    if(!title.trim())throw Error('BAD_REQUEST');
    if(allDay){
      if(!/^\d{4}-\d\d-\d\d$/.test(start)||!/^\d{4}-\d\d-\d\d$/.test(end)||end<start)throw Error('BAD_REQUEST');
      return {title,description,allDay,start,end:shiftDay(end,1)};
    }
    const a=toInstant(start,original?.start?.dateTime),b=toInstant(end,original?.end?.dateTime);
    if(b<=a)throw Error('BAD_REQUEST');
    return {title,description,allDay,start:a,end:b};
  }
  // Timed end at midnight is exclusive, just like a Google all-day end.
  function timedDays(start,end){
    const first=start.slice(0,10),last=end.slice(11)==='00:00'?shiftDay(end.slice(0,10),-1):end.slice(0,10);
    return [first,last<first?first:last];
  }
  function daysTimed(first,last,previousStart,previousEnd){
    const previous=timedDays(previousStart,previousEnd);
    if(previous[0]===first&&previous[1]===last&&previousEnd>previousStart)return [previousStart,previousEnd];
    return [first+'T09:00',last+'T10:00'];
  }
  function vacationPayload(title,description,wholeDays,start,end,mode,message,confirmed,original){
    const a=wholeDays?start+'T00:00':start,b=wholeDays?shiftDay(end,1)+'T00:00':end;
    const payload=draftPayload(title,description,false,a,b,original);
    return {...payload,declineMode:mode,declineMessage:message,confirmDecline:confirmed};
  }
  function calendarLabel(name,email){
    const n=String(name||'').trim(),e=String(email||'').trim();
    return !n||n.toLowerCase()===e.toLowerCase()?e:!e?n:n+' · '+e;
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={dayKey,localValue,shiftDay,toInstant,draftPayload,calendarLabel,timedDays,daysTimed,vacationPayload};return;}
  if(typeof window==='undefined')return;
  const cs=()=>/^(cs|sk)/i.test(window.LubaNoteI18n?.ziskejLocale?.()||document.documentElement.lang||'cs');
  const tr=(c,e)=>cs()?c:e;
  let current=null;
  function make(tag,text='',cls=''){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
  function message(e){
    switch(e?.message){
      case 'WRITE_CONSENT_REQUIRED':return tr('Obnov souhlas s úpravami událostí v Nastavení → Google.','Renew event editing consent in Settings → Google.');
      case 'EVENT_READ_ONLY':return tr('Tuto událost ani vybranou akci zatím nelze bezpečně upravit. Pozvánky, hosté, přílohy a videokonference jsou chráněné.','This event or selected action is not editable. Invitations, guests, attachments and conferences are protected.');
      case 'EVENT_CONFLICT':return tr('Událost již existuje nebo se v Googlu změnila. Zavři editor a zkontroluj kalendář před dalším pokusem.','Event already exists or changed in Google. Close and check the calendar before trying again.');
      case 'EVENT_MISSING':return tr('Událost už v Googlu není dostupná.','Event is no longer available.');
      case 'MIGRATION_FROZEN':return tr('Úpravy jsou během migrace pozastavené.','Editing is paused during migration.');
      case 'GOOGLE_WRITE_DENIED':case 'SOURCE_NOT_SELECTED':return tr('Do tohoto kalendáře nemáš právo zapisovat nebo není vybraný.','Calendar is not writable or selected.');
      case 'OOO_PRIMARY_REQUIRED':return tr('Dovolenou lze nastavit pouze ve vlastním primárním kalendáři.','Out of office requires your primary calendar.');
      case 'RECURRENCE_SCOPE_UNAVAILABLE':return tr('Tento rozsah mazání už není bezpečně dostupný. Zavři editor a obnov kalendář.','This deletion scope is no longer available. Close the editor and refresh the calendar.');
      case 'EVENT_TYPE_CHANGE':return tr('Server zatím nepodporuje převod celodenní události.','The server does not yet support changing all-day status.');
      case 'BAD_REQUEST':return tr('Vyplň název a platný čas konce po začátku.','Enter a title and valid end after start.');
      case 'OWNER_CHANGED':return tr('Přihlášení nebo připojení se změnilo.','Account or connection changed.');
      case 'RECONNECT_REQUIRED':return tr('Připoj stejný Google účet znovu.','Reconnect the same Google account.');
      default:return tr('Výsledek se nepodařilo potvrdit. Než akci zopakuješ, zkontroluj Google Kalendář.','Result could not be confirmed. Check Google Calendar before retrying.');
    }
  }
  function modal(title){
    window.otevriVyberovyModal({nadpis:title,moznosti:[]});
    const options=document.querySelector('.choiceModal:not([hidden]) .choiceDialogOptions');
    if(!options)throw Error('UI_UNAVAILABLE');
    const root=make('div','','lnGC11Editor');options.append(root);current=root;
    return root;
  }
  function isOpen(root,ctx){return root===current&&root.isConnected&&ctx.valid();}
  function close(){if(current?.isConnected)window.zavriVyberovyModal?.();current=null;}
  function info(root,text){root.replaceChildren(make('p',text,'lnGC11Message'));}
  function control(label,node,root){
    const box=make('label','','lnGC11Field');box.append(make('span',label),node);root.append(box);return node;
  }
  function input(type,value=''){const n=make('input');n.type=type;n.value=value;return n;}
  function btn(text,fn,cls='choiceDialogOption'){const b=make('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;}
  // Shared LubaNote date/calendar and clock, using the same value contract
  // as the Planner. Hidden values are never exposed to native Android pickers.
  function dateTimeControl(root,label,node,withTime,editor,ctx){
    const field=make('div','','lnGC11Field');
    field.append(make('span',label),node);
    const row=make('div','','lnGC11DateTime');
    const dateButton=btn('',()=>open(false),'lnGC11Target lnGC11DateButton');
    const timeButton=withTime?btn('',()=>open(true),'lnGC11Target lnGC11TimeButton'):null;
    function render(){
      const [date,time]=node.value.split('T');
      const [y,m,d]=date.split('-');
      dateButton.textContent=d+'.'+m+'.'+y;
      dateButton.setAttribute('aria-label',label+' – '+tr('Datum','Date')+': '+dateButton.textContent);
      if(timeButton){
        timeButton.textContent=time||'09:00';
        timeButton.setAttribute('aria-label',label+' – '+tr('Čas','Time')+': '+timeButton.textContent);
      }
    }
    function open(time){
      if(!isOpen(editor,ctx)||editor.closest('[hidden]'))return;
      const picker=time?window.otevriVlastniVyberCasu:window.otevriVlastniVyberData;
      if(typeof picker!=='function')return;
      const [date,clock]=node.value.split('T');
      const value={value:time?(clock||'09:00'):date};
      picker({input:value,povolOpakovani:false,poVyberu:selected=>{
        if(!isOpen(editor,ctx)||editor.closest('[hidden]'))return;
        const [currentDate,currentTime]=node.value.split('T');
        node.value=withTime?(time?currentDate+'T'+selected:selected+'T'+currentTime):selected;
        node.dispatchEvent(new Event('change'));
      }});
    }
    node.addEventListener('change',render);
    row.append(dateButton);if(timeButton)row.append(timeButton);
    field.append(row);root.append(field);render();
  }
  function keyboardField(node,name){
    node.setAttribute('data-luba-keyboard-field',name);
    node.addEventListener('focus',()=>{
      // LubaKeyboard sets its own measured height on the next layout.
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(document.activeElement!==node||!node.isConnected)return;
        const options=node.closest('.choiceDialogOptions');
        if(!options)return;
        const field=node.getBoundingClientRect(),area=options.getBoundingClientRect();
        if(field.bottom>area.bottom-8)options.scrollTop+=field.bottom-area.bottom+8;
        else if(field.top<area.top+8)options.scrollTop-=area.top-field.top+8;
      }));
    });
    return node;
  }
  // Inline themed disclosure: no Android native select popup, and one target
  // is shown as a read-only value. The button value is the stable target index.
  function calendarControl(root,targets,isNew){
    const field=make('div','','lnGC11Field');
    const label=make('span',tr('Kalendář','Calendar'));
    const target=make('button','','lnGC11Target');target.type='button';target.value='0';
    const name=make('span',targets[0].label,'lnGC11TargetText');
    const arrow=make('span','⌄','lnGC11TargetArrow');arrow.setAttribute('aria-hidden','true');
    target.append(name,arrow);
    target.title=targets[0].label;
    target.setAttribute('aria-label',label.textContent+': '+targets[0].label);
    const list=make('div','','lnGC11TargetList');list.hidden=true;
    const canChoose=isNew&&targets.length>1;
    target.disabled=!canChoose;
    target.setAttribute('aria-expanded','false');
    function show(open){list.hidden=!open;target.setAttribute('aria-expanded',String(open));}
    const options=targets.map((t,i)=>{
      const option=btn(t.label,()=>{
        if(target.disabled)return;
        target.value=String(i);name.textContent=t.label;target.title=t.label;
        target.setAttribute('aria-label',label.textContent+': '+t.label);
        options.forEach((o,j)=>o.setAttribute('aria-pressed',String(i===j)));
        show(false);target.dispatchEvent(new Event('change'));target.focus();
      },'lnGC11TargetOption');
      option.title=t.label;option.setAttribute('aria-pressed',String(i===0));list.append(option);
      return option;
    });
    target.addEventListener('click',()=>show(list.hidden));
    field.append(label,target,list);root.append(field);
    return {target,lock(){show(false);target.disabled=true;options.forEach(o=>o.disabled=true);}};
  }
  // A new event always starts as a normal event; the optional status is
  // chosen only through this compact, explicitly labelled type control.
  function eventTypeControl(root,selected,onSwitch){
    const labels={normal:tr('Běžná událost','Regular event'),vacation:tr('Dovolená / Mimo kancelář','Out of office')};
    const field=make('div','','lnGC11Field lnGC11TypeField');
    const label=make('span',tr('Typ události','Event type'));
    const button=btn(' ',()=>show(list.hidden),'lnGC11Target lnGC11TypeButton');
    button.replaceChildren(make('span',labels[selected],'lnGC11TargetText'),make('span','⌄','lnGC11TargetArrow'));
    button.setAttribute('aria-label',label.textContent+': '+labels[selected]);
    button.setAttribute('aria-expanded','false');
    const list=make('div','','lnGC11TargetList');list.hidden=true;
    function show(open){list.hidden=!open;button.setAttribute('aria-expanded',String(open));}
    const options=Object.keys(labels).map(key=>{
      const option=btn(labels[key],()=>{
        if(button.disabled)return;
        show(false);
        if(key!==selected){window.LubaNoteKeyboard?.skryjProModal?.();onSwitch(key);}
        else button.focus();
      },'lnGC11TargetOption lnGC11ModeOption');
      option.setAttribute('aria-pressed',String(key===selected));list.append(option);return option;
    });
    field.append(label,button,list);root.append(field);
    return {lock(){show(false);button.disabled=true;options.forEach(o=>o.disabled=true);}};
  }
  function form(root,ctx,targets,selectedDay,existing=null,deleting=false){
    root.replaceChildren();
    const isNew=!existing;
    const typeControl=isNew&&targets.some(t=>t.primary)?eventTypeControl(root,'normal',()=>vacationForm(root,ctx,targets,selectedDay)):null;
    const {target,lock:lockTarget}=calendarControl(root,targets,isNew);
    const event=existing?.event;
    const title=keyboardField(input('text',event?.title||''),'google-event-title');title.maxLength=500;
    const description=keyboardField(make('textarea'),'google-event-description');description.value=event?.description||'';description.maxLength=10000;description.rows=3;
    const allDay=input('checkbox');allDay.checked=!!event?.start?.date;
    const start=input('hidden',event?.start?.dateTime?localValue(new Date(event.start.dateTime)):selectedDay+'T09:00');
    const end=input('hidden',event?.end?.dateTime?localValue(new Date(event.end.dateTime)):selectedDay+'T10:00');
    const initialDays=timedDays(start.value,end.value);
    const startDay=input('hidden',event?.start?.date||initialDays[0]);
    const endDay=input('hidden',event?.end?.date?shiftDay(event.end.date,-1):initialDays[1]);
    if(allDay.checked){start.value=startDay.value+'T09:00';end.value=endDay.value+'T10:00';}
    if(!deleting){
      control(tr('Název','Title'),title,root);
      const allDayRow=make('label','','lnGC11AllDay');
      allDayRow.append(allDay,make('span',tr('Celý den','All day')));root.append(allDayRow);
      const timed=make('div','','lnGC11Times'),days=make('div','','lnGC11Times');
      dateTimeControl(timed,tr('Začátek','Start'),start,true,root,ctx);
      dateTimeControl(timed,tr('Konec','End'),end,true,root,ctx);
      dateTimeControl(days,tr('Od','From'),startDay,false,root,ctx);
      dateTimeControl(days,tr('Do včetně','Through'),endDay,false,root,ctx);
      root.append(timed,days);
      const sync=()=>{timed.hidden=allDay.checked;days.hidden=!allDay.checked;};
      allDay.addEventListener('change',()=>{
        if(allDay.checked){
          [startDay.value,endDay.value]=timedDays(start.value,end.value);
          startDay.dispatchEvent(new Event('change'));endDay.dispatchEvent(new Event('change'));
        }else{
          [start.value,end.value]=daysTimed(startDay.value,endDay.value,start.value,end.value);
          start.dispatchEvent(new Event('change'));end.dispatchEvent(new Event('change'));
        }
        sync();
      });sync();
      start.addEventListener('change',()=>{if(end.value<=start.value){const d=new Date(start.value);if(Number.isFinite(+d)){end.value=localValue(new Date(+d+3600000));end.dispatchEvent(new Event('change'));}}});
      startDay.addEventListener('change',()=>{if(endDay.value<startDay.value){endDay.value=startDay.value;endDay.dispatchEvent(new Event('change'));}});
      control(tr('Popis','Description'),description,root);
      root.append(make('p',tr('Časy podle časového pásma zařízení. Upozornění nastavíš po uložení přes tři tečky.','Times use device time zone. Set reminders via the event menu after saving.'),'lnGC11Message'));
    }else{
      root.append(make('p',tr('Opravdu smazat událost přímo v Google Kalendáři?','Delete this event directly from Google Calendar?'),'lnGC11Message'),make('strong',event.title||tr('Bez názvu','Untitled')));
    }
    const error=make('p','','lnGC11Message');error.setAttribute('role','status');root.append(error);
    // Keep the same ID and target for a retry of an uncertain insert, never
    // silently create another event with a fresh ID from this editor.
    const eventId=isNew?'ln'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''):existing.ids.eventId;
    let busy=false,attempted=false,blocked=false;
    const save=btn(deleting?tr('Smazat z Googlu','Delete from Google'):tr('Uložit do Googlu','Save to Google'),async()=>{
      if(busy||blocked||!isOpen(root,ctx))return;
      const t=targets[Number(target.value)];if(!t)return;
      let payload;
      try{payload=deleting?{}:draftPayload(title.value,description.value,allDay.checked,allDay.checked?startDay.value:start.value,allDay.checked?endDay.value:end.value,event);}
      catch(e){error.textContent=message(e);return;}
      busy=true;save.disabled=true;error.textContent=tr('Ukládám do Googlu…','Saving to Google…');
      const action=isNew?'createCalendarEvent':deleting?'deleteCalendarEvent':'updateCalendarEvent';
      if(isNew){attempted=true;lockTarget();typeControl?.lock();}
      try{
        const d=await ctx.api(action,{accountId:t.accountId,calendarId:t.calendarId,eventId,...(existing?{etag:event.etag}:{}),...payload});
        if(deleting?d.deleted!==true:d.event?.id!==eventId)throw Error('FAILED');
        if(root===current&&root.isConnected)close();
        ctx.refresh();
      }catch(e){
        if(root.isConnected){error.textContent=message(e);blocked=['EVENT_CONFLICT','EVENT_MISSING','EVENT_READ_ONLY'].includes(e?.message);}
      }finally{busy=false;if(save.isConnected)save.disabled=blocked;if(attempted)lockTarget();}
    },'choiceDialogSave');
    const actions=make('div','','choiceDialogActions lnGC11Actions');
    actions.append(btn(tr('Zrušit','Cancel'),()=>{if(!busy)close();},'choiceDialogSecondary'),save);root.append(actions);
  }
  // GC11C: separate editor and API actions. An old server cannot silently
  // downgrade a vacation to an ordinary event. No automatic declines by default.
  function vacationForm(root,ctx,allTargets,day,existing=null,deleting=false){
    root.replaceChildren();
    const isNew=!existing,targets=isNew?allTargets.filter(t=>t.primary):allTargets;
    const event=existing?.event;
    if(!targets.length){info(root,tr('Vyber vlastní primární Google kalendář.','Select your primary Google calendar.'));return;}
    const typeControl=isNew?eventTypeControl(root,'vacation',()=>form(root,ctx,allTargets,day)):null;
    if(!isNew)root.append(make('strong',tr('Dovolená / Mimo kancelář','Out of office'),'lnGC11VacationHeading'));
    const {target,lock:lockTarget}=calendarControl(root,targets,isNew);
    const title=keyboardField(input('text',event?.title||tr('Dovolená','Out of office')),'google-vacation-title');title.maxLength=500;
    const description=keyboardField(make('textarea'),'google-vacation-description');description.value=event?.description||'';description.maxLength=10000;description.rows=2;
    const start=input('hidden',event?localValue(new Date(event.start.dateTime)):day+'T00:00');
    const end=input('hidden',event?localValue(new Date(event.end.dateTime)):shiftDay(day,1)+'T00:00');
    const whole=input('checkbox');whole.checked=!event||(start.value.endsWith('T00:00')&&end.value.endsWith('T00:00'));
    const [first,last]=timedDays(start.value,end.value);
    const from=input('hidden',first),through=input('hidden',last);
    const modes=[
      ['declineNone',tr('Neodmítat schůzky','Do not decline')],
      ['declineOnlyNewConflictingInvitations',tr('Pouze nové schůzky','Only new invitations')],
      ['declineAllConflictingInvitations',tr('Nové i existující schůzky','New and existing invitations')]
    ];
    let mode=modes.some(m=>m[0]===event?.declineMode)?event.declineMode:'declineNone';
    const reply=keyboardField(make('textarea'),'google-vacation-reply');reply.value=event?.declineMessage||'';reply.maxLength=1000;reply.rows=3;
    const consent=input('checkbox');
    const consentRow=make('label','','lnGC11AllDay lnGC11Consent');
    consentRow.append(consent,make('span',tr('Potvrzuji automatické odmítání podle zvoleného nastavení.','Confirm automatic declines using the selected setting.')));
    if(!deleting){
      control(tr('Název','Title'),title,root);
      const wholeRow=make('label','','lnGC11AllDay');wholeRow.append(whole,make('span',tr('Celé dny','Whole days')));root.append(wholeRow);
      const timed=make('div','','lnGC11Times'),days=make('div','','lnGC11Times');
      dateTimeControl(timed,tr('Začátek','Start'),start,true,root,ctx);
      dateTimeControl(timed,tr('Konec','End'),end,true,root,ctx);
      dateTimeControl(days,tr('Od','From'),from,false,root,ctx);
      dateTimeControl(days,tr('Do včetně','Through'),through,false,root,ctx);
      root.append(timed,days);
      const sync=()=>{timed.hidden=whole.checked;days.hidden=!whole.checked;};
      whole.addEventListener('change',()=>{
        if(whole.checked){[from.value,through.value]=timedDays(start.value,end.value);from.dispatchEvent(new Event('change'));through.dispatchEvent(new Event('change'));}
        else{start.value=from.value+'T00:00';end.value=shiftDay(through.value,1)+'T00:00';start.dispatchEvent(new Event('change'));end.dispatchEvent(new Event('change'));}
        sync();
      });sync();
      from.addEventListener('change',()=>{if(through.value<from.value){through.value=from.value;through.dispatchEvent(new Event('change'));}});
      const group=make('div','','lnGC11VacationModes');group.setAttribute('role','group');group.setAttribute('aria-label',tr('Automatické odmítání schůzek','Automatically decline invitations'));
      group.append(make('span',tr('Automatické odmítání schůzek','Automatically decline invitations'),'lnGC11ModeLabel'));
      const warning=make('p','','lnGC11Message');
      const replyField=make('div');control(tr('Zpráva při odmítnutí schůzky','Decline message'),reply,replyField);
      function updateMode(){
        options.forEach((b,i)=>b.setAttribute('aria-pressed',String(modes[i][0]===mode)));
        replyField.hidden=consentRow.hidden=mode==='declineNone';
        consent.checked=false;
        warning.textContent=mode==='declineAllConflictingInvitations'?tr('Google odmítne i existující kolidující pozvánky. Smazání dovolené je automaticky nepřijme zpět.','Google will also decline existing conflicting invitations. Deleting the status does not automatically reaccept them.'):mode==='declineOnlyNewConflictingInvitations'?tr('Google bude odmítat nové kolidující pozvánky.','Google will decline new conflicting invitations.'):tr('Schůzky se nebudou automaticky odmítat.','Invitations will not be automatically declined.');
      }
      const options=modes.map(([value,label])=>btn(label,()=>{mode=value;updateMode();},'lnGC11TargetOption lnGC11ModeOption'));
      group.append(...options);root.append(group,warning,replyField,consentRow);updateMode();
      for(const field of [title,description,start,end,from,through,whole,reply,target])for(const eventName of ['input','change'])field.addEventListener(eventName,()=>{consent.checked=false;});
      control(tr('Popis (volitelné)','Description (optional)'),description,root);
      root.append(make('p',tr('Časy podle časového pásma zařízení. Dovolená vyžaduje podporovaný primární Google kalendář.','Times use device time zone. Out of office requires a supported primary calendar.'),'lnGC11Message'));
    }else{
      root.append(make('p',tr('Smazat dovolenou v Google Kalendáři? Již odmítnuté schůzky se tím automaticky nepřijmou zpět.','Delete out of office? Previously declined invitations are not automatically reaccepted.'),'lnGC11Message'),make('strong',event.title||tr('Dovolená','Out of office')));
    }
    const error=make('p','','lnGC11Message');error.setAttribute('role','status');root.append(error);
    const eventId=isNew?'ln'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''):existing.ids.eventId;
    let busy=false,blocked=false;
    const save=btn(deleting?tr('Smazat z Googlu','Delete from Google'):tr('Uložit do Googlu','Save to Google'),async()=>{
      if(busy||blocked||!isOpen(root,ctx)||root.closest('[hidden]'))return;
      const t=targets[Number(target.value)];if(!t)return;
      if(!deleting&&mode!=='declineNone'&&!consent.checked){error.textContent=tr('Nejdřív potvrď automatické odmítání schůzek.','Confirm automatic declines first.');return;}
      let payload;
      try{payload=deleting?{}:vacationPayload(title.value,description.value,whole.checked,whole.checked?from.value:start.value,whole.checked?through.value:end.value,mode,mode==='declineNone'?'':reply.value,consent.checked,event);}
      catch(e){error.textContent=message(e);return;}
      busy=true;save.disabled=true;typeControl?.lock();lockTarget();
      window.LubaNoteKeyboard?.skryjProModal?.();
      error.textContent=tr('Ukládám do Googlu…','Saving to Google…');
      const action=isNew?'createOutOfOffice':deleting?'deleteOutOfOffice':'updateOutOfOffice';
      try{
        const d=await ctx.api(action,{accountId:t.accountId,calendarId:t.calendarId,eventId,...(existing?{etag:event.etag}:{}),...payload});
        if(deleting?d.deleted!==true:d.event?.id!==eventId||d.event?.eventType!=='outOfOffice')throw Error('FAILED');
        if(root===current&&root.isConnected)close();ctx.refresh();
      }catch(e){if(root.isConnected){error.textContent=message(e);blocked=['EVENT_CONFLICT','EVENT_MISSING','EVENT_READ_ONLY'].includes(e?.message);}}
      finally{busy=false;if(save.isConnected)save.disabled=blocked;}
    },'choiceDialogSave');
    const actions=make('div','','choiceDialogActions lnGC11Actions');
    actions.append(btn(tr('Zrušit','Cancel'),()=>{if(!busy)close();},'choiceDialogSecondary'),save);root.append(actions);
  }
  async function create(ctx,accounts,day){
    const root=modal(tr('Google událost','Google event'));
    if(!accounts.length){info(root,tr('V Nastavení → Google nejdřív povol úpravy událostí u účtu.','Allow event editing in Settings → Google first.'));return;}
    info(root,tr('Načítám zapisovatelné kalendáře…','Loading writable calendars…'));
    try{
      const targets=[];
      for(const a of accounts){
        const d=await ctx.api('calendars',{accountId:a.google_sub});
        if(!isOpen(root,ctx))return;
        for(const c of d.calendars||[])if(c.selected===true&&['writer','owner'].includes(c.accessRole))targets.push({accountId:a.google_sub,calendarId:c.id,primary:c.primary===true&&c.accessRole==='owner',label:calendarLabel(c.name||c.id,a.email)});
      }
      if(!targets.length){info(root,tr('Vyber v Nastavení alespoň jeden kalendář s právem zápisu.','Select at least one writable calendar in Settings.'));return;}
      if(isOpen(root,ctx))form(root,ctx,targets,day);
    }catch(e){if(isOpen(root,ctx))info(root,message(e));}
  }
  async function edit(ctx,ids,deleting){
    const root=modal(deleting?tr('Smazat událost','Delete event'):tr('Upravit událost','Edit event'));
    info(root,tr('Načítám událost…','Loading event…'));
    try{
      const d=await ctx.api('getCalendarEvent',ids);
      if(!isOpen(root,ctx))return;
      if(d.event?.editable!==true||d.event.id!==ids.eventId)throw Error('EVENT_READ_ONLY');
      const label=tr('Původní kalendář','Original calendar');
      if(d.event.eventType==='outOfOffice')vacationForm(root,ctx,[{...ids,label,primary:true}],dayKey(new Date()),{ids,event:d.event},deleting);
      else form(root,ctx,[{...ids,label}],dayKey(new Date()),{ids,event:d.event},deleting);
    }catch(e){if(isOpen(root,ctx))info(root,message(e));}
  }
  // GC11E: server previews eligible deletion scopes. Start without selection;
  // even a single occurrence needs an explicit scope and destructive confirmation.
  function recurringDeleteForm(root,ctx,ids,preview){
    root.replaceChildren();
    const event=preview.event;
    const date=event.start?.date|| (event.start?.dateTime?localValue(new Date(event.start.dateTime)):'');
    const format=value=>value.slice(0,10).split('-').reverse().join('.')+(value.includes('T')?' '+value.slice(11,16):'');
    root.append(make('strong',event.title||tr('Bez názvu','Untitled')),make('p',tr('Vybraný výskyt: ','Selected occurrence: ')+format(date),'lnGC11Message'));
    const group=make('div','','lnGC11VacationModes');
    group.setAttribute('role','group');group.setAttribute('aria-label',tr('Rozsah mazání','Deletion scope'));
    group.append(make('span',tr('Rozsah mazání','Deletion scope'),'lnGC11ModeLabel'));
    const scopes=[
      ['this',tr('Pouze tento výskyt','Only this occurrence'),tr('Ostatní výskyty zůstanou beze změny.','Other occurrences will remain unchanged.')],
      ['following',tr('Tento a všechny následující','This and all following'),tr('Události od vybraného výskytu včetně zmizí. Předchozí výskyty zůstanou.','The selected and following occurrences will be removed. Earlier ones remain.')],
      ['all',tr('Všechny výskyty','All occurrences'),tr('Smaže se celá série včetně minulých i budoucích výskytů.','The whole series, including past and future occurrences, will be deleted.')]
    ];
    let scope='',busy=false,blocked=false;
    const warning=make('p',tr('Vyber rozsah. Zatím nebylo nic smazáno.','Choose a scope. Nothing has been deleted.'),'lnGC11Message');
    const options=scopes.filter(([key])=>preview.scopes.includes(key)).map(([key,label,description])=>{
      const option=btn(label,()=>{
        if(busy||blocked||!isOpen(root,ctx))return;
        scope=key;warning.textContent=description;
        options.forEach(o=>o.setAttribute('aria-pressed',String(o.value===scope)));
        save.disabled=false;
      },'lnGC11TargetOption lnGC11ModeOption');
      option.value=key;option.setAttribute('aria-pressed','false');group.append(option);return option;
    });
    root.append(group,warning);
    if(preview.scopes.length<3)root.append(make('p',tr('Některé rozsahy nelze u této série bezpečně nabídnout.','Some scopes are not safely available for this series.'),'lnGC11Message'));
    const error=make('p','','lnGC11Message');error.setAttribute('role','status');root.append(error);
    const save=btn(tr('Smazat z Googlu','Delete from Google'),async()=>{
      if(busy||blocked||!isOpen(root,ctx)||!preview.scopes.includes(scope))return;
      const selected=scope;
      busy=true;save.disabled=true;options.forEach(o=>o.disabled=true);
      error.textContent=tr('Mažu v Google Kalendáři…','Deleting in Google Calendar…');
      try{
        const d=await ctx.api('deleteRecurringEvent',{...ids,scope:selected,confirmDelete:true,etag:event.etag,seriesEtag:preview.seriesEtag});
        if(d.deleted!==true||d.scope!==selected)throw Error('FAILED');
        if(root===current&&root.isConnected)close();ctx.refresh();
      }catch(e){
        // No blind retry after an uncertain destructive operation.
        blocked=true;if(root.isConnected)error.textContent=message(e);
      }finally{busy=false;if(save.isConnected)save.disabled=true;}
    },'choiceDialogSave');
    save.disabled=true;
    const actions=make('div','','choiceDialogActions lnGC11Actions');
    actions.append(btn(tr('Zrušit','Cancel'),()=>{if(!busy)close();},'choiceDialogSecondary'),save);root.append(actions);
  }
  async function deleteRecurring(ctx,ids){
    const root=modal(tr('Smazat opakovanou událost','Delete recurring event'));
    info(root,tr('Načítám možnosti mazání…','Loading deletion options…'));
    try{
      const data=await ctx.api('getRecurringDelete',ids);
      if(!isOpen(root,ctx))return;
      if(data.event?.id!==ids.eventId||typeof data.event.etag!=='string'||typeof data.seriesEtag!=='string'||
         !Array.isArray(data.scopes)||!data.scopes.includes('this')||data.scopes.some(s=>!['this','following','all'].includes(s)))throw Error('EVENT_READ_ONLY');
      recurringDeleteForm(root,ctx,ids,data);
    }catch(e){if(isOpen(root,ctx))info(root,message(e));}
  }
  window.LubaNoteGoogleEventEditorGC11=Object.freeze({create,edit,deleteRecurring,close});
})();
