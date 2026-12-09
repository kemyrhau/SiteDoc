# Delte pakker — @sitedoc/shared og @sitedoc/ui

## @sitedoc/ui — UI-komponentbibliotek

14 komponenter i `packages/ui/src/`:

| Komponent | Beskrivelse |
|-----------|-------------|
| `Button` | Varianter (primary, secondary, danger, ghost), størrelser, loading |
| `Input` | Tekstinput med label og feilmelding |
| `Textarea` | Flerlinjet med label og feilmelding |
| `Select` | Dropdown med options-array |
| `Card` | Kort-wrapper med valgfri padding |
| `Badge` | Varianter (default, primary, success, warning, danger) |
| `StatusBadge` | Dokumentstatus → oversatt tekst og farge (bruker i18next) |
| `Spinner` | Lastespinner (sm, md, lg) |
| `Modal` | HTML `<dialog>`, fast tittel, lukk-knapp, midtfelt som ruller. Props: `open`, `onClose`, `title`, `children`, `className`, `storrelse` (`liten`/`middels`/`stor`/`ekstraStor`, standard `middels` = `max-w-lg`), `bunn` (fast knapperad), `lukkVedBackdropKlikk` (T7-5b-3: klikk på backdrop kaller onClose). `className` med `max-w-*`/`max-h-*` overstyrer malen via regex-fallback (T7-5b-fix 2026-05-17). Regel: [ui-standarder.md § Modalstørrelse](retningslinjer/ui-standarder.md) (🟡 `fix/modal-mal`). |
| `EmptyState` | Tom tilstand med tittel, beskrivelse, handling |
| `Tooltip` | CSS tooltip (right/bottom) |
| `SidebarIkon` | Ikonknapp med aktiv-markering |
| `Table<T>` | Generisk tabell med sortering, kolonnefiltre, velgbare rader |
| `SearchInput` | Søkefelt med innebygd ikon |

### Fallgruve: Tailwind className-spesifisitet (`max-w-*` o.l.)

Flyttet fra CLAUDE.md § Kodestil 2026-07-10. Wrapper som concatenerer en hardkodet utility FØR caller-s `className` taper i CSS-spesifisitet (f.eks. `max-w-[80vw]` mister mot intern `max-w-lg`). La caller overstyre via regex-fallback: `` className={`w-full ${className}${/\bmax-w-/.test(className) ? "" : " max-w-lg"}`} `` (Modal, `packages/ui/src/modal.tsx`, T7-5b-fix 2026-05-17).

## @sitedoc/shared — Typer, validering og utils

Fire eksportpunkter: `types`, `validation`, `utils`, `i18n`

### i18n (`packages/shared/src/i18n/`)

- 15 språkfiler, like mange nøkler hver (tell `nb.json` ved behov). `en.json` er **master** (`generate.ts` oversetter fra engelsk for bedre presisjon på fagtermer). `nb.json` brukes for nøkkelrekkefølge.
- `index.ts` — `STOETTEDE_SPRAAK` (15 språk med flagg: nb, en, sv, lt, pl, uk, ro, et, fi, cs, de, ru, lv, fr, sq), `SpraakKode` type, `STANDARD_SPRAAK = "nb"`
- `generate.ts` — CLI-script for auto-oversettelse via Google Translate (`google-translate-api-x`). **Variabelvern (2026-10-16):** tjenesten oversetter ellers innholdet i `{{variabel}}` (f.eks. `{{side}}`→`{{côté}}`) så i18next ikke finner variabelen og brukeren ser `{{côté}}` rått — rotårsaken til 221 avvik. `gjenopprettVariabler()` setter hvert `{{…}}`-felt posisjonsvis tilbake til kildens (en) variabelnavn etter oversettelse; avvikende ANTALL felt logges høyt i stedet for å skjules. Vakt: `apps/web/src/__tests__/reprosessering-i18n-interpolasjon.test.ts` sammenligner `{{variabler}}` i alle 15 språk mot nb (fasit).

#### i18n-krav (flyttet fra CLAUDE.md 2026-10-28)

- Alle synlige UI-strenger i web-appen MÅ bruke `t()` fra react-i18next — ALDRI hardkod norsk tekst i JSX. Nøkkelformat `seksjon.noekkel`; gjenbruk eksisterende (`handling.lagre`, `tabell.navn`).
- Data utenfor komponenter (arrays, configs): `labelKey` i stedet for `label`, kall `t()` ved rendering.
- **Gjelder også ikke-JSX:** arknavn i Excel-eksport, PDF-overskrifter og filnavn er synlige strenger og skal gjennom `t()`. `addWorksheet("Per prosjekt")` slapp unna i ett år fordi flaten ikke er JSX.
- **Bruk alltid `--only <dine nøkler>`** når du kjører generatoren for egne nøkler (`pnpm dlx tsx src/i18n/generate.ts --only seksjon.dinNøkkel,seksjon.annen`) — uten flagget genereres alle manglende nøkler, og du drar med deg annen drift inn i din egen diff. Ukjent nøkkel → generatoren stopper og navngir den. Endrer du en eksisterende nøkkel: se «Retter du en ENGELSK kildestreng» under.
- **i18n-diagnostikk:** Mangler en nøkkel i ett språk men finnes i et annet: grep `*.ts`/`*.tsx` først. Brukes den ikke i koden, er den en relikvi som slettes fra alle språk — ikke en manglende oversettelse.

#### Arbeidsflyt for ny i18n-nøkkel

1. Legg til nøkkel i **både** `nb.json` og `en.json`. `en.json` er master — generate.ts oversetter fra engelsk, så engelsk fagterm må være presis.
2. Kjør auto-oversetting fra `packages/shared/`: `pnpm dlx tsx src/i18n/generate.ts` (`tsx` er ikke en dependency i shared — `pnpm --filter @sitedoc/shared exec tsx …` feiler med «Command tsx not found»; `dlx` henter den ad hoc). Default = kun manglende nøkler. `--force` regenererer alle.
3. Verifiser at alle 15 språkfiler har samme antall nøkler etterpå.
4. Stikkprøve-QA på fagtermer for noen utvalgte språk (de/fr/sv/pl typisk) — Google Translate kan ta feil i kontekst. Kjente quirks logget i [BACKLOG.md § i18n](BACKLOG.md): fransk «pause» kan bli oversatt til «saut» (hopp), klønete kildetekst gir klønete oversettelser på alle språk.
5. Mobil + web henter automatisk fra `@sitedoc/shared` ved neste build — ingen separat distribusjon.

#### 🔴 Retter du en ENGELSK kildestreng, oppdager generatoren det ikke

Default-modus fyller kun **manglende** nøkler (`generate.ts:70` — filteret `!eksisterende[key]`
hopper over enhver nøkkel som allerede finnes i målspråket, **også med `--only`**; flagget
begrenser *hvilke* nøkler som fylles, det tvinger ingen oppdatering av eksisterende). Endrer du
teksten i en nøkkel som allerede finnes i alle 15 filer, hopper generatoren over den — en ny
kjøring rører ingenting, og de 13 målspråkene beholder oversettelsen av den *gamle* engelske
teksten. Symptomet er at alt ser grønt ut mens tretten språk sier noe annet enn kilden.
Bekreftet på nytt 2026-09-11 (`firma.innstillinger.reise.lonnsartHjelp` — `--only` fylte ikke
den endrede betydningen; nøkkelen måtte slettes fra de 13 målspråkene først).

To veier, begge riktige:

- **`--force`** — regenererer alle nøkler. Enkelt, men rører hele filsettet og gir en stor diff.
- **Kirurgisk:** slett den ene nøkkelen fra de 13 målspråkene og kjør generatoren på nytt.
  Da fylles kun den, fra ny kilde.

#### 🔴 `standardopsjon.*` er HÅNDKURATERT — ikke regenerer

De 22 `standardopsjon.*`-nøklene (RUH-kategorier, alvorlighetsgrad, trafikklys-/status- og
kontraktstermer) er oversatt med **bransjekontekst** (norsk → EU/ISO-begrep → landets etablerte
HMS-/ISO-term), ikke via Google Translate. Maskinen ga ubrukelige treff her — «Nestenulykke» →
polsk «Prawie panna» (= «nesten en frøken»). `pl`/`lt`/`sq` er faglig kuratert 2026-09-02; de ti
øvrige gjenstår (se ordre `inbox-hms-terminologi-oversettelse.md`).

🔴 **`generate.ts --force` vil OVERSKRIVE disse med maskinoversettelse igjen.** Kjør aldri `--force`
uten å gjenopprette `standardopsjon.*` etterpå. Default-modus (uten `--force`) er trygg — den hopper
over eksisterende nøkler. Ny standardopsjon-streng legges til i nb+en og oversettes **manuelt** per
språk med samme begrunnelseskrav, ikke via generatoren.

**Håndrediger aldri én målspråkfil for å «rette opp».** Da drifter den fra generatoren, og
neste kjøring lar den stå fordi nøkkelen finnes.

Målt 2026-08-28: `kontekstChip.byggeplassLaastGodkjent` ble opprettet med engelsk «Site»,
som ga tysk «Website». Retting til husets etablerte «Building site» (`kontekstChip.byggeplass`,
`timer.felt.byggeplass`) slo ikke gjennom før nøkkelen ble slettet fra de 13 og regenerert
(`fab6deb0` → de «Baustelle», fr «chantier», sv «Byggplatsen»).

🔴 **Sjekk husets term før du finner på en ny engelsk fagterm.** Grep `en.json` for et
eksisterende ord for begrepet — for byggeplass er det «building site». Ett nytt ord i én
nøkkel blir til tretten avvik.

#### Diagnostikk-regel: i18n-diff er ikke alltid en bug

Når en nøkkel mangler i ett språk men finnes i et annet, **verifiser kode-bruk via grep før du antar bug**. Hvis nøkkelen ikke brukes noe sted i `*.ts`/`*.tsx`, er det en relikvi som skal slettes — ikke en bug som skal fylles. Lærdom fra `hjelp.flyt.{bestiller,utforer,godkjenner}` 2026-05-23 (HjelpModal-refaktorering etterlot ubrukte nøkler i en.json).

### Typer (`packages/shared/src/types/`)

- `DocumentStatus` — 9 statusverdier
- `ReportObjectType` — 27 rapportobjekttyper (inkl. PSI-typer info_text/info_image/video/quiz)
- `ReportObjectCategory` — 7 kategorier
- `REPORT_OBJECT_TYPE_META` — Komplett metadata for alle typer
- `TegningPosisjonVerdi` — `{ drawingId, positionX, positionY, drawingName }`
- `VaerVerdi` — `{ temp?, conditions?, wind?, kilde? }`
- `ByggeplassType` (tidligere `BuildingType`), `GeoReferansePunkt`, `GeoReferanse` (utvidet med `ekstraPunkter?: GeoReferansePunkt[]`), `TemplateZone`, `EnterpriseRole`
- `GroupCategory`, `StandardProjectGroup`, `STANDARD_PROJECT_GROUPS`
- `PERMISSIONS` — 15 tillatelser (4 gamle + 11 nye)
- `PERMISSION_LABELS`, `PERMISSION_GROUPS`, `LEGACY_PERMISSION_MAP`, `utvidTillatelser()`
- `DOMAINS`, `DOMAIN_LABELS`
- `CONTAINER_TYPES`, `FOLDER_ACCESS_MODES`, `FOLDER_ACCESS_TYPES`
- `TreObjekt` — Rekursivt objekttre-interface
- `erKontainerType()`, `harForelderObjekt()`, `byggObjektTre()`
- `harBetingelse()` (**deprecated**), `erBetingelseKvalifisert()` (**deprecated**)

### Valideringsschemaer (`packages/shared/src/validation/`)

- `documentStatusSchema`, `reportObjectTypeSchema`, `enterpriseRoleSchema`
- `templateZoneSchema`, `templateCategorySchema`, `templateDomainSchema`
- `gpsDataSchema`, `geoReferanseSchema`
- `createProjectSchema`, `createEnterpriseSchema`, `createByggeplassSchema` (tidligere `createBuildingSchema`)
- `createWorkflowSchema`, `updateWorkflowSchema` (deprecated — erstattet av Dokumentflyt)
- `registrerMedlemSchema` (én komplett registrering — erstattet `addMemberSchema` + `addGroupMemberByEmailSchema`, registreringsmodell fase 1)
- `drawingDisciplineSchema`, `drawingTypeSchema`, `drawingStatusSchema`, `createDrawingSchema`
- `groupCategorySchema`, `createProjectGroupSchema`, `updateProjectGroupSchema`
- `settMappeTilgangSchema`
- Konstantarrayer: `DRAWING_DISCIPLINES`, `DRAWING_TYPES`, `DRAWING_STATUSES`, `GROUP_CATEGORIES`

### Utilities (`packages/shared/src/utils/`)

- `generateProjectNumber(sekvens)` — `SD-YYYYMMDD-XXXX`
- `bestemDagtype(iso, kalender)` / `beregnDagensNorm({dagtype, dagsnorm, helgNormer, kalender})` (`dagNorm.ts`, 🟡 H1a, `feat/h1a-norm-pr-dagtype`) — dagtypen (helligdag i kalenderen går foran ukedagen) og dagens norm: helligdag/firma-fri 0, halvdag `timerOverstyr`, lørdag/søndag `dagsnorm` når firmaet har krysset av dagen (nøkkelen i `helgNormer`; tallet leses ikke, 🟡 `fix/helg-tekst`), ellers 0, hverdag `dagsnorm`. `beregnUkenorm` summerer dagens norm man–fre (5 dager); helgenormen legges aldri til ukenormen (Kenneth 2026-12-06: «en uke kan ikke øke»), vakt i `ukenorm.test.ts`. `normKjent` på `klassifiserArbeidstid`, `vurderOvertidSplitt`, `regnJobbTid`, `beregnOvertidsgrunnlag` og `avvikRetning` skiller kjent norm 0 (alt overtid) fra ukjent (som før); vakt `normKjent.test.ts`.
- `isValidStatusTransition(current, next)` — Lovlige statusoverganger
- `vaerkodeTilTekst(code)` — WMO → norsk
- `beregnSynligeMapper(mapper, bruker)` — Mappesynlighet med arv
- `beregnTransformasjon(ref)` — Similaritetstransformasjon (2 punkter) eller affin transformasjon (3+ punkter via `ekstraPunkter`)
- `beregnKalibreringsFeil(ref)` — Kalibreringsfeil i meter for georeferanse med 3+ punkter
- `gpsTilTegning()`, `tegningTilGps()`, `erInnenforTegning()`
- `utm33TilLatLng()` — UTM sone 33N → WGS84
- `parserKoordinater(tekst)` — UTM33, DMS, desimal
- `velgFilterByggeplass({byggeplassIder, innsjekk, gps, manuelt})` (`standardByggeplass.ts`, ORDRE (22)) — listefilterets byggeplass: ny innsjekk → GPS → sist valgte → null («Velg byggeplass»), nyeste hendelse vinner. Aldri «første». Brukes av web `byggeplass-kontekst.tsx` og mobil `ByggeplassKontekst.tsx`.
- `rensLagretByggeplassValg(id)` (`standardByggeplass.ts`, TILLEGG (22)) — tom verdi og den utgåtte strengen fra før TILLEGG (22) (lagret «hele prosjektet»-valg) leses som `null` (intet valg). Brukes av `velgTimerByggeplass`, web `byggeplass-kontekst.tsx` og mobil `byggeplassFilterValg.ts`.
- `velgTimerByggeplass` (timer) — lagret valg (renset) → GPS → null. TILLEGG (22): en lagret utgått streng gir nå GPS i stedet for null. `velgStandardByggeplass` og eksporten `HELE_PROSJEKTET_VALG` er fjernet (TILLEGG (22)).

- `TIMER_TABELL_KOL` / `TIMER_TABELL_KOL_KEYS` / `TIMER_TABELL_STANDARD` / `timerTabellVerdi(k, linje, under)` / `antallUnderlinjer` (`timerDetaljRader.ts`, ordre d2b-1, 🟡 ikke merget) — kolonnelista for attesteringstabellen og rapportens Detaljer: overskrift (`timer.eksport.<i18n>`), tall-justering, hvilke radtyper kolonnen gjelder, og verdien pr. tekstlinje (maskin og vare nr. 2 står på underlinja). 🟡 w5: standardlista er de 13 kjernekolonnene; `fraTil` («Fra–til» i én celle) og `vareOgMengde` (`vareOgMengdeTekst`: «navn · mengde enhet») er nye. 🟡 A2 (`feat/attestering-a1-a3`, plan § 4.17 punkt 5): `prosjekt` erstatter `prosjektnummer` og `underprosjekt` i standardlista (vakt i `timerTabellKol.test.ts`); begge står fortsatt i `TIMER_TABELL_KOL` og i «Velg parameter». Bare attesteringen bruker standardlista.
- `reiseUnderTerskel(rad)` (`utils/reiseUnderTerskel.ts`, 🟡 A3 `feat/attestering-a1-a3`, plan § 4.17 del D) — `{ enhet, maalt, terskel } | null`: ikke-null bare for en reiselinje der `reiseRegel.regelKategori === "arbeidstid"` (regelen ga arbeidstid, arbeideren førte reisetid) og målt avstand/kjøretid er under terskelen; uten måling `null`. km med én desimal, minutter hele. Brukes av web-attesteringen. Fasit med negativkontroller: `reiseUnderTerskel.test.ts`.
- `løsReiseKort` / `løsOverforingKort` (`reiseManuell.ts`, w15b, 🟡 `feat/web-timer-w15b`, ikke merget) — valgfrie `naar` (`ReiseKortNaar`: `forArbeid`/`etterArbeid`; uten → `tur` = før arbeid, `retur` = etter), `startTid` og `sluttTid` («HH:MM»; ugyldig leses som utelatt). Rettet start: slutt = start + kjøretid; rettet slutt: timer = slutt − start. Klassifisering, terskel og `reiseKjoretidMin` står på firmaets kjøretid. Start uten dagstid går an. Fasit: `reiseManuell.test.ts` § w15b.
- `velgReiseKort(reise, jobber)` / `jobberFraArbeidsrader(rader)` / `jobbRekkefolge(a, b)` (`reiseKort.ts`, w12, 🟡 `feat/web-timer-w12`, ikke merget) — hvilken jobb (kort-id) en reiserad står i (B32 B, B34 B; `web-timeforing-plan.md` § 4.11 del A punkt 3): jobbene på samme sedel og prosjekt, snevret inn på lik underprosjekt, så lik byggeplass (reisens egen mot jobbens effektive; reise uten byggeplass hopper over steget), så utreise → første og retur → siste i visningsrekkefølgen (`jobbRekkefolge`: første arbeidsrads fra-tid, uten tid sist, eldste arbeidsrad, kort-id). Uten retning: før første arbeid → første, ellers siste; uten klokkeslett → første. `null` = ingen jobb (kalleren utleder eget kort). Leser bare reiseraden, endrer den aldri. SQL-tvillingen er w12-utfyllingen i `packages/db-timer`; paritetstesten holder dem like. Fasit: `reiseKort.test.ts`.
- ⚠️ **§ 8.22 punkt 2 (🟡 `feat/web-timer-forenkle`, venter gate):** `velgReiseKort` har ikke lenger `overforing` (byggeplassen er alltid et krav, punkt 6 er ute), `egetReiseKort` tar ikke `overforing`, og `OVERFORING_KORT_BYGGEPLASS` er fjernet. Web bruker ikke `løsOverforingKort` lenger (funksjonen står i `reiseManuell.ts`). Teksten under om overføring er utgått.
- **w15c** (🟡 `feat/web-timer-w15c`, ikke merget; `web-timeforing-plan.md` § 4.15 del E): `velgReiseKort` tar reisens **effektive** byggeplass og valgfri `overforing`. Byggeplassen og et valgt underprosjekt er krav (ingen treff → `null`); reise uten underprosjekt tar «Uten» foran (B48 A). Overføring velger blant alle jobber på prosjektet og gir `null` når den ikke er retur og starter kl. ≥ første arbeid. `egetReiseKort({ userId, dato, nokkel, overforing, jobbKortIder })` gir kort-id for eget kort: overføring → `utledReiseKortId` med byggeplass `OVERFORING_KORT_BYGGEPLASS`; ellers `utledKortId`, eller `utledReiseKortId` når den id-en er en jobbs. `utledReiseKortId` (`kortId.ts`) = md5(`reisekort|…`). SQL-tvillingen er `20261121120000_w15c_reise_kort`. Fasit: `reiseKort.test.ts`.
- `grupperPaaKort` (`kortGruppering.ts`): w12 (🟡 `feat/web-timer-w12`) — reise med kort-id er en linje av typen `reise` sist i kortet (ut, uten retning, retur); hode, rekkefølge og alder fra arbeidsradene; reise uten kort-id i `reise`-bøtta som før. `byggKortRader` har `reise`-linjen.
- `validerKortInvariant` (`kortId.ts`): w12 — en rad med `erReise` sjekkes bare mot K1 (sedel) og K2 (prosjekt), og bestemmer aldri kortets nøkkel (🟡 `feat/web-timer-w12`).
- **S0 — delt timerlogikk** (Kenneth 2026-12-02 «B117. ja», plan `mobil-timeforing-plan.md` § 6 rad S0, GJ4/GJ5/GJ7; flyttet fra web uten synlig endring, telefonen tar dem i bruk i M4/D1):
  - `tallformat.ts` — desimalregelen: `formaterTimer` (2 desimaler), `formaterMengde` (1, 2 ved hundredeler), `formaterBelop` (2), `tallICelle(k, n, sprak)`, `tallLokale`. **`sprak` er påkrevd** (shared har ikke i18next); ugyldig/tomt språk → `nb`. Web `lib/tallformat.ts` er et tynt lag som fyller inn i18next-språket (vakt: `tallformat.test.ts` feiler om weblaget formaterer selv).
  - `timerForvalg.ts` — `standardAktivitetId`, `byggeplassForRegistrering`, `standardRegistrerDato`/`gyldigRegistrerDato` (lokal dato, ikke UTC), `senesteTilTid` (hopper over del 1 av reise delt ved midnatt), `nyJobbForslag`. Web `lib/registrerTimer.ts` og `lib/jobbSkjema.ts` re-eksporterer dem.
  - `timerByggeplass.ts` — `byggeplasserForProsjekt`, `velgStandardByggeplass` (gjeldende → én kandidat → toppbar → null; ikke den fjernede i `standardByggeplass.ts`), `byggeplassErEndret`/`byggeplassPayload`, `radByggeplassLinje` (`t` som parameter), `foreslaByggeplassVedProsjektbytte`. Typen heter `TimerByggeplassValg` (web importerer den som `ByggeplassValg`).
  - `fordelPaaTimerad.ts` — `fordelPaaTimerad`, `botteNokkel`, `harInnhold`: dagskortets rader under timerad / annen timerad / «Ingen timerad».
  - `kortMal.ts` — `KORT_RADER` (radene 1–8), `KORT_RAD_NOKKEL` (etikettnøklene; web `useKortEtikett` leser dem), `KortLinjeAv`, `kortLinjerPerRad(linjer, erArbeidstidReise)` (radene 4–8; web `rader47For` bygger JSX-en). `KortMal.tsx` (DOM) blir på web.
  - Kjente avvik mot telefonens egne regler (desimaler, Til/pause for ny jobb, midnattsreise, aktivitet, byggeplass ved én kandidat, lønnsart, prosjekt, låst dag) er målt og står som spørsmål til M4/D1 — ikke rettet. Lønnsart-forvalget ligger fortsatt i web `page.tsx`.
- `beskrivelseKombinasjon(rad, sedelByggeplass?)`, `forendeBeskrivelse(rader, kombinasjon, sedelByggeplass?)` og `jobberSomManglerBeskrivelse(rader, sedelByggeplass?)` (`prosjektkort.ts`, 🟡 R33-B `feat/r33-web-beskrivelse`, Kenneth 2026-12-03 «første beskrivelse er førende») — «Hva gjorde du?» pr. kombinasjon (prosjekt + effektiv byggeplass + underprosjekt, `kortIdNokkel`): kombinasjonens nøkkel (`null` uten prosjekt), den førende teksten (tidligste arbeidsrad med tekst) og jobbene som mangler (kort i en kombinasjon som har tekst, arver). `sedelByggeplass` = `{ id, projectId } | null`. Web (merke, «Send dagen», `TimerRadDialog`, jobbskjemaets «Som før: …») og serverens `send` bruker dem; attesteringen er urørt. Fasit: `prosjektkort-beskrivelse.test.ts`. Detalj: [timer.md § «Ikke ferdig»](timer.md).
- `vareTimerader(timer, projectId)` (`prosjektkort.ts`, w1 i web-timeføring, 🟡 ikke merget) — timeradene en vare ført på PC kan kobles til: jobbens arbeidsrader (samme prosjekt, ikke reise, over 0 timer, ikke erstattet), sortert på fra-tid. Web `KortVareforbrukModal` forvalger den første og sender den som `sheetTimerId` via `kortVareforbrukInput`. Fasit: `apps/web/src/__tests__/web-timer-w1.test.tsx`.

### Søk-utsnitt (`packages/shared/src/sok/`)

`utsnitt.ts` — ren logikk for treffutsnitt og ordmarkering i FTD-søket, delt av web (`apps/web/src/components/ftd-sok/`, re-eksport) og mobilsøket (`apps/mobile/src/components/sok/`): `byggUtsnitt`, `posisjonsEtikett`, `finnOverlapp`, `delOppTermer`, `søkeTermer`. Test: `utsnitt.test.ts`. Detaljer: [ai-sok.md](ai-sok.md), [mobil.md](mobil.md).

### Bildeannotering (`packages/shared/src/annotering/`)

Tegnemotoren for bildeannotering bor her som ÉN delt kilde — web og mobil deler den (mønster som `@sitedoc/pdf`: HTML-streng i en delt pakke).

- **`ANNOTERINGS_HTML`** (`annoterings-html.ts`) — komplett HTML+JS (Fabric.js) som en streng. Mobil laster den via `WebView source={{ html }}`, web via `<iframe srcDoc>`. Broen er **toveis og selv-detekterende**: `window.ReactNativeWebView.postMessage` (RN) ELLER `window.parent.postMessage` (iframe) — én implementasjon, ingen grener som drifter. Mottak lytter på både `document` (RN Android) og `window` (iOS + iframe). Verktøy: pil/sirkel/firkant/frihånd/tekst + **select** (flytt eksisterende objekt).
- 🔴 **Fabric fra CDN** (`cdnjs`, versjon = `FABRIC_VERSJON`). Web-appen setter ingen CSP-header (`next.config.js`: kun HSTS + X-Frame-Options), så CDN-en laster i begge flater fra samme `<script src>` — én kilde. Endres versjonen, endres den i HTML-strengen OG i `FABRIC_VERSJON` (voktet av `annoterings-html.test.ts`).
- **Ferdig** (A6, 2026-12-05): `lagre(medJpeg)` sender bare laget `{type:'ferdig', lag}` — ingen JPEG, ingen hvit bakgrunn. Bare med `medJpeg` (innbrent bilde uten lag, `trengerUtflatetKopi`) eksporteres som før: JPEG q0.92, hvit bakgrunn, originaloppløsning. Ekte motor-test: `tests/e2e/annotering/en-fil-ferdig.spec.ts`.
- **Eksport (bare `medJpeg`):** JPEG q0.92, hvit bakgrunn, originaloppløsning. 🔴 ALDRI PNG (PNG q1 av foto = 3–4 MB; målt 2026-08-26, BACKLOG-772). Voktet av test.

**Lag-formatet** (`lag.ts`) — én fil pr. annotert bilde (A6, Kenneth 2026-12-05 «2 ja», [annotering-ett-bilde-plan.md](annotering-ett-bilde-plan.md)): `url` = `originalUrl` = originalfotoet, `annotering` = laget, tegnet oppå der bildet vises. Erstatter tre-artefakt-vedtaket 2026-09-29 (utflatet JPEG i `url` i tillegg); vedlegg lagret slik vises som før.

- **Patchene** (`vedlegg.ts`): `byggAnnoteringsPatch(v, lag)` → `{ url: kilde, originalUrl: kilde, annotering: lag }` (kilde = `annoteringsKilde`), ingen ny fil. Et vedlegg i gammel modell går over til ny her; serveren rydder JPEG-en og repointer `Image`-raden ([api.md § Sletting av bilde](api.md)). Unntak: `trengerUtflatetKopi(v)` — innbrent uten lag med egen `originalUrl` (telefon 21.–28.10) — får JPEG og `byggUtflatetPatch` (laget lagres ikke, det hører ikke til originalen). Plan § 3: «uendret for alltid».
- **Godkjent-låsen ser laget** (A6): `vedleggSignatur` (`utils/vedleggLokal.ts`, `samleVedleggIdFilnavn`) er mengden `[id, filnavn, stabilJson(annotering)]`; nøklene sorteres rekursivt fordi jsonb omordner dem. Uten dette slapp en ny annotering gjennom på et godkjent dokument når verken id eller filnavn endres. Tester: `vedleggLokal.test.ts`.

- **Trykk vs. dra** (`plassering.ts`, tvilling inlinet): mus `TEKST_TAP_TERSKEL` = 10 px, touch `TRYKK_TERSKEL_TOUCH` = 22 px (`erTouchHendelse`/`trykkTerskel`/`erGestBeveget`). RETUR velg-alle 2026-10-28: på telefon ble et fingertrykk som vinglet ≥ 10 px et dra, så trykk på en sirkelkant tegnet en ny sirkel. Et touch-trykk under terskelen tegner heller aldri en mini-form. Ekte touch-test (CDP, iPhone 13): `tests/e2e/annotering/trykk-touch.spec.ts`, kjøres med `pnpm --filter @sitedoc/e2e exec playwright test -c playwright.annotering.config.ts` (trenger nett til cdnjs, ingen innlogging).
- **Slett valgt** (ORDRE 8, Kenneth 2026-10-30): motoren melder `{type:'valg', antall}` ved hver valgendring (`etterValgEndring` → `meldValg`). Web (`apps/web/.../rapportobjekter/BildeAnnotering.tsx`) og mobil (`apps/mobile/src/components/BildeAnnotering.tsx`) viser da en rund rød søppelbøtte nede til høyre på bildeflaten, bare når `antall > 0`. Trykk sender `slettValgt`, og `window.slettValgt` fjerner ALLE valgte (også web-«Flytt»s marquee-flervalg) i én handling `{fjernet, elementer:[{obj, indeks, lerretIndeks}]}`. Én Angre legger alle tilbake på samme plass i lista og lag-rekkefølgen (`insertAt`). Ingen bekreftelsesmodal og ingen Delete-/Backspace-tast. Tvilling: `slettValgte` + `fjernet`-grenen i `angreSisteHandling` (`plassering.ts`); vakter i `plassering.test.ts` og `annoterings-html.test.ts`. Mikrotekst: `annotering.slett` + `annotering.slettHjelp`.
- **Bildelasting over broen** (RETUR svart gjenåpning 2026-10-28): HTML-en melder `bildeLastet` når bakgrunnen og ev. lag er lagt på, og `bildeFeil` når bildet ikke lar seg dekode (`settBilde` i `annoterings-html.ts`). Web og mobil holder «Ferdig» av og viser «Laster bildet …» eller `annotering.bildeFeil` til da, aldri en svart flate. Mobil henter bildet via `lastAnnoteringsbilde` (`apps/mobile/src/lib/annoteringsKilde.ts`): lokal fil leses; gyldig-signert server-URL lastes ned med statussjekk og sjekk av magiske byte; rå eller utløpt `/uploads/`-URL (rett etter opplasting, signatur-kun gate → 401) fornyes med tRPC-invalidering på timer (`lib/fornyer.ts`: hvert 2,5 s, maks 3, så feil), og kallstedet sender en levende URL (`FeltDokumentasjon`: `valgtVedlegg.url`). Køen publiserer den rå URL-en til skjemaet først **etter** server-patchen (`lib/vedleggFullforing.ts`), så en refetch alltid kan signere den. Et lag Fabric ikke kan gjenskape (`enlivenObjects` kaster) gir bildet uten objekter + `bildeLastet`, aldri evig lasting. Tester: `annoteringsKilde.test.ts`, `tests/e2e/annotering/gjenaapning.spec.ts`.
- **`AnnoteringsLag`** = `{ fabricVersion, bredde, hoyde, objekter }`. Lagres sammen med vedlegget (Checklist.data). `objekter` er Fabric `toObject().objects` (uten bakgrunnsbildet — det er originalen, lagret separat). `bredde`/`hoyde` er canvas-dimensjonene (display-piksler) da laget ble laget.
- **Laget som SVG** (`lagSvg.ts`, A1 i [annotering-ett-bilde-plan.md](annotering-ett-bilde-plan.md), 2026-12-05). `lagTilSvg(lag, storrelse?)` tegner laget med vår egen tegner, uten Fabric. Det gjør at en Fabric-oppgradering kan ødelegge redigering, men ikke visning.
  - **Former:** gruppe, linje, trekant, sirkel, ellipse, firkant, frihånd og tekst. Geometrien følger Fabric 5: senteret regnes fra origo, med dimensjoner inkludert strek, og ankeret roteres.
  - **Sikkerhet:** tall valideres, farger hvitelistes, tekst og font escapes, og stier tar bare M/L/H/V/Q/C/Z. SVG fra klienten lagres eller kjøres aldri.
  - **Tekst:** tegnes to ganger, først hvit kant og så fyll, fordi `paint-order` ikke virker overalt. Linjene tas fra `textLines`, som «Ferdig» i tegnemotoren lagrer fra 2026-12-05 (`serialiser` i `annoterings-html.ts`). Eldre lag deles på linjeskift, og tekstbokser brytes på anslått tegnbredde.
  - **Tester:**
    - `lagSvg.test.ts`, med én form pr. test og sikkerhetsfall;
    - `tests/e2e/annotering/lag-svg-piksel.spec.ts`, som tegner 11 ekte lag med Fabric 5.3.1 og med SVG-en. Pikselavviket er 1,5–6,4 %, med tak på 8 %. En negativkontroll forskyver laget.
- **`visningsBilde(v)`** (`vedlegg.ts`) avgjør hva som vises:
  - har vedlegget lag og `url` = `originalUrl` (rå sti, signaturen fjernes), er det ny modell og gir `{ url, lag }`. Laget tegnes da oppå originalen;
  - ellers gir den `{ url }`, som før. En gammel utflatet JPEG har pilene brent inn og får aldri lag oppå, så pilene blir ikke doble.
  - Web bruker den fra A2 (`AnnotertBilde`, [web.md § Bildeannotering](web.md)). PDF bruker den fra A3 (`sammenstilling.ts`, [dokumentgenerering-plan.md](dokumentgenerering-plan.md)). Telefonen bruker den fra A4 (`AnnoteringsLagOverlegg`, [mobil.md](mobil.md)). Bilder-modulen og zip-eksporten bruker den fra A5 via `lagForBildefil` (Image-raden kjenner bare én fil; laget hører til den bare når raden peker på `originalUrl`) — [web.md § Kartvisning og bildeeksport](web.md).
- 🔴 **`FABRIC_VERSJON`** lagres MED hvert lag: JSON-en er Fabrics eget serialiseringsformat, og en framtidig oppgradering kan gjøre gamle lag uleselige. Med versjonen lagret kan feilsøking om to år SE hvorfor. Originalen består uansett, og visningen går via vår egen `lagTilSvg`, ikke Fabric — et lag Fabric ikke kan lese koster redigerbarhet, ikke bildet eller pilene i visning. Gamle utflatede JPEG-er består som før.
- **`reskalerLagObjekt(obj, ratio)`** — koordinat-normalisering: et lag laget på én canvas-størrelse (mobil) åpnet på en annen (web) reskaleres mot lagret `bredde`. Type-agnostisk (`left`/`top`/`scaleX`/`scaleY` dekker alle Fabric-typer). 🔴 **Tvilling** inlinet i `ANNOTERINGS_HTML` (HTML-strengen kan ikke importere); denne er den testbare — endres formelen ett sted, endres den begge. Tester: `lag.test.ts`.

Web-side (opplasting, `originalUrl`-bevaring, gjenåpne-på-original, bakoverkompat): `apps/web/.../rapportobjekter/annotering-lag.ts` + [web.md § Bildeannotering](web.md). Mobil-side (lag + `originalUrl` som web fra 2026-10-28, offline-original i køen): [mobil.md § Bildeannotering](mobil.md). Delte vedlegg-regler: `annotering/vedlegg.ts` (`annoteringsKilde` — med lag originalen, uten lag `url`; `byggAnnoteringsPatch` — ny modell, `url` = `originalUrl`; `trengerUtflatetKopi`/`byggUtflatetPatch` — innbrent uten lag) + `vedlegg.test.ts`. Lag på tvers av flatene: `tests/e2e/annotering/lag-paa-tvers.spec.ts`.
