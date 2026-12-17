# GC11F – vytváření a úpravy osobního opakování

V běžném G editoru je nové pole Opakování (výchozí Neopakovat), dostupné
s podporou aktuálního serveru a vybraným vlastním kalendářem. Denně,
pracovní dny po–pá, týdně ve stejný den, měsíčně ve stejný den pokud
existuje, ročně ve stejný den/měsíc. Interval 1–99, bez konce / do data
včetně / po 1–999 výskytech. Celodenní i časované série. Časované
recurrence používá platné IANA pásmo zařízení při vytvoření a původní
pásmo série při úpravě. UNTIL u času je v UTC odvozený z konce lokálního
dne včetně DST; u celodenní události je datum. Server sestaví RRULE ze
strukturovaných omezených hodnot, nikoli libovolného klientského řetězce.
Nová akce createRecurringEvent zabraňuje tichému vytvoření jednorázové
události starším backendem.

V menu vlastní opakované události: Upravit opakovanou událost, Upozornění,
Smazat opakovanou událost. Před editací se znovu načte instance a její
master; uživatel explicitně vybere výskyt nebo celou sérii (včetně
minulosti). Jednotlivý výskyt se patchuje podle jeho ID bez změny
recurrence či originálního začátku. Celá série pouze u známého pravidla a
úplného seznamu bez výjimek, aby úpravou nezmizely výjimky ani neožily
smazané výskyty. Při pouhé úpravě názvu/popisu se původní RRULE nemění.
Celodenní režim existující série/výskytu neměníme. Libovolné vlastní
kombinace dnů týdne, neznámé složité RRULE, úprava hostů a rozdělení
série "tento a následující" na dva mastery jsou mimo tuto etapu;
nepokoušíme se napodobit rozdělení dvěma netransakčními zápisy.
GC11E mazání je zachováno; COUNT a neznámá pravidla nadále nemají
bezpečné zkrácení GC11E.

Práva vlastníka vybraného kalendáře, souhlas a aktuální scope OAuth,
čtení aktuálních ETagů instance i masteru, DB freeze, If-Match, bez
hostů/konferencí/příloh. Nová pravidla nemění SQL, OAuth ani alarm worker.
Po změně stejného výskytu je zachována alarmová identita podle iCalUID
a originalStartTime; alarmový worker aktualizuje čas/zrušení po dalším
úspěšném úplném snapshotu a doručení do APK.

Deploy: deploy-gc11f.sh, GC10C lock a migrační ochrana, záloha a společná
aktualizace pouze index.ts + gc11b.mjs. Nová APK. Živé chování Google
API a Android render/doručení ověřit na soukromé testovací sérii, ne na
pracovním kalendáři: vytvořit časovanou denní a celodenní týdenní sérii;
ověřit několik výskytů a konec v Googlu. Upravit nejdřív celou sérii
(změnit název a interval), poté přesunout jediný budoucí výskyt a ověřit
ostatní výskyty a alarm. Prověřit pracovní dny, DST, COUNT, jednotlivé
GC11E mazání a běžné LubaNote připomínky.
