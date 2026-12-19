---
name: web-compliance-audit
description: Audit webu podľa checklistu 20 vecí, aby web neriskoval pokuty a žaloby (súkromie/GDPR, cookies, obchodné podmienky, vrátenie tovaru, súhlasy vo formulároch, minimum údajov, analytika, vložený obsah tretích strán, prístupnosť, alt texty, kontrast, ovládanie klávesnicou, popisky tlačidiel, falošné recenzie, nepodložené tvrdenia, identifikácia firmy, autorské práva k obrázkom, miestne zákony). Použi pri žiadosti o právnu/compliance kontrolu webu, "či nás nemôžu žalovať", GDPR, cookies lišta, prístupnosť alebo pred spustením webu a predajom.
---

# Web compliance audit (20 vecí)

Výstup nie je právne poradenstvo. Skill nájde to, čo vidno v kóde a obsahu, a vyznačí, čo musí posúdiť právnik alebo majiteľ. Nikdy nevymýšľaj právne texty, IČO, adresy, certifikáty ani recenzie. Chýbajúce údaje označ ako **TODO pre majiteľa**.

## Postup

1. Zisti, ako web vzniká. Ak sa HTML generuje (napr. `tools/gen.py`, `scripts/build-*.mjs`), opravy rob v generátore a stránky vygeneruj znova.
2. Spusti automatickú kontrolu:
   `python3 .claude/skills/web-compliance-audit/scripts/scan.py <priečinok s HTML>` (napr. `public` alebo koreň repa). Vypíše nálezy v Markdowne.
3. Prejdi ručne zvyšok checklistu nižšie. Skener nájde len mechanické veci (chýbajúce `alt`, cudzie domény, štítky), nie správnosť textov.
4. Zapíš výsledok ako tabuľku: položka, stav (OK / Chýba / Posúdiť / Netýka sa), nález s odkazom na súbor a riadok, odporúčaná oprava.
5. Opravy rob až po schválení majiteľom. Rozlišuj: (a) technické opravy, ktoré môžeš urobiť sám (alt, štítky, kontrast, odkazy v pätičke), (b) texty, ktoré treba overiť právnikom alebo doplniť údajmi majiteľa.

## Checklist

**Dokumenty a súhlasy**
1. **Zásady ochrany súkromia.** Správca (kto), aké údaje, účel, právny základ, doba uchovávania, príjemcovia a spracovatelia (hosting, e-mail, platby), práva dotknutej osoby, kontakt, právo podať sťažnosť na Úrad na ochranu osobných údajov SR. Odkaz v pätičke na každej stránke.
2. **Obchodné podmienky.** Len ak sa niečo predáva alebo objednáva. Predávajúci, cena vrátane DPH, platba, dodanie, reklamácie, riešenie sporov.
3. **Zásady cookies.** Zoznam cookies a podobných technológií (aj localStorage), účel, doba.
4. **Súhlas s cookies.** Súhlas treba pre všetko okrem nevyhnutných (analytika, marketing, vložený obsah, ktorý nastavuje cookies). Tlačidlá "Prijať" a "Odmietnuť" rovnako viditeľné, nič nepredvyplnené, nič sa nenačíta pred súhlasom. Ak web nepoužíva nič okrem nevyhnutného, lišta netreba, ale to musí platiť (over v kóde aj v sieťových požiadavkách).
5. **Vrátenie, odstúpenie, reklamácie.** Pri predaji spotrebiteľovi: poučenie o odstúpení do 14 dní, vzorový formulár, výnimky pre digitálny obsah so súhlasom spotrebiteľa, reklamačný poriadok.
6. **Súhlas vo formulároch.** Pri každom formulári, ktorý zbiera osobné údaje: informácia, na čo sa údaje použijú, odkaz na zásady, pri marketingu a čakacích zoznamoch samostatný nepredvyplnený súhlas. Skrytá pasca na roboty (honeypot) a ochrana pred spamom.
7. **Len potrebné údaje.** Formulár nežiada viac, než treba (telefón, adresa, dátum narodenia bez dôvodu). Údaje sa nezbierajú "pre istotu".
8. **Analytika a sledovanie.** Google Analytics, Meta Pixel, Hotjar, Vercel Analytics a pod. Ak sú, musia byť v zásadách a (ak používajú cookies alebo osobné identifikátory) za súhlasom. Radšej analytika bez cookies.
9. **Vložený obsah tretích strán.** Fonty z Google, YouTube, mapy, widgety, CDN. Každá cudzia požiadavka posiela IP adresu návštevníka. Uprednostni vlastný hosting fontov, režim bez cookies (youtube-nocookie) alebo vloženie až po kliknutí. Uveď v zásadách.

**Prístupnosť**
10. **Prístupnosť celkovo.** Semantické nadpisy (jeden `h1`), `lang`, skip link, viditeľný focus, ovládanie bez myši. Pri e-shopoch a službách pre spotrebiteľov sa v EÚ uplatňuje Európsky akt o prístupnosti (overiť výnimky pre mikropodniky).
11. **Alt texty.** Každý obsahový obrázok má popisný `alt`, dekoratívny má prázdny `alt=""`.
12. **Farebný kontrast.** Text aspoň 4,5:1 (veľký text 3:1), aj pri stavoch hover a disabled a na obrázkoch.
13. **Formuláre ovládateľné klávesnicou.** Každé pole má `<label>`, poradie tabulátora dáva zmysel, chyby sa oznámia textom, nie len farbou.
14. **Jasné popisky tlačidiel a odkazov.** Nie "Klikni sem". Ikonové tlačidlá majú `aria-label`.

**Obsah a tvrdenia**
15. **Falošné recenzie.** Zmaž vymyslené alebo nezdokladované recenzie, hodnotenia a počítadlá. Ukážkový text nesmie vyzerať ako skutočný zákazník.
16. **Nepodložené tvrdenia.** "Najlepší", "č. 1", "100 % bezpečné", "certifikované", "garantujeme", čísla ("500 spokojných klientov"). Každé musí byť doložiteľné, inak preformulovať.
17. **Údaje o prevádzkovateľovi.** Obchodné meno, sídlo, IČO, DIČ (alebo IČ DPH), zápis v registri, kontakt, pri regulovaných činnostiach orgán dozoru. Dostupné z každej stránky (päta alebo samostatná stránka).
18. **Autorské práva k obrázkom.** Zdroj a licencia každej fotky, ikony, fontu a skriptu. Fotky osôb len so súhlasom. Screenshoty cudzích produktov a logá klientov len s oprávnením.

**Právny rámec**
19. **Platné miestne zákony.** SR/EÚ: GDPR a zákon č. 18/2018 Z. z., zákon o elektronických komunikáciách (cookies, marketing e-mailom), zákon o ochrane spotrebiteľa a o spotrebiteľských zmluvách na diaľku, zákon o e-commerce, prístupnosť. Ak cieľ publika presahuje SR, over aj tamojšie právo.
20. **Ostatné právne riziká.** Newsletter a čakacie zoznamy (súhlas, odhlásenie jedným klikom), logá a názvy tretích strán (ochranné známky), kopírovaný text, odkazy na nelegálny obsah, ochrana maloletých, licencie knižníc, bezpečnosť formulárov (rate limit, validácia na serveri), bezpečnostné hlavičky.

## Zásady pre opravy

- Najprv zmeň to, čo je objektívne chyba (alt, štítky, kontrast, chýbajúci odkaz na zásady).
- Pri textoch zásad a podmienok upravuj len fakty zo skutočného stavu webu (aké údaje formulár zbiera, ktorú službu na e-mail používa). Neprepisuj právnu argumentáciu bez právnika.
- Po zmene spusti skener znova a uveď v správe, čo sa zlepšilo a čo ostáva na majiteľovi.
