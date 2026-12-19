---
name: hjelpetekster
description: Konvensjon for hjelpetekst-ikon (?) på hver side i SiteDoc, inkl. sidestatus-tabell over hvilke sider som har hjelpetekst.
sist_verifisert_mot_kode: 2026-05-02
---

# Hjelpetekster per side

Hver side i SiteDoc skal ha en hjelpetekst tilgjengelig via hjelp-ikonet (?) øverst til høyre. Hjelpeteksten bygges når siden bygges, og oppdateres når siden endres.

**Referanseimplementasjon:** Kontakter-siden (`/oppsett/brukere`) med tre faner.

```tsx
<HjelpKnapp>
  <HjelpFane tittel="Hva er dette?">
    <p>Forklaring av siden...</p>
  </HjelpFane>
</HjelpKnapp>
```

## Når en ny side bygges

1. Lag hjelpetekst i samme PR — ikke i en separat oppgave
2. Minimum: hva siden er til for (én setning), hvem som kan bruke den (rolle-krav), viktigste handlinger
3. Bruk eksempler med norske navn (Ola, Trude, Per) — ikke abstrakte beskrivelser

## Når en eksisterende side endres

1. Oppdater hjelpeteksten i samme PR
2. Sjekk at begreper stemmer med nye navn
3. Hvis siden rename-es: hjelpeteksten rename-es samtidig

## Konsistente begreper

- "Faggruppe" — en deltaker i dokumentflyten på et prosjekt (Byggherre, Tømrer, Elektro). ALDRI "Entreprise"/"Enterprise"/"Part". Engelsk: "Trade group". Prisma: `Faggruppe`, DB: `dokumentflyt_parts`
- "Dokumentflyt" — rute mellom to faggrupper (bestiller → utfører → godkjenner). DB: `Dokumentflyt`
- "Firma" — selskapet som eier SiteDoc-kontoen (A.Markussen AS). DB: `Organization`
- "Firmamodul" — modul som gjelder hele firmaet på tvers av prosjekter (Timer, Maskin, Kompetanse, Planlegging)

## Sidestatus ?-ikon

Hvilke sider som har `?`-hjelp er utledbart fra koden — en håndført tabell råtner
(sto med 7 sider feilmerket ❌ mens de faktisk hadde `HjelpKnapp`). Kjør i stedet:

```bash
# Sider MED ?-hjelp:
grep -rl "HjelpKnapp" apps/web/src/app --include=page.tsx | sort

# Sider UTEN (kandidater for å legge til):
comm -23 \
  <(find apps/web/src/app -name page.tsx | sort) \
  <(grep -rl "HjelpKnapp" apps/web/src/app --include=page.tsx | sort)
```

`HjelpKnapp` (eksportert fra `apps/web/src/components/hjelp/HjelpModal.tsx`) er
kilden — er den importert og rendret på siden, har siden `?`-hjelp.

## Mobil: Søk (`apps/mobile/app/sok/index.tsx`)

Mobil har `HjelpIkon` (`apps/mobile/src/components/HjelpIkon.tsx`, se § Mobil: Tillegg og Utlegg), men søkeskjermen bruker
den ikke ennå; teksten under er vedtatt hjelpetekst for søkeskjermen.

- **Hva er dette?** Søk i hele prosjektet fra ett felt. Skriv minst to tegn og trykk Søk. Åpnes fra søke-ikonet på
  Hjem og i Mapper, eller fra raden «Søk … i hele prosjektet» under søkefeltet i oppgave-, sjekkliste- og HMS-lista
  (da er lista du kom fra valgt, og teksten er tatt med).
- **Alle · Mapper · Sjekklister · Oppgaver · HMS:** «Alle» viser treff fra alle fem, med de ti første i hver gruppe.
  Trykk på en gruppe for å se alle treffene der.
- **Mapper** søker i teksten inni dokumentene. Trykk et treff for å lese stedet i dokumentet; pilene går mellom
  treffene, og «Åpne dokumentet» viser hele fila. Krever nett.
- **Sjekklister og oppgaver** søker på nummer, tittel og mal — ikke på det som er fylt ut. Uten nett søkes den
  lagrede versjonen på telefonen (for eksempel finner Ola oppgave «OPP12» selv i kjelleren uten dekning).
- **HMS** søker i avvik, SJA og RUH samtidig; hvert treff viser hvilken type det er. Også uten nett.

## Mobil: Filter og sortering i sjekkliste-, oppgave-, innboks- og HMS-lista (`FilterOgSorteringSheet.tsx`)

Trakt-arket har ikke `HjelpIkon` ennå; vedtatt tekst, brukes når arket får ikonet.

- **Hva er dette?** Snevre inn og ordne lista. Bare valg som finnes i lista vises.
- Gjelder sjekklister, oppgaver og innboksen (innboksen har ikke prioritet).
- **Ballen hos meg:** viser bare dokumenter der du eller gruppa di har ballen nå. Krever nett og at lista er hentet
  fra serveren — uten dekning, eller mens lista viser den lagrede versjonen, er bryteren skjult.
- **Sortering:** opprettet, sist endret, sendt, frist, nummer, emne eller navn — sendt, frist, nummer og emne vises
  bare når lista har slike verdier. Trykk en brikke for å sortere på den; trykk igjen for å snu retningen, tredje trykk fjerner den.
  Velg opptil tre for å sortere videre innenfor like verdier («Frist ↑, deretter Nummer ↓»). Dokumenter uten verdi
  havner sist. Hjelpelinja i arket: «Trykk igjen for å snu · tredje trykk fjerner». Aktiv sortering vises som egen
  brikke over lista; trykk den for å gå tilbake til nyeste først. Under søk sorteres treffene etter relevans.
- **Hva:** emne (også «Uten emne»), mal og — for oppgaver — prioritet.
- **Når:** frist (har frist, ingen frist, forfalt — avsluttede og avbrutte regnes ikke som forfalt) og periode. Velg
  først hvilken dato perioden gjelder — opprettet, sendt, godkjent eller lukket (bare datoene lista har) — så tidsrom.
  Chipen over lista sier hvilken, f.eks. «Sendt: Siste uke». (M-pakke 2026-11-04)
- **Hvem:** hvem som opprettet det, mottaker/ansvarlig, bestiller- og utførerfaggruppe, og hvem som sendte, godkjente,
  lukket eller fylte ut. «Utfylt av» treffer alle som har fylt ut noe i dokumentet, ikke bare den siste.
- **Hvor:** område, tegning og dokumentflyt. Byggeplass velges med chipen over lista, ikke her.
- Aktive filtre vises som chips over lista; trykk × for å fjerne ett, eller «nullstill filter» for alle.

## Mobil: Prosjektkortet (`app/timer/[id]/kort/[projectId].tsx`, 36c-kort)

Kortskjermen har ikke sidehjelp ennå; overskriftene «Tillegg» og «Utlegg» på kortskjermen har `HjelpIkon` (se § Mobil: Tillegg
og Utlegg). Vedtatt tekst for kortskjermen:

- **Hva er dette?** Ett kort = arbeid, maskiner, varer, tillegg og utlegg på ett prosjekt, én byggeplass og ett underprosjekt den dagen.
- **Endre kort:** flytter hele kortet til et annet prosjekt, en annen byggeplass eller et annet underprosjekt. Finnes
  et kort med det du velger fra før, står de som to kort, hver med sin beskrivelse; overlapper tidene, må de rettes først
  (endret 2026-11-16, Kenneth: «sjekk om tidspunkter kolliderer, hvis ikke registrer hver for seg»). Tillegg og utlegg følger kortet; reise blir liggende på dagen. Får ikke telefonen flyttet
  varene på serveren, blir timene flyttet og varene stående på det gamle kortet — trykk «Endre kort» der en gang til.
- **Slett kort:** sletter arbeid, maskiner, varer, tillegg og utlegg på kortet. Reise beholdes. Er det dagens siste kort, blir dagsseddelen stående som tomt utkast.
- Begge knappene finnes bare mens dagsseddelen er utkast eller returnert. Varer som alt er sendt, må endres på serveren —
  uten dekning er knappene sperret.

## Mobil: Kort-id og fraværskort (kort-id-spec § 8.2, ordre c, 🟡 ikke merget)

Ingen ?-tekst; knappene forklarer seg selv (i18n, 15 språk):
- **«Del til eget kort»** (`timer.bekreftDag.kort.delTilEgetKort`) i Bekreft dag: «Tiden før klokkeslettet blir i dette kortet. Tiden etter blir et nytt kort på samme prosjekt, med egen beskrivelse.» (`delTekst`). −/+ i firmaets tidsrunding, «Del kl. {kl}». «Slå sammen igjen» (`slaaSammen`) angrer før lagring (🟢 Kenneth 2026-11-16).
- **«+ Fravær»** (`timer.fravaerKort.leggTil`) på dagskortet og i Bekreft dag: fraværskort uten prosjekt — fraværsart, timer (forhåndsutfylt med resten av dagsnormen; tomt når normen er ukjent eller brukt opp) og beskrivelse (påkrevd, F4). −/+ går i firmaets tidsrunding, uten runding 0,5 t (🟢 Kenneth 2026-11-16). Sperretekster `timer.fravaerKort.sperret.*`.
- **«Flytt til nytt kort»** (`timer.kortValg.flyttNyttKort`) i «Flytt raden»: raden får et nytt kort, også når prosjekt, byggeplass og underprosjekt er de samme som et kort som finnes. Vises bare for timerrader, og bare når det gir en forskjell.
- **«Endre kort»** til et prosjekt som alt har kort: kortet beholder sin id og står som eget kort med sin egen beskrivelse. Overlapper tidene, vises samme feiltekst som når en rad lagres (`timer.feil.overlapp`). Ingen merknad om sammenslåing (fjernet, Kenneth 2026-11-16).

## Mobil: Tillegg og Utlegg (`HjelpIkon`, Bekreft dag + prosjektkortet)

`HjelpIkon` (`apps/mobile/src/components/HjelpIkon.tsx`) er mobilens ?-ikon: står ved overskriften det forklarer, trykk
åpner et ark med tittel og tekst. Brukt ved «Tillegg» og «Utlegg» i Bekreft dag (`BekreftDagLonnUtlegg.tsx`) og i
kortskjermen (`app/timer/[id]/kort/[projectId].tsx`, spec tillegg-utlegg-prosjektkort, 🟡 `feat/timer-tillegg-utlegg-kort`). Tekstene ligger i i18n (`hjelp.tillegg.*`, `hjelp.utlegg.*`, 15 språk).

- **Tillegg** (`hjelp.tillegg.tekst`, Kenneths tekst): «Tillegg er lønn du har krav på i tillegg til timelønnen, fordi
  arbeidet ble gjort under bestemte forhold. Eksempler: smusstillegg, høydetillegg, kosttillegg, bastillegg. Tillegget føres på prosjektkortet og får kortets byggeplass og underprosjekt.»
- **Utlegg** (`hjelp.utlegg.tekst`, Kenneths tekst): «Utlegg er penger du har lagt ut selv for firmaet, og som du skal ha
  tilbake. Ta bilde av kvitteringen. Eksempler: parkering, bompenger, verktøy kjøpt i butikk, drivstoff til firmabil. Utlegget føres på prosjektkortet og får kortets byggeplass og underprosjekt.»
- I Bekreft dag lagres linjene først ved [Bekreft og lagre], på første dato som ikke er sendt. Er alle datoene sendt,
  får du beskjed, og ingenting lagres.
- I Bekreft dag med flere kort viser hver linje kortvalget «Kort» (`timer.bekreftDag.lonnUtlegg.kortValg`): trykk på
  kortet linja hører til. Forvalgt er kortet med flest timer. Ett kort → ingen valg.

## Mobil: Bekreft dag — utkast (`app/timer/bekreft-dag.tsx`)

`HjelpIkon` i toppen av Bekreft dag (`timer.bekreftDag.utkastHjelpTittel` / `utkastHjelpTekst`, 15 språk):
«Det du fører lagres på telefonen mens du jobber. Går du ut, ligger det klart neste gang du åpner dagen. Ingen andre
ser det før du trykker Bekreft. Forkast sletter det.»

- Sekundærknappen heter «Fortsett senere» med hint «Lagres på telefonen. Lederen ser ingenting før du bekrefter.» når
  noe er ført, ellers «Ikke nå».
- «Fortsetter der du slapp (kl.)» øverst når et utkast er gjenopprettet; «Lagret automatisk» i handlingsfeltet.
- **Reisekjeden (ordre (17)):** ingen ?-tekst — linjene forklarer seg selv. «Reise X → Y 06:30–07:00 · 30 min» /
  «Overføring X → Y …» (`timer.bekreftDag.reiseRute` / `overforingRute` + `kjedeMin`); trykk på tiden for å rette,
  merket «Rettet» (`kjedeRettet`) med Angre. «Ankomst» (`ankomst`) viser «Beregnet {tid}» (`beregnet`) og «Målt {tid}»
  (`maalt`, kilde `maaltKilde.gps_forslag` = «Ankommet»). Konflikt: «Reisen 07:00–07:40 overlapper 07:30–15:00. Rett en
  av tidene før du lagrer.» / «Reisen går over midnatt. Rett tidene før du lagrer.» (`kjedeKonflikt.*`); sperretekst på
  «Bekreft og lagre»: `sperre.kjedeKonflikt`. Prosjektkortet viser overlapp mellom lagrede rader med `timer.feil.overlapp`.
- Merke i Timer-lista (`DagsseddelListe.tsx`): «Ikke bekreftet» (`timer.utkast.ikkeBekreftet`) — ved siden av statusen, eller på egen rad med 0 t når datoen ikke har sedel.

## Web: Mine timer — «+ Registrer timer» (w2 i web-timeføring, 🟡 ikke merget, `feat/web-timer-w2`)

`apps/web/src/app/dashbord/timer/mine/page.tsx` har `HjelpKnapp` (fanen «Mine timer», `timer.mine.tittel`) ved knappen:

- **Registrer** (`timer.mine.hjelp.registrer`): «+ Registrer timer» fører en jobb på prosjektet i toppen; første gang på en dato lages dagen med firmaets arbeidstid og byggeplassen i toppen; uten prosjekt i toppen velges prosjekt først.
- **Dagen** (`timer.mine.hjelp.dagen`): neste jobb legges på samme dag med Fra der forrige jobb sluttet; sendt dag gjenåpnes først; attestert → lederen må returnere; «Send dagen» sender alle jobbene samlet.
- **Skjemaet** (`timer.mine.hjelp.skjema`, 🟡 L3a `feat/web-timer-l3-jobbskjema`): jobben føres rett i prosjektkortet (Fra, Til, pause, lønnsart, «Hva gjorde du?»); feltet lagres når det forlates («✓ Lagret»); overtid over dagsnormen får egen linje; gule felt er forslag fra firmaets arbeidstid eller forrige jobb; ny jobb lagres når Til er fylt; rødt «Ikke lagret» sperrer sending.
- **Velg dato** (`timer.mine.hjelp.velgDato`, REGISTRER-DATO, 🟡 `feat/registrer-timer-dato`): pilen ved «+ Registrer timer» åpner «Velg dato» — timer på en tidligere dag, også når dagen i dag er sendt; finnes dagen åpnes den, er den sendt gjenåpnes den først; dager etter i dag kan ikke velges.
- **Dato** (`timer.mine.hjelp.dato`): dd.mm., med år når lista spenner over flere år.

Velgeren (REGISTRER-DATO): pilen «Velg dato» (`timer.registrerDato.velgDato`), hovedknappens hover «Fører en jobb på i dag» (`…iDagHint`), i vinduet «Dato» + «Lager dagen hos deg, eller åpner den hvis den finnes. Dagen i dag røres ikke.» (`…hint`) og knappen «Registrer timer dd.mm.» (`…registrer`). Prosjektets Timer-side har ikke ?-ikon; hjelpen står i velgeren.

Knappetekster: «Registrer timer» (`timer.registrerTimer`, også tittelen på prosjektvelgeren når dagen åpnes uten prosjekt) og nederst på dagen «+ Registrer timer» · «neste jobb, samme eller annet prosjekt» (`timer.prosjektkort.registrerTimer`, `…registrerTimerHint`). Dagskort-modus viser «Ny dagsseddel» som før.

## Web: «Slettet og korrigert» (SL2, ✅ merget `24a3ed32`)

Begge sidene har `HjelpKnapp` (fanen «Slettet og korrigert», `timer.slettetKorrigert.tittel`):

- **Attestering** (`app/dashbord/attestering/slettet-korrigert/page.tsx`): hva siden viser og at den er bare lesing (`timer.slettetKorrigert.hjelp.hva`); hva som ikke er med — linjer uten innhold i sporet, erstattede dager (`…hjelp.ikkeMed`); hvem ser hva, som i attesteringen (`…hjelp.hvem`); merket «N slettet» teller bare slettede linjer og åpner dagen (`…hjelp.merke`); uke, filtre og dagfilteret (`…hjelp.filter`).
- **Mine timer** (`app/dashbord/timer/mine/slettet-korrigert/page.tsx`): egne dager, slettet av attestanten eller av deg på returnert dag (`…hjelp.egne`); hva som ikke er med — egen sletting på dag som ikke var returnert er vanlig redigering (`…hjelp.ikkeMedEgne`); Fra/Til høyst 93 dager, filtre (`…hjelp.filterEgne`).

## Web: Tilbake-knappen i timeføringen (`dashbord/timer/[id]`, `dashbord/timer/ny`, w14 leveranse 1, 🟡 ikke merget, `feat/web-timer-w14a`)

Ingen ?-ikon; knappeteksten sier hvor knappen går (B39 A, 15 språk):
- Fra prosjektets Timer: «Tilbake til Timer» (`timer.tilbakeTilTimer`) — samme uke og filter.
- Fra Mine timer: «Tilbake til Mine timer» (`timer.tilbakeTilMineTimer`).
- Åpnet direkte (bokmerke, e-post): «Til Mine timer» (`timer.tilMineTimer`).
`timer.tilbake` («Tilbake til oversikt») brukes ikke lenger i koden; nøkkelen står.

## Web: Tilbake-knappene utenfor timeføringen (w14 leveranse 2, 🟡 ikke merget, `feat/web-timer-w14b`)

Ingen ?-ikon; knappen sier hvor den går (B39 A, 15 språk). Nye tekster (`tilbake.*`):
- «Tilbake til Mapper» (`tilbake.tilMapper`), «Tilbake til HMS» (`tilbake.tilHms`), «Tilbake til Sjekklister» (`tilbake.tilSjekklister`), «Tilbake til Innstillinger» (`tilbake.tilInnstillinger`).
- Dokumentleserens pil har ingen synlig tekst; målet står i `title` (hold musa over pila).
- Importsidene: pila sier «Tilbake til Innstillinger» når siden ble åpnet derfra, ellers som før.
- Firmasiden for SiteDoc-admin: «Tilbake til Mine timer» når den ble åpnet derfra, ellers «Tilbake til firmaer».
- «← HMS», «Tilbake» på utskrift og «Avbryt» på «Nytt prosjekt» beholder teksten; bare målet endres.

## Web: Kortet pr. jobb (`dashbord/timer/[id]/page.tsx`, w3a i web-timeføring, 🟡 ikke merget, `feat/web-timer-w3a`)

Dagsseddel-siden har ikke ?-ikon; teksten står i kortet (`timer.prosjektkort.*`, 15 språk):
- **Lenkeraden pr. jobb:** «+ Timer», «+ Maskin», «+ Vare» (`nyVareKort`, bare når Varelager er på for prosjektet), «+ Reise», «+ Tillegg/Utlegg». Kort uten timerad: «+ Timer», «+ Reise», «+ Tillegg/Utlegg»; bare overføring til annet kontor: uten «+ Timer» (w15d, 🟡 `feat/web-timer-w15d`).
- **Reiselinja og kort med bare reise (w15d):** merket «Reise» (`reiseMerke`), «Til {sted}» / «Fra {sted}» (`reiseTil`/`reiseFra`), «Overføring til annet kontor» (`timer.reiseKort.annetKontor`) / «Overføring fra annet kontor» ved retur (`timer.reiseKort.fraAnnetKontor`), «Uten underprosjekt» (`utenUnderprosjekt`). Under lønnsarten i «Rediger timer-rad»: «Dette er reise. Den står i jobben på {sted}.» (`timer.rediger.reiseHavnerJobb`) / «Dette er reise. Den får eget kort.» (`timer.rediger.reiseHavnerEget`).
- **«Korrigert av» (w15g, 🟡 `feat/web-timer-w15g`):** ?-fanen har nytt avsnitt `timer.mine.hjelp.korrigert` (merket ved statusen, hva linja på dagen viser, at merket står etter attestering). Merket på dagen: «Korrigert av {navn}» / «… m.fl.» / «Korrigert ved attestering» (`timer.korrigert.av`, `…avFlere`, `…vedAttestering`); på linja med tidspunkt (`…avMedTid`, `…vedAttesteringMedTid`, `…tidspunkt`) og feltene før → etter (`timer.korrigert.felt.*`). Dagen har ingen egen ?-fane.
- **Pennen på reiselinja (w15f, 🟡 `feat/web-timer-w15f`):** prosjektfeltet er åpent for reise; linja under lønnsarten kan også si «Dette er reise. Den står i kortet på {sted}.» (`timer.rediger.reiseHavnerKort`, ny — kort med bare maskin, tillegg eller utlegg, F55). Mine timer ?-fanen: nytt avsnitt `timer.mine.hjelp.reise`.
- **Start inne i jobben (O21, 🟡 `fix/reise-start-i-jobb`):** Mine timer ?-fanen, nytt avsnitt under reise: «Til byggeplass: setter du Start inne i jobbens tid, følger Slutt etter med kjøretiden, og du kan flytte jobbens start.» (`timer.mine.hjelp.reiseStartIJobb`, 15 språk).
- **Slutt inne i jobben (O23, 🟡 `fix/reise-fra-slutt-i-jobb`):** Mine timer ?-fanen, avsnittet etter: «Fra byggeplass: setter du Slutt inne i jobbens tid, følger Start med kjøretiden, og du kan flytte jobbens slutt.» (`timer.mine.hjelp.reiseSluttIJobb`, 15 språk).
- **«+ Reise» i dagskort-modus (R7, runde 1 timer, 🟡 `fix/timer-runde1`):** Mine timer ?-fanen, avsnittet etter: «Med dagskort står «+ Reise» ved «Legg til timer-rad» i hvert underprosjekt; den åpner samme reisevindu som kortet pr. jobb.» (`timer.mine.hjelp.reiseDagskort`, 15 språk). Knappen vises bare når firmaet har reise-lønnsart.
- **«Annet sted» i reisevinduet (runde 2 timer, 🟡 `fix/timer-runde2`):** Mine timer ?-fanen, avsnittet etter: ««Annet sted» i reisevinduet fører reise til et sted som ikke er et prosjekt, f.eks. kurs. Skriv stedet og tidene selv; reisen føres på «Internt arbeid» med mindre du velger et annet prosjekt.» (`timer.mine.hjelp.reiseAnnetSted`, 15 språk). I vinduet: knappen «Annet sted» (`timer.reiseKort.annetSted`), «Til»-feltet med plassholder «F.eks. Bergen, kurs» (`annetStedFelt`/`annetStedPlassholder`) og sperreteksten «Skriv stedet du reiste til» (`timer.reiseKort.sperre.manglerSted`). Reiseraden viser «Til {sted}» med stedet arbeideren skrev; attesteringens rutelinje «{oppmøtested} → {sted}».
- **Maskin og vare i dagskort-modus (runde 3 timer, 🟡 `fix/timer-r3`):** Mine timer ?-fanen, avsnittet etter «Annet sted»: «Med dagskort står «Legg til maskinbruk» under timeradene i hvert underprosjekt som har arbeid, og «Legg til vare» øverst i varene for prosjektet. …» (`timer.mine.hjelp.maskinVareDagskort`, 15 språk).
- **Tillegg og utlegg på timerad i dagskort-modus (runde 6 timer, 🟡 `fix/timer-r6`):** Mine timer ?-fanen, avsnittet etter maskin og vare: «Med dagskort står tillegg og utlegg på en timerad i prosjektet, arbeid eller reise. …» (`timer.mine.hjelp.tilleggUtleggTimerad`, 15 språk). Retur 1: teksten sier at de har radens underprosjekt og følger når raden bytter prosjekt eller underprosjekt. Runde 11 (🟡 `fix/timer-runde11`): teksten begynner «Med dagskort føres tillegg og utlegg mot prosjektet. Timerad er valgfritt …», og setningen om at «Legg til» kommer med første timerad er borte.
- **Hjemreise fra «Annet sted» (runde 4 timer, 🟡 `fix/timer-r4`):** Mine timer ?-fanen, avsnittet etter «Annet sted»: «Har du reist til et «Annet sted», foreslår reisevinduet «Hjemreise fra {sted}». Ett klikk fyller Fra og Til; tidene fører du selv. Du må ikke bruke forslaget.» (`timer.mine.hjelp.reiseHjemreise`, 15 språk). I vinduet: knappen «Hjemreise fra {sted}» (`timer.reiseKort.hjemreiseFra`). Reiseraden og attesteringens rutelinje viser «{sted} → {oppmøtested}».
- **Pennen på reisen åpner «Reise» (O14, 🟡 `feat/web-timer-o14-reise`):** ingen ny tekst i redigeringen — vinduet har tittelen «Reise» (`timer.reiseKort.tittel`) og «Lagre». Nytt felt «Hva gjorde du?» (`timer.felt.radBeskrivelse`) med «*» når reisen står alene i kortet, ellers «(valgfritt)» (`label.valgfritt`); sperret «Lagre» forklares med `sperret.beskrivelse`. Ved «Fra byggeplass» sier linja «Til {kontor}» (`timer.reiseKort.tilOppmotested`, ny). Teksten «Feil sted? …» (`timer.rediger.reiseFeilSted`) er fjernet.
- **Bunnlinja på dagen (🟡 `feat/web-timer-sumlinje`):** «Arbeid X t av Y t» (`timer.prosjektkort.sumArbeid`, ny), « · maskin Y t», « · reise Z t», « · sum i dag T t» (`timer.prosjektkort.sumTotalt`, ny). Mine timer ?-fanen: `timer.mine.hjelp.dagen` har fått setningen om at sum i dag er arbeid pluss reise og at maskintimene ikke legges til (13 språk regenerert fra ny kilde).
- **Samlekortet:** «Ført uten jobb» (`utenJobb`) med «Eldre føringer fra før kortet pr. jobb» (`utenJobbHint`) under.
- **Slett varelinje:** tittel «Slette varelinjen?» (`slettVareTittel`), teksten «Pukk 6-32 · 5 m3 fjernes fra dagen.» (`slettVareTekst`).
- **Vinduene fra en jobb:** ingen ny tekst. På en ny linje vises ikke prosjekt, byggeplass, underprosjekt og timerad — jobbens hode viser dem. «+ Reise» har feltene med jobbens verdier forvalgt. «Rediger timer-rad» fra blyanten har feltene, med prosjektet låst.
- **Varen ble ikke flyttet:** «Timeraden er lagret, men varen på raden ble ikke flyttet til det nye stedet. Trykk Lagre igjen.» (`timer.feil.vareIkkeFlyttet`) i timerad-vinduet, som står åpent.

## Web: Maskin er utstyr og antall timer (`dashbord/timer/[id]/page.tsx`, w3b i web-timeføring, 🟡 ikke merget, `feat/web-timer-w3b`)

Gjelder prosjektkort-modus. Teksten står ved feltet (`timer.maskinSeksjon.*`, `timer.prosjektkort.*`, 15 språk):
- **Under maskinens Antall timer** (maskinvinduet fra jobben og maskindelen i timerad-vinduet): «Skriv hvor mange timer maskinen gikk på jobben.» (`timer.maskinSeksjon.hintJobb`). Grensen står i «høyst X t» ved feltet (w9); hjelpeteksten lover ingen grense, fordi døgn-maskiner kan ha flere timer enn arbeidet.
- **Overskrift over maskinene i timerad-vinduet:** «Jobbens maskiner» (`timer.maskinSeksjon.jobbensMaskiner`). × har tittelen «Fjern» (`timer.maskinSeksjon.fjern`).
- **Varelager av, firmaadministrator:** «Varelager er ikke på for firmaet.» (`timer.prosjektkort.varelagerAv`) og lenken «Slå på Varelager →» (`timer.prosjektkort.slaaPaaVarelager`) til Firma → Moduler. Arbeideren ser ingenting.

## Web: Timerad på maskin (`dashbord/timer/[id]/page.tsx`, ordre d2c-1, 🟡 ikke merget)

Dagsseddel-siden på web har ikke ?-ikon. Hjelpen står i skjemaet der valget tas (`timer.felt.timerad`, `timer.maskinTimerad.*`, `timer.fjernTimerRad.*`, 15 språk):
- **Maskinvinduet, «Timerad»:** nedtrekk med kortets timerader («07:00–11:00 · 4 t»), forvalgt når kortet har én. Står «(valgfritt)» når maskinen leies pr. døgn.
- **Uten valgt timerad:** «Velg timeraden maskinen gikk på.»
- **Kortet har ingen arbeidsrad:** «Før timeraden maskinen gikk på først — maskinen står på den.» (også som hint under feltet)
- **Slett timerad med maskin:** tittel «Slette timeraden?», teksten «Raden har 2 maskiner: Volvo EC220E, Dumper. De slettes sammen med raden.» og knappen «Slett rad og maskiner». Døgn-maskiner nevnes ikke; de blir stående uten timerad.

## Web: Maskin høyst jobbens arbeid (web-timeføring w9, 🟡 ikke merget)

Ingen ?-fane; teksten står ved feltet og i attesteringen (`timer.maskin.*`, `timer.attestering.*`, 15 språk):
- **Ved maskinens timer-felt** (registreringen, Rediger sedel, dagssidens maskinvindu og timerad-vindu): «høyst 4,5 t» (`timer.maskin.hoyst`). Rød når tallet er over; Lagre er da sperret med forklaringen «En maskin har flere timer enn høyst-grensen for jobben. Rett maskintimene først.» (`timer.maskin.overHoystSperret`). Døgn-maskiner har ingen grense.
- **Når serveren avviser:** «END-002: maskin 7,5 t, arbeid 4,5 t. En maskin med fører kan ikke ha flere timer enn arbeidet på jobben. Rett maskintimene, eller flytt hele jobben.» (`timer.maskin.overArbeidAvvist`, på brukerens språk).
- **Attestering, jobbraden:** merket «Over arbeid» (`timer.attestering.merkeMaskinOverArbeid`, kort så det står helt i Avvik ved 1 440 — w9 retur 1) med hover «Maskin 7,5 t, arbeid 4,5 t» (`timer.attestering.forklaringMaskinOverArbeid`). Jobben kan attesteres.
- **`timer.maskin.utenArbeidAvvist`** (w9-tillegget): «Maskinen «{{maskin}}» kan bare føres der det er ført arbeidstimer på samme prosjekt. Før arbeidstimene først, eller fjern maskinen.» Vises når en maskin med fører ikke kan kobles fordi jobben ikke har arbeid. Ellers kobler serveren maskinen selv, uten tekst.

## Mobil: Timerad på maskin (`MaskinSeksjon.tsx`, `ProsjektkortDagsoversikt.tsx`, ordre d2c-2, 🟡 ikke merget)

Samme tekster som PC (d2c-1). Hjelpen står i skjemaet der valget tas (`timer.felt.timerad`, `timer.maskinTimerad.*`, `timer.fjernTimerRad.*`, 15 språk):
- **Maskinvinduet, «Timerad»:** felt som åpner lista over arbeidsradene («07:00–11:00 · 4 t»), tomt felt viser «— Velg timerad —». Forvalgt når det er én. «(valgfritt)» når maskinen leies pr. døgn, og da kan valget tømmes.
- **Ingen arbeidsrad:** «Før timeraden maskinen gikk på først — maskinen står på den.» under feltet.
- **«Flytt» av maskin til et kort uten arbeidsrad:** «Kortet har ingen timerad maskinen kan stå på. Før timeraden der først, eller velg et annet kort.»
- **Timerad gjøres om til reise:** «Raden bærer maskinen «Volvo EC220E» og kan ikke bli reise. Flytt maskinen til en annen timerad, eller fjern den først.»
- **Slett timerad med maskin (prosjektkort-modus):** som PC — «Slette timeraden?» og «Slett rad og maskiner».

## Web: 3d-visning (`dashbord/[prosjektId]/3d-visning/page.tsx:297-323`, ORDRE 3D-web 5 / gate (85) M3, 🟡 ikke merget)

Siden hadde ikke ?-ikon før. `HjelpKnapp` står sist i verktøylinja, etter Snitt-gruppa (`3d.hjelp.*`, 15 språk):
- **Hva er dette?** Prosjektets IFC-modeller i 3D; klikk på et objekt for egenskaper.
- **Mus:** venstre knapp roterer rundt det som er midt på skjermen (legg det du vil se på midt i bildet først); høyre knapp flytter bildet; hjulet går fram og tilbake mot midten av skjermen — raskt langt unna, sakte nær en flate ([3d-agent-prinsipper.md § 3b](3d-agent-prinsipper.md) punkt 1, 2, 2b).
- **Skjule objekter** (`3d.hjelp.skjul*`, ordre 3D-SKJUL-SNARVEI 2026-11-25, 🟡 ikke merget): klikk på et objekt og trykk øyet i egenskapskortet; snarvei: hold X og klikk på objektet — skjules med en gang, uten kort. Skjulte objekter telles i knappen «skjult» øverst, der de kan vises igjen. Hover på øyet (`3d.skjulObjektHint`) nevner også snarveien.
- **Snitt:** trykk Snitt og dobbeltklikk på en flate; «Fjern alle» tar bort snittene.
- **Objekter langt unna:** skjult som standard; ofte feil i eksporten fra arkitektens tegning (informasjonsfiler lagt et stykke unna). Kryss av «Vis objekter langt unna»; tallet viser hvor mange. Bryteren vises bare når modellen har slike objekter (§ 3b punkt 3).
- Vakt: `apps/web/src/lib/__tests__/tred-hjelpetekst.test.ts`.

## Web: Avstander-fanen (`firma/oppmotesteder/page.tsx` + `AvstanderFane.tsx`, POST 2026-11-14 (10))

?-ikonet på Oppmøtesteder viser egen hjelp når fanen «Avstander» er åpen (`firma.avstander.hjelp.*`):

- **Hva er dette?** Kjøreavstand og kjøretid fra hvert oppmøtested til hver byggeplass med plassering i aktive prosjekter. Beregnes automatisk når byggeplassen får plassering.
- **Måles i:** «Måles i» under Reise-regelsett avgjør hovedverdien — km gjør avstanden redigerbar, minutter gjør kjøretiden redigerbar. Den andre verdien vises grått.
- **Manuell:** en rettet verdi merkes «Manuell», brukes i reiseberegningen og overskrives aldri av ny beregning. Flyttes byggeplassen eller oppmøtestedet, står verdien, men merkes. «Tilbakestill» fjerner den og beregner på nytt.
- **Status:** «Ingen rute» = ingen kjørbar vei; «Ikke beregnet» = paret mangler verdi, trykk «Beregn».
- **Kjøretid** vises som «1 t 35 min» over én time og «45 min» under (`timer.kjoretid.*`, ordre 2026-11-14 (11) B). Redigering skjer i minutter.
- **Mellom oppmøtesteder** (`firma.avstander.hjelp.kontor`, POST 2026-11-15 (13) L2): kjøretid mellom firmaets oppmøtesteder, vist når firmaet har minst to. Brukes til overføringsforslaget i Bekreft dag første og siste dag i en midlertidig periode. Kan rettes («Manuell») og tilbakestilles som byggeplass-avstandene.

## Web: Oppmøtested — adressesøk (`firma/oppmotesteder/OppmotestedModal.tsx`, TILLEGG 2026-11-15 (13) L2 del C)

- «Geokod» søker i Kartverkets adresser (`oppmotested.geokod` → `sokAdresser`), samme søk og treffliste (`components/AdresseTreffliste.tsx`) som byggeplass. Ett treff settes direkte; flere vises som klikkbar liste. Valgt treff setter punktet og adresseteksten.
- Skrivemåter som «sommerfeldtsgate», «Storgt.», «vn» og avsluttende «Norge» prøves automatisk normalisert når første søk gir 0 treff (gjelder også byggeplass).
- 0 treff (`firma.oppmotested.geokodIngen`): «Fant ingen treff på adressen. Du kan likevel lagre stedet: klikk i kartet for å sette punktet.» Lagre sperres ikke av 0 treff — bare av manglende punkt.
- Under lista: «Adressedata © Kartverket» (`georef.attribusjonKartverket`).

## Web og mobil: «Prosjekter i andre firma» i prosjektvelgeren (POST 2026-11-15 (15))

- **Gruppeoverskrift:** «Prosjekter i andre firma» (`prosjektVelger.andreFirma`).
- **Forklaring:** «Du er medlem av disse prosjektene, men de eies av et firma du ikke er ansatt i.» (`prosjektVelger.andreFirmaHjelp`). På web står den som ?-ikon med tooltip ved overskriften (`KontekstChip.tsx`). På mobil står den som grå linje under overskriften (`ProsjektVelger.tsx`).
- **Rad:** prosjektnavn · eierfirma (web på samme linje, mobil på linja under; eierfirma mangler offline).
- **Hvem ser gruppen:** vanlige brukere og company_admin. Sitedoc-admin ser den aldri, heller ikke i eget firma (ADMIN-UTEN-GJESTEGRUPPE, Kenneth 2026-11-26) — admin bytter firma først. Forklaringsteksten nevner ikke admin og er uendret.

## Web og mobil: byggeplassfilteret husker siste valg (ORDRE 2026-11-15 (22), 🟡 ikke merget)

Ingen ?-tekst og ingen toast — veiledningen står i lista:
- **Liste uten valg:** «Velg byggeplass» (`byggeplass.velgByggeplass`) · «Velg byggeplassen du jobber på for å se lista.» (`byggeplass.velgForListe`) + én knapp pr. byggeplass. Web: `ByggeplassFilterPort.tsx`; mobil: `VelgByggeplassTom.tsx`.
- **Prosjekt uten byggeplass (web):** «Prosjektet har ingen byggeplass» (`byggeplass.prosjektManglerByggeplass`) + lenke «Legg til byggeplass» (`byggeplass.leggTil`) for den som har rett.
- **Toppvelger uten valg:** web-chip «· Velg byggeplass»; mobil-chip «Velg byggeplass».
- **Filterlinje med valgt byggeplass:** web-sjekklister «Viser denne byggeplassen + dokumenter uten byggeplass» (`byggeplass.viserByggeplassOgUtenByggeplass`); mobil-chip og tegninger «+ dokumenter uten byggeplass» (`byggeplass.viserByggeplassOgUtenByggeplassKort`).
- **Fjernet atferd (TILLEGG (22), Kenneth 2026-11-15 «fjern "hele prosjektet" fra alle referanser»):** «Hele prosjektet» finnes ikke lenger som filtervalg, chip-tekst eller merkelapp på dokumenter. Dokumenter uten byggeplass får ingen merkelapp i lister og «—» i detalj-chipen. Slettede nøkler: `kontekstChip.heleProsjektet`, `mannskap.heleProsjektet`, `byggeplass.filtrererListe`, `byggeplass.filtrererListeKort`, `sjekklister.viser`, `sjekklister.visHeleProsjektet`, `sjekklister.filtrerPaaByggeplass`. PSI («hele prosjektet» som PSI-omfang) og dokumentsøk («Søk … i hele prosjektet») er andre domener og står.

## Web og mobil: «Byggeplass ikke valgt · Velg» på sjekkliste og oppgave (ORDRE 2026-11-15 (20) linja + (20b))

- **Linje:** «Byggeplass ikke valgt» (`kontekstChip.byggeplassIkkeValgt`) · «Velg» (`handling.velg`). Amber linje under lokasjons-/kontekstfeltet, ingen toast eller banner.
- **Forklaring:** «Dokumentet er ikke knyttet til en byggeplass. Velg byggeplassen det hører til.» (`kontekstChip.byggeplassIkkeValgtHjelp`). Web: tooltip på linja. Mobil: `accessibilityHint`.
- **Vises når:** dokumentet mangler byggeplass, prosjektet har minst én og brukeren kan redigere (`visByggeplassIkkeValgt`, `@sitedoc/shared`).
- **«Velg» åpner:** web sjekkliste → byggeplass-chipen (uten tomvalg); web oppgave → lokasjonsvelgeren; mobil sjekkliste og oppgave → velgeren med byggeplassene øverst («Byggeplass», `lokasjonVelger.byggeplassOverskrift`) over tegningene. Ett trykk på en byggeplass setter den; tegning er frivillig.
- **Byggeplassen følger tegningen (ORDRE (21), 🟡 ikke merget):** med tegning er web-chipen deaktivert med tooltip «Byggeplassen følger tegningen. Velg en tegning fra en annen byggeplass for å bytte.» (`kontekstChip.byggeplassFolgerTegning`); mobil viser ikke byggeplassene øverst i lista.
- **Web lokasjonsvelger uten byggeplass:** nedtrekket viser «Velg byggeplass …» (`lokasjonVelger.velgByggeplassPlassholder`). «Gjelder hele byggeplassen» og fritekst er sperret med forklaringen «Velg en byggeplass først» (`sperret.velgByggeplass`).

## Reise: mangler standard lønnsart (ordre 2026-11-14 (11) C, web + mobil)

Ingen ?-tekst — veiledningen står der feilen oppstår, uten toast eller banner:

- **«+ Reise» under terskel** (web-dialogen og mobilens reise-kort `ReiseKort.tsx`, POST 2026-11-15 (13) L2): rød linje «Firmaet mangler standard lønnsart — be firmaadmin sette den» (`timer.reiseTerskel.manglerArt`); lagre er sperret. Firmaadmin på web ser i stedet «Firmaet mangler standard lønnsart» (`timer.reiseTerskel.manglerStandardArt`) med lenken «Sett standard lønnsart» (`timer.reiseTerskel.settStandardArt`) til reise-regelsettet (`/dashbord/firma/innstillinger#reise-regelsett`, fra POST (13) L2 web-reisekortet).
- **«+ Reise» på web før regelsettet er hentet:** Lagre er sperret med forklaring «Henter firmaets reiseregler …» (`sperret.reiseRegelLaster`), eller «Fikk ikke hentet firmaets reiseregler — lukk og prøv igjen» (`sperret.reiseRegelFeilet`) ved feil.
- **Firmainnstillinger → Reise:** gul linje (`firma.innstillinger.reise.manglerStandardArt`) med lenke (`firma.innstillinger.reise.settStandardArt`) når terskelen er i bruk og ingen lønnsart er merket som standard.

## Mobil og web: reise-kortet («+ Reise», `ReiseKort.tsx`, POST 2026-11-15 (13) L2 § 7 C)

Web (`apps/web/src/app/dashbord/timer/[id]/ReiseKort.tsx`) bruker samme nøkler og tekster som mobil; sperreteksten vises som rød linje i kortet og ved hover på den sperrede Lagre-knappen. Mobil viser samme røde linje i kortet.

Ingen ?-tekst — kortet viser én resultatlinje og, når Lagre er sperret, én forklaring under knappen (`KnappMedForklaring`):

- **Valg:** «Til byggeplass» / «Fra byggeplass» (`timer.reiseKort.tur` / `.retur`, ordre (17)); første og siste dag i en midlertidig periode også «Overføring X → Y» (`timer.reiseKort.overforing`), forhåndsvalgt.
- **Oppmøtested** vises som tekst «Fra {navn}» (`timer.reiseKort.fraOppmotested`) bare når firmaet har flere — den ansatte velger det aldri.
- **Resultat:** «08:00–08:45 · 45 min kjøring» (`timer.reiseKort.resultat`) + grå forklaringslinje (arbeid/reise og hvorfor).
- **Sperretekster** (`timer.reiseKort.sperre.*`): «Møter på byggeplass, ingen reise» · «Kjøretid mangler for denne strekningen — be firmaadmin legge den inn under Avstander» · «Før arbeidstid på dagen først — reisen legges før eller etter den» · «Reisen går over midnatt — før den på dagen den hører til» · «Firmaet har ikke satt opp reiseregler — be firmaadmin sette dem». Mangler standard lønnsart: `timer.reiseTerskel.manglerArt` (over).
- **Uten oppmøtested** (O22, `vedtak-timer-web.md` § Reisevinduet pkt 28; ingen sperre): blå tekst «Oppmøtested er ikke registrert. Be firmaadmin legge det inn under Firma → Ansatte. Skriv reisetiden selv så lenge.» (`timer.reiseKort.utenOppmote`). Web, firmaadmin: lenken «Åpne Ansatte» (`timer.reiseKort.aapneAnsatte`) til `/dashbord/firma/ansatte`. Fra-feltet (Til ved «Fra byggeplass»): «Oppmøtested ikke valgt» (`timer.reiseKort.oppmoteIkkeValgt`). Mobil: Slutt før Start gir «Slutt-tid må være etter start-tid.» (`timer.feil.sluttForStart`).
- **Web-reisevinduet (w15b, 🟡 `feat/web-timer-w15b`):** «Til annet kontor» (`timer.reiseKort.tilAnnetKontor`), «Hvor kjørte du til?»/«Hvor kjørte du fra?» (`hvorTil`/`hvorFra`), «Når kjørte du?» med «Før arbeid»/«Etter arbeid» (`naar`, `forArbeid`, `etterArbeid`), «Start kl.»/«Slutt kl.» (`startKl`, `sluttKl`), «Forslag: N min kjøring (firmaets tabell)» (`forslag`, erstatter resultatlinja på web), blå linje «Står i jobben på {sted}.» / «Får eget kort på {prosjekt}.» (`havnerJobb`/`havnerEget`). Sperrer: «Tidsrommet … overlapper … på prosjektkortet …» (`timer.feil.overlappKort`), slutt før start (`timer.feil.sluttForStart`).
- **Flytt jobbens start/slutt (O20, 🟡 `feat/reise-flytt-jobb`):** under overlapp-teksten, når reisen bare overlapper jobbens start eller slutt i samme kort: knappen «Flytt jobbens start til {tid}» / «Flytt jobbens slutt til {tid}» (`timer.reiseKort.flyttJobb.start`/`.slutt`) og grå linje «Jobben blir 07:50–17:30 (9,2 t)» (`.blir`; uten timer `.blirUtenTimer`); jobb delt i normaltid og overtid: «Jobben blir 07:50–17:30 (7,5 t + 1,7 t overtid)» (`.blirOvertid`). Ingen ?-tekst.
- **Overføring til annet kontor** (del B, POST (13)): seksjon «Overføring til annet kontor» (`timer.reiseKort.annetKontor`) med knapper «Til {navn}» (`timer.reiseKort.tilKontor`), bare ved ≥ 2 aktive kontorer. Åpen overføring vises som «Midlertidig: {navn} fra {dato}» (`timer.reiseKort.midlertidigLinje`) med «Avslutt» (`timer.reiseKort.avslutt`). Åpen admin-satt periode sperrer: «Firmaadmin har satt et midlertidig oppmøtested — be firmaadmin endre det» (`timer.reiseKort.sperre.adminMidlertidig`). Firmaadmin ser «via overføring» (`firma.ansatte.oppmote.viaOverforing`) på perioden.

## Web: HMS-flytkortet på Dokumentflyt-siden (`HmsFlytKort.tsx`, ordre 2026-11-05 (9))

Siden `oppsett/produksjon/dokumentflyt/page.tsx` har ingen `?`-komponent for kortet ennå; vedtatt tekst, brukes når
det får hjelpe-ikon.

- **Fra firma:** HMS-ansvarlige fra firmaet. Rollen hører til firmaet, ikke prosjektet. Er du firma-admin i firmaet
  som ga rollen, har raden en X: den fjerner rollen i hele firmaet, i alle firmaets prosjekter. Bekreftelsen viser hvor
  mange åpne HMS-saker personen har ballen i. Sakene blir liggende hos HMS-behandlerne i prosjektet, og historikken
  viser hvorfor. Er personen også prosjekt-admin eller i prosjektets HMS-gruppe, beholder personen ballen der. Ellers står det hvor rollen settes («Settes av firma-admin i Firma →
  Ansatte») når du holder musa over merket. En deaktivert ansatt vises ikke.
- **Lagt til i prosjektet:** behandlere som bare gjelder dette prosjektet. X-en står alltid synlig, også på nettbrett,
  og fjerner personen bare fra prosjektets HMS-gruppe.

## Web: Godkjenning (`dashbord/[prosjektId]/godkjenning/page.tsx`, godkjenning leveranse 1, 🟡 ikke merget, `feat/godkjenning-dokumenttype`)

Siden lister godkjenningssaker (oppgaver med godkjenningsmal) med samme liste som Oppgaver (`oppgaver/OppgaveListe.tsx`,
`dokumenttype="godkjenning"`). `?`-ikonet har én fane (`hjelp.godkjenning.*`):

- **Godkjenning:** saker der byggherre godtar en kostnad, som endringer og tillegg; følger dokumentflyten som en oppgave.
- **Hvem ser sakene:** bare de som er med i flyten, og firmaansvarlige. Prosjektadmin og firmaadmin ser alle bare når
  firmaet har valgt det under Firmainnstillinger.
- **Opprette:** «Ny godkjenning» og en godkjenningsmal; malene lages under Oppsett → Produksjon → Godkjenningsmaler.

Malbyggerens side `oppsett/produksjon/godkjenningsmaler/page.tsx` har `?`-tekst `hjelp.godkjenningsmaler.*`. Firmainnstillingen
«Godkjenninger» (`firma/innstillinger/page.tsx`, `GodkjenningerSeksjon`) har forklaringslinja
`firma.innstillinger.godkjenninger.hjelp` under tittelen, ingen egen `?`.

## Web: Oppmøtested pr. ansatt (`firma/ansatte/_components/OppmotePerioder.tsx`, POST 2026-11-15 (12))

Ansatte-siden har ingen `?`-komponent; teksten står i feltet (`firma.ansatte.oppmote.*`):

- **Fast:** «Gjelder til et nytt fast sted settes. Det forrige faste stedet avsluttes dagen før.»
- **Overlapp:** «Overlapper en eksisterende periode av samme type.» — Lagre er sperret.
- **Slett:** «Datoene i perioden får ansattens øvrige oppmøtested. Sletter du et fast sted, gjelder det forrige faste stedet igjen.»
- **Lukket fast sted** har ingen slettknapp. Avviser serveren likevel: «Et avsluttet fast sted er historikk og kan ikke slettes. Sett et nytt fast sted i stedet.»
- **Spørsmålet til den ansatte (web + mobil, `timer.oppmote.*`):** «Hvor møter du vanligvis?» — «Velg stedet du møter på. Det brukes til å beregne reise. Firmaet kan endre det senere.»

## Web: Prosjekttilgang for ansatte (firmainnstillinger, ansattkortet, linja etter opprettelse; ordre 2026-12-01/02, 🟡 ikke merget)

Sidene har ingen `?`-komponent; teksten står ved feltet.

- **Firma → Innstillinger** (`firma.innstillinger.prosjektTilgangDefault.*`): tittel «Prosjekttilgang for ansatte». «Hvilke prosjekter ansatte blir medlem i automatisk: alle nye prosjekter, og firmaets aktive prosjekter når en ansatt legges til. Endret standard virker ikke bakover. … Deaktivering avslutter medlemskapene; reaktivering åpner dem igjen.»
- **Ansattkortet** (`firma.ansatte.prosjektTilgang.hjelp`): «… nye prosjekter, og firmaets aktive prosjekter når den ansatte legges til. Endret regel virker ikke bakover på prosjekter som finnes. Deaktivering avslutter medlemskapene; reaktivering åpner dem igjen.»
- **Inviter ny ansatt / Rediger ansatt** (runde 26): innholdet ruller innenfor skjermhøyden; Avbryt/Lagre står fast nederst, også over testpanelet.
- **Etter «Opprett prosjekt»** (`[prosjektId]/page.tsx`, Medlemmer-kortet, `prosjekt.tilgangEtterOpprett.*`): én grå linje «12 ansatte fikk tilgang automatisk (regel: Alle prosjekter)», ev. «· 3 med regel «Prosjekter i egen avdeling» ble ikke lagt til (krever prosjekt–avdeling-kobling)». Vises én gang (tallene ligger i adressen og fjernes). 0 → ingen linje (Kenneth 2026-12-02).

## Web: Deaktiver ansatt (`firma/ansatte/_components/DeaktiverModal.tsx`, ordre 2026-11-05 (11), (12))

Modalen har ingen `?`-komponent; vedtatt tekst, brukes når den får hjelpe-ikon.

- **Deaktiver:** personen mister tilgangen til firmaets prosjekter. Oppsummeringen viser hvilke prosjekter og
  flytledd som berøres, og hvor mange dokumenter som går tilbake til innsenderen. Har personen ballen i åpne
  HMS-saker, blir sakene liggende hos HMS-behandlerne i prosjektet, og historikken viser hvorfor. Aktiveres
  personen igjen, får personen ikke sakene tilbake.
- **Feil:** kan ikke oppsummeringen hentes, står det, og du kan lukke og prøve igjen. «Deaktiver» er sperret så
  lenge du ikke ser hva deaktiveringen avslutter.

## Web: Periode og område i sjekkliste- og oppgavelista, metadata i tegningslista (metadata S-pakke 2026-11-04)

Sidene `sjekklister/page.tsx`, `oppgaver/page.tsx` (lista i `oppgaver/OppgaveListe.tsx`) og `TegningerPanel` har ingen `?`-komponent ennå; vedtatt tekst,
brukes når de får hjelpe-ikon.

- **Periode:** velg om du vil se på når dokumentet ble *opprettet* eller sist *endret*, og velg tidsrom. Knappen viser
  valget, f.eks. «Endret: Siste uke».
- **Område:** kolonnen viser området dokumentet er plassert i på tegningen. Filtrer i kolonnehodet; filteret vises bare
  når lista har områder.
- **Kolonner** (2026-11-04): dra i håndtaket ⋮⋮ til venstre i en kolonneoverskrift for å flytte kolonnen, eller dra
  i lista øverst i «Velg parameter». Rekkefølgen huskes for deg. En kolonne du slår på, havner sist. «Nullstill» gir
  standardkolonnene i standardrekkefølge. Avkrysningsruta står alltid først.
- **Hvem og når** (M-pakke 2026-11-04, slås på i kolonnevelgeren): «Sendt av/Sendt», «Godkjent av/Godkjent»,
  «Lukket av/Lukket», «Sist utfylt av/Sist utfylt» og «Signatur». Gjenåpnes et dokument, vises godkjent og lukket bare
  så lenge dokumentet faktisk står som godkjent eller lukket. Periode-knappen kan også se på sendt-, godkjent- og
  lukket-dato.
- **Sist utfylt av:** viser «—» når endringsloggen er slått av i malen (holde musa over forklarer hvorfor). Filteret
  «Utfylt av» treffer alle som har fylt ut noe, ikke bare den siste.
- **Signatur:** for signaturfelt i malen: «✓» når alle er signert, «2/3» når noen mangler. For SJA vises bare hvor
  mange som har signert, for eksempel «3 signert» — en SJA sier ikke på forhånd hvem som skal signere. Har dokumentet
  begge, står det «2/3 · 3 signert». «—» når ingen har signert eller dokumentet ikke har signaturfelt. Filtrer på
  Signert, Mangler signatur eller Uten signaturfelt (en SJA regnes som signert når minst én har signert); sortering
  gir komplette først.
- **Tegningslista:** hver tegning viser revisjon, status, opprinnelig filformat (DWG, PDF …) og utgivelsesdato når de
  finnes. Under søket kan du snevre inn på status, filformat og georeferanse — bare valg som finnes i lista vises.
  Byggeplasser uten treff skjules mens et filter er satt.

## Firma → Timer → Lønnsarter: «Fravær med tak» (kort-id-spec § 11.10 B10, ordre (30) b3, 🟡 ikke merget)

Avkrysning i lønnsart-skjemaet når typen er Fravær (`apps/web/src/app/dashbord/firma/timer/lonnsarter/page.tsx`, kolonnen `Lonnsart.fravaerNormtak`, standard på):

- **Ledetekst:** «Fraværet kan høyst fylle resten av dagsnormen» (`firma.timer.felt.fravaerNormtak`).
- **Hint under:** «Slå på for fravær arbeidsgiver betaler i stedet for arbeid: egenmelding, sykemelding og barns sykdom. Uten avkrysning — for eksempel ferie og privat ærend — føres fraværet fullt, og arbeid samme dag kommer i tillegg.» (`…fravaerNormtakHint`).
- **Typekolonnen** viser «Fravær · med tak» / «Fravær · uten tak» (`firma.timer.normtak.medTak`/`utenTak`).
- **?-fane «Fravær med tak»:** «Fravær med tak kan høyst fylle det som er igjen av dagsnormen etter arbeid og annet fravær samme dag. Eksempel med norm 7,5 t: 2 t arbeid gir høyst 5,5 t egenmelding. Fravær uten tak — ferie og privat ærend — føres fullt. En dag over taket kan ikke attesteres før fraværet er rettet; attestanten returnerer sedelen eller retter timene.» (`firma.timer.normtak.hjelpTittel`/`hjelpTekst`).

## Attestering: dag over taket (kort-id-spec § 11.10.4, F9 = A, ordre (30) b3, 🟡 ikke merget)

- **Bruddlinje** (amber) i seddelkortet, attesteringsdetaljen og attesteringslista (fra w10b også prosjektlederens): «Egenmelding 7,5 t + arbeid 2,0 t = 9,5 t — over dagsnormen 7,5 t» (`timer.normtak.leddArt`/`leddArbeid`/`leddAnnet`/`brudd`, tallene fra serverens `fravaerNormtakBrudd`).
- **✓ er sperret** med tooltip «Datoen kan ikke attesteres før fraværet er rettet. Returner sedelen, eller rett timene.» (`timer.normtak.attesterSperret`). Serveren avviser uansett (`krevIngenNormtakBrudd`).

## Firmainnstillinger → «Helg som arbeidsdag» (H1a, B79, ✅ merget `e0fb0358`, på `main`; tekstene og «følg kalenderen» 🟡 `fix/helg-tekst`, ikke merget)

`HelgNormSeksjon` (`apps/web/src/components/firma/HelgNormSeksjon.tsx`, brukt i `firma/innstillinger/page.tsx`). Ordet «norm» står ikke i tekstene (Kenneth 2026-12-09: «norm 0 er ikke et begrep»):

- **Beskrivelse** (`firma.innstillinger.helgNorm.beskrivelse`): «Lørdag og søndag er fridager. Timer som føres på en fridag, foreslås som overtid. Krysser du av for en dag, blir den en arbeidsdag med samme ordinære tid som hverdagene i firmakalenderen. Timer ut over det foreslås som overtid.» Kortet har bare avkrysning, ingen tallfelter (Kenneth 2026-12-09: «ja, følg kalenderen»).
- **?-ikon** (`firma.innstillinger.helgNorm.hjelpIkon`): «Helgetimer gjør ikke uka lengre. De kan dekke en hverdag som ikke ble arbeidet. Helligdager, halvdager og fridager i firmakalenderen går foran. Alt er forslag som arbeideren kan rette.»
- **Lagre-knappen** (`firma.innstillinger.helgNorm.lagre`): «Lagre».
- **?-ikonene på siden** (Helg som arbeidsdag, selvattestering, Timeføring, «Prosjektleder kan attestere fravær») viser teksten med `Tooltip` fra `@sitedoc/ui` (`apps/web/src/components/HjelpIkon.tsx`, test `components/__tests__/hjelp-ikon.test.tsx`): hover etter 300 ms, tastaturfokus og trykk på touch. Nativ `title=` ble ikke vist på touch (testpanel runde 51: «spørsmålstegnet virker ikke»). Et trykk på ikonet krysser ikke av i avkrysningen det står ved.

Attesteringens hjelp får avsnittet `timer.attestering.tabell.hjelp.dagtype` om merkene «Helg»/«Helligdag». Fra ORDRE 10.12 RETUR 1 (🟡 `fix/eksport-meny-og-maskinsum`, vedtaket 2026-12-09 «norm 0 er ikke et begrep») lyder det: ««Helg» og «Helligdag»: dagen er lørdag, søndag eller en helligdag i firmakalenderen. På en fridag foreslås timene som overtid. Er dagen en arbeidsdag, har den ordinær tid, og timer ut over det foreslås som overtid. Hold pekeren over merket for å se om dagen er fridag eller hvor mye ordinær tid den har.» (før: «Normmerket måles mot dagens norm … Hold pekeren over merket for å se dagens norm.»)

## Firmainnstillinger → Timeføring: «Prosjektleder kan attestere fravær» (kort-id-spec § 11.9 F1, ordre (30) b2, 🟡 ikke merget)

Avkrysning under Timeføring-hjelpeteksten (`apps/web/src/app/dashbord/firma/innstillinger/page.tsx`, kolonnen `Organization.fravaerAttesteresAvProsjektleder`):

- **Ledetekst:** «Prosjektleder kan attestere fravær» (`firma.innstillinger.timeforing.fravaerProsjektleder`).
- **Hint under:** «Uten avkrysning attesterer bare lønnsansvarlig fravær. Med avkrysning kan også prosjektlederen som attesterer resten av dagen, attestere fraværet.» (`…fravaerProsjektlederHint`).
- **?-ikon:** «Gjelder fravær ført uten prosjekt. Valget virker fra neste attestering; attesterte timer endres ikke.» (`…fravaerProsjektlederHjelpIkon`).
- Serveren avgjør (`krevAttesteringsrett` i `apps/api/src/routes/timer/dagsseddel.ts`) og sender `fravaerKanAttesteres` pr. sedel; attesteringslistene viser fraværsraden nedtonet når den er `false`. Fravær uten prosjekt heter «Fravær» (`timer.detalj.fravaerUtenProsjekt`) overalt på web.

## Firma → Timer → Rapport: «Ta med uattesterte» (ordre (31) merget `ecc2e3c3`; flyttet til filterraden etter vedtak 2026-12-10, 🟡 `feat/rapport-skjerm-lik-eksport`, ikke merget)

Filter på rapportsiden, av som standard. Det styrer både skjermen og eksporten, og malen endrer det ikke ([vedtak-timer-web.md](vedtak-timer-web.md) § Rapportsiden). Unntak (vedtak 2026-12-11): mottaker «Ekstern», også fakturagrunnlaget, får alltid bare attesterte rader; har perioden uattesterte rader, står en opplysning om det over tabellen (ikke i Eksporter-menyen, og aldri i fila). Opplysningen er ikke en sperre (ordre 2026-12-11, ✅ merget `bf63ad8b`) ([vedtak-timer-web.md](vedtak-timer-web.md) § Rapportsiden punkt 1–2). Avkrysningen står i filterraden ved Fra, Til, Prosjekt og Ansatt (`apps/web/src/app/dashbord/firma/timer/rapport/page.tsx`); den står ikke i eksportmenyen eller i mal-redigereren, og lagres ikke i malen.

- **Ledetekst:** «Ta med uattesterte» (`firma.timer.rapport.eksport.taMedUattesterte`).
- **Hint** (`…taMedUattesterteHint`, tooltip på avkrysningen): «Uten avkrysning viser rapporten bare attesterte timer, maskiner og tillegg, og utlegg fra attesterte sedler. Eksporten tar med det som vises. Med avkrysning kommer også det som venter på attestering.»
- Eksempel: Ola har 7,5 t attestert og 2 t som venter. Uten avkrysning viser skjermen og Excel 7,5 t, med avkrysning 9,5 t.
- **Ekstern mottaker** (`firma.timer.rapport.hjelp.ekstern`, avsnitt i samme `HjelpFane`, ordre 11.12, rettet ordre 2026-12-11): «{{ekstern}}: Eksporten til kunden har bare attesterte timer, også når «{{valg}}» er krysset av. Har perioden timer som ikke er attestert, står en opplysning over tabellen om hvor mange timer eksporten tar med. Opplysningen stopper ikke eksporten.»
- **Maskintimer** (`firma.timer.rapport.hjelp.maskintimer`, avsnitt i samme `HjelpFane`, vedtak 2026-12-11, 🟡 `feat/rapport-detaljer-poster`): «Maskintimer: For intern mottaker står maskintimene alltid, også 0,00, i sammendraget, i tabellen og i eksporten. I CSV står de i siste kolonne. Til kunden ({{ekstern}}) vises maskin bare når perioden har maskintimer.»
- **Poster** (`firma.timer.rapport.hjelp.poster`, avsnitt i samme `HjelpFane`, del (b) 2026-12-11, 🟡 `feat/rapport-detaljer-poster-b`): «Detaljer viser én post per ansatt, dag, prosjekt og jobb. Maskiner står som underlinjer uten dato. Kolonnevalget styrer tekstkolonnene. Timer per lønnsart, maskintimer, tillegg og utlegg står alltid. Har linjene i en post ulik status, viser merket den laveste med «+», og fordelingen vises når du holder musen over. Excel-fila får arket «Poster» først. Arkene etter og CSV har fortsatt én rad per linje. Til kunden ({{ekstern}}) er kolonnene faste, som i fakturagrunnlaget.»
- Teksten står i rapportsidens `HjelpKnapp` (?-ikonet ved tittelen, fanen «Eksport», `firma.timer.rapport.hjelp.tittel`) som «Ta med uattesterte: …» (🟡 `feat/fakturagrunnlag-oppsett`, RETUR 2).
- **Tomt utvalg** (`firma.timer.rapport.tomAttesterte`, skjermen): «Ingen attesterte timer i valgt periode. Kryss av «Ta med uattesterte» i filterraden for å se timer som venter på attestering.» Eksporten (`…eksport.tomtUtvalgAttesterte`): «Ingen fil: det er ingen attesterte rader i perioden. Attester sedlene først, eller kryss av «Ta med uattesterte» i filterraden.»

## Firma → Timer → Rapport: «Oppsett» og «Vis ansatt som Arbeider 1, 2 …» (B127/B128, 🟡 `feat/fakturagrunnlag-oppsett`, ikke merget)

?-ikonet på rapportsiden (`apps/web/src/app/dashbord/firma/timer/rapport/page.tsx`, fanen «Eksport») har to avsnitt til. Navnene i «» fylles fra knappenes egne nøkler, så teksten og knappene er like på alle språk:

- **Oppsett** (`firma.timer.rapport.hjelp.oppsett`): «Velg hvordan timene står i rapporten, på skjermen og i fila, for begge mottakere. «Én linje pr. jobb» gir én linje pr. arbeider, dag og jobb: timer og tillegg summeres pr. lønnsart og type, og hver maskin står på en linje under, uten dato. For mottaker «Ekstern» står «Dette faktureres» øverst med summen pr. lønnsart, maskin, tillegg og utlegg. «Hver registrering for seg» gir én linje pr. timelinje, maskin, tillegg og utlegg. Dato og arbeider står bare på jobbens første linje, og nederst står summen pr. kategori. Er «Reise» ikke valgt i kolonnene, legges reise under terskel inn i timelønnslinjen i samme jobb. «Ett bilag pr. dag» kommer senere.»
- **Arbeider-nummer** (`firma.timer.rapport.hjelp.ansattSomNummer`): ««Vis ansatt som Arbeider 1, 2 …»: hver ansatt får et fast nummer gjennom hele rapporten i stedet for navnet, også i arket «Detaljer». Valget lagres i utskriftsmalen.»
- **Del adressen** (`firma.timer.rapport.hjelp.delLenke`): «Adressen i nettleseren viser periode og filter, så du kan kopiere den og dele akkurat det som vises.»
- I mal-redigereren (mottaker «Ekstern»): knappene «Poster», «Dagbilag (kommer)», «Linjer (kommer)» (`firma.timer.rapport.oppsett.*`), en hint-linje under valget (`…oppsett.posterHint`: «Én post pr. arbeider, dag og jobb. Maskinene står som linjer under, uten dato.») og avkrysningen «Vis ansatt som Arbeider 1, 2 …».


## Firma → Timer → Attestering: Sedler som tabell (kort-id-spec d2b-1, § 12.8.5, 🟡 ikke merget)

`apps/web/src/app/dashbord/attestering/page.tsx` (🟡 w10b, `feat/web-timer-w10b`: flyttet fra `/dashbord/firma/timer/attestering`, som nå sender hit) har `HjelpKnapp` med fanen «Attestering» (`timer.attestering.tabell.hjelp.tittel`) i sidehodet. Første avsnitt er `firma.timer.attesteringBeskrivelse`; andre avsnitt (w10b) er hvem som ser hva: «Firmaadministrator ser alle sedler i firmaet. Prosjektleder og den som kan attestere på et prosjekt, ser sedlene med rader på sine prosjekter og attesterer bare de radene; rader på andre prosjekter står nedtonet.» (`timer.attestering.hjelp.omfang`). 🟡 R33-R (`feat/r33-til-retting`): tredje avsnitt om fanen «Til retting» (`timer.attestering.hjelp.tilRetting`): ««Til retting» viser dager som er returnert til arbeideren og ikke sendt inn på nytt. Du ser dagen, men kan ikke attestere eller returnere den. Når arbeideren sender på nytt, flytter dagen til «Venter på attestering».» Uten tilgang i noe firma: «Du kan ikke attestere timer i noe firma.» (`timer.attestering.ingenTilgangFirma`). Firmavalget i sidehodet (`firma.velgFirma`) står bare når brukeren kan attestere i mer enn ett firma. Øvrige avsnitt:

- **Struktur:** «Hver dag er én dagsseddel. Under den står prosjektsedlene med en oversiktsrad, og linjene under hver prosjektseddel. Nederst på dagen står summen for dagsseddelen.» (`…hjelp.struktur`)
- **Handlinger:** ✓/↩/↺ på linje, oversiktsrad og dag; sperren står i Avvik-kolonnen og stopper ✓ (`…hjelp.handlinger`).
- **Retur** (🟡 R33-L del B): «↩ sender alltid hele dagen tilbake til den ansatte, også linjer som er attestert — attesteringen på dem nullstilles, og den ansatte kan rette hele dagskortet. Du kan returnere dagen når du har minst én linje som venter på deg.» (`…hjelp.retur`)
- **Retting:** klikk i cella på en ventende linje når firmaet tillater retting; Enter/Tab lagrer, Esc angrer; «var …» viser gammel verdi (`…hjelp.retting`).
- **Verktøy:** «Velg parameter», sortering og filter i kolonnehodet, «Attester utvalget» = avkryssede linjer, ellers alle synlige ventende; gjelder besøket (`…hjelp.verktoy`).
- **Mikrotekst i tabellen** (`timer.attestering.tabell.*`): «Attester utvalget (n)», «n linjer har sperre og ble stående.», «Dagen: X t av dagsnorm Y t», «Uke N: X t overtid ikke ført (ukenorm Y t)», «var X», «Bare oversiktsrader», «Ukeoversikt».
- **Statusikon pr. jobb (K3, 🟡 `feat/attestering-statusikon`):** ingen egen ?-tekst; forklaringslinja over tabellen viser de fire ikonene («attestert av deg», «attestert av andre», «sendes videre», «ikke attestert», `timer.attestering.status.forklaring*`). Hover/trykk på ikonet: «Attestert av deg {dato} kl. {tid}», «Attesteres av lønnsansvarlig», «Attesteres av prosjektleder {prosjekt}», for en linje uten prosjekt «Attesteres av prosjektleder» (`timer.attestering.status.*`). Blandet jobb lister delene: «Smusstilleg: attestert av deg 30.11 kl. 09:01 · Reise: attesteres av lønnsansvarlig» (RETUR 8).
- **Grupperinger og ukeoversikt** (d2b-2, 🟡 ikke merget): «Sedler», «Etter prosjekt» og «Etter ansatt» viser de samme linjene, bare gruppert ulikt; ukeoversikten viser timene pr. dag, klikk på en dag viser bare den dagen, hold over et tall for dagskortet (`…hjelp.grupperinger`). Grupperaden viser «X t» (`timer.attestering.tabell.gruppeSum`); dagknappen i ukeoversikten har «Vis bare denne dagen i tabellen» (`timer.attestering.uke.filtrerDag`).

Fra w5 i web-timeføring (🟡 ikke merget, `feat/web-timer-w5`), begge sidene:

- **Registreringen** (`…hjelp.registrering`, nytt): «Klikk på en linje for å åpne registreringen slik den ansatte førte den. Hver retting lagres med en gang. Underprosjektet gjelder hele jobben. «Del opp» deler jobben ved et klokkeslett: del A er jobben som var, del B blir et eget kort. Timene regnes fra klokkeslettene, og summen er den samme. Etter «Del opp» står kort A og B åpne side om side; ✕ lukker ett kort om gangen. «→ Kort B» og «← Kort A» flytter en maskin, en vare, et tillegg, et utlegg eller en reise til det andre kortet. En vare kan deles: du velger hvor mye som flyttes. Åpner du et kort alene, viser knappen kortet linja kan flyttes til. «Angre del opp» i kort B slår kortene sammen igjen, slik jobben var før delingen; det går bare når alle linjene i begge kortene venter.» (🟡 D2a + D2b, `feat/del-opp-d2ab`; siste setning 🟡 D2h, `fix/del-opp-r1-d2h`)
- **Retting** (`…hjelp.retting`, endret): sier at den som attesterer linjen kan rette, og at verken blyant eller saks vises når retting ikke er tillatt.
- **Verktøy** (`…hjelp.verktoy`, endret, nå også på prosjektsiden): «Tilbakestill til standard» gir standardkolonnene tilbake.
- **Handlinger** (`…hjelp.handlinger`, endret): dagknappen heter «Attester» (full tekst som tooltip), og «Gjenåpne» (`timer.attestering.tabell.gjenaapne`).
- Registreringens mikrotekst: `timer.attestering.registrering.*` (delene, «Uten», «Del opp», «Del ved», «Jobb A»/«Jobb B»; 🟡 D2a/D2b: «Kort A»/«Kort B» og `…registrering.flytt.*` — «→ Kort B», «← Kort A», «→ Flytt til», mengdefeltet; 🟡 D2h: `…registrering.angreDelOpp` «Angre del opp» og `…angreDelOppHjelp`).

Fra w5b i web-timeføring (🟡 ikke merget, `feat/web-timer-w5b`, B14 A), begge sidene:

- **Struktur** (`…hjelp.struktur`, endret): «Hver dag står i sin egen ramme. Den blå dagsraden øverst viser dato, ansatt, dagens sum og avvik. Har dagen flere jobber, får hver jobb en egen rad og en egen kantfarge, med linjene under. Med én jobb står jobbens prosjekt og underprosjekt i dagsraden. Et merke som «+0,5 t» betyr at dagen avviker fra dagsnormen; hold pekeren over merket for å se hele setningen.»
- **Handlinger** (`…hjelp.handlinger`, endret): knappene på en jobbrad gjelder hele jobben; «Attester» på dagsraden gjelder hele dagsseddelen.
- Mikrotekst: «N jobb/jobber» (`timer.attestering.tabell.antallJobber_one/_other`), normmerket «+0,5 t» (`timer.attestering.tabell.normMerke`). «Dagen: X t av dagsnorm Y t» står nå bare ved hover på merket. `timer.attestering.tabell.dagsum` er fjernet.

Fra w8 i web-timeføring (🟡 ikke merget, `feat/web-timer-w8`, plan § 8.6 punkt 1), begge sidene:

- **Registreringen** (`…hjelp.registrering`, endret): «Klikk på jobbraden for å åpne registreringen slik den ansatte førte den. Har dagen bare én jobb, er det dagsraden. Pilen ▸ til venstre viser hvilke rader som kan åpnes, og ▾ viser raden som er åpen. Hver retting lagres med en gang. …» (resten som før). Timeradene åpner ikke lenger registreringen.

Fra w10a i web-timeføring (🟡 ikke merget, `feat/web-timer-w10a`, plan § 4.5 / § 8.9 B30 A, B31 B), begge sidene:

- **Handlinger** (`…hjelp.handlinger`, endret): knappene står på de blå radene; linjene under har ingen knapper.
- **Retting** (`…hjelp.retting`, endret): retting skjer i registreringen — fra, til og pause er felt, timene regnes ut, lagres ved utgang av feltet eller Enter; avvist endring setter feltet tilbake og grunnen står ved linjen; «Del opp» og «Rediger jobben» står i kortet (✂ er tatt ut, leveranse (b), 🟡 `feat/del-opp-b`); cellene i tabellen er bare lesing.
- **Verktøy** (`…hjelp.verktoy`, endret): avkrysningen står på jobb- og dagsradene; «Attester utvalget» tar hele de avkryssede jobbene, også linjer filteret skjuler.
- **Kvittering** (`…hjelp.kvittering`, endret): står også under «Utlegg» i registreringen.
- **Registreringen** (`…hjelp.registrering`, endret): «Ikke utfylt» betyr at den ansatte ikke skrev noe under «Hva gjorde du?».
- **Detaljsiden** (`timer.attestering.detalj.tabellHint`, endret): «Attester, returner eller gjenåpne i tabellen: pr. jobb eller hele dagen.»
- Ny mikrotekst: «Åpne dagsseddelen» (`timer.attestering.tabell.aapneDagsseddel`, ↗), «Velg jobben» / «Velg alle jobbene denne dagen» (`…tabell.velgJobb` / `…velgDagen`, avkrysningens etikett), «Velg alle synlige jobber» (`…tabell.velgAlle`, endret), og i kortet «Rediger jobben», «Fra», «Til», «Pause (min)», «Ikke utfylt», «Kommentar til dagen», «Skriv fra og til som tt:mm, med til etter fra.», «Pausen er like lang som tiden mellom fra og til.» (`timer.attestering.registrering.redigerJobben`/`fra`/`til`/`pauseFelt`/`ikkeUtfylt`/`kommentarTilDagen`/`ugyldigTid`/`pauseForLang`).
- Fjernet i alle 15 språk: `timer.attestering.tabell.rettCelle`, `…ugyldigTall`, `…velgLinje`, `…gjenaapneLinje`.

Fra B118 attestering pr. dag (🟡 `feat/attestering-pr-dag`, ikke merget; Kenneth 2026-12-06 «vi må attestere pr dag»), attesteringssiden:

- **Handlinger** (`…hjelp.handlinger`, endret): «Du attesterer hele dagen: «Attester» på dagsraden tar alle linjene du skal attestere den dagen. Kryss av flere dager og trykk «Attester valgte dager» for å ta dem samtidig. Jobbene og linjene under har ingen ✓.»
- **Merket** (`…hjelp.attestertMerke`, nytt, SVAR B118): «En attestert jobb har merket «✓ Attestert · navn dd.mm»: hvem som attesterte, og når. Har en annen attestant tatt sine prosjekter først, står de jobbene ferdig merket; du attesterer dagen for dine prosjekter. Dagen er ferdig når alle har attestert sin del.»
- **Verktøy** (`…hjelp.verktoy`, endret): kryss av dagene på de blå dagsradene (ukelinja velger uka); «Attester valgte dager» tar alle dine linjer på de avkryssede dagene, ellers alle synlige dager.
- Mikrotekst: «Attester valgte dager (n)» (`…tabell.attesterValgteDager`), «Velg dagen» (`…tabell.velgDagen`, endret), merket «Attestert · {navn} {dato}» / «Attestert · {navn}» / «Attestert» (`timer.attestering.status.merke`/`merkeUtenDato`/`merkeUtenNavn`), feilteksten «Attester hele dagen.» (`timer.feil.attesterHeleDagen`) og «Ingen linjer å attestere på dagen.» (`timer.feil.ingenLinjerAaAttestere`). Detaljsiden: «Attester og returner hele dagen i tabellen; gjenåpne pr. jobb eller hele dagen.» (`timer.attestering.detalj.tabellHint`, endret). Telefonen: «Attester dagen» (`timer.attestering.tabell.attesterDagen`). «Attester utvalget», «✓ Attester kort» og «Velg jobben» vises ikke lenger (nøklene står).
- **Klar for lønn** (`…tabell.hjelp.klarForLonn`, nytt, B118 leveranse 2 🟡 `feat/attestering-trinn`): «Firma med to trinn: når prosjektlederne har attestert alle linjene, står dagen «Klar for lønn». Lønnsansvarlig trykker «Attester» på dagen; først da går den til lønn. Prosjektlederen kan trekke tilbake sin attestering fram til da.» Merket «Klar for lønn» (`timer.attestering.klarForLonn`) med hover `timer.attestering.klarForLonnHjelp`.
- **Lista** (`…tabell.hjelp.liste`, nytt, attesteringslista 🟡 `feat/attestering-trinn`): ««Etter ansatt» har én rad pr. ansatt for uka: sum mot norm, overtid, maskin og avvik. Trykk på raden for å se dagene, én rad pr. dag, og trykk på en dag for å åpne den med alle linjene. «Attester uke» attesterer alle dagene i uka du kan attestere; dager uten føring og dager som er attestert, hoppes over. Hold musa over prosjektet, timene, maskinen eller avviket på dagsraden for detaljer. Har jobben underprosjekt, står det i et oransje merke på ukeraden, dagsraden og jobbraden; hold musa over merket for hele navnet. Har uka (eller dagen) flere ulike underprosjekter, blir merket en meny, «Underprosjekter (N)»; velg et underprosjekt for å åpne dagene det er ført på. Er noen av ukas dager attestert, står «N av M dager attestert» på ukeraden, og attesterte dager har «✓ Attestert» under navnet på dagsraden; er alle attestert, står «✓ Attestert M av M dager» i stedet for knappen. Dagene som telles er dagene med seddel, også attesterte dager som ikke står i lista.» (F4-tillegget: 🟡 `feat/attestering-underprosjekt`; ukestatus: 🟡 `feat/attestering-ukestatus`.) Ukestatus: «{{antall}} av {{count}} dager attestert» (`…tabell.uke.attestertDelvis`), «Attestert {{antall}} av {{count}} dager» (`…tabell.uke.attestertAlle`). Mikrotekst: «Underprosjekt {{kode}}» (`…tabell.underprosjekt.merke`), «Underprosjekter ({{count}})» (`…tabell.underprosjekt.meny`), «Attester uke (N dager)» (`…tabell.attesterUke`), tooltip `…tabell.attesterUkeHjelp`, «Ingen føring» (`…tabell.ingenForing`), hover-enheter `…tabell.hover.timer`/`hover.belop`.
- **Firmainnstillinger, «Rekkefølge for attestering»** (`firma.innstillinger.attesteringTrinn.*`): ?-ikonet «Hvem som gjør dagen ferdig attestert. Gjelder fra neste attestering.»; hint pr. valg (`hintEtt`/`hintTo`); modalen ved bytte til ett trinn (`byttTilEtt_one`/`_other`) med [Avbryt] [Bytt].

Fra w12 i web-timeføring (🟡 ikke merget, `feat/web-timer-w12`, plan § 4.11 del C), begge sidene:

- Reisen står sist i jobben den hører til, med Type «Reise». Jobbraden viser arbeidstimene og «reise X t» i grått ved siden av (`timer.attestering.tabell.reiseTimer`); dagsraden viser hele dagen.
- Registreringen har del 8 «Reise» (`timer.attestering.registrering.reise`) med «Føres på» (`…registrering.foresPaa`): underprosjektet reisen føres på. Å bytte underprosjekt i jobbens hode flytter ikke reisen (C6). ⚠️ Tatt ut i w15f (under).
- `…hjelp.struktur` og `…hjelp.registrering` er ikke endret i w12.

Fra w15f i web-timeføring (🟡 ikke merget, `feat/web-timer-w15f`, plan § 4.15 del E):

- Reiselinja i del 8 er tekst «fra–til · lønnsart · prosjekt · byggeplass · underprosjekt» med ✎ («Rett reisen», `timer.attestering.reiseRett.tittel`; ✂ er tatt ut i leveranse (b)). «Føres på» og de åpne feltene på reiselinja er tatt ut; `…registrering.foresPaa` står i språkfilene uten bruker.
- Vinduet «Rett reisen»: «Start kl.» / «Slutt kl.» (`…reiseRett.start` / `…slutt`), Lønnsart (`…registrering.lonnsart`, bare reisearter, RETUR w15f), Prosjekt, Byggeplass, Underprosjekt, og linja «Står i jobben på …» / «Står i kortet på …» / «Får eget kort på …» (`timer.reiseKort.havnerJobb` / `havnerKort` (ny) / `havnerEget`). Firmavalget av: «Firmaet tillater ikke at tid og sted rettes ved attestering. Underprosjektet kan rettes.» (`…reiseRett.bareUnderprosjekt`).
- ?-fanen: nytt avsnitt `timer.attestering.tabell.hjelp.reise` (✎, lønnsarten, lista, linja «havner i», firmavalget; endret i RETUR w15f: lønnsarten rettes i vinduet, ikke i «Rediger jobben» — 13 språk regenerert fra ny kilde).

Fra O24 (🟡 ikke merget, `fix/reise-merke-uten-oppmote`, vedtak pkt 30):

- ?-fanen `timer.attestering.tabell.hjelp.reise` har ny siste setning: «Merket «uten oppmøtested» på reiselinja betyr at oppmøtestedet ikke var registrert, og at arbeideren førte reisetiden selv.» (13 språk regenerert kirurgisk fra ny kilde).
- Merket «uten oppmøtested» (`timer.attestering.reise.utenOppmote`) med hover «Oppmøtested var ikke registrert — reisetiden er ført av arbeideren» (`…reise.utenOppmoteForklaring`), 15 språk.

Fra w15g i web-timeføring (🟡 ikke merget, `feat/web-timer-w15g`, plan § 4.15 del F):

- Kortet er tekst. ✎ på timelinja, maskinlinja og tilleggslinja åpner «Rett timelinja» / «Rett maskinlinja» / «Rett tillegget» (`timer.korrigert.vindu.timer` / `…maskin` / `…tillegg`) med feltene som før sto i kortet. Linja i vinduet: «{arbeider} ser «Korrigert av {attestant}» på linja.» (`timer.korrigert.vinduLinje`; uten attestantens navn `…vinduLinjeUtenNavn`). Ugyldig tall: «Skriv et tall.» (`…vindu.ugyldigTall`).
- «Rediger arbeid» (`RedigerRadModal`): «Ola Tømrer ser «Korrigert av Kari Leder» på linjene du endrer.» (`timer.korrigert.rrmLinje`, `…rrmLinjeUtenNavn`).
- ?-fanen: `…hjelp.retting` skrevet om (✎ og vinduet, «Lagre»/«Avbryt», «Korrigert av»); i `…hjelp.registrering` er «Hver retting lagres med en gang» byttet med «Linjene er tekst; ✎ på linja åpner retting. Underprosjektet … lagres når du velger det.» 13 språk regenerert.

Fra O13 i web-timeføring (✅ merget `72d375ae`, vedtak-timer-web.md § Dagsvisningen pkt 2 og 3, skisse B14c B), begge sidene:

- **Struktur** (`…hjelp.struktur`, endret): «Med én jobb står jobbens prosjekt og underprosjekt i dagsraden» er byttet med «Dagsraden og jobbraden viser prosjektets navn, og under det byggeplass og underprosjekt. Reise og Overtid står i egne kolonner ved siden av Timer: dagens timer i dagsraden, jobbens i jobbraden. Reise- og overtidslinjene har lønnsartens navn i et farget merke.»
- **Kolonnehoder:** «Reise» (`timer.eksport.kolReisetimer`) og «Overtid» (`timer.eksport.kolOvertid`), nøklene `reisetimer` og `overtid` i `TIMER_TABELL_KOL`. Eksportens ja/nei-kolonne «Reise» (`kolReise`) står som før i «Velg parameter». I «Velg parameter» heter tallkolonnen «Reisetimer» (`timer.eksport.kolReisetimerVelger`, feltet `velgerI18n` i `TIMER_TABELL_KOL`), så de to ikke forveksles; overskriften i tabellen er «Reise» (O13-tillegg).
- Den grå «reise X t» i jobbraden (`timer.attestering.tabell.reiseTimer`) og «1 jobb» vises ikke lenger; «N jobber» står grått der navnefeltet begynner.

Fra A1 i attesteringen (🟡 ikke merget, `feat/attestering-a1-a3`, plan § 4.17 del A):

- **Struktur** (`…hjelp.struktur`, endret): linjene er skjult til «Bare oversiktsrader» slås av, og valget huskes; lønnsartene med timer står under Betegnelse og Fra–til, med linjene bak ved hover; overtid og fravær er gule på merket og linja; normmerket måles mot arbeidet — reise teller ikke, fravær fyller normen — og hover viser arbeid, fravær, overtid og reise for seg. Generert på nytt i 13 språk.
- Hover på normmerket: «Arbeid X t av dagsnorm Y t · fravær Z t · overtid ført Z t · reise Z t · sum i dag Z t» (`timer.attestering.tabell.normHover.arbeid` / `.fravaer` / `.overtid` / `.reise` / `.sum`; leddene uten timer utelates). Hover på lønnsartmerket: linjene «07:00–15:00 7,5 t · …» (ingen nøkkel, bare klokkeslett og tall).
- Fjernet i alle 15 språk: `timer.attestering.tabell.dagenAvNorm` (erstattet av `normHover.*`).

Fra A2 i attesteringen (🟡 ikke merget, samme branch, plan § 4.17 punkt 5, B56 A):

- **Struktur** (`…hjelp.struktur`, endret): «byggeplass og underprosjekt under navnet» er byttet med «↳» for underprosjekt og hover på navnet (prosjektnummer, byggeplass, underprosjekt, «Hva gjorde du?»); med flere jobber viser «N jobber» det samme for hver jobb. Generert på nytt i 13 språk.
- Hoveren bruker eksisterende etiketter: `timer.felt.byggeplass`, `timer.felt.underprosjekt`, `timer.felt.radBeskrivelse`. Ingen nye nøkler.

Fra A3 i attesteringen (🟡 ikke merget, samme branch, plan § 4.17 del D, B55):

- **Struktur** (`…hjelp.struktur`, endret): én setning om at en reise under firmaets terskel som er ført som reisetid også er gul, og at merket «Reise under terskel» forklarer avstanden. Generert på nytt i 13 språk.
- Merket: «Reise under terskel» (`timer.attestering.tabell.merke.reiseUnderTerskel`). Hover: «Reisen er 22 km. Firmaets terskel er 30 km. Under terskelen regnes reisen innenfor arbeidstiden. Den er ført som reisetid.» (`…merke.reiseUnderTerskelForklaring`). Enhetene via `timer.reiseTerskel.km` / `.min`. Nye nøkler i 15 språk. Uten målt avstand/kjøretid vises ikke merket (gate vilkår 2), så det finnes ingen tekst for det. Ingen handling i varselet (B83).

## Prosjekt → Timer → Attestering (d2b-2) — ⚠️ fjernet i w10b

🟡 w10b (`feat/web-timer-w10b`, ikke merget; plan web-timeføring § 4.10, B29 B): siden og menypunktet er fjernet. Adressen sender til `/dashbord/attestering`, der prosjektlederen får hjelpeteksten under Firma › Attestering (avsnittet `timer.attestering.hjelp.omfang`). Nøklene `timer.attestering.beskrivelse` og `timer.attestering.prosjekt.hjelp.laast` er slettet i alle 15 språk. Teksten under er historikk.

Før w10b: `apps/web/src/app/dashbord/[prosjektId]/timer/attestering/page.tsx` hadde `HjelpKnapp` (fanen «Attestering»). Første avsnitt: «Her attesterer du timene som er ført på dette prosjektet. Linjer den ansatte har ført på andre prosjekter samme dag, står nedtonet og kan ikke velges. Har du ikke tilgang til det andre prosjektet, står det «Annet prosjekt».» (`timer.attestering.prosjekt.hjelp.laast`); deretter struktur, handlinger og retting som på firmasiden. Dagsumraden har «Attester radene på dine prosjekter» (`timer.attestering.tabell.attesterDineProsjekter`, 🟡 w10b — erstatter «Attester prosjektets del»; samme knapp står for prosjektlederen på `/dashbord/attestering`).

Fra d2b-3 (🟡 ikke merget) har firmasiden også «Avvik denne uka»-avsnittet (`timer.attestering.tabell.hjelp.ukeavvik`; fra A4, 🟡 `feat/attestering-a4`: «Ukelinja i «Etter ansatt» regner hele uka mandag–søndag, uten reise … Er uka under ukenorm og det er ført overtid, viser den hvor mange timer overtid som kan trekkes … Varselet er gult først når alle arbeidsdagene er sendt eller uka er over; før det er det grått, ukeraden viser «N av M arbeidsdager registrert», og dagene uten føring står som egne rader, «Ingen føring». (B125, 🟡 `feat/attestering-ukerad-tekst`.) Attesterte dager med overtid står under ukelinja med ↺. Varselet sperrer ikke attesteringen.» — avsnittet vises nå for alle som attesterer; 🟡 A4b `fix/attestering-a4b`: etter «Dagene med overtid får merket «N t kan trekkes».» står «Hver overtidslinje viser det samme for linja: «N t av M t overtid kan trekkes», med ukas tall, men aldri mer enn overtiden på linja.») og kvitteringsavsnittet (`…hjelp.kvittering`: «Et utlegg med kvittering viser et miniatyrbilde eller en binders på linjen. Klikk for å åpne kvitteringen og kontrollere den før du attesterer.»); prosjektsiden har kvitteringsavsnittet. Lenken har tittelen «Åpne kvitteringen (filnavn)» (`…tabell.aapneKvittering`).

Fra w1 i web-timeføring (🟡 ikke merget, `feat/web-timer-w1`) har begge sidene avsnittene om dato og avviksmerker, og firmasiden i tillegg om årsvelgeren:

- **Dato** (`…hjelp.dato`): «Datoen står som dd.mm. Har tabellen dager fra flere år, står året med. Eksporten viser alltid hele datoen med år.» Firmasiden legger til (`…hjelp.aar`): «Året står ved ukevalget. Velg et annet år for å gå til samme uke det året.»
- **Merker** (`…hjelp.merker`): avvik står som korte merker; hold pekeren over eller trykk for hele forklaringen. «Uten timerad» (`…merke.utenTimerad`, forklaring `…merke.utenTimeradForklaring`) og «Uten bevis» (`…merke.utenForerbevis`, forklaring `timer.maskinforerbevis.leder`; var «Uten førerbevis» til w9 retur 1). Merkene stables og brytes ved mellomrom, aldri «…» (`AvvikMerker`, `AttesteringTabell.tsx`). Hele teksten i Avvik-filteret og ukeoversikten er «Maskin uten timerad» (`timer.attestering.tabell.maskinUtenTimerad`, WM22). Årsvelgerens etikett: «År» (`timer.attestering.uke.aar`). Fra w9m (🟡 ikke merget) forklarer avsnittet også «Over arbeid»: en maskin med fører har flere timer enn arbeidet på jobben, og linjen kan attesteres.

Detaljsiden (`AttesteringDetalj.tsx`) har under tabellen: «Attester, returner eller gjenåpne i tabellen: pr. linje, pr. prosjektseddel eller hele dagen.» (`timer.attestering.detalj.tabellHint`).
