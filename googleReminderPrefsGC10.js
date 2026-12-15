/* GC10B: shared reminder preferences; delivery state comes from the server. */
(() => {
  'use strict';
  const presets=[5,10,15,30];
  function validMinutes(value){return typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=1440;}
  function parseChoice(value){
    if(value==='default'||value==='off')return {mode:value};
    if(typeof value!=='string'||!/^\d+$/.test(value)||!validMinutes(Number(value)))throw Error('BAD_REQUEST');
    return {mode:'custom',minutes:Number(value)};
  }
  function previewAt(startAt,minutes){
    if(typeof startAt!=='string'||!validMinutes(minutes))return null;
    const start=Date.parse(startAt);return Number.isFinite(start)?start-minutes*60000:null;
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={validMinutes,parseChoice,previewAt};return;}
  if(typeof window==='undefined')return;
  const cs=()=>/^(cs|sk)/i.test(window.LubaNoteI18n?.ziskejLocale?.()||document.documentElement.lang||'cs');
  const tr=(c,e)=>cs()?c:e;
  const minuteLabel=n=>tr(n+' min předem',n+' min before');
  function formatted(startAt,n){
    const ts=previewAt(startAt,n);
    if(ts===null)return minuteLabel(n);
    const date=new Intl.DateTimeFormat(cs()?'cs-CZ':undefined,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(ts));
    return minuteLabel(n)+' · '+date;
  }
  function option(value,label){return {hodnota:value,popisek:label};}
  function minuteRow(value,{startAt=null,extra=[],format=minuteLabel}={}){
    const number=Number(value);
    const display=extra.find(x=>x.hodnota===value)?.popisek||(validMinutes(number)?format(number):minuteLabel(10));
    const numbers=[...new Set([...presets,...(validMinutes(number)?[number]:[])])].sort((a,b)=>a-b);
    return {klic:'minutes',popisek:tr('Předstih','Lead time'),hodnota:String(value),zobrazeni:display,
      moznosti:[...extra,...numbers.map(n=>option(String(n),format(n))),option('vlastni',tr('Vlastní počet minut','Custom minutes'))],
      vlastniVstup:{spoustecHodnota:'vlastni',nadpis:tr('Vlastní předstih','Custom lead time'),popisek:tr('Minuty předem (1–1440)','Minutes before (1–1440)'),min:1,max:1440,krok:'1',vychoziHodnota:10,vytvorZobrazeni:v=>format(Number(v))}};
  }
  function openSettings(title,rows,save,valid,deliveryActive){
    if(typeof window.otevriNastavovaciModal!=='function')throw Error('UI_UNAVAILABLE');
    let saving=false;
    const modalTitle=title+' — '+(deliveryActive?tr('APK pilot','APK pilot'):tr('zatím bez alarmů','alarms not active'));
    window.otevriNastavovaciModal({nadpis:modalTitle,polozky:rows,poUlozeni:async values=>{
      if(saving||!valid())throw Error('OWNER_CHANGED');
      saving=true;
      const options=document.querySelector('.choiceModal:not([hidden]) .choiceDialogOptions');
      const saveButton=options?.querySelector('.choiceDialogSave');
      if(saveButton)saveButton.disabled=true;
      options?.querySelector('.lnGC10SaveError')?.remove();
      try{await save(values);if(!valid())throw Error('OWNER_CHANGED');}
      catch(e){
        if(options?.isConnected&&document.querySelector('.choiceModal:not([hidden]) .choiceDialogOptions')===options&&saveButton?.isConnected){
          const error=document.createElement('p');error.className='lnGC10SaveError';error.setAttribute('role','alert');
          error.textContent=tr('Předvolbu se nepodařilo uložit. Zkus to znovu.','Could not save preference. Try again.');
          options.append(error);
        }
        throw e;
      }finally{saving=false;if(saveButton?.isConnected)saveButton.disabled=false;}
    }});
  }
  function openGlobal(d,save,valid){
    const p=d.preferences;
    if(typeof p?.enabled!=='boolean'||!validMinutes(p.minutes))throw Error('INVALID_PREFERENCE');
    const on=d.deliveryActive?tr('Zapnuto','On'):tr('Zapnout po aktivaci doručování','Enable when delivery is activated'),off=tr('Vypnuto','Off');
    openSettings(tr('Google – předvolby upozornění','Google – reminder preferences'),[
      {klic:'enabled',popisek:tr('Automatické upozorňování','Automatic reminders'),hodnota:p.enabled?'on':'off',zobrazeni:p.enabled?on:off,moznosti:[option('on',on),option('off',off)]},
      minuteRow(String(p.minutes))
    ],async v=>{const parsed=parseChoice(v.minutes);if(parsed.mode!=='custom'||!['on','off'].includes(v.enabled))throw Error('BAD_REQUEST');await save({enabled:v.enabled==='on',minutes:parsed.minutes});},valid,d.deliveryActive===true);
  }
  function openEvent(d,save,valid){
    const p=d.preferences,o=d.override;
    if(typeof p?.enabled!=='boolean'||!validMinutes(p.minutes)||!o||!['default','off','custom'].includes(o.mode)||(o.mode==='custom'&&!validMinutes(o.minutes))||previewAt(d.startAt,p.minutes)===null)throw Error('INVALID_PREFERENCE');
    const fmt=n=>formatted(d.startAt,n);
    const def=tr('Výchozí: ','Default: ')+(p.enabled?fmt(p.minutes):tr('vypnuto globálně','globally off'));
    const extra=[option('default',def),option('off',tr('Bez upozornění','No reminder'))];
    openSettings(tr('Upozornění tohoto výskytu','Reminder for this occurrence')+(p.enabled?'':tr(' (globálně vypnuto)',' (globally off)')),[
      minuteRow(o.mode==='custom'?String(o.minutes):o.mode,{startAt:d.startAt,extra,format:fmt})
    ],async v=>await save(parseChoice(v.minutes)),valid,d.deliveryActive===true);
  }
  window.LubaNoteGoogleReminderPrefsGC10=Object.freeze({openGlobal,openEvent});
})();
