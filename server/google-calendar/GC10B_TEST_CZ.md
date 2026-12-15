# GC10B — pilot doručování APK

**Výchozí stav je vypnuto.** GC10A a GC10B SQL migrace jsou aditivní, FCM funkce a tabulky existujících poznámek zůstávají beze změny. Tato změna rozšiřuje existující Android plánovač a doručenou frontu; nevytváří druhou Android kategorii. Nový typ FCM zprávy stará APK ignoruje. Google Calendar i Tasks nadále jen čtení, zápis až GC11.

## Doručování
- Uživatel musí zapnout globální předvolbu. Vypnutí je hlavní přepínač pro všechny výjimky. Výchozí předstih 10 minut, 5/10/15/30 nebo 1–1440; per-výskyt default/off/custom.
- Server každou minutu čte vybrané kalendáře v úplných stránkách. Vypočítá alarmy pro následujících 90 minut, s ohledem na předstih až 24h. Již splatné položky zůstávají v přehledu do začátku události, nový příjem má nejvýše 10minutovou toleranci; po začátku porady se nezvoní. Bez automatických alarmů celodenních/workingLocation/odmítnutých událostí ani date-only Tasks.
- Přenos změn ihned při příští úspěšné kontrole, jinak opakování každých 5 minut. Revize a úplný snapshot rozdělený do částí zabraňují opakovanému zazvonění a zpracování neúplných dat. Přesuny/zrušení zachytí až úspěšná kontrola a přenos. Při chybě Google API se neposílá neúplný prázdný seznam. Již plánované alarmy mohou zůstat zastaralé, dokud není obnoveno spojení.
- Pilot limity: 10 uživatelů s předvolbami, 12 kalendářů na uživatele, 80 výskytů v projekci, 500 výjimek, 20 zařízení. Překročení limitu se hlásí jako chyba, ne tichým ořezem. FCM přijetí serverem není potvrzením doručení zařízení; Android přesné alarmy, povolení notifikací, síť a systémové omezení stále platí.
- Firebase přenos obsahuje jen zkrácený název události a čas začátku/alar­mu, anonymizovaný identifikátor; žádné popisy/hosty/e-maily. Nastavení výslovně upozorňuje na tento přenos. Firemní data používat pouze se souhlasem správce. PWA/PC zatím nastavují předvolby, ale nedostávají Google push.
- Současné běžné note FCM zprávy nepřijímají rezervované Google ID. Vlastnictví Google projekce je navázáno na přihlášený LubaNote účet; změna či ztráta účtu odstraní pouze Google alarmy. Note sync handoff je nepřebírá ani neruší. Klepnutí otevře Plán na datu události, ne editor poznámek.

## Nasazení – až po úspěšném APK buildu
1. Ponechat stávající funkci a compose env jako zálohu. Spustit SQL GC10A_schema.sql, pak GC10B_schema.sql s ON_ERROR_STOP=1. Neprovádět DROP.
2. Do již používané složky volumes/functions/lubanote-google-calendar zkopírovat index.ts A gc10b.mjs ze stejného commitu. Aktualizovat pouze compose.google-calendar.yml. Ponechat všechny stávající compose overrides a původní env klíče, včetně FCM. Nepřepisovat klíče.
3. Nejdřív nasadit s GOOGLE_REMINDER_GC10B_ENABLED=false; znovu vytvořit jen functions se všemi původními overrides. Ověřit Calendar/Tasks, FCM GET 405 a běžné LubaNote oznámení. Zmizí workingLocation.
4. Novou APK přihlásit do LubaNote, ověřit Google předvolby. Po souhlasu s pilotem nastavit GOOGLE_REMINDER_GC10B_ENABLED=true v existujícím server-only env, obnovit pouze functions.
5. Ověřit místní tick skript ručně: python3 GC10B_tick.py --functions-container <skutečný název nebo ID functions>. Skript vyžaduje docker přístup a interní SUPABASE_URL http://kong:8000; jinak skončí bezpečně, bez použití veřejné URL. Po úspěchu přidat do uživatelova crontabu minutové spuštění s flock, absolutními cestami a výpisem pouze počtů. Nezakládat duplicitní úlohu. Pravidelný tick se neinstaluje automaticky.
6. V Google nastavení zapnout upozornění, uložit 5 min, ověřit stav po další kontrole. V soukromém kalendáři vytvořit zkušební schůzku za 15 min. Zamknout telefon, ověřit čas a jediný zvuk; pak přeplánovat jinou schůzku, zrušit třetí, vyzkoušet globální OFF a výjimku. Ověřit zachování existujících připomínek (také běžný sync, restart, odhlášení/přihlášení, 9+ doručených). Žádný force-stop Androidu: ten může blokovat příjem FCM i alarmy.
7. Při vypínání pilotu nejprve uložit globální OFF a ověřit úspěšný prázdný snapshot na zařízení; teprve poté vypnout cron/env. Pokud server/FCM nefunguje, vypnutí na serveru nemusí okamžitě odstranit dříve naplánované alarmy; odhlášení v APK zruší Google záznamy lokálně. Do potvrzení všech testů ponechat upozornění v Google Kalendáři.

**Nativní APK a živý server vyžadují skutečné testy.** Kontroly čisté projekce a statické kontroly zdrojů nejsou důkazem doručení.
