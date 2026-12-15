# GC10C – první migrační ochrana Google alarmů

LubaServer používá interní SUPABASE_URL http://api-gw:8000 (Envoy). Runner nyní podporuje i Kong, ale pouze na základě skutečného Docker aliasu ve společné síti stejného Compose projektu. Nevyžaduje změnu brány ani veřejnou URL, nepovoluje HTTP přesměrování service-role klíče.

Před tickem čte existující Control Point (NORMAL, aktivní backend lubaserver, cutover_enabled=false), stav Migration Manageru IDLE a skutečný stav DB freeze. Chybějící/neočekávaný stav blokuje běh. --check-only neodesílá požadavek a nevyžaduje zapnutý pilot. Runner sám nespouští cron. Při jakékoli budoucí migraci je nutné nejdřív vypnout periodickou úlohu a počkat na dokončení případného rozpracovaného ticku/lease. Tato kontrola nenahrazuje transakční koordinaci s Migration Managerem.

## Před dalším PREPARE / VERIFY / CUTOVER
**Plná migrace Google integrace dosud NEOVĚŘENA.** Stávající migrace pracuje s public tabulkami, ale data a schéma nejsou totéž. Nepoužívat produkční CUTOVER jako test.
- GC1/GC2 účty, GC10A preference a výjimky musí být přenositelné se stejnými auth UUID a RLS/ACL. Šifrované refresh tokeny vyžadují stejný AES klíč, OAuth klient a kompatibilní redirect. Tajné klíče nepřenášet v databázovém dumpu či Git; použít bezpečnou konfiguraci cíle.
- GC10B capability zařízení, scan state a lease jsou provozní metadata, ne uživatelské preference. Rozhodnout životní cyklus a obnovu registrací při migraci; zkontrolovat FCM vazby a neaktivní lease. Neupravovat automaticky seznam filter-public-local bez kontroly apply-public FK a VERIFY.
- Schema Sync --check na Cloudu/VPS; zvlášť posoudit novou SECURITY DEFINER RPC a FK. Bez shodného schématu nemá PREPARE pokračovat. Neprovádět --apply bez kontroly.
- Nasazení Edge Functions, FCM, Google callback, worker a tajné env na cíli; dynamický výběr aktivního backendu v klientovi (GC3/GC4 jsou zatím pevně PROD LubaServer). Ověřit i ochranu serverových zápisů během freeze; nepředpokládat, že service_role respektuje klientské RLS.
- Koordinované zastavení starého workeru a vyprázdnění in-flight lease před PREPARE, ochrana před starými FCM snapshoty a znovuregistrace APK po přepnutí, start jediného workeru na novém backendu po NORMAL. Stejné v opačném směru a rollbacku. Vyžaduje samostatný test obou směrů.
- Nepřidávat Google integraci na živý Cloud/VPS ani neprovádět PREPARE/CUTOVER pouze pro tento test.
