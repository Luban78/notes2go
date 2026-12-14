# GC3 – test připojení účtu
GC2 běží na LubaServeru PROD. GC3 přidává pouze nastavení; žádné nové položky Plánu ani alarmy.
- Testovat s aktivním backendem LubaServer PROD a vlastním osobním testovacím účtem.
- Nastavení > Google Calendar a Tasks: připojit účet, v APK se musí otevřít systémový prohlížeč; v PWA/PC samostatná karta po kliknutí na odkaz. Po callbacku návrat do původní aplikace, Obnovit účty.
- Vybrat zdroje: uložit kalendáře a seznamy zvlášť. Znovu otevřít nastavení a ověřit výběr. Připojit druhý osobní testovací účet, ověřit oddělení a odpojení.
- Offline, odhlášení, změna účtu LubaNote během požadavku, zavření sekce, zamítnutí OAuth, propadnutí souhlasu: nesmí zůstat data cizího účtu. Odpojení nemaže Google data. Zrušení Google souhlasu v Google účtu je samostatná akce.
- Před připojením firemního účtu získat souhlas jeho správce. Google consent Testing může vyžadovat nové připojení po 7 dnech.
- Test APK build, PWA/PC a původní FCM. Přidání Google zdrojů do Plánu bude až GC4.
- UI GC3 je česky a anglicky (SK dočasně česky, ostatní jazyky anglicky).
