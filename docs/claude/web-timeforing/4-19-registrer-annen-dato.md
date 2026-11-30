> Del av [Timeføring på web — plan med bilder](../web-timeforing-plan.md): § 4.19.

### 4.19 «+ Registrer timer» for en annen dato — dagvelger (B99 = A)

🔴 **B99 VEDTATT 2026-11-30: A, ikke bygget.** Kenneth ordrett: *«datovelger-> A,»*. B100 er åpen. Bare web.

> **Kenneth 2026-11-30, ordrett** (testpanel runde 20, steg 1, forbedring): *«+registrer timer -> jeg syns starten
> på + registrer timer er lit rar når jeg skal starte en annen dato -> jeg må velge + registrer for i dag eller
> nedtreksmeny for valg av dato. kan. vi finne en bedre metode?»* og *«NB! valg av dato, evt forbedring ønskes med
> bildeforslag»*

**Bilde:** [`skisser-web-timeforing/annen-dato.png`](../skisser-web-timeforing/annen-dato.png) (kilde
`skisser-annen-dato.html`). Det viser dagens skjerm, A, B og C side om side. Skissene er tegnet etter koden, ikke etter
skjermbilder.

#### A. Målt (develop @ `967c4fd2`, lest, ikke kjørt)

`K` = `apps/web/src/components/timer/RegistrerTimerKnapp.tsx` · `MT` = `apps/web/src/app/dashbord/timer/mine/page.tsx`
· `PT` = `apps/web/src/app/dashbord/[prosjektId]/timer/page.tsx` · `RT` = `apps/web/src/lib/registrerTimer.ts`.

| Inngang | Hvor | Hva den gjør | Klikk til utfylling |
|---|---|---|---|
| **«+ Registrer timer»**, prosjektkort-modus | `K:180-189`. Står på «Mine timer» (`MT:313-318`) og prosjektets Timer (`PT:126-131`) | `opprett` lager eller åpner dagen **i dag** med prosjektet og byggeplassen fra toppen, og går til dagen med `registrer=1` (`K:143-173`) | 1 |
| **Pilen «Velg dato»** ved siden av | `K:190-200` | Åpner et lite vindu med datofelt (`type="date"`, `max` = i dag), hjelpetekst og knappen «Registrer timer [dato]» (`K:202-231`). Samme `opprett` på valgt dag | 4: pil → datofelt → dag → knapp. 3 hvis datoen skrives |
| **Forhåndsvalgt dato i «Velg dato»** | `RT:104-118` | «Mine timer»: datofilteret hvis det er satt (`MT:317`), ellers i dag. Prosjektets Timer: uka siden står på — denne uka gir i dag, en tidligere uke gir ukas mandag (`PT:130`) | — |
| **«+ Ny dagsseddel»**, dagskort-modus | `K:120-127` → `/dashbord/timer/ny` | Skjemaet med et datofelt, i dag forhåndsvalgt (`apps/web/src/app/dashbord/timer/ny/page.tsx:60, 255-259`). Ingen pil | 1 for i dag; annen dato: datofeltet i skjemaet |
| **Åpne en dag som finnes** | `MT:592-597` (lenken «Åpne» i lista) | Bare dager med seddel står i lista (`MT:182-186`, `liste`); en dag uten timer har ingen linje å klikke på | — |
| **Ingen dag etter i dag** | `RT:128-134` (`gyldigRegistrerDato`) | Velgeren stopper på i dag. Serveren har ingen grense (timer.md § «Velg dato») | — |

**Telefonen** (sammenligning, ikke del av ordren):
- **Prosjektkort-modus:** «+» åpner «Bekreft dagen» uten GPS med dagens dato forhåndsvalgt
  (`apps/mobile/src/components/DagsseddelListe.tsx:122-140`). Datoen er et felt øverst i skjemaet, og trykk på det
  åpner datovelgeren (`apps/mobile/app/timer/bekreft-dag.tsx:1296-1344`).
- **Dagskort-modus:** «+» åpner timer-raden.
- **Mønsteret på telefonen:** én inngang. Datoen velges *i* skjemaet, ikke før det.

#### B. Tre forslag — A vedtatt

**A — Én knapp som åpner dagvelgeren, i dag forhåndsvalgt (VEDTATT, B99).**
- **Knappen:** «+ Registrer timer» er én knapp uten pil. Den åpner et lite vindu «Hvilken dag?».
- **Vinduet:** øverst står hurtigvalgene «I dag · man. 30. nov.» (uthevet) og «I går». Under dem er en månedskalender
  med i dag markert.
- **Klikk på en dag starter med en gang.** Det er ingen egen «Registrer»-knapp. Vinduet kaller samme `opprett` som i
  dag, og finnes dagen, åpnes den.
- **Prikkene:** en prikk under dagen viser at den alt har timer (grønn = sendt, grå = kladd), så hullet i uka synes.
- **Dager etter i dag er grå** og kan ikke velges.
- **Klikk:**
  - i dag: 2;
  - alle dager i måneden: 2;
  - forrige måned: 3.
- **Data:** prikkene trenger sedlene for måneden. `timer.dagsseddel.list` tar `fra` og `til` (`MT:182-186`), så det
  trengs ingen serverendring.
- **Funksjonsendring (meldt):** i dag går fra 1 til 2 klikk.

**B — Klikk på en tom dag i ukelista (ikke valgt).**
- **Lista:** viser hver dag i uka, også dager uten timer. Dager uten timer får «+ Før timer» på linja.
- **Knappen:** «+ Registrer timer» øverst blir som i dag. Pilen «Velg dato» blir stående for dager utenfor uka.
- **Klikk:** i dag: 1. En dag i uka som vises: 1. En eldre uke: «Forrige uke», og så 1.
- **Avgrensning:** gjelder bare ukeperiodene («Denne uken», «Forrige uke», og ukevisningen på prosjektets Timer). En
  måned eller en egendefinert periode gir for mange tomme linjer.
- **Kostnad:** lista må bygges om fra «sedler som finnes» til «dager i perioden». Det er større enn A.
- **Kombinasjon:** B kan legges til senere oppå A.

**C — Datofelt rett i knapperaden (ikke valgt).**
- **Knappene:** `[📅 man. 30. nov. ▾] [+ Registrer timer]`. Datoen står alltid synlig, med i dag som standard. Når en
  annen dag er valgt, står datoen også i knappen («+ Registrer timer fre. 27. nov.»).
- **Likhet:** mest likt telefonen og «+ Ny dagsseddel», der datoen står synlig med i dag forhåndsvalgt.
- **Klikk:** i dag: 1. Annen dato: 3 (felt → dag → knapp), som er over P4.
- **Risiko:** en dato som står igjen fra sist kan gi timer på feil dag.

| | I dag | Annen dag denne uka/måneden | Eldre | P4 (maks 2) | Bygg |
|---|---|---|---|---|---|
| Dagens skjerm | 1 | 4 | 4 | ❌ annen dato | — |
| **A** | 2 | 2 | 3 | ✅ for måneden | Lite: bare `K` + én list-spørring |
| **B** | 1 | 1 (uka som vises) | uke-bla + 1 | ✅ for uka | Middels: lista i `MT` og `PT` |
| **C** | 1 | 3 | 3 | ❌ annen dato | Lite: bare `K` |

#### C. Vedtak

**A** (B99, Kenneth 2026-11-30). Det er én inngang, slik Kenneth ba om, og samme antall klikk for i dag og for en
annen dag i måneden. Prikkene svarer også på «hvilken dag mangler jeg?» uten at lista må bygges om. Prisen er ett
klikk ekstra for i dag (meldt). B er ikke valgt nå, men kan komme senere oppå A. C er ikke valgt: den gir tre klikk og
risiko for feil dag.

**Det som skal bygges (🔴 ikke bygget):**
- **Knappen:** «+ Registrer timer» i prosjektkort-modus blir én knapp uten pil (`K:180-200`). Vinduet «Velg dato»
  (`K:202-231`) erstattes av dagvelgeren.
- **Dagvelgeren:** hurtigvalgene «I dag» (uthevet) og «I går», og under dem en månedskalender med ‹ › for måned.
  Dager etter i dag er grå og kan ikke velges (`gyldigRegistrerDato`, `RT:128-134`).
- **Klikk på en dag:** kaller `opprett` med den dagen (`K:143-173`). Finnes dagen, åpnes den.
- **Prikkene:** grønn = sendt, grå = kladd. Hentes med `timer.dagsseddel.list` for måneden som vises (`fra`/`til`).
- **Forhåndsvalgt måned:** følger `standardRegistrerDato` (`RT:104-118`), så prosjektets Timer på en eldre uke åpner
  den uka sin måned.
- **Kalenderen lages som egen komponent**, så § 4.20 kan bruke den (se der).
- **Dagskort-modus:** uendret til B100 er besvart.

**Forholdet til telefonen:**
- **Felles:** begge har én inngang og i dag forhåndsvalgt.
- **Forskjell:** på web velges dagen *før* dagen lages, fordi «+ Registrer timer» lager eller åpner dagen med en gang
  (`opprett`). På telefonen velges datoen *i* skjemaet, fordi ingenting skrives før «Bekreft og lagre» (MP10 i
  [mobil-timeforing-plan.md](../mobil-timeforing-plan.md)).
- **Konsekvens:** forskjellen følger av hvordan flatene lagrer, og A endrer ikke telefonen.

**Dagskort-modus på web:** «+ Ny dagsseddel» har allerede datoen i skjemaet (1 klikk for i dag). A gjelder bare
prosjektkort-modus. Det er spørsmål B100.

#### D. Spørsmål til Kenneth

**B99 — besvart 2026-11-30: A** (*«datovelger-> A,»*). Se C. Vedtak.

**B100 — Skal «+ Ny dagsseddel» i dagskort-modus få samme dagvelger?**
- *Skjermen i dag:* «+ Ny dagsseddel» åpner skjemaet med datofeltet øverst og i dag forhåndsvalgt.
- *Ved ja:* knappen åpner dagvelgeren først, og skjemaet åpnes på valgt dag med datoen låst. Det gir samme start i
  begge moduser.
- *Ved nei:* dagskort-modus beholder datofeltet i skjemaet, som telefonen.
- *Anbefaling:* nei. Skjemaet lagrer ikke før «Lagre», så datofeltet gir alt én inngang og samme mønster som
  telefonen.
