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
  if(typeof module!=='undefined'&&module.exports){module.exports={dayKey,localValue,shiftDay,toInstant,draftPayload};return;}
  if(typeof window==='undefined')return;
  const cs=()=>/^(cs|sk)/i.test(window.LubaNoteI18n?.ziskejLocale?.()||document.documentElement.lang||'cs');
  const tr=(c,e)=>cs()?c:e;
  let current=null;
  function make(tag,text='',cls=''){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
  function message(e){
    switch(e?.message){
      case 'WRITE_CONSENT_REQUIRED':return tr('Obnov souhlas s úpravami událostí v Nastavení → Google.','Renew event editing consent in Settings → Google.');
      case 'EVENT_READ_ONLY':return tr('Tuto událost zatím nelze upravit. Opakování, pozvánky, hosty, přílohy a videokonference doplníme později.','This event is not editable yet. Recurrence, invitations, guests, attachments and conferences will be added later.');
      case 'EVENT_CONFLICT':return tr('Událost již existuje nebo se v Googlu změnila. Zavři editor a zkontroluj kalendář před dalším pokusem.','Event already exists or changed in Google. Close and check the calendar before trying again.');
      case 'EVENT_MISSING':return tr('Událost už v Googlu není dostupná.','Event is no longer available.');
      case 'MIGRATION_FROZEN':return tr('Úpravy jsou během migrace pozastavené.','Editing is paused during migration.');
      case 'GOOGLE_WRITE_DENIED':case 'SOURCE_NOT_SELECTED':return tr('Do tohoto kalendáře nemáš právo zapisovat nebo není vybraný.','Calendar is not writable or selected.');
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
  function form(root,ctx,targets,selectedDay,existing=null,deleting=false){
    root.replaceChildren();
    const isNew=!existing;
    const target=make('select');
    targets.forEach((t,i)=>{const o=make('option',t.label);o.value=String(i);target.append(o);});
    control(tr('Kalendář','Calendar'),target,root);target.disabled=!isNew;
    const event=existing?.event;
    const title=input('text',event?.title||'');title.maxLength=500;
    const description=make('textarea');description.value=event?.description||'';description.maxLength=10000;description.rows=3;
    const allDay=input('checkbox');allDay.checked=!!event?.start?.date;allDay.disabled=!isNew;
    const start=input('datetime-local',event?.start?.dateTime?localValue(new Date(event.start.dateTime)):selectedDay+'T09:00');
    const end=input('datetime-local',event?.end?.dateTime?localValue(new Date(event.end.dateTime)):selectedDay+'T10:00');
    const startDay=input('date',event?.start?.date||selectedDay);
    const endDay=input('date',event?.end?.date?shiftDay(event.end.date,-1):selectedDay);
    if(!deleting){
      control(tr('Název','Title'),title,root);
      control(tr('Celý den','All day'),allDay,root);
      const timed=make('div','','lnGC11Times'),days=make('div','','lnGC11Times');
      control(tr('Začátek','Start'),start,timed);control(tr('Konec','End'),end,timed);
      control(tr('Od','From'),startDay,days);control(tr('Do včetně','Through'),endDay,days);
      root.append(timed,days);
      const sync=()=>{timed.hidden=allDay.checked;days.hidden=!allDay.checked;};
      allDay.addEventListener('change',sync);sync();
      start.addEventListener('change',()=>{if(end.value<=start.value){const d=new Date(start.value);if(Number.isFinite(+d))end.value=localValue(new Date(+d+3600000));}});
      startDay.addEventListener('change',()=>{if(endDay.value<startDay.value)endDay.value=startDay.value;});
      control(tr('Popis','Description'),description,root);
      root.append(make('p',tr('Časy podle časového pásma zařízení. Upozornění nastavíš po uložení přes tři tečky.','Times use device time zone. Set reminders via the event menu after saving.'),'lnGC11Message'));
    }else{
      root.append(make('p',tr('Opravdu smazat událost přímo v Google Kalendáři?','Delete this event directly from Google Calendar?'),'lnGC11Message'),make('strong',event.title||tr('Bez názvu','Untitled')));
    }
    const error=make('p','','lnGC11Message');error.setAttribute('role','status');root.append(error);
    // Keep the same ID and target for a retry of an uncertain insert, never
    // silently create another event with a fresh ID from this editor.
    const eventId=isNew?'ln'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''):existing.ids.eventId;
    let busy=false,attempted=false;
    const save=btn(deleting?tr('Smazat z Googlu','Delete from Google'):tr('Uložit do Googlu','Save to Google'),async()=>{
      if(busy||!isOpen(root,ctx))return;
      const t=targets[Number(target.value)];if(!t)return;
      let payload;
      try{payload=deleting?{}:draftPayload(title.value,description.value,allDay.checked,allDay.checked?startDay.value:start.value,allDay.checked?endDay.value:end.value,event);}
      catch(e){error.textContent=message(e);return;}
      busy=true;save.disabled=true;error.textContent=tr('Ukládám do Googlu…','Saving to Google…');
      const action=isNew?'createCalendarEvent':deleting?'deleteCalendarEvent':'updateCalendarEvent';
      if(isNew){attempted=true;target.disabled=true;}
      try{
        const d=await ctx.api(action,{accountId:t.accountId,calendarId:t.calendarId,eventId,...(existing?{etag:event.etag}:{}),...payload});
        if(deleting?d.deleted!==true:d.event?.id!==eventId)throw Error('FAILED');
        if(root===current&&root.isConnected)close();
        ctx.refresh();
      }catch(e){
        if(root.isConnected){error.textContent=message(e);if(['EVENT_CONFLICT','EVENT_MISSING','EVENT_READ_ONLY'].includes(e?.message)){save.disabled=true;return;}}
      }finally{busy=false;if(save.isConnected&&!/already exists|již existuje|už v Googlu|no longer available|nelze upravit|not editable/.test(error.textContent))save.disabled=false;if(attempted)target.disabled=true;}
    },'choiceDialogSave');
    root.append(save,btn(tr('Zrušit','Cancel'),()=>{if(!busy)close();}));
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
        for(const c of d.calendars||[])if(c.selected===true&&['writer','owner'].includes(c.accessRole))targets.push({accountId:a.google_sub,calendarId:c.id,label:(c.name||c.id)+' · '+a.email});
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
      form(root,ctx,[{...ids,label}],dayKey(new Date()),{ids,event:d.event},deleting);
    }catch(e){if(isOpen(root,ctx))info(root,message(e));}
  }
  window.LubaNoteGoogleEventEditorGC11=Object.freeze({create,edit,close});
})();
