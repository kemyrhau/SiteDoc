> Del av [Timeføring på web — plan med bilder](../web-timeforing-plan.md): § 3. Seksjonsnumrene er de samme som før delingen.

## 3. Dagens timer på web (målt @ `c56fcf97`, 2026-12-02)

> **Erstatter målingen WM1–WM108** (develop @ `3b0f1abb`, versjon 20, før w1–w15g ble bygget). Den gamle tabellen
> ligger i git: `git show c56fcf97:docs/claude/web-timeforing/3-malt-mot-koden.md`. WM-numre som andre filer viser
> til, slås opp der. De beskriver koden den gangen, ikke i dag.
>
> **Grunnlag:** lest, ikke kjørt. Koden er lik prod: `git diff d902fe78 c56fcf97 -- apps packages` er tom.
> Merget siden versjon 24 (2026-11-24), alt i prod `d902fe78` 02.12: `0346be7d` (Del opp, kortmal), `1631ecb0`
> (runde 23, G1 prosjektvalg, én desimal), `01227073` (attestering, interne prosjekter), `7c2d2190` (kø eierfirma),
> `ca9f12e7` (Splitt rad fra klokka), `8093b5dd` (desimalregel), `899751b3` (prosjekttilgang), `bc1b11c7` (runde 26).
> Hva hver merge endret for brukeren: [FUNKSJONSENDRINGER.md](../FUNKSJONSENDRINGER.md).

Forkortelser: `WS` = `apps/web/src/app/dashbord/timer/[id]/page.tsx` (dagssiden), `D` = `apps/api/src/routes/timer/dagsseddel.ts`,
`KT` = `apps/web/src/components/timer/`, `AT` = `apps/web/src/components/attestering/`. **PK** = prosjektkort-modus,
**DK** = dagskort-modus. Firmaet velger modus (`OrganizationSetting.timerRegistreringsmodus`, lest med `lesTimerModus`,
`packages/shared/src/utils/prosjektkort.ts`; radioknapper i `apps/web/src/app/dashbord/firma/innstillinger/page.tsx:1221–1265`).

### 3.1 Hvordan en dag føres

| # | Hva brukeren ser og gjør | Modus | Referanse |
|---|---|---|---|
| 3.1.1 | **Mine timer:** periode (et datosøk overstyrer), filtre som huskes i nettleseren, totaler pr. aktivitet og status, «Vis flere» (50 til), lenken «Slettet og korrigert». Bare kladd kan slettes fra lista. Ikke ansatt → deaktivert Registrer. | begge | `apps/web/src/app/dashbord/timer/mine/page.tsx:300–622`; `KT/RegistrerTimerKnapp.tsx:136–143` |
| 3.1.2 | **PK, ett klikk:** «Registrer timer» lager dagsseddel og første jobb. Aktivitet, prosjekt og byggeplass utledes. Pilen gir «Velg dato», høyst i dag. | PK | `KT/RegistrerTimerKnapp.tsx:163–260`; `apps/web/src/lib/registrerTimer.ts:25–148` |
| 3.1.3 | **DK, skjema:** Registrer er en lenke til «Ny dagsseddel» (dato, prosjekt, aktivitet, arbeidstid fra firmaet). Skjemaet har ingen øvre dato. Serveren lager første timerad selv. | DK | `KT/RegistrerTimerKnapp.tsx:145–152`; `apps/web/src/app/dashbord/timer/ny/page.tsx:60–394`; `D:4487–4555`, `D:6532–6652` |
| 3.1.4 | **PK-dagsside = samleside med ett kort pr. jobb.** Kortet har jobbskjemaet (sted og aktivitet, underprosjekt, fra/til/pause/timer, lønnsart med overtidslinje, «Hva gjorde du? *»), som lagres ved blur med synlig lagrestatus. Under kortet: +Maskin, +Vare (krever Varelager), +Tillegg, +Utlegg, og +Reise når reise-lønnsart finnes. «+ Registrer timer» lager neste jobb. «Dagens ramme» kan endres. | PK | `WS:2688–3205`, `WS:2832–2893`; `apps/web/src/app/dashbord/timer/[id]/JobbSkjema.tsx:521–806` |
| 3.1.5 | **«Send dagen»** er sperret til alt er fylt ut og hopper til kortet som mangler noe. Serveren krever beskrivelse. Brukeren får spørsmål om pause når pausen ikke er ført. | PK | `WS:2816–2826`, `WS:3208–3235`, `WS:725–733`; `D:9629–9651` |
| 3.1.6 | **Flytt jobben** til et annet sted (byggeplass/prosjekt) med reisedialog. Hele jobben flytter. | PK | `KT/del-opp/StedVelger.tsx:169–234`; `D:8158`, `D:8222` |
| 3.1.7 | **DK-dagsside:** rader gruppert pr. prosjekt med «+ Legg til prosjekt», trafikklys, «Send til leder». Timerrad, vare, tillegg og utlegg føres pr. prosjekt. Timerraddialogen deler overtid automatisk. Tillegg med «Føres mot = prosjekt og timerad» må kobles til en timerad (TimeradVelger). | DK | `WS:2091–2191`, `WS:3820–3872`, `WS:5122–6857`, `WS:5999–6009`, `WS:7030–7095`; `apps/web/src/app/dashbord/timer/[id]/TimeradVelger.tsx:28–139` |
| 3.1.8 | **Maskin** føres som timer, ikke fra–til, med forslag og tekst om «høyst» jobbens arbeid. Timerad er valgfri, og maskinen kan ha varelinjer. | begge | `WS:8160–8180`, `WS:8503–8680` |
| 3.1.9 | **Gjenåpne** står på en sendt dag og gjør hele dagen til kladd med alle rader «venter». Har attestanten attestert minst én rad, er knappen grå med «be leder returnere», og serveren avviser. Arbeideren har ingen gjenåpning pr. rad (`gjenaapneRader` er attestantens). Returkommentaren vises når leder har returnert dagen. Endres av B93 ja (under § 3.4). | begge | `WS:597–611`, `WS:1831–1885`; `D:9711–9790`, `D:12282` |
| 3.1.10 | **Prosjektvalg:** arbeideren ser prosjekter hen er medlem av, pluss firmaets interne prosjekter. Med rolle «attestering» eller «navn», eller som firmaadmin, ser brukeren hele firmalista. Nytt prosjekt kan opprettes fra dialogen. | begge | `apps/api/src/trpc/tilgangskontroll.ts:907–953`; `apps/api/src/routes/prosjekt.ts:150–171`; `KT/NyProsjektDialog.tsx:55–119` |
| 3.1.11 | **Tall:** timer vises med 2 desimaler, mengder med 1, beløp med 2, komma som skilletegn. Eksporten bruker samme formatering. | begge | `apps/web/src/lib/tallformat.ts`; `apps/web/src/lib/timer-rapport-eksport.ts:198` |

### 3.2 Del opp (erstatter «Splitt rad»)

| # | Hva brukeren ser og gjør | Modus | Referanse |
|---|---|---|---|
| 3.2.1 | **«Del opp»** åpner et vindu som deler jobben i to kort (A og B) etter kortmalen. Kortene vises som par med eget korthode. Pausen fordeles med den delte `splittPause` (shared). | begge | `KT/del-opp/DelOppVindu.tsx:1–183`; `WS:3005–3067`, `WS:4883–5034`; `packages/shared/src/utils/splittPause.ts` |
| 3.2.2 | **Angre** oppdelingen, **flytt en linje** til det andre kortet, og feltet **«Delt»** på delte linjer. | begge | `KT/del-opp/AngreDelOpp.tsx:9–39`; `KT/del-opp/FlyttTilKort.tsx:26–135`; `KT/del-opp/DeltLinjeFelt.tsx:30–115` |
| 3.2.3 | **«Splitt rad» finnes ikke lenger i UI.** `SplittRadModal.tsx` ble slettet i `625e53d0`. Prosedyrene `splittRad` og `splittRadEier` står fortsatt på serveren. | — | `D:12394`, `D:12701` |
| 3.2.4 | Reiser tas med pr. kort i PK og pr. prosjekt i DK (AV7). | begge | `D:4723–4750` |
| 3.2.5 | **Attestanten** har «Del opp» i jobbpanelet som åpnes ved klikk på jobbraden i attesteringslista og i «Åpne dagsseddelen» (ikke i «Rediger sedel»). Knappen vises bare når alle linjene i jobben venter (`kanDeleOpp`, samme krav som serverens `delJobb`); med en attestert linje — også når hele kortet er attestert (runde 30 steg 4) — står `timer.attestering.registrering.ikkeAlleVenterDelOpp` ved Fra–til i stedet (`delOppStedet`: attestanten, firmavalget «rediger ved attestering», tidsrom, prosjekt og kort-id). 🟡 branch `feat/attestant-del-opp`, ikke merget. | attestering | `AT/RegistreringPanel.tsx` `delOppStedet`, `kanDeleOpp`; render-test `AT/__tests__/attestant-del-opp.test.tsx` |
| 3.2.6 | Nedtrekkene i et åpnet kort i attesteringstabellen (f.eks. «Prosjekt» på Kort B) åpner ved knappen. Tabellens virtuelle rader plasseres med `top`, ikke `transform` — en transform gjorde raden til containing block for den `fixed` lista (`useFlytendeListe`), så den havnet forskjøvet med radens plass (runde 30, målt av testagenten). Arbeiderens prosjektkort er ikke virtualisert og var ikke rammet. 🟡 branch `feat/attestant-del-opp`, ikke merget. | attestering | `apps/web/src/components/timer/TimerRadTabell.tsx` `plass`; test `apps/web/src/__tests__/timer-rad-tabell.test.tsx` «Runde 30 funn 2» (rad uten transform; lista inntil knappen under og over, ingen containing block-forelder) |

### 3.3 Attestering

| # | Hva attestanten ser og gjør | Referanse |
|---|---|---|
| 3.3.1 | Siden nås fra firmanavigasjonen (gamle stier videresender). Faner, visninger, ukevelger, «Bare oversikt» og «Ukeoversikt». | `apps/web/src/app/dashbord/firma/timer/attestering/page.tsx:165–515`; `AT/AttesteringTabell.tsx:218`, `:1152–1156` |
| 3.3.2 | **Køen** bygges på serveren pr. eierfirma (`7c2d2190`). Interne prosjekter er med (`01227073`). | `D:9865–9945` |
| 3.3.3 | Handlinger pr. rad, «Attester utvalget», returner med kommentar, gjenåpne. Status vises med ikon. | `AT/AttesteringTabell.tsx:445–539`, `:1172`, `:1298–1305`; `attestering/page.tsx:598–639`; `AT/StatusIkon.tsx` |
| 3.3.4 | **Rette en rad** (RedigerRadModal) og **legge til en linje** (maskin, vare, tillegg, utlegg, reise) fra registreringspanelet. Prosjektlista er filtrert for attestanten. | `AT/AttesteringTabell.tsx:561–568`; `AT/RegistreringPanel.tsx:284–696`; `AT/LeggTilLinje.tsx`; `AT/attestantProsjekter.ts` |
| 3.3.5 | Reise, utlegg og tillegg uten prosjekt samles i gruppen **«Uten prosjekt»**. | `AT/attestering-tabell.ts:392–600` |
| 3.3.6 | Korrigerte linjer får merke. **«Slettet og korrigert»** finnes for både attestant og arbeider. | `KT/KorrigertMerke.tsx`; `apps/web/src/app/dashbord/attestering/slettet-korrigert`; `apps/web/src/app/dashbord/timer/mine/slettet-korrigert` |
| 3.3.7 | Firmaet velger om prosjektleder attesterer fravær. | `D:442–482`; `apps/api/src/services/timer/attestantStatus.ts:38–47` |
| 3.3.8 | **Rapport og eksport** (maler, «Ta med uattesterte», utskrift). Lønnseksporten leser radens nåværende verdier, ikke snapshot. | `apps/web/src/app/dashbord/firma/timer/rapport/page.tsx:160–1823`; `apps/api/src/routes/timer/rapport.ts:~463` |

### 3.4 Avvik prosjektkort ↔ dagskort som påvirker attestering

Spørsmålet var om de to kortene skriver data som kan se ulik ut for attestanten. Svaret er **ja, to alvorlige**.
Ingen av dem gjelder bare ett kort. Begge har samme rot: serveren beskytter ikke attesterte rader på radnivå.

**Skriveveiene** (`D` = dagsseddel.ts):

| Tema | Prosjektkort | Dagskort | Telefonen (`syncBatch`) |
|---|---|---|---|
| Timerad | jobb: `planleggNyJobb` `D:4104`, `lagreJobbTid` `D:7966` | `tilfoyTimerRad` `D:6748`, `oppdaterTimerRad` `D:7421` | sletter og gjenskaper: `createMany` `D:14772` |
| Overtid | serveren deler i én transaksjon `D:4104–4153`, `D:8082–8129` | klienten deler med to kall (`WS` brukOvertidForslag) | telefonen deler lokalt |
| Maskin | `maskin.tilfoy` med kortId → jobbens sted (`jobbStedForMaskin` `D:1475`) | uten kortId → vinduets sted | `createMany` `D:14861` |
| Tillegg | uten timerad-kobling `D:8937` | `sheetTimerId` + `fraDagskort` (typekrav) | `createMany` `D:14829` |
| Byggeplass/underprosjekt | hele jobben flytter `D:8158`, `D:8222` | pr. rad i `oppdaterTimerRad` | ny verdi når raden gjenskapes |
| kortId | ny pr. jobb | regel 3: eldste kort med samme nøkkel (`apps/api/src/services/timer/kortId.ts`) | regel 1/2 + `sikreKortId` `D:14946` |

**Avvikene:**

| ID | Avvik | Referanse | Alvor | Forslag |
|---|---|---|---|---|
| AV1 | **Bare prosjektkortets veier sperrer attesterte rader.** Rad-prosedyrene dagskortet bruker, sperrer ikke. En attestert rad kan endres eller slettes mens status «attestert» står, og lønnseksporten tar med de nye verdiene som attestert. Skjer på en returnert dag med delvis attestering. Webens dagskort skjuler heller ikke redigering av attesterte timerader (bare maskin har `laast`). | Sperrer: `lagreJobbTid` `D:8034`, flytt-jobb `D:1104–1294`, `slettKort` `D:6159`. Sperrer ikke: `oppdaterTimerRad` `D:7421` (bare ved prosjektbytte `D:7566`), `fjernTimerRad` `D:7869`, `fjernDeltReise` `D:7374`, `oppdaterTilleggRad` `D:9040`, `fjernTilleggRad` `D:9201`, `maskin.oppdater` `D:15311`, `maskin.fjern` `D:15418`; `WS:794`, `WS:5704` | 🟡 rettet på branch `fix/w-b93-attestert-stengt` (W-B93, ikke merget) | `krevIkkeLaast` (rad) og `krevJobbIkkeLaast` (jobb, samme telling som `hentKortInnhold`) i `dagsseddel.ts` avviser med nøkkel `timer.feil.linjeAttestert` / `timer.feil.harAttestertLinje` i `oppdaterTimerRad`, `fjernTimerRad`, `fjernDeltReise`, `oppdaterTilleggRad`, `fjernTilleggRad`, `tilfoyTilleggVedlegg`, `fjernTilleggVedlegg`, `maskin.oppdater`, `maskin.fjern`, `splittRadEier`, `forsonDagskort` (godtatt forslag og sletting) og `lagreJobbTid` (nå hele jobben, også tillegg, maskin og vare); `flyttJobbEco`/`flyttJobb` hadde vakt fra før; `sikreTimeradKoblingEtterSync` skriver ikke et attestert tillegg. Sletting var alt sperret (`krevSlettbar`, `krevKortSlettbar`). Attestantens prosedyrer er urørt. Web: `radLaast` og `kortHarLaastLinje` i `timer/[id]/page.tsx` skjuler blyant, søppelkasse, navneklikk, «Del opp» og «Slett jobben». Test: `timer/w-b93-attestert-stengt.integration.test.ts`, `apps/web/src/lib/__tests__/w-b93-attestert-stengt.test.ts`. Opprinnelig: én felles vakt mot attestert/erstattet rad i alle rad-prosedyrene. **B93 ja 2026-12-02** ([mobil-timeforing-plan.md](../mobil-timeforing-plan.md) § 5): stengt på PC og telefon; bestilles som W-B93. |
| AV2 | **Telefonen gjenskaper attesterte rader som ventende.** `syncBatch` sletter og lager timer-, tillegg- og maskinrader på nytt. `createMany` setter ikke `attestertStatus`, så raden får default `pending`, og snapshot forsvinner. Sperren gjelder bare dagen som helhet (`accepted`), ikke radene på en returnert eller sendt dag. | `D:13481–15209` (status `D:13789–13823`, `createMany` `D:14772`, `D:14829`, `D:14861`, `D:14887`); `packages/db-timer/prisma/schema.prisma:275`, `:437`, `:635` | 🟡 rettet på branch `fix/v0-synk-attestert` (V0, ikke merget) | `syncBatch` lar attesterte og erstattede rader stå urørt: timerrader filtreres ut av skriving, sletting og forslag og meldes i `hoppetOver` (telefonen speiler serveren); tillegg og maskin filtreres ut av payload-replace og sletting (`erLaastRad`/`LAASTE_ATTESTERT_STATUSER` i `dagsseddel.ts`). Test: `timer/v0-synk-attestert.integration.test.ts`. |
| AV3 | **Overtid deles ulikt.** I dagskort deler klienten med to kall som ikke er atomiske, og serveren sjekker ikke delingen mot normen. Feiler kall 2, mangler timer hos attestanten. | `D:4104–4153`, `D:8082–8129`; `WS:5999–6009`, `WS:6539–6563` | 🟡 | Flytt dagskortets deling til samme serverprosedyre som prosjektkort. |
| AV4 | **Kort slås sammen i dagskort.** En ny rad uten kortId får regel 3: alle rader med samme prosjekt, byggeplass og underprosjekt blir ett kort. Attestantens hele-jobb-operasjoner (flytt, del opp) og vakten «maskin høyst jobbens arbeid» virker da på det sammenslåtte kortet. | `apps/api/src/services/timer/kortId.ts`; `WS:5363`; `D:8222`, `D:8256`; `packages/shared/src/utils/maskinKapasitet.ts:87`; `packages/shared/src/utils/kortGruppering.ts:113` | 🟡 | Kenneth avgjør om sammenslåing er ønsket i dagskort. Hvis ikke: hver ny dagskort-rad får egen kortId. |
| AV5 | Beskrivelse kreves ved send bare i prosjektkort. `syncBatch` krever den ikke. | `D:9629–9652` | ⚪ | Dokumentert valg. Avklares for telefonen i mobilplanen. |
| AV6 | Tillegg med typekrav «prosjekt og timerad» håndheves bare i dagskort. Prosjektkort og `syncBatch` lagrer dem uten timerad, og de står som egne linjer hos attestanten. | `D:8937–9038` | ⚪ | Dokumentert valg. |
| AV7 | Del opp tar reiser pr. kort i prosjektkort og pr. prosjekt i dagskort. | `D:4723–4750` | ⚪ | Med vilje. |

**B93 besvart ja 2026-12-02.** Kenneth: *«ja, B93 ja -> arbeideren må be attestant om å sende tilbake for redigering -> arbeider kan gjenåpne timerad som enda ikke er attestert, men sendt inn til attesteringskø»* Det som mangler på web og server (W-B93, se
[mobil-timeforing-plan.md](../mobil-timeforing-plan.md) § 5 og § 6):
1. 🟡 Vakten i AV1 i alle rad-prosedyrene, og ingen blyant og søppelkasse på attestert linje — kode på branch
   `fix/w-b93-attestert-stengt` (se AV1), ikke merget. Runde 28 (B118), også 🟡 på samme branch:
   - **Vare:** arbeideren får samme vakt og melding på endre og slett når varen eller timeraden den står på er låst
     (`krevVareIkkeLaast`, `apps/api/src/routes/vareforbruk.ts:89`). Admin/attestant på en annens dag får rådet
     «gjenåpne raden» (`vareforbruk.feil.timeradAttestert`). Web skjuler blyant og søppelkasse
     (`LaasteTimeraderKontekst` i `RaderVare`).
   - **Ny linje:** serveren avviser ny linje med oppgitt kort-id på et kort med låst linje (`krevNyLinjeKortAapen`,
     `D:2614`). Det gjelder timer, delt reise, tillegg, utlegg, maskin, vare (`krevTimerad`) og `forsonDagskort`.
     Web skjuler «+»-knappene på kortet (`kortHarLaastLinje`, `DagskortParKort`). Test:
     `timer/w-b93-runde28.integration.test.ts`.
   - **Kjent rest (M1):** ny linje uten kort-id følger regel 3 og kan havne på et attestert kort med samme nøkkel
     (`apps/api/src/services/timer/kortId.ts:276`).
   - **Kjent rest (M1):** del 2 av en reise delt ved midnatt legges på nabodagen etter kort-regelen uten kort-id, og
     kan havne på et attestert kort der (`D:7382`).
2. 🔴 Ikke bygget (W-B93 holder gjenåpningen hel-dag og vakten uendret; venter B118). «Gjenåpne» på en sendt dag med delvis attestering: serverens vakt (`D:9740–9755`) tas bort, og nullstillingen
   (`D:9757–9782`) hopper over attesterte rader. `send` rører bare rader med «returnert» (`D:9663–9690`), så de
   attesterte står ved ny sending.
3. Om gjenåpningen er samlet for dagen eller pr. rad: B118 i mobilplanen § 10.

**Ikke bekreftet (mistanke):**
- I dagskort tar maskinen byggeplass fra vinduet. Når maskinen kobles til timeraden, kan den få et annet sted enn raden (`D:1475` brukes bare med kortId).
- `syncBatch` leser ikke `lesTimerModus`, så regelen om prosjektbytte bare i dagskort (`D:7555–7564`) gjelder ikke telefonen.
- `returner` (`D:13154`) setter dagen til returned uten å endre radstatus. Rader med status «returnert» som telefonen ikke sender med, kan bli stående, og `attester` (`D:12973`) kan da godta dagen.
- Vareforbruk sperres via `attestertSnapshot` (`krevVareIkkeLaast`, `apps/api/src/routes/vareforbruk.ts:89`), men ingen kode setter vare-snapshot. Den delen av sperren ser død ut; låsen via timeraden virker.
- `isValidStatusTransition` brukes ikke i timer-rutene. Sedelstatus valideres for hånd i hver prosedyre.

### 3.5 Ulikheter i UI mellom modusene (påvirker ikke attesteringen)

| # | Funn | Referanse |
|---|---|---|
| 3.5.1 | Merkene «Lagt til av», «Korrigert av» og «Delt av» vises bare i prosjektkort. Attestantens tekst lover arbeideren dem i begge moduser. | `WS:2001–2010`; `AT/LeggTilLinje.tsx:264` |
| 3.5.2 | Overlappsvarselet vises bare i prosjektkort. Serverfeil ved Lagre vises bare i dagskort. | `WS:1994–1999`, `WS:6336–6342` |
| 3.5.3 | Prosjektkortets tom-tekst nevner «Nytt prosjektkort», men knappen heter «+ Registrer timer». | `WS:3050`, `WS:3155` |
| 3.5.4 | Maskintimer vises med 1 desimal i flytte- og delevinduet, 2 ellers. | `KT/del-opp/FlyttTilKort.tsx:61–89`; `KT/del-opp/DelOppVindu.tsx:29` |
| 3.5.5 | Prosjektets timerside (`[prosjektId]/timer`) viser alle brukerens dager for uka, uten filter på prosjekt eller firma. | `apps/web/src/app/dashbord/[prosjektId]/timer/page.tsx:80–86` |
| 3.5.6 | Firmainnstillingen `timerTilgangDefault` brukes ikke av `arbeiderProsjektWhere`. Valget i «Prosjekttilgang» styrer derfor trolig ikke hvilke prosjekter arbeideren ser (mistanke). | `apps/api/src/routes/organisasjon.ts:1367`; `apps/api/src/trpc/tilgangskontroll.ts:907–953` |
| 3.5.7 | `FolgerMedSeksjon.tsx` brukes bare i tester. Splitt-nøklene står igjen i `nb.json`. | `KT/FolgerMedSeksjon.tsx` |

**Ikke målt:** RedigerRadModal, LinjeRettVindu og ReiseRettVindu i dybden; `rettRadFelt`, `redigerSedelRader`,
`forsonDagskort`; rapportsiden i dybden; firmasidene for lønnsarter, aktiviteter og utleggskategorier;
integrasjonstester (krever DB).
