# GC11A – dobrovolné oprávnění Calendar write

GC11A ještě neobsahuje žádné mutace v Google Calendar ani Tasks, tlačítko + ani Plán se nemění. Rozšíření se aktivuje samostatně u připojeného účtu. Nové účty jsou read-only. Tasks jsou stále read-only. Skutečné Google API zápisy v GC11B musí kontrolovat aktuální rozsah tokenu a přístupovou roli daného kalendáře, nikoli pouze příznak calendar_write_granted. Příznak je informace o posledním výslovném souhlasu, může zastarat po revokaci oprávnění.

## Před testem
Google Cloud Console > Google Auth Platform > Data Access přidat https://www.googleapis.com/auth/calendar.events; ponechat všechny původní scopes, OAuth klient, redirect a test users. Firemní účet jen se souhlasem správce. Neodpojovat již funkční účty. Zatím jen soukromý účet.

## Nasazení
1. APK workflow po commitu musí projít. Server zatím GC10C.
2. GC11A_schema.sql pouze přidává 3 nullable sloupce; žádné nové tabulky, žádné změny ACL nebo mazání dat. Nutné zahrnout do budoucího Schema Sync.
3. Záloha funkce, zastavit souběh ticku při nasazení pomocí stejného flock; kopírovat index.ts a gc11a.mjs, ponechat gc10b.mjs a compose overrides/env včetně aktivního pilotu. Restart jen functions. Ověřit GET FCM 405, unauth POST Google 401 a ruční tick.
4. V APK Settings > Google obnovit účty: dosavadní čtení a alarmy fungují. Na soukromém účtu kliknout Povolit úpravy událostí, potvrdit vysvětlení, na Googlu vybrat stejný účet. Po návratu obnovit účty. UI má zobrazit udělený souhlas a zachovat vybrané zdroje, účet, předvolby.
5. Ověřit odmítnutí souhlasu, jiný účet v chooseru a opakovaný callback; nesmí přepsat původní řádek ani přidat jiný účet. Pokud Google nevrátí nový refresh token, integrace neohlásí úspěch a lokálně ponechá starý grant; Google může nezávisle změnit platnost tokenů. Neprohlašovat, že odmítnutí vždy zaručí platnost starého tokenu. Při RECONNECT_REQUIRED znovu připojit stejný účet.
6. Re-test Google alarm a běžná připomínka. Žádné skutečné události neupravujeme.
7. Přenositelnost GC10C stále nehotová; Cloud/VPS zatím bez ověřené podpory. Před produkční migrací explicitní schema check a migrační test v obou směrech.
