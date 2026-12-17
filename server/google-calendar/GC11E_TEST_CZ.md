# GC11E – mazání vlastní opakované Google události

Menu Inboxu, který je opakovaná událost, nově nabídne Smazat opakovanou událost,
pokud je běžná událost v uživatelem vlastněném vybraném kalendáři, má souhlas
k zápisu a projde serverovou ochranou (bez dalších účastníků, hostů, konferencí,
příloh, zámku). Běžné GC11B úpravy ani GC11C dovolená se nemění. Neumožňujeme
úpravu opakování, přesun a mazání cizích pozvánek.

Po načtení instance a mateřské události server vrátí dostupné rozsahy.
Žádný není výchozí. Potvrzovací tlačítko se odemkne až zvolením rozsahu.
- Pouze tento výskyt: DELETE přesné ID instance.
- Tento a všechny následující: u bezpečného jednoduchého RRULE nastaví
  konec pravidla (UNTIL) těsně před původní začátek vybrané instance, v UTC
  u časované události a předchozí datum u celodenní události. Pokud jde
  o první výskyt jednoduché série, DELETE mateřské události.
- Všechny výskyty: DELETE mateřské události, včetně minulosti.
  Série se neprochází a nemaže po jednotlivých instancích.

Bulk kontrola vyžaduje úplný seznam neexpandovaných položek podle iCalUID
a bezpečné aktivní výjimky. Složitá pravidla (COUNT, více RRULE, RDATE,
EXDATE), přesunuté vybrané výskyty a výjimky přesahující hranici nelze
bezpečně zkrátit; možnost se proto nenabídne. Výpadek nebo neúplný seznam
nesmí zpřístupnit bulk rozsah. Mutation znovu načte oba objekty, kontroluje
scope, souhlas a oba ETagy, aktuální práva, výběr kalendáře, stav freeze.
Žádné změny OAuth, SQL ani alarmového workeru: po úspěšném úplném GC10B
snapshotu a doručení do APK odpadnou alarmy zrušených výskytů.

Nasazení: nový `deploy-gc11e.sh`, stejná migrační ochrana a lock jako GC11D;
záloha a společná aktualizace pouze index.ts + gc11b.mjs. APK následně
vytvořit z větve google-kalendar. Živý Google API, skutečné doručení a Android
render zatím neověřeny.

Test v soukromém kalendáři: vytvořit v Googlu testovací denní událost bez
hostů; ověřit jednotlivý výskyt, ponechání předchozích při zkrácení,
a smazání celé testovací série. Včetně kontroly příštího naplánovaného
alarmu. Skutečné pracovní pozvánky nebo reálná série nejsou testovací data.
