# Timer — analyse: plan, vedtak og koden i dag

> **Status:** 🟡 analyse (Fabel, ingen kode endret), målt mot `origin/develop` @ `bba55895` 2026-12-06. Kenneths svar 2026-12-06 er ført inn (§ 0, «Kenneths svar») og i `vedtak-timer-web.md`.
> **Bestilt av:** Kenneth via orkestrator 2026-12-05, ordrett: «jeg trenger en analyse av timer -> Fabels plan -> Mine beslutninger -> koden i dag. Fabel må gå igjennom koden, sjekke den mot mine kommentarer og fabels plan -> meld fra om avvik og en kommentar om anbefaling. Vurderinger: -> skal koden stå -> bør koden planlegges om igjen fordi den bryter med mine vedtak -> bør koden tilpasses fabels plan fordi fabels plan er bedre»
> **Slik leses fila:** én tabell pr. område (§ 1–5). «Koden gjør» er lest i koden, ikke i docs. «Kenneth vedtok» er ordrett med kilde; «—» betyr at vedtak ikke er funnet. Er plan og vedtak i strid, gjelder vedtaket, og konflikten står i lista under tabellen.
> **Vurdering:** **(1) Står** = koden følger vedtaket og er god nok · **(2) Planlegges om** = koden bryter med Kenneths vedtak · **(3) Tilpasses planen** = planen er bedre enn koden og strider ikke mot noe vedtak.
> **Forkortelser** står øverst i hver seksjon. I § 0: `WP` = `apps/web/src/app/dashbord/timer/[id]/page.tsx`. Relay-filer (`relay/…`) ligger bare i hovedtreet.

## 0. Oppsummering

### Antall pr. vurdering

| Område | Rader | (1) Står | (2) Planlegges om | (3) Tilpasses planen |
|---|---|---|---|---|
| Dagskort | 13 | 8 | 5 | 0 |
| Prosjektkort / «Del opp» | 13 | 12 | 1 | 0 |
| Reise | 15 | 11 | 4 | 0 |
| Overtid | 13 | 11 | 1 | 1 |
| Tillegg / utlegg | 13 | 9 | 2 | 2 |
| Maskin / vare | 13 | 7 | 5 | 1 |
| Attestering og retur | 15 | 11 | 4 | 0 |
| Sending og låsing | 14 | 10 | 3 | 1 |
| Telefon og synk | 15 | 8 | 6 | 1 |
| GPS / tilstedeværelse | 15 | 10 | 2 | 3 |
| **Sum** | **139** | **97** | **33** | **9** |

To av tre målte temaer står. De 33 som må planlegges om, er av to slag: kode som er **bygget i strid** med et vedtak, og vedtak som **ikke er bygget ennå** (koden gjør det gamle). Begge står som (2), og raden sier hvilket det er.

### Kenneths svar 2026-12-06

| Punkt | Kenneth, ordrett | Følge |
|---|---|---|
| Vare uten timerad | «2. nei» | «Ingen timerad» for vare utgår. Vedtak: Dagskort-modus pkt 2. Rad i § 1 og § 3: (2). Ordre w5. |
| Reisen ved «Del opp» | «3. fordeles etter tid» | Koden fordeler allerede etter tid (`delForReise`). Vedtak: § Del opp pkt 1–2 rettet. Rad i § 1: (1). Ordre w1. |
| Nr. 1 beskrivelse | «krev beskrivelse» | Vedtaket står. Ordre w5. |
| Nr. 2 hele dagen | «dette er ok. prosjektlederen er i samme firma som arbeidstaker og attestering av arbeideresn timer må sess i sin helhet.» | Ikke et avvik. Firma-grensen er målt og holder. Vedtak: § Dagsvisningen pkt 8. Rad i § 5: (1). |
| Nr. 3 sendt dag | «sperr sendt dag på mobil -> kan gjenåpne dersom timene ikke allerede er attestert -> samme på web.» | Web og server gjør dette alt. `syncBatch` mangler sperren. Vedtak: § Sendt dag er låst. Ordre o13. |
| Nr. 5 attestering pr. dag | «vi må attestere pr dag» med rekkefølge prosjektleder → lønnsansvarlig | Spec: `timer-attestering-pr-dag-spec.md`. |

### De 5 viktigste avvikene

| # | Avvik | Kenneth vedtok | Koden gjør | Konsekvens for brukeren | Slag |
|---|---|---|---|---|---|
| 1 | Beskrivelse kreves ikke i dagskort-modus på web og server | «web skal kreve på både i prosjektkort og dagskort modus» (`vedtak-timer-web.md:244`, 2026-12-04) | Sperren ved sending gjelder bare prosjektkort-modus (`apps/api/src/routes/timer/dagsseddel.ts:3110`); web viser kravet bare der (`WP:5536-5537`) | En dag i dagskort-modus kan sendes fra PC uten «Hva gjorde du?», mens telefonen krever det. Attestanten får dager uten beskrivelse | Bygget i strid |
| 2 | Prosjektleder ser rader fra andre prosjekter på samme dagsseddel i attesteringen | Prosjektisolering er ufravikelig (CLAUDE.md § Ufravikelige regler); helhetsplanen: «Lukkes i **L4-C**» (`timer-gps-helhetsplan.md:381-382`) | Dagsseddelen velges når én rad er på lederens prosjekt (`dagsseddel.ts:10255`), men alle radene tas med (`:10268-10269`, filtrerer bare «erstattet») | Tid og prosjekt for en arbeider vises for prosjektleder på et annet prosjekt **i samme firma** | **Besvart 2026-12-06: ikke et avvik** (se over) |
| 3 | Synk fra telefonen håndhever ikke det web håndhever | Maskintimer og tillegg knyttes til timerad (`vedtak-timer-web.md:159-161`, `:185`) | `syncBatch` sjekker ikke tilleggskrav eller maskin–timerad-kobling, godtar sendt→sendt med innholdsskriving (`dagsseddel.ts:14611-14627`), og nuller byggeplass utenfor prosjektet med bare `console.warn` (`:14520-14540`) | Telefonen kan levere linjer web ville avvist, og skrive på en sendt dag. Lønn og attestant får ulikt grunnlag etter hvor linja ble ført; arbeideren får ingen beskjed om nullet byggeplass | Bygget i strid |
| 4 | Lørdag, søndag og helligdag måles mot hverdagsnormen | «b79 ja» — norm 0 lørdag, søndag og helligdag (`web-timeforing/8-besvart-arkiv-2.md:205`, B79) | Dagsnormen hentes uten ukedag (`apps/api/src/services/timer/arbeidstid.ts:123-126`); kodekommentaren sier «Helg/helligdag leses ikke her (H1a)» (`dagsseddel.ts:3367-3368`) | Lørdagstimer opp til dagsnormen blir normaltid, ikke overtid. Arbeideren får feil lønn | Ikke bygget. Bestilt 2026-12-06 (Kenneth «Ja, bestill H1a»; ordre w1) |
| 5 | Attestering pr. kort og rad, ikke pr. dag | «Vi skal attestere en dag, ikke kort for kort. vi kan ikke redigere et kort uten at vi risikerer å måtte røre et attestert kort» (`BACKLOG.md:45-47`, B118) | Web, API og telefon attesterer pr. kort eller linje (§ 4, første tabell) | En delvis attestert dag har stengte kort. Arbeideren kan ikke rette resten uten retur | Bygget før vedtaket. Vedtatt 2026-12-06 («Som anbefalt»): pr. dag + firmainnstilling ett/to trinn, `timer-attestering-pr-dag-spec.md`; ordre o13 |

**Neste i rekken** (detaljer i områdetabellene):
- Telefonen lagrer reise under terskel som vanlig arbeidstid uten reisemerke (§ 2). Attestanten ser ikke at timene var reise.
- Telefonen har fortsatt fra–til, mengde og eget underprosjekt på maskin (§ 3). Det bryter vedtaket om maskin og underprosjekt.
- Egne timer vises i attesteringen (§ 4), i strid med B36.
- GPS-dagen henter aktiviteter uten firmafilter og foreslår ikke som web (§ 5).

### Plan og vedtak som Kenneth måtte avklare (besvart 2026-12-06)

1. **Vare uten timerad** — besvart «2. nei». Grunnregelen «Varer, utlegg, tillegg som registreres og maskintimer, disse må knyttes til menneskets timer» (`vedtak-timer-web.md:159`) står mot runde 12, der Kenneth sa ja til «Ingen timerad» for vare. Det er merget på web (`timer.md:1268`).
2. **Reisen ved «Del opp»** — besvart «3. fordeles etter tid». Del opp pkt 1 («Utlegg og reise flyttes for hånd etterpå», `vedtak-timer-web.md:289-291`) står mot pkt 2 (reisen følger kort B, `:293-294`). Planen sier i tillegg «fordel etter tid» (`web-timeforing/4-21-en-variant-oppdeling.md:82-86`, `4-16-del-opp.md:471-480`). Koden flytter returreisen til B.

### Plan i strid med vedtak (vedtaket gjelder, planen bør rettes)

- `timer-gps-lag3-4-spec.md:549`: K12(a) «reise er regel, ikke valg». Vedtaket sier at GPS-reisen kan fjernes (`vedtak-timer-web.md:263`).
- `timer-gps-lag3-4-spec.md:579`: pause 0–120. Vedtaket sier ingen øvre grense (`vedtak-timer-web.md:282-283`).
- `timer-pause-en-kilde-spec.md` PK7/PK9: ingen pause i Rediger. Vedtaket sier «Pause kan fortsatt endres» (`vedtak-timer-web.md:266-268`).
- `web-timeforing/4-3-attestantens-egne-timer-b15.md:19-25`: egne sedler skal vises. Det strider mot B36.
- `web-timeforing/4-6-attestering-firmaniva.md:51-53`: krever deltakerfilter. Det strider mot S1 A (`9-rekkefolge.md:216`).
- `web-timeforing/4-11-reisen-i-jobbens-kort-w12.md` del A pkt 2 og `4-7-reise-horer-til-prosjektet.md:56-58` pkt 6: begge strider mot senere vedtak om reise. Koden følger vedtakene.
- `web-timeforing/4-16-del-opp.md:176-177`: «kort B under kort A». Det strider mot runde 22 steg 7.

### Vedtatt, men verken planlagt eller bygget

- Byggeplass er påkrevd på timeraden (`vedtak-timer-web.md:172`).
- Fravær kan føres i dagskortet på telefonen (S8).
- ~~Attestering pr. dag (B118).~~ Spec og vedtak 2026-12-06 (`timer-attestering-pr-dag-spec.md`, `vedtak-timer-web.md` § Attestering pr. dag); ordre o13.
- Serveren skal håndheve krav og lås ved synk.
- Pull-nettet skal beskytte linjer lagt til under synk, også maskin (`FUNKSJONSENDRINGER.md:42`).
- Prod-firmaets overtidsarter uten `overtidsnivaa` skal rettes (`vedtak-timer-web.md:304-305`).
- Kommentar skal kreves ved kostnad utenom prosjekt (runde 16 steg 7).

### Kodet uten plan og vedtak (synlig for brukeren)

- Pausefeltet i «Ny dagsseddel» tar imot et tall som serveren overskriver.
- «Tvungen kommentar» i tilleggskatalogen kan hukes av, men virker ikke.
- Reisevinduet forkaster rettede tider ved bytte av retning eller prosjekt. Sperrene i reisevinduet har heller ikke Kenneths ord (`vedtak-timer-web.md:89`, `:96`).
- Telefonen skjuler «+ Reise» ved 0 eller flere reise-lønnsarter.
- Telefonen lar attestanten attestere enkeltlinjer.
- Telefonen foreslår «sist brukt på prosjektet» som aktivitet.

### Statusmarkører i docs som er utdatert (rettes av eieren, ikke her)

- `vedtak-timer-web.md` (orkestrator):
  - runde 12 (`:163-166`)
  - Reisevinduet pkt 26, 32 og 33
  - Dagskort pkt 8 og 9
  - overtid står som 🟡, men er bygget
  - Del opp står som «ikke målt», men er målt her
- `timer.md:613`: sist brukte maskiner står som «ikke merget».
- `web-timeforing/4-18-slettede-korrigerte-linjer.md`: står som «ikke bygget».
- `mobil-timer-status.md` (Fabel):
  - Målt før `7622293e`, så flere 🔴 er utdatert.
  - S7 står åpen, men er besvart (`vedtak-timer-web.md:263`).

### Anbefaling

1. **Rett nå, bygget i strid:**
   - nr. 1, beskrivelse i dagskort-modus (liten endring, `dagsseddel.ts:3110` + web)
   - nr. 3, kravene i `syncBatch`
   - telefonens maskinvindu og reise under terskel

   Dette er vedtatt, og ingen ny beslutning trengs.
2. ~~Isolasjon først~~ — besvart 2026-12-06: hele dagen innen firmaet er riktig (nr. 2).
3. ~~**Kenneth avgjør:** om H1a-migreringen (nr. 4) skal bestilles nå.~~ Besvart 2026-12-06: «Ja, bestill H1a» (w1). Attestering pr. dag (nr. 5) er vedtatt 2026-12-06 og bestilt (o13). De to uklare vedtakene er besvart.
4. **Ingen kode skal tilpasses planen der planen er utdatert.** Planlinjene i strid med vedtak rettes i planen. De ni (3)-radene er forbedringer som kan vente bak (1)–(3).


## 1. Dagskort · Prosjektkort / «Del opp»

Målt i `SiteDoc-fabel` @ `bba55895` (= origin/develop). Relay fra hovedtreet. Kun lesing.

### Dagskort

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Vare knyttes til timerad | `vedtak-timer-web.md:163` «Varer knyttes til en timerad» | «ja» på «Skal «Legg til vare» alltid vise timerad-velgeren, med «Ingen timerad», forvalgt første arbeidsrad?» (`timer.md:1268`, runde 12) **Kenneth 2026-12-06:** «2. nei» på om «Ingen timerad» for vare skal finnes (`vedtak-timer-web.md` Dagskort-modus pkt 2). | Dagskortets varevindu tillater «Ingen timerad» og sender uten `krevTimerad` (`apps/web/src/components/timer/KortVareforbrukModal.tsx:36-38`, `:128-130`); serveren sjekker bare når flagget er satt (`apps/api/src/routes/vareforbruk.ts:661-665`) | Valget «Ingen timerad» strider mot vedtaket 2026-12-06 | (2) Planlegges om | Fjern «Ingen timerad» for vare og send alltid `krevTimerad` (ordre w5). |
| Tillegg/utlegg: timerad valgfri | `vedtak-timer-web.md:165` pkt 3 | «diett og tillegg trenger i utgangspunktet ikke en timerad…» (`vedtak-timer-web.md:165`) | `TimeradVelger.tsx:36-69`: «Ingen timerad» forvalgt; tillegg av typen prosjekt_og_timerad får siste timerad forvalgt | Ingen | (1) Står | Ingen endring. |
| Byggeplass på timeraden | `vedtak-timer-web.md:172-175` pkt 6 (🔴 «Byggeplass er ikke påkrevd noe sted») | «timeradene til mennesket må også være knyttet til prosjekt og byggeplass» (`vedtak-timer-web.md:172`, 2026-11-27) | Rad-vinduet har valget «ingen valgt» (`apps/web/src/components/timer/RadByggeplassFelt.tsx:75`); null lagres | Rader uten byggeplass kan sendes; attestant/lønn mangler byggeplass | (2) Planlegges om | Bestill håndhevet byggeplass (arvet fra sedel teller) på web, server og `syncBatch`. |
| Overtid deles automatisk | `vedtak-timer-web.md:179-181` pkt 8, status «🟡 … ikke merget» | «A, del automatisk»; «1 del altid, men la arbeideren bytte overtid til normert timelønn» (`vedtak-timer-web.md:180`) | Web: `autoOvertid` ved tidsendring (`apps/web/src/app/dashbord/timer/[id]/page.tsx:6152-6168`), begge moduser. Telefon: kun dagskort (`apps/mobile/src/components/timer-detalj/TimerSeksjon.tsx:568-571`) | Koden er bygget; statusen i vedtaksfila er utdatert | (1) Står | Oppdater status 🟡 → ✅ med kode-referanse. |
| Ny rad = eget kort (W-B116) | `mobil-timeforing-plan.md:581` ✅ `9d7b85ba` | «nei -> ikke slå sammen rader i dagskortmodus» (`relay/inbox-kontrollor.md:9656`) | `dagskortEgetKort` (`apps/web/src/app/dashbord/timer/[id]/page.tsx:5486-5491`) | Ingen | (1) Står | Ingen endring. |
| Beskrivelse kreves på timeraden | `vedtak-timer-web.md:242-246`; `4-9-beskrivelsen-i-kortet.md` pkt 1–8 | «web skal kreve på både i prosjektkort og dagskort modus» (`vedtak-timer-web.md:244`, 2026-12-04) | `beskrivelsePakrevd = !!kortModus && …` (`page.tsx:5536-5537`); sende-sperren bare når `lesTimerModus(...) === "prosjektkort"` (`apps/api/src/routes/timer/dagsseddel.ts:3110`) | Dagskort sendes uten beskrivelse; attestanten ser ikke hva som ble gjort | (2) Planlegges om | Fjern modus-vilkåret på web (`page.tsx:5536`) og server (`dagsseddel.ts:3110`), verifiser i testpanel. Kenneth 2026-12-06: «-> krev beskrivelse». Ordre w5. |
| Arbeidstid i dag: Fra/Til låst | `vedtak-timer-web.md:265-268` | «Fra til klokkeslett bør ikke være redigerbare», valg «a» (`vedtak-timer-web.md:268`) | Ny dagsseddel viser Fra/Til som tekst (`apps/web/src/app/dashbord/timer/ny/page.tsx:315-330`); Rediger header likeså (`page.tsx:8877`, R33-K) | Ingen | (1) Står | Ingen endring. |
| Pause i Arbeidstid i dag | `vedtak-timer-web.md:266` «Pause kan fortsatt endres»; `timer-pause-en-kilde-spec.md` PK7 (pausefelt fjernes fra Rediger), PK9 (første rads pause fra normen) | «Ja, pause kan fortsatt redigeres» (`vedtak-timer-web.md:268`) | Ny dagsseddel: redigerbart tallfelt (`ny/page.tsx:334-345`) sendes (`:215`), men serveren setter radens pause fra normen (`dagsseddel.ts:4825-4897`) og overskriver hodet med Σ rad (`synkroniserHodePause`, `:2811`). Rediger header har ikke pausefelt (`page.tsx` ~:8956) | Arbeiderens pause i Ny dagsseddel har ingen virkning; feil pause gir feil timer | (2) Planlegges om | Avklar med Kenneth: enten skriv feltets verdi til første rad, eller fjern feltet og vis normen som tekst. |
| Bekreft dag: Fra/Til (telefon) | `vedtak-timer-web.md:273-279` | «arbeider skal alltid kunne selv bestemme fra til, vi foreslår bare» (`vedtak-timer-web.md:274`) | `foreslaaTilFraNorm` via `tilFraAntall` (`apps/mobile/src/utils/fraTilRetting.ts`); `erTomtForslag` respekterer `harFraTilRetting` (`apps/mobile/src/utils/bekreftDag.ts:389-401`) | Ingen; merget `7622293e`, ikke OTA | (1) Står | Ta med i neste OTA. |
| Bekreft dag: «Fortsett senere» og pause | `vedtak-timer-web.md:281-285` pkt 2 og 4 | «jeg skal ikke ha noe mellomlagre og fortsette senere»; «Ja, tallfelt som web» (`vedtak-timer-web.md:282`, `:285`) | Knappen er borte, «Ikke nå» → `skrivUtkastNaa` (`apps/mobile/app/timer/bekreft-dag.tsx:1330-1332`); pause tallfelt `number-pad` (`:2609-2612`) | Ingen; ikke OTA | (1) Står | Ta med i neste OTA. |
| Fravær i Bekreft dag/dagskort (telefon) | `mobil-timeforing-plan.md` § 2.8 MD6 (fravær lesing 🔴); `vedtak-timer-web.md:175` | «Fravær kan føres i Bekreft dag i begge moduser, og dagskortet bør da få det samme.» (`relay/inbox-fabel.md:3676`, S8) | Fraværsgruppa i dagskortet er kun lesing, «oppretting kommer senere» (`apps/mobile/app/timer/[id].tsx:1320-1332`) | Arbeideren må føre fravær på web | (2) Planlegges om | Bestill fravær-oppretting i telefonens dagskort etter webens regel. |
| Dagen som ikke kan avsluttes | `vedtak-timer-web.md:307-311` | «1, b og a for dagen som ikke kan avsluttes» (`vedtak-timer-web.md:310`) | `sendtGrenHandlinger`: Vent på retur / Avslutt dag uten timer (`apps/mobile/src/utils/sendtDag.ts:92-96`) | Ingen | (1) Står | Ingen endring. |
| Slettet og korrigert | `web-timeforing/4-18-slettede-korrigerte-linjer.md:5` «🟡 Vedtatt … ikke bygget» | «s1 nei -> … skal være egen visning», «B76: ja», «B78: ja» (`vedtak-timer-web.md:316-325`) | `apps/api/src/services/timer/slettetKorrigert.ts`; `dagsseddel.ts:10625` `slettetOgKorrigert` (`egne`); sidene `attestering/slettet-korrigert/page.tsx` og `timer/mine/slettet-korrigert/page.tsx` | Planstatus utdatert (koden finnes) | (1) Står | Oppdater status i 4-18 til merget `8f7f863f`/`24a3ed32`. |

### Prosjektkort / «Del opp»

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Hva Del opp fordeler (tillegg, utlegg, vare) | `4-21-en-variant-oppdeling.md:82-86` pkt 2: vare forholdsmessig, tillegg/utlegg til delen med flest timer; `4-16-del-opp.md:471-480` Del I likeså | «dette er ok, ingen endring» på «Del opp deler bare tid og maskin. Utlegg og reise flyttes for hånd etterpå» (`vedtak-timer-web.md:291`, 2026-12-02); «Alle linjer (vare, tillegg, maskin, utlegg) blir i kort A» (`timer.md:920-935`, runde 23 funn 10) | Tillegg/utlegg/vare blir i A (`dagsseddel.ts:11270-11274`, `:11306-11309`); B-rader kobles om til A-rad (~`:11514-11524`) | Plan 4.21/4.16 i strid med nyere vedtak; kommentarer `packages/shared/src/utils/delOpp.ts:14-15` og `DelOppVindu.tsx` ~:50-53 sier fortsatt «følger tiden» | (1) Står | Rett 4.21 pkt 2, 4.16 Del I og de to kode-kommentarene til vedtaket. |
| Reise ved Del opp | `4-21-en-variant-oppdeling.md:82-86` «reise ut → A, retur → B» | **Kenneth 2026-12-06:** «3. fordeles etter tid» (`vedtak-timer-web.md` § Del opp pkt 1, rettet). Erstatter «Utlegg og reise flyttes for hånd etterpå». | Utreisen går til første del og hjemreisen til siste (`delForReise`, `packages/shared/src/utils/delOppTimerad.ts:114-123`), brukt av `fordelVedDelJobb` (`delOpp.ts:169`) og `delJobb` (`dagsseddel.ts:11306-11309`) | Ingen — koden fordeler etter tid | (1) Står | Behold. Ordre w1 trenger ikke endre fordelingen, bare vise den. |
| Maskin deles | `timer.md:920-935` (runde 24 steg 1) | «maskintimer splittes slik at Kort A maks har like mange maskintimer som arbeidstimer» (`timer.md:920-935`) | `maskinDeling`-input (`dagsseddel.ts:11201-11213`), `foreslaMaskinDeling`, sperre `delBrudd` | Ingen | (1) Står | Ingen endring. |
| Utlegg hører til én del | `vedtak-timer-web.md:182-184` pkt 9, «❓ Ikke målt» | «ja en del» (`vedtak-timer-web.md:183`) | Utlegg blir hele i A og kobles til A-rad (~`dagsseddel.ts:11514-11524`) | Ingen; vedtaksstatus ❓ er utdatert | (1) Står | Sett pkt 9 til ✅ med kode-referanse. |
| Prosjekt/byggeplass/underprosjekt per kort | `4-21-en-variant-oppdeling.md` pkt 3 | «del opp en timerad, må ha mulighet å tillegne underprosjekt på hver av valgene» (`relay/inbox-kontrollor.md:8387`) | `externalCostObjectIdB` i `delJobb`-input (`dagsseddel.ts:11201-11213`); prosjekt/byggeplass byttes per kort via `StedVelger.tsx` (`flyttJob`) | Ingen | (1) Står | Ingen endring. |
| Én oppdelingsvariant overalt | `4-21-en-variant-oppdeling.md:12-16`, pkt 6 | «Jeg liker denne splitt varianten. Jeg ønsker den i alle splitt vinduer» (`relay/inbox-fabel.md:3379`) | `DelOppVindu`/`DelOppKnapp` i prosjektkort (`page.tsx:3073`, `:3086`) og `DagskortParKort` (`:4977`, `:5184`, `:5198`) | Runde 29 steg 1 meldte «gammel visning "split"» — ikke målt om den er borte | (1) Står | Bekreft i testpanel at ingen vei åpner den gamle splitten. |
| Kortpar-oppsett på smal skjerm | `4-16-del-opp.md:176-177` «kort B under kort A»; `4-21-en-variant-oppdeling.md:92-104` «ruller paret vannrett» | «bredden må settes dynamisk til skjerm med scrollvinduer» (`relay/testrunder/runde-22-del-opp-kortene-ab.json`, steg 7) | `overflow-x-auto`, «B brytes aldri under A» (`apps/web/src/components/timer/del-opp/DelOppKortPar.tsx:87`, `:106`) | 4.16 utdatert | (1) Står | Rett 4.16:176-177 til vannrett rulling. |
| Flytt del av linje til kort B | `4-16-del-opp.md` «Det som gjelder» | «1 ja, men jeg ønsker å kunne flytte y "enh"->kort B» (`relay/inbox-kontrollor.md:9293`) | `flyttLinjeTilKort` med `delMengde` (`dagsseddel.ts:11602`), `fordelDeltLinje` (`:11628`) | Ingen | (1) Står | Ingen endring. |
| Angre del opp | `4-16-del-opp.md:459-471` Del H | «ja, angre del opp» (`4-16-del-opp.md:459-471`) | `angreDelJobb` (`dagsseddel.ts:11694`), `AngreDelOpp.tsx` | Ingen | (1) Står | Ingen endring. |
| Attestanten kan Del opp | `vedtak-timer-web.md:296-298` pkt 3 | «dersom attestanten ikke kan bruke del opp -> da må vi se på den på nytt.» (`vedtak-timer-web.md:297`) | `krevDelJobbTilgang`: eier på redigerbar status, ellers attesteringsrett på sendt sedel, ikke egen (`dagsseddel.ts:1086-1110`) | Ingen | (1) Står | Ingen endring. |
| Beskrivelse følger til kort B | `vedtak-timer-web.md:248` (arv i samme kombinasjon) | «dersom vi er i samme underprosjekt -> første beskrivelse er førende» (`vedtak-timer-web.md:249`) | Beskrivelsen kopieres til B-raden (~`dagsseddel.ts:11453`) | Ingen | (1) Står | Ingen endring. |
| Pause ved Del opp | `timer-pause-en-kilde-spec.md` (radens `pauseMin` er kilden) | «Pausen er 30 minutter og starter 4 timer etter arbeidsstart» (`vedtak-timer-web.md:285`) | `fordelPauseVedSplitt` med `hentPauseVinduForSedel` i `delJobb` (`dagsseddel.ts:11199`-) | Ingen | (1) Står | Ingen endring. |
| Del opp på telefonen (M5) | `mobil-timeforing-plan.md` § 3.4 (`:373-395`), § 9.6 🔴; `4-21-en-variant-oppdeling.md:8` Telefon 🔴 | «Del opp (M5): ok» (`vedtak-timer-web.md:261`); «så slipper brukere å lære ny måte i ulike vinduer» (`4-21-en-variant-oppdeling.md:12-16`) | Telefonen har fortsatt ✂ `SplittRadModal`; serveren beholder `splittRad` (`dagsseddel.ts:12709`) og `splittRadEier` (`:13016`) | Ulik oppdeling på web og telefon; underprosjekt-deling på jobbnivå mangler på telefon | (2) Planlegges om | Bestill M5 med samme `delJobb` og regler som web. |

### Lister

#### 1. Plan i strid med vedtak
- `web-timeforing/4-21-en-variant-oppdeling.md:82-86` (pkt 2) og `web-timeforing/4-16-del-opp.md:471-480` (Del I: tillegg/utlegg/vare/reise følger tiden) mot `vedtak-timer-web.md:289-291` (Del opp pkt 1) og `timer.md:920-935` (runde 23 funn 10: alt blir i A).
- `web-timeforing/4-16-del-opp.md:176-177` («kort B under kort A») mot `relay/testrunder/runde-22-del-opp-kortene-ab.json` steg 7 (dynamisk bredde med rulling).
- `timer-pause-en-kilde-spec.md` PK7/PK9 (ingen pause i Rediger, første rads pause fra normen) mot `vedtak-timer-web.md:266-268` («Pause kan fortsatt endres»).
- ~~`vedtak-timer-web.md:163` mot `timer.md:1268` (runde 12)~~ — besvart 2026-12-06 «2. nei»; vedtaket gjelder.
- `vedtak-timer-web.md:289-291` (pkt 1: reise for hånd) mot `vedtak-timer-web.md:293-294` (pkt 2: reisen følger kort B) — innbyrdes uklart.

#### 2. Vedtatt, men ikke i planen
- Byggeplass påkrevd på timeraden (`vedtak-timer-web.md:172`, 2026-11-27): ingen leveranse planlagt, står 🔴.
- Fravær føres i telefonens Bekreft dag og dagskort (`relay/inbox-fabel.md:3676`, S8): mobilplanen har bare MD6 «lesing».
- Beskrivelse kreves også i dagskort på web (`vedtak-timer-web.md:244`, 2026-12-04): ikke målt at 4-9 eller en leveranse bærer det; står 🔴 i vedtaksfila.

#### 3. Kodet uten plan og vedtak
- Pausefeltet i «Ny dagsseddel» (`apps/web/src/app/dashbord/timer/ny/page.tsx:334-345`) tar imot et tall som serveren overskriver (`dagsseddel.ts:4825-4897`, `:2811`). Brukeren ser et felt som ikke virker.
- ~~Automatisk flytting av returreise til kort B~~ — besvart 2026-12-06 «3. fordeles etter tid»; koden følger vedtaket.

### De 2 viktigste avvikene

1. **Beskrivelse kreves ikke i dagskort-modus på web og server** (`page.tsx:5536-5537`, `dagsseddel.ts:3110`), mot Kenneth 2026-12-04 «web skal kreve på både i prosjektkort og dagskort modus». Konsekvens: dager kan sendes og attesteres uten at attestanten ser hva som ble gjort.
2. ~~**«Del opp» flytter returreisen automatisk til kort B**~~ (besvart 2026-12-06: «fordeles etter tid», som koden gjør) (`dagsseddel.ts:11306-11309`, `:11585-11588`), mot vedtaket «Utlegg og reise flyttes for hånd etterpå». Plan 4.21/4.16 beskriver i tillegg en tredje fordeling (etter tid). Konsekvens: reisen havner på et annet prosjekt/underprosjekt uten at arbeideren eller attestanten har valgt det, og plan, vedtak og kode sier tre ulike ting.


## 2. Reise · Overtid

Målt i `SiteDoc-fabel` @ `bba55895` (= origin/develop 2026-12-05). Forkortelser: `VT` = `docs/claude/vedtak-timer-web.md`, `RK` = `apps/web/src/app/dashbord/timer/[id]/ReiseKort.tsx`, `RM` = `packages/shared/src/utils/reiseManuell.ts`, `DS` = `apps/api/src/routes/timer/dagsseddel.ts`, `WP` = `apps/web/src/app/dashbord/timer/[id]/page.tsx`, `MRK` = `apps/mobile/src/components/timer-detalj/ReiseKort.tsx`.

Generelt funn: flere punkter i `VT` står som 🟡 «ikke merget» selv om koden ligger på develop (Reisevinduet pkt 26, 32, 33; Dagskort-modus pkt 8). Statusen i vedtaksfila er utdatert, ikke koden.

### Reise

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Reise er reise uansett lønnsart | `docs/claude/web-timeforing/4-7-reise-horer-til-prosjektet.md:19` (FA16: reise = rad merket `erReise`) | «jeg har bedt om at reise må registreres som reise, uavhengig av hva firmaet velger som lønnsart» · «ja, reise på mobil kun via «+ Reise»» (`relay/inbox-kontrollor.md:7673`) | `DS:7224-7227` `erReise = input.erReise ?? input.reiseKilde != null`; lønnsarten avgjør ikke. Overgangsgren for gamle mobilbygg: `apps/api/src/routes/timer/reise-sporbarhet.ts:74` `utledErReise` | Ingen (overgangsgrenen gjetter fortsatt fra lønnsart for gamle app-bygg) | (1) Står | Fjern `utledErReise`-grenen når alle telefoner har fått OTA. |
| Reise under terskel (web) | `web-timeforing/9-rekkefolge.md:60` (B55) | «Reise under terskel registreres ikke som reise. kun reise over terskel … men vi anbefaler å føre reisen som arbeidstid» (`VT:111`); «b55. reise regnes innenfor arbeidstiden når reisen er under firmaets terskel» (`web-timeforing/9-rekkefolge.md:60`) | `RK:682` `underTerskel`; Lagre byttes mot «Før som reisetid likevel» `RK:1974-1985`; ingen ny rad får `arbeidReiseRetning` | Ingen | (1) Står | Behold; vakttest finnes («O18»). |
| Reise under terskel (telefon) | `docs/claude/mobil-timeforing-plan.md:771` (Lønnsart under terskel: «Mangler») | Samme som over + «web nå, mobil egen runde» (`VT:111`); grunnregel 5 «Der web har en regel, bruker telefonen webens kode» (`VT:27`) | `apps/mobile/src/components/timer-detalj/reiseKortManuell.ts:76-90` lagrer klassifiseringen: under terskel = `erReise false` på firmaets standardart; telefonen har ingen `arbeidReiseRetning` (`apps/mobile/src/components/timer-detalj/SplittRadModal.tsx:741`) | Telefonen lagrer reisen som vanlig arbeidsrad uten reisemerke; attestanten ser ikke at det var en reise | (2) Planlegges om | Bygg webens under-terskel-tilstand på telefonen («Før som reisetid likevel», ingen arbeidstid-reise). |
| Km-terskel og avhuking | `mobil-timeforing-plan.md:771` | «Dersom firma har km->benytt avhuking og kommentar reise mer enn x km», «A ja» (`VT:77`) | `RK:669-673` `avhuket = kmAvhuket ?? tabellOverKm`; ukjent avstand gir under terskel (`packages/shared/src/utils/reise.ts:210-214`). Telefonen viser avhukingen bare uten oppmøtested (`MRK:350-371`) | Telefon med oppmøtested men uten matrisecelle i km-firma: ingen avhuking | (1) Står | Behold web; ta telefonen med i runden over. |
| Avstandsbånd → reise-lønnsart | `docs/claude/timer.md:238` (reisetid ≠ godtgjørelse) | «GRENSEPUNKTER, ikke intervaller (Kenneth-vedtak)» (kodekommentar `reise.ts:227`; vedtaket står ikke ordrett i docs — ikke målt) | `RM:146-150` `løsReiseLonnsartId(avstandM, grensepunkter, resolver)` brukes av web og telefon (`apps/mobile/src/components/timer-detalj/useManuellReise.ts:216`) | Ingen målt | (1) Står | Før Kenneths ord om grensepunkter inn i `VT`. |
| Telefonen: tid, manglende kjøretid, midnatt | `mobil-timeforing-plan.md:770` («Med oppmøtested: bare resultat … Ingen midnattsdeling») | «vi har ikke grunnlag å beregne kjøring -> da blokerer koden helt registrering -> slik kan det ikke være» (`VT:92`); «kjøretider må kunne redigeres» (`VT:62`); «Mobil sperrer til egen runde» (`VT:120`) | `useManuellReise.ts:216-224` sender verken `tillatUtenKjoretid` eller `tillatDeling` → `RM:715` sperre `manglerKjoretid`, `RM:738` sperre `utenforDognet`; Start/Slutt bare redigerbare uten oppmøtested (`MRK:337`) | Arbeideren på telefon blokkeres når firmaets kjøretid mangler, og kan ikke rette tiden | (2) Planlegges om | Send webens flagg fra telefonen (`tillatUtenKjoretid`, tidsfelt), midnatt etterpå. |
| Midnatt, kantflytt, Start/Slutt i jobben (web) | `web-timeforing/9-rekkefolge.md:66` | «programmet må bare finne en måte å registrere det på», «ja, 24:00» (`VT:121`); «ja, flytt slutt til start + kjøretid» (`VT:133`); «ja -> jeg tror det er lurt» (`VT:139`) | `DS:7469` `tilfoyDeltReise`; `DS:4583` `planleggKantFlytt`; `RM:513` `sluttEtterStartIJobb`, `RM:566` `startEtterSluttIJobb` | Ingen i koden; `VT` pkt 26 står som 🟡 ikke merget | (1) Står | Rett statusen i `VT` pkt 26. |
| Reisen i jobbens kort | `4-11-reisen-i-jobbens-kort-w12.md` del A pkt 2: «Kort-id som klienten sender på en reiserad, leses ikke» | «jeg står i et prosjektkort og åpner en +reise -> jeg skal da arve prosjektets prosjektnummer og byggeplass» (`VT:59`); R33-T «ført i kortet = står i kortet» (`apps/api/src/routes/timer/r33t-reise-kort-sync.integration.test.ts:10`) | `DS:7408` reise med `reiseIKort` beholder kortets id; telefon `apps/mobile/src/utils/kortIdNormalisering.ts:18-20` (R33-T); ellers `velgReiseKort` (`apps/api/src/services/timer/kortId.ts:321-352`) | Plan-teksten (del A pkt 2) er motsagt av vedtaket; koden følger vedtaket | (1) Står | Rett § 4.11 del A pkt 2 i planen. |
| Prosjekt-forslag og bytte på web (B33, pkt 32) | `4-11-…w12.md:5-6` (B33 A) | «4.ii. Ja, men hvis forslaget er feil, la arbeider overstyre» (`VT:152`); «4i.ja, kanskje han førte mot feil prosjekt» (`VT:149`) | `packages/shared/src/utils/reiseKort.ts:117-121` `b33Prosjekt`; `RK:1163` når vinduet ikke er åpnet fra en jobb; `RK:1212` `prosjektKanByttes`. Godkjent av Kenneth i `relay/testrunder/runde-13-overtid-modal.json` steg 8–9 | Ingen i koden; `VT` pkt 32/33 står som 🟡 | (1) Står | Rett statusen i `VT` pkt 32–33. |
| Prosjekt for reise på telefonen | `4-7-…prosjektet.md:23` (FA20: «flest arbeidstimer»), `4-11-…w12.md` w12m ⏸ | «4.ii. Ja, men hvis forslaget er feil, la arbeider overstyre» + «Telefonens forvalg (flest arbeidstimer) rettes i egen runde» (`VT:152-153`) | `apps/mobile/src/components/timer-detalj/prosjektkort/DagSeksjon.tsx:80-96` velger prosjektet med flest arbeidstimer; `MRK` har ingen prosjektvelger (`projectId` er prop, `MRK:178`) | Returen kan havne på feil prosjekt, og arbeideren kan ikke overstyre | (2) Planlegges om | Bruk `b33Prosjekt` og gi telefonen prosjektnedtrekk i reisevinduet. |
| Reise uten prosjekt / «+ Reise» i dagskort-modus | `mobil-timeforing-plan.md:225` (MD3), `:229` (MD7), leveranse D1 `:590` | «reise kan starte dersom man skal på kurs eller møte. Da er ikke prosjekt opprettet … Vi skal foreslå, la bruker fylle ut og bestemme ved lagring» (`VT:168`) | Web: `RK:225`, `RK:1231` «Uten prosjekt»; server `DS:7231`. Telefon: «+ Reise» bare i `DagSeksjon` (prosjektkort) og Bekreft dag (`apps/mobile/app/timer/bekreft-dag.tsx:1882`); ingen uten-prosjekt-vei | Telefon i dagskort-modus kan ikke føre reise, heller ikke uten prosjekt | (2) Planlegges om | Lever D1 som planlagt. |
| Hjemreise fra «Annet sted» | — | «annet sted, foreslå hjemmreise men ikke bloker annen registrering» (`VT:146`) | `RM:1048` `finnApenAnnetStedReise`; `DS:7678` `apenAnnetStedReise`; `RK:1176` `velgHjemreise`, knapp `RK:1537`. Telefonen har ikke «Annet sted» (søk i `apps/mobile`: ingen treff) | Ingen på web; telefon urørt som vedtatt | (1) Står | Ta «Annet sted» + hjemreise med i telefonens reiserunde. |
| Kontorreise (Til annet oppmøtested) | `4-11-…w12.md:22-23` (§ 8.22 pkt 2) | «Fra fast oppmøtested til nytt oppmøtested (tidsavgrenset/midlertidig)» (`VT:53`); «funn1 ja med eksport» (`VT:115`) | `RM:867` `løsOverforingKort`; `RM:922` `kontorReiseRute`; eksport `apps/api/src/routes/timer/reise-steder.ts` | Ingen målt | (1) Står | Behold. |
| Lønnsartvalget holder reise og arbeid fra hverandre | `4-7-…prosjektet.md:56-58` (pkt 6: «en arbeidslinje tilbyr ikke reisearter», 🟡) | «reise må registreres som reise, uavhengig av hva firmaet velger som lønnsart» (`relay/inbox-kontrollor.md:7673`) | `WP:973-977`: nedtrekket har alle ordinære arter, «O25: også den firmaet bruker som reise-lønnsart» | Planens filter er ikke bygget, og ville fjernet standardarten i firma som bruker samme art | (1) Står | Stryk pkt 6 i § 4.7 (erstattet av O25). |
| Km-tak på rad | `docs/claude/timer-gps-helhetsplan.md:100` (H5) | — | `apps/api/src/routes/timer/rad-tak.ts:19`, `:29` (24 t / 2000 km pr. dag), `DS:7199` | Ingen | (1) Står | Behold som fornuftssperre. |

### Overtid

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Reisetid er aldri overtid | `timer-gps-helhetsplan.md:139` (V1) | V1 «Reisetid er aldri overtid» (ført i `timer-gps-helhetsplan.md:139`) | `packages/shared/src/utils/overtidForslag.ts:10`; `packages/shared/src/utils/overtidsgrunnlag.ts:23-30` (`erReise` påkrevd) | Ingen | (1) Står | Behold. |
| Flagget «reisetid teller overtid» utgår | `timer-gps-helhetsplan.md:140` (V2) | V2 (`timer-gps-helhetsplan.md:140`) | Web sender/leser ikke (`apps/web/src/app/dashbord/firma/innstillinger/page.tsx:1660`); kolonnen står (`packages/db/prisma/schema.prisma:474`), API tar den fortsatt imot (`apps/api/src/routes/organisasjon.ts:1429`) | Ingen for brukeren; død kolonne | (1) Står | Dropp kolonnen i neste release (to-stegs). |
| Automatisk deling i dagskort-modus | `docs/claude/timer.md:1386` | «A, del automatisk»; «1 del altid, men la arbeideren bytte overtid til normert timelønn» (`VT:180`) | Web `WP:6157-6170` `autoOvertid`; telefon `apps/mobile/src/components/timer-detalj/autoOvertidVedLagring.ts:12-27`, `TimerSeksjon.tsx:1765`. Godkjent i `relay/testrunder/runde-13-overtid-modal.json` steg 1–4 | Ingen i koden; `VT` pkt 8 står som 🟡 | (1) Står | Rett statusen i `VT` Dagskort pkt 8. |
| Bytte overtid til normaltid uten ny deling | `timer.md:1385` | «la arbeideren bytte overtid til normert timelønn» (`VT:180`); 2026-11-16 «den ansatte skal kunne overstyre og skrive ordinære timer» (`timer.md:518`) | `overtidForslag.ts:240` `tidEndretForOvertid`: deler bare når Fra, Til eller pause endres | Ingen | (1) Står | Behold. |
| Telefonens prosjektkort beholder knappene | `mobil-timeforing-plan.md:230` (MD8) | «Prosjektkortet på telefonen beholder sine knapper «Del» og «Hele raden»» (`VT:179`) | `autoOvertidVedLagring.ts:18` (`autoOvertid` av → null); `TimerSeksjon.tsx:1065` default `false` | Ingen | (1) Står | Behold. |
| Web prosjektkort: overtid som egen linje | `web-timeforing/4-1-avvik-fra-kortid-spec.md:15` (B8) | «B8, vedtatt» — overtid som egen linje med én gang (`4-1-avvik-fra-kortid-spec.md:15`) | `packages/shared/src/utils/jobbTid.ts:136-147` (`regnJobbTid` gir to linjer) | Ingen | (1) Står | Behold. |
| Overtid måles mot hele dagen | `timer.md:518` | «koden må måle på lik linje med gps … har det vært registrert 7,5 timer en dag → da er ordinær tid oppbrukt» (`timer.md:518`) | `WP:6112` `vurderOvertidSplitt(rader, normTimer …)` over dagens rader; reise holdes ute | Ingen | (1) Står | Behold. |
| Firma uten overtidsart | `docs/claude/mobil-timer-status.md:150` (F6) | «Rett testfirmaet» (`VT:304`) | `jobbTid.ts:130-133` lagrer én normallinje + `overtidManglerArt`; tekst `timer.overtidForslag.manglerArt` (`WP:6714`, `TimerSeksjon.tsx:2252`) | Koden som vedtatt; prod-firmaet mangler `overtidsnivaa` (`VT:305`), så overtiden lagres som normaltid med bare en tekst | (1) Står | Kenneth retter prod-firmaets overtidsarter (data, ikke kode). |
| Overtid ved «Flytt jobbens start/slutt» | `timer.md:1531` | «ja, fordel normaltid og overtid på nytt» (`VT:130`) | `DS:4583` `planleggKantFlytt` → `DS:4394` `regnJobbTidPaaSedel`, `DS:4497` `skrivJobbLinjer` | Ingen | (1) Står | Behold. |
| Helg og helligdag | `web-timeforing/4-17-attestering-del-a-h.md:94`, `:326` (H1a, 🟡) | «b79 ja · b80 ja» (`web-timeforing/8-besvart-arkiv-2.md:206`, B79 = norm 0 lørdag, søndag og helligdag); «b58 Helg utbetales normalt som overtid» (`web-timeforing/9-rekkefolge.md:60`) | `apps/api/src/services/timer/arbeidstid.ts:123-126` dagsnorm = fast kolonne eller slutt−start−pause, uten ukedag. Helligdag via kalender: ikke målt | Lørdag/søndag deles først etter 7,5 t; timene opp til normen blir normaltid i stedet for overtid | (2) Planlegges om | Bygg H1a (norm 0 helg) før neste lønnskjøring med helgearbeid. Bestilt 2026-12-06 (Kenneth «Ja, bestill H1a»; w1). |
| Deling er to kall uten servervakt | `web-timeforing/3-malt-mot-koden.md:91` (AV3: «Flytt dagskortets deling til samme serverprosedyre som prosjektkort») | — | `WP:6177-6215` `brukOvertidForslag`: `oppdaterDel`/`tilfoy` + nytt `tilfoy`; feiler kall 2 står raden forkortet | Timer kan mangle hos attestanten om kall 2 feiler | (3) Tilpasses planen | Flytt delingen til én serverprosedyre (som `lagreJobbTid`). |
| Ukeovertid er varsel, ikke sperre | `4-17-attestering-del-a-h.md` del B/J | «b53 ukevarselet er et varsel. Attestanten kan attestere uka selv om det står» (`web-timeforing/9-rekkefolge.md:61`) | `apps/web/src/components/attestering/ukelinje.ts:99-107` bruker varselet til ↺; ingen sperre i fila (resten ikke målt) | Ingen målt | (1) Står | Behold. |
| Overtid-kolonne i attesteringen | `4-2-dagsvisning-attestering-b14.md` | «det kommer dårlig frem på kortet overtid og reisetid», «Variant B» (`VT:199`) | `apps/web/src/components/attestering/AttesteringTabell.tsx:340-342` `sumOvertidTimer`, `:788` `reiseOvertidCelle` | Ingen | (1) Står | Behold. |

### Lister

**1. Plan i strid med vedtak**
- `web-timeforing/4-11-reisen-i-jobbens-kort-w12.md` del A pkt 2 («Kort-id som klienten sender på en reiserad, leses ikke») mot `VT:59` (reisen arver kortet den føres fra) og R33-T «ført i kortet = står i kortet» (`apps/api/src/routes/timer/r33t-reise-kort-sync.integration.test.ts:10`). Vedtaket gjelder; koden følger det.
- `web-timeforing/4-7-reise-horer-til-prosjektet.md:56-58` pkt 6 («en arbeidslinje tilbyr ikke reisearter») mot FASIT «reise må registreres som reise, uavhengig av hva firmaet velger som lønnsart» (`relay/inbox-kontrollor.md:7673`). Koden følger FASIT (`WP:973-977`).
- `web-timeforing/4-7-reise-horer-til-prosjektet.md:23` (FA20, telefonen: «flest arbeidstimer») står som beskrivelse uten markering, mot B33 A + «la arbeider overstyre» (`VT:152`).

**2. Vedtatt, men ikke i planen**
- Prod-firmaets overtidsarter uten `overtidsnivaa` skal rettes (`VT:304-305`, «Rett testfirmaet» gjaldt testfirmaet). Ingen plan eller ordre for prod-dataene; F5/F6 i `mobil-timer-status.md` gjelder bare teksten.
- Kenneths vedtak om avstandsbånd som grensepunkter står bare i en kodekommentar (`packages/shared/src/utils/reise.ts:227`) og i minnet, ikke i `VT` eller planen.

**3. Kodet uten plan og vedtak**
- Bytte av retning, kontor, prosjekt eller byggeplass forkaster rettede tider (`RK:367` `nullstillTider`, kalt `RK:1191`, `:1202`, `:1265`). `VT:96` sier selv ❓ («Kenneth har bare sagt det om «Bytte til reisetid?»»).
- Sperrene i reisevinduet, bl.a. «byggeplassPeriode» (ingen reise når oppmøtested er byggeplass, `RM:712`) og røde sperretekster (`RK:195-202`). `VT:89`: «Selve sperrene har ikke Kenneths ord».
- Telefonen skjuler «+ Reise» når firmaet har 0 eller flere enn én reise-lønnsart uten valg (`apps/mobile/src/components/timer-detalj/prosjektkort/DagSeksjon.tsx:54-63`, «Ordre (6)»). Hjemmel ikke funnet i planfilene som er lest.

### De 2 viktigste avvikene

**Reise**
1. **Telefonen lagrer reise under terskel som vanlig arbeidstid uten reisemerke** (`reiseKortManuell.ts:76-90`, ingen `arbeidReiseRetning` på telefon). Bryter `VT` pkt 20 og grunnregel 5. Attestanten ser ikke at timene var reise, som Kenneth klaget på i pkt 16.
2. **Telefonen sperrer reisen når firmaets kjøretid mangler, og Start/Slutt kan ikke rettes** (`useManuellReise.ts:216-224` → `RM:715`). Kenneth: «slik kan det ikke være» (`VT:92`). Arbeideren får ikke ført reisen før firmaadmin legger inn kjøretid.

**Overtid**
1. **Helg og helligdag måles mot hverdagsnormen** (`arbeidstid.ts:123-126`). Bryter B79/B58: lørdagstimer opp til 7,5 t blir normaltid, ikke overtid. Det gir feil lønn.
2. **Delingen i normaltid og overtid er to klientkall uten servervakt** (`WP:6177-6215`, AV3). Feiler kall 2, mangler overtidstimene hos attestanten uten at noen ser det.


## 3. Tillegg / utlegg · Maskin / vare

Målt 2026-12-05 i `SiteDoc-fabel` (HEAD `bba55895`, inneholder `e4f1cb85`). Stier relativt til repo-rota. Forkortelser: `DS` = `apps/api/src/routes/timer/dagsseddel.ts`, `P` = `apps/web/src/app/dashbord/timer/[id]/page.tsx`, `VTW` = `docs/claude/vedtak-timer-web.md`, `MTP` = `docs/claude/mobil-timeforing-plan.md`.

### Tillegg / utlegg

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Prosjekt påkrevd, timerad valgfri (web) | Prosjekt påkrevd, timerad valgfri, med timerad arves underprosjekt (VTW:165-166) | «diett og tillegg trenger i utgangspunktet ikke en timerad. men det er viktig at man kan velge prosjekt å føre tillegg og utlegg mot rett prosjet.» · «Ja, valgfri» (VTW:165-166) | `TilleggRadDialog` P:7139, `TimeradVelger` P:7440/7449; «Ingen timerad» forvalgt for ny rad (`TimeradVelger.tsx:45-92`) | Ingen på web | (1) Står | Behold. |
| Prosjektkrav pr. tillegg (web + server) | Firmaet velger «Føres mot»: Prosjekt / Prosjekt og timerad / Valgfritt (VTW:185-188) | «3.ja. Men mange tillegg trenger ikke timerad eller prosjekt. Andre trenger prosjekt og timerad» (VTW:185-188) | `TILLEGG_PROSJEKTKRAV` `packages/shared/src/utils/tilleggProsjektkrav.ts:14`; `krevTimeradForTilleggstype` DS:3935-3951 (bare når `fraDagskort`); web `timeradPaakrevd` P:7209 | Ingen på web/server | (1) Står | Behold. |
| Prosjektkrav, timerad og «uten prosjekt» på telefon + `syncBatch` | D1: telefonens dagskort får timerad-velger og «Føres mot» (MTP:590); mangler i dag (MTP:745-757) | «Andre trenger prosjekt og timerad» (VTW:185-188); vedtaksfila selv: 🔴 telefonen og `syncBatch` håndhever ikke (VTW:185-188) | Grep `prosjektkrav` i `apps/mobile`: 0 treff; `syncBatch` DS:13782-15644 kaller ikke `tilleggKreverTimerad`/`krevTimeradForTilleggstype`; `createMany` DS:15240-15266 | Arbeider på telefon kan føre tillegg web ville stoppet (krever timerad / krever prosjekt). Attestant og lønn får ulikt grunnlag etter kanal | (2) Planlegges om | Håndhev prosjektkrav i `syncBatch` (serveren er felles vakt) før D1 bygger velgeren. |
| Tillegg uten prosjekt | Valgfritt-tillegg kan føres uten prosjekt i dagskort (VTW:185-188) | «nei. Tillegget kan være legitimt…» (VTW:185-188) | `validerTilleggUtenProsjekt` `tilleggProsjektkrav.ts:48-63`; `tilfoyTilleggUtenProsjekt` DS:3997-4049 (bare `fraDagskort`); sync bevarer `utenProsjekt` ca. DS:14390-14410 | Ingen på web/server | (1) Står | Behold. |
| Utlegg uten prosjekt krever reise uten prosjekt | Utlegg uten prosjekt står på en reise uten prosjekt | «hvis jeg har en reise til et møte eller kurs og har kostnader, da må jeg kunne føre utlegg» (`relay/testrunder/runde-15-tillegg-timerad-reise-rediger.json` steg 10) | `krevTimeradForTilleggUtlegg` DS:3901-3919; i18n `timer.utlegg.utenProsjektKreverReise`; web sperrer Lagre P:8287 | Kategorinavn vist som «—» uten projectId (runde 16 steg 7) — retting ikke målt | (1) Står | Mål visningen av kategorinavn uten prosjekt i neste web-runde. |
| Arv fra timeraden (underprosjekt, byggeplass) | Med timerad arves underprosjekt (VTW:165-166) | «prosjekt og byggeplass arves fra hvor tillegget bestilles fra…» (VTW:185-188) | `medArvetTimeradEco` DS:4100; `byggeplassForTimeradTillegg` i `tilfoyTilleggRad` DS:9303-9405 | Ingen på web/server | (1) Står | Behold. |
| Kobling ved flytting/sletting av timerad | Koblingen nulles når raden slettes; følger raden ved prosjektbytte (VTW:165-166) | «Et tillegg som flyttes fra en timerad. må flyttes til en ny timerad… kan kun flyttes til en annen gyldig timerad. da kobler vi fra den gamle timeraden» (`relay/inbox-kontrollor.md:8182`) | `nullTilleggUtleggKobling` DS:4125-4134; `lesLagretTimerad` DS:4136; `sikreTimeradKoblingEtterSync` DS:4159 | Sletting → «Ingen timerad» (runde 12 steg 43). Validering av flytting til ugyldig rad: ikke målt | (1) Står | Behold; mål flytting i `oppdaterTilleggRad` DS:9407 ved neste gate. |
| Kvittering påkrevd | Telefonen krever kvittering, web lagrer uten (MTP:760, VTW:258) | «B95 -> ok» (VTW:258) | Telefon: `kreverKvittering(ordning) && !pendingFoto` sperrer, `UtleggSeksjon.tsx:624`. Web: amber-tekst uten sperre P:8275, «mangler kvittering» P:7719. Server: ingen kontroll i `tilfoyUtleggRad` DS:9711 eller `syncBatch` | Følger B95. Utlegg uten kvittering kan nå attestering fra web | (1) Står | Behold; attestanten ser merket «Mangler kvittering». |
| Kvitteringsprofil, skanner, PDF-vedlegg | `docs/claude/kvittering-skanning-vurdering.md:128-142`, alle 🔴 ikke bygget | «1 ja, kviteringer bør vurderes om vi trenger en scan funksjon» (`kvittering-skanning-vurdering.md:11`); «ja» / «ja» / «Ja» (samme fil:128, :135, :142) | Web `accept="image/*"` ca. P:8265; ingen PDF-vei eller egen komprimeringsprofil målt | Vedtatt i dag, ikke kodet. Kvittering i PDF (e-postfaktura) kan ikke legges ved | (3) Tilpasses planen | Bygg etter vurderingsfila: PDF + profil først, skanner i neste app-bygg (G5). |
| Timerad-velger i telefonens vinduer | B94 nei i prosjektkort (kortet er koblingen); B96 ja i dagskort (MTP:785-791, :590) | «B94 Nei» / «B96 Ja» (MTP:785-791) | Lokale tabeller har `sheetTimerId` (`apps/mobile/src/db/schema.ts:286`, `:375`); `TilleggSeksjon`/`UtleggSeksjon` har ingen velger; sync sender gyldig kobling `timerSync.ts:963-970` | Datagrunnlaget finnes, UI mangler. VTW:165-166 «lokale tabeller … fører ikke timerad ennå» er utdatert | (3) Tilpasses planen | Bygg D1 som planlagt; rett VTW:165-166 om lokale tabeller. |
| `tvungenKommentar` på tillegg | — (ikke funnet i plan) | «jeg hadde forventet at man måtte skrive en beskjed hvor man reiser når man krever betalt for noe ved reiser eller kjøp utenom prosjekt» (`relay/testrunder/runde-16-tillegg-ingen-reise-utlegg-arbeid.json` steg 7) | Lagres i katalogen `apps/api/src/routes/timer/tillegg.ts:49`, `:70`; håndheves ingen steder i web, mobil, `DS` | Firmaet kan krysse av «tvungen kommentar» uten at noe skjer. Arbeider kan føre uten beskjed | (2) Planlegges om | Håndhev kommentarkravet på server (føring + sync) og i begge vinduer, eller fjern valget. |
| Del opp: tillegg/utlegg i én del | Del opp deler bare tid og maskin (VTW:291-292) | «ja en del» (VTW:182-184); «Del opp (M5): ok» (VTW:261); «dette er ok, ingen endring» (VTW:291-292) | `delJobb` DS:11199; kommentar DS:11272-11276: tillegg, utlegg og vare blir i del A | Ingen. VTW:182-184 merket ❓ ikke målt — nå målt | (1) Står | Behold; sett ✅ i VTW:182-184. |
| Tillegg/utlegg på sendt dag | Attestant kan legge til (c2b); telefonen mister ikke rader i pull | «…plutselig så ble tillegget borte i kortet» (hjemmel i commit `1cedbbeb`/`5932f83f`) | `sedelForNyLinje` i `tilfoyTilleggRad` DS:9303-9405; mobil pull bevarer rader (`1cedbbeb`) | Ingen | (1) Står | Behold. |

### Maskin / vare

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Ingen fra–til på maskin (web) | Fra–til utgår, w6 utgår (`docs/claude/web-timeforing/8-besvart-arkiv.md:66`, `:323`) | «…tra/til på maskin ønskes ikke… det er maskinførers skjønn som gjelder…» + «ja» på firmavalget (`web-timeforing/8-besvart-arkiv-2.md:57`, `:61`) | `MaskinRadDialog` P:8306 har ingen fra–til | Ingen | (1) Står | Behold. |
| Fra–til på telefonen | Fjernes i M3 (MTP:588, :653, :737) | Samme som over + «B98 Ja» (MTP:785-791) | `MaskinRadModal` `apps/mobile/src/components/timer-detalj/MaskinSeksjon.tsx:485`: `fraTid`/`tilTid` :614-615, `FraTilTidFelt` vises :949-956 — både dagskort og prosjektkort | Maskinfører på telefon blir bedt om fra–til, i strid med vedtaket | (2) Planlegges om | Fjern `FraTilTidFelt` og B2-kontrollen i M3 (OTA). |
| Mengde/enhet på maskin (telefon) | Fjernes (MTP:737-738, MK9 MTP:139) | «Maskin skal heller ikke registrere mengde og enhet. Mengde og enhet tilhører varer…» (`8-besvart-arkiv.md:307`); «Mengde og enhet har ingen ting å gjøre på et kort uten en tilhørende vare…» (`relay/inbox-kontrollor.md:7936`) | `MaskinSeksjon.tsx:608` (mengde), `:613` (enhet); `TimerSeksjon.tsx:2386-2399`, `:1930-1936` | Telefonen fører mengde/enhet på maskin; web gjør ikke (P:8613 «sendes aldri») | (2) Planlegges om | Fjern feltene i M3; vare føres som vare. |
| Server godtar fortsatt fra–til/mengde | Telefonvinduet ryddes; DB-kolonnene står (MTP:737-738) | — | `maskin.tilfoy` DS:15646-15748 godtar `mengde`/`enhet`/`fraTid`/`tilTid` (:15655-15658); kolonnene i `packages/db-timer/prisma/schema.prisma:623-631` | Ingen for brukeren; bakoverkompatibilitet for eldre app | (1) Står | Behold til alle telefoner har M3, så to-stegs fjerning. |
| Eget underprosjekt-valg på telefonens maskin | Arv timeradens underprosjekt i begge moduser (VTW:176-178) | «La den følge» · «Ja, arv timeraden» · «Ja, la den følge» (VTW:176-178) | `MaskinSeksjon.tsx:959-965` underprosjekt-velger, `UnderprosjektVelgerModal` :1056; serveren arver bare når maskinen er koblet (`medArvetTimeradEco` DS:4100) | Maskin kan havne på annet underprosjekt enn arbeideren (jf. runde 5 steg 5: «maskin er flyttet til underprosjekt. men arbeideren er ikke flyttet…») | (2) Planlegges om | Fjern velgeren når timerad er valgt; vis arvet underprosjekt som tekst. |
| R24: maskin knyttes til timerad (web/server ved føring) | Døgnmaskin unntatt (VTW:161-162) | «Varer, utlegg, tillegg som registreres og maskintimer, disse må knyttes til menneskets timer…» (VTW:159) | `krevKoblingVedFoering` DS:3714; web `kreverTimerad` P:8427; telefon `timeradSperre` `apps/mobile/src/utils/maskinTimerad.ts:64-72` | Ingen ved føring | (1) Står | Behold. |
| R24 i `syncBatch` | Vedtaksfila selv: 🔴 `syncBatch` håndhever ikke (VTW:161-162) | Samme (VTW:159) | `syncBatch` DS:13782-15644 kaller `krevIngenNyeMaskinBrudd` (DS:15356), men ikke `krevKoblingVedFoering` | Maskin fra telefon (eldre app, offline-kø) kan lagres uten timerad; attestant ser maskintimer uten arbeid | (2) Planlegges om | Kall koblingskravet i `syncBatch` (døgn unntatt), med tydelig avvisning til telefonen. |
| w9: maskin høyst jobbens arbeidstimer | Pr. jobb, uten pause, døgn unntatt (`web-timeforing/4-4-maskintimer-tak-w9.md:22-29`) | «arbeid 4,5 timer, maskin 7,5 timer -> det er ikke lov. Kun maskiner som heatwork eller utleie…» (`4-4-maskintimer-tak-w9.md:5-6`) | `packages/shared/src/utils/maskinKapasitet.ts:28-40`, `beregnJobbMaskinBrudd` :144, `maskinHoyst` :190; web «høyst» P:8463/8707; sync DS:15356 | Ingen | (1) Står | Behold. |
| Gamle brudd: merke, ingen sperre | B21 A, B22 A, B23 B (`8-besvart-arkiv.md:259-262`) | «Jobber som allerede bryter regelen, får bare avviksmerket. De kan attesteres.» (`8-besvart-arkiv.md:262`) | «Maskin over arbeid» `apps/web/src/components/attestering/attestering-tabell.ts:336-352`; `sperre` :372 gjelder bare normtak | Ingen | (1) Står | Behold. |
| Sist brukte maskiner | ORDRE 29, «🟡 ikke merget» (`docs/claude/timer.md:613`) | — | `sistBrukteMaskiner` DS:6728-6739: 5 egne unike, firma-isolert | Koden er på develop; timer.md:613 er utdatert | (1) Står | Rett timer.md:613 til ✅. |
| Vare knyttet til timerad | «Varer knyttes til en timerad» (VTW:163-164); runde 12 gir «Ingen timerad» (`timer.md:1266`) | «Varer, utlegg, tillegg … disse må knyttes til menneskets timer» (VTW:159) **Kenneth 2026-12-06:** «2. nei» — «Ingen timerad» for vare utgår. | `KortVareforbrukModal.tsx:149-162` velger med «Ingen timerad», forvalg første arbeidsrad :85-86; `krevTimerad` sendes bare når rad er valgt :130; server `vareforbruk.ts:661-665` | Valget «Ingen timerad» lar vare stå uten timerad, mot VTW:159/163. VTW:163-164 kaller runde 12 🟡, men den er merget | (2) Planlegges om | Fjern «Ingen timerad» for vare (ordre w5); statusen i vedtaksfila er rettet. |
| Vare i maskinvinduet (web) | Vare velges i maskinvinduet; døgnmaskin krever timerad for vare (VTW:163-164) | «…da kan vi legge på en nedtreksmeny for å hente varer samtidig som vi registrerer maskin» (`relay/inbox-kontrollor.md:7936`) | `timeradForVare` P:8588, vare-linjer i `MaskinRadDialog` | Ingen på web | (1) Står | Behold. |
| Telefonens dagskort: vare + maskin med vare | D1: «+ Vare» i dagskort med timerad-velger (MTP:590, :726) | «B96 Ja» (MTP:785-791); «…Jeg ønsker det samme for maskin, tillegg og utlegg, samt reise» (`relay/inbox-fabel.md:3252`) | `ProsjektGruppe.tsx:231` viser bare `VareforbrukLesListe`; ingen vare i `MaskinRadModal` | Arbeider på telefon kan ikke føre vare i dagskort eller vare på maskin | (3) Tilpasses planen | Bygg D1/M4 som planlagt. |

### Lister

#### 1. Plan i strid med vedtak
- VTW:163-164 (planstatus: «Ingen timerad» for vare, runde 12) mot Kenneths grunnregel VTW:159 «Varer … disse må knyttes til menneskets timer». Vedtaket gjelder til Kenneth sier annet.
- `docs/claude/timer.md:613` sier sist brukte maskiner «ikke merget» — ikke i strid med vedtak, men med koden (utdatert).

#### 2. Vedtatt, men ikke i planen
- Kommentarkrav ved kostnad utenom prosjekt (`relay/testrunder/runde-16-tillegg-ingen-reise-utlegg-arbeid.json` steg 7) — ingen plan funnet for å håndheve `tvungenKommentar`.
- «det bør foreslå sist førte timerad» (`relay/testrunder/runde-14-tillegg-reise.json` steg 4): web har V1-forvalg bare når typen krever timerad (`TimeradVelger.tsx:45-92`); for andre tillegg står «Ingen timerad» forvalgt. Ikke målt om planen dekker resten.
- Minutter (3,62 t) i maskintimefelt (`relay/inbox-kontrollor.md:7883`) — ikke målt i plan eller kode.

#### 3. Kodet uten plan og vedtak
- `tvungenKommentar` i tilleggskatalogen (`apps/api/src/routes/timer/tillegg.ts:49`, `:70`): synlig avkrysning i firmaoppsettet som ikke har noen effekt.
- Telefonens underprosjekt-velger på maskin i dagskort (`MaskinSeksjon.tsx:959-965`) — eldre kode, nå i strid med VTW:176-178.

### De 2 viktigste avvikene

**Tillegg/utlegg**
1. Telefon og `syncBatch` håndhever ikke prosjektkrav/timerad: tillegg som web stopper, kommer inn fra telefonen, og attestant og lønn får ulikt grunnlag avhengig av kanal.
2. `tvungenKommentar` har ingen effekt: firmaet tror kommentar kreves, men arbeider fører kostnad utenom prosjekt uten beskjed, og attestanten mangler grunnlag.

**Maskin/vare**
1. Telefonens maskinvindu har fortsatt fra–til, mengde/enhet og eget underprosjekt — i strid med § 8.22, B98 og punkt 7; maskinfører fører annet på telefon enn på web, og maskin kan havne på annet underprosjekt enn arbeideren.
2. `syncBatch` håndhever ikke R24: maskin fra telefon kan lagres uten timerad, og attestanten ser maskintimer uten tilhørende arbeid.


## 4. Attestering og retur · Sending og låsing

Kilde: `SiteDoc-fabel` = origin/develop (`bba55895`), målt 2026-12-05. Stier relativt til repo-rota; relay relativt til hovedtreet. `dagsseddel.ts` = `apps/api/src/routes/timer/dagsseddel.ts`. `AttesteringTabell.tsx` = `apps/web/src/components/attestering/AttesteringTabell.tsx`. `attestering/page.tsx` = `apps/web/src/app/dashbord/attestering/page.tsx`.

### Attestering og retur

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Hvem attesterer (firmanivå, prosjektsider fjernet) | Én attesteringsside på firmanivå (`web-timeforing/4-6-attestering-firmaniva.md:37-90`); prosjektsidene omdirigeres (`4-10-prosjekt-attestering-fjernes.md:5`) | «… bør attestering flyttes til firmaattestering der prosjektleder får opp sine ansatte i sine prosjekter.» (`4-6-attestering-firmaniva.md:5-7`); «fjern eventuell kode som nå er, eller skal bli død» (B29 B, `8-besvart-arkiv.md:279-281`) | `attesteringsFirmaer` følger arbeidsgiver (`dagsseddel.ts:338-361`); `attesteringsOmfang` = «alle» for firmaadmin, ellers prosjekter med admin/kanAttestere (`:376-410`); prosjektsidene er rene omdirigeringer (`apps/web/src/app/dashbord/[prosjektId]/timer/attestering/page.tsx:1-12`) | Ingen | (1) Står | Behold. |
| Omfang uten deltakerfilter | `4-6-attestering-firmaniva.md:51-53` sier «firmaet deltar i prosjektet»; `9-rekkefolge.md:216` sier «Ingen deltakerfilter (S1 A)» | «Ingen deltakerfilter (S1 A)» (ført av Fabel, `web-timeforing/9-rekkefolge.md:216`) | Ingen deltakerfilter i `attesteringsOmfang` (`dagsseddel.ts:376-410`) | Planen motsier seg selv: 4.6 pkt 3 er utdatert | (1) Står | Rett `4-6-attestering-firmaniva.md:51-53` til S1 A. |
| Egne timer sperret | Egne sedler vises bare for lesing med merket «Egne timer» (`web-timeforing/4-3-attestantens-egne-timer-b15.md:19-25`) | «Nei: sperren gjelder fra dag én …» (B19, `8-besvart-arkiv.md:230-239`); «leder bør attestere attestants timer dersom denne har timelønn. dette bør være et firmavalg i firmainstillinger.» (`4-3-…-b15.md:5-6`) | `egneSperredeSedler` gjelder alle roller, også firmaadmin (`dagsseddel.ts:911-924`); `krevIkkeEgenSedel` (`:932-939`); `tillattSelvAttestering @default(false)` (`packages/db/prisma/schema.prisma:419`) | Ingen | (1) Står | Behold. |
| Egne timer i listen (B36) | 4.3 viser egne sedler lesbare med merke (`4-3-…-b15.md:19-25`) | «egne timer vises ikke i attesteringen når selvattestering er av.» (B36 → 1, `8-besvart-arkiv.md:301`) | Egne sedler sendes med `egneTimer`-flagg (`dagsseddel.ts:10434`, `:10531`) og vises med merke (`AttesteringTabell.tsx:659`) | Attestanten ser egne dager han ikke kan handle på; planen 4.3 er utdatert av B36 | (2) Planlegges om | Bygg w10c: filtrer egne sedler bort når selvattestering er av, og rett 4.3. |
| Daglig leder (B16) | — | «B16 A men jeg tror vi trenger en daglig leder med øverste ansvar -> han har firmaadmin og prosjektadmin rettigheter» (`8-besvart-arkiv.md:230-239`) | Ingen egen rolle; firmaadmin får omfang «alle» (`dagsseddel.ts:376-410`) og sperres for egne timer (`:911-924`) | Ingen i funksjon: daglig leder = firmaadmin | (1) Står | Behold. |
| Dagsvisning pkt 1–6 | Dagsrad, kort med kantfarge, prosjektnavn, Reise/Overtid-kolonner, full fra–til (`vedtak-timer-web.md:190-209`) | «B14 A. men ved flere prosjekter samme dag, da må vi visuelt skille hvert registrerte kort fra hverandre innenfor samme dag» (`vedtak-timer-web.md:193`) | `KORT_KANT` (`AttesteringTabell.tsx:153`), `data-fra-til` (`:357`), `reiseOvertidCelle` (`:788`), `navnInnhold` (`:809`), `antallJobber` (`:822`) | Ingen | (1) Står | Behold. |
| Retting ved attestering (beskrivelse i «Rett») | Pkt 7 står som 🟡 «ikke merget» (`vedtak-timer-web.md:210-212`) | «5.ja» (Kenneth 2026-11-28, `vedtak-timer-web.md:211`) | `rettRadFelt` tar `beskrivelse` (`dagsseddel.ts:12386-12388`); feltet i `apps/web/src/components/attestering/LinjeRettVindu.tsx:14-15,61`; vilkår via `krevRettingVedAttestering` (`dagsseddel.ts:873-899`) | Dokumentet henger etter koden: det er merget (`cb69e6e2`) | (1) Står | Endre markøren i `vedtak-timer-web.md:212` til ✅. |
| Attestering pr. dag/jobb, ikke pr. kort/linje (B24 B, B118) | Jobben attesteres samlet, ✓ på jobb- og dagsrad (`web-timeforing/4-5-ks-attestering-w10.md:87-90`); rad-attestering står i BACKLOG (`web-timeforing-plan.md:169-171`) | «I Vi skal attestere en dag, ikke kort for kort. … vi må da legge en retting til backlogg.» (`BACKLOG.md:43-68`); «det gir ingen mening å attestere timer dersom maskintimene har feil» (`4-5-…-w10.md:89-90`) | Web: «Attester kort» pr. kort (`AttesteringTabell.tsx:438-457`); prosjektleder attesterer bare egne prosjekters del av dagen (`:492-550`). API: `attesterRader` pr. rad (`dagsseddel.ts:11953-12159`). Telefon: én og én rad kan krysses av (`apps/mobile/src/components/timer-attestering/AttesteringDetaljMobil.tsx:134-140,305,324,347`) | Delvis attestert dag gir stengte kort som arbeideren ikke kan rette uten retur; telefonen bryter også B24 B (linjenivå) | (2) Planlegges om | Vedtatt 2026-12-06: pr. dag på web og telefon + ett/to trinn som firmainnstilling (`timer-attestering-pr-dag-spec.md`); ordre o13. |
| Retur bare hele dagen (R33-L) | Den ene returveien (`vedtak-timer-web.md:216-220`) | «ved retur av linjer, må vi returnere hele dagen.» og «2.Hvem kan returnere hele dagen: a» (`vedtak-timer-web.md:219`) | `returnerRader` krever alle ventende linjer valgt (`dagsseddel.ts:12161-12245`); `returner` → `returnerHeleDagen` (`:13469-13477`, `:968-1053`); rett på én ventende linje holder | Ingen | (1) Står | Behold. |
| Retur åpner alle linjer, sperrer attestanten | `vedtak-timer-web.md:221-224` | «3 Attesterte linjer ved retur -> åpne alle linjer slik at arbeideren kan rette opp et dagskort som er feil …» (`vedtak-timer-web.md:222`) | Attesterte rader → pending med historikk `aarsak: "retur"` (`dagsseddel.ts:968-1053`); `krevDagHosAttestant` sperrer attester/returner/gjenåpne (`:1062-1078`) | Ingen | (1) Står | Behold. |
| Fanen «Til retting» | `vedtak-timer-web.md:227-229` | «Ja, egen gruppe «Til retting»» (`vedtak-timer-web.md:228`) | Fanene «Venter», «Til retting», «Attestert» (`attestering/page.tsx:180-182,506-508`); lesemodus (`:300`) | Ingen | (1) Står | Behold. |
| Arbeideren ber om dagen tilbake | `vedtak-timer-web.md:230-233`: 🟡 på `feat/r33-be-om-retur` @ `e0307853`, ikke merget | «nei, la arbeider åpne kortet og be om å få tilsendt dagskortet igjen» og «1 merke + teller på web, innboks på telefon · 2 ett steg · 3 valgfri tekst …» (`vedtak-timer-web.md:231`) | Ingenting i develop (grep tom). Arbeideren har bare `gjenaapneDagsseddel`, som stopper ved én attestert rad (`dagsseddel.ts:10025-10111`) | Vedtatt, ikke bygget: arbeider med feil på en attestert linje må ringe attestanten | (2) Planlegges om | Avklar Kenneths åpne ❓ om skjulte felt, gate og merg `feat/r33-be-om-retur`. |
| Ferdige returgrunner (B61 A) | Del J pkt 5: ferdige grunner + valgfri tekst, 🟡 ikke bygget (`web-timeforing/4-17-attestering-del-i-l.md:216-260`) | «**A**» (B61, `web-timeforing/8-besvart-arkiv-2.md:183`) | `ReturnerDialog` har bare påkrevd fritekst (`attestering/page.tsx:580-608`) | Attestanten må skrive grunnen hver gang; bryter fritekst-prinsippet | (2) Planlegges om | Bestill B61 A (nedtrekk + valgfri tekst) på web og telefon. |
| Månedsoversikt | FORSLAG, ikke vedtatt (`web-timeforing/4-20-manedsoversikt-attestering.md:5`); B101/B102 åpne (`8-apne-sporsmal.md:16`) | «vi mangler oversikt måned i ansatt timeoversikt. vi viser bare denne uken og blar på uker.» (`4-20-…:7-8`) | Bare uke (`ukeOffset`, `attestering/page.tsx:171`); ukeoversikten bare for firmaadmin (`:216`) | Ingen mot vedtak; behovet er meldt, svaret B101 mangler | (1) Står | Legg B101/B102 fram for Kenneth før koding. |
| Eksport bare attesterte (ordre 31) | Excel/CSV/PDF tar bare attesterte rader (`timer.md:1959`, står 🟡 «ikke merget») | — (ordre (31) ført uten Kenneths ordrette ord, `timer.md:1959`) | Bare attesterte som standard, «Ta med uattesterte» som valg (`apps/api/src/routes/timer/rapport.ts:64-72,250-257,786`); utlegg følger sedelstatus `accepted` | `timer.md` henger etter (koden er merget) | (1) Står | Endre markøren i `timer.md:1959` til ✅. |

1. **Plan i strid med vedtak**
   - `4-3-attestantens-egne-timer-b15.md:19-25` viser egne sedler lesbare. Det er i strid med B36 (`8-besvart-arkiv.md:301`).
   - `4-6-attestering-firmaniva.md:51-53` krever deltakerfilter. Det er i strid med S1 A (`9-rekkefolge.md:216`).
2. **Vedtatt, men ikke i planen**
   - ~~B118, attestering pr. dag, står bare i BACKLOG og har ingen plan.~~ Spec og vedtak 2026-12-06 (`timer-attestering-pr-dag-spec.md`).
   - Tekst på web for stengt kort på en returnert dag mangler. Den finnes bare på telefonen (`vedtak-timer-web.md:238-240`, S6).
3. **Kodet uten plan og vedtak**
   - Telefonen lar attestanten velge og attestere enkeltlinjer (`AttesteringDetaljMobil.tsx:134-140,305`). Det er heller i strid med B24 B enn hjemlet.

**De 2 viktigste avvikene**
1. **Attestering pr. kort og rad, ikke pr. dag (B118/B24 B).** En delvis attestert dag gir stengte kort. Arbeideren kan da ikke rette dagen uten at attestanten returnerer den, og lønnsgrunnlaget kan bli attestert på et ufullstendig bilde.
2. **Egne timer vises i attesteringen (B36).** Attestanten ser egne dager han ikke kan handle på. Det strider mot vedtaket og fyller køen. (Nær tredje: «be om dagen tilbake» er vedtatt, men ikke merget.)

### Sending og låsing

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Statusmodell | Sedel: draft/sent/returned/accepted; rad: pending/attestert/returnert/erstattet (`dagsseddel-design.md`, ikke linjemålt) | — | Statuser (`packages/shared/src/utils/timerStatus.ts:26-37`); redigerbar = draft/returned (`dagsseddel.ts:313-330`) | Ingen | (1) Står | Behold. |
| Overgangstabell vs. server | CLAUDE.md: «Statusoverganger via `isValidStatusTransition()` på server og klient» (`CLAUDE.md:109`) | — | Timer bruker `erGyldigDagsseddelOvergang` (`timerStatus.ts:62-92`). Arbeider-tabellen brukes (`dagsseddel.ts:9992,10049,14618`), attestant-tabellen ikke: `attester`/`returner`/`gjenaapneAttestering` sjekker status for hånd (`:13289-13466`, `:12257-12340`). `isValidStatusTransition`/`statusHandlinger.ts` gjelder bare dokumentflyt | To kilder for attestantens overganger kan gli fra hverandre; CLAUDE.md nevner feil funksjon for timer | (3) Tilpasses planen | La attestant-prosedyrene kalle `erGyldigDagsseddelOvergang(..., "attestant")`. |
| Send dag | Arbeider sender draft eller returned | — | `send`: egen sedel, draft/returned, overgangssjekk, `kontrollerSending` (minst én timerrad), `nullstillReturnerte` (`dagsseddel.ts:9979-10011`, `:3090-3154`) | Ingen | (1) Står | Behold. |
| Send uten beskrivelse | Beskrivelse kreves i begge moduser (`vedtak-timer-web.md:242-244`) | «web skal kreve på både i prosjektkort og dagskort modus» (Kenneth 2026-12-04, `vedtak-timer-web.md:244`) | Server krever bare når `lesTimerModus(...) === "prosjektkort"` (`dagsseddel.ts:3110`); web `beskrivelsePakrevd = !!kortModus && …` (`apps/web/src/app/dashbord/timer/[id]/page.tsx:5536-5537`); telefonen krever i begge (`apps/mobile/src/utils/beskrivelseRegel.ts:96`) | Dagskort-dager sendes fra web uten beskrivelse; attestanten mangler «hva gjorde du»; web og telefon ulikt | (2) Planlegges om | Fjern modusvilkåret i server og web, med test som sender dagskort uten beskrivelse og feiler. Kenneth 2026-12-06: «-> krev beskrivelse». Ordre w5. |
| Arbeideren gjenåpner sendt dag | Hel dag tilbake til draft når ingen rad er attestert (`web-timeforing-plan.md:169-171`) | «arbeider kan gjenåpne timerad som enda ikke er attestert, men sendt inn til attesteringskø» (B93 FASIT, `relay/inbox-kontrollor.md:9598`) | `gjenaapneDagsseddel`: bare `sent`, sperret når én rad er attestert, hele dagen → draft (`dagsseddel.ts:10025-10111`) | Ingen i regel | (1) Står | Behold. |
| Ordbruk «godkjent» om timer | — | «Attestering ≠ Godkjenning (låst 2026-04-26)» (`CLAUDE.md:97`) | Feilmelding «Dagsseddelen er allerede godkjent av leder — kontakt leder for endring» (`dagsseddel.ts:10036-10040`) | Arbeideren får dokumentflyt-ordet i timer | (2) Planlegges om | Bytt til «attestert» via i18n-nøkkel. |
| Attestert linje stengt (W-B93) | Attestert linje er stengt; ny linje sperres på stengt kort (`web-timeforing-plan.md:169-171`) | «arbeideren må be attestant om å sende tilbake for redigering» (B93 FASIT, `relay/inbox-kontrollor.md:9598`) | `erLaastRad`/`krevIkkeLaast`/`krevJobbIkkeLaast`/`krevNyLinjeKortAapen` (`dagsseddel.ts:2695-2740`); testrunde 28 steg 4–6 godkjent (`relay/testrunder/runde-28-attestert-stengt.json`) | Ingen | (1) Står | Behold. |
| Stengt i dagskort-modus på telefon | `vedtak-timer-web.md:235-237` | «ja» (Kenneth 2026-12-02 kl. 23:13, `vedtak-timer-web.md:236`) | ✅ `e1c4ba61`; stengt-tekst `kortStengtNokkel` (`apps/mobile/src/utils/radStatus.ts`, ikke linjemålt) | Web mangler forklarende tekst (S6) | (1) Står | Avklar S6 for web. |
| Endring av sendt dag via sync | — | Gjenåpning går via `gjenaapneDagsseddel` (B93 FASIT, `relay/inbox-kontrollor.md:9598`) **Kenneth 2026-12-06:** «sperr sendt dag på mobil -> kan gjenåpne dersom timene ikke allerede er attestert -> samme på web.» (`vedtak-timer-web.md` § Sendt dag er låst) | Web og telefon sperrer redigering av sendt dag (`erRedigerbar`; `apps/mobile/app/timer/[id].tsx:517-520`), men `syncBatch` godtar sent→sent og skriver innhold i ventende rader (`dagsseddel.ts:14611-14627`); bare attesterte rader vernes (V0) | Serveren håndhever ikke det UI gjør. Ventende linjer kan endres mens dagen står i køen (om det skjer i praksis: ikke målt) | (2) Planlegges om | Avvis innholdsendring på `sent` i `syncBatch` med konfliktsvar. Ordre o13. |
| Konflikt server-sendt vs. lokal kladd | — | — | Server `sent` + lokal ikke sendt → konflikt (`dagsseddel.ts:14116-14134`); `kontrollerSending` på send-overgang i sync (`:15361-15364`) | Ingen | (1) Står | Behold. |
| Slett returnert dag | Returnert dag kan bare rettes | «returnert dag bør kun redigeres» (K4 A skjerpet, `web-timeforing/8-besvart-arkiv-2.md:85`) | `krevSlettbar`: bare draft uten attesterte rader; `SLETT_BARE_UTKAST` «En returnert dag kan ikke slettes …» (`dagsseddel.ts:6368-6411`) | Ingen | (1) Står | Behold. |
| Slett kort på returnert dag | Slettet linje på returnert dag vises på «Slettet og korrigert» (`vedtak-timer-web.md:317-319`) | «s1 nei -> det hører ikke til i attesteringen som da blir griset til. skal være egen visning» (`vedtak-timer-web.md:318`) | `krevKortSlettbar` bruker `erRedigerbar` (kort kan slettes på returned) og logger `loggSlettingPaaRetur` (`dagsseddel.ts:6454,6507-6513`) | Ingen: sletting av kort er retting av dagen og logges | (1) Står | Behold. |
| Attestert dag tilbake til køen | Attestant gjenåpner attestert dag (`4-5-ks-attestering-w10.md:87-90`: ↺ som «Gjenåpne» på dagsraden) | — | `gjenaapneAttestering`: accepted → sent, alle rader pending (`dagsseddel.ts:12257-12340`); «Gjenåpne» på låst dag (`AttesteringTabell.tsx:472-478,492-550`) | Retur i ett steg på attestert dag (vedtak pkt 4) mangler | (1) Står | Behold; ett-stegs retur kommer med «be om retur». |
| Attestant endrer sendt dag (Rediger sedel / Del opp) | `vedtak-timer-web.md:297` | «dersom attestanten ikke kan bruke del opp -> da må vi se på den på nytt.» (`vedtak-timer-web.md:298`) | `krevDelJobbTilgang` krever `tillattRedigerVedAttestering` (`dagsseddel.ts:1087-1100`). «Del opp» skjules når en linje er attestert (`relay/testrunder/runde-30*.json` steg 4, avvik) | Kenneth er usikker på om skjulingen er riktig («jeg er usikker», runde 30 steg 4) | (1) Står | Legg skjulingen fram for Kenneth som eget spørsmål. |

1. **Plan i strid med vedtak**
   - Ingen funnet.
   - `web-timeforing-plan.md:169-171` og vedtaket om beskrivelse stemmer. Koden avviker, ikke planen.
2. **Vedtatt, men ikke i planen**
   - At serveren skal håndheve sperren på sendt dag, er ikke planlagt: B93 sier gjenåpning, men `syncBatch` er ikke nevnt (`relay/inbox-kontrollor.md:9598`).
   - Ordbruken «attestert», ikke «godkjent», i timer-feilmeldinger har ingen planpost (`CLAUDE.md:97`).
3. **Kodet uten plan og vedtak**
   - `syncBatch` tillater sent→sent med innholdsskriving (`dagsseddel.ts:14611-14627`).
   - Overgangstabellen for attestant (`timerStatus.ts:62-92`) er definert, men ubrukt av serveren.

**De 2 viktigste avvikene**
1. **Beskrivelse kreves ikke i dagskort-modus på web og server.** Det bryter Kenneths vedtak 2026-12-04. Arbeideren kan sende dagen uten «hva gjorde du», så attestanten attesterer uten å vite hva timene gjelder. Telefonen krever beskrivelse, så de to flatene gir ulik regel.
2. **`syncBatch` skriver innhold på en sendt dag.** Serveren håndhever ikke låsen UI-et viser. Ventende linjer kan endres mens dagen ligger i attestantens kø, uten gjenåpning (forekomst: ikke målt).


## 5. Telefon og synk · GPS / tilstedeværelse

Målt i `SiteDoc-fabel` (= `origin/develop`, `bba55895`), 2026-12-06. Kun lesing. «lest, ikke kjørt» = funnet ved lesing av koden, ikke reprodusert.

### Telefon og synk

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| V19 overlapp PC↔mobil | Telefonens rader som overlapper PC-rader lagres som forslag på serveren; arbeideren velger (`timer-overlapp-pc-mobil-spec.md:59-71`) | «ingen av delene. den ansatte skal varsles → kunne lese begge og velge selv hvem som vinner» og «b» (`timer-overlapp-pc-mobil-spec.md:11-16`) | `lagreOverlappForslag` (`apps/api/src/routes/timer/dagsseddel.ts:2282`), kalt fra `syncBatch` (`:14910`, `:15393`); valg på web (`apps/web/src/components/timer/ForslagValgSeksjon.tsx`) og telefon (`apps/mobile/src/services/timerSync.ts:2074` `bekreftConflict`) | Ingen | (1) Står | Behold. |
| V19.5 attestering blokkert | Attestering blokkeres mens valget venter; lederens utvei er retur (`timer-overlapp-pc-mobil-spec.md:67`) | «2. blokkert» (`timer-overlapp-pc-mobil-spec.md:16`) | `krevIngenUavklartOverlapp` kaster PRECONDITION_FAILED (`dagsseddel.ts:2836-2850`) | Ingen | (1) Står | Behold. |
| V19.6 purring etter 3 dager | Push til arbeideren etter `OVERLAPP_PURRING_DAGER = 3` (`timer-overlapp-pc-mobil-spec.md:68`); status sier «A-6 purring utsatt, BACKLOG» (`:6`) | — | 0 treff på «purr» i `apps/api/src` og `apps/mobile/src` | Planen står i presens i tabellen, men er ikke bygget. Et forslag som aldri velges, blokkerer attesteringen til leder returnerer | (3) Tilpasses planen | Bygg purringen eller merk V19.6 som ikke bygget i tabellen. |
| V19.9 versjonssjekk pr. rad | Matrise R1–R12 / S1–S4 med `serverVersjon` og `endretLokalt` (`timer-overlapp-pc-mobil-spec.md:246-284`); status sier «V19.9-B … IKKE merget» (`:6`), helhetsplanen «UTKAST TIL GATE» (`timer-gps-helhetsplan.md:157`) | «det er mennesker som skal fylle ut → dersom systemet ikke finner ut av dette uten en perfekt måte å opprette ting på → da mangler systemet noe» (`timer-overlapp-pc-mobil-spec.md:246`) | `klassifiserSyncRader` (`apps/api/src/routes/timer/sync-versjon.ts:66-152`), kalt i `dagsseddel.ts:14804`; telefonen sender `serverVersjon`/`endretLokalt` (`timerSync.ts:1084-1085`) og restempler (`:510-526`, `:590-636`) | Koden er bygget; statusteksten i spec og helhetsplan er utdatert | (1) Står | Rett statuslinjene i spec og helhetsplan. |
| Sletting / tombstones | S1 slett, S2'/S4 → «slettet_telefon» (`timer-overlapp-pc-mobil-spec.md` V19.9 S1–S4) | — | Telefonen sender `slettedeIder` (`timerSync.ts:1147`), rydder etter svar (`:643-654`); serveren klassifiserer (`sync-versjon.ts:134-149`) | Ingen | (1) Står | Behold. |
| V19.8 offline-sammenligning | Telefonen viser begge versjoner også uten nett (`timer-overlapp-pc-mobil-spec.md:65`) | — | Offline-tekst og grunntekster (`apps/mobile/src/components/timer-detalj/DagskortSammenligning.tsx:143-148`, `:219-223`) | Ingen | (1) Står | Behold. |
| Sending fra telefon (M1) | Synken kontrollerer sendingen som `send` (`mobil-timeforing-plan.md:152`, `:304`) | — | `kontrollerSending` på sendte sedler i `syncBatch` (`dagsseddel.ts:15365-15367`, funksjonen `:3090`) | Ingen | (1) Står | Behold. |
| Sendt dag (R33-P) | [Gjenåpne]/[Start likevel]/[Avbryt]; attestert → «kontakt leder» (`vedtak-timer-web.md:309`) | «1, b og a for dagen som ikke kan avsluttes» (`vedtak-timer-web.md:310`) | `sendtGrenHandlinger` (`apps/mobile/src/utils/sendtDag.ts:92-97`), `sjekkSendtDatoVedStart` (`:109`) | Ingen | (1) Står | Behold. |
| `syncBatch` maskin-kobling | Maskin skrives bare via `syncBatch` (`mobil-timeforing-plan.md:148`) | Maskintimer knyttes til en timerad (`vedtak-timer-web.md:161`, Kenneth 2026-11-27 `:159`) | `krevKoblingVedFoering` brukes i `maskin.tilfoy` (`dagsseddel.ts:15693`), ikke i `syncBatch` (`:13782-15634`) | Maskintime fra telefonen kan lagres uten timerad på serveren; feil kort/underprosjekt i attestering | (2) Planlegges om | Kall `krevKoblingVedFoering` (eller tilsvarende) i `syncBatch` for maskinlinjer. |
| `syncBatch` tilleggskrav | Tilleggsoppsettet krever prosjekt / prosjekt og timerad (`vedtak-timer-web.md:185`) | «Andre trenger prosjekt og timerad» (`vedtak-timer-web.md:186`) | `krevTimeradForTilleggstype` (`dagsseddel.ts:3935`) kalles bare i `:9371` og `:9530`, ikke i `syncBatch` | Tillegg med krav om timerad kan komme inn fra telefonen uten timerad; vedtaket selv merker det 🔴 (`:187`) | (2) Planlegges om | Håndhev `prosjektkrav` i `syncBatch` med samme funksjon som web. |
| `syncBatch` byggeplass fra annet prosjekt | — | «timeradene til mennesket må også være knyttet til prosjekt og byggeplass» (`vedtak-timer-web.md:172`) | Byggeplass fra annet prosjekt settes stille til null med bare `console.warn` (`dagsseddel.ts:14520-14540`) | Arbeideren får ikke vite at byggeplassen forsvant; raden står uten byggeplass i attestering og rapport | (2) Planlegges om | Avvis eller meld tilbake til telefonen i stedet for stille null. |
| Pull-nettet for usendte linjer | Linje lagt til under synk skal overleve (`FUNKSJONSENDRINGER.md:42`, `5932f83f`) | «Bildet ble lastet opp men plutselig så ble tillegget borte i kortet» (`FUNKSJONSENDRINGER.md:42`) | Nettet dekker timer, tillegg og utlegg (`timerSync.ts:1403-1448`); maskin slettes ved pull (`:1638`, `:1946`) selv om `sheetMachineLocal` har `paaServer`/`sistEndretLokalt` | Samme race som tillegget kan fjerne en maskinlinje (lest, ikke kjørt) | (2) Planlegges om | Ta maskin med i pull-nettet etter samme mønster som `5932f83f`. |
| Bekreft dag: Fra/Til, pause, «Fortsett senere» | F1: Fra + dagsnorm, tallfelt pause, ingen mellomlagring (`mobil-timer-status.md:119`, rad 28 står 🔴) | «arbeider skal alltid kunne selv bestemme fra til, vi foreslår bare» (`vedtak-timer-web.md:274`); «jeg skal ikke ha noe mellomlagre og fortsette senere» (`:280`); «Ja, tallfelt som web» (`:283`) | `tilFraAntall` (`apps/mobile/app/timer/bekreft-dag.tsx:2310`), pause-tallfelt (`:2323`, `:2600-2609`), ingen `fortsettSenere`; datobytte beholder rettinger (`:1435-1437`) | Koden følger vedtaket; `mobil-timer-status.md` er målt før `7622293e` og står fortsatt 🔴 på rad 2, 7, 11, 20–23, 28, 34 | (1) Står | Mål `mobil-timer-status.md` på nytt mot `7622293e`. |
| S8 fravær i dagskort-modus | MD6: «🔴 Ikke bygget (S8…)» (`mobil-timeforing-plan.md:228`) | «Fravær kan føres i Bekreft dag i begge moduser, og dagskortet bør da få det samme.» (`mobil-timer-status.md:170`) | Dagskortets fravær er lesing (`apps/mobile/src/utils/dagskortFravaer.ts:1-16`); ingen fraværsvindu i `apps/mobile/app/timer/[id].tsx` | Arbeider i dagskort-modus kan ikke føre fravær i dagskortet på telefonen | (2) Planlegges om | Bygg D1-F som planlagt. |
| Reise på telefon under terskel og over midnatt | Web nå, «mobil egen runde» (`vedtak-timer-web.md:110-113`, `:120-122`) | «Reise under terskel registreres ikke som reise» og «web nå, mobil egen runde» (`vedtak-timer-web.md:111`); «programmet må bare finne en måte å registrere det på» (`:121`) | Telefonen lagrer reise under terskel som arbeidstid-reise (`apps/mobile/src/components/timer-detalj/ReiseKort.tsx:350-367`) og sperrer midnatt (`utenforDognet`, `:76`) | Telefonen fører annerledes enn web; reise over midnatt kan ikke føres på telefonen | (2) Planlegges om | Bestill mobilrunden med webens `løsReiseKort`/`delVedMidnatt` (grunnregel 5). |

### GPS / tilstedeværelse

| Tema | Planen sier (fil:linje) | Kenneth vedtok (ordrett + kilde) | Koden gjør (fil:linje) | Avvik | Vurdering | Anbefaling |
|---|---|---|---|---|---|---|
| Innsjekk-tidspunkt og offline | P1: `sjekkInn` tar tidspunkt fra klienten (`mobil-timeforing-plan.md:596`) | — | `sjekkInn` bruker `innsjekkTid: new Date()` (`apps/api/src/routes/mannskap.ts:217`); ingen kø på telefonen | Innsjekk uten nett tapes eller får servertid når nettet kommer | (3) Tilpasses planen | Bygg P1: klienttid + offline-kø. |
| Fra/til firma-isolert | Feltnivå-isolasjon (`apps/api/src/routes/mannskap.ts:16`); persondata-gjerder (`timer-gps-helhetsplan.md:350-383`) | — (CLAUDE.md-regel: «Sensitive felt som fra/til … er firma-isolert uansett modul») | `visTid = erSitedocAdmin \|\| segSelv \|\| deltArbeidsgiver` (`mannskap.ts:143-158`); `hentForProsjekt` bruker isolasjonen (`:309-345`) | Ingen | (1) Står | Behold. |
| 12 t auto-utsjekk | Lat utsjekk etter 12 t (`mannskap.ts:31-42`) | — | Samme sted, lazy ved lesing (`mannskap.ts:31-42`) | Ingen | (1) Står | Behold. |
| Besøk lokalt (L4-A) | Besøk synkes aldri; PSI aldri kilde (`timer-gps-lag3-4-spec.md` L4-A) | «GPS vegen fungerer bare hvis du starter ny dag når du kommer på jobb» (`timer-gps-helhetsplan.md:304`) | `apps/mobile/src/services/arbeidsdagBesok.ts:5-13` (lokal), `:26-31` (10 min, rydd 14 d) | Ingen | (1) Står | Behold. |
| Målt tid foreslår arbeidstid | Vedtak 17 (`timer-gps-helhetsplan.md:329`) | «målte tidspunkter (GPS-geofence, PSI-innsjekk/utsjekk) KAN foreslås for arbeideren, også for reisens slutt og arbeidstid. Arbeideren bestemmer alltid» (`timer-gps-helhetsplan.md:329`, `mannskap.md:353`) | Målt ankomst fra besøk (`apps/mobile/src/utils/maaltArbeidstid.ts:1-40`); velger i Bekreft dag med beregnet som forvalg (`bekreft-dag.tsx:2408-2500`) | Ingen målt avreise; PSI brukes ikke (vedtaket sier «KAN») | (1) Står | Behold; målt avreise og PSI-kilde tas med i G5/P1. |
| G5 geofence avreise/ankomst | 🟡 UTKAST, B1–B7, B9, B10 åpne (`timer-geofence-avreise-ankomst-spec.md:2`); G5 (`mobil-timeforing-plan.md:598`) | B113 «ja» → G5 (`timer-geofence-avreise-ankomst-spec.md:2`) | Ikke bygget: bare `expo-location` (`apps/mobile/package.json:41`), ingen `expo-task-manager`; ingen samtykkelogg i `packages/db/prisma/schema.prisma` | Ingen; planen sier selv utkast | (1) Står | Avklar B1–B7 før kode. |
| Byggeplass-kilde for timerad | Lagret → GPS → null, aldri første (`packages/shared/src/utils/standardByggeplass.ts:37-45`) | «velg fra gps hvis tilgjengelig, neste sist valgte, tredje, be bruker velge byggeplass» (`standardByggeplass.ts:55`, Kenneth 2026-11-15, gjelder byggeplassfilteret) | `velgTimerByggeplass` lagret → GPS → null (`standardByggeplass.ts:37-45`); telefon `byggeplassForNyRad` innlogget → GPS → null (`apps/mobile/src/services/nyTimerRad.ts:163-175`) | Rekkefølgen er lagret før GPS, vedtaket (22) sier GPS før sist valgte — men det gjelder filteret, ikke timeraden | (1) Står | Behold; be Kenneth bekrefte at (22) ikke gjelder timerad. |
| GPS-dagens aktivitetsforvalg | G4 som web (`mobil-timeforing-plan.md:485`) | «ja, følg web» — «dagens aktivitet, på ny dag firmaets standard «Anleggsarbeid» (`standardAktivitetId`)» (`vedtak-timer-web.md:262`) | Retting, ellers «Anleggsarbeid», ellers første (`apps/mobile/src/utils/dagsforslag.ts:1183-1189`), ikke `standardAktivitetId` (`packages/shared/src/utils/timerForvalg.ts:15-24`); aktiviteter hentes uten `organizationId` (`apps/mobile/src/services/dagsforslagInput.ts:109-113`) | Ikke dagens aktivitet; kan foreslå et annet firmas aktivitet (lest, ikke kjørt) | (2) Planlegges om | Bruk `standardAktivitetId` + dagens aktivitet og filtrer på firma. |
| Manuell ny rad: aktivitet | Som web (grunnregel 5, `vedtak-timer-web.md:25-27`) | «Ikke «sist brukt på prosjektet».» (`vedtak-timer-web.md:262`) | `sistBrukteRadvalg`: aktivitet = sist brukt på prosjektet (`apps/mobile/src/services/nyTimerRad.ts:37-80`) | Vedtaket nevner GPS-dagen; ny rad bruker regelen vedtaket avviser | (2) Planlegges om | Bruk samme forvalg som web i ny rad. |
| Lag 1 (V13, H21, V16, V6, V17) | V1–V17 (`timer-gps-helhetsplan.md:138-155`) | — | H21 prosjektarv fjernet (`apps/api/src/services/reisetidMatrise.ts:114`); polygon/geofence (`packages/shared/src/utils/sted.ts:41-50`); `normKilde`/`pauseReferanse` (`packages/db/prisma/schema.prisma:487`, `:491`) | Ingen | (1) Står | Behold. |
| V1/V2 reisetid aldri overtid | V1 (`timer-gps-helhetsplan.md:138`) | — | `erReise` ekskludert (`packages/shared/src/utils/overtidsgrunnlag.ts:89-91`); `reisetidTellerOvertid` står i skjemaet, leses ikke (`schema.prisma:474`) | Kolonne venter på steg 2 i to-stegs-policy | (1) Står | Drop kolonnen i neste release. |
| G3/B91 merke for GPS-tid | Merke «foreslått»/«rettet» i attesteringen for tid fra GPS-dagen (`vedtak-timer-web.md:260`) | «B91 ok behold» (`vedtak-timer-web.md:260`) | `tidKilde` vises bare på reiserader (`apps/web/src/components/attestering/ReiseRadMerke.tsx:98-102`) og i rapport (`TimerRapportDetaljer.tsx:174-175`) | Attestanten ser ikke at arbeidstid kom fra GPS | (3) Tilpasses planen | Vis merket også på arbeidsrader. |
| Lag 4 mellom-etapper (V4/V9) | `mellom` og etapper i L4 (`timer-gps-helhetsplan.md:350-383`) | — | 0 treff på `'mellom'` i `dagsseddel.ts` | Ikke bygget | (3) Tilpasses planen | Behold i planen; merk «ikke bygget». |
| Persondata i attestering på tvers av prosjekt | L4-C lukker persondata-gjerdet (`timer-gps-lag3-4-spec.md:470`) | **Kenneth 2026-12-06:** «dette er ok. prosjektlederen er i samme firma som arbeidstaker og attestering av arbeideresn timer må sess i sin helhet.» (`vedtak-timer-web.md` § Dagsvisningen pkt 8) | `hentTilAttesteringFirma` velger sedel når én rad er i prosjektene (`dagsseddel.ts:10253`), tar alle rader uten `projectId`-filter (`:10268`); navn skjules (`:10374-10379`) | Ingen. Firma-grensen holder: køen og detaljen krever rett i sedelens firma (`attesteringsOmfang`, `attesteringsFirmaer`, `dagsseddel.ts:338-405`) | (1) Står | Behold. Attesterings-gjerdet tas ut av L4-C (rettet i `timer-gps-helhetsplan.md` og `timer-gps-lag3-4-spec.md`). |
| V20/V21/V22 | V20–V22 (`timer-gps-helhetsplan.md:158-160`) | «V20 = B» (`timer-overlapp-pc-mobil-spec.md:284`) | V21 på telefon (`apps/mobile/src/components/timer-detalj/TimerSeksjon.tsx:175`, `:569`); V22 på web (`apps/web/src/app/dashbord/timer/[id]/page.tsx:283`, `:1138`, `:4585`) | Ingen | (1) Står | Behold. |

### 1. Plan i strid med vedtak

- `timer-gps-lag3-4-spec.md:549` K12(a) «reise er regel, ikke valg» står i tabellen, mot `vedtak-timer-web.md:263` (GPS-reise kan fjernes, «+ Reise» på GPS-dagen; erstatter K12(a)). `:178` i samme spec merker den erstattet, `:549` ikke.
- `timer-gps-lag3-4-spec.md:579` «pause (0–120)» mot `vedtak-timer-web.md:282-283` («Ingen øvre grense», «Ja, tallfelt som web»).
- `mobil-timer-status.md:116-117` S7 «❓ → S7» / «står åpen» mot `vedtak-timer-web.md:263` (besvart).

### 2. Vedtatt, men ikke i planen

- Pull-nettet skal beskytte linjer lagt til under synk (Kenneth 2026-12-05, `FUNKSJONSENDRINGER.md:42`). `mobil-timeforing-plan.md` beskriver ikke nettet, og maskin er ikke med.
- `syncBatch` skal håndheve tilleggskrav og maskin-kobling (`vedtak-timer-web.md:161`, `:185`). `mobil-timeforing-plan.md:148` (MP3) sier at alt går gjennom `syncBatch`, men ikke at kravene gjelder der.

### 3. Kodet uten plan og vedtak

- GPS-dagens aktiviteter hentes uten firmafilter (`apps/mobile/src/services/dagsforslagInput.ts:109-113`).
- Ny rad på telefonen foreslår «sist brukt på prosjektet» som aktivitet (`apps/mobile/src/services/nyTimerRad.ts:37-80`); web og vedtak (`vedtak-timer-web.md:262`) sier noe annet.
- Stille nulling av byggeplass i `syncBatch` (`apps/api/src/routes/timer/dagsseddel.ts:14520-14540`), bare `console.warn`.

### De 2 viktigste avvikene

#### Telefon og synk
1. **`syncBatch` håndhever ikke vedtatte koblinger** (maskin–timerad, tilleggskrav) og nuller byggeplass stille. Konsekvens: telefonen kan levere maskintimer og tillegg som web ville avvist. Attestant og lønn får linjer på feil kort eller uten byggeplass, uten at arbeideren får beskjed.
2. **Pull-nettet dekker ikke maskin.** Konsekvens: en maskinlinje lagt til mens dagen synkes kan forsvinne fra telefonen, slik tillegget gjorde 2026-12-05 (lest, ikke kjørt).

#### GPS / tilstedeværelse
1. **GPS-dagens aktivitetsforvalg følger ikke web og filtrerer ikke på firma** (vedtak «ja, følg web»). Konsekvens: arbeideren får feil aktivitet foreslått, i verste fall et annet firmas aktivitet, og må rette hver dag.
2. ~~**Prosjektleder ser rader fra andre prosjekter på samme sedel i attesteringen (L4-C ikke gjort).**~~ Besvart 2026-12-06: riktig innen firmaet. Innsjekk krever i tillegg nett og bruker servertid (P1 ikke bygget). Konsekvens: persondata (tid og prosjekt) lekker mellom prosjekter. Innsjekk uten dekning gir feil eller manglende tid.
