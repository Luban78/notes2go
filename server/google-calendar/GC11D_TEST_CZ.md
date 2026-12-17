# GC11D – stav pozvánky v Plánu

Google Calendar událost dostane pouze příznak `declined` podle RSVP hosta s
`self: true` (kopie daného kalendáře). Žádný seznam hostů, e-maily ani nové
OAuth scope. Odmítnutá pozvánka zůstává viditelná v obou agendách, má
přeškrtnutý a ztlumený název a popisek Odmítnuto. Není to dokončený úkol.

Stejný predikát používá stávající alarmová projekce. Odmítnutý výskyt se
neposílá v následujícím úplném snapshotu, Android odstraní budoucí alarm.
Výjimka/předstih se nemaže; při přijetí se další projekce obnoví, pokud je
výskyt ještě časově způsobilý. Jiný host, který odmítl, vlastní alarm neruší.
Při výpadku Google/FCM zůstává omezení GC10B (stará projekce až do úspěšného
přenosu). Jestliže je tatáž pozvánka přijata v jiném zvoleném kalendáři,
je tento zdroj nadále způsobilý pro alarm. Neprovádíme změnu RSVP v LubaNote.

Bez SQL, bez změny konfigurace, bez nového oprávnění. Nasadit dva soubory
funkce (index.ts + gc10b.mjs) společně a vytvořit novou APK. Host deploy
skript používá stávající GC10C ochranu/lock, testuje před výměnou,
zálohuje oba soubory a při chybě se je pokusí obnovit. Nevypíná pilot.
Během nasazení neprovádět migraci.

Ruční ověření: v Google odmítnout budoucí testovací pozvánku; obnovit
Plán (případně se vrátit do něj), ověřit přeškrtnutí v detailu dne i
kalendáři. Po úspěšném alarmovém ticku a FCM přenosu ověřit zrušení alarmu.
Znovu přijmout, obnovit Plán, ověřit běžný název a původní předstih.
Zopakovat při dovolené a u jiného hosta s odmítnutou účastí. Beze změny
běžné LubaNote připomínky. Testy v Node ověřují projekci a UI logiku;
živé doručení a Android vykreslení musí ověřit uživatel.
