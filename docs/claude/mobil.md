# Mobil — React Native / Expo

## React Native-mønstre

- **Modal-rendering:** ALLTID `<Modal visible={...}>` — ALDRI `{betingelse && <Modal>}` (animasjonsfrys)
- **SafeAreaView i Modals:** Bruk fra `react-native` (IKKE `react-native-safe-area-context`)
- **Tastatur i modaler med felt (16b, 2026-11-06):** rulleflaten er `TastaturScrollView` (`apps/mobile/src/components/timer-detalj/TastaturScrollView.tsx`, `automaticallyAdjustKeyboardInsets` + `keyboardShouldPersistTaps="handled"`), ikke `KeyboardAvoidingView` med `keyboardVerticalOffset={0}` — det løftet for lite i pageSheet og dekket felt. iOS ruller feltet med fokus fram over tastaturet; Android er uendret. Velgerlister (FlatList/ScrollView med søkefelt) i `timer-detalj/` har samme prop. Vakttest: `tastatur-innsetter-vakt.test.ts`. **Varesøket i «Registrer vareforbruk» (ORDRE 37, 2026-11-07):** `KortVareforbrukModal` ruller «Vare»-blokka til toppen når søkefeltet har fokus og tastaturet er oppe (`keyboardDidShow`, eller med en gang om tastaturet alt er oppe), så treffene vises over tastaturet i både prosjektkortet og Bekreft dag. Logikk i `apps/mobile/src/utils/varesokRulling.ts` (lytteren fjernes ved blur/unmount); `TastaturScrollView` videresender ref, øvrige kallere sender ingen. Vakt: `dagskort-isolert-vakt.test.ts` § ORDRE 37 + `varesokRulling.test.ts`. **Lagre over tastaturet (R33-T, Kenneth 2026-12-03: «Alle fire»):** `TastaturFerdig` tar `lagre` og viser «Ferdig» til venstre og skjemaets Lagre-knapp til høyre i linja over tastaturet (iOS `InputAccessoryView`, del av tastaturets ramme). Tekstfeltene i timer-, maskin-, tillegg-, utlegg-, arbeidstid-, Del opp-, vare-, fravær- og rad-tillegg-skjemaet er `TastaturTekstInput` med `tastaturLagre`; Bekreft dag har «Bekreft» i samme linje (`tastaturInnhold`). Hvert felt har sin egen linje med unik id (`useId`), montert rett etter feltet: Fabric (RN 0.81) kobler en `InputAccessoryView` til bare første felt med samme `nativeID`, så en delt id ga linje på ett felt og tom linje på resten (RETUR R33-T, simulator). `autoFocus` på iOS kjøres etter montering (`setTimeout(focus, 0)`), ellers åpner første tastatur uten linja. Trykk utenfor tidsvelgeren (`FraTilTidFelt`) lagrer valgt tid — før forkastet den den, så første Lagre lagret gammel tid. Tillegg velges med knapper når firmaet har 1–7 aktive tillegg (`TILLEGG_KNAPPER_MAKS`, `TilleggSeksjon.tsx`), ellers velgerlisten med søk over 7. Vakt: `tastatur-innsetter-vakt.test.ts` § R33-T.
- **React Query invalidering:** Invalider query-cache etter mutasjoner
- **`InteractionManager.runAfterInteractions`:** MÅ brukes etter kamera/picker lukkes
- **Lukkeknapp i modaler/fullskjerm:** ALLTID i en header-bar under SafeAreaView — ALDRI absolutt posisjonert (havner under notch/Dynamic Island). Standard: `<X size={22} color="#ffffff" />` med `hitSlop={12}` i en `flex-row items-center px-4 py-3` View. Se `PdfForhandsvisning.tsx` som referanse.

- **Farger (`apps/mobile/tailwind.config.ts`):** `sitedoc-header`, `sitedoc-header-dark`, `sitedoc-blue`, `sitedoc-blue-light` og `sitedoc-primary` (= `#1e40af`, samme som `sitedoc-blue`; lagt til 2026-11-03 — før det droppet NativeWind `bg-/text-/border-sitedoc-primary` stille, så f.eks. «Vis N treff» i filterarket var usynlig). Ny `sitedoc-*`-klasse krever oppføring her, ellers blir den stille borte.

## Opprettelsesflyt

`OpprettDokumentModal` — brukes for både sjekklister og oppgaver.

**Synlighet uten speil-state (frys-rotårsak, 2026-10-07):** `<Modal visible>` bindes DIREKTE til `synlig`-propen (`OpprettDokumentModal.tsx`). Tidligere speilet modalen `synlig` i en lokal `internSynlig`-state som hang én render etter: når auto-opprett fullførte og parenten satte `synlig=false`, sluttet `return null`-vakten (entydig kontekst) å slå inn mens speilet fortsatt var `true` → en native `<Modal visible={true}>` ble montert i ÉN render samtidig med `router.push` og etterlot en usynlig, touch-fangende modal-host over sjekklisten (frysen; fjerde gang i klassen a29f89b2 · df86b817 · d4a76020 · 28e55ed5). Ved å binde `visible` til `synlig` kan modalen aldri rendres synlig etter at `synlig` er satt `false`. Opprett-suksess navigerer DIREKTE i `fullførOpprett` (ikke via `<Modal onDismiss>`). Grep-vakt: `oppgave-modal-synlig-vakt.test.ts`.
- **Auto-opprett-skip er nå trygt ved entydig kontekst** (bestiller-faggruppe + flyt + utledet svarer): trykk mal → kort «Oppretter…»-spinner (ingen skjema-flash) → rett inn i utfyllingen, ingen «Opprett»-bekreftelse. Ved reell flertydighet (≥2 faggrupper/flyter) beholdes skjemaet for manuelt valg.
- **Flyt-oppløsning = serverens `mal.opprettbareFlytIder` (én sannhet med mal-velgeren):** Modalen bygger flyt-kandidatene FRA det server-feltet (`mal.hentForProsjekt`, `mal.ts:84-95` — samme registrator-medlemskaps-regel som `sjekkliste.opprett`/`oppgave.opprett` validerer på), ikke en egen klient-regel. Bestiller = flytens eier-faggruppe (`df.faggruppeId`); utfører = medlem `rolle="utforer"` (fallback eier = intern flyt) — paritet med web `malFlytStatus`. Retter divergens der en mal vises opprettbar i velgeren, men opprett feilet med «Dokumentflyt er påkrevd»: den gamle `matchendeDokumentflyter` krevde at brukerens EGEN faggruppe var flytens bestiller (bommet på registrator via gruppe/projectMember), OG modalen sendte aldri `dokumentflytId` i mutate-payloaden. Nå auto-velges/​sendes `dokumentflytId` fra kandidat-flyten. Ingen server-endring (`verifiserFaggruppeTilhorighet` godtar bestiller=eier-faggruppe via flyt-medlemskap). `fix/mobil-opprett-flytresolusjon`.
- **Bestiller-faggruppe**: Auto-velges når det finnes kun 1 eier-faggruppe blant de opprettbare flytene for malen
- **Utfører/svarer**: Auto fra valgt dokumentflyt (read-only), medlem `rolle="utforer"`
- **Tittel**: Oppgave = malnavn (redigerbar); API tildeler løpenummer
- **Lokasjon**: GPS-auto + sist brukt byggeplass/tegning, redigerbar i modalen. Ved auto-opprett er GPS **best-effort** — det som er utledet ved opprett tas med, vi venter ikke (fallback-stigen: manglende signal blokkerer aldri opprettelse). Lokasjon kan settes i detaljskjermen etterpå. GPS-på-chip + post-opprett-patch = senere mobil-chip-runde (P4a #2/#3, backlogget)
- **VIKTIG**: Ikke bruk `presentationStyle="pageSheet"` på Modal — forstyrrer navigering etter dismiss på iOS
- Etter opprettelse navigeres til detaljskjermen for umiddelbar registrering

## Bildeannotering

- Annotert bilde erstatter original in-place via `erstattVedlegg()` — ingen duplikater
- `BildeAnnotering`-komponent (`apps/mobile/src/components/BildeAnnotering.tsx`) returnerer annotert fil → `FeltDokumentasjon` oppdaterer vedleggets URL
- Opplastingskø håndterer ny fil med samme vedlegg-ID
- **Fullskjerm-bildevisning** (ORDRE 2026-12-04, `feat/sjekkliste-bildevisning`): trykk på et bilde i filmrullen (også i lesemodus) åpner `BildeVisning` (`apps/mobile/src/components/BildeVisning.tsx`): sveip fram/tilbake og ‹ › (stopper i endene; pilene fra runde 39 funn B, `pilIndeks`), zoom med to fingre 1–5× og dobbelttrykk, dra når zoomet (gesture-handler + reanimated — virker på iOS og Android; sveip er sperret mens zoomet), «n / N» og X øverst. Viser det annoterte bildet (`miniatyrKilde`). «Annoter» nederst (ikke i lesemodus) lukker visningen og åpner dagens annotering via samme vei som verktøylinja (etter `onDismiss` på iOS). Ferdig og Avbryt åpner visningen igjen på samme bilde, når annoteringsmodalen er borte (iOS `onDismiss`, Android straks; `tilbakeTilVisning`, runde 40 steg 2 — mobil følger web). Åpnet fra verktøylinja: ingen visning etterpå. **Langt trykk** gir markeringen (verktøylinja ‹ › Slett Annoter) som før; andre vedlegg markeres på vanlig trykk. Gjelder sjekkliste, oppgave og PSI (og HMS). Flyten (åpningsindeks, lukk, Annoter → annotering etter lukk: iOS via `onDismiss`, Android straks) er rene funksjoner i `components/bildeVisningFlyt.ts`, testet pr. plattform i `bildeVisningFlyt.test.ts`. Vakter: `rapportobjekter/bildevisning-vakt.test.ts`; bla-logikk i shared `bildeBla.ts`. Pinch-zoom verifiseres i simulator
- **Tegnemotoren er DELT:** HTML-strengen bor i `@sitedoc/shared` (`packages/shared/src/annotering/annoterings-html.ts`, `ANNOTERINGS_HTML`) og deles med web-flatens annotering. Broen er toveis (mobil: `window.ReactNativeWebView`; web: `window.parent.postMessage`) — ÉN implementasjon. Verktøy-etikettene går via i18n (`annotering.*`), ikke lenger hardkodet i `BildeAnnotering.tsx`
- 🟢 **Redigerbar annotering, som web** (Kenneth 2026-10-28, `fix/annotering-mobil-lag`): Ferdig lagrer laget (`Vedlegg.annotering`) og den nye JPEG-en, og `originalUrl` settes én gang (`lib/annoteringLagring.ts`, regler i `@sitedoc/shared` `annotering/vedlegg.ts`, delt med web). Gjenåpning åpner originalen med laget i **Flytt** (`annoteringsApning` → `BildeAnnotering` `lag`-prop, nytt Flytt-verktøy først i linja), så objektene kan velges, flyttes, endres og slettes. Vedlegg annotert før dette har intet lag og åpnes innbrent (tegn oppå); har de en `originalUrl` uten lag, lagres heller ikke et nytt lag (det ville lagt seg på feil bilde). Kamera-annotering lagrer laget på samme måte (`byggKameraAnnotering`, telefontest 2026-10-29), og et bilde annotert på nytt i kameraet åpnes med originalen og laget. Miniatyren i filmrullen viser aldri `originalUrl` for et annotert vedlegg (`lib/miniatyrKilde.ts`), og «Kunne ikke laste» vises bare i `AutentisertBilde`s terminaltilstand (`fallback`), så en rå eller utløpt URL fornyer seg selv.
- 🟡 **Én fil pr. annotert bilde** (A6, 2026-12-05, `feat/annotering-ett-bilde`, [plan](annotering-ett-bilde-plan.md)): «Ferdig» lager ingen JPEG. `BildeAnnotering` sender `lagre` uten `medJpeg` og får bare laget; `FeltDokumentasjon` (skjema og kamera) lagrer `byggNyModellAnnotering` (`lib/annoteringLagring.ts`): `url` = `originalUrl` = originalen, `annotering` = laget, via `erstattVedlegg` — ingen ny køoppføring og ingen `forrigeUrl`. Er originalen lokal, bytter fotoets egen køoppføring både `url` og `originalUrl` når den er oppe, og feltet holdes unna serveren til da. JPEG-veien står bare for `trengerMobilJpeg`: innbrent uten lag med egen `originalUrl`, eller en eldre annotert JPEG som fortsatt ligger lokalt i køen (kappløp-vernet kansellerer den). Vakter: `rapportobjekter/annotering-en-fil-vakt.test.ts` (6, med negativkontroll), `lib/annoteringLagring.test.ts`.
- 🟡 **Annoteringslaget som SVG oppå originalen** (A4, 2026-12-05, `feat/annotering-ett-bilde`, [plan](annotering-ett-bilde-plan.md)): `components/AnnoteringsLagOverlegg.tsx` tegner `lagTilSvg(lag)` med react-native-svg (`parse` + `SvgAst`) i rammen til fotoet — filmrullen (`cover`, 2 px innrykk når valgt), fullskjerm `BildeVisning` (`contain`, inne i den zoomede flaten) og kamerastripa (bare når miniatyren er originalen). Laget kommer fra `visningsBilde(v)`, så bare ny modell (`url` = `originalUrl`) får overlegg; gamle vedlegg (`url` ≠ `originalUrl`) vises uendret. Parseren dekoder ikke XML-entiteter i tekst (simulatoren viste «-&gt;»), så `lib/svgTekst.ts` dekoder i middleware. `miniatyrKilde` gir ny modell lokalfila som et vanlig foto, og `flatUtOriginaler` (`@sitedoc/shared` `repeaterRad.ts`) flater aldri ny modell — originalen er eneste fil. Sjekken skjer før predikatet, så `flatUtForeldreloseOriginaler` aldri melder et ny-modell-vedlegg som tapt (gate C vilkår 2, 2026-12-05). Et ny-modell-vedlegg som ikke kommer opp, ligger lokalt med laget og holder feltet unna serveren, som et vanlig ulastet foto. Målt i simulator (iPhone SE 3, iOS 17, Expo Go dev-modus): montering av 40 miniatyrer 33 ms uten lag, 100 ms med 10 lag, 252 ms med 40 lag (median av 10). Vakter: `annoteringslag-overlegg-vakt.test.ts`, `lib/svgTekst.test.ts`, `lib/miniatyrKilde.test.ts`.
- 🟢 **Smal bildefornyelse** (Hjem-frys, telefontest 2026-10-29): `AutentisertBilde` krever `fornyKilde`, og en utløpt eller rå signatur invaliderer kun kildens stier (`fornyelsesStier` i `lib/bildeKilde.ts`: dokument → `sjekkliste.hentMedId`/`oppgave.hentMedId`/`psi.hentMedObjekter`, mappedokument, tillegg- og utleggsvedlegg). Før kalte den `utils.invalidate()` uten filter, så ett bilde i fornyelse hentet alle monterte lister på nytt, også Hjems tunge sjekkliste- og oppgavelister, og Hjem fryste i flere sekunder. Debouncen (`lagNokkelDebounce` i `@sitedoc/shared`) teller monterte bilder og rydder en ventende invalidering når den siste avmonteres. 🟡 Web (`SignertBilde`, `SignertLenke`) kaller fortsatt `utils.invalidate()` uten filter.
- 🟢 **Annoteringseditoren fornyer smalt** (ORDRE 3, telefon 74d447fa 2026-10-29): `BildeAnnotering` krever også `fornyKilde`, og fornyeren (`lib/fornyer.ts`) kaller `invaliderFornyelse` (`lib/bildeKilde.ts`) — aldri `utils.invalidate()`. Før hentet tre fornyelsesforsøk alle monterte lister på nytt, og lista bak sto med spinner. Før fornyeren starter sendes ventende autolagring via `SkjemaLagringKontekst` (levert av `sjekkliste/[id]` og `oppgave/[id]`; `skalLagreForFornyelse` i `lib/annoteringsStatus.ts`): en rå `originalUrl` kan bare signeres når serveren har den. Ikke på lest eller låst dokument, og én gang pr. fornyelse. «Laster bildet …» har en frist på 15 s (`ANNOTERING_LASTE_TIDSGRENSE_MS`) og gir så «Bildet kunne ikke åpnes». Utfallet av `lastAnnoteringsbilde` logges med `console.warn` også i produksjon — grunn og kildetype, aldri URL-en. 🟡 Er det annoterte bildet selv fortsatt lokalt (i køen), holdes feltet utenfor lagringen (`utelatFeltMedLokaleVedlegg`), og fornyelsen kan da ikke lykkes før opplastingen er ferdig.
- 🟢 **Autolagring sender aldri signerte URL-er** (ORDRE 5, KD11 2026-10-29): `feltVerdier` kan bære `/uploads/`-URL-er med `?exp=&sig=` — init fyller dem fra den signerte `hentMedId`-responsen, og annoteringen bygde `originalUrl` fra visningskopien (`hentFeltVerdi`, regresjon fra `777f85f7`). Serveren avviser slike URL-er for hele feltet (`avvisForgiftetVedleggIData`, BAD_REQUEST), og klienten viste da godkjent-varselet og lagret aldri feltet. Nå renser `lagreUtvalg` (`lib/lagreUtvalg.ts`, begge hooks) dataene med `raaVedleggIData` før SQLite og server, og diffen mot basis normaliseres på begge sider; rader som alt er forgiftet i SQLite leges ved neste lagring. `erstattetVedlegg` (`lib/annoteringLagring.ts`) lagrer `originalUrl` rå. Diagnoselogg (`console.warn`, bare i `__DEV__` siden M2 2026-10-30, også `annoteringsUtfallLogg` i `BildeAnnotering`): `[liste]` når `sjekkliste.hentForProsjekt` starter og slutter på sjekklister, Hjem og innboks (`hooks/useListeLogg.ts`, `lib/listeLogg.ts`), og `[annotering] fornyer (editor|bilde) invaliderer …` når en fornyer invaliderer (`fornyelseLogg`, `lib/bildeKilde.ts`). Aldri URL-er eller persondata.
- 🟢 **Sannferdig avvisningsmelding** (ORDRE 6, Kenneth 2026-10-29 — funksjonsendring): en permanent avvist lagring (`klassifiserLagreFeil` → `permanent`, uendret: ingen retry) viser godkjent-teksten (`godkjentLaast.varsel.tekst`) **bare** når dokumentet er avsluttet (`TERMINALE_DOKUMENTSTATUSER`). Ellers vises `lagreAvvist.varsel.tekst`: «Endringen ble avvist av serveren og er ikke lagret – andre ser den ikke. Den ligger bare på denne enheten. Kontakt prosjektadministrator hvis det skjer igjen.» Valget gjøres av `avvisningsVarsel(status)` (`utils/lagreFeil.ts`) med dokumentets status ved avvisningen; begge hooks eksponerer `avvisningVarsel` (i18n-nøkkel eller null) + `lukkAvvisningVarsel`, og `sjekkliste/[id]` og `oppgave/[id]` viser den.
- 🟢 **Emne vises igjen på oppgaver** (ordre 2026-11-03 (5)): `useOppgaveSkjema` ga oppgaveskjermen en håndskrevet feltliste uten `subject`, så `EmneFelt` viste alltid «Legg til emne» selv om emnet var lagret. Feltlista bor nå i `tilOppgaveVisning` (`src/lib/oppgaveVisning.ts`, testet) og tar med `subject`; `UseOppgaveSkjemaResultat["oppgave"]` bærer feltet, så cast-en i `oppgave/[id].tsx` er fjernet. Offline-speilet lagrer hele serversvaret og har `subject`. 🟡 `template.showSubject`/`template.subjects` leses fortsatt via cast i `[id].tsx` — kun type-hull, dataene følger med `template`.
- 🟢 **Emne lagres på retur og når feltet forlates** (telefonfunn 2026-10-29): `EmneFelt` lagret bare med «Lagre»-knappen. Nå lagres også ved retur (`onSubmitEditing`, `returnKeyType="done"`) og blur, som web lagrer på Enter. `emneLagring` (`utils/emneVisning.ts`, testet) lagrer bare når utkastet avviker fra lagret emne, og aldri ved «Avbryt». Avbryt og forslag merker blur-en som ikke-lagrende i `onPressIn`. Gjelder sjekkliste og oppgave. 🟡 En mislykket emne-lagring offline går ikke i synk-køen (`oppdater`-mutasjonen viser feilvarsel).
- **Offline:** annoteres et bilde før originalen er lastet opp, blir `originalUrl` lokalstien, og originalens køoppføring kanselleres ikke (`beholdLokalSti`, `utils/koDedup.ts`). Når den er oppe, bytter køen `originalUrl` (aldri `url`) til server-URL-en i SQLite og i skjemaet (`settOriginalUrlIDokument`, `OpplastingsKoProvider`). Feltet holdes utenfor server-payloaden så lenge `originalUrl` er lokal (`harLokaltVedlegg`). ⚠️ Er skjermen lukket når originalen blir ferdig, får server-JSON-en laget og originalen først ved neste lagring av feltet (`settVedleggUrl` patcher bare `url`).
- **Sikring (RETUR M1, Kontrollør 2026-10-28)** — `lib/originalOpplasting.ts`: originalens lokalfil slettes ikke før SQLite eller en montert skjerm har tatt server-URL-en (`kanSletteForeldetFil`; hook-callbacken returnerer om den tok hendelsen). Kommer originalen aldri opp (fil mangler og oppføringen forkastes, hard feil på `MAKS_FORSOK`, eller oppføringen er borte), flater `ryddForeldreloseOriginaler` i `OpplastingsKoProvider` ut vedlegget (`originalUrl` + `annotering` fjernes, `flatUtOriginaler` i `@sitedoc/shared`) i SQLite og på en montert skjerm. Da når det annoterte bildet og kommentaren serveren som før laget fantes. Kjøres ved oppstart og ved de to hendelsene.

## Statusendring — detalj-redesign M1–M3 (2026-07-30)

Sjekkliste-/oppgave-detaljskjermen ble omstrukturert til **én** flyt-representasjon i
headeren + **P3-mønster** handlingslinje i bunnpanelet. Begge skjermer bruker de samme
FELLES komponentene (ingen duplisert JSX). Speiler web-P3-linjen; ingen server-/statusmaskin-
/ledd-logikk endret — delte kilder: `hentRolleFiltrertHandlinger`, `statusKreverBegrunnelse`,
`byggLedd`/`finnAktivtIndex`.

### M1 — Flytlinje i header (`apps/mobile/src/components/Flytlinje.tsx`)
```
← BEF-002  Befaring betong  [☁][Mottatt]
   [Elektro] → ⟨Byggeleder⟩ +1        ← aktivt ledd = hvit chip, farge-svatt + navn
   ● Du har ballen  /  Venter på Byggeleder
```
- Én linje (erstatter tidligere FlytIndikator + boks-raden i bunn). Farge-svatt (10px) +
  faggruppenavn per ledd; aktivt ledd = hvit chip m/fet tekst. Kompakt: aktiv + nabo, «+N» >3 ledd.
- Mikrotekst under: «Du har ballen» (grønn prikk) når recipient = meg/min gruppe, ellers
  «Venter på [aktivt ledd]». → «hvem har ballen» = 0 taps (synlig).
- Tap → **flyt-sheet (M3)**: ledd vertikalt 1→2→3, nummererte fargede noder, aktivt ledd grønn
  ramme + «DIN TUR»-badge når det er brukerens tur; per ledd faggruppenavn · rolle, ★ hovedansvarlig,
  «(deg)», siste overførings-tidsstempel. Ren visning (ingen statushandlinger), synlig «Lukk».

### M2 — Handlingslinje i bunn (`apps/mobile/src/components/DokumentHandlingslinje.tsx`)
Én primærknapp (kildens `erPrimaer`, ellers første lovlige) full bredde m/retningsnavn
(«Send til [neste ledd]» / «Besvar til [forrige ledd]», fra `byggLedd`) + split-▾ → ÉN sheet
med ALLE øvrige lovlige handlinger fra `hentRolleFiltrertHandlinger` i fabel-rekkefølge:
**framover → Lagre og lukk → destruktive (Avvis, rød) → Videresend → Bytt flyt → Admin.**
Egen flyt-bytte-knapp og ⋯-admin-meny slått sammen inn i denne sheeten.

- **Lagre demotert:** autolagring dekker persistering (alle 21 utfyllbare felttyper, verifisert
  nå-sjekk 2026-07-30) → baren viser «Lagret automatisk HH:MM ✓»-mikrotekst; «Lagre og lukk» bor
  i split-sheeten (validerer ALDRI — utkast kan være ufullstendige).
- **Påkrevd-validering (fabel 2026-07-30):** framover-primær (Send/Besvar) deaktiveres m/caption
  «X påkrevde felt gjenstår» når påkrevde synlige felt mangler — KUN framover. Feltmarkeringen
  (`valideringsfeil`) er veiviseren, captionen er telleren. Erstatter dagens Lagre-knapp-Alert.
- Bekreftelses-sheet ved statushandling beholdt (ER kommentar-inngangen; Avvis krever begrunnelse).
- Ikke-eier/lesevisning: ingen handlingslinje (som før), men flytlinjen (M1) vises alltid.

Klikk-budsjett: **Send 3 → 2 taps** (primær → bekreft), **hvem-har-ballen 0 taps**.

> M4 (Avbryt-affordance i 4 form-modaler) landet separat (`9bbeb2e5`). M5 (tidslinje-kollaps) = backlog.

### Rettighetsbasert UI
`useOppgaveSkjema(id, rettighetInput?)` og `useSjekklisteSkjema(id, rettighetInput?)` — valgfri `rettighetInput` med `utledDokumentRettighet()`. Uten param → gammel status-basert logikk.

## Kollisjonsnotat i utfylling

`TilfoyelseNotat` (`components/rapportobjekter/`) viser tapte offline-kollisjonsverdier under feltet. Teksten bygges av `tilfoyelseVerdiTekst(verdi, t)` i den rene fila `tilfoyelseTekst.ts`: en tapt vær-verdi vises med `formaterVaerTekst` (`vaerTekst.ts` — samme funksjon som `VaerObjekt` bruker); tom → `felt.ingenVaerdata`; ukjent objekt → `kollisjon.notat.kompleksVerdi` (ordre 2026-11-04 (3) P3). Test: `tilfoyelseTekst.test.ts`.

## Oppgave-utfylling

`useOppgaveSkjema`-hook i `apps/mobile/src/hooks/useOppgaveSkjema.ts`. Identisk med sjekkliste-utfylling:

```
[Blå header med Flytlinje (M1)]
─── ScrollView ───
  [Tittel] [Prioritet] [Beskrivelse]
  [Koblinger] [Malobjekter] [Historikk]
─── Bunnpanel ───
  [DokumentHandlingslinje (M2): primær m/retning + split-▾]
```

**Auto-fill:** date→i dag, date_time→nå, person→bruker, company→entreprise, drawing_position→fra oppgavens tegning.

## Dato/tid-felter (Dalux-stil)

- **Dato:** Autoforslag ved trykk, "I dag"-lenke, ×-knapp for å tømme
- **DatoTid:** Splittet dato+tid, "Nå"-lenke, uavhengig redigering

## Bildehåndtering

**Kameraflyt:** kamera åpnes + GPS startes parallelt → bilde tas → komprimering + GPS-resultat hentes → lokal lagring → filmrull → bakgrunnskø → server. Miniatyren i kameraets stripe vises **straks** med det tatte bildet (`lib/kameraStripe.ts`, telefontest 2026-10-29) og bekreftes når vedlegget er registrert. Annotering i stripa åpnes først da, fordi originalens kørad må ligge før annoteringens (kappløpsvernet i `koDedup`). Derfor venter registreringen fortsatt på GPS (opptil 5 s High + 5 s Balanced innendørs), men brukeren ser det ikke. Utløserlåsen frigis rett etter `takePictureAsync`. `__DEV__`-logg `[kamera]` gir ms for opptak, komprimering, GPS og registrering.

**GPS-strategi:**
- GPS-henting starter **samtidig** med kameraåpning (`gpsPromiseRef`) — posisjon er klar når bildet tas
- `hentGps()`: High accuracy med 5s timeout → fallback til Balanced med 5s timeout → null
- KartVisning: GPS med 8s timeout, statusmelding til bruker
- Tillatelse: `requestForegroundPermissionsAsync()` — krever "Når appen er i bruk"

**Strømforbruk-optimalisering:**
- GPS: Balanced accuracy, 5s intervall (ikke continuous high accuracy)
- WebView: Fjernet unødvendig `mediaPlayback`-innstilling, beholdt `allowsInlineMediaPlayback` for WebGL

**Komprimering (`komprimer()`):**
1. 5:4 senter-crop **bare for appens kamera** (ellers hele bildet krympet til pikselbudsjettet) → 2. Maks 1920px → 3. Iterativ kvalitet 300–400 KB → 4. GPS-tag → 5. Lokal lagring
**Kamera vs fil** (🟡 `feat/kvittering-pdf`, ikke merget; Kenneth 2026-12-05 «bilder tatt med kamera i appen, tar bildet direkte i 5:4»): `komprimer(uri, valg)` beskjærer bare når `valg.beskjaer === true` (`KOMPRIMERING_KAMERA`). Kallsteder: KameraModal-veien `rapportobjekter/FeltDokumentasjon.tsx` `håndterKameraBilde` → `komprimer(uri, KOMPRIMERING_KAMERA)`; `taBilde()` har `KOMPRIMERING_KAMERA` som standard; `velgBilde()`/`velgBilder()` (galleri og bildearkiv, også rapportbildenes flervalg) har `KOMPRIMERING_FIL` som standard og beholder bildets forhold. 5:4 er plassen i rapporten (se `web.md` § Bildekomprimering). Tester: `services/bildeKomprimering.test.ts`.
Parameterne (1920 px, 300–400 KB, 5:4, kvalitetsrekken 0,8 → 0,7 … 0,2 + mellomforsøk) bor i `@sitedoc/shared` `bilde/komprimering.ts` og deles med web (`apps/web/src/lib/komprimerBilde.ts`). Vakt: `komprimering.test.ts` feiler hvis `bilde.ts` får egne tall. **Kvitteringer** (`TilleggSeksjon`, `UtleggSeksjon` → `taBilde`/`velgBilde` med `KVITTERING_KOMPRIMERING`) beskjæres ikke (Kenneth 2026-12-05). Hele bildet krympes til pikselbudsjettet 1920×1536 og aldri opp. Rapportbilder fra kameraet beholder 5:4; fra galleriet beholdes hele bildet. **Kvittering som PDF** (🟡 `feat/kvittering-pdf`, ikke merget; Kenneth 2026-12-05 «Ja»): en tredje knapp (PDF-ikon) ved siden av Kamera og Galleri i `TilleggSeksjon` og `UtleggSeksjon` (lagret rad og ny rad) åpner `expo-document-picker` via `services/kvitteringPdf.ts` (`velgKvitteringPdf`, kopi til cache, virker uten nett). Samme regel som web (`kontrollerKvitteringFil`, maks 10 MB, varsel `timer.vedlegg.pdfForStor`). Oppgir ikke velgeren størrelsen, leses den med `FileSystem.getInfoAsync`; er den fortsatt ukjent, avvises fila med samme varsel. Utlegg henter kvitteringen (bilde eller PDF, med mime) via `services/hentKvittering.ts`. PDF-en komprimeres ikke, får `mimeType: application/pdf` i lokal tabell og opplastingskø og sendes uten GPS. Visningen er `KvitteringPdfIkon.tsx`: lokal fil åpnes via delingsarket, opplastet fil via signert URL i nettleseren. Ny rad bærer typen i `PendingKvittering.mimeType` (`services/tilleggUtleggSkriv.ts`; utelatt = JPEG). Tester: `services/kvitteringPdf.test.ts`, `services/hentKvittering.test.ts`. Ingen native modul, ikke noe EAS-bygg.

**Kamerazoom:** `0.5x`/`1x`/`3x` knapper. **5:4 crop-guide:** Halvgjennomsiktig overlay.

**Sensor-basert UI-rotasjon:** Akselerometer, kun UI roterer, terskel 0.55.

**Tidtaker:** Lang-trykk (0.6s) → 2s nedtelling.

**Bildeannotering (Fabric.js):** WebView-basert canvas. Verktøy: pil, sirkel, firkant, frihånd, tekst. Canvas-resize til bildets 5:4. HTML-en er delt med web via `@sitedoc/shared` `ANNOTERINGS_HTML` (se § Bildeannotering).

**Server-URL-håndtering:** `file://` → lokal, `/uploads/...` → `AUTH_CONFIG.apiUrl + url`, `http(s)://` → direkte.

**URL-konstruksjon:** Alle `/uploads/`-URLer MÅ gå via Next.js proxy: `sitedoc.no/api/uploads/...` (IKKE direkte til API-serveren). Dette gjelder både mobilappen og WebView.

**Slett et bilde før feltet nådde serveren** (🟡 `feat/annotering-ett-bilde`, ikke merget; runde 40 RETUR 2, 2026-12-05): når køen er ferdig med et bilde, blir id-en kjent i vedlegg-basisen for feltet som bærer det (tabellfeltet for et radbilde): `leggTilKjentVedlegg` i opplastings-callbacken i begge hooks, og `kjentVedleggIKladd` i køens SQLite-skriving når skjermen er lukket. `lagreUtvalg` sender et felt der et kjent vedlegg mangler lokalt, også når det ellers er likt serveren. Da oppgir `baseVedlegg` id-en, og serveren sletter bildet, også kopien `settVedleggUrl` la på toppnivå — [api.md § Sletting av bilde](api.md#sletting-av-bilde-i-sjekkliste-og-oppgave). Test gjennom de ekte hookene: `hooks/slettFoerSynk-hook.test.ts` med `src/test/renderHook.ts` (minimal renderHook på `react-dom/client`, ingen nye pakker).

**Bilder andre har lagret** (🟡 `feat/annotering-ett-bilde`, ikke merget; ORDRE 2026-12-05, Kenneth: «bildene dukker opp i felt du ikke har endret selv»): telefonen henter på nytt når appen kommer i forgrunnen (`focusManager` på AppState i `providers/index.tsx`) og etter egen lagring. Ved hver ny henting (`dataUpdatedAt`) tar begge hooks serverens ukjente vedlegg inn i felt og tabellceller som er like basisen (`lagreUtvalg` sender dem ikke), uten lokale `file://`-vedlegg, og ikke mens en lagring pågår (`lagrerNaaRef`; oppgave-hooken fikk flagget for dette, det sperrer ikke lagringen). Delt `taInnNyeVedlegg` med web, på rå server-data (`raaVedleggIData`). `basisRef`, `vedleggBasisRef.ider/urler` og kladden (uendret synk-flagg) følger med. `kjenteVedleggRef` (alt i vedlegg-basisen ved hver henting, og id-er som forlater basisen ved vellykket lagring — gate F) hindrer at et bilde slettet her kommer tilbake. Nye rader andre har lagt til, tas ikke inn (verdi er utenfor ordren). Test: `hooks/hentAndresBilder-hook.test.ts`.

**Filmrull:** Horisontal ScrollView med 72×72px thumbnails (IKKE FlatList).

**Bilderekkefølge:** Velg bilde → `◀`/`▶`-piler i verktøylinjen for å flytte. `flyttVedlegg(objektId, vedleggId, "opp"|"ned")` i begge hooks. Rekkefølgen lagres i vedlegg-arrayet og reflekteres i PDF.

**Modal tekstredigering:** Alle tekstfelt bruker Pressable → fullskjerm Modal med **Avbryt** (venstre i header) + «Ferdig»/handling (høyre). Avbryt-affordance er ufravikelig — en handling skal aldri være eneste utvei ut av en modal (FABEL-RAMMEVERK § Effektivitets-gate pkt 5; Kenneth-mobiltest 2026-07-30, «Ny kommentar» hadde kun Send). Mønster: `<Pressable onPress={() => settVisXModal(false)} hitSlop={8}>` med `t("handling.avbryt")`, samme header-plassering som `OpprettDokumentModal.tsx:573`. Gjelder de fire form-modalene som ble fikset: `oppgave/[id].tsx` (Ny kommentar/Dialog, Rediger tittel, Rediger beskrivelse) + `FeltDokumentasjon.tsx` (Feltkommentar). Avbryt forkaster (lukker uten å lagre/sende — utkast reinitialiseres ved neste åpning); høyre knapp lagrer/sender. Merk skillet mot linje 9: **X-ikon**-standarden gjelder rene visnings-/fullskjermmodaler (PDF, kamera, bilde-zoom); **tekst-Avbryt** gjelder skjema-modaler som har en primærhandling (Send/Ferdig/Opprett) til høyre — iOS Cancel/Done-konvensjon.

## Utviklingsmiljø — Tunnel og nettverk

**API-tilkobling og miljøseparasjon:**
- Sporet i git (2026-07-10): **`.env.test`** → `https://api-test.sitedoc.no` og **`.env.production`** → `https://api.sitedoc.no`. Det finnes **ingen** committet `.env` på disk. Koden leser `process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001"` (`apps/mobile/src/config/auth.ts`). Expo (dev-modus, `expo start`) laster `.env`/`.env.development`/`.env.local` — **ikke** `.env.test`/`.env.production` (de krever `NODE_ENV=test`/`production`). En simulator-kjøring trenger derfor en lokal `.env` (kopiér `.env.test` → `.env`, eller SSH-tunnel-varianten under). `eas.json`: **`development`- og `preview`-profilene peker på prod** (`api.sitedoc.no`) — kun én profil på api-test; overstyr env til test for utviklings-kjøring.
- `.env.production` → `https://api.sitedoc.no` (produksjon, brukes av EAS `production`-bygg)
- `hentWebUrl()` i `apps/mobile/src/config/auth.ts` erstatter alle `replace("api.", "")` / `replace("api-test.", "")` kall — gir korrekt web-URL uavhengig av miljø
- Cloudflare Tunnel på PC. Fungerer fra ethvert nettverk.

**SSH-tunnel dev-tilkobling (simulator mot api-test — brukt i Fase 4 2026-07-10):** Simulatoren nådde ikke `api-test.sitedoc.no` direkte pga. **IPv6/AAAA-stall** (samme rotårsak som [simulator-ipv6-nordvpn.md](simulator-ipv6-nordvpn.md) — simulatorens IPv6-oppslag henger). Løsning: SSH-port-forward til server-ny og pek mobil-`.env` på loopback:
- `ssh -N -L 3301:localhost:3301 server-ny` (forward lokal `3301` → api-test på server-ny)
- mobil-`.env`: `EXPO_PUBLIC_API_URL=http://localhost:3301`
- `localhost` løser via IPv4-loopback → omgår AAAA-fella. Verifiser i Metro-loggen at timer-/prosjekt-kall går mot `localhost:3301`, aldri `api.sitedoc.no`.

**Oppstart-sekvens for simulator mot test-API (rekkefølge er ufravikelig — verifisert 2026-07-28):**
1. **Tailscale må være oppe** — `server-ny` nås kun via Tailscale (`100.76.248.15`). Sjekk at noden er tilkoblet i Tailscale-menylinjen. `ping -c3 100.76.248.15` med 100 % pakketap = server-ny offline → tunnelen vil time ut (`ssh: connect ... Operation timed out`, exit 255).
2. **Start SSH-tunnelen** (eget terminalvindu, `ssh -N` blokkerer): `ssh -N -L 3301:localhost:3301 server-ny`. Verifiser: `lsof -nP -iTCP:3301 -sTCP:LISTEN` skal vise `ssh` som lytter; `curl -s -o /dev/null -w "%{http_code}" http://localhost:3301/` → `404` (server svarer, ingen rot-rute) bekrefter at API-et nås.
3. **Start simulator + Metro:** `cd apps/mobile && npx expo start --clear --ios` (auto-booter sim, installerer Expo Go første gang, åpner appen). Bruker Expo Go — **ingen** `expo-dev-client`.
- **Symptom uten tunnel:** appen laster, men dev-login-knappene gir «Dev-bypass feilet: Fetch feilet mot http://localhost:3301/dev-login: Network request failed». Rotårsak er alltid trinn 1–2 (Tailscale/tunnel), ikke appen.
- **Bundling-feil «Unable to resolve … from …» etter pull:** kjør `pnpm install --frozen-lockfile` fra repo-roten — en ny dependency (f.eks. `expo-application`) mangler symlink i `apps/mobile/node_modules` til install er kjørt. Lockfil er allerede i sync, så `--frozen-lockfile` lager kun lenken (ingen lockfil-endring).
- **Checkout-merknad:** aktiv checkout er `~/Documents/Programmering/SiteDoc` (branch `develop`). Den gamle `SiteDoc-develop`-stien finnes ikke lenger.

**Expo dev-server:**
- `pnpm dev:tunnel` — Starter ngrok v3-tunnel + Expo. Telefon og Mac kan være på forskjellige nettverk.
- `npx expo start --clear` — LAN-modus. Krever Mac og telefon på samme WiFi.

**Skriptet `scripts/dev-tunnel.sh`:**
1. Starter `ngrok http 8081` i bakgrunnen
2. Henter tunnel-URL fra ngrok API (localhost:4040)
3. Setter `EXPO_PACKAGER_PROXY_URL` → Expo bruker ngrok-URL i QR-kode
4. Rydder opp ngrok-prosess ved Ctrl+C

**Viktig:** `@expo/ngrok` (v2) er fjernet. Vi bruker systeminstallert ngrok v3 (`brew install ngrok`).

## PSI (Prosjektspesifikk Sikkerhetsinstruks)

**Skjerm:** `apps/mobile/app/psi/[psiId].tsx` — PSI-leser

PSI er en personlig sikkerhetsgjennomgang, IKKE en sjekkliste. Gjennomføres via QR-kode eller innboks-lenke.

**Flyt:** Seksjon-for-seksjon progresjon → quiz → signatur → fullført
- Seksjoner basert på `heading`-objekter i malen
- Tekst/bilder: scroll til bunnen for å gå videre
- Video: må ses ferdig (WebView HTML5 video)
- Quiz: må svare riktig (`PsiQuiz`-komponent med auto-sjekk)
- Signatur: siste seksjon (`PsiSignaturFelt`-komponent med scroll-lås og auto-lagring)
- Forrige/Neste/Lukk-knapper for navigering

**HMS-kort:** HMS-kort-felt + "Har ikke HMS-kort"-avkrysning ved signering

**Hjemskjerm PSI-statuslinje:** Slankt statusbånd (grønn/amber/rød) over innboksen:
- Grønn: PSI fullført og gyldig
- Amber: PSI pågår eller utdatert (ny versjon krever re-signering)
- Rød: PSI ikke gjennomført

**Hjem skjuler en modul bare når den er avslått** (R33-H, Kenneth 2026-12-03: «Alle fire» og «kun skjul når en modul er avslått»; 🟡 `feat/r33-hjem-moduler`, ikke merget). `hjemModulFlagg` (`src/utils/prosjektModul.ts`) gir fire flagg: PSI-kortet og `MannskapInnsjekkKort` (`psi`), 3D-visning / Live View / Tegning + 3D (`3d-visning`, pluss IFC i valgt bygning), Kontrollplaner (`kontrollplan`) og HMS (`hms-avvik`). En modul er på når raden fra `modul.hentForProsjekt` har `status === "aktiv"` (samme regel som web og serverens `krevProsjektModul`); mangler den eller er arkivert/slettet, skjules raden. Oppgaver, Sjekklister, Innboks og «+ Ny» er fundament (Kenneth-vedtak 2026-08-28) og står alltid; HMS-avvik er oppgaver og står i Innboks og Oppgaver uansett modul. **Uten nett:** siste kjente modulstatus pr. prosjekt lagres på enheten (`src/lib/hjemModulLagring.ts`, SecureStore; bare aktive sluger) og brukes når serveren ikke har svart (`velgHjemModuler`); den lagrede verdien gjelder bare prosjektet den ble lest for (`lagretForProsjekt`), så et prosjektbytte før lesingen er ferdig gir ukjent, ikke forrige prosjekts status. **Ukjent status** (aldri hentet, ingen lagret) → alt vises; da viser innsjekk-kortet «krever nett» uten nett, PSI-statuskortet er tomt (ingen PSI-liste uten nett), og 3D-radene krever IFC fra bygningsspørringen. Før R33-H: Kontrollplaner og HMS ble alltid vist, og PSI/3D var skjult når statusen var ukjent. P0 (`dda11b08`) rettet lesingen fra `m.active` til `status`. Vakttester: `src/utils/prosjektModul.test.ts`, `src/lib/hjemModulLagring.test.ts` (nøkkel pr. prosjekt).

**Nye rapportobjekter:** `info_text`, `info_image`, `video` (WebView), `quiz`

**Viktig:** PSI-maler har `category = "psi"` — IKKE `"sjekkliste"`. Skal ALDRI vises i sjekkliste-opprettelsesdialogen.

## Timer (firma timer-modul)

Timeregistrering for feltarbeider. Skjermene ligger i `apps/mobile/app/timer/` (offline-first via lokal Drizzle/SQLite). Detaljer i [docs/claude/timer.md](timer.md).

| Skjerm | Formål |
|--------|--------|
| `index.tsx` | Dagsseddel-liste — leser lokale dagssedler (`dagsseddelLocal`) for innlogget bruker, sortert på dato, m/totaltimer per sedel. Utkast (🟡 `feat/timer-prosjektkort-utkast`, ikke merget): `DagsseddelListe.tsx` fletter inn ikke bekreftede prosjektkort (`utils/utkastListe.ts`) — merket «Ikke bekreftet» på sedelen, eller egen rad med 0 t når datoen ikke har sedel; trykk på GPS-utkast for pågående dag går via `services/sluttDag.ts` (`forberedSluttDag`, samme som «Slutt dag») — se [timer.md § Utkast for prosjektkort](timer.md) |
| `mine.tsx` | «Mine timer» — kompakt rapport på tvers av prosjekter (lokal Drizzle-spørring, klient-side aggregering). Periodevalg: denne uken / forrige uke / denne måneden (egendefinert periode er web-only) |
| «+» (ingen egen skjerm) | ORDRE 36c (🟡 `feat/pluss-manuell-36c`, ikke merget): i prosjektkort-modus åpner «+» `bekreft-dag.tsx` i manuell modus med dagens dato — se [timer.md § ORDRE 36c](timer.md); dagskort-modus som under. ORDRE 17 (2026-11-06): «+» på lista åpner timer-raden direkte (`NyTimerRadFlyt.tsx`): ikke ansatt → `timer.ikkeAnsatt`; prosjektliste (`ProsjektVelgerModal`, GPS-treff forhåndsvalgt øverst med `timer.geoForslag` via `useGeoProsjektForslag`, hoppes over ved ett prosjekt — og (ORDRE 29, 🟡 ikke merget) når innlogget prosjekt er i firmaets liste, se `startvalgForNyRad`; byggeplass utledes av `byggeplassForNyRad` (innlogget → GPS, validert mot katalogen) og arves av en ny sedel) → `TimerRadModal` i opprettelsesmodus (datofelt, lønnsart = firmastandard og aktivitet fra `sistBrukteRadvalg` (R33-T, 2026-12-03), fra/til fra arbeidsdagen). Lagre = `lagreNyTimerRad` (finn-eller-opprett sedel + rad, `services/nyTimerRad.ts`) → sedelen, eller kortskjermen i prosjektkort-modus; eksisterende sedel får `?aapnetEksisterende=1`. Avbryt skriver ingenting. Sendt/akseptert dag: banner `timer.dagSendt` + «Åpne dagen». Sedelens kommentar redigeres i «Endre ramme» (`RedigerArbeidstidModal`). `ny.tsx` er slettet. (Fallbacken for «Slutt dag» → `kildeManglet` via `onNyRad` er fjernet i L3-A — «Velg prosjekt» i `bekreft-dag.tsx`.) |
| `[id]/prosjektkort.tsx` | ORDRE 35 (I2, `feat/prosjektkort-isolert`, ⚠️ venter gate): prosjektkortets samleside i egen rute. `[id].tsx` sender hit med `<Redirect>` i kortmodus; skjermen sender tilbake når firmaet er i dagskort-modus. Glue via `useProsjektkortSedel` (kopi av dagskortets — vakt `prosjektkort-glue-vakt.test.ts`). Se [timer.md § Prosjektkort-rute](timer.md). ORDRE 36b (🟡 `feat/dagsoversikt-36b`, ikke merget): samlesiden og `[id]/kort/[projectId].tsx` rendrer `ProsjektkortDagsoversikt`, og redigering går via `prosjektkort/radLagring.ts` (vakt `radLagring-glue-vakt.test.ts`). Se [timer.md § Dagsoversikt i prosjektkort-modus](timer.md). ORDRE 36c: «+ Nytt prosjektkort» åpner `bekreft-dag.tsx` manuelt med kortets dato låst |
| `[id]/kort/[projectId].tsx` | Ett prosjektkort (prosjekt + byggeplass + underprosjekt). Tillegg og utlegg føres her (🟡 `feat/timer-tillegg-utlegg-kort`, ikke merget): `TilleggSeksjon`/`UtleggSeksjon` med kortets rader (`raderPaaKort`) og `kortFelt`; byggeplass/underprosjekt låst grått i modalen (`KortLaasFelt`). `DagSeksjon` har bare reise. Se [timer.md § Tillegg og utlegg på prosjektkortet](timer.md). 36c-kort (🟡 `feat/36c-kort`, ikke merget): «Endre kort» flytter hele kortet (`KortValgModal` `heleKortet`), «Slett kort» sletter kortets rader (`BekreftSlettModal`); bare utkast/returnert; synkede varer krever nett. Logikk: `prosjektkort/kortRadFlytt.ts` (`flyttKort`, `slettKort`), test `kortHele.test.ts` — se [timer.md § ORDRE 36c](timer.md). ORDRE (23) (🟡 `fix/dagskort-gjenaapne`, ikke merget): sendt sedel får Gjenåpne her også (`GjenaapneKnapp` + `useGjenaapneDagsseddel`, delt med samlesiden; feiltekst under), og «Se hele dagen (N prosjekter)» (`router.dismissTo` til samlesiden) når dagen har flere prosjekter — se [timer.md § Prosjektkort-rute](timer.md) |
| `bekreft-dag.tsx` | **Reise-kort (POST 2026-11-15 (13) L2 § 7 C, 🟡 `feat/reise-kort-l2`):** «+ Reise» i Bekreft dag og prosjektkortet åpner `ReiseKort.tsx` (Tur/Retur/overføring, perioderesolveren `løsOppmote` + `løsReiseKort`/`løsOverforingKort` via `useManuellReise.ts`, lokale perioder, ingen enhetslagring av oppmøtested) — se [timer.md § Reise-kort og overføring](timer.md). **O22 (🟡 `fix/reise-uten-oppmotested`):** uten oppmøtested skriver arbeideren Start/Slutt selv (`reiseKortManuell.ts`, `FraTilTidFelt`, km-avhuking, blå tekst), offline — ingen sperre. L3-A «Bekreft dag» (`feat/timer-bekreft-dag`, ⚠️ venter gate): åpnes av «Slutt dag». DEL 5 glemt dag (`fix/timer-glemt-dag`, ⚠️ venter gate): sluttpanel med anslått slutt som må godkjennes eller rettes, ingen stille sperre (`bekreftSperre` → Alert), sendte datoer vises før lagring, `delvisSendt`-melding, retting over midnatt gir eget kort pr. dato — se [timer.md § DEL 5](timer.md). Viser GPS-forslaget (prosjekt · byggeplass · aktivitet · pr. dato reise ut/retur, fra/til, pause, overtid, årsak når reise mangler); retting regner forslaget på nytt (`forberedBekreftDag`, `utils/bekreftDag.ts`). Ingenting skrives før [Bekreft og lagre] (`bekreftDag`); [Ikke nå] lar dagen stå åpen. Sendt dag → lesemodus + lenke (H7). L3-D (`feat/timer-bekreft-dag-maskin`, ⚠️ venter gate): seksjon «Maskin og varer» (`BekreftDagTilleggSeksjon`) holder maskin/varer i minnet til Bekreft; brudd på maskin ≤ arbeid stopper Bekreft uten skriving ([spec § 3.5](timer-gps-lag3-4-spec.md)). L3-D2 (`feat/timer-bekreft-dag-d2`, ⚠️ venter gate): «+ Varer» skjules når start-datoen mangler timer-rad for prosjektet; sendt start-sedel gir én linje (`timer.bekreftDag.tillegg.startSendt`) uten knapper; skjulte tillegg skrives aldri (`rensTillegg`). Dagskortet (`[id].tsx` → `ProsjektGruppe`) viser vareforbruket lesende pr. prosjekt (`VareforbrukLesListe`). Runde 2 (`feat/bekreft-dag-runde2`, ORDRE 34, ⚠️ venter gate): maskin uten mengde/enhet, varevelger forblir åpen m/ «Ført i dag» (`forblirApen`, standard av), hode-pause synkes, redigerbar overtid (fra-tid + nivå); dagskortet urørt (vakt `dagskort-isolert-vakt.test.ts`). ORDRE 36a (`feat/dagsoversikt-beskrivelse`, ⚠️ venter gate): «Hva gjorde du i dag?» pr. prosjekt med arbeid (`BekreftDagBeskrivelse`, chips = to siste egne beskrivelser på prosjektet siste 30 dager + aktivitetsnavnet, `services/beskrivelseForslag.ts`, kun lokal DB); **påkrevd** — tomt felt sperrer [Bekreft og lagre] før noe skrives (`manglerBeskrivelse` i skjermen og i `bekreftDag`), rød ramme + mikrotekst først etter forsøk, rull + fokus, ingen Alert, gjelder offline. Teksten skrives til arbeidsradenes `beskrivelse` (`anvendDagsforslag`), reise får null; prosjektbytte flytter teksten (`flyttBeskrivelse`). Reise-only/blokkert dato krever ingen tekst. [Spec § 3](dagsoversikt-beskrivelse-spec.md). ORDRE 36b (🟡 `feat/dagsoversikt-36b`): feltet er pr. kort (prosjekt + byggeplass, `utils/beskrivelseKort.ts`) — ett kort pr. prosjekt er uendret. Detaljer i [timer.md § Auto-generering](timer.md). ORDRE 36c (🟡 ikke merget): manuell modus (`opprinnelse=manuell`, `dato`, `laastDato`) uten arbeidsdag/GPS, `forberedManuellDag` (`utils/manuellDag.ts`); valgfritt underprosjekt-valg (tomt ved åpning, vises når prosjektet har aktive underprosjekter) sendes som `ecoId` — se [timer.md § ORDRE 36c](timer.md). RETUR 36c (🟡 `fix/36c-retur`): chips legger til i stedet for å erstatte, feltet ruller over tastaturet med «Ferdig» (iOS `InputAccessoryView`, Android knapp under feltet), reisemeldingen skjules i manuell modus, og kortets byggeplass skrives på rad/maskin når den avviker fra sedelens. RETUR 36c-2 (🟡 `fix/36c-retur-2`): feltet ruller internt (maks 140 pt), skjermen ruller til feltet og følger innholdet, 120 pt luft over tastaturet, ingen lukking ved dra, «Ferdig» er en blå knapp i full bredde — se [timer.md § RETUR 36c-2](timer.md). RETUR 36c-3 (🟡 `fix/36c-retur-3`): eksplisitt «Ingen byggeplass» i manuell modus sender `utenByggeplassValgt`, og en eksisterende sedel med byggeplass får arven løftet (`loftByggeplassArv`) før raden skrives. Radform (🟡 `feat/timer-dagsoversikt-radform`): PRESISERING TILLEGG: seksjonen «Maskin og varer» er erstattet av maskin/varer knyttet til arbeidsrader (`BekreftDagRadTillegg`), linjer uten rad stopper Bekreft (`tilleggUtenRad`). ORDRE 24 + RETUR (24) (Kenneth 2026-11-16): ÉN beskrivelse og ETT sett «+ Maskin / + Varer» pr. prosjektkort (radfeltene er fjernet), og et kort har én dato — en nattevakt 21–06 er to kort med datoen i etiketten (`kortMedArbeid`, `utils/beskrivelseKort.ts`; `kortEtikett` i `bekreft-dag.tsx`); teksten skrives på alle kortets arbeidsrader, maskin/vare kobles til kortets første arbeidsrad og maskintimer utover den fordeles videre innen kortet (`utils/tilleggPaaKort.ts`) — se [timer.md § Dagsoversikt i radform](timer.md). ORDRE Tillegg/Utlegg (🟡 `feat/timer-bekreftdag-tillegg-utlegg`, ikke merget): seksjonen «Tillegg»/«Utlegg» (`BekreftDagLonnUtlegg`, `HjelpIkon`) holder linjene i minnet og skriver dem på første åpne sedel ved Bekreft; hver linje hører til et kort (kortvalg ved flere kort, C5 `feat/timer-tillegg-utlegg-kort`, ⚠️ venter gate — [timer.md § Tillegg og utlegg på prosjektkortet](timer.md)); alle datoer sendt → `tilleggUtleggUtenDag`-Alert; kvitteringer køes etter skriving og ryddes ved forlatelse — se [timer.md § Dagsoversikt i radform](timer.md). Utkast (🟡 `feat/timer-prosjektkort-utkast`, ikke merget): det brukeren fører lagres løpende i `prosjektkort_utkast_local` og gjenopprettes ved neste åpning; «Fortsett senere» / «Ikke nå», rød [Forkast], Bekreft og «Avslutt uten timer» sletter utkastet — se [timer.md § Utkast for prosjektkort](timer.md). Funn 3 (🟡 `fix/timer-telefontest-1311`, ikke merget): manuell modus henter dagens norm-svar for valgt dato (`hentOgCacheArbeidstidSvar`, `normNonce` regner forslaget på nytt), så «Norm fra siste kjente svar» bare vises uten nett — se [timer.md § ORDRE 36c](timer.md). Hullene 2026-12-07 (🟡 `fix/mobil-prosjektkort-funn`, ikke merget): **funn 1** — mobil følger web: arbeiderens Start/Slutt og føringsvalg går foran forslaget også med kjent oppmøtested (`manuellReiseInput`, låsen fjernet), reisevinduet viser Start/Slutt når kjøretid finnes (`kanRetteTid`); ført manuell reise i Bekreft dag er trykkbar og åpner reisevinduet med reisen (`redigerReiseIndeks`, `reiseKortStartFor`), rettet tid festes i kjeden (`perDato.reiseTid`, `lagreManuellReise`/`fjernManuellReise` i `utils/manuellReiseRetting.ts`, regelen `reiseKortTidRettet`), nøklet på reisens id (`manuellReiseNokkel` → `manuell-<id>`; eldre utkast uten id: indeks), så festet tid følger reisen når en annen fjernes; fjernet reise tar sin festede tid med seg. **Reise under terskel (Kenneth 2026-12-08, 🟡 `feat/reise-under-terskel`, ikke merget):** «Reisen blir en egen rad med merket «Reise», men føres som arbeidstid» — ny lokal kolonne `sheet_timer_local.arbeid_reise_retning` («ut»/«retur», NULL ellers; additiv i `migreringer.ts`, vakt `migreringer.arbeidReise.test.ts`), synket begge veier i `timerSync.ts` (eldre server uten feltet lar lokal verdi stå). `ReiseKort.tsx`: «Før som reisetid likevel» er erstattet av «Føres som» Reisetid/Arbeidstid — FASIT Q2 (Kenneth 2026-12-08): «Tidene står som de er når du bytter»: byttet fryser tidene som vises som rettet (`foresSomBytte`, feltrekka urørt), og en reisetid som da står inne i jobben (07:00–07:04 / 14:56–15:00) flytter jobbens kant som arbeidstid-veien (`ReiseKortLagring.kantRetning`, `kantRetningFor`; vakt `foresSomBytte.test.ts`), Start/Slutt/Antall følger feltregelen (`reiseFeltEndret` + `fastEndeFor`, Antall-felt Q3), og lagringen bærer `arbeidReiseRetning` (`reiseArbeidstid.ts` `arbeidReiseRetningFor`). Arbeidstid legges inne i rammen (07:00–07:04 / 14:56–15:00) og jobbens kant flyttes lokalt (`lokalKantFlytt` → shared `finnKantFlytt`), så summen står. Raden vises i dagens reiseliste (`DagSeksjon`, `erReiseMerket`) med trykk til reisevinduet (redigering = slett + ny rad), er ikke kortlinje i prosjektkortet, men teller i arbeidssummen (`ProsjektkortDagsoversikt`); `erReiseRadVisning` og alle arbeid/reise-summer er urørt. Bekreft dag: merket «Reise», arbeidstid-reisen er et fast punkt i kjeden (`planleggKjede`, `dagsforslag.arbeidReise.test.ts`) og skrives med merket (`dagsforslagAnvend.ts`). Del opp regner arbeidstid-reisen som reise (`delOppReiserLokalt.ts`). Auto-reise fra GPS-forslaget (`beregnSegment`) er ikke endret. **RETUR Kontrollør + simulator (2026-12-08):** (1) Push sender `arbeidReiseRetning` bare som «ut»/«retur»; tom lokal kolonne utelates, så serverens merke står (`timerSync-lag2-spor.test.ts`); hoppet rad speiler serverens merke lokalt (`timerSync.test.ts` V2). (2) Rettet arbeid i Bekreft dag (arbeideren har satt Fra/Til) er fast punkt i kjeden og viket ikke for reisen — overlappsperre. Nå flytter `lagreManuellReise` (`kant`, `utils/manuellReiseRetting.ts`) den rettede kanten én gang ved lagring etter `finnKantFlytt` (arbeid 07:05–15:00); retter arbeideren kanten tilbake, står det (vakt gjennom lagringsveien i `dagsforslag.arbeidReise.test.ts`). (3) `lokalKantFlytt` regner aldri en merket rad som jobb (MB7-vakter i `reiseArbeidstid.test.ts`). (4) Lagret reise — reisetid eller arbeidstid-reise — åpnes i reisevinduet med «Føres som» (`aapnesIReiseKort`, `reiseKortStartFraRad`); byttet fryser tidene (Q2), reisetid → arbeidstid gir merket fra retningen, arbeidstid → reisetid gir `erReise`. «Del opp»/«Slett» ligger nederst i reisevinduet (`ReiseKort` `handlinger` → `RadHandlinger`). Overføring, attestert rad og «Hva gjorde du?»-fokus åpner fortsatt `TimerRadModal` (`reiseRadRediger.test.ts`). **RETUR 2 simulator (2026-12-08):** (5) Firmaets tidsrunding (f.eks. 15 min) rundet jobbens flyttede kant (07:05) tilbake til 07:00 — overlappsperre i nytt prosjektkort. Kanten som er flyttet mot reisen merkes (`perDato.arbeidFraMotReise`/`arbeidTilMotReise`, satt av kjeden i `beregnDagsforslag` og av `lagreManuellReise`) og rundes ikke (`arbeidsvinduMs`, som når en utReise berører kanten); arbeiderens egen retting av Fra/Til tar bort merket (`rettDatoEndring`, `utils/fraTilRetting.ts`), så rettet tid rundes som før (vakter med `tidsrundingMinutter: 15` i `dagsforslag.arbeidReise.test.ts`). (6) Lagret reise byttet til Arbeidstid får merket fra `reiseRetning` når vinduet ikke bærer det (`merkeVedLagring` i `reiseArbeidstid.ts`, brukt i `DagSeksjon`); serveren har samme sikkerhetsnett (`arbeidReiseRetningVedSync`, se [timer.md](timer.md)). **Funn 6** — som web (O12 pkt 14): mangler kjøretiden eller byggeplassen, sperres ikke reisevinduet; `useManuellReise` sender `tillatUtenKjoretid`, tiden som henger på arbeidet fylles ut og arbeideren skriver den andre (`utenKjoretid`, tekst `timer.reiseKort.utenByggeplass`/`utenKjoretid`), også offline. **Funn 3** — Fra/Til i datokortet bruker `arbeidFraTil` (`utils/fraTilRetting.ts`): kjede-rader er ikke arbeid, Til = seneste arbeidsslutt. **Funn 4** — forslagspillene i «Hva gjorde du i dag?» er én linje med maks bredde (`BekreftDagBeskrivelse.tsx`) |
| `[id].tsx` | Dagsseddel-detalj — rediger timer-/tillegg-/maskinrader lokalt, send, slett |
| `attestering/index.tsx` + `[id].tsx` | Firma-attestering (firma-kontekst via `useFirma()`, online-only): liste + detalj. Speil av webs `/dashbord/firma/timer/attestering`. Bruker `timer.dagsseddel.kanAttestereFirma`/`hentTilAttesteringFirma` 🟡 R33-L del B: «Returner dagen» (`timer.attestering.returnerDag`) avhenger ikke av avkryssingen — aktiv når dagen er `sent` og har en ventende linje; `ReturnerModal` kaller `returner` (sheetId) uten utvalg, og hele dagen går tilbake, også attesterte linjer. 🟡 R33-L: banneret i `AttesteringDetaljMobil.tsx` velges av `attesteringBanner` (`src/utils/attesteringBanner.ts`); en returnert dag sier «Dagen er sendt tilbake til arbeideren for retting.» (`timer.attestering.container.tilRetting`, som web), ikke «N rader venter på attestering». Mobilen har ingen gjenåpning i attesteringen; «Returner dagen» er aktiv bare på `sent`. Test: `src/utils/attesteringBanner.test.ts`. 🟡 B118 (`feat/attestering-pr-dag`): ingen avkrysning pr. linje; «Attester dagen» (`timer.attestering.tabell.attesterDagen`) kaller `attesterDager({ sheetIds: [sheetId] })`, aktiv når dagen er `sent`, ikke egen og har en ventende linje — 🟡 B118 leveranse 2 (`feat/attestering-trinn`): eller står «Klar for lønn» og brukeren er lønnsansvarlig (`kanAttestereDagen`, `src/utils/attesteringBanner.ts`; serverfeltet `lonnsansvarlig`); køen viser merket «Klar for lønn» (`klarForLonn`) og detaljen banneret `timer.attestering.container.klarForLonn`; attestert linje viser «✓ Attestert · navn dd.mm» (`AttesteringRad.tsx`, `src/utils/attestertMerke.ts`) — [timer.md § Attestering pr. dag](timer.md). Test: `src/utils/attestertMerke.test.ts`. |

**Attestering ≠ Godkjenning:** Attestering = arbeider får lønn for registrert tid (timer-modul). Se [terminologi.md](terminologi.md).

**Synk-status (SYNC-1, 2026-07-10):** lokal `dagsseddelLocal.syncStatus` = `pending | synced | conflict | avvist`. `avvist` (permanent server-avvisning) er **terminal** — raden forlater pending så 30s-retryen stopper, og `[id].tsx` viser rødt banner (`timer.sync.avvist*`) + `TimerSyncStatusBar` rødt varsel (`tellAvvist`). Skilles fra transient `feilet` (beholdes pending, retries). Ren TS-enum-utvidelse i `db/schema.ts` — ingen SQLite-migrering (tekstkolonne). Detaljer i [timer.md § Synk-resultat](timer.md) + [BACKLOG SYNC-1](BACKLOG.md).

**Skriving under push tapes ikke (ORDRE 36e pkt. 1, 🟡 `fix/36e-sync-race`, ikke merget):** `kjorTimerSync` (`apps/mobile/src/services/timerSync.ts`) noterer sedelens `sistEndretLokalt` og tombstone-id-ene når payloaden bygges (`LestVedBygg`). `anvendSvar` setter sedelen `synced` bare når stempelet er uendret ved svar; ellers forblir den `pending`, så pullen i samme kjøring hopper over den og neste kjøring sender raden. Ok-svaret rydder bare tombstones payloaden bar. Pull-nett: en `synced` sedel med timer-rad uten `serverVersjon` skrevet i kjøringens vindu (`kjoringStartet`–`pullNaa`) settes `pending` i stedet for å erstattes. Rotårsak: «Bekreft dag» 09.11 21:07 skrev mens `syncBatch` var i luften, ok-svaret stemplet sedelen synket, og pullen slettet radene. Tester: `timerSync.test.ts` § ORDRE 36e.

**Tillegg og utlegg tapes ikke i pullen (o13, merget `5932f83f`; utvidet o13 pkt. 1 🟡 `fix/mobil-usendt-linje-pull-og-bildelaas`, ikke merget; Kenneth 2026-12-05: «… plutselig så ble tillegget borte i kortet», «bildet til diett forsvant»):** Pull-nettet over gjelder også `sheet_tillegg_local` og `sheet_utlegg_local`. De har ingen `serverVersjon`, så «aldri sendt» = `paaServer` NULL/usann. En `synced` sedel settes `pending`, og pullen erstatter ikke linjene, når en slik linje er skrevet i kjøringens vindu **eller etter sedelens siste synk** (`sistEndretLokalt > sistSynkronisert`) og serveren ikke har linja (id-en mangler i pullen) (`timerSync.ts`, pull-nettet). Ingen evig `pending`: en linje serveren avviser for godt (B118, `paaServer` = usann) ble sendt i en push som lyktes, og push-ok stempler `sistSynkronisert` = nå, som er nyere enn linja. Da slipper nettet, og pullen erstatter som før. Klokkeskjevhet: pullen stempler `sistSynkronisert` med serverens klokke, linjene bærer telefonens. Går telefonen bak, ser `sistSynkronisert`-leddet ikke en fersk linje. Vinduet (telefonens klokke i begge ender) fanger linja skrevet under kjøringen. En linje skrevet før kjøringen holdes av roten: skriveveien setter sedelen `pending`, Gjenåpne skriver ikke over det (under), og pullen hopper over `pending` sedler. Rotårsaken 04.12 er funnet (Gjenåpne, under). Tester: `timerSync.test.ts` § ORDRE 36e («o13», «o13 p1», «klokkeskjevhet»).

**📷-telleren på raden (o13, merget `1cedbbeb`):** `antallVedlegg` i `TilleggRadVis` (`TilleggSeksjon.tsx`) og `UtleggRadVis` (`UtleggSeksjon.tsx`) leses ved hver tegning. Før var den memoisert på `rad.id`, så et vedlegg lagt til i vinduet viste ikke 📷 før kortet ble åpnet på nytt. Raden tegnes på nytt når vinduet lukkes. Test: `vedleggTeller.test.ts` (kildevakt).

**Bildevalg: synkron lås og «Behandler bildet …» (o13 pkt. 4, 🟡 `fix/mobil-usendt-linje-pull-og-bildelaas`, ikke merget):** Kamera/galleri for kvittering på tillegg og utlegg (`VedleggSeksjon` i `TilleggSeksjon.tsx` og `UtleggSeksjon.tsx`, og `UtleggRadModal` for ny rad) går gjennom `useBildeLaas` (`bildeLaas.ts`). Ref-låsen settes før første `await`, så et dobbelttrykk mens galleriet åpner (2–3 s i simulator) starter ikke et nytt valg. `disabled` alene slo først inn etter neste tegning. Fra trykket til miniatyren ligger i lista viser vinduet «Behandler bildet …» (`BehandlerBilde.tsx`). Målt i simulator 05.12: vedlegget ble skrevet, men vinduet viste det gamle bildet i 1–3 s uten tegn til arbeid. I ny-rad-vinduet erstatter teksten knappene mens valget pågår. Test: `bildeLaas.test.ts`.

**Pausen bæres også på en kort dag (ORDRE 36e pkt. 4, 🟡 `fix/36e-sync-race`):** `beregnDagsforslag` (`apps/mobile/src/utils/dagsforslag.ts`) sender pausevinduet gjennom `klemPauseInnIArbeid` før carve. Starter vinduet ikke inne i arbeidstiden (kort dag der `pauseVinduFra` havner etter slutt, eller `fastStart` før sen ankomst), legges pausen midt i arbeidstiden. Ellers trakk forslaget pausen fra timene uten at noen rad bar den (F5 krever klokke-gap), og hodet fikk Σ = 0. ~~Manuell 08–12 + 30 gir rad 08:00–12:00, 3,5 t, pause 30.~~ *Endret 2026-11-13 (ORDRE «pausen trekkes etter 4 ARBEIDStimer», Kenneth: «Ja, etter 4 arbeidstimer»):* dagen får pause først når arbeidet > 5,5 t, så manuell 08–12 gir 0 pause og 4,0 t ([timer.md § Bekreft dag](timer.md)). En pause brukeren selv retter inn, bæres fortsatt (`dagsforslag.retting.test.ts`). Vanlige dager er uendret. Gjelder både «Slutt dag» og manuell modus. Tester: `dagsforslag.retting.test.ts` og `manuellDag.test.ts` § ORDRE 36e pkt. 4.

**Toppen i Bekreft dag regnes av radene (ORDRE 2026-12-08 pkt 3a, 🟡 `fix/reise-uten-kjoretid-iramme`):** topplinjas start er `toppStartIso` (`apps/mobile/src/utils/fraTilRetting.ts`) — tidligste Fra blant datoens rader, ellers segmentets start. Før sto `segmentStartIso` alene: med rettet arbeid (Fra 07:00) og GPS-reisen fjernet (`fjernReise: ["ut"]`) ble segmentet stående på 07:00 minus reisens kjøretid (Kenneths «03:35–15:00», 205 min). Sluttiden er urørt — den deles med boksen «anslått slutt». Vakt: `dagsforslag.retting.test.ts` § pkt 3a (reproduksjon + negativkontroll + kildevakt).

**Tom sedel får nytt hode (ORDRE 36e pkt. 3, 🟡 `fix/36e-sync-race`):** `finnEllerOpprettDagsseddel` (`apps/mobile/src/services/dagsseddelOpprett.ts`) returnerer fortsatt en eksisterende sedel, men når den er draft/returned og har 0 timer-rader settes ramme og flagg fra de nye argumentene som for en ny draft: `startAt`/`endAt` (firma-prefill når de mangler), `sluttTidKilde`, `deltVedMidnatt=false`, `autoGenerert`, pause 0, `pending` + `sistEndretLokalt`. Før lå `sluttTidKilde=system`, `deltVedMidnatt` og rammen 00:00–12:00 igjen i en tom sedel. Sedel med rader og sendt sedel røres ikke. Tester: `dagsseddelOpprett.test.ts`.

**«Dagen er fylt ut automatisk» bare på GPS-dagen (ORDRE 2026-12-08 pkt 3b, 🟡 `fix/mobil-ramme-reise`):** `bekreftDag` sender `manuell: arbeidsdagId === null` til `anvendDagsforslag`, som skriver `autoGenerert: !ctx.manuell` (`apps/mobile/src/utils/dagsforslagAnvend.ts`). Før fikk også manuelt førte dager («+», «+ Nytt prosjektkort») `autoGenerert = true`, og banneret (`timer.autoFyll.tittel`) sto etter Bekreft. En eksisterende sedel med rader beholder flagget. Vakt: `bekreftDag.test.ts` (negativkontroll: GPS-dagen).

**Sedelens lagrede ramme tar med reisen inne i rammen (ORDRE 2026-12-08 «mobil lagrer dagens start som web», 🟡 `fix/mobil-ramme-lagret`):** målt i lokaltest — web lagrer `daily_sheets` 07:00–15:00 når turen 07:00–07:04 ligger i rammen (Per 08.12); telefonen lagret 07:04/07:05 (Ola 12.12/13.12), fordi `anvendDagsforslag` skrev segmentets start (arbeidets start). Nå regner `sedelRammeIso` (`apps/mobile/src/utils/dagsforslagAnvend.ts`) rammen som segmentets vindu utvidet med radene merket `arbeidReiseRetning` (arbeidstid-reise), og den brukes både for ny sedel og når en eksisterende utvides (`utvidArbeidstidsvindu`). Reisetid-rader (`erReise`) ligger utenfor rammen og flytter den ikke. Sync sender `startAt`/`endAt` som før. Allerede lagrede sedler rettes ikke. Vakter: `dagsforslagAnvend.lag2.test.ts` § sedelens ramme, ekte SQLite: ny sedel, append, reisetid-rad med merket (bare `erReise`-vakten holder den ute), vanlig arbeidsrad utenfor segmentet flytter ikke rammen (som web: rammen står), arbeidstid-reise over midnatt (23:56–00:04) flytter ikke rammen. Mutanter røde: ny-sedel-stien, append-stien, uten merke-sjekk, uten `erReise`-sjekk, til-tid rullet over midnatt.

**Normsplitten følger web med arbeidstid-reise (ORDRE 2026-12-08 «telefonens normsplitt følger web», 🟡 `fix/mobil-normsplitt-reise`):** målt — samme dag (07:00–16:00, norm 7,5, pause 30, tur 4 min begge veier) ga 7,50 normaltid i fersk Bekreft dag og 7,43 når turen alt var lagret; web gir 7,43, og hjemturen etter normen sto på Timelønn (web foreslår overtidsart). Nå (`apps/mobile/src/utils/dagsforslag.ts`): (1) `beregnSegment` trekker arbeidstid-reisene (`retting.manuellReise` med `reiseSpor.erReise` false) som ligger før arbeidet fra normen (`arbeidReise` → `bruktNorm`), på datoen `leggTilManuellReise` legger dem (første ikke-blokkerte, `erBlokkertSedel`); (2) `arbeidReiseEtterNormen` kjører shared `vurderOvertidSplitt` over dagens forslagsrader og sedelens lagrede rader med `normTimer`, og en arbeidstid-reise som ligger helt etter normen får dagens valgte overtidsart (`overtidLonnsartId`) eller artens forslag — ikke ved «overtid av» eller ukjent norm. En reise som krysser normen deles ikke (ett kort i kjeden) og står på normaltid. (3) `segmenterIMinutter`: siste del av normsplitten regnes fra minuttene som er igjen, så 56 min overtid er 0,93 (ikke 0,94) og dagen summerer til 8,50. Vakter: `dagsforslag.normsplittReise.test.ts` (fersk og lagret dag gir samme rader, `overtidFra` 15:00, valgt overtidsart, pausen i normaldelen og hele minutter pr. rad (N10), første dato sendt → reisen og normtrekket på neste dato (V1), negativkontroller overtid av / dag under normen); mutanter røde: uten normtrekk, uten minuttregning, uten etter-normen-steget, uten valgt art, uten overtid-av-sjekk, `arbeidReise` tom på alle datoer, og reisen på første dato uten blokkert-sjekk (`manuellReiseDato = segmenter[0]`). Kryssende reise (RETUR N8) deles ikke og står hel på normaltid som ett kort — det følger webens reisevindu (`ReiseKort.tsx` kaller ikke `vurderOvertidSplitt`; webens deling skjer bare i timer-rad-dialogen). Deling ville gitt to rader med samme `kjedeNokkel`, der `planleggKjede` bare styrer første del. Vakt V2 i samme fil. `dagsforslag.arbeidReise.test.ts`: dagen 07:10–15:10 med tur 5 min går 5 min over normen — fiksturen har ingen overtidsart, så linja står i «Velg lønnsart». Lagret `overtidFra` settes bare av arbeideren (stepper, «Legg til overtid», slå sammen linjer) og vinner som før. `dagSlutt` er urørt.

**Forsoning flytter utlegg (F1, 🟡 `fix/timer-forson-utlegg`, ikke merget):** `forsonSedelIdentitet` i `timerSync.ts` re-nøkler nå også `sheet_utlegg_local` og `arbeidsdag_local.generert_dagsseddel_id`, i én transaksjon med de andre radtabellene. Foreldreløse utlegg fra før fiksen reddes av `reddForeldreloseUtlegg` når arbeidsdagen gir entydig kobling. Detaljer i [timer.md § Synk-identitet](timer.md). Tester: `timerSync.forsoning.test.ts`.

**Tillegg og utlegg bærer kortets felt (🟡 `feat/timer-tillegg-utlegg-kort`, ikke merget):** `sheet_tillegg_local` og `sheet_utlegg_local` har `byggeplass_id` og `external_cost_object_id` (`apps/mobile/src/db/schema.ts`), lagt til på eksisterende installasjoner via `KORTVALG_LOCAL_KOLONNER` (`apps/mobile/src/db/migreringer.ts`) uten backfill — NULL = arv. `timerSync.ts` sender feltene i push og leser dem i pull med `kortFeltFraServer`: serverens verdi når feltet finnes (også null), ellers den lokale — en gammel server utelater feltene, og pullen skal da ikke flytte radene fra kortet til dagen. `skrivUtlegg`/`skrivLonnstillegg` (`tilleggUtleggSkriv.ts`) tar feltene valgfritt. Tester: `migreringer.kortvalgLocal.test.ts` (T5), `timerSync-tillegg-utlegg-kort.test.ts` (T6). Rekkefølge ved utrulling: API før OTA. Se [timer.md § Tillegg og utlegg på prosjektkortet](timer.md).

**`paa_server` på maskin-, tillegg- og utleggslinjene (plan A, 🟡 `fix/timer-konflikt-web-usendte`, ikke merget):** `sheet_machine_local`, `sheet_tillegg_local` og `sheet_utlegg_local` har `paa_server` (`apps/mobile/src/db/schema.ts`), lagt til via `PAA_SERVER_KOLONNER` (`apps/mobile/src/db/migreringer.ts`) uten backfill — NULL = ukjent. Sann når pull la inn raden eller push-svaret var `ok`. Brukes når en overlapp-konflikt løses på web: linjer som ikke er på serveren, legges tilbake etter pull (`lib/konfliktWebUsendte.ts`). Test: `migreringer.paaServer.test.ts`. Se [timer.md § Plan A](timer.md).

**Slettet sedel når serveren (ORDRE 36e pkt. 2, 🟡 `fix/36e-sync-race`, kun prosjektkortet):** `slettSedel` i `useProsjektkortSedel.ts` legger for draft en tombstone i `slettede_rader_local` med `radType: "sedel"` (`radId` = sedel-id) før lokal sletting; returned går fortsatt via online `slett` — som fra S1 (🟡 `fix/timer-slett-dagsseddel`, `timer.md`) avviser returnert dag; mobil-UI er ikke endret, så telefonen viser serverens avslag. `kjorTimerSync` sender `dagsseddel.slett` for hver sedel-tombstone før pull. OK/NOT_FOUND rydder tombstonen. Avslag (`PRECONDITION_FAILED`/`FORBIDDEN`, sendt i mellomtiden) rydder den, kjører full pull så sedelen kommer tilbake, og setter `feilmelding` = `timer.sync.slettAvslaatt`; prosjektkortet viser den i gult felt på en synket sedel. Nett-/ukjent feil beholder tombstonen, og pull hopper over sedelen. Sedel-tombstones er filtrert bort fra push-ens `slettedeIder`. Dagskortet (`app/timer/[id].tsx`) er uendret: en synket draft slettes der fortsatt bare lokalt. Tester: `timerSync.test.ts` § ORDRE 36e pkt. 2.

**Synk bevarer nå fra/til (SYNC-2, 2026-07-10):** `syncBatch` persisterer `fraTid`/`tilTid` på timer- og maskin-rader. Før dette droppet synkveien tidene (input-skjema strippet + `createMany` utelot), så en mobilsynk **slettet** fra/til ført på web på samme sedel (`deleteMany`+`createMany`). Overlapp/`fra<til` valideres nå på synkveien via delt `@sitedoc/shared/utils/tidsromValidering.ts` → avvist rutes via `"avvist"`. Se [timer.md § Overlapp](timer.md).

**Klient-speiling av overlapp/`fra<til` (M3, 2026-07-10):** `TimerSeksjon`/`MaskinSeksjon` blokkerer lagring lokalt via samme delte regel (`tilErEtterFra`, `finnOverlappendeTidsrom` fra `@sitedoc/shared`) før synk — arbeideren stoppes før raden lagres, ikke etter server-avvisning. `TimerSeksjon` sjekker overlapp mot **alle timer-rader på sedelen på tvers av (projectId, ECO)-bøtter** (egen `alleTimerRader`-prop tråret fra `[id].tsx`, ikke det bøtte-scopede `rader`), ekskl. redigert rad; pre-eksisterende overlapp låser ikke ute. Prefill forblir bøtte-scopet (ulikt scope). Duplikat-helperen `fraErForTil` slettet. Feiltekst = serverens ordlyd (`timer.feil.overlapp`).

**Timer-modal B3 + prefill-scope (M6, 2026-07-10):** `TimerSeksjon.tsx` (`TimerRadModal`) prefyller nå **antall** for ny rad: `timer`-init lazy-kaller delt `effektiveTimerFraSpenn(fra, til, pauseFra, standardPauseMin)` når `prefillGyldig` (begge tider satt + `hhmmTilMin(fra) < hhmmTilMin(til)`), ellers tom — speiler webs `TimerRadDialog`. `tilTid` prefylles kun ved gyldig prefill (som web). **Prefill-scope løftet til hele sedelen:** `defaultTider.fra` = seneste `tilTid` over `alleTimerRader` (alle bøtter), beregnet som **maks** via `hhmmTilMin` (ikke array-rekkefølge — fjerner det gamle `[...eksisterendeRader].reverse().find()`), fallback `effektiv.startTid`. `eksisterendeRader` beholdt for lønnsart/aktivitet-prefill (`defaultValg`, bevisst bøtte-scopet). Lukker bolk-(g)-prefill-scope-bulleten. Ingen ny i18n, ingen api, ingen migrering. Detaljer i [timer.md § B3](timer.md) + [BACKLOG § bolk (g)](BACKLOG.md).

**V20-M — pausen eies av radene (mobil, `feat/v20-m-pause-mobil` 2026-10-07, OTA):** **PK1** rad-modalens timetall regnes med radens egen pause (`radPauseMinFor`, erstatter firma-default `standardPauseMin` i prefill/synk-vakten M6/B3 over) — grep-vakt `timer-pause-en-kilde-vakt.test.ts`. **PK5** pausevinduet følger firmaets `pauseReferanse`: `matpauseKontekst` (`matpause.ts`) bruker delt `pauseVinduForDag` med `pauseReferanse`/`startTid`/`pauseEtterTimer` fra `hentDagsnormLokalt` (svar-cachen) og dagens rader — «Ankomst» regner fra tidligste `fraTid`, ikke lenger alltid fastStart (P6); mangler cachet norm → fastStart-fallback. *Endret 2026-11-13 (ORDRE «pausen trekkes etter 4 ARBEIDStimer»):* `matpauseKontekst` gir `pauseEtterTimer`, `fastPauseFra` og `pauseFraFor(rad)` (delt `pauseFraForRad`) i stedet for ett klokkevindu; bæreren har pausen inne i raden. `pauseVinduFra` fjernet fra `TimerSeksjon`. **PK7** `ArbeidstidSeksjon` viser «Arbeidstid i dag» utledet av radene (`utledArbeidstidFraRader`, tekst «Utledet av radene under»); pause-feltet er fjernet fra Rediger-modalen (hodet `pauseMin` skrives ikke lokalt utover Σ-speilet, kommer fra server ved pull). **Låst visning:** bæreren vises skrivebeskyttet i rad-lista (`TimerRadVis`) og i attesteringsvisningen (`AttesteringDetaljMobil`). Detaljer i [timer.md § V20 leveranse M](timer.md).

**Maskin-modal speiler web B1/B2/B3 (M5, 2026-07-10):** `MaskinSeksjon.tsx` (`MaskinRadModal`) speiler nå webs `MaskinRadDialog` (ikke `RedigerMaskinRad`, som er leder-attestering uten B2). **B1** — maskintimene trekker lunsjpause via delt `effektiveTimerFraSpenn` med `standardPauseMin` (firma-default fra `hentOrganizationSettingLokalt`, «maskin følger føreren» — IKKE sedel-`pauseMin`, som er Del 2 bucket-taket). **B2** — hard sperre i `lagre()`: når begge tider er satt MÅ `antall == effektiveTimerFraSpenn(...)` (`timer.feil.timerAvvik`), ellers blokkeres lagring. Klient-only (serveren håndhever ikke B2 — se [BACKLOG](BACKLOG.md)). **B3** — `timer`-feltet init fra prefill-spennet. Auto-synk (`handterFraEndret`/`handterTilEndret`/`handterTimerEndret`) via `effektiveTimerFraSpenn`/`tilFraAntall`, sist-rørte felt vinner. **B4-prefill** — `defaultTider` foreslår maskinens driftsvindu fra bucketens arbeidsspenn (første/siste timer-rad i `(defaultProjectId, defaultEcoId)`), faller til `hentEffektivArbeidstidLokal`. Ingen ny i18n (`timer.feil.timerAvvik`/`sluttForStart` finnes), ingen SQLite-migrering. **Synk-vakt:** `syncBatch` validerer nå maskin-`fra<til` (`tilErEtterFra` på `lokal.maskiner`) → `"avvist"` (SYNC-1); før M5 omgikk synkveien vakten. Detaljer i [timer.md § B1–B4](timer.md).

**Tallformat (F4, ORDRE F1–F6 MOBIL 2026-12-04):** timer-skjermene viser tall med `apps/mobile/src/lib/tallformat.ts` (`formaterTimer`, `formaterMengde`, `formaterBelop`), en tynn innpakning rundt delt `packages/shared/src/utils/tallformat.ts` med aktivt i18next-språk — samme regel som web: timer to desimaler («5,00»), mengder (vare, maskinmengde, antall på tillegg) én, to ved hundredeler («10,0», «2,25»), beløp to. `formatKortTall`, visnings-`toFixed(2)`/`toFixed(1)` (også attestering, hjem-brikken og samlesidens tekster) og den lokale `formaterTimer` i `TimerSeksjon.tsx` er borte; kildevakten fanger `toFixed` i visning og `String(<sum>)`. Verdier i inndatafelt formateres ikke (de tolkes som tall). Ikke med: de lokale `fmt` i `SplittRadModal.tsx` og `FravaerKortModal.tsx`. Test: `src/lib/tallformat.test.ts`.

**Gjenåpning — feilkode-mapping (M4, 2026-07-10):** `apps/mobile/app/timer/[id].tsx` sin `gjenaapneMutation.onError` mapper nå på `e.data?.code` i stedet for delstreng på meldingen. **To kjente koder** får egne i18n-tekster: `CONFLICT` → `timer.gjenaapne.feilGodkjent`, `PRECONDITION_FAILED` (attestert-vakt) → `timer.gjenaapne.laastAttestert` (nøkkel finnes i nb+en, delt med web). **Enhver annen kode** viser serverens egen `message` — dette dekker `BAD_REQUEST` (ikke-sent-status) og `FORBIDDEN`/`NOT_FOUND` som `gjenaapneDagsseddel` arver fra eierskaps-helperen `hentEgenDagsseddel` (`apps/api/src/routes/timer/dagsseddel.ts`), pluss alt fremtidig. **Kun fravær av `code`** → `timer.gjenaapne.feilNett`. Tidligere falt alt uten delstrengen `"godkjent"` til «Krever nett» — også attestert-vakten og en sedel arbeideren ikke eier, som er rene server-avvisninger, ikke nett. `NOT_FOUND` fikk samtidig serverside-meldingen `"Dagsseddelen finnes ikke"` (var tom). `e.data.code`/`e.data.httpStatus` er tilgjengelig fra default tRPC-feilform (samme kilde som `erPermanentFeil` i `timerSync.ts` leser). Ingen nye i18n-nøkler. Webs proaktive `disabled`-guard finnes også på mobil fra F3 (2026-12-04): `GjenaapneKnapp` grås ut med `laastAttestert` når en lokal rad er attestert (`harAttestertRad`); teksten velges av `gjenaapneSperreNokkel` (`apps/mobile/src/utils/gjenaapne-tilgang.ts`), låst av test. Detaljer i [timer.md § Gjenåpning](timer.md).

**Søppelbøtta på tillegg, utlegg og maskin spør først (ORDRE 2026-12-08, 🟡 `fix/mobil-pull-usendt-tillegg`, ikke merget):** FASIT «jeg slettet ingen kort» (Kenneth 2026-12-08). Søppelbøtta i `TilleggRadVis`/`UtleggRadVis`/`MaskinRadVis` (`apps/mobile/src/components/timer-detalj/{Tillegg,Utlegg,Maskin}Seksjon.tsx`) åpner `BekreftSlettModal` med webens tekst (runde 9): «Slette raden?» · «{navn} slettes fra dagsseddelen.» · [Avbryt] [Slett rad] (`timer.slettRad.tittel`/`.tekst`, `timer.fjernTimerRad.bekreftRad`). Slettingen skjer først ved «Slett rad», via `slettLinjeLokalt` (`apps/mobile/src/services/slettLinjeLokalt.ts`): linje + tombstone atomisk, og for tillegg/utlegg går vedleggsradene og `opplastings_ko`-oppføringene med i samme transaksjon (`ryddVedleggOgKo`); de lokale filene slettes etterpå. Samme rydding i `slettTimeradMedTillegg` og «Slett kort» (`slettKortLokalt`). Før lå bildet igjen i køen, ble registrert mot en linje som ikke fantes og forkastet stille. Ikke dekket: sletting av hel sedel (`slettLokalt` i dagskort/prosjektkort) og timerad uten tillegg (`TimerSeksjon.fjern`, sletter uten spørsmål). Tester: `slettLinjeLokalt.test.ts`.

**Gjenåpning — bekreftelse før kjøring (M7, 2026-07-10):** `gjenaapne()` i `apps/mobile/app/timer/[id].tsx` viser nå `Alert.alert(bekreftTittel, bekreftTekst, [avbryt(cancel), bekreftKnapp → utforGjenaapne])` før mutasjonen kjøres (paritet med webs `<Modal>`-bekreftelse). Mutasjons-kroppen (inkl. M4-`onError`-mappingen, uendret) er flyttet til `utforGjenaapne()`. Bekreft-knappen er **ikke** `style: "destructive"` — gjenåpning er reversibel (sedelen sendes bare på nytt), ulikt `slettSedel()`. Gjenbruker `timer.gjenaapne.bekreftTittel/bekreftTekst/bekreftKnapp` + `handling.avbryt` (alle i nb+en; var web-only). `Alert.alert` er mobilens bekreftelses-idiom (33 treff/12 filer; talt 32 i M7-Steg-0 før denne endringen selv la til den 33.) — CLAUDE.md § Slett-bekreftelse forbyr `confirm()` i web, ikke RN-dialoger (se [BACKLOG § Alert.alert vs e2e](BACKLOG.md)).

**Utkastbilde i nytt utlegg (o13 vedtak A, 🟡 `fix/mobil-usendt-linje-pull-og-bildelaas`, ikke merget; Kenneth 2026-12-05):** I `UtleggRadModal` på en sedel lagres et valgt kvitteringsbilde straks som utkast pr. dag og kort i `sitedoc-utkastbilder/` med `register.json` (`src/services/utkastbilde.ts`, nøkkel `utkastbildeNokkel`). Dagen er (bruker, dato), ikke sedel-id: `forsonSedelIdentitet` i synken gir sedelen ny id, og utkastet følger da dagen uten egen flytting (gate J-delta vilkår 1). Bryteren `utkastNokkelForVindu` gir nøkkel bare for nytt utlegg på en dag som finnes lokalt. X, sveip og avmontering rører det ikke; neste åpning på samme kort henter det (`hentUtkastbilde`). «Lagre» flytter fila til `sitedoc-bilder/` og sletter utkastet (`taUtkastbildeTilRad`); rød X sletter begge (`fjernUtkastbilde`). Egen mappe fordi `ryddForeldreloseBilder` (`db/opprydding.ts`) ved oppstart sletter filer i `sitedoc-bilder/` uten køoppføring. Rydderegel 1 + 3: etter hver timersynk slettes utkast der dagen (bruker + dato) ikke har sedel lokalt eller som er eldre enn 30 dager (`ryddUtkastbilderMotDb`, `TimerSyncProvider.tsx`); sending rydder ikke. Bekreft dag (`onOpprett`) og redigering bruker ikke utkastet. Ingen skjemaendring. Vedtak: `vedtak-timer-web.md` § Bilde i nytt utlegg. Test: `utkastbilde.test.ts`.

**Gjenåpning rører ikke `syncStatus` (o13, 🟡 `fix/mobil-usendt-linje-pull-og-bildelaas`, ikke merget; Kenneth 2026-12-05: «Hele utlegget og tillegget ble borte»):** Alle Gjenåpne-veiene går gjennom `settSedelKladdLokalt` (`src/utils/sendtDag.ts`). Det gjelder dagskortet (`app/timer/[id].tsx`), prosjektkortet (`useGjenaapneDagsseddel.ts`), Bekreft dag (`bekreft-dag.tsx`) og start av dag (`useArbeidsdag.ts`). Funksjonen setter `status: "draft"` og lar `syncStatus` stå. Før skrev alle veiene `synced` over `pending`. En sendt dag med timer, tillegg eller utlegg som ikke var sendt ennå, ble da synket, og neste pull erstattet linjene med serverens, uten dem. Det skjedde med Diett og tillegget 04.12. Nå forblir en `pending` sedel `pending`, og neste push sender linjene til kladden. Pull-nettet for tillegg og utlegg (over) er det andre nettet. Tester: `timerSync.test.ts` § ORDRE 36e («sendt → Gjenåpne → linjer + bilde → pull»; rød med den gamle linjen) og `src/utils/gjenaapnePending.test.ts` (kildevakt).

**Offline-cacher (Drizzle/SQLite) for «Start/Slutt dag»-forslag:** `oppmotested_local` (Fase 1, GPS-kontor-identifikasjon) + `arbeidstidskalender_local`/`organization_setting_local` (arbeidstid/reise-regelsett) + **R4 (2026-06-11):** `reisetid_matrise_local` (kjøretid kontor×byggeplass, `kjoretidMin < 0` = uoppnåelig) + `byggeplass_local` (id/projectId/number/status for prosjekt→primær-byggeplass-resolusjon). Refresh via katalog-tjenestene (`oppmotestedKatalog`, `reisetidMatriseKatalog`, `byggeplassKatalog`, `vareKatalog` (L3), …) wiret i `TimerSyncProvider` (per-org, ved login + nett-gjenkomst). Firmainnstillingen (`refreshOrganizationSettingKatalog`, bl.a. registreringsmodus) fornyes i tillegg når appen blir aktiv (🟡 `fix/mobil-synk-status`, `fornyFirmainnstilling`), aldri i 30s-synken; vakt `providers/firmamodus-aktiv-vakt.test.ts`. Reise-forslaget (`beregnDagsforslag`, lese-fasen `services/dagsforslagInput.ts`) slår opp matrisen (kontor→primær-byggeplass → faktisk reisetid), med graceful `estimerReisetidMin`-fallback når rad mangler. Detaljer i [timer.md § Reise og oppmøtested](timer.md).

### Ukesum og ukeintervall på lokal dato (POST 2026-11-15 (16) punkt 5, ✅ merget `0ec0cc0c`)

- **Ukeintervallet regnes på lokal dato.** `lesUkeTotalLokalt` (`services/timerListeLokal.ts`) og periodene i `app/timer/mine.tsx` bruker `lokalIsoDato` (`utils/dato.ts`). Før brukte de `toISOString()` på lokal midnatt, som i CET ga forrige dag: uka ble 08.–14.11 i stedet for 09.–15.11, og «denne måneden» startet 31.10.
- **Kalenderoppslaget bruker samme regel.** `hentArbeidsdagTiderLokalt` (`services/kalenderKatalog.ts`) bruker lokal dato og lokalt år for sommertid-oppslaget. Kallerne sender ``new Date(`${dato}T00:00:00`)``, som er lokal midnatt.
- **Ukesummen følger lagring og synk.** `UkeTotalBanner` er nå ren visning. `DagsseddelListe` leser summen i `lesAlt`, som kjøres ved fokus, synk og dra-ned. Før lå summen i en memo på `[userId, orgId]` og ble stående gammel etter lagring.
- **Test:** `timerListeLokal.test.ts` § (16) punkt 5. Testen setter `TZ=Europe/Oslo`, og søndagen tas med mens forrige søndag holdes ute. Vakter hindrer `toISOString().slice(0, 10)` i de tre filene og memoen i banneret.

### Prosjekter i andre firma (POST 2026-11-15 (15), ✅ merget `ca50ba1f`)

`useProsjektListe.ts` returnerer `gjesteprosjekter` i tillegg til `prosjekter`. Det er prosjekter der brukeren er medlem, men som eies av et firma brukeren ikke er aktivt ansatt i (`erGjesteprosjekt`, `@sitedoc/shared`). De tas ut av hovedlista. `ProsjektVelger.tsx` viser dem som gruppen «Prosjekter i andre firma» med eierfirmaets navn. Hjem (`app/(tabs)/hjem.tsx`) finner et valgt gjesteprosjekt for tittelen.

(POST 2026-11-15 (16), ✅ merget `0ec0cc0c`) Gruppen tar bare prosjekter der eierfirmaet ≠ valgt firma (`velgerGjesteprosjekter` i `utils/gjesteprosjektListe.ts` → `gjesteprosjekterIAndreFirma`, `@sitedoc/shared`), både fra server og fra lokal cache. Et valgt firma brukeren ikke er ansatt i får sine prosjekter i hovedlista. `GjesteprosjektRad` bærer `primaryOrganizationId` for dette.
- **På nett:** kilden er `prosjekt.hentGjesteprosjekter`.
- **Interne prosjekter i katalogen** (Kenneth 2026-12-06, «Internt arbeid kan være så mye»): `refreshProsjektKatalog` legger firmaets «Internt arbeid» (`type === "internt"`, fra `prosjekt.hentForTimer` pr. ansatt-firma med Timer) til `hentMine`, samme regel som web/server (`utils/interneProsjekter.ts`). **Hjem offline** (ORDRE 2026-12-06, «telefonen skal vise det samme offline som på nett»): `prosjekt_local` har kolonnen `type` (lokal SQLite, `db/schema.ts`; `PROSJEKT_TYPE_KOLONNER` i `db/migreringer.ts`, idempotent ALTER, eldre rader står med NULL til neste katalog-henting). Hjem-lista offline (`useProsjektListe`) og sjekkliste-feien (`hentAktiveProsjektIderLokalt`) tar ut `type === "internt"` med `utenInterneProsjekter`; timeføringen har prosjektet som før. På nett styrer `hentMine` Hjem-lista som før. Vakter: `db/migreringer.prosjektType.test.ts`, `utils/interneProsjekter.test.ts` § Hjem offline (med negativkontroll for NULL).
- **«Send» peker på feltet** (ORDRE 2026-12-06 punkt 3): i `ProsjektkortDagsoversikt.tsx` står én trykkbar linje pr. jobb uten «Hva gjorde du?», «Fyll inn «Hva gjorde du?» på {prosjekt}» (`timer.sperre.fyllInnBeskrivelse`, samme tekst som web). Trykk åpner raden med feltet. Nøkkelen `timer.dagsoversikt.sendSperret` brukes ikke lenger (står i språkfilene). Vakt: `components/timer-detalj/prosjektkort/send-beskrivelse-vakt.test.ts`.
- **Kort med bare reise** (runde 45, Kenneth 2026-12-06 «beskrivelse skal fylles ut»): serverens synk (`kontrollerSending`, gruppert på kort-id) avviser en dag der et kort bare har reise uten tekst, men telefonen sa ingenting. `reiserUtenBeskrivelse` (`utils/beskrivelseRegel.ts`, samme regel som serveren; en reise uten kort-id står alene) gir én lenke pr. slikt kort under «Send» (`fyll-inn-beskrivelse-reise`), og «Send» åpner reisen. Lenken går via skjermen (`aapneReise`) til `DagSeksjon`, som åpner reisens radvindu med markøren i feltet; feltet er påkrevd der (`reiseKreverTekst` → stjerne, rød ramme, Lagre sperret). Reise i et kort med arbeid krever fortsatt aldri tekst. Vakt: `prosjektkort/runde45-reise-beskrivelse-vakt.test.ts` — også at lenkelista bygges av `reiserUtenTekst` fra `reiserUtenBeskrivelse` (rød når lista tømmes, Kontrollør-vilkår O4-delta).
- **Dagskort: dag uten prosjekt-rad først** (runde 45 mobil, orkestrator 2026-12-06 «mobil følger web»; målt av testagenten, Kari 06.12): serveren gir sedelen første rads prosjekt, og en kursreise uten prosjekt ga tomt prosjekt — den blå toppboksen viste «Ukjent prosjekt», og reisen sto i gruppen «Fravær». Nå heter både toppboksen (når sedelen ikke har prosjekt) og gruppen uten prosjekt som på web (`utenProsjektNavn` i web `page.tsx`): «Uten prosjekt» med en reise eller et tillegg uten prosjekt, ellers «Fravær» (`utenProsjektTittelNokkel` i `utils/dagskortFravaer.ts`, brukt i `app/timer/[id].tsx`). «Velg byggeplass» i toppboksen står (byggeplassvelgeren; web har ingen toppboks). Uendret og lik web: en reise uten prosjekt krever ikke tekst (`erReiseRad` krever prosjekt), og tillegg uten timerad sperrer ikke sending (web merker dem bare «Mangler timerad» i dagskortet). Vakt: `utils/dagskortFravaer.test.ts` (hjelperen + kilden, med negativkontroll; rød på forrige kode).
- **Offline:** kilden er `hentGjesteprosjekterLokalt` (`services/prosjektKatalog.ts`). Den leser eksisterende `prosjekt_local`, som lagrer prosjektet under eierens org-id, så ingen ny tabell trengs. Eiernavnet er ukjent offline. Er ansettelsen ukjent (`mineAnsattFirmaIder` → `null`), vises ingen gjestegruppe. Ren logikk: `utils/gjesteprosjektListe.ts`.
- **Timer:** mobilen har ingen prosjekt-skopet Timer-inngang. Timer følger valgt eget firma (`useFirmamodulSkjult`), og prosjektlista i Timer kommer fra `hentForTimer`, som ikke tar med gjesteprosjekter uten firmakobling.
- **Bekreft dag / manuell dag:** et globalt aktivt prosjekt som ikke er i timer-katalogen (`input.prosjekter`), for eksempel et gjesteprosjekt, ignoreres i `beregnDagsforslag` (`utils/dagsforslag.ts`, `aktivtTimerProsjektId`). Forslaget faller da til `prosjektUkjent` («velg prosjekt»). Dagskortet bruker ikke `beregnDagsforslag` (kildevakt i `dagsforslag.retting.test.ts`).
- **Firmabytte (ordre 2026-11-15 (19)):** `ProsjektKontekst.tsx` nullstiller ikke lenger valgt prosjekt ubetinget ved firmabytte. Bytte registreres som ventende (`ventendeForrigeFirmaId`), gjestelista hentes (`prosjekt.hentGjesteprosjekter`, ellers `hentGjesteprosjekterLokalt` frakoblet), og `firmabyttUtfall` (`utils/firmabyttProsjekt.ts`) avgjør med samme regel som web: `skalNullstilleProsjekt` i `@sitedoc/shared` (`utils/gjesteprosjekt.ts`, flyttet fra `apps/web/src/lib/gjesteprosjekt.ts`, som nå re-eksporterer). Gjesteprosjekt beholdes; prosjekt i forrige firma nullstilles som før; mens lista laster ventes det; uten valgt firma, eller når gjestelista er ukjent frakoblet, nullstilles det som før. Eget prosjektvalg under ventetid vinner. Byggeplassvalget per prosjekt røres ikke. Timer følger fortsatt valgt firma: prosjektlista i Bekreft dag/ny rad er `hentProsjekterLokalt(valgtFirmaId)`, og et gjesteprosjekt utenfor den ignoreres i `beregnDagsforslag` (punktet over). Test: `utils/firmabyttProsjekt.test.ts` (4 røde mot gammel atferd).
- **Sitedoc-admin ser aldri gruppen** (ADMIN-UTEN-GJESTEGRUPPE, Kenneth 2026-11-26 «2 ja», 🟡 branch `fix/admin-uten-gjestegruppe`, ikke merget; utvider ADMIN-GJEST `e4fd5839`, som bare gjaldt firma admin ikke er ansatt i). Admin bytter firma først for å gå inn i et annet firmas prosjekt (`FirmaVelger` fra Hjem). Ingen gjestegruppe for `sitedoc_admin`, heller ikke i eget firma (`velgerGjesteprosjekter` → `velgerGjestegruppe`, `utils/gjesteprosjektListe.ts:99`; regel `erAdminUtenGjestegruppe` i `useProsjektListe.ts:64`, rolle fra `bruker.hentMin` som i `DagsseddelListe`). Hovedlista (`hentMine` med valgt firma) er uendret. Valgt gjesteprosjekt nullstilles ved firmabytte (`firmabyttUtfall` med `adminUtenGjestegruppe`, `utils/firmabyttProsjekt.ts:40`) og nå også uten firmabytte: et lagret valg (SecureStore `sitedoc_valgt_prosjekt`) av et gjesteprosjekt som ikke eies av valgt firma, nullstilles når rollen er kjent (`adminValgtGjestUtfall`, `utils/firmabyttProsjekt.ts:58`, kalt fra `ProsjektKontekst.tsx:148`; gjestelista hentes da også for admin, offline fra `prosjekt_local`). Et gjesteprosjekt eid av valgt firma beholdes. Ukjent rolle (laster, offline uten cache) gir ikke admin-atferd. Vanlige brukere og company_admin: uendret. Tester: `utils/gjesteprosjektListe.test.ts`, `utils/firmabyttProsjekt.test.ts` § ADMIN-UTEN-GJESTEGRUPPE.

### Prosjekt- og byggeplassvelger (ORDRE 2026-11-15 (18), 🟡 `feat/prosjektvelger-byggeplass`, ikke merget)

`ProsjektVelger.tsx` (åpnes fra `app/(tabs)/hjem.tsx`) er delt i to: prosjektlista øverst (scroll, inkl. «Prosjekter i andre firma») og byggeplassene for det **markerte** prosjektet under (scroll, overskrift «Byggeplasser · <prosjekt>»). Det gjelder både med flere prosjekter og med ett prosjekt.
- **Markering vs. valg:** trykk på prosjekt markerer bare. Trykk på byggeplass kaller `byttProsjekt(p)` + `settBygning(id, p)` og lukker. Ved åpning er aktivt prosjekt markert og aktiv byggeplass avhuket (`erByggeplassAvhuket`).
- **Direkte valg:** prosjekt med 0 byggeplasser, eller offline uten lokal katalog, velges med ett trykk som før (`vedProsjektTrykk`).
- **Prosjekt-id som parameter:** `settBygning(id, prosjektId?)` i `ByggeplassKontekst.tsx` lagrer på oppgitt prosjekt (lokal map + servermirror `sistBruktByggeplass`), ellers på det aktive. Uten parameteren skjer det samme som før.
- **Kilde og antall:** på nett `bygning.hentForProsjekt` pr. prosjekt (`trpc.useQueries`, bare mens velgeren er åpen). Offline `hentByggeplasserNavLokalt` (`byggeplass_nav_local`). En tom lokal katalog betyr «ukjent», ikke «0» (`velgByggeplassKilde`). Antallet vises på prosjektraden når det er kjent og > 0. Markert prosjekts serverdata skrives gjennom til nav-katalogen.
- **«Nær deg»:** merke på byggeplassen lik `gpsByggeplassId` fra eksisterende GPS-logikk. Ingen ny posisjonsinnhenting.
- **Filterets byggeplass — husk siste valg (ORDRE 2026-11-15 (22), 🟡 `fix/byggeplassfilter-husk`, ikke merget; erstatter TILLEGG (18) a/b/c):** `valgtBygningId` avledes med `velgFilterByggeplass` (`@sitedoc/shared`): ny innsjekk → GPS → sist valgte → null («Velg byggeplass»). Nyeste hendelse vinner; et manuelt valg står til en nyere innsjekk, eller til GPS treffer en *annen* byggeplass enn GPS viste da valget ble gjort. Innsjekk = nyeste av PSI `mannskap.minStatus` (bare når PSI-modulen er aktiv: `psiModulAktiv`, `status === "aktiv"` som web — GATE (49) V1) og dagens siste timer-besøk (`sisteBesok` på `arbeidsdagLocal` status `paagaar`, bare lesing, samme prosjekt; en innsjekk uten byggeplass teller ikke, `nyesteInnsjekk`; leses ved prosjektbytte, app aktiv og hvert 30. s). Tid og GPS for hvert manuelle valg lagres i SecureStore `sitedoc_byggeplass_valgt_tid` (`{prosjektId: {tid, gps?, auto?}}`); `bygningMap` beholder formatet. Ren logikk + tester: `src/utils/byggeplassFilterValg.ts`. Server-flettingen av `sistBruktByggeplass` venter på lokal lasting og lar nyeste vinne (radens `oppdatert` mot lokal `tid`) — før vant serveren alltid. Har serveren samme id som lokalt valg, beholdes lokale metadata (`tid`, `gps` ved valget), så et bevisst valg overlever kaldstart (`flettServerValg`, GATE (49) V2). D1 GPS-autosett skriver fortsatt `bygningMap` (timer), men merkes `auto` og speiles ikke lenger til brukerminnet: GPS lagres aldri som manuelt valg. En utgått lagret streng fra før TILLEGG (22) leses som intet valg (`rensLagretByggeplassValg`, `@sitedoc/shared`). `harByggeplasser` (null = ukjent) eksponeres. Sjekkliste-, oppgave-, HMS- og innboks-lista viser `src/components/VelgByggeplassTom.tsx` («Velg byggeplass» + ett trykk pr. byggeplass) når prosjektet har byggeplasser og ingen er valgt; søk gjelder fortsatt hele prosjektet. `ByggeplassChip` viser «Velg byggeplass» uten valg og «+ dokumenter uten byggeplass» (`byggeplass.viserByggeplassOgUtenByggeplassKort`) med valg; lokasjoner velger ikke lenger første byggeplass automatisk. **Timer og innsjekk (RETUR, GATE (42)):** Bekreft dag, `MannskapInnsjekkKort` og `NyTimerRadFlyt` leser `kontekstByggeplassId` (`velgTimerByggeplass`: lagret valg eller GPS, ellers null), aldri (c). Dermed blir første byggeplass aldri destinasjon for reise/km eller byggeplass ved innsjekk uten at brukeren har valgt den. `velgTimerByggeplass` leser `bygningMap` (også GPS-autosettet), renset med `rensLagretByggeplassValg`: TILLEGG (22) gjør at en lagret utgått streng nå gir GPS (før null).
- **Fjernet atferd (TILLEGG (22), Kenneth 2026-11-15):** «Hele prosjektet» er borte fra mobil-UI: `erHeleProsjektet`/`velgHeleProsjektet` og chip-raden, tegninger-fanens grå merkelapp og «vis hele prosjektet»-utgang, og sjekkliste-listas grå merkelapp for dokumenter uten byggeplass (merkelappen vises nå bare for dokumenter med byggeplass, alltid blå). Slettede i18n-nøkler: se [hjelpetekster.md](hjelpetekster.md). Tellingen i velgeren har `staleTime` 60 s.
- **Byggeplass på nye dokumenter (ORDRE 2026-11-15 (20), 🟡 `fix/dokument-byggeplass-ikke-valgt`, ikke merget):** `OpprettVelger` (direkte opprett fra blad) og `OpprettDokumentModal` (forslaget via `foreslaaLokasjon`) leser `kontekstByggeplassId` — samme regel som timeføringen: lagret valg → GPS → ingen (`velgByggeplassUtenGjett` = `velgTimerByggeplass`). (c) «første» følger aldri med et nytt dokument. Modalens byggeplassvelger viser valget og kan endres. Tegning med byggeplass bestemmer fortsatt på serveren. Offline-opprettelse er uendret. Kildevakt: `src/utils/opprettByggeplassKilde.test.ts`.
- **«Byggeplass ikke valgt · Velg» (ORDRE 2026-11-15 (20) linja + (20b), 🟡 samme branch, ikke merget):** `OpprettVelger`, `OpprettDokumentModal` og `app/hms/index.tsx` sender `byggeplassId: kontekstByggeplassId` (lagret valg → GPS → ingen; utgått lagret streng gir null) og aldri `lokasjonOmfang`. Sjekkliste- og oppgave-detaljen viser `src/components/ByggeplassIkkeValgtLinje.tsx` når `visByggeplassIkkeValgt` (`@sitedoc/shared`) er sann. «Velg» og lokasjonsvalget åpner `TegningVelgerListe` med byggeplassene øverst (`valgtByggeplassId`/`onVelgByggeplass`, `src/components/LokasjonSeksjon.tsx`); ett trykk setter byggeplass via `byggeplassByttInput` (`@sitedoc/shared`, nullstiller tegning, punkt og område), tegning er frivillig. Kildevakter: `src/utils/opprettByggeplassKilde.test.ts`, `src/utils/byggeplassValgKilde.test.ts`.
- **Byggeplassen følger tegningen (ORDRE 2026-11-15 (21), 🟡 `fix/byggeplass-folger-tegning`, ikke merget):** har sjekklisten eller oppgaven tegning, får `TegningVelgerListe` ikke `onVelgByggeplass` (`kanVelgeByggeplassDirekte`, `@sitedoc/shared`), så byggeplassene øverst skjules; byttet skjer ved å velge en tegning fra en annen byggeplass. Sjekklistens «Byggeplass ikke valgt»-linje får `drawingId` og skjules med tegning. Sjekklistens Lagre sender `byggeplassId: undefined` for prosjekt-tegning (før: `null`, som tømte byggeplassen). Kildevakt: `src/utils/byggeplassValgKilde.test.ts` ((21)-blokken).
- Web (`KontekstChip`) har samme oppsett og atferd ([web.md](web.md) § Prosjekt- og byggeplassvelger). Dagskortet og Bekreft dag er urørt.
- Ren logikk og tester (delt mobil + web): `packages/shared/src/utils/prosjektByggeplassValg.ts` og `standardByggeplass.ts`, med `.test.ts`.

### Kort-id og fraværskort (ordre c, 🟡 `feat/kortid-c-mobil`, ikke merget)

Prosjektkort-modus grupperer på kort-id i stedet for prosjekt|byggeplass|underprosjekt: lokal kolonne `kort_id` (ordre b) normaliseres etter hver skriving (`sikreLokalKortId`), og ruten til kortskjermen bærer `kort=<kortId>`. Fraværsrader uten prosjekt har lokal `sheet_timer_local.uten_prosjekt` og synkes uten prosjekt (`apps/mobile/src/utils/utenProsjektSynk.ts`; 🟡 `fix/mobil-synk-status`: pull-svaret bærer nå `utenProsjekt`, før ble en web-ført rad uten prosjekt lagret som prosjektrad). En dag som står lokalt som «sendt» + avvist (avvist før serveren sendte `serverStatus`) slås opp med `hentMedId` før pullen, fordi delta-pullen aldri henter den. Har serveren kladd eller retur, eller ikke dagen i det hele tatt, får dagen den statusen; radene, «avvist» og feilmeldingen står (🟡 samme branch, `rettFastlaasteSendinger`/`statusForFastlaastSending` i `timerSync.ts`, test `timerSync-synk-retur.test.ts`). Dagskortets toppboks på en dag uten prosjekt viser «Uten prosjekt» og ingen «Velg byggeplass»-linje, og åpner ikke byggeplass-velgeren; med prosjekt uendret (🟡 samme branch, Kenneth 2026-12-06 «Ja, fjern den»; `utils/toppboksDagskort.ts`, vakt `toppboksDagskort.test.ts`); `radProsjektId` (`packages/shared/src/utils/prosjektkort.ts`) er eneste sted en rad arver sedelens prosjekt (vakt `radProsjektId-vakt.test.ts`). Lokal katalogkolonne `fravaer_normtak` bærer B10-taket. «Endre kort» til en nøkkel som alt har kort beholder kort-id-en etter kollisjonssjekk (`finnKortKollisjon`, samme overlappsregel som lagring av en rad). Krever ordre b i prod før OTA. Detaljer: [timer.md](timer.md) og [prosjektkort-kortid-spec.md § 8.2](prosjektkort-kortid-spec.md).

### Kostnad på rett kort i prosjektkort-modus (M8, 🟡 `fix/m8-kostnad-rett-kort`, ikke merget)

Tillegg, utlegg og varer uten timelinje lagres med kortets id, også når to kort samme dag har samme prosjekt, byggeplass og underprosjekt (MK5). Kortskjermen (`apps/mobile/app/timer/[id]/kort/[projectId].tsx`) sender `valg.kortId` i `kortFelt`; `TilleggSeksjon`/`UtleggSeksjon` skriver den med `skrivLonnstillegg`/`skrivUtlegg` når linja føres på kortets eget prosjekt. Vare: `ProsjektkortDagsoversikt` → `KortVareforbrukModal` → `lagreLokalVarelinje({ kortId })`; `planleggVaresending` (`src/services/vareforbrukSync.ts`) legger `kortId` på `vareforbruk.opprett` bare for ukoblet vare på synket sedel (koblet vare følger timerraden, K6). Uten nett: id-en står lokalt (`kort_id`), tillegg/utlegg går med `syncBatch`, varen venter på sedelen. Uten id: regel 3 som før. Dagskortet og Bekreft dag er urørt. Tester: `kortIdLokal.test.ts` og `vareforbrukSync.test.ts` § M8, kildevakt `tillegg-utlegg-kort-vakt.test.ts`.

### Linjas status og PC-reglene i synken (M2 + M1, 🟡 `feat/m2-m1-status-regler`, ikke merget)

Pull (`hentEndringerSiden`) gir `attestertStatus` og `korrigertAv` (`{navn, ved}`) på timer-, tillegg- og maskinlinjer; telefonen lagrer dem i de lokale kolonnene `attestert_status` og `korrigert_av` (`RAD_STATUS_KOLONNER`, `src/db/migreringer.ts`; `radStatusFraServer`, `src/utils/radStatus.ts`), så merkene vises fra siste synk uten nett. Eldre server gir null og ingen merker. I prosjektkort-modus viser `LinjeMerke` (`prosjektkort/LinjeStatus.tsx`) «returnert», «attestert» og «Korrigert av» pr. linje. En attestert eller erstattet linje (`erLinjeStengt`) har ingen blyant, søppelkasse eller deling; et trykk åpner vinduet som lesevindu (`lesemodus`: `timer.feil.linjeAttestert`, feltene grå, ingen «Lagre», B120 A). Kortet med en slik linje mister «+», «Del opp» og «Endre/Slett jobben» (S2); kortoversikten og kortskjermen regner det med `kortHarLaastLinje` over timer, maskin, tillegg og vare, som web og serveren. Trykk på en linje følger `linjeTrykk` (stengt linje → lesevindu også på sendt dag, K5), og merket følger `linjeMerkeNokkel`. Synken legger heller ingen ny linje på et slikt kort (`nyeLinjerPaaStengtKort`, plan § 3.3); stopper serveren en ny linje, sletter speilingen den lokalt og setter dagens `feilmelding` til `timer.feil.harAttestertLinje` (`STOPPET_NOKKEL`, `speilLaasteRader.ts`), som prosjektkortet viser i det gule banneret — aldri stille tap. Hoppede linjer får ikke `paaServer` i `anvendSvar`. Vare går ikke gjennom `syncBatch`, men `vareforbruk.opprett`: serveren avviser en ny vare på stengt kort med `timer.feil.harAttestertLinje`, og `syncVareforbruk` markerer linja avvist og setter samme banner (`vareforbrukSync.ts`, RETUR 3). Et stengt kort viser en forklaringslinje under kortoverskriften og skjuler «+ Vare» også når kortet ikke har arbeidslinje (`ProsjektkortDagsoversikt.tsx`); web viser ingen slik tekst. Linja velges med `kortStengtNokkel` (`src/utils/radStatus.ts`, R33-F). Kladd viser `timer.prosjektkort.kortStengt` («Be attestanten sende dagen tilbake …»), og en sendt dag viser ingen linje. På en returnert dag viser kortet `kortStengtRett` («Rett de andre linjene her …») når det har en linje som ikke er attestert, ellers `kortStengtReturnert` («… Rett de andre kortene»). En returnert dag har alltid minst én «returnert» linje, fordi `returnerRader` bare returnerer `pending`. Den linja kan stå på et stengt kort, så tilstanden «alle kortene stengt» finnes. Test: `m2RadStatus.test.ts` § R33-F. Test: `timerSync.test.ts` § RETUR 2 D. Regel 5 på telefonen: svarer serveren `ok` med dagen «sent», setter `anvendSvar` dagens returnerte timer-, tillegg- og maskinlinjer til «pending» lokalt — delta-pullen henter aldri en dag telefonen selv sendte (`sistSynkronisert` = nå), så «Returnert» ble ellers stående (simulatorfunn 2026-12-03; test `timerSync.test.ts` § M2 DIAGNOSE). Pullen i samme kjøring bruker markøren fra før pushen (`markorFoerPush`, RETUR 3), så det serveren endret mellom siste pull og pushen (status, kort-id, «Korrigert av») kommer ned; `sistSynkronisert` stemples fortsatt med nå etter godtatt push, fordi `harUsendteLinjer` bruker den (test `timerSync.test.ts` § M2 + M1 RETUR 3). Rest: feiler pullen etter en godtatt push, starter neste pull fra pushens tid. Delvis attestering når telefonen ved vanlig synk: `attesterRader` setter sedelens `updatedAt` også når dagen ikke er ferdig attestert (`apps/api/src/routes/timer/dagsseddel.ts`; integrasjon `m2-synk.integration.test.ts` A1). En transient nettfeil lagres som nøkkelen `timer.sync.nettFeil` (`transientSynkFeil`, `src/utils/synkFeil.ts`), så banneret sier «Ikke sendt: ingen nettforbindelse» på brukerens språk i stedet for rå «Network request failed». Synken avviser etter PC-reglene (plan § 3.3); avvist svar har `serverStatus`, og `statusEtterAvvistSending` setter dagen tilbake til kladd eller returnert. Attestert tillegg og maskin serveren lot stå, speiles tilbake med `speilHoppedeTilleggOgMaskin` (`src/services/speilLaasteRader.ts`). S3 (Kenneth 2026-12-02 «ja»): i dagskort-modus stenges en attestert linje på en returnert dag pr. linje i `TimerSeksjon`/`MaskinSeksjon`/`TilleggSeksjon` (`laast`, standard av): merket, ingen blyant/deling/søppel, låsen åpner lesevinduet. Dagskortets JSX og `ProsjektGruppe` er urørt; utlegg har ikke linjestatus lokalt. Tester: `src/services/m2RadStatus.test.ts`, `dagskort-isolert-vakt.test.ts`.

### Maskin koblet til timerad (ordre d2c-2, 🟡 `feat/kortid-d2c2-mobil`, ikke merget)

Lokal kolonne `equipment_local.utleie_enhet` (`MASKIN_ENHET_LOCAL_KOLONNER`, `apps/mobile/src/db/migreringer.ts`) fylles av `refreshMaskinKatalog`. `MaskinRadModal` har feltet «Timerad» (`TimeradVelgerModal`) med regelen i `apps/mobile/src/utils/maskinTimerad.ts` og oppslag i `apps/mobile/src/services/maskinKoblingLokal.ts`. Prosjektkort-modus: sletting av rad med maskiner (`fjernTimerRadMedMaskiner`), «Flytt» til timerad. Dagskort-modus får bare feltet (vakt `dagskort-isolert-vakt.test.ts`). Detaljer: [prosjektkort-kortid-spec.md § 12.12](prosjektkort-kortid-spec.md).

**Maskin ≤ jobbens arbeid på telefonen (w9m, 🟡 `feat/web-timer-w9m`, ikke merget):** skrivevakten `skrivMedMaskinVakt` (`apps/mobile/src/services/maskinJobbLokalt.ts`) regner serverens jobbregel lokalt og ruller tilbake ved nytt eller økt brudd; rad-regelen `maskinerOverRad` gjelder bare maskiner med fører (D1); synkfeil med nøkkel lagres i `dagsseddel_local.feilmelding` som `nokkel:{…}` uten migrering (`apps/mobile/src/utils/synkFeil.ts`). Bøtte-kapasiteten og infolinja «Arbeid i gruppen …» er fjernet. Detaljer: [timer.md § Maskin ≤ arbeidstimer — pr. jobb](timer.md).

## Flerspråklig (i18n)

**Oppsett:** i18next + react-i18next, gjenbruker JSON-filer fra `packages/shared/src/i18n/` (samme språk og nøkler som web — kanon-liste i `STOETTEDE_SPRAAK`).

**Filer:**
- `apps/mobile/src/lib/i18n.ts` — Config, statisk import av alle språk fra `packages/shared/src/i18n/`, SecureStore-lagring
- `apps/mobile/src/providers/SpraakProvider.tsx` — Synkroniserer brukerens språk

**Provider-plassering:** `AuthProvider → SpraakProvider → ProsjektProvider`

**Språkprioritet:** `bruker.language` (server) > lagret i SecureStore > `nb` (standard)

**Bruk i komponenter:**
```typescript
import { useTranslation } from "react-i18next";
const { t } = useTranslation();
// t("nav.hjem"), t("tid.minSiden", { n: 5 })
```

**Skjermkonvertering:** Komplett — alle skjermer og komponenter bruker t(). Inkludert: hjem, lokasjoner, sjekkliste/[id], oppgave/[id], tabs, login, mer, boks, OpprettDokumentModal, FeltDokumentasjon, FeltWrapper, RepeaterObjekt, TekstfeltObjekt, StatusMerkelapp. `hentStatusHandlinger()` i shared bruker `tekstNoekkel` (i18n-nøkler).

**Auto-save hooks (useSjekklisteSkjema/useOppgaveSkjema):** Bruker `lagreInternRef` og stabil `planleggLagring` (tom dep-array) for å bryte dependency-kaskaden `oppdaterDataMutasjon → lagreIntern → planleggLagring → oppdaterFelt → settVerdi`. Uten refs: mutation-state-skifte gjenskaper hele kjeden → effects re-trigges → loop.

**Flush av ventende auto-lagring (C4, 2026-11-13):** begge hookene har en effekt som, når `lagreTimerRef` har en ventende 2 s-debounce, nuller timeren og skriver den synkrone delen (`skrivTilSQLite(id, lagreUtvalg(...).data, false)`) — ved unmount (også sveip-tilbake/`beforeRemove`, som går utenom `håndterTilbake`) og ved `AppState` ≠ `active`. Ved bakgrunn settes `synkStatus` til `lokalt_lagret` så «nett tilbake»-effekten synker; ved unmount ingen setState — usynket SQLite leses inn og synkes ved neste åpning. Før: en endring yngre enn 2 s gikk tapt. Vakter V7/V8 i `src/hooks/skjemaFlush.test.ts`.

**Oversettelse ved lagring (Lag 3):** API `oppdaterData` prøver auto-oversettelse (OPUS-MT) ved lagring. Wrappet i try/catch — lagring skal ALDRI feile pga. oversettelsesserver. OPUS-MT trenger pivot via engelsk (lt→en→nb) — **TODO**: implementer pivot-logikk i `kallOversettelsesServer()`.

## Offline-first (SQLite)

**SQLite-tabeller:**

| Tabell | Formål |
|--------|--------|
| `sjekkliste_feltdata` | Lokal sjekkliste-utfylling |
| `oppgave_feltdata` | Lokal oppgave-utfylling |
| `opplastings_ko` | Bakgrunnskø for filopplasting |
| `sjekkliste_local` | Offline-katalog for sjekklist**elista** (read-only mirror, fase 1 2026-09-11; `user_id` + lesefilter lagt til fase 2 2026-10-03) |
| `oppgave_local` | Offline-katalog for oppgave**lista** (read-only mirror, 2026-10-03) |
| `hms_local` | Offline-katalog for HMS-**lista** (én tabell, `kategori` avvik/sja/ruh, 2026-10-03; filterkolonner 2026-11-03) |
| `vare_local` | Offline-katalog for firmaets aktive varer (id/navn/enhet/varenummer), pr. firma, fra `vareforbruk.katalogForFirma` (Prosjektkort L3, 2026-11-06) |
| `vareforbruk_local` | Vareforbruk ført fra prosjektkortet offline; `sync_status` pending/synced/avvist, sendes av `syncVareforbruk` (`src/services/vareforbrukSync.ts`) (L3). ORDRE 36b: `external_cost_object_id` (kortets underprosjekt; `sheet_machine_local.byggeplass_id` likeså), additiv, ingen backfill. Radform (🟡 `feat/timer-dagsoversikt-radform`): `sheet_timer_id` (nullable kobling til timerrad, `RADFORM_LOCAL_KOLONNER`), synkes begge veier — se [timer.md § Dagsoversikt i radform](timer.md) |
| `arbeidsdag_besok_local` | L4-A (2026-11-12): bekreftede byggeplass-besøk gjennom dagen (`rekkefolge`, `byggeplass_id`/`_navn`, `prosjekt_id`, `ankomst_at`/`avreise_at`, `kilde` start_dag/gps_forslag/manuell/slutt_dag). Ingen lat/lng. Indeks `idx_arbeidsdag_besok_local_dag`. Additiv `CREATE … IF NOT EXISTS` i `migreringer.ts`. Synkes aldri; ryddes med `arbeidsdag_local` (avsluttet/forkastet > 14 d). Logikk: `src/services/arbeidsdagBesok.ts` |
| `prosjektkort_utkast_local` | Utkast for prosjektkort (🟡 `feat/timer-prosjektkort-utkast`, 2026-11-13): ikke bekreftet prosjektkort fra Bekreft dag. Lagrer kun brukerens rettinger (`data`, opak JSON med `skjema_versjon`) + kvitteringsstiene utkastet eier (`kvitteringer`). Nøkkel `dato:YYYY-MM-DD` (manuelt) / `dag:<arbeidsdagId>` (GPS); unik indeks `ux_prosjektkort_utkast(user_id, organization_id, nokkel)`, all skriving upsert. Additiv `CREATE … IF NOT EXISTS` i `migreringer.ts`. Synkes aldri (vakt T12). Logikk: `src/utils/prosjektkortUtkast.ts` — se [timer.md § Utkast for prosjektkort](timer.md) |
| `dokument_speil` | Offline-speil av **hele dokumentet** (`hentMedId`-JSON) for LESING uten nett (fase 2 2026-10-03). Nøklet (dokumentType, id, userId); signaturer strippet |

**Offline dokumentlister (fase 1):** list-skjermene leste før rett på tRPC uten fallback → tom liste
uten dekning (brøt CLAUDE.md «Mobil-appen MÅ fungere offline»). Nå speiler `*_local`-tabeller lista.
Delt mønster (`services/sjekklisteKatalog.ts` · `oppgaveKatalog.ts` · `hmsKatalog.ts`): full-overskriv
PER PROSJEKT, henter HELE prosjektet uten `byggeplassId` så lokal lesing selv gjør byggeplass-scopingen.
Kildevalg via den delte rene `velgOfflineListeKilde` (`@sitedoc/shared`, testet): **med nett + bekreftet
svar er serveren autoritativ (også tomt) — like fersk som før**; uten (offline/henger/feilet) leses
lokal cache. Banner skiller «frakoblet, lagrede data (sist hentet …)» fra «ikke synkronisert ennå».
🔴 **Synlighet (alle tre lister):** `oppgave_local`/`hms_local`/`sjekkliste_local` bærer `user_id` og
lesing filtrerer på innlogget bruker — en ny bruker på samme telefon ser ALDRI forrige brukers
(tilgangs-/synlighets-filtrerte) liste offline (speiler den trygge timer-cache-nøklingen). Refresh
full-overskriver per prosjekt for ALLE brukere, så en ny brukers sync også fjerner forrige brukers rader.
🟢 **Lekkasjen i `sjekkliste_local` er lukket fase 2 (2026-10-03):** kolonnen var fraværende (kun
`project_id`); ALTER ADD COLUMN `user_id` (nullable — eksisterende rader kan ikke etterfylles med riktig
eier, så NULL-rader er usynlige for alle til neste refresh skriver eieren). Lukker BACKLOG «SJEKKLISTE-
SPEILET LEKKER VED BRUKERBYTTE».
Refresh trigges i `triggerKatalogRefresh` (sekvensiell fei over aktive `prosjekt_local`-prosjekter,
per-(prosjekt,liste) try/catch — de 13 timer-katalogene upåvirket) + `startOffline` (Mer, valgt
prosjekt, egen try/catch per liste så tegninger lastes uansett). Standalone-prosjekter
(`organizationId=null`) er ikke i `prosjekt_local` → dekkes kun av `startOffline`/list-skjermen.

- **Sjekkliste (2026-09-11):** `sjekkliste.hentForProsjekt`; byggeplass direkte (`byggeplassFilterDirekte`).
- **Oppgave (2026-10-03; ORDRE 28 2026-11-06):** `oppgave.hentForProsjekt` (uten `domain` → HMS ekskludert).
  Task har egen `byggeplassId` (satt fra aktiv byggeplass ved opprett) med tegningens som reserve.
  Serverens fire-ledds `byggeplassFilterViaTegning` kollapser til den samme to-ledds «valgt ELLER
  byggeplass-løs»-regelen når speilet lagrer den UTLEDETE effektive byggeplassen (egen ?? `drawing.byggeplass.id`;
  ingen av delene → null → hele prosjektet).
- **Opprett sender aktiv byggeplass (ORDRE 28):** `OppgaveModal`, `OpprettDokumentModal`, `OpprettVelger` og
  `app/hms/index.tsx` sender `byggeplassId` fra valgt byggeplass; serveren lar tegningens vinne.
- **«Meld HMS»-velgeren (HM1 tillegg A):** `src/components/HmsMalVelger.tsx` viser alle domain="hms"-maler med subdomain avvik/sja/ruh, uansett category — `erMeldbarHmsMal` (`@sitedoc/shared`), samme regel som web (HM1 tillegg A 2026-11-23).
- **«Bytt tegning» i oppgave (ORDRE 28):** `app/oppgave/[id].tsx` har «Bytt tegning» i tegningsmodalens
  bunnfelt (som sjekklisten) → tegningsvelgeren → `oppgave.oppdater(byttTegningInput(...))`
  (`src/lib/tegningDuErHer.ts`): ny tegning, punktet nullstilles, byggeplassen regnes av serveren.
  Sjekklistens tegningsmodal er i18n-et (`felt.byttTegning`, `lokasjonVelger.*`, `tegningsvelger.velgTegning`).
- **Tegning/pin = omfang «punkt» (TILLEGG ORDRE 28):** alle mobilsteder som lagrer tegning eller pin
  (oppgave: forslag-bekreft, «Bytt tegning», Lagre i tegningsmodalen; sjekkliste: lokasjonsmodalen når tegning
  er valgt) sender `PUNKT_OMFANG` (`src/lib/tegningDuErHer.ts`): `lokasjonOmfang: "punkt"`, `omradeId: null`,
  `lokasjonFritekst: null` — speiler web `LokasjonVelger.handleLagre`, så en ny pin ikke skjules bak et gammelt
  område/«hele byggeplassen» i `dokumentLokasjonsOmfang` eller PDF-ens tegningsfelt.
- **HMS (2026-10-03):** `hms.hentDokumenter` (alle tre kategorier i ett kall → én `hms_local`-tabell med
  `kategori`-diskriminator; atomisk refresh/lesevei). avvik/RUH er Task (byggeplass via tegning), SJA er
  Checklist (direkte) — begge utledes til samme effektive `byggeplassId`. 🔴 Speilet bærer ALDRI `data`/
  signerte vedleggs-URL-er (utløper 15 min); kun visningsfelt. `TASK_SELECT`/`CHECKLIST_SELECT` i
  `apps/api/src/routes/hms.ts` fikk ett additivt byggeplass-felt hver (scalar `byggeplassId` + grunn
  `drawing.byggeplassId`) så offline-lesing kan scope likt serveren.

### TegningsVisning: zoom holder seg ved trykk + «Bruk min posisjon» (2026-11-06)

OTA-only. Funksjonsendring med hjemmel (Kenneth 2026-11-06, «Ja»; feltfunn etter ORDRE 23).

- **Ingen reload ved markør/GPS-endring:** `TegningsVisning` bygger HTML via `lagHtmlBygger`
  (`src/components/tegning-webview-html.ts`), som lager ny streng kun når de stabile inndataene
  endres (tegning-URL, områder, trykkoppsett, rotasjon, startutsnitt, svgInline). `markører` og
  `gpsMarkør` er startverdier i første HTML og oppdateres deretter via
  `injectJavaScript(window.settMarkørLag(...))`, som tegner `.pin`/`.gps`-laget på nytt i eksisterende
  DOM. Zoom/pan nullstilles derfor ikke når et trykk flytter punktet eller «du er her» kommer inn.
  Gjelder både `{ html }`- og lokal-fil-kilden (fila skrives kun ved ny HTML). Test:
  `tegning-webview-html-stabil.test.ts`. Kallere: `(tabs)/lokasjoner.tsx`, `oppgave/[id].tsx`,
  `sjekkliste/[id].tsx`, `tegning-3d.tsx`, `TegningsSkjermbilde.tsx`,
  `rapportobjekter/TegningPosisjonObjekt.tsx` — alle får samme atferd (ingen prop-endring).
- **«Bruk min posisjon»** (oppgave + sjekkliste): knapp ved siden av Lagre, kun når punktet kan
  flyttes (oppgave: utkast + online; sjekkliste: `!leseModus` — ingen utkast-lås, også mottaker
  med redigeringsrett) OG «du er her» har en posisjon innenfor tegningen
  (`tegningBunnfelt(...).brukMinPosisjon`). Ett trykk setter det røde punktet til den blå prikkens
  posisjon — som et trykk på tegningen; lagres først med Lagre. Nøkkel `tegninger.brukMinPosisjon`.

### Sjekkliste-lokasjon i lesemodus: tegningen åpnes read-only (2026-11-06, ORDRE 25)

`app/sjekkliste/[id].tsx`. OTA-only. Funksjonsendring med hjemmel (Kenneth 2026-11-06, «Ja»).
Selve låseregelen er uendret: sjekkliste har **ingen utkast-lås** — `leseModus` (offline, leser uten
redigeringsrett, HMS uten ballen via `erMelder && ballHosMelder`) avgjør alene.

- **Lesemodus:** trykk på lokasjonslinjen åpner tegningen med det røde punktet og «du er her»-prikken
  når sjekklisten har tegning (`drawingId` + `drawing.fileUrl`); uten tegning er linjen ikke trykkbar
  (ingen tom modal, ingen velger) — som oppgave. Tegningen faller tilbake til `sjekklisteDetalj.drawing`
  når prosjektets tegningsliste ikke er lastet (offline-speil).
- **Modalen** bruker `tegningBunnfelt({ kanRedigerePunkt: !leseModus, offline, duErHer })`: `onTrykk`,
  «Bruk min posisjon», Bytt tegning og Lagre finnes kun ved `visning === "lagre"`; ellers låsetekst —
  `sjekkliste.punktIngenRedigeringstilgang` («Du har ikke redigeringstilgang til denne sjekklisten»)
  eller `oppgave.punktLaastOffline` når offline er årsaken. Oppgavens «kun i utkast»-tekst brukes ikke.
- Vakt: `src/components/sjekkliste-plassering-ingen-utkastlaas-vakt.test.ts` (kildenivå).

### Tegningsmodal i oppgave/sjekkliste: lesemodus-tekst og «du er her» (2026-11-06)

`app/oppgave/[id].tsx` (punkt-modal) og `app/sjekkliste/[id].tsx` (lokasjonsmodal). OTA-only.
Funksjonsendring med hjemmel (Kenneth 2026-11-06, «1 beholde»). Utkast-låsen
`kanRedigerePunkt = !offlineModus && status === "draft"` er uendret.

- **Lesemodus-tekst (oppgave):** uten redigeringsrett viser bunnfeltet en forklaring i stedet for Lagre —
  `oppgave.punktLaastSendt` («Punktet ble satt av avsender og kan bare flyttes i utkast») eller, når
  offline er årsaken, `oppgave.punktLaastOffline`. Valget ligger i den rene `tegningBunnfelt`
  (`src/lib/tegningDuErHer.ts`, `tegningDuErHer.test.ts`). Sjekkliste: se ORDRE 25 under.
- **«Du er her»:** `useDuErHer(aapen, geoReference)` (`src/hooks/useDuErHer.ts`) henter forgrunns-GPS
  én gang når modalen åpnes — **kun** ved allerede gitt tillatelse (`getForegroundPermissionsAsync`,
  ber aldri om ny). `duErHerPosisjon` regner om med delt `beregnTransformasjon` + `gpsTilTegning`;
  siden `gpsTilTegning` clamper til 0–100 tolkes kantverdi som utenfor → ingen prikk. Uten GPS,
  uten georeferanse eller utenfor tegningen: ingen prikk og ingen melding. Prikken sendes som
  eksisterende `gpsMarkør`-prop til `TegningsVisning` (blå `.gps`-div, `#3b82f6`, ikke trykkbar) —
  lagres aldri og blir aldri redigeringsmarkør. Ingen endring i delt komponent.

### Tegningsvisning: trykk-hint, langt trykk og måling (2026-10-08)

`apps/mobile/src/components/TegningsVisning.tsx` (WebView) + `app/(tabs)/lokasjoner.tsx`. OTA-only
(ingen server-endring — `tegning.hentMedId` returnerer allerede `mmPrPiksel`/`scale`/`scaleKilde`/
`imageWidth`/`imageHeight`). Funksjonsendring med hjemmel (Kenneth 2026-10-07).

- **Pekerbasert trykk-klassifisering:** WebView-en rapporterer rå gest (`{type:'gest', varighetMs,
  flyttet, antallPekere, x, y}`) på `pointerup`; RN avgjør via den **rene, testede** `avgjorTrykkHandling`
  (`src/lib/tegningTrykk.ts`, `tegningTrykk.test.ts`): pan (flyttet) og knip (≥2 pekere) → `ingen`;
  målemodus → `malepunkt`; plassering → `opprett`; navigering → langt trykk (≥500 ms) `opprett`, kort
  trykk `hint`. Legacy `onTrykk`/`{type:'trykk'}` (klikk) beholdt for de andre forbrukerne
  (sjekkliste, rapportobjekt, skjermbilde, 3D) — aktiveres kun når `onHint`/`onOpprett`/`maleData`
  mangler.
- **§ 1 Hint:** kort trykk i navigering tegner en hint-boble ved punktet (`window.tegnHint`, ~2 s) og
  blinker modus-bryteren én gang. Ingen bunn-toast. Ikke ved pan/knip, ikke i plassering.
- **§ 2 Langt trykk:** setter markøren OG åpner malvalget direkte (`håndterOpprett`). Plasserings­modus
  beholder dagens verifiser-flyt (sett markør → Bekreft-banner). Kort trykk panorerer som før.
- **§ 3 Måling (tre verktøy, paritet med web):** linjal/polylinje/areal, ett aktivt. **All matematikk
  gjenbrukt fra `@sitedoc/shared`** (`kanMale`, `malMm`, `malArealMm2`, `parseMalestokk`) — ingen kopi.
  Overlayet (polylinje/polygon + punkter + etiketter) injiseres med `window.tegnMaling` (ingen reload;
  re-injiseres i `onLoadEnd` når markør-refetch bygger HTML på nytt). Kilden vises ved resultatet
  («1:50 (fra tittelfeltet)» osv.). **Samme lås som web:** `kanMale` styrer; usann → sperret knapp. Teksten
  følger årsaken (reparasjon 2026-10-09): mangler `mmPrPiksel` → «Tegningen mangler målegrunnlag. Oppdater
  den på web.»; ellers «Målestokken må bekreftes på web». **Ingen kalibrering på mobil.** Måling er papir-veien (georef-
  avstand måles på web). Lukking: linjal etter 2 punkter; polylinje/areal via «Fullfør»/«Lukk flate»
  eller trykk nær et eksisterende punkt (`LUKK_TERSKEL_PCT`). Esc finnes ikke på mobil → «Lukk»-knapp.
- **SVAR (orkestrator):** måling bare online; ingen lokal metadata-tabell (offline-viseren er egen
  ordre). Uten nett er «Mål» sperret likt som ved usann `kanMale`.

**RETUR 1 (2026-10-08) — fire feil fra enhet + dra-punkter:**
- **§1 Størrelse:** punkter/etiketter/hint fikk `scale(1/visualViewport.scale)` **ved opprettelse**
  (ikke bare i `oppdaterZoom`, som tidlig-returnerer ved uendret zoom) → fast skjermstørrelse uansett
  zoom. Punkt 11 px, etikett 9 px.
- **§2 iOS-bildemeny:** `-webkit-touch-callout/user-select/user-drag: none` på `html/body/#container/
  #tegning`, `#tegning { pointer-events:none }`, `draggable=false` + `oncontextmenu` på img. Dette var
  også rotårsaken til at §3/§4 (måletrykk) ikke registrerte — den native bilde-dra-gesten ga
  `pointermove` → `flyttet=true` → trykket ble forkastet.
- **§3/§4 Forrang:** måling har forrang i modus-utledningen (`maleVerktoy` → `"maling"`), og
  `onMaleModusEndring` slår av plasseringsmodus (skjuler banneret) når et verktøy velges.
- **TILLEGG dra-punkter:** et satt punkt kan dras (hit-test ≤ 22 px mot `window.__malePunkter`).
  WebView sender `{type:'maledrag',index,x,y}` live; RN `flyttMalepunkt` oppdaterer uten å røre
  `maleFerdig` (lukket areal/polylinje forblir lukket). En **lupe** (`window.visLupe`, forstørret
  utsnitt + trådkors, forskjøvet over fingeren) vises under draget. Dra avsluttes med
  `gest.drarPunkt=true` → `avgjorTrykkHandling` → `"ingen"` (aldri nytt punkt/hint/opprett; testet).
  Web-paritet: punkt-prikkene i `MaalingOverlay` er dragbare med musa (`onPunktNed`), pan undertrykkes
  via `punktDragRef` i tegningssidens pan-handler.
- 🔴 **Simulator-verifisering blokkert:** `apps/mobile/.env` (dev-login-secret) mangler → ingen
  innlogging → ingen in-app-repro; `.env` er gitignorert/secret (Kenneths hånd). `idb` har ingen
  knip-primitiv → zoom-skalering (§1) kan ikke gest-reproduseres headless. Lupe-plassering trenger
  on-device-finjustering. Verifiseres av Kenneth på enhet etter OTA.

**RETUR 2 (2026-10-08) — strek-skala, flere målinger, valg, slett, høyere zoom:**
- **§1 Strektykkelse:** `vector-effect: non-scaling-stroke` nøytraliserer bare SVG-viewBox-skaleringen,
  IKKE nettleserens pinch-zoom. Streken får nå `stroke-width = 2 · (1/visualViewport.scale)` både ved
  opprettelse og i `oppdaterZoom` (klasse `.male-stroke`) → fast ~2 pt på skjermen. Areal-skravering
  halvgjennomsiktig (`rgba(...,0.15)`).
- **§2 Hit-test / bom-trykk:** ALLE punkter er dragbare (`finnPunkt` itererer `__malePunkter`, som nå
  er den AKTIVE målingens punkter). Et bom-trykk sletter ALDRI en ferdig figur: punktlegging skjer kun
  i en påbegynt aktiv måling (delt `leggTilPunkt`); ellers velges en truffet måling, eller trykket er
  no-op. Ingen reset-på-neste-klikk lenger.
- **§3 Maks zoom:** `maximum-scale` 10 → 20 i viewport-metaen. A1 i 200 DPI ≈ 4600 px bred, vist på
  ~390 pt → mild oppskalering først forbi ~12× zoom; 20× er akseptabelt.
- **🟢 Flere målinger (delt modell):** `packages/shared/src/utils/malinger.ts` — `MaleTilstand =
  {malinger[], aktivId}` + rene reducers (`startMaling`/`leggTilPunkt`/`settFerdig`/`flyttPunkt`/
  `velgMaling`/`slettAktiv`/`slettAlle`/`avsluttAktiv`) + hit-test (`finnMalingTreff`/
  `finnNaermestePunkt`). **Ingen kopi** — web (`tegninger/page.tsx`) bruker samme modul. Trykk på
  verktøyknappen starter en NY måling; forrige blir stående (dempet grå, én resultat-etikett). Trykk
  på en eksisterende måling velger den (WebView sender `rectW/rectH` i gesten; RN hit-tester).
  `window.tegnMalinger` tegner alle (aktiv blå + dragbar, inaktiv grå). «Slett» (aktiv) · «Slett alle»
  (bekreftelsesmodal, ikke `confirm()`) · «Lukk». `onMaleModusEndring(aktivId != null)`. Målinger
  lagres IKKE (forsvinner når tegningen lukkes). Tester: `packages/shared/src/utils/malinger.test.ts`
  (hit-test alle punkter · bom-trykk sletter aldri · flere målinger/valg/slett).

**RETUR 3 (2026-10-08) — eksplisitte verktøy, set-on-release, lupe ved siden, §0 skjermlås:**
- **🔴 § 0 skjermlås (rotårsak + fiks):** den gamle gesten gjettet fire ting (nytt punkt / dra / velg /
  langt trykk) ut fra hvor/hvor lenge fingeren lå, og pekertelleren (`antallPekere`) kunne bli stående
  > 0 hvis en `pointerup` gikk tapt (systemgest/overtatt) → `slutt()` returnerte tidlig for alltid =
  lås. Fiksen: gest-livssyklusen er forankret i PRIMÆRfingeren og nullstilles HELT ved
  `pointerup`/`pointercancel` (`nullstill()` tømmer `pekere={}`), pluss selvheling (nytt nedtrykk
  > 1,2 s etter siste hendelse nullstiller først). Ingen teller som kan låse. Lupa ryddes alltid.
- **Eksplisitte verktøy (ren funksjon):** `avgjorTrykkHandling(verktoy, gest)` i `src/lib/tegningTrykk.ts`
  tar nå `TegningVerktoy` (navigering/flytt/linjal/polylinje/areal/opprett) + kontekst (`nedPaaPunkt`,
  `traffMaling`) → `settPunkt/draPunkt/velgMaling/opprett/hint/pan`. Verktøyet — ikke gjetting — avgjør.
  Tester (`tegningTrykk.test.ts`): «trykk i Flytt setter ALDRI punkt» og «trykk i måleverktøy drar
  ALDRI» (begge røde før RETUR 3), + knip→pan, opprett, navigering.
- **Verktøylinje:** `[✋ Flytt] [📏 Linjal] [〰 Polylinje] [▱ Areal] [＋ Opprett]`, ett aktivt.
  Måleverktøyene sperres når `kanMale` er usann; Flytt/Opprett alltid. Ferdig figur → auto til Flytt med
  figuren valgt. Flytt = velg + dra (aldri punkt). ＋ Opprett = markør + mal (erstatter langt trykk mens
  et verktøy er i bruk). Uten verktøy = forelderens bryter (plassering → opprett) / navigering (hint,
  langt trykk). `window.__maleModus` injiseres ved modusbytte så WebView-en vet hva gesten skal gjøre.
- **§ 2 Set-on-release + lupe:** punktet settes ved SLIPP (`touch-up`), ikke nedtrykk — så man kan
  justere mot lupa først. Lupa (`window.visLupe`, ~2,5× lokal zoom + trådkors) står forskjøvet OPP og
  TIL SIDEN for fingeren og bytter side/retning ved skjermkanten; vises i måleverktøy (alltid) og i
  Flytt (på punkt). Flytt drar live (`maledrag`); måleverktøy committer på slipp (`gest` → `settPunkt`).

**RETUR 4 (2026-10-08) — pan-sperre under drag, synlig lupe, piltast-finjustering:**
- **🔴 § 1 Tegningen panorerte under drag:** pointer-events' `preventDefault` stopper IKKE
  WKWebView-scroll/zoom. Fiks: non-passive `touchmove`-lytter på `#container` som `preventDefault`-er
  når `lupeAktiv` (ett-finger sett/dra) og `!pinch` → tegningen står helt stille mens et punkt
  settes/dras. Knip (≥2 fingre) og vanlig pan slippes gjennom. Pan-sperren = samme predikat som
  `visLupeForGest` (testet i `tegningTrykk.test.ts`).
- **🔴 § 2 Lupa usynlig på enhet (rotårsak):** `position: fixed` rendres upålitelig i WKWebView under
  pinch-zoom (forankres til visuelt viewport). Fiks: `position: absolute` forankret i SIDEKOORDINATER
  (`pageX/pageY`), lagt på `document.body` (ikke `#container`, som kan klippe), `z-index: 9999`, og
  **quotet** `url("…")` (en usitert signert URL med spesialtegn kan knekke `background-image`). Lupa er
  nå ~100 pt, ~3× lokal zoom, forskjøvet ~80 pt opp/side (RETUR 4-mål). Geometrien er rene, testbare
  funksjoner i `src/lib/lupe.ts` (`lupePlassering` kant-flipp · `lupeBakgrunn` 3×-crop · `nudgePunkt` ·
  `Z_LUPE > Z_MALELAG …` z-rekkefølge) — `lupe.test.ts`. WebView-JS speiler matematikken.
- **Piltast-finjustering:** et punkt som dras/trykkes i Flytt blir «valgt» (`valgtPunktIndeks` fra
  `gest.dragIdx`); stripa viser fire piler (← ↑ ↓ →). Hvert trykk flytter punktet 1 skjermpiksel
  (`nudgePunkt`, px→prosent via siste viste bilde-rect); langt trykk gjentar (hold-repeat, 90 ms).
- **Verifisering (2026-10-08):** ingen simulator for tegnings-/lupe-sporet («koster mer enn å teste selv»). *Opphevet for timer 2026-12-02 (Kenneth): simulator mot lokaltest, se [lokal-dev.md § 5](lokal-dev.md).* Verifisert via rene tester + testbar logikk (gest-modell,
  pan-sperre-predikat, lupe-geometri, nudge). Kenneth tester på telefon etter OTA.

**RETUR 5 (2026-10-08) — bare siste punkt flyttes, usynlig lupe, piltastene ut:**
- **🔴 § 1 Bare siste punkt kunne flyttes på enhet (rotårsak):** drag-hit-testen i den injiserte
  WebView-JS-en (`finnPunkt`) regnet i SKJERM-koordinater (`clientX`/`getBoundingClientRect`), mens
  lupa — det eneste som ble synlig i RETUR 4 — regnet i SIDE-/DOKUMENT-koordinater (`pageX/pageY`).
  Under WKWebView pinch-zoom + pan peker de to rommene på ulike steder, og avviket vokser med
  scroll-offset → bare punkter nær der man nettopp zoomet (typisk det siste satte) traff
  treffradiusen. **Fiks:** alt regnes nå i side-/dokumentkoordinater (`pageX/pageY` + bildets
  offset-boks `offsetLeft/Top/Width/Height`, alt zoom-invariant), og treffradius skaleres med
  `1/zoom`. Matematikken er rene, testbare funksjoner i `src/lib/tegningKoordinat.ts`
  (`sideTilProsent` · `finnNaermesteSidePunkt` · `sideTilSkjerm`); `tegningKoordinat.test.ts` treffer
  **punkt nr. 1 av 4** med WebViewens transform (zoom ≠ 1, scroll ≠ 0) og demonstrerer bugen. Den
  injiserte JS-en speiler funksjonene.
- **🔴 § 2 Lupa fortsatt usynlig → RN-nativ lupe (plan B):** den DOM-baserte lupa (RETUR 4,
  `window.visLupe`) ble aldri synlig på enhet. Flyttet UT av WebView-en: WebView-en poster nå
  `{type:'lupe', fingerX/Y (synlig skjerm-dp), pctX/Y (bilde), dispB/H (vist bildestørrelse)}`, og RN
  tegner en `<View>`-sirkel (~100 pt) med et forstørret `<Image>`-utsnitt (~3×) + trådkors i senter.
  Plassering/crop gjenbruker `lupePlassering`/`lupeBakgrunn` fra `src/lib/lupe.ts` (testet,
  crop-rect-akseptansetest: trådkorset treffer bildepunktet uansett zoom). DOM-lupa + CSS fjernet.
- **§ 3 Piltastene fjernet:** `valgtPunktIndeks`-pilrad + `nudgePunkt` er borte (Kenneth: «stegene blir
  for store og løser ikke problemet»). Lupa er presisjonsgrepet. Renest mulig UI.
- Verifisert via rene tester (hit-test punkt 1 av 4 under zoom/scroll, crop-rect, full mobil-suite) +
  mobil-typecheck. Kenneth tester på telefon etter OTA.

**RETUR 6 (2026-10-08) — areal lukket seg selv, rediger figur, lupe-hopp, zoom/oppløsning, forhåndslast:**
- **🔴 § 1 + TILLEGG — figur avsluttes KUN eksplisitt.** Polylinje auto-lukket før på trykk nær et
  hvilket som helst punkt (`malinger.ts punktTilMaling: some(erNaer)`) → ferdig → mobil hoppet til
  Flytt «av seg selv»; areal lukket for lett fordi terskelen var i PROSENT (`LUKK_TERSKEL_PCT = 3.5`),
  enorm ved innzoom. Fiks: polylinje auto-lukker **aldri** (kun Fullfør/Enter); areal lukkes kun ved
  trykk på FØRSTE punkt, nå med terskel i SKJERM-px (`LUKK_TERSKEL_PX = 12`, regnet mot vist
  bildestørrelse fra gesten) eller «Lukk flate». `avgjorTrykkHandling` i måleverktøy returnerer alltid
  `settPunkt` (bytter aldri til Flytt). Test: N raske trykk i polylinje/areal → aldri ferdig/Flytt
  (`malinger.test.ts`), og måleverktøy setter punkt uansett gest (`tegningTrykk.test.ts`).
- **🟢 § 2 Rediger figur etter etablering (hjemmel: Kenneth).** Delte, testede funksjoner i
  `malinger.ts`: `settInnPunktPaaKant` (nytt hjørne etter en kant), `fjernPunkt` (beholder min 3 areal
  / 2 linje), `finnNaermesteKant` (kant-treff inkl. sluttkant for lukket areal), `nyKantPunktIndeks`.
  **Mobil (Flytt):** trykk på en kant setter inn et hjørne og drar det straks (injisert `finnKant` →
  `settInnKant`-melding → shared; `window.__maleLukket` = areal+ferdig styrer sluttkanten); langt trykk
  på et hjørne → `fjernPunkt`-bekreftelsesmodal. Hint i stripa. **Web:** shift-klikk på en kant setter
  inn, klikk velger et hjørne (uthevet ring), Delete/Backspace fjerner det.
- **🔴 § 3 Lupa hoppet/stoppet over elementer.** `setPointerCapture` på `#container` ved gest-start →
  pointermove/up havner på beholderen selv når fingeren drar over en markør/målelinje/tekst; posisjon
  regnes uansett fra `pageX/pageY` (RETUR 5). Capture slippes ved slipp.
- **§ 4 (MÅLT) oppløsning + zoomgrense.** Mobil laster FULL 200-DPI-PNG via `fileUrl` — ingen
  forminsket/thumbnail-variant finnes (tegningen gjøres ikke mindre). Zoom var kappet på 20× av
  `maximum-scale=20` (ingen native WKWebView-cap: `scalesPageToFit={false}`, ingen `maximumZoomScale`);
  web tillater 50×. Hevet mobil til `maximum-scale=50` for å matche web.
- **§ 5 Lupa kommer med en gang.** `Image.prefetch(tegningUrl)` når tegningen åpnes, så RN-lupa (samme
  URL) har bildet i cache før fingeren legges ned.
- Verifisert: shared + mobil-tester grønne, mobil/web-typecheck + eslint rent. Kenneth tester på
  telefon etter OTA. Ikke publisert OTA.

**90°-lås + snapping (ordre «90°-lås og snapping» + GJENOPPTA, 2026-10-08):**
- **Delt geometri** i `packages/shared/src/utils/maaling.ts` (begge flater kaller SAMME funksjon):
  `laasVinkel` (lås til nærmeste av vannrett/loddrett/vinkelrett-på-forrige, ELLER parallelt/vinkelrett
  på en referanselinje), `snapTilPunkt` (12 pt skjerm), `snapTil90Linje` (H/V-hjelpelinjer fra punkter),
  `aksehjelpelinje` (akse tvers over bildet), `beregnSnap` (presedens: punkt-snap > ortho-lås >
  hjelpelinje; returnerer `punkt`, `traffPunkt`, `hjelpelinjer`, `aksehjelpelinje`, `vinkelrett`). Alt i
  pikselrom (prosent forvrenger vinkler). Tester i `maaling.test.ts`.
- **Tre toggler** i måleverktøylinja: **90°** (`TriangleRight`), **Referanse** (`Spline`, kun når 90° på),
  **Snap** (`Magnet`, PÅ som standard).
- **Referanselinje (GJENOPPTA § 1 — skrå vegger):** trykk «Referanse», så på et segment i en eksisterende
  måling (vegg langs en skrå linje) → neste linje låses PARALLELT eller VINKELRETT på den, uten snap til
  tegningsgeometri. Referanselinja vises gul (persistent, i `tegnMalinger`).
- **Veiledning (GJENOPPTA § 2):** stiplet akse fra ankeret + H/V-hjelpelinjer tegnes live via `tegnVeiledning`
  (round-trip: RN beregner med delt `beregnSnap`, WebView-en tegner); «90°»-etikett når linja står
  vinkelrett. Snap/lås anvendes på commit (gest `settPunkt` + `maledrag`) så LAGRET geometri er den testede.
- **Snap til egne punkter:** et punkt som slippes innen ~12 pt av et eksisterende målepunkt (alle målinger)
  legges eksakt der; lukker også areal mot første punkt.
- **§ 3 (MÅLT, ikke bygd):** mobil/web viser tegningen som RASTER-PNG (PDF→PNG 200 DPI); SVG-path finnes kun
  for DWG-konverterte. Snap til tegningens egne linjer/hjørner krever enten vektorgrunnlag (`pdftocairo -svg`
  ved konvertering) eller kantdeteksjon i bildet — se leveransen for omfang. Referanselinje-grepet dekker
  skrå vegger uten dette.

**RETUR 1 (2026-10-09) — snap fester seg ikke til usynlige objekter:** `beregnSnap` tar nå et valgfritt
`utsnitt` (synlig del av bildet i prosent). WebView-en beregner det (`utsnitt(box)`: `visualViewport` mot
bildeboksen) og legger det på `forhaandspunkt`/`maledrag`/`gest`-meldingene; RN sender det til
`beregnSnapForKandidat`. Snap-mål og 90°-hjelpelinjer utenfor utsnittet ignoreres (margin pr. akse =
treffradius→prosent). I tillegg nullstilles `maleTilstand` ved `tegningUrl`-bytte så målinger fra en annen
tegning ikke blir snap-kandidater. Treffradiusen var allerede i skjerm-px (`box.bredde*visualViewport.scale`)
— ingen endring der. Tester: `maaling.test.ts`.

### Offline-LESING av dokumenter (fase 2, 2026-10-03)

Fase 1 speilet LISTENE; trykk på et dokument offline ga spinner/«ikke funnet». Fase 2 speiler
HELE dokumentet (`hentMedId`-svaret) i `dokument_speil` så detaljskjermen kan rendre uten nett i
**tvungen lesemodus** (sjekkliste · oppgave · HMS — HMS har ingen egen hook, så begge
skjema-hookene dekker SJA/avvik/RUH). Tjeneste: `services/dokumentSpeil.ts`.

- **Når speiles det?** (1) **Write-through:** hver gang `hentMedId` lykkes online lagres svaret
  (`useSjekklisteSkjema`/`useOppgaveSkjema`, ingen ekstra nettkall). (2) **«Forbered offline»**
  (`mer.tsx`): forhånds-nedlaster prosjektets ikke-terminale dokumenter fra de nå-oppdaterte
  listene. Tak: `FORHAANDSLAST_TAK = 200`, stopper ikke på ett feilet dokument.
- 🔴 **Bieffekt-fri forhånds-nedlasting:** `hentMedId` stempler `lestAvMottakerVed` når mottakeren
  åpner. Forhånds-nedlasting skal ALDRI endre lesekvitteringen → egne server-prosedyrer
  `sjekkliste.hentForOffline` / `oppgave.hentForOffline` (delt leser med `stemplLest`-flagg;
  online-atferd bit-identisk). **Mobilen tåler gammel server:** mangler prosedyren (NOT_FOUND),
  hoppes forhånds-nedlasting over stille-men-logget — write-through virker uansett.
  🔴 **«Mangler prosedyren» ≠ «dokumentet er slettet»** (ERRFMT 2026-11-11): begge er NOT_FOUND.
  `erProsedyreMangler` (`dokumentSpeil.ts`) svarer `false` når svaret har `data.feilKode` (serverens
  feilformat — prosedyren finnes), og bare tRPC sin egen «No "query"-procedure»-melding stopper resten.
  Et slettet dokument teller som ett feilet og resten lastes. Låst i `dokumentSpeil.test.ts`.
- 🔴 **Signaturer strippes før lagring** (`raaVedleggIData`, @sitedoc/shared) — samme skrive-vei-
  vaksine som server. Signaturer (base64 i `data`) vises offline; bilder krever nett → eksisterende
  `BildeFallback`-plassholder.
- **Visning offline:** hooken faller tilbake til speilet når `hentMedId` er offline/feilet (kildevalg
  via delt `velgOfflineListeKilde`), tvinger `erRedigerbar=false`, og eksponerer
  `offlineModus`/`offlineHentetVed`/`offlineIkkeLastet`. Skjermen viser banner «Frakoblet – viser
  lagret versjon fra {tid}», skjuler handlingslinjen, og viser «ikke lastet ned»-tekst (ikke evig
  spinner) når dokumentet ikke er i speilet. Prosjekt-queriene (flyt/faggrupper/tillatelser) tåler
  `undefined` offline. **Ingen skriving offline.**
- SQLite først (<10ms), deretter server-synk
- `erSynkronisert`-flagg, `sistEndretLokalt`-tidsstempel
- Usynkronisert data prioriteres over server-data
- Auto-synk ved nettverksovergang

**Offline tegningsvisning (disk-cache, `fix/offline-tegning` 2026-10-13, RETUR 1 2026-10-14):**
tegningsfilene ligger på disk (`sitedoc-tegninger/`, `offlineKlargjoring.ts`), ikke i SQLite.
Viseren leser LOKAL kopi FØRST: `lokasjoner.tsx` resolver via
`hentTegningKilde({fileUrl, mobilFileUrl}, erPaaNettet, apiUrl, tegningId)`
→ **lokal fil som `file://`-sti** → **nett-URL** → **`offlineUtilgjengelig`**. Både `fileUrl` og
ezdxf-`mobilFileUrl` caches og leses — `klargjørForOffline` laster begge, og treprikkmenyen i
`lokasjoner.tsx` har «Forbered til offline» (denne tegningen), «Forbered alle i byggeplassen» +
offline-status i headeren (`CloudCheck`/`CloudDownload`/`CloudOff`).
**file://-lasting (RETUR 1 B):** lokal kopi leveres nå som `file://`-sti (ikke base64 data-URI).
`TegningsVisning` skriver viser-HTML-en til cache-mappa (`skrivTegningHtml`) og laster WebView-en
derfra med `allowingReadAccessToURL=TEGNING_CACHE_MAPPE` + `allowFileAccessFromFileURLs` + `allowFileAccess`,
slik at `<img src="file://…">` og ezdxf-`fetch("file://…")` leser tegningen DIREKTE. Base64-veien
holdt innholdet i 4–5 kopier (~380 MB transient for en fallplan-stor tegning) → kunne sprenge
jetsam på eldre iPhone; file://-veien fjerner triplingen (WKWebView leser fila i sin egen pipeline,
JS holder aldri bytene). `Image.prefetch` og den native lupa er fjernet for SVG/ezdxf (RN `<Image>`
dekoder ikke SVG → tom lupe + bortkastet base64-kopi); raster beholder lupa.
**Revisjon-nøkkel:** siste URL-ledd er et unikt UUID-filnavn pr. opplasting/konvertering
(`upload.ts`, `dwgKonvertering.ts`), så en ny revisjon gir ny cache-nøkkel → gammel lokal kopi
vises aldri som gjeldende.
**Disk-opprydning (RETUR 1 A):** et manifest (`manifest.json`, `tegningId → {filer, forberedt,
byggeplassId, sistBrukt}`) kobler filene til tegningen. `forberedTegning(ref, tegningId, byggeplassId)`
og `klargjørForOffline` **sletter forrige revisjons filer** av samme tegning ved ny nedlasting
(ellers ble hver revisjon liggende ~10–20 MB for alltid). Et **LRU-tak på 500 MB** (`_settCacheTak`
for test) kaster eldste tegning eldst-først etter `sistBrukt`, men **skåner tegninger forberedt for
den aktive byggeplassen** (så «Forbered byggeplass» ikke spiser seg selv). IFC har egen cache utenfor taket.
Uten nett + ikke forberedt → `TegningsVisning` viser «Ikke tilgjengelig offline» (`CloudOff`), ikke
brutt bilde. Tester: `offlineTegning.test.ts` (H1 flymodus-lokal file://, H2 ikke-forberedt, REV
revisjon-opprydning, LRU-tak med aktiv-byggeplass-skåning).

**Metadata-speil for kald start i flymodus (RETUR 2, `fix/offline-tegning-2` 2026-10-14):** fila
på disk var «foreldreløs» — navigasjonen (byggeplass-/tegningsliste + `tegning.hentMedId`) var
live-query uten speil, så offline virket BARE for tegninger åpnet online i samme økt. Nå speiles
metadataen lokalt (SQLite-katalog-mønster, `tegningKatalog.ts`):
- `tegning_local` (tegningsliste, prosjekt+bruker-scopet, `revisjons_nokkel` = filcache-nøkkel),
  `byggeplass_nav_local` (byggeplass-velger — PROSJEKT-scopet, dekker standalone der firma-scopet
  `byggeplass_local` er tom), og `dokument_speil` med `dokument_type="tegning"` for viewer-blobben
  (hentMedId + markører: oppgaver/kontrollpunkter/områder).
- **Skrives** av «Forbered til offline» (lokasjoner/mer) OG write-through ved online-besøk
  (`lokasjoner.tsx`/`tegninger.tsx`/`ByggeplassChip`). **Leses** offline via `hent*Lokalt` når
  server-spørringene er av (`enabled: … && erPaaNettet`).
- **Tegningsraden (metadata S-pakke B-5, 2026-11-04)** i `app/(tabs)/tegninger.tsx` viser «Godkjent · Rev. B · DWG»
  (`radMetaTekst`): status og revisjon når de finnes, deretter kildeformat (`kildeformat` fra API, ellers
  `utledKildeformat`), ellers filtype som før. Ikke filterark på tegninger (spec § 5 pkt. 8). Offline: `tegning_local`
  fikk `revision`, `status`, `kildeformat` (`TEGNING_META_KOLONNER`, additiv ALTER, `migreringer.tegningMeta.test.ts`);
  gamle rader har NULL til neste katalog-refresh.
- **Ærlige tomtilstander:** offline + ikke lagret viser «Ikke lagret for offline …»
  (`offline.ikkeLagret`), aldri falsk «Ingen byggeplasser»/«Ingen tegninger». «Sist oppdatert …»
  på offline-tegningslista. Hjem-banneret er nøytralt («Frakoblet – viser lagrede data»).
- **Prosjekt-isolert + tømmes ved utlogging:** `userId`-synlighetsvakt + full-overskriving per
  prosjekt (`id` er global PK); `tomTegningSpeil()` kalt fra `auth.loggUt`.
- **OTA-trygt:** additive `CREATE TABLE IF NOT EXISTS` (ingen reinstall/datatap — testet i
  `migreringer.test.ts`). Tester: `tegningKatalog.test.ts` (katalog/byggeplass/detalj-roundtrip,
  synlighetsvakt, revisjonsnøkkel, logout-tømming).
- ⚠️ **Avgrenset (listet, ikke speilet):** kontrollplan-skjermens egen liste + frittstående
  markør-kilder utenfor tegning har samme live-query-mønster. Markørene vises nå offline via
  tegning-detalj-speilet; egne kataloger for kontrollplan-skjermen er en egen leveranse ved behov.

**Bakgrunnskø:**
- Én fil av gangen, eksponentiell backoff (maks 5 forsøk)
- Callback: `registrerCallback()` for URL-oppdateringer i sanntid
- Ved krasj: `laster_opp` → `venter` ved oppstart

**Provider-hierarki:**
```
DatabaseProvider → trpc → QueryClient → Nettverk → OpplastingsKo → Auth → Prosjekt
```

**Sesjonshåndtering:**
- `mobilAuth.verifiser` fornyer sesjonen med 30 nye dager OG roterer token (returnerer `nyttToken`)
- `AuthProvider` lagrer rotert token automatisk via `lagreSessionToken(nyttToken)`
- Sesjontoken: `crypto.randomBytes(32).toString("hex")` (256-bit entropi)
- Offline: cached brukerdata fra SecureStore
- UNAUTHORIZED → automatisk utlogging
- `loggUt()` sletter sesjon server-side (`mobilAuth.loggUt`) FØR lokal opprydding (med try/catch for offline)

**expo-file-system:** Bruk `expo-file-system/legacy` (IKKE `expo-file-system`)

## Implementert: IFC 3D-visning i mobil (WebView)

### Arkitekturbeslutning: WebView-tilnærming

@thatopen/fragments + Three.js fungerer ikke i React Native. WebView-tilnærming gjenbruker web-vieweren — enklest å implementere og vedlikeholde. Appen bruker allerede `react-native-webview` (v13.15.0) for signatur-canvas.

### Implementasjon

- **Web-side:** `apps/web/src/app/mobil-viewer/page.tsx` — standalone IFC-viewer uten Next.js-layout
- **WebView-komponent:** `apps/mobile/src/components/IfcViewer.tsx`
- **Navigasjon:** Dedikert rute `app/3d-visning.tsx` tilgjengelig fra hjem-skjermen
- **postMessage-kommunikasjon:**
  - Web → mobil: `objektValgt`, `modellLastet`, `feil`, `fragmentCachet` (base64 fragment-data)
  - Mobil → web: `lastModeller` (med valgfri cached fragments), `flyTil` (koordinatsynk)
- **Egenskapspanel:** Norske IFC-kategorinavn, prioriterte attributter øverst, stort scrollbart panel
- **Touch-kontroller:** WebView videresender touch til Three.js orbit controls (fungerer ut av boksen)
- **Persistent WebView:** Forsøkt og revertert — for ustabilt med React Native WebView. Bruker per-skjerm IfcViewer

### Modellcache med versjonering

**Fil:** `apps/mobile/src/services/ifcCache.ts`

- `.meta`-filer med `updatedAt`-tidsstempel per cachet modell
- Ved oppstart sjekkes serverens `updatedAt` mot lokal cache
- Utdatert cache slettes og lastes ned på nytt
- WebView laster fra `file://` når modellen er cachet lokalt

### Fragment-cache (parsed IFC)

Mobil-vieweren cacher parsed IFC som fragments for raskere gjenåpning:

- Web-side (`mobil-viewer`) eksporterer parsed IFC via `model.getBuffer()` etter lasting
- Sender base64-kodet fragment-data til React Native via `postMessage` (`fragmentCachet`-melding)
- `IfcViewer.tsx` lagrer fragments i `sitedoc-fragments/`-mappe (dokumentkatalogen)
- Ved gjenåpning sendes cached fragments tilbake med `lastModeller`-meldingen
- Fallback til full IFC-parsing hvis fragments mangler eller er utdatert
- **Råfil på cache-veien (M5 (1), 2026-11-16):** objektinfo og skjuling av IfcSpace/IfcOpening leses fra IFC-råfila med web-ifc. Lastes modellen fra fragment-cachen, henter `mobil-viewer` råfila fra nettet i bakgrunnen (samme URL + token, ingen ny geometri-parsing) etter at modellen vises (`apps/web/src/app/mobil-viewer/ifcRaadata.ts` `lagRaadataLager`/`hentIfcRaadata`; kalles fra `page.tsx` `lastEnModell`). Et tapp før råfila er kommet venter på den. Offline: hentingen feiler stille → modellen vises, objektinfo uten attributter (som før fiksen). `sitedoc-ifc/`-cachen («Last ned») brukes ikke her — den finnes bare etter manuell nedlasting og måtte sendes som base64 over RN-broen. Test: `apps/web/src/__tests__/mobil-viewer-cache-objektinfo.test.ts`. Utrulling: web-deploy, ikke OTA.
- **Objektinfo-kortet viser egenskapsgruppene (M5 (2), 2026-11-17):** `IfcViewer.tsx` bygger kortet med den rene funksjonen `lagObjektinfoSeksjoner` (`apps/mobile/src/lib/objektinfoRader.ts`) fra `grupper` i `objektValgt` (`IfcEgenskapsGruppe[]`, `@sitedoc/shared/tred`, sendt av `mobil-viewer` siden W3). Én seksjon pr. gruppe: objektets attributter uten tittel, deretter egenskapssett, `Type: <navn>` og `Mengder: <navn>` (titler som `EgenskapsPopup.tsx` på web: gruppenavnet vises uendret, f.eks. `Pset_WallCommon`; «Egenskapssett» når navnet mangler). Rad = oversatt etikett (`ifc.attributt.*`, ellers navnet fra modellen) · verdi (Ja/Nei, maks 3 desimaler) · enhet. Rader ≥ 44 pt med 15 pt tekst (hansker); listen ruller innenfor panelets 50 % (før: låst til 200 px). Mangler `grupper` (eldre web-bygg) eller er alle tomme (råfila ikke hentet, offline), vises de direkte attributtene som før (`filtrerAttributter`, maks 8). `objektValgt` lagres ikke noe sted: fragment-cachen (`sitedoc-fragments/`) har bare geometri, og gruppene regnes ut på nytt fra råfila ved hvert tapp (M5 (1)) — cache-veien gir derfor `grupper` når råfila er hentet. Test: `apps/mobile/src/lib/objektinfoRader.test.ts`. Utrulling: OTA (web-delen er alt i develop).
- **Kamera følger modellen (M1–M3 2026-11-16, RETUR 3 2026-11-17, `3d-agent-prinsipper.md` § 3b):** innramming, near/far og `minDistance` regnes fra objektboksene (`model.getItemsIdsWithGeometry()` + `getBoxes(ids)`) uten objekter langt unna bygget. Regelen er `finnUtliggere` i `@sitedoc/shared` (`packages/shared/src/tred/utliggere.ts`, felles med web; mobil-viewer importerer fra subpathen `@sitedoc/shared/tred`, aldri barrelen — vakt `mobil-viewer-bundle-import.test.ts`): senter utenfor P1–P99 + margin på en akse, under 10 objekter ingen utliggere. Innramming i `apps/web/src/app/mobil-viewer/kameraInnramming.ts` `beregnInnramming`, kalt fra `page.tsx` `rammInn` med objektboksene uten utliggere: **modellen fyller skjermen** (ORDRE 8 (v), 2026-11-17) — kameraet står langs samme skrå retning så nær at alle hjørner av objektboksene havner innenfor synsvinkelen minus `FYLL_MARGIN` (5 %) både i bredde og høyde, sentrert på modellens projeksjon (eksakt løsning, ett lineært krav pr. hjørne). Før: hele omsluttende kula, som ga ~68 % bredde på E3 ARK (målt). Ett punkt/degenerert: kula som før. Kun mobil — `kameraInnramming.ts` brukes ikke av web; near = maks·0,001, far ≥ maks·20 (z-fighting-fiksen); `minDistance` = maks(near·5; 0,05 m) i stedet for OBC-standarden 6 m. **Objekter langt unna skjules som standard**; bryteren «Vis objekter langt unna (N)» (`3d.visObjekterLangtUnna`) vises øverst til høyre bare når det finnes noen, og slår dem på igjen uten å vise rom/åpninger (`settUtliggerSynlighet`). **Orbit-punkt = flaten midt på skjermen:** ved hver ny berøring raycastes skjermsenteret; treffet blir orbit-punkt (`setOrbitPoint`, kameraet flyttes ikke). Ingen treff = gjeldende radius langs siktelinja (`ctrl.distance`; ORDRE 8: før ble avstanden fra siste berøring brukt, som etter zoom la punktet langt bak bygget — målt 166 m forbi E3 pr. pinch) (`orbitAvstand`, aldri under 1,5·`minDistance`). **Inne i bygget** (ORDRE 8 (iv), § 3c (iv)): står kameraet i byggets boks uten utliggere, kortes treff utenfor boksen og bom til der siktelinja forlater boksen — `orbitAvstandIBygg` i `packages/shared/src/tred/orbit.ts` (felles med web), boksen settes i `rammInn` (`byggBoks`). **Zoom-fart etter avstand:** `dollySpeed` settes på hver `update` fra `dollyFartMobil(distance, fingre)` = `dollyFartForAvstand(distance)`, **doblet mens to fingre er nede** (ORDRE 8 (i): camera-controls 3.1.2 måler pinch fra fingrenes midtpunkt til finger 2 med 1/8 enhet pr. px, så én enhet var 16 px endret fingeravstand, ikke 8; vakt i testen låser versjon og kildelinjene) (`packages/shared/src/tred/zoom-fart.ts`): steg = maks(0,05; 0,05·d²/(d+1)) (§ 3c (ii) 2026-11-17, var maks(0,02; 0,05·d²/(d+5))) m pr. enhet — rask langt unna, sakte nær (tabell i fila). **Pinch zoomer mot skjermmidten** (`dollyToCursor = false`, prøve etter Kenneth 2026-11-17, § 3b punkt 2b — snus med én linje). **Snittpilen følger skjermmidten** (§ 3d, 2026-11-17): når kameraet har stoppet og ingen finger er nede, flyttes pilen i samme plan dit planet krysser skjermmidten; snittet er uendret — samme kode som web (`flyttSnittpilerTilMidten`, `apps/web/src/lib/tredSnittPil.ts`, regel `snittPilPunkt` i `@sitedoc/shared/tred`), rulles ut med web-deploy. **Trykk med saksen aktiv** (ORDRE 3D-mobil 10, 2026-11-17): `click`/`dblclick` brukes ikke da — et dobbelttrykk ga `click` + `click` + `dblclick`, så objektet ble valgt før snittet kom, og `dblclick` hang på WebKits egen gjenkjenning. `lagTrykkTolk` (`apps/web/src/app/mobil-viewer/trykkTolk.ts`) tolker pekerhendelsene: ett trykk (≤ 12 px flytt, ≤ 500 ms) utenfor pilen blir objektvalg når det ikke kommer et andre trykk innen 400 ms (`DOBBELT_VINDU_MS`) og 48 px; to slike trykk = snitt (`clipper.create`) uten objektvalg; trykk som griper pilen (`clipper.onBeforeDrag` i samme pointerdown) gir ingen av delene; to fingre, flytting og hold er ikke trykk. Uten saks går objektvalg på `click` som før. Slås saksen av eller på (`handleMessage` «klippmodus»), nullstilles tolken (`nullstill()`) og et ventende enkelttrykk avbrytes (RETUR 1): tolken mates også uten saks, og før ga et gammelt trykk objektvalg ved første trykk etter at saksen ble slått på. OBC-raycasteren som `clipper.create` bruker opprettes ved oppsett (`Raycasters.get(world)`, som web W2): før ble den laget ved første dobbelttrykk uten kjent fingerposisjon og skjøt fra skjermmidten. **Pilens treffflate:** TransformControls' usynlige treffkjegler (radius 0,2 ytterst, 0 ved roten) byttes ved `clipper.onAfterCreate` mot sylindre med fast radius 0,25 og lengde 0,7 pr. side (`forstørrPilTreff`, `snittPilTreff.ts`); synlig pil uendret. Diagnoselinja viser tolkningen («saks · dobbelttrykk (N ms mellom) → snitt laget» o.l.). Rulles ut med web-deploy, ikke OTA. Test: `apps/web/src/__tests__/mobil-viewer-trykk.test.ts` (ekte TransformControls: trykk ved pilroten bommer før, treffer etter). `flyTil` ser mot sentrum av boksen uten utliggere. Diagnose (ORDRE 8 (iii)): usynlig som standard; på med `/mobil-viewer?diag=1` eller i appen med **fem raske trykk øverst til venstre** (64×64 px, innen 3 s) — veksler av/på og huskes i WebViewens localStorage (`sitedoc-3d-diag`, `apps/web/src/app/mobil-viewer/diagnose.ts`); ingen OTA, appen sender ikke `diag`. Viser levende: flaten foran midt på skjermen (m, ved berøring og når kameraet stopper), radius, `zoomSteg` pr. 8 px pinch / hjulhakk, fingre nede; siste trykk (klokkeslett, om klikket kom fram, `objektValgt` med kategori/antall egenskaper/råfil, eller hvorfor ikke, og ms); kilde pr. modell («lagret kopi», «IFC» eller «lagret kopi feilet → IFC», ms). Under: bbox, boks uten utliggere og antall utliggere pr. modell, de tre største objektene i innrammingen (finner tomt/terreng) og kameraverdier. Diagnosetekstene er bevisst ikke i `t()` (utviklerverktøy, som før). Tester: `apps/web/src/__tests__/mobil-viewer-kamera-innramming.test.ts`, `apps/web/src/__tests__/mobil-viewer-diagnose.test.ts`, `apps/web/src/__tests__/mobil-viewer-trykk.test.ts`, `packages/shared/src/tred/*.test.ts`.

### Tegning+3D split-view

**Fil:** `apps/mobile/app/tegning-3d.tsx`

- TegningsVisning (topp) + WebView 3D-viewer (bunn)
- Justerbar split-ratio: 50/50, 70/30, 30/70
- Klikk-synk begge veier via `postMessage` + koordinatbro:
  - Klikk på tegningsmarkør → sender `flyTil`-melding til 3D-viewer
  - Klikk på 3D-objekt → markerer posisjon på tegning
- Lenke fra hjem-skjermen

### Offline-klargjøring

**Fil:** `apps/mobile/src/services/offlineKlargjoring.ts`

- «Forbered til offline»-handling i Mer-menyen
- Laster ned tegninger (PDF/SVG) og IFC-modeller til lokal lagring
- Fremdriftsrapportering under nedlasting

### Avhengigheter
- `react-native-webview` (v13.15.0) ✓
- `expo-file-system` ✓
- tRPC-klient med auth ✓
- Ingen nye avhengigheter (WebView dekker alt)

---

## Planlagt: Live site-view — AR/3D på byggeplass (Fase 3)

### Konsept
Vis IFC-modell overlagt på kamera for å følge/sjekke byggeprosessen i sanntid.

### Implementasjonsplan — to tilnærminger

**Tilnærming A: Enkel "split-view" (MVP)**
- Delt skjerm: kamerabilde øverst, 3D-modell i WebView nederst
- GPS-posisjon vises i begge visninger
- Bruker roterer modellen manuelt til den matcher kameravinkelen
- Minimal kompleksitet — kan implementeres med eksisterende teknologi
- **Komponenter:** `expo-camera` + `IfcViewer` WebView + GPS overlay

**Tilnærming B: Full AR-overlay (avansert)**
- IFC-modell overlagt direkte på kamerastrømmen
- GPS + kompass + akselerometer for automatisk posisjonering
- Manuell finjustering (dra/roter/skaler modell)

**Teknologivalg for AR:**
- **expo-three + expo-gl:** Three.js i React Native med GL-kontekst. Kan rendere IFC-geometri over kamerabakgrunn. Krever egen IFC-parser (ikke @thatopen som trenger DOM)
- **ViroReact:** Open-source AR-rammeverk for React Native. Støtter ARKit/ARCore, 3D-modeller, GPS-forankring. Krever native modul (Expo prebuild)
- **react-native-arkit / react-native-arcore:** Direkte bindings. Mest kontroll, mest arbeid
- **WebXR i WebView:** Eksperimentelt — nettleser-AR i WebView. Begrenset støtte

**Implementert: Tilnærming A (split-view MVP)**
- `apps/mobile/app/live-view.tsx` — split-view med kamera + WebView
- Kamera øverst, 3D-modell nederst (justerbar ratio: 50/50, 70/30, 30/70)
- Live GPS med kompass på begge visninger
- Bruker `/mobil-viewer` WebView og offline IFC-cache
- Navigasjon fra hjem-skjermen

**Neste steg:**
1. Evaluer AR-behov basert på brukertesting av split-view
2. Tilnærming B med expo-three/expo-gl for full AR (Expo prebuild påkrevd)

**Posisjonering av modell:**
- IFC-filer kan ha georeferanse (UTM-koordinater) i metadata — uttrukket ved opplasting og lagret i `Drawing.ifcMetadata`
- `expo-location` gir GPS (WGS84) — konverter til UTM via `koordinatKonvertering.ts` (allerede i @sitedoc/shared)
- Kompass (`expo-sensors` Magnetometer) gir retning
- Akselerometer gir tilt for kameravinkel

**GPS-presisjon:**
- Standard GPS: ±5-10m — for grov plassering
- RTK-GPS (eksternt via Bluetooth): ±2cm — for presis overlay
- Manuell justering nødvendig uansett for starten

**Verdi:** Kvalitetskontroll på byggeplass — sjekke at ting er bygget riktig uten å gå tilbake til kontoret. Marker avvik direkte i visningen.

## Implementert: Byggeplasskontekst — sentral byggeplassvelger (Dalux-mønster)

**Kontekst:** `apps/mobile/src/kontekst/ByggeplassKontekst.tsx`
- `valgtByggeplassId: string | null` — persistent i SecureStore, lagret per prosjekt (Map<prosjektId, byggeplassId>)
- `settByggeplass(id | null)` — oppdaterer valg, null = "Alle"
- `useByggeplass()` hook for alle barn-komponenter

**Byggeplassvelger UI:**
- **Lokasjoner-fanen** har horisontalt chip-bånd ("Alle" + byggeplasser) øverst når tegning ikke vises
- Valgt byggeplass vises som undertekst i lokasjoner-headeren og hjem-headeren
- Prosjektvelgeren i headeren forblir uendret

**Hva som filtreres på byggeplass (implementert):**
- Sjekklister i hjem (`checklist.buildingId` via API)
- Tegninger i lokasjoner (`drawing.buildingId` via API)
- 3D-modeller/IFC (`drawing.buildingId + fileType=ifc`)
- Live View (kun modeller for valgt byggeplass)

**Gjenstår:**
- Oppgaver: API-ruten `oppgave.hentForProsjekt` mangler `buildingId`-filter (oppgaver kobles via `drawing.buildingId`)
- Sjekkliste-liste og oppgave-liste (egne listevisninger) filtrerer ikke ennå

**Provider-plassering:**
```
DatabaseProvider → trpc → QueryClient → Nettverk → OpplastingsKo → Auth → Prosjekt → Byggeplass
```

## Tegningsmarkører

1. Trykk på tegning → markør → 2. MalVelger → 3. OppgaveModal → 4. Naviger til oppgave.

`TegningsVisning`: Rendrer tegning + markører + GPS-prikk i **én samlet WebView** (HTML med CSS-posisjonering). Alle markører posisjoneres med pikselverdier beregnet fra `img.clientWidth/clientHeight` etter bildelasting. GPS-markør oppdateres via `injectJavaScript` uten re-render.

**VIKTIG:** PDF-er konverteres til PNG på serveren (pdftoppm). Mobilappen viser KUN PNG/bilder — aldri PDF i WebView (iOS WebView har ukontrollerbar PDF-skalering som ødelegger markørposisjonering). Georeferering MÅ gjøres på PNG-versjonen.

Georeferansepunkter (P1, P2, P3) vises som oransje markører for visuell verifisering.

## Oppgave fra sjekklistefelt

`+Oppgave`-knapp på felter → oppgavenummer som blå pill-badge → navigerer til oppgave.

**Flere oppgaver pr. felt (C, 2026-10-07):** Et felt kan ha FLERE oppgaver — hver vises som en egen blå chip, og `+Oppgave` blir stående ved siden av (erstattes ikke), så ett felt kan utløse flere oppgaver. Datamodellen tillot dette alt (`Task.checklistFieldId` ikke unik, ingen server-sjekk); kun klienten begrenset til én. `FeltWrapper` tar nå `oppgaver: {id, nummer?}[]` (ikke `oppgaveNummer`/`oppgaveId`), og speiler repeater-radenes chip-mønster (`RepeaterObjekt.tsx`). Repeater-radene er uendret (per-rad `radOppgaver`).

## 🟢 Mobilens dokumentsøk er LISTESØK, ikke innholdssøk (Kenneth-vedtak 2026-09-06, utvidet 2026-11-03)

> **Kenneth, etter å ha testet sheetet på test:** *«Egentlig — fritekstsøk inni dokumenter
> hører til web-flaten. App er ok slik den står nå.»*

**Søkeindeksen** (`dokumentlisteFilter.ts:96`): dokumentnummer · tittel · emne · malnavn ·
dokumentflyt · byggeplass · tegning. **`Checklist.data` er IKKE med** — altså ikke det brukeren
har skrevet i tekstfeltene.

**Hvorfor det er riktig:** listesøket svarer på *«finn dokumentet jeg vet finnes»*. Innholdssøk
ville krevd at telefonen laster alle dokumenters fulle `data`-JSON for å filtrere en liste — og
produktet har allerede en flate for det: **Dokumentsøk** med embedding og hybrid søk
([ai-sok.md](ai-sok.md)).

⚠️ **Ikke meld dette som en mangel.** Endres vedtaket, er innholdssøk på mobil en egen sak med
egen kostnadsmåling.

**Utvidet 2026-11-03 (Kenneth, spec-sok-mobil rev. 2 § 10): innholdssøk i FTD-dokumenter.** Søke-ikonet i
Mapper-hodet (`app/(tabs)/boks.tsx`) åpner `app/sok/index.tsx`: ett felt + omfangsvelger «Alle · Mapper ·
Sjekklister · Oppgaver» (standard «Alle», seksjoner Mapper → Sjekklister → Oppgaver, maks 10 rader pr. seksjon).

- **Mapper** = innholdssøk i serverens indeks, samme motor som web: `aiSok.sok` når embeddings finnes, ellers/ved
  feil/0 treff `ftdSok.sokDokumenter`; referansemapper filtreres bort; «Vis N flere» pr. dokument. Telefonen laster
  ingen dokumenter for å søke. **Krever nett** — offline vises «Frakoblet – søk i mapper krever nettilkobling» og
  siste treff fra React Query-cachen (`offlineFirst`).
- **Sjekklister og oppgaver** er fortsatt **listesøk** (vedtaket over står): sjekklister via `filtrerOgSorter`,
  oppgaver via `sokIOppgaver` (`src/components/sok/oppgaveSok.ts`: prefiks+nummer · tittel · emne · beskrivelse ·
  malnavn · utfører-faggruppe). Offline leses lokal katalog (`velgOfflineListeKilde`) med «lagret versjon · sist hentet
  hh:mm». Lokal oppgavekatalog (`oppgave_local`) har ingen beskrivelse — offline treffer ikke beskrivelsen.
- **Leseren** `app/sok/[dokumentId].tsx` viser dokumentets chunks (`ftdSok.hentDokumentChunks`) med amber ramme på
  valgt treff, gule søkeord og ▲▼ «n av m»; «Åpne dokumentet» går til `/dokument/[id]`. Ren logikk i
  `src/components/sok/sokLogikk.ts` (testet), utsnitt delt med web i `packages/shared/src/sok/utsnitt.ts`.
- **Utenfor:** innholdssøk i `Checklist.data`/`Task.data` (egen sak, spec § 9.2) og omfangsvelger på web.

**Søkeinnganger (spec-sok-innganger, ORDRE 2026-11-04, `aa1f3213`, merge `6a4b278e`):**
- **HMS som femte kilde:** omfangsvelgeren er «Alle · Mapper · Sjekklister · Oppgaver · HMS» (`KILDE_REKKEFOLGE`,
  HMS sist i «Alle»). Kilden er `hms.hentDokumenter` uten byggeplass (søk = hele prosjektet), offline `hentHmsLokalt`
  med samme kildevalg og «lagret versjon»-merknad som de andre listene. De tre fanene flates ut (`flatHmsRader`);
  hver rad får fane-etikett (Avvik/SJA/RUH) og åpner samme rute som HMS-lista (`hmsRute`: SJA → sjekkliste,
  avvik/RUH → oppgave). Listesøk med `filtrerOgSorter`, ingen API-endring.
- **Rute-parametre:** `/sok?omfang=…&q=…` (`tolkSokParametre`): kilden forhåndsvelges og teksten fylles inn; med
  ≥ 2 tegn søkes det med en gang. Ukjent/manglende omfang → «Alle». Leses kun ved første visning.
- **B — i lista:** når søkefeltet i oppgave-, sjekkliste- eller HMS-lista har tekst, vises raden
  «Søk «q» i hele prosjektet ›» under feltet (`src/components/sok/ProsjektSokRad.tsx`, `visProsjektSokRad` /
  `prosjektSokParametre`). Listesøket selv er uendret (filter, status, sortering gjelder). Raden åpner `/sok` med
  listas kilde valgt. Listefeltene har kildeegen plassholder («Søk i oppgaver» / «… sjekklister» / «… HMS»).
- **C1 — Hjem:** søke-ikon i Hjem-hodet ved «+» (`app/(tabs)/hjem.tsx`) åpner `/sok` på «Alle».
- Innboksen har ingen B-rad (urørt). Tester: `sokLogikk.test.ts` (parametre, B-rad, HMS-seksjon/telling).

## Filter, sortering og søk i sjekkliste-, oppgave-, innboks- og HMS-lista (filter-mobil / filter-hms 2026-11-03)

Sjekkliste-, oppgave- og innbokslista (`app/sjekkliste/index.tsx`, `app/oppgave/index.tsx`,
`app/innboks/index.tsx`) deler samme maskineri — ingen API-endring, kun data API-et allerede sender. Innboksen
har ikke prioritet og leser alltid serverrader:

- **Tilstand:** `useDokumentlisteFilter(prosjektId)` (`src/components/dokumentliste/useDokumentlisteFilter.ts`) holder
  søk, filterverdier, sortering, opprettet-periode og ark-synlighet; nullstilles ved prosjektbytte.
  `useAktiveFilter(filter, periode, bruker)` (samme fil) kalles etter at lista kjenner kilden og gir effektive
  filter, teller og chips. Chip-raden over lista er `AktiveFilterChips.tsx` («Viser N av M — nullstill filter»);
  etikettene kommer fra `filterEtikett.ts` (ren, vitest) — interne verdier som `__uten_emne__` vises aldri rått.
- **Logikk:** `filtrerOgSorter(rader, søk, filter, sortering, {periode, bruker})` i `dokumentlisteFilter.ts` (ren,
  vitest). Filterkolonner (`FILTER_KOLONNER`): emne (inkl. «Uten emne»), mal, prioritet (kun oppgaver), frist
  (har frist / ingen frist / forfalt — avsluttede, godkjente og avbrutte teller ikke som forfalt,
  `TERMINALE_DOKUMENTSTATUSER`), opprettet av (`bestiller`), mottaker/ansvarlig, bestiller- og
  utførerfaggruppe, tegning, dokumentflyt, «ballen hos meg». Opprettet-periode via `innenforPeriode` fra
  `@sitedoc/shared`.
- **Flernivå-sortering (2026-11-04):** `Sortering` = liste av `{nokkel, retning}`, opptil `MAKS_SORTERNIVAAER` (3).
  Nøkler (`SORTER_NOKLER`): opprettet · sist endret · frist · nummer · emne · navn, med startretning i
  `STARTRETNING` (tid ↓, resten ↑). `sammenlignRader` tar nivåene i rekkefølge (tomme verdier sist i begge
  retninger), deretter en fast skjult hale nummer ↑ og id — stabil rekkefølge selv når nummer gjentas på tvers av
  maler. `[]` = opprettet ↓ (som før). Brikke-syklus `trykkSorteringsbrikke`: legg til → snu → fjern (nivåene under
  flytter opp); ved 3 nivåer er uvalgte brikker dempet og et trykk endrer ingenting. Lista sorteres om straks;
  «Vis N treff» lukker bare arket. Adaptivt (`tilgjengeligeSorteringer`): opprettet/endret/navn alltid,
  frist/nummer/emne bare når minst én rad har verdi, valgt nøkkel alltid. Etiketter i `sorteringEtikett.ts`
  («1 · Frist ↑», skjermleser «Frist, nivå 1, stigende»). Aktiv sortering vises som egen brikke først i
  `AktiveFilterChips` («Frist ↑, deretter Nummer ↓»); trykk nullstiller til `[]`. «Nullstill filter» rører ikke
  sorteringen, trakt-telleren teller den ikke, og «Viser N av M» vises bare med aktive filtre. Søk overstyrer
  sorteringen med relevans. Sorteringen lagres ikke (minne pr. liste, nullstilles ved prosjektbytte). Søkesiden
  (`app/sok/index.tsx`) bruker `[]`.
- **Arket** `FilterOgSorteringSheet.tsx`: «Ballen hos meg»-bryter øverst, sortering, deretter seksjonene
  HVA · NÅR · HVEM · HVOR. Adaptivt: et filter vises bare når lista har ≥ 2 ulike verdier (eller filteret er satt).
  Forhåndsdefinerte valg (chips/nedtrekk), ingen fritekst.
- **Utenfor arket (D2):** status-chips, `ByggeplassChip` og oppgavelistas segment alle/oppgaver/kontrakt. Under søk
  skjules byggeplass-chipen og søket går på tvers av byggeplasser (som sjekklistene).
- **«Ballen hos meg» offline (D3):** krever `gruppe.hentMinFlytInfo` (brukerens grupper) OG serverrader — lokale
  rader mangler mottaker-/bestiller-id. `ballenBrukerForKilde(bruker, kilde)` gir `null` når lista leser lokalt
  (offline eller server ubekreftet); da skjules bryteren og et satt ballen-filter ignoreres (`utenUbruktBallen`,
  telles ikke).
- **Radene** viser emne og opprettelsesdato («opprettet 3. nov.»). Oppgaverad-typen leser `bestiller` (tidligere
  feilaktig `creator`, som API-et aldri sendte).
- **Offline (D1):** `oppgave_local` fikk 7 tekstkolonner — `subject`, `bestiller_navn`, `recipient_user_navn`,
  `recipient_group_navn`, `drawing_navn`, `dokumentflyt_navn`, `bestiller_faggruppe_navn` (6 begreper; mottaker er
  bruker ELLER gruppe → to kolonner). Skrevet av `oppgaveKatalog.ts`; additiv `ALTER ADD COLUMN` i
  `migreringer.ts` (PRAGMA-sjekk, ingen data slettes), testet mot eksisterende database uten kolonnene
  (`migreringer.oppgaveLocal.test.ts`). Gamle rader har NULL til neste katalog-refresh.
- **HMS-lista (filter-hms 2026-11-03)** `app/hms/index.tsx` bruker samme maskineri. Alternativene bygges fra
  aktiv fane; prioritet bare i avvik/RUH (`harPrioritet`, `filterForFane` i `src/components/dokumentliste/hmsListe.ts`
  — et prioritetsfilter satt i avvik tømmer ikke SJA). Statusfilteret nullstilles ved fanebytte; søk/filter/sortering
  står. `recipientGroupId` utledes fra `recipientGroup.id` (`tilHmsDokumentRad`) for «ballen hos meg» (kun
  serverrader). Emne/prioritet/tegning/utførende faggruppe krever API-et fra samme leveranse (additiv select i
  `hms.hentDokumenter`); mot eldre API mangler feltene og filtrene skjules via vis-regelen (`visFilterKolonne`,
  låst i `hmsListe.test.ts`). Offline: `hms_local` fikk 9 tekstkolonner (`HMS_LOCAL_FILTERKOLONNER` i
  `migreringer.ts`, additiv ALTER, testet i `migreringer.hmsLocal.test.ts`), skrevet av `hmsKatalog.ts`.
- **Område (metadata S-pakke B-1, 2026-11-04):** sjekkliste- og oppgavelista får områdefilter under HVOR
  (`omrade` i `dokumentlisteFilter.ts`, chips i `FilterOgSorteringSheet.tsx`). Offline: `omrade_navn` på
  `sjekkliste_local` og `oppgave_local` (`OMRADE_LOCAL_TABELLER`, additiv ALTER, `migreringer.omradeLocal.test.ts`),
  skrevet av `sjekklisteKatalog.ts`/`oppgaveKatalog.ts`. Eldre API uten omrade-include → `null` → filteret skjules
  stille via vis-regelen (låst i `dokumentlisteFilter.test.ts`).
- **Hvem og når (metadata M-pakke B-2/B-4, 2026-11-04):** under HVEM får arket nedtrekkene «Sendt av», «Godkjent av»,
  «Lukket av» og «Utfylt av» (`sendtAv`/`godkjentAv`/`lukketAv`/`utfyltAv` i `FILTER_KOLONNER`; «Utfylt av» treffer alle
  i endringsloggen via `hentFlereVerdier`). Under NÅR velges periodens datofelt med chips — «Opprettet» +
  `statusPeriodefelt` (sendt/godkjent/lukket som lista har data for) — og `ListePeriode` (`Periode & { felt }`) bærer
  valget; filtreringen bruker delt `periodeDato`, chipen over lista sier feltet («Sendt: Siste uke»). Sorteringen får
  «Sendt» (synkende, ikke sendt sist), vist bare når en rad er sendt. Offline: tekstkolonnene `statushendelser` og
  `utfylling` (JSON) på `sjekkliste_local`/`oppgave_local` (`METADATA_LOCAL_KOLONNER`, additiv ALTER,
  `migreringer.metadataLocal.test.ts`), skrevet/lest av `services/dokumentMetadataLokal.ts` — NULL = eldre API
  (feltet utelates), tekst `"null"` = endringslogg av. Eldre API → tomme lister → filtrene, statusfeltene og
  «Sendt»-sorteringen skjules stille (låst i `dokumentlisteFilter.test.ts`). Signatur (B-3) er ikke på mobil (SJA vises som antall uten «av N» på web, 04.11).

## OTA-varsel: «Ny versjon er klar · Oppdater» (ota-varsel 2026-11-03)

Brukerflate og testerinstruks: [eas-build-veileder.md § Appen varsler selv](eas-build-veileder.md). Ingen ny
native-modul, `app.config.js` uendret (`checkAutomatically: "ON_LOAD"`, `fallbackToCacheTimeout: 0`, runtime `1`).

- **`OtaProvider`** (`src/providers/OtaProvider.tsx`, inni `NettverkProvider` i `providers/index.tsx`): leser
  `Updates.useUpdates()` og sjekker ved montering, ved AppState `active` og når nettet kommer tilbake —
  `checkForUpdateAsync` → `fetchUpdateAsync`. `oppdater()` kaller `reloadAsync()` og brukes KUN ved trykk.
  Feil svelges, men logges med `console.warn` i `__DEV__`. `Updates.isEnabled === false` → status `av`, ingen kall.
- **Ren logikk** (`src/services/otaStatus.ts`, testet i `otaStatus.test.ts`): `utledOtaStatus` (prioritet
  av > klar > laster > sjekker > frakoblet > oppdatert — nedlastet versjon er klar også offline),
  `skalSjekke` (struping 5 min; «Se etter oppdatering» går forbi, men ikke innen 10 s) og `fordelBunnInnsetter`.
- **Linja** (`MedOtaLinje`, `src/components/OtaLinje.tsx`) omslutter `<Stack>` i `app/_layout.tsx` og ligger som
  søsken UNDER navigatoren — den tar egen plass og dekker aldri fanelinja eller lagre-knapper. Mens linja vises
  får navigatoren `bottom: 0` i `SafeAreaInsetsContext` og linja tar home-indikator-margen selv (summen er lik;
  ingen dobbel eller manglende bunnmarg). Fanelinja (`@react-navigation/bottom-tabs`) leser innsetter fra den
  konteksten; `SafeAreaProviderCompat` pakker ikke inn på nytt når konteksten finnes.
- **Modaler får rå innsetter (RETUR 1).** Konteksten går gjennom RN-`<Modal>`, men en modal dekker hele skjermen —
  også linja. `MedOtaLinje` legger derfor `ModalInnsetterKontekst` (`src/components/ModalInnsetter.tsx`) med de RÅ
  innsetterne over overstyringen, og modalinnhold leser `useModalInnsetter()`: `ModalFlate`, `KameraModal`,
  `BildeAnnotering`, `TegningPosisjonObjekt`. Skjermer i navigatoren beholder `useSafeAreaInsets()` (får `bottom: 0`
  korrekt, linja ligger under). Native `SafeAreaView` leser ikke JS-konteksten og er upåvirket. Låst av
  `fordelBunnInnsetter`-testen (`modal ≠ navigator`) og `src/components/modal-innsetter-vakt.test.ts` (ingen fil med
  `<Modal` eller kjent modalinnhold kaller `useSafeAreaInsets()` direkte).
- **Status under Mer:** `VersjonsFooter visOtaStatus` (`app/(tabs)/mer.tsx`); innloggingsskjermens footer er uendret.
- **Dev-flagg:** `EXPO_PUBLIC_OTA_DEMO=1` (kun `__DEV__`) tvinger status «klar», slik at linja og bunnmargen kan
  sjekkes uten ekte OTA.

## 🟢 Dokumentflyt på mobil er LESEVISNING — og det er etter design (målt 2026-09-06)

**Kenneth meldte at flaten «ser ulik ut» på mobil og web.** Målt av redesign-Opus:
**forskjellen er legitim, og saken er avklart bort — ikke utsatt.**

| Flate | Er |
|---|---|
| **Web** (`oppsett/produksjon/dokumentflyt`) | Konfigurasjon: faggruppe → flyt → roller som steg-kort, «+ Legg til rolle», maler. **Eier hele konfig-settet** — opprett/oppdater/slett, `leggTilMedlem`, `oppdaterRoller`, `settHovedansvarlig`, `settKanRedigere` |
| **Mobil** (`dokumentflyt.tsx`) | **Oppslagsvisning: «hvem har ballen, hvem er med».** Tre `useQuery`, **null `useMutation`** — eksplisitt dokumentert read-only i koden (`:114-127`) |

🔴 **«Redigerer»-etiketten på mobil er en TILGANGSTILSTAND, ikke en rolle.** Den er
`kanRedigere`-boolen per dokumentflyt-medlemskap: grå «Redigerer» = skrivetilgang, amber
«Leser» = kun lese. **De ekte rollene** (Registrator/Bestiller/Utfører/Godkjenner) vises i
per-flyt-detaljen når raden ekspanderes (`:308`).

**Hvorfor det ikke er en paritetsfeil:** [feltarbeid-skillet](ordre-og-agent.md) sier at
mobil får feltarbeidet og web kontorarbeidet. **Å konfigurere en dokumentflyt er kontorarbeid.**
Testen for ekte paritetsfeil er *«kan samme handling gi ULIKT UTFALL på de to flatene»* — og
mobil har ingen handling som skriver. **Ulik form er greit; ulikt utfall er ikke.**

⚠️ **Ikke meld dette som funn på nytt.** Endres det slik at mobil får en mutasjon, er saken en
annen — da gjelder paritetsregelen igjen.

## PDF-utskrift og deling

**Én utskriftsmotor — serveren (`arkiv.rendr`).** Mobil bygger ingen PDF selv. `app/sjekkliste/[id].tsx` kaller `trpc.arkiv.rendr` med `{ dokumenter: [{ id, type: "sjekkliste" }], medOppgaver, medVedlegg }` (Bearer-auth som alle tRPC-kall) og får samme eksport-PDF som web (`apps/api/src/services/arkiv/render.ts`, arkivmalen i `packages/pdf/src/arkivmal/`). Den lokale veien (`byggSjekklisteHtml`, `TegningsCapture`, `PdfForhandsvisning`, `expo-print`-genereringen) ble slettet 2026-08-24 — se [dokumentgenerering-plan.md](dokumentgenerering-plan.md) § F2/Fase 3.

**Krever nett:** uten tilkobling sier knappen at PDF krever nett (`erPaaNettet`-sjekk før kallet) — ingen PDF offline. En PDF kan uansett ikke deles uten nett (Kenneth 2026-08-17).

**Flyt:** Share-ikon → `arkiv.rendr` → base64 skrives til en egen undermappe pr. render (`${cacheDirectory}pdf-<tid>/`, så forrige forhåndsvisning ikke overskrives mens den vises) → `EksportPdfForhandsvisning` (`src/components/EksportPdfForhandsvisning.tsx`, WebView i `ModalFlate`) → Del → `expo-sharing` → iOS delearket.

**Utskriftsvalg (PDF-1, 2026-11-12):** forhåndsvisningen har to brytere under headeren (`valg`-prop på `EksportPdfForhandsvisning`); endring rendrer forhåndsvisningen på nytt, og Del sender samme valg:
- **Ta med oppgaver** (`eksport.medOppgaver`, standard AV — `STANDARD_PDF_VALG` i `packages/shared/src/dokument/pdf-valg.ts`) — hver oppgave opprettet fra et felt i sjekklisten legges inn som egen del rett etter sjekklista.
- **Ta med vedlegg** (`eksport.medVedlegg`, standard AV) — PDF-vedlegg legges bakerst i PDF-en (pdf-lib, `leggVedleggBakerst` i `render.ts`); bilder vises som før; andre filer listes med filnavn under feltet.
- Uavhengig av valgene: under hvert felt eller hver repeater-rad med oppgaver står en henvisningslinje «Oppgaver: BEF-015 Tittel (status) · …» (`byggOppgaveHenvisning`, `packages/pdf/src/hjelpere.ts`). Oppgavene hentes kun fra samme prosjekt og filtreres på dokumenttilgang (`hentSjekklisteOppgaver`, `apps/api/src/services/arkiv/oppgave-henvisning.ts`).
- Oppgave-skjermen (`app/oppgave/[id].tsx`) har ingen valg — den rendrer én oppgave.

**Lokasjonsvelger (felles for sjekkliste og oppgave, ORDRE 19 2026-11-06):**
- Ett felt øverst i `sjekkliste/[id].tsx` og `oppgave/[id].tsx`: `LokasjonSeksjon` (`src/components/LokasjonSeksjon.tsx`) viser gjeldende lokasjon (tegning, byggeplass eller område), ellers `lokasjonVelger.velgLokasjonPlaceholder`
- Vises når `visLokasjon(template)` = `showLocation !== false` (paritet med web; gjelder nå også oppgave)
- **Forslag:** kun når `skalForeslaaLokasjon` (utkast uten tegning og uten `lokasjonOmfang`). `foreslaaLokasjon` (`src/lib/lokasjonForslag.ts`, delt med `OpprettDokumentModal`): GPS-treff mot georefererte tegninger (sist brukte blant treffene vinner) → sist brukte byggeplass/tegning. Forslaget vises forhåndsvalgt med kilde (`forslagGps`/`forslagSistBrukt`) og lagres FØRST ved «Bekreft» — aldri stille. Forslag uten tegning vises ikke: `onBekreftForslag` lagrer alltid en tegning (byggeplass følger tegningen). Byggeplass uten tegning settes i velgeren, se (20b) under. Både sjekkliste og oppgave har egen byggeplass-kolonne (`Task.byggeplassId`, ORDRE 28)
- Lagring: samme mutasjon som før — `sjekkliste.oppdater` (`drawingId` + `byggeplassId`) / `oppgave.oppdater` (`drawingId`); bekreftet forslag oppdaterer sist brukte (`settSistTegning`)
- Sjekkliste: trykk → fullskjerm tegningsvisning med posisjonsprikk; trykk på tegning setter/flytter prikk; «Bytt tegning» bruker `TegningVelgerListe` (gruppert pr. byggeplass, løse under «Kart»)
- Oppgave: tegning satt → punktmodalen som før; ingen lokasjon → tegningsvelger (`TegningVelgerListe`) som lagrer tegning, punktet settes etterpå
- Tester: `lokasjonForslag.test.ts` (forslag, vis-regel, utkast-regel)

**Opprett-modal:**
- Dokumentflyt-filtrering: kun entrepriser med flyt for valgt mal
- Auto-kobling: én flyt → auto-velg, flere → dropdown
- GPS-lokasjon sendes med ved opprettelse (byggeplassId + drawingId)
