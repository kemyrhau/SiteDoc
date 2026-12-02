> Del av [Timeføring på web — plan med bilder](../web-timeforing-plan.md): § 3. Seksjonsnumrene er de samme som før delingen.

## 3. Dagens timer på web (målt @ `511bb243`, 2026-12-02)

> **Erstatter målingen WM1–WM108** (develop @ `3b0f1abb`, versjon 20, før w1–w15g ble bygget). Den gamle tabellen
> ligger i git: `git show c56fcf97:docs/claude/web-timeforing/3-malt-mot-koden.md`. WM-numre som andre filer viser
> til, slås opp der. De beskriver koden den gangen, ikke i dag.
>
> **Grunnlag:** lest, ikke kjørt. Linjenumrene gjelder develop @ `511bb243`. Prod er `7af1f0c0` (deploy 2026-12-02),
> som har alt i develop @ `511bb243`, også de to siste mergene:
> - `20ebb14f`: V0 (synken rører ikke attestert rad), W-B93 (attestert linje stengt for arbeideren), attestantens
>   «Del opp» bare når alle linjene venter, og nedtrekk ved knappen;
> - `ab16a149`: dagssum på låst dag og «Kort A»/«Kort B»-merke.
>
> Merget før det, og i prod: `0346be7d` (Del opp, kortmal), `1631ecb0` (runde 23, G1 prosjektvalg, én desimal),
> `01227073` (attestering, interne prosjekter), `7c2d2190` (kø eierfirma), `ca9f12e7` (Splitt rad fra klokka),
> `8093b5dd` (desimalregel), `899751b3` (prosjekttilgang), `bc1b11c7` (runde 26). Hva hver merge endret for brukeren:
> [FUNKSJONSENDRINGER.md](../FUNKSJONSENDRINGER.md).

Forkortelser: `WS` = `apps/web/src/app/dashbord/timer/[id]/page.tsx` (dagssiden), `D` = `apps/api/src/routes/timer/dagsseddel.ts`,
`KT` = `apps/web/src/components/timer/`, `AT` = `apps/web/src/components/attestering/`. **PK** = prosjektkort-modus,
**DK** = dagskort-modus. Firmaet velger modus (`OrganizationSetting.timerRegistreringsmodus`, lest med `lesTimerModus`,
`packages/shared/src/utils/prosjektkort.ts`; radioknapper i `apps/web/src/app/dashbord/firma/innstillinger/page.tsx:1221–1265`).

### 3.1 Hvordan en dag føres

| # | Hva brukeren ser og gjør | Modus | Referanse |
|---|---|---|---|
| 3.1.1 | **Mine timer:** periode (et datosøk overstyrer), filtre som huskes i nettleseren, totaler pr. aktivitet og status, «Vis flere» (50 til), lenken «Slettet og korrigert». Bare kladd kan slettes fra lista. Ikke ansatt → deaktivert Registrer. | begge | `apps/web/src/app/dashbord/timer/mine/page.tsx:300–622`; `KT/RegistrerTimerKnapp.tsx:136–143` |
| 3.1.2 | **PK, ett klikk:** «Registrer timer» lager dagsseddel og første jobb. Aktivitet, prosjekt og byggeplass utledes. Pilen gir «Velg dato», høyst i dag. | PK | `KT/RegistrerTimerKnapp.tsx:163–260`; `apps/web/src/lib/registrerTimer.ts:25–148` |
| 3.1.3 | **DK, skjema:** Registrer er en lenke til «Ny dagsseddel» (dato, prosjekt, aktivitet, arbeidstid fra firmaet). Skjemaet har ingen øvre dato. Serveren lager første timerad selv. | DK | `KT/RegistrerTimerKnapp.tsx:145–152`; `apps/web/src/app/dashbord/timer/ny/page.tsx:60–394`; `D:4551–4619`, `D:6596–6716` |
| 3.1.4 | **PK-dagsside = samleside med ett kort pr. jobb.** Kortet har jobbskjemaet (sted og aktivitet, underprosjekt, fra/til/pause/timer, lønnsart med overtidslinje, «Hva gjorde du? *»), som lagres ved blur med synlig lagrestatus. Under kortet: +Maskin, +Vare (krever Varelager), +Tillegg, +Utlegg, og +Reise når reise-lønnsart finnes. «+ Registrer timer» lager neste jobb. «Dagens ramme» kan endres. | PK | `WS:2718–3245`, `WS:2865–2926`; `apps/web/src/app/dashbord/timer/[id]/JobbSkjema.tsx:521–806` |
| 3.1.5 | **«Send dagen»** er sperret til alt er fylt ut og hopper til kortet som mangler noe. Serveren krever beskrivelse. Brukeren får spørsmål om pause når pausen ikke er ført. | PK | `WS:2849–2859`, `WS:3248–3275`, `WS:729–737`; `D:9713–9735` |
| 3.1.6 | **Flytt jobben** til et annet sted (byggeplass/prosjekt) med reisedialog. Hele jobben flytter. | PK | `KT/del-opp/StedVelger.tsx:169–234`; `D:8230`, `D:8294` |
| 3.1.7 | **DK-dagsside:** rader gruppert pr. prosjekt med «+ Legg til prosjekt», trafikklys, «Send til leder». Timerrad, vare, tillegg og utlegg føres pr. prosjekt. Timerraddialogen deler overtid automatisk. Tillegg med «Føres mot = prosjekt og timerad» må kobles til en timerad (TimeradVelger). | DK | `WS:2101–2201`, `WS:3870–3922`, `WS:5202–6937`, `WS:6079–6089`, `WS:7110–7175`; `apps/web/src/app/dashbord/timer/[id]/TimeradVelger.tsx:28–139` |
| 3.1.8 | **Maskin** føres som timer, ikke fra–til, med forslag og tekst om «høyst» jobbens arbeid. Timerad er valgfri, og maskinen kan ha varelinjer. | begge | `WS:8240–8260`, `WS:8583–8760` |
| 3.1.9 | **Gjenåpne** står på en sendt dag og gjør hele dagen til kladd med alle rader «venter». Har attestanten attestert minst én rad, er knappen grå med «be leder returnere», og serveren avviser. Arbeideren har ingen gjenåpning pr. rad (`gjenaapneRader` er attestantens). Returkommentaren vises når leder har returnert dagen. B93 ja og B118 (2026-12-02) beholder dette: gjenåpning gjelder hele dagen. | begge | `WS:600–614`, `WS:1840–1894`; `D:9795–9874`, `D:12366` |
| 3.1.10 | **Prosjektvalg:** arbeideren ser prosjekter hen er medlem av, pluss firmaets interne prosjekter. Med rolle «attestering» eller «navn», eller som firmaadmin, ser brukeren hele firmalista. Nytt prosjekt kan opprettes fra dialogen. | begge | `apps/api/src/trpc/tilgangskontroll.ts:907–953`; `apps/api/src/routes/prosjekt.ts:150–171`; `KT/NyProsjektDialog.tsx:55–119` |
| 3.1.11 | **Tall:** timer vises med 2 desimaler, mengder med 1, beløp med 2, komma som skilletegn. Eksporten bruker samme formatering. | begge | `apps/web/src/lib/tallformat.ts`; `apps/web/src/lib/timer-rapport-eksport.ts:198` |
| 3.1.12 | **Attestert linje er stengt for arbeideren** (B93 ja, B118). Det gjelder linjer med status attestert eller erstattet, på en redigerbar (returnert) dag: <br>– **Linja:** ingen blyant, søppelkasse eller navneklikk på timer, reise, tillegg og maskin. En vare er stengt når den er attestert, eller når timeraden den står på er det. <br>– **Jobben:** har kortet én attestert linje (timer, maskin, tillegg eller vare), skjules «+»-knappene, «+ Ny timer», «Del opp» og «Slett jobben». <br>– **Serveren:** avviser det samme med «Linja er attestert. Be attestanten sende dagen tilbake for redigering.» (`timer.feil.linjeAttestert`, på jobb- og dagnivå `timer.feil.harAttestertLinje`). ✅ `20ebb14f`, i prod `7af1f0c0`. | begge | Web: `radLaast` `WS:2618`, `kortHarLaastLinje` `WS:2623`, `WS:2939`, `DagskortParKort` `WS:5001`, `RaderVare` `WS:3581` (`LaasteTimeraderKontekst` `WS:315`). Server: § 3.4 AV1 |
| 3.1.13 | **Dagssummen står på alle statuser.** Den står med samme tall på kladd, sendt, returnert og attestert dag. I PK står den i bunnlinja; knappene der («Send dagen», «Slett») vises bare på redigerbar dag. I DK er det summen med trafikklyset («X t av Y t registrert · Reise Z t»). ✅ `ab16a149`, i prod `7af1f0c0`. | begge | PK `WS:3225`; DK `WS:2127`; test `apps/web/src/app/dashbord/timer/[id]/dagssum-last-dag.test.tsx` |

### 3.2 Del opp (erstatter «Splitt rad»)

| # | Hva brukeren ser og gjør | Modus | Referanse |
|---|---|---|---|
| 3.2.1 | **«Del opp»** åpner et vindu som deler jobben i to kort (A og B) etter kortmalen. Kortene vises som par med eget korthode. Pausen fordeles med den delte `splittPause` (shared). | begge | `KT/del-opp/DelOppVindu.tsx:1–183`; `WS:3044–3106`, `WS:4933–5114`; `packages/shared/src/utils/splittPause.ts` |
| 3.2.2 | **Angre** oppdelingen, **flytt en linje** til det andre kortet, og feltet **«Delt»** på delte linjer. | begge | `KT/del-opp/AngreDelOpp.tsx:9–39`; `KT/del-opp/FlyttTilKort.tsx:26–135`; `KT/del-opp/DeltLinjeFelt.tsx:30–115` |
| 3.2.3 | **«Splitt rad» finnes ikke lenger i UI.** `SplittRadModal.tsx` ble slettet i `625e53d0`. Prosedyrene `splittRad` og `splittRadEier` står fortsatt på serveren. | — | `D:12478`, `D:12785` |
| 3.2.4 | Reiser tas med pr. kort i PK og pr. prosjekt i DK (AV7). | begge | `D:4787–4814` |
| 3.2.5 | **Attestanten** har «Del opp» i jobbpanelet som åpnes ved klikk på jobbraden i attesteringslista og i «Åpne dagsseddelen» (ikke i «Rediger sedel»). Knappen vises bare når alle linjene i jobben venter (`kanDeleOpp`, samme krav som serverens `delJobb`); med en attestert linje — også når hele kortet er attestert (runde 30 steg 4) — står «Noe i jobben er attestert. Gjenåpne det før du deler opp jobben.» ved Fra–til i stedet (`ikkeAlleVenterDelOpp`; `delOppStedet`: attestanten, firmavalget «rediger ved attestering», tidsrom, prosjekt og kort-id). ✅ `20ebb14f`, i prod `7af1f0c0`. | attestering | `AT/RegistreringPanel.tsx:283–284`, `:510`; render-test `AT/__tests__/attestant-del-opp.test.tsx` |
| 3.2.6 | Nedtrekkene i et åpnet kort i attesteringstabellen (f.eks. «Prosjekt» på Kort B) åpner ved knappen. Tabellens virtuelle rader plasseres med `top`, ikke `transform` — en transform gjorde raden til containing block for den `fixed` lista (`useFlytendeListe`), så den havnet forskjøvet med radens plass (runde 30, målt av testagenten). Arbeiderens prosjektkort er ikke virtualisert og var ikke rammet. ✅ `20ebb14f`, i prod `7af1f0c0`. | attestering | `KT/TimerRadTabell.tsx:378–384` (`plass`); test `apps/web/src/__tests__/timer-rad-tabell.test.tsx` «Runde 30 funn 2» (rad uten transform; lista inntil knappen under og over, ingen containing block-forelder) |
| 3.2.7 | **«Kort A»/«Kort B» på låst dag.** På dag som er låst for arbeideren (sendt eller attestert), står kortene fra en deling som vanlige kort i tidsrekkefølge, med et lite blått merke «Kort A» eller «Kort B». Det er ikke side om side, og det er ingen knapper. Merket finnes bare i UI og bygger på paret serveren sender (`synligePar`). Det står i hodet på jobbkortet (PK) og på bøtta (DK). På redigerbar dag (kladd, returnert) står paret som før med knappene (3.2.1). I attesteringstabellen står merket ved prosjektnavnet på jobbraden uansett status. ✅ `ab16a149`, i prod `7af1f0c0`. | begge + attestering | `LaastParMerke` `KT/del-opp/DelOppKortPar.tsx:141`; PK `WS:1625`, `WS:3452`; DK `LaastBotteMerke` `WS:5094`; `AT/AttesteringTabell.tsx:804–810`; test `apps/web/src/app/dashbord/timer/[id]/delt-merke-last-dag.test.tsx` |

### 3.3 Attestering

| # | Hva attestanten ser og gjør | Referanse |
|---|---|---|
| 3.3.1 | Siden nås fra firmanavigasjonen (gamle stier videresender). Faner, visninger, ukevelger, «Bare oversikt» og «Ukeoversikt». | `apps/web/src/app/dashbord/firma/timer/attestering/page.tsx:165–515`; `AT/AttesteringTabell.tsx:218`, `:1154–1158` |
| 3.3.2 | **Køen** bygges på serveren pr. eierfirma (`7c2d2190`). Interne prosjekter er med (`01227073`). | `D:9949–10029` |
| 3.3.3 | Handlinger pr. rad, «Attester utvalget», returner med kommentar, gjenåpne. Status vises med ikon. | `AT/AttesteringTabell.tsx:445–539`, `:1174`, `:1300–1307`; `attestering/page.tsx:598–639`; `AT/StatusIkon.tsx` |
| 3.3.4 | **Rette en rad** (RedigerRadModal) og **legge til en linje** (maskin, vare, tillegg, utlegg, reise) fra registreringspanelet. Prosjektlista er filtrert for attestanten. | `AT/AttesteringTabell.tsx:561–568`; `AT/RegistreringPanel.tsx:288–705`; `AT/LeggTilLinje.tsx`; `AT/attestantProsjekter.ts` |
| 3.3.5 | Reise, utlegg og tillegg uten prosjekt samles i gruppen **«Uten prosjekt»**. | `AT/attestering-tabell.ts:392–600` |
| 3.3.6 | Korrigerte linjer får merke. **«Slettet og korrigert»** finnes for både attestant og arbeider. | `KT/KorrigertMerke.tsx`; `apps/web/src/app/dashbord/attestering/slettet-korrigert`; `apps/web/src/app/dashbord/timer/mine/slettet-korrigert` |
| 3.3.7 | Firmaet velger om prosjektleder attesterer fravær. | `D:442–482`; `apps/api/src/services/timer/attestantStatus.ts:38–47` |
| 3.3.8 | **Rapport og eksport** (maler, «Ta med uattesterte», utskrift). Lønnseksporten leser radens nåværende verdier, ikke snapshot. | `apps/web/src/app/dashbord/firma/timer/rapport/page.tsx:160–1823`; `apps/api/src/routes/timer/rapport.ts:~463` |

### 3.4 Avvik prosjektkort ↔ dagskort som påvirker attestering

Spørsmålet var om de to kortene skriver data som kan se ulik ut for attestanten. Målingen @ `c56fcf97` fant **to
alvorlige** (AV1, AV2). Begge hadde samme rot: serveren beskyttet ikke attesterte rader på radnivå. Begge er lukket i
`20ebb14f` (i prod `7af1f0c0`). Det som står igjen (AV3–AV7), gjelder hvordan kortene skrives, ikke låsen.

**Skriveveiene** (`D` = dagsseddel.ts):

| Tema | Prosjektkort | Dagskort | Telefonen (`syncBatch`) |
|---|---|---|---|
| Timerad | jobb: `planleggNyJobb` `D:4168`, `lagreJobbTid` `D:8042` | `tilfoyTimerRad` `D:6812`, `oppdaterTimerRad` `D:7495` | sletter og gjenskaper «skriv»-radene: `createMany` `D:14904`; attestert/erstattet rad hoppes over (`D:14607–14618`) |
| Overtid | serveren deler i én transaksjon `D:4168–4217`, `D:8154–8201` | klienten deler med to kall (`WS` brukOvertidForslag) | telefonen deler lokalt |
| Maskin | `maskin.tilfoy` med kortId → jobbens sted (`jobbStedForMaskin` `D:1475`) | uten kortId → vinduets sted | `createMany` `D:14994`, uten låste rader (`D:14764–14780`) |
| Tillegg | uten timerad-kobling `D:9017` | `sheetTimerId` + `fraDagskort` (typekrav) | `createMany` `D:14962`, uten låste rader (`D:14764–14780`) |
| Byggeplass/underprosjekt | hele jobben flytter `D:8230`, `D:8294` | pr. rad i `oppdaterTimerRad` | ny verdi når raden gjenskapes |
| kortId | ny pr. jobb | regel 3: eldste kort med samme nøkkel (`apps/api/src/services/timer/kortId.ts`) | regel 1/2 + `sikreKortId` `D:15078` |

**Avvikene:**

| ID | Avvik | Referanse | Alvor | Forslag |
|---|---|---|---|---|
| AV1 | **Lukket i `20ebb14f` (W-B93, B93 ja; i prod `7af1f0c0`).** Før: bare prosjektkortets veier sperret attesterte rader, og rad-prosedyrene dagskortet bruker kunne endre en attestert rad mens status «attestert» sto. **Nå** avviser serveren arbeiderens endring, sletting og vedlegg på en attestert eller erstattet linje, fra PC og telefon. En jobb med én attestert linje (timer, maskin, tillegg eller vare; erstattede rader teller ikke) kan ikke endres, flyttes eller deles. Ny linje med oppgitt kort-id avvises på et kort med låst linje. Attestantens prosedyrer (retur, gjenåpning, retting, ny linje på en annens sendte dag) har ikke vakten. | Vaktene: `erLaastRad` `D:2569`, `krevIkkeLaast` `D:2579`, `krevJobbIkkeLaast` `D:2599`, `krevNyLinjeKortAapen` `D:2614`. Rad: `oppdaterTimerRad` `D:7495`, `fjernTimerRad` `D:7944`, `fjernDeltReise` `D:7443` (begge delene), `tilfoyTilleggVedlegg` `D:8891`, `fjernTilleggVedlegg` `D:8987`, `oppdaterTilleggRad` `D:9121`, `fjernTilleggRad` `D:9283`, `maskin.oppdater` `D:15444`, `maskin.fjern` `D:15552`, `splittRadEier` `D:12785`, `forsonDagskort` `D:8399` (godtatt forslag og sletting). Jobb: `lagreJobbTid` `D:8110`; `flyttJobbEco` `D:8230` og `flyttJobb` `D:8294` hadde vakt fra før; sletting via `krevSlettbar` `D:6116`, `krevKortSlettbar` `D:6233`. Ny linje: `tilfoyTimerRad`, `tilfoyDeltReise` `D:7195`, `tilfoyTilleggRad`, `tilfoyUtleggRad` `D:9425`, `maskin.tilfoy` `D:15341`, `forsonDagskort`. Vare: `krevVareIkkeLaast` `apps/api/src/routes/vareforbruk.ts:89` (eieren får `timer.feil.linjeAttestert`; admin/attestant på en annens dag får «gjenåpne raden», `vareforbruk.feil.timeradAttestert`), ny vare i dagskortet `vareforbruk.ts:650`. Synk-koblingen: `sikreTimeradKoblingEtterSync` skriver ikke et attestert tillegg. Web: 3.1.12 | ✅ lukket | **Kjent rest (M1):** ny linje *uten* kort-id følger regel 3 og kan havne på et attestert kort med samme nøkkel (`apps/api/src/services/timer/kortId.ts:276`). Del 2 av en reise delt ved midnatt legges på nabodagen uten kort-id og kan havne på et attestert kort der (`D:7382`). Test: `apps/api/src/routes/timer/w-b93-attestert-stengt.integration.test.ts`, `w-b93-runde28.integration.test.ts`, `apps/web/src/lib/__tests__/w-b93-attestert-stengt.test.ts`. |
| AV2 | **Lukket i `20ebb14f` (V0; i prod `7af1f0c0`).** Før: `syncBatch` slettet og laget timer-, tillegg- og maskinrader på nytt, `createMany` satte ikke `attestertStatus`, og en attestert rad ble ventende igjen. **Nå** står en attestert eller erstattet rad urørt. Timerraden filtreres ut av skriving, sletting og forslag og meldes i `hoppetOver`, så telefonen speiler serverens rad. Eldre apper som ikke kjenner feltet, får `ok` og synker resten av dagen. Tillegg og maskin filtreres ut av erstatning og sletting; de har ingen `hoppetOver`-kanal, så telefonen får `ok`, og serveren beholder raden. | `syncBatch` `D:13566`; timer `D:14607–14618`; tillegg/maskin `laasteIder` `D:14748–14780`; `LAASTE_ATTESTERT_STATUSER` `D:2568`; default `pending` i `packages/db-timer/prisma/schema.prisma:275`, `:437`, `:635` | ✅ lukket | Telefonen viser i dag ikke at en tillegg- eller maskinlinje ble stående på serveren (M1/M2 i mobilplanen). Test: `apps/api/src/routes/timer/v0-synk-attestert.integration.test.ts`. |
| AV3 | **Overtid deles ulikt.** I dagskort deler klienten med to kall som ikke er atomiske, og serveren sjekker ikke delingen mot normen. Feiler kall 2, mangler timer hos attestanten. | `D:4168–4217`, `D:8154–8201`; `WS:6079–6089`, `WS:6619–6643` | 🟡 | Flytt dagskortets deling til samme serverprosedyre som prosjektkort. |
| AV4 | **Lukket i W-B116 (B116 nei, Kenneth 2026-12-02 «Ja på begge»; 🟡 levert på `feat/w-b116-eget-kort`, ikke merget).** Før: en ny dagskort-rad uten kortId fikk regel 3, så alle rader med samme prosjekt, byggeplass og underprosjekt ble ett kort. Nå: dagskort-vinduet sender en ny kort-id for en ny arbeidsrad og for en lagret arbeidsrad som får ny nøkkel (`dagskortEgetKort`, `apps/web/src/app/dashbord/timer/[id]/page.tsx`); normal- og overtid-delen deler kortet, og overtid-delen av en lagret rad med uendret nøkkel står i radens kort. `oppdaterTimerRad` tar valgfri `kortId` og bruker den bare når nøkkelen er endret, etter K1–K4 og låst-kort-sjekk (`apps/api/src/routes/timer/dagsseddel.ts`). `sikreKortId` gir tillegg og utlegg uten kort-id som er koblet til en arbeidsrad med samme nøkkel, timeradens kort, i begge moduser (`folgerTimerad`, `apps/api/src/services/timer/kortId.ts`); maskin (K6) og vare fulgte timeraden fra før. Regel 3 står ellers (rader uten timerad, splitting, vareforbruk, `syncBatch` for rader uten id, `forsonDagskort`); rader som alt er slått sammen, står. Prosjektkort-modus er uendret. Tester: `apps/api/src/routes/timer/w-b116-eget-kort.integration.test.ts`, `apps/web/src/app/dashbord/timer/[id]/w-b116-eget-kort.test.tsx`. | `apps/api/src/services/timer/kortId.ts`; `apps/web/src/app/dashbord/timer/[id]/page.tsx`; `apps/api/src/routes/timer/dagsseddel.ts` | 🟡 | Telefonen: D1 gir hver ny rad eget kort lokalt; serveren godtar id-en (regel 1) uten endring. |
| AV5 | Beskrivelse kreves ved send bare i prosjektkort. `syncBatch` krever den ikke. | `D:9713–9736` | ⚪ | Dokumentert valg. Avklares for telefonen i mobilplanen. |
| AV6 | Tillegg med typekrav «prosjekt og timerad» håndheves bare i dagskort. Prosjektkort og `syncBatch` lagrer dem uten timerad, og de står som egne linjer hos attestanten. | `D:9017–9119` | ⚪ | Dokumentert valg. |
| AV7 | Del opp tar reiser pr. kort i prosjektkort og pr. prosjekt i dagskort. | `D:4787–4814` | ⚪ | Med vilje. |

**B93 ja 2026-12-02.** Kenneth: *«ja, B93 ja -> arbeideren må be attestant om å sende tilbake for redigering -> arbeider
kan gjenåpne timerad som enda ikke er attestert, men sendt inn til attesteringskø»*. Bygget som AV1 og AV2 over og
3.1.12. Gjenåpning gjelder hele dagen, og vakten står: er én rad attestert, avviser serveren, og arbeideren ber
attestanten returnere (`D:9824–9839`; B118, [mobil-timeforing-plan.md](../mobil-timeforing-plan.md) § 10). Koden
attesterer pr. rad og kort, mens Kenneth sier at attestering skjer pr. dag. Rettingen står i BACKLOG.

**Ikke bekreftet (mistanke):**
- I dagskort tar maskinen byggeplass fra vinduet. Når maskinen kobles til timeraden, kan den få et annet sted enn raden (`D:1475` brukes bare med kortId).
- `syncBatch` leser ikke `lesTimerModus`, så regelen om prosjektbytte bare i dagskort (`D:7630–7639`) gjelder ikke telefonen.
- `returner` (`D:13239`) setter dagen til returned uten å endre radstatus. Rader med status «returnert» som telefonen ikke sender med, kan bli stående, og `attester` (`D:13058`) kan da godta dagen.
- Vareforbruk sperres via `attestertSnapshot` (`krevVareIkkeLaast`, `apps/api/src/routes/vareforbruk.ts:89`), men ingen kode setter vare-snapshot. Den delen av sperren ser død ut; låsen via timeraden virker.
- `isValidStatusTransition` brukes ikke i timer-rutene. Sedelstatus valideres for hånd i hver prosedyre.

### 3.5 Ulikheter i UI mellom modusene (påvirker ikke attesteringen)

| # | Funn | Referanse |
|---|---|---|
| 3.5.1 | Merkene «Lagt til av», «Korrigert av» og «Delt av» vises bare i prosjektkort. Attestantens tekst lover arbeideren dem i begge moduser. | `WS:2010–2019`; `AT/LeggTilLinje.tsx:264` |
| 3.5.2 | Overlappsvarselet vises bare i prosjektkort. Serverfeil ved Lagre vises bare i dagskort. | `WS:2003–2008`, `WS:6416–6422` |
| 3.5.3 | Prosjektkortets tom-tekst nevner «Nytt prosjektkort», men knappen heter «+ Registrer timer». | `WS:3089`, `WS:3194` |
| 3.5.4 | Maskintimer vises med 1 desimal i flytte- og delevinduet, 2 ellers. | `KT/del-opp/FlyttTilKort.tsx:61–89`; `KT/del-opp/DelOppVindu.tsx:29` |
| 3.5.5 | Prosjektets timerside (`[prosjektId]/timer`) viser alle brukerens dager for uka, uten filter på prosjekt eller firma. | `apps/web/src/app/dashbord/[prosjektId]/timer/page.tsx:80–86` |
| 3.5.6 | Firmainnstillingen `timerTilgangDefault` brukes ikke av `arbeiderProsjektWhere`. Valget i «Prosjekttilgang» styrer derfor trolig ikke hvilke prosjekter arbeideren ser (mistanke). | `apps/api/src/routes/organisasjon.ts:1367`; `apps/api/src/trpc/tilgangskontroll.ts:907–953` |
| 3.5.7 | `FolgerMedSeksjon.tsx` brukes bare i tester. Splitt-nøklene står igjen i `nb.json`. | `KT/FolgerMedSeksjon.tsx` |

**Ikke målt:** RedigerRadModal, LinjeRettVindu og ReiseRettVindu i dybden; `rettRadFelt`, `redigerSedelRader`,
`forsonDagskort`; rapportsiden i dybden; firmasidene for lønnsarter, aktiviteter og utleggskategorier;
integrasjonstester (krever DB).
