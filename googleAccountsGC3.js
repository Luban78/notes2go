/* GC3 – account management only; no planner, reminders or local token cache. */
(() => {
  'use strict';
  const modal = document.getElementById('settingsModal');
  const heading = document.getElementById('ln683BJHeading-google');
  const body = document.getElementById('ln683BJBody-google');
  const root = body?.querySelector('.ln683BJBodyInner');
  if (!modal || !heading || !root) return;
  const endpoint = 'https://api.lubanote.com/functions/v1/lubanote-google-calendar';
  const native = () => window.Capacitor?.isNativePlatform?.() === true;
  const cs = () => /^(cs|sk)/i.test(window.LubaNoteI18n?.ziskejLocale?.() || document.documentElement.lang || 'cs');
  const tr = (c,e) => cs() ? c : e;
  const element = (tag,text='',cls='') => {
    const n=document.createElement(tag); n.textContent=text; if(cls)n.className=cls; return n;
  };
  const button = (text,fn) => {
    const b=element('button',text,'lnGC3Button'); b.type='button'; b.addEventListener('click',fn); return b;
  };
  let epoch=0, busy=false, ownerId='', authClient=null, subscription=null, pending=false, controllers=new Set();
  const active = () => !modal.hidden && heading.getAttribute('aria-expanded')==='true';
  const valid = g => active() && g===epoch;
  const panel=element('div','','lnGC3Panel');
  const hint=element('p','','lnGC3Hint');
  const status=element('p','','lnGC3Status'); status.setAttribute('role','status');
  const controls=element('div','','lnGC3Actions');
  const launch=element('div','','lnGC3Launch');
  const list=element('div','','lnGC3List');
  const refresh=button('',()=>void reload());
  const connect=button('',()=>void start());
  const reminderPrefs=button('',()=>void run(async g=>{
    const d=await api(g,'reminderPreferences');
    if(!valid(g))return;
    if(typeof d.deliveryActive!=='boolean')throw Error('INVALID_PREFERENCE');
    const originalOwner=ownerId;
    const sameOwner=()=>valid(g)&&ownerId===originalOwner&&window.LubaNoteSupabase?.jeAktivniUcetPotvrzenProTentoBeh?.()===true;
    window.LubaNoteGoogleReminderPrefsGC10.openGlobal(d,async values=>{
      if(!sameOwner())throw Error('OWNER_CHANGED');
      const saved=await api(g,'saveReminderPreferences',values);
      if(!sameOwner()||typeof saved.deliveryActive!=='boolean')throw Error('OWNER_CHANGED');
      status.textContent=tr('Předvolby uloženy. ','Preferences saved. ')+deliveryText(saved);
    },sameOwner);
    status.textContent=deliveryText(d);
  }));
  function deliveryText(d){
    if(!d.deliveryActive)return tr('Doručování zatím není aktivní na serveru.','Delivery is not active on the server.');
    if(d.preferences?.enabled!==true)return tr('Automatická upozornění vypnuta. Změny se načítají při další kontrole serveru.','Automatic reminders off. Changes apply on the next server scan.');
    if(d.deliveryStatus==='READY')return tr('APK pilot: server načetl kalendáře; přenos alarmů připraven pro ','APK pilot: calendars scanned; alarm transfer prepared for ')+String(d.deviceCount||0)+tr(' zařízení. Ověř skutečné doručení.',' devices. Verify actual delivery.');
    if(d.deliveryStatus==='NO_DEVICE')return tr('Žádné kompatibilní APK není zaregistrováno. Otevři novou APK a přihlas se.','No compatible APK registered. Open the new APK and sign in.');
    if(d.deliveryStatus==='RECONNECT_REQUIRED')return tr('Google souhlas vypršel. Připoj účet znovu.','Google access expired. Reconnect the account.');
    if(d.deliveryStatus==='NOT_SYNCED')return tr('Čeká se na první kontrolu LubaServeru.','Waiting for the first LubaServer scan.');
    return tr('Kontrola Google alarmů nedokončena: ','Google alarm scan incomplete: ')+String(d.deliveryStatus||'UNKNOWN');
  }
  controls.append(connect,refresh); panel.append(hint,controls,status,reminderPrefs,launch,list);root.append(panel);
  const localize = () => {
    hint.textContent=tr('Výchozí přístup je pouze pro čtení. Úpravy událostí vyžadují zvláštní souhlas. Připojení nemění účet LubaNote. Google data procházejí LubaServerem. Firemní účet připoj pouze se souhlasem správce. Při zapnutých upozorněních se název a časy události předávají do APK přes Firebase. Doručování je zatím pilotní pro APK, nikoli PWA.','Read-only by default. Editing events requires separate consent. LubaNote sign-in is unchanged. Google data passes through LubaServer. Connect work accounts only with administrator approval. When reminders are enabled, event title and times are sent to APK via Firebase. Delivery is an APK pilot, not PWA.');
    connect.textContent=tr('Připojit Google účet','Connect Google account');
    refresh.textContent=tr('Obnovit účty','Refresh accounts');
    reminderPrefs.textContent=tr('Google upozornění','Google reminders');
  };
  localize();
  function setBusy(b){busy=b;for(const x of panel.querySelectorAll('button,input'))x.disabled=b;}
  function clear(){
    epoch++; for(const c of controllers)c.abort();controllers.clear();
    ownerId='';pending=false;list.replaceChildren();launch.replaceChildren();status.textContent='';setBusy(false);
  }
  function message(e){
    switch(e?.message){
      case 'BACKEND':return tr('Google je zatím dostupný pouze na LubaServeru PROD.','Google is currently available only on LubaServer PROD.');
      case 'OFFLINE':return tr('Připoj se k internetu.','Connect to the internet.');
      case 'AUTH_REQUIRED':case 'OWNER_CHANGED':return tr('Přihlas se do LubaNote a obnov účty.','Sign into LubaNote and refresh accounts.');
      case 'RECONNECT_REQUIRED':return tr('Google souhlas vypršel. Připoj stejný Google účet znovu.','Google access expired. Reconnect the same Google account.');
      case 'BROWSER_UNAVAILABLE':return tr('Systémový prohlížeč se nepodařilo otevřít.','Unable to open the system browser.');
      default:return tr('Google služba není dostupná. Zkus obnovit účty.','Google service is unavailable. Try refreshing accounts.');
    }
  }
  async function session(g){
    if(!valid(g))throw Error('OWNER_CHANGED');
    if(!navigator.onLine)throw Error('OFFLINE');
    const config=window.LubaNoteBackendConfig?.nactiAktivniProfil?.();
    if(config?.backendId!=='lubaserver'||String(config.url).replace(/\/$/,'')!=='https://api.lubanote.com')throw Error('BACKEND');
    const ready=await window.LubaNoteSupabase?.pripravClient?.();
    const c=typeof supabaseClient!=='undefined'?supabaseClient:window.supabaseClient;
    if(!valid(g)||!ready||!window.LubaNoteSupabase?.jeAktivniUcetPotvrzenProTentoBeh?.()||!c?.auth?.getSession)throw Error('AUTH_REQUIRED');
    if(c!==authClient){
      subscription?.unsubscribe?.();authClient=c;
      subscription=c.auth.onAuthStateChange?.((event,s)=>{
        if(event==='SIGNED_OUT'||(ownerId&&s?.user?.id!==ownerId)){clear();}
      })?.data?.subscription;
    }
    const {data,error}=await c.auth.getSession();
    const s=data?.session;
    if(!valid(g)||error||!s?.user?.id||!s.access_token)throw Error('AUTH_REQUIRED');
    if(ownerId&&ownerId!==s.user.id){clear();throw Error('OWNER_CHANGED');}
    ownerId=s.user.id;return {s,key:config.publishableKey};
  }
  async function api(g,action,extra={}){
    const {s,key}=await session(g);
    const ctl=new AbortController();controllers.add(ctl);
    const timer=setTimeout(()=>ctl.abort(),25000);
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.access_token,apikey:key},body:JSON.stringify({action,...extra}),cache:'no-store',credentials:'omit',signal:ctl.signal});
      const data=await response.json();
      const current=await session(g);
      if(current.s.user.id!==s.user.id||!valid(g))throw Error('OWNER_CHANGED');
      if(!response.ok||data?.ok!==true)throw Error(data?.error||'FAILED');
      return data;
    }finally{clearTimeout(timer);controllers.delete(ctl);}
  }
  async function run(fn){
    if(busy||!active())return;
    const g=epoch;setBusy(true);status.textContent=tr('Načítám…','Loading…');
    try{await fn(g);}catch(e){if(valid(g))status.textContent=message(e);}
    finally{if(valid(g))setBusy(false);}
  }
  function checkedIds(box){return Array.from(box.querySelectorAll('input:checked'),x=>x.value);}
  function sources(container,rows,title,save,g,accountId,action){
    const block=element('fieldset','','lnGC3Sources');block.append(element('legend',title));
    for(const source of rows){
      const label=element('label','','lnGC3Source');
      const check=element('input');check.type='checkbox';check.value=source.id;check.checked=source.selected===true;
      label.append(check,element('span',source.name||source.id));block.append(label);
    }
    if(!rows.length)block.append(element('p',tr('Žádné zdroje','No sources'),'lnGC3Hint'));
    const saveButton=button(save,()=>void run(async n=>{
      if(n!==g)return;
      await api(n,action,{accountId,ids:checkedIds(block)});
      if(valid(n))window.dispatchEvent(new Event('lubanote:google-sources-changed'));
      if(valid(n))status.textContent=tr('Výběr uložen na serveru.','Selection saved on the server.');
    }));
    block.append(saveButton);container.append(block);
  }
  function render(accounts,g,writeConsentAvailable=false){
    list.replaceChildren();
    if(!accounts.length){list.append(element('p',tr('Zatím není připojen žádný Google účet.','No Google accounts connected yet.'),'lnGC3Hint'));return;}
    for(const a of accounts){
      const card=element('div','','lnGC3Account');
      card.append(element('strong',a.email||tr('Google účet','Google account')));
      const actions=element('div','','lnGC3Actions'), details=element('div','','lnGC3Details');
      const choose=button(tr('Vybrat zdroje','Choose sources'),()=>void run(async n=>{
        if(n!==g)return;
        const [c,t]=await Promise.all([api(n,'calendars',{accountId:a.google_sub}),api(n,'tasklists',{accountId:a.google_sub})]);
        if(!valid(n))return;
        details.replaceChildren();
        sources(details,c.calendars||[],tr('Kalendáře','Calendars'),tr('Uložit kalendáře','Save calendars'),n,a.google_sub,'select');
        sources(details,t.tasklists||[],tr('Seznamy úkolů','Task lists'),tr('Uložit seznamy','Save lists'),n,a.google_sub,'selectTasklists');
        status.textContent=tr('Vyber zdroje a ulož výběr.','Choose sources and save.');
      }));
      const disconnect=button(tr('Odpojit','Disconnect'),()=>{
        if(details.querySelector('.lnGC3Confirm'))return;
        const confirm=element('div','','lnGC3Confirm');
        confirm.append(element('p',tr('Odpojit tento Google účet z LubaNote? Data v Googlu zůstanou.','Disconnect this account from LubaNote? Google data stays unchanged.')),
          button(tr('Zrušit','Cancel'),()=>confirm.remove()),
          button(tr('Potvrdit odpojení','Confirm disconnect'),()=>void run(async n=>{
            if(n!==g)return;
            await api(n,'disconnect',{accountId:a.google_sub});
            if(valid(n))window.dispatchEvent(new Event('lubanote:google-sources-changed'));
            if(valid(n)){card.remove();status.textContent=tr('Účet odpojen. Obnov seznam účtů.','Account disconnected. Refresh the list.');}
          })));
        details.prepend(confirm);
      });
      actions.append(choose);
      if(writeConsentAvailable){
        const allowed=a.calendar_write_granted===true;
        card.append(element('p',allowed?tr('Souhlas s úpravami událostí udělen.','Event edit consent granted.'):tr('Pouze čtení událostí.','Read-only events.'),'lnGC3Hint'));
        actions.append(button(allowed?tr('Obnovit oprávnění k úpravám','Renew edit permission'):tr('Povolit úpravy událostí','Allow event editing'),()=>{
          if(!valid(g)||details.querySelector('.lnGC3Confirm'))return;
          const confirm=element('div','','lnGC3Confirm');
          confirm.append(element('p',tr('Google požádá o přístup k úpravám událostí tohoto účtu. Zatím žádné události neměníme. U pracovního účtu pokračuj jen se souhlasem správce.','Google will request event editing access for this account. No events are changed yet. Work accounts require administrator approval.')),
            button(tr('Zrušit','Cancel'),()=>confirm.remove()),
            button(tr('Pokračovat do Googlu','Continue to Google'),()=>{confirm.remove();void start(a.google_sub);}));
          details.prepend(confirm);
        }));
      }
      actions.append(disconnect);card.append(actions,details);list.append(card);
    }
  }
  function reload(){return run(async g=>{
    const d=await api(g,'accounts');
    if(!valid(g))return;
    launch.replaceChildren();pending=false;render(d.accounts||[],g,d.calendarWriteConsentAvailable===true);
    status.textContent=tr('Účty načteny.','Accounts loaded.');
  });}
  function start(accountId=null){return run(async g=>{
    launch.replaceChildren();pending=false;
    const d=accountId?await api(g,'startCalendarWrite',{accountId}):await api(g,'start');const u=new URL(d.url);
    if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth'||u.searchParams.get('redirect_uri')!==endpoint||u.username||u.password)throw Error('FAILED');
    if(!valid(g))return;
    const instructions=accountId?tr('Vyber stejný Google účet, potvrď oprávnění a poté obnov účty. Odkaz platí 10 minut.','Choose the same Google account, grant permission, then refresh accounts. Link expires in 10 minutes.'):tr('Přihlas se u Googlu, poté se vrať sem a obnov účty. Odkaz platí 10 minut.','Sign in at Google, then return here and refresh accounts. Link expires in 10 minutes.');
    if(native()){
      const plugin=window.Capacitor?.Plugins?.LubaNoteGoogleBrowserGC3;
      if(!plugin?.open)throw Error('BROWSER_UNAVAILABLE');
      await plugin.open({url:u.href});if(!valid(g))return;pending=true;
    }else{
      const a=element('a',tr('Otevřít přihlášení Google','Open Google sign-in'),'lnGC3Button');
      a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';
      a.addEventListener('click',()=>{pending=true;},{once:true});launch.append(a);
    }
    status.textContent=instructions;
  });}
  let wasOpen=false;
  function onVisibility(){
    const open=active();
    if(open===wasOpen)return;
    wasOpen=open;clear();if(open)void reload();
  }
  const obs=new MutationObserver(onVisibility);
  obs.observe(modal,{attributes:true,attributeFilter:['hidden']});
  obs.observe(heading,{attributes:true,attributeFilter:['aria-expanded']});
  window.addEventListener('lubanote:account-active',()=>{clear();if(active())void reload();});
  window.addEventListener('lubanote:auth-required',clear);
  window.addEventListener('lubanote:language-change',()=>{localize();clear();if(active())void reload();});
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&active()&&pending&&!busy)void reload();
  });
  onVisibility();
})();
