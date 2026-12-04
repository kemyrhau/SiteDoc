---
name: mobil-timer-status
description: Status for timeføringen på telefonen mot web 2026-12-04 — tapte vedtak (Kenneths ord som ikke står i vedtaksfila), vindu for vindu web · mobil · plan · vedtak, forslag fra den nye koden og spørsmål til Kenneth. Bare Timer-modulen.
sist_verifisert_mot_kode: 2026-12-04 (develop @ `e52add58`; lest, ikke kjørt; svar og vedtak rettet etter develop @ `28a27c12`)
eier: fabel — orkestrator fører vedtakene i vedtak-timer-web.md
status: 🟡 2026-12-04 — leveranse på Kenneths ordre 2026-12-03 («Be fabel ta en statusoppdatering. hvor står koden nå -> be fabel oppdatere sin plan»), avgrenset til Timer-modulen («be fabel fokusere på timer modulen»). Rettet samme dag etter Kenneths svar 2026-12-04 (S1–S5 besvart, grunnregel 5). Ingenting er bestilt.
---

# Timeføring på telefonen — status mot web (2026-12-04)

> **Kenneth 2026-12-03, ordrett:** *«Vi har web --> dagens sannhet for hvordan vi utvikler mobilappen -->vi har fabels
> plan for mobil -->Vi har mine vedtak som jeg har besvart -> nå er det mange vedtak som er gått tapt fordi du ikke har
> fulgt samarbeidsregler --> Vi har koden for web og mobilapp -> mobilappen skulle utvikles til å speile web. jeg ga deg
> friheten til å utvikle appen til å være mer effektiv enn fabels plan Be fabel ta en statusoppdatering. hvor står
> koden nå -> be fabel oppdatere sin plan. kanskje den nye koden gir han noen gode forslag. når fabel er ferdig -> da
> vurderer vi hvordan vi fortsetter»*

Målt mot develop @ `e52add58`: lest, ikke kjørt. Planen er rettet til samme kode ([mobil-timeforing-plan.md](mobil-timeforing-plan.md),
revisjon 4). Kodeord står ved hver linje. Forkortelser: `BD` = `apps/mobile/app/timer/bekreft-dag.tsx` ·
`M/` = `apps/mobile/` · `W` = `apps/web/src/app/dashbord/timer/[id]/page.tsx` · `D` = `apps/api/src/routes/timer/dagsseddel.ts` ·
`SK/` = `packages/shared/src/utils/`.

| Markør | Betyr |
|---|---|
| ✅ | Mobil = web |
| 🔴 | Mobil avviker fra web eller fra vedtak |
| 🟢 | Mobil bevisst annerledes eller mer effektiv, med Kenneths hjemmel (vist i linja) |
| ❓ | Uavklart; Kenneth har ikke sagt det |

**Hjemmel for 🟢:** Kenneth 2026-12-03 kl. 01:13 *«Ikke endre web sin måte å registrere timer. Det er mobilen vi skal
effektivisere og jobbe nærmere web sin registrering»* og kl. 01:14 *«Endringer på web skal verifiseres av meg via
testpanelet. Timeendring på mobil kan agenten optimalisere»*. **Grunnregel 5** (Kenneth 2026-12-04): *«Hvor vanskelig er det å
lage tilsvarende kode som på web -> men beskjeden -> gjør gjerne ting mer effektivt.»* Der web har en regel, bruker
telefonen webens kode; færre trykk og føring uten nett er godtatt, et annet resultat enn web er ikke.

**Navnekollisjon:** «R33-F» brukes om forklaringslinja på stengt kort (`b2ff28af`, merget) og om `fix/r33-fra-til-alltid`
(`3bb42fe6`, w1, på vent). «R33-B» brukes om beskrivelsen på web (`3e2439dc`, merget) og om `feat/r33-be-om-retur`
(`e0307853`, w5, på vent). Her brukes branchnavnet for de to som står på vent.

## 1. Tapte vedtak — Kenneths ord som ikke står i vedtaksfila

> ✅ 2026-12-04: TV1–TV10 og TV12–TV15 er ført i [vedtak-timer-web.md](vedtak-timer-web.md) av orkestrator (Grunnregler 5–6, § Retur av dag 1, 2, 5, 6, § Fra og Til i Bekreft dag 1–3, § Del opp, § Overtid). TV11 («Alle fire») var en bestilling, ikke en regel; R33-T står i FUNKSJONSENDRINGER.

Kilder: orkestrators transkript `20399ade-…jsonl`, også meldinger lagt i kø (`queue-operation`), og testpanelet
`relay/testrunder/runde-28…37*.json`. Klokkeslett i norsk tid (kildene har UTC, +1 t). Orkestrator har ført dem i
[vedtak-timer-web.md](vedtak-timer-web.md) (`6aae2466`, 2026-12-04). Tabellene viser tilstanden da de ble funnet.

### 1a. Ikke ført noe sted

| # | Når | Spørsmålet | Kenneths ord | Koden i dag |
|---|---|---|---|---|
| TV1 | 03.12 kl. 23:25–23:27 | Ingen; Kenneth om knappen i Bekreft dag under test | «[Fortsett senere] -> dette er jo ingen logisk forklaring på hva som skjer» · «fortsett sener kan bety -> mellomlagre -> fortsette registrering og lagring senere» · «**jeg skal ikke ha noe mellomlagre og fortsette senere.** jeg skal ha det slik at når et tidspunkt fra settes -> foreslå + dagsnorm» | 🔴 Bare andre halvdel er ført (vedtak § Fra og Til i Bekreft dag). Knappen finnes: `t("timer.bekreftDag.fortsettSenere")` med `fortsettSenereHint` i `BD`; utkastet lagres i `prosjektkort_utkast_local`. Bygget 2026-11-13 (`1499458a`) fordi «Ikke nå» forkastet endringer i stillhet. Ordene stod mot en levert funksjon → S1, besvart 2026-12-04 |
| TV2 | 03.12 kl. 23:19 | Ingen; skjermen ble tom i Bekreft dag | «Denne funksjonen liker jeg ikke. Denne blokerer jo helt arbeiderens egne valg. Hvem har sakt at arbeidet skal vare mer enn 3 timer?» | 🔴 Ført bare med ordene fra samme kveld i vedtak § Fra og Til. Det finnes ingen 3-timersgrense: Fra lå etter Til, og `erTomtForslag` (`M/src/utils/bekreftDag.ts`) skjulte redigeringen. Rettingen `fix/r33-fra-til-alltid` står på vent |
| TV3 | 02.12 kl. 17:55 | «Del opp»-vinduet deler bare tid og maskin; utlegg og reise flyttes for hånd etterpå | «dette er ok, ingen endring» | ✅ Web som før. Telefonen har ikke «Del opp» (M5); M5 skal følge dette |
| TV4 | 02.12 kl. 17:55 | Når kort B etter «Del opp» bytter prosjekt, følger reisen kortet med de gamle tidene; kjøretiden regnes ikke om | «dett er også ok.» | ✅ Web som før. Vedtak § Reisevinduet pkt 18 (vindu med ny kjøretid når et prosjektkort bytter prosjekt) nevner ikke kort B etter «Del opp» |
| TV5 | 02.12 kl. 17:55 | «Skal attestantens «Rediger sedel» bli som den er, eller vil du ha den gjennomgått?» | «dersom attestanten ikke kan bruke del opp -> da må vi se på den på nytt.» | ✅ Attestanten har «Del opp» (`20ebb14f`); vilkåret er ikke utløst |
| TV6 | 03.12 kl. 00:25 og 00:26 | Ingen; krav til testagentens måling i runde 33 | «en av de tingene agenten må måle -> tar det unødvendig mange trykk og endre/lagre timer» · «agenten må også måle om vinduer skjules av tastatur» | ✅ Målt i runde 33 steg 4 og rettet i R33-T (`84a20ef6`). Ikke ført som fast krav; planen § 0 pkt 8 tar det inn |
| TV7 | 03.12 kl. 01:00 | «Overtid uten art: skal testfirmaet rettes (anbefalt), eller skal Timelønn være forvalgt?» | «Rett testfirmaet» | ✅ Testfirma AS rettet på lokaltest (testagentens rapport i `inbox-orkestrator.md`). «Timelønn forvalges ikke» er ikke ført. Prod-firmaet SITEDOC MYRHAUG hadde 26.11 overtidsartene uten `overtidsnivaa` (`inbox-web-timer-w1.md`); da viser telefonens timeradvindu verken deling eller tekst (§ 2, rad 9) |

### 1b. Ført i plan, FUNKSJONSENDRINGER eller BACKLOG, men ikke i vedtaksfila

| # | Når | Spørsmålet | Kenneths ord | Ført i | Koden i dag |
|---|---|---|---|---|---|
| TV8 | 03.12 kl. 01:13 | Ingen (rett etter beskrivelsesregelen) | «Ikke endre web sin måte å registrere timer. Det er mobilen vi skal effektivisere og jobbe nærmere web sin registrering» | Plan § 0 pkt 8 og § 3.4 | Grunnregel; hører hjemme i vedtaksfilas Grunnregler |
| TV9 | 03.12 kl. 01:14 | Ingen | «Endringer på web skal verifiseres av meg via testpanelet. Timeendring på mobil kan agenten optimalisere» | FUNKSJONSENDRINGER (R33-T-raden), plan § 0 pkt 8 | Grunnregel; hjemmelen for 🟢 i § 2 |
| TV10 | 02.12 kl. 23:13 | «skal en attestert linje også stenges i dagskort-modus på telefonen nå?» | «ja» | Plan § 6 (M2-raden) | ✅ `e1c4ba61` (M2 S3) |
| TV11 | 03.12 kl. 00:46 | «Hvilke av forslagene 1–4 fra runde 33 skal bestilles?» (tastatur, reiselinje i feil kort, for mange trykk, Hjem) | «Alle fire» | FUNKSJONSENDRINGER | ✅ Timer-delen: R33-T `84a20ef6` |
| TV12 | 02.12 kl. 16:52 (testpanel runde 28 steg 0) | Attestert linje stengt | «ved retur av linjer, må vi returnere hele dagen.» | Vedtak § Retur av dag, med ordene fra 03.12 | ✅ R33-L (`c92860f6`, `e5d6ae02`, `6d4a14f4`); den første kilden mangler i vedtaket |
| TV13 | 03.12 kl. 10:35 | Forklaringslinje på stengt kort når dagen er returnert | «Ja, bestill den, vent på R33-T» | FUNKSJONSENDRINGER (`b2ff28af`) | ✅ Telefonen (`kortStengtNokkel`); web har ingen tekst (S6 avgjort: web endres ikke) |
| TV14 | 03.12 kl. 22:04 | Teksten «1 rader venter på attestering» | «Godkjent, rett teksten og merge» | FUNKSJONSENDRINGER | ✅ Merget |
| TV15 | 03.12 kl. 22:31–22:34 | Normal dag ved tidlig oppmøte eller sen avslutning | «hvis arbeideren er på oppmøtested og trykker start dag, og er på oppmøtested og trykker avslutt dag, da er dette en sterk indikator på at dette er rett tid» · «la oss beholde slik det er i dag. men legg dette som en backlogg. jeg må drøfte dette med firma» | BACKLOG B124 | ✅ Uendret, som vedtatt |

## 2. Status — hvor står koden nå

Én linje pr. vindu eller funksjon. «Plan» viser til [mobil-timeforing-plan.md](mobil-timeforing-plan.md), «Vedtak» til
[vedtak-timer-web.md](vedtak-timer-web.md).

### 2.1 Dagslista og dagen

| # | Vindu / funksjon | Web i dag | Mobil i dag | Plan | Vedtak | |
|---|---|---|---|---|---|---|
| 1 | Dagslista | Tabell: dato, prosjekt, aktivitet, timer, status, «Korrigert av», lenken «Slettet og korrigert» (`timer/mine/page.tsx`) | Dato, timer, status, antall rader, beskrivelse (`M/src/components/DagsseddelListe.tsx`); filtre og sum pr. aktivitet på egen skjerm «Mine timer» (`M/app/timer/mine.tsx`) | § 11 skjerm 1 (prosjekt, aktivitet, «Korrigert av») | — | 🔴 prosjekt, aktivitet, «Korrigert av» og «Slettet og korrigert» mangler · 🟢 ingen filtre i lista |
| 2 | Tallformat | `formaterTimer` (`SK/tallformat.ts`, S0) | Tre egne: `toFixed(2)` (lista, dagskortet), `formatKortTall` (`M/src/lib/prosjektkortMobil.ts`), lokal `formaterTimer` (`TimerSeksjon.tsx`) | GJ4, S0 ✅ | B117 | 🔴 |
| 3 | Ny dag | «+ Registrer timer» lager forhåndsutfylt kort på stedet (`RegistrerTimerKnapp`) | Prosjektkort-modus: «+» åpner Bekreft dag; dagskort-modus: timeradvinduet (`DagsseddelListe.tsx` `onPluss`) | MK6, M4 | — | 🔴 ulik vei (M4 gjenstår) |
| 4 | Kort nr. 2 | «+ Registrer timer · neste jobb» i dagen (`timer.prosjektkort.registrerTimer`) | «+ Nytt prosjektkort» åpner Bekreft dag med låst dato (`prosjektkort.tsx` `onNyttKort`) | MK6, M4 | — | 🔴 (M4) |
| 5 | Kortets hode | Prosjekt, byggeplass, klokke fra–til, reisetid, underprosjekt, merkene «Returnert», «Attestert», «Mangler beskrivelse», A/B (`JobbKortRamme`) | Prosjekt, byggeplass, underprosjekt, «Tillegg N», «Utlegg N» (`kortHode` i `ProsjektkortDagsoversikt.tsx`); status pr. linje | B92/AK1, § 11 | Telefonplanen pkt 2: aktivitet pr. timelinje, ikke i hodet | 🔴 klokke, reisetid, status i hodet mangler · ✅ aktivitet pr. linje som web |
| 6 | Dagssum | Én sumlinje: «Arbeid X t av N t» · maskin · reise · «sum i dag» = arbeid + reise (`sumlinjeDag`, `SK/prosjektkort.ts`) | Nederst «Sum i dag» = arbeid + fravær (`dagSumTimer`, `M/src/utils/dagsoversikt.ts`) + `DagstotalBanner` øverst | B121 A (én sumlinje som web) | B92, B121 A; grunnregel 5 | 🔴 → S3 avgjort: som web (AK1) |
| 7 | Kortrekkefølge | `grupperPaaKort` i shared (fraTid, createdAt, kortId) | Egen `grupperPaaKort` (`M/src/utils/dagsoversiktRader.ts`; fraTid, indeks) | GJ1 | — | ✅ i praksis · ❓ to kopier |
| 8 | Dagskort-modus: grupper | Gruppe pr. prosjekt, «+ Legg til prosjekt» | Samme (`ProsjektGruppe`), standardprosjektet først | MD1 | — | ✅ |

### 2.2 Registreringsvinduene

| # | Vindu / funksjon | Web i dag | Mobil i dag | Plan | Vedtak | |
|---|---|---|---|---|---|---|
| 9 | Timerad | `TimerRadDialog`: lønnsart, antall, Fra/Til, matpause, beskrivelsesregel, overtid deles automatisk; «mangler overtidsart» vises (`timer.overtidForslag.manglerArt`) | `TimerRadModal` (`TimerSeksjon.tsx`): det samme; overtid deles automatisk i dagskort, «Del»/«Hele raden» i prosjektkort; **ingen tekst når firmaet mangler overtidsart** | § 9.2 | Dagskort pkt 8 | ✅ · 🟢 prosjektkortets knapper (pkt 8) · 🔴 overtidsart mangler i stillhet |
| 10 | Beskrivelseskrav | Bare prosjektkort-modus (`beskrivelsePakrevd`, server `kontrollerSending`) | Begge moduser (`kreverBeskrivelse`, `M/src/utils/beskrivelseRegel.ts`) | § 3.3, W-BESK | § Beskrivelse: begge moduser, web og telefon (S4) | ✅ telefon · 🔴 web (W-BESK, testpanel) |
| 11 | Arv av beskrivelse | Kort uten tekst passerer når et hvilket som helst kort i kombinasjonen har tekst, også et senere (`jobberSomManglerBeskrivelse`) | Arver bare fra et tidligere kort; tomt kort 1 sperrer (`jobberUtenBeskrivelse`) | § 3.3, M4 | § Beskrivelse pkt 2: «følg web» (S5) | 🔴 telefonen bytter til `jobberSomManglerBeskrivelse` |
| 12 | Maskin | Antall timer, aldri fra–til, «høyst»; underprosjekt arves fra timeraden (`effektivEco`); vare på maskinen | Antall og «høyst», men fortsatt Fra/Til og mengde (`MaskinSeksjon.tsx` `FraTilTidFelt`); fritt underprosjekt i dagskort; ingen vare på maskinen | § 9.2, B98 ja, M3 | Dagskort pkt 7 🔴 | 🔴 |
| 13 | Vare | Begge moduser, koblet til timerad | Prosjektkort og Bekreft dag; dagskort bare lesing (`VareforbrukLesListe`) | MD4, D1 | Dagskort pkt 2 | ✅ prosjektkort · 🔴 dagskort |
| 14 | Tillegg | Nedtrekk; «Ingen» uten prosjekt; timeradvelger i dagskort (`TimeradVelger`) | Knapper ved høyst sju valg (R33-T, `TILLEGG_KNAPPER_MAKS`); kortet er koblingen i prosjektkort; ingen timeradvelger og ingen «Ingen» i dagskort | § 9.2, B94 nei | Dagskort pkt 3, 10 🔴 | 🟢 knappene · ✅ prosjektkort · 🔴 dagskort |
| 15 | Utlegg | Kvittering merkes som mangler; timerad og «uten prosjekt» i dagskort | Kvittering påkrevd (`kreverKvittering`); ingen timerad og ingen «uten prosjekt» i dagskort | B95 ja (står 2026-12-04) | Dagskort pkt 3, 4 🔴; Telefonplanen pkt 1 | 🟢 kvittering · 🔴 dagskort |
| 16 | Reise (manuell) | `ReiseKort`: Tur/Retur, overføring, «Annet sted»; Fra/Til/antall redigerbare; midnattsdeling; uten kjøretid; «Før som reisetid likevel» under terskel; «Hva gjorde du?»; uten prosjekt i dagskort | `ReiseKort` (mobil): Tur/Retur, overføring, annet kontor, underprosjekt; Fra/Til bare uten oppmøtested (O22); **med oppmøtested ignoreres arbeiderens valg** (`manuellReiseInput`), under terskel lagres som arbeid; ingen midnattsdeling, uten kjøretid, «Annet sted» eller «Hva gjorde du?»; bare prosjektkort-modus | § 9.2, M3 | Reisevinduet pkt 4, 5, 20, 23, 28 | 🔴 (pkt 20 og 23: «mobil i egen runde») · ✅ O22 |
| 17 | Reise i dagskort-modus | `ReiseKort` i begge moduser | Finnes ikke (`ProsjektGruppe` har ingen reise) | MD3, D1 | Dagskort pkt 4 🔴 | 🔴 |
| 18 | Fravær | Føres ikke på web | «+ Fravær» i prosjektkortet og Bekreft dag, også når firmaet bruker dagskort-modus (`BD`, ingen modussjekk) | § 3.2 | Dagskort pkt 6 ❓ | 🟢 · ❓ → **S8** |
| 19 | «Del opp» | Kort A og B, «↶ Angre», fordeling (`DelOppVindu`) | ✂-splitt pr. rad (`SplittRadModal`); «Del til eget kort» i Bekreft dag | § 9.6, M5 | § Del opp; Telefonplanen pkt 4: tillegg, utlegg og vare blir i kort A | 🔴 (M5) |

### 2.3 Bekreft dag (bare telefon; nærmeste på web er «Arbeidstid i dag», R33-K)

| # | Funksjon | Web i dag | Mobil i dag | Plan | Vedtak | |
|---|---|---|---|---|---|---|
| 20 | Fra/Til for dagen | Tekst, låst (R33-K `abcf811c`) | Redigerbare; Til ved manuell start = firmaets slutt (`manuellDag.ts`), ikke Fra + dagsnorm | F1 (§ 6) | § Fra og Til pkt 1 og 2: Til = Fra + dagsnorm | 🔴 `fix/r33-fra-til-alltid` på vent |
| 21 | Tomt forslag | — | Fra etter Til eller «fjern arbeid» uten reise skjuler hele redigeringen (`erTomtForslag`); GPS-dag ender i «Avslutt dag» | — | § Fra og Til 🔴 | 🔴 samme retting |
| 22 | Pause | Fritt tall ≥ 0; serveren har ingen øvre grense (`pauseMin` `min(0)`) | Steg 15 min, høyst 120 (`PAUSE_STEG`, `PAUSE_MAKS` i `BD`) | F1 (§ 6) | § Fra og Til pkt 4: tallfelt som web, 30 min fra 4 t etter start (S2) | 🔴 |
| 23 | ±15/±60 og datobytte | Datobytte beholder en pause brukeren har endret (`pauseManueltEndret`, `timer/ny/page.tsx`) | Nullstiller alle rettinger for alle datoer: Fra/Til, pause, overtid, lønnsart pr. linje, fjerninger (`perDato: undefined` i `BD`) | — | Grunnregel 2 | 🔴 |
| 24 | Overtid og lønnsart pr. linje | Auto-deling i timeradvinduet | Lønnsart pr. linje, «Overtid fra» ±, nivåknapper; linje uten lønnsart sperrer Bekreft (`manglerLonnsart`) | — | — | 🟢 mer kontroll for arbeideren |
| 25 | GPS-reise | — | Kan rettes og angres, men ikke fjernes; søppelkassa bare på overføring | G2 | K12(a) i `timer-gps-lag3-4-spec.md` mot Kenneth 2026-11-21 | ❓ → **S7** |
| 26 | «+ Reise» | — | Bare manuell modus; en GPS-dag uten foreslått reise må føre den etter lagring | — | — | ❓ (følger S7) |
| 27 | Sendt dag (R33-P) | — | [Gjenåpne sedelen] / [Start likevel] / [Avbryt]; [Gjenåpne og lagre timene]; [Vent på retur] / [Avslutt dag uten timer] (`sendtDag.ts`) | MS1, MS8 | § Dagen som ikke kan avsluttes ✅ | ✅ |
| 28 | «Fortsett senere» | — | Lagrer utkast lokalt (`prosjektkort_utkast_local`) | MS7, F1 | § Fra og Til pkt 2: meldingen og knappen ut, utkastet beholdes (S1, S1b) | 🔴 knappen står · ✅ utkastet |

### 2.4 Status, retur og sending

| # | Funksjon | Web i dag | Mobil i dag | Plan | Vedtak | |
|---|---|---|---|---|---|---|
| 29 | Attestert linje | Stengt; ingen blyant eller søppelkasse (`radLaast`, `kortHarLaastLinje`) | Stengt; trykk åpner lesevindu (`erLinjeStengt`, `linjeTrykk` i `M/src/utils/radStatus.ts`) | MP8 | B93, B120 A | ✅ · 🟢 lesevinduet (B120 A) |
| 30 | Stengt kort | Knappene skjult, ingen tekst | Forklaringslinje (`kortStengtNokkel`) | M2 | § Retur av dag pkt 6 (TV13) | 🟢 · S6 avgjort: web endres ikke |
| 31 | Retur | Hele dagen, alle linjer åpne (R33-L); fanen «Til retting» (R33-R) | Samme server; banner på hver returnert dag, også uten kommentar | MP20 | § Retur av dag ✅ | ✅ · 🔴 liten: banner uten kommentar |
| 32 | «Be om retur» | Ikke i develop | Ikke i develop | — | § Retur av dag pkt 4 🟡 | 🟡 `feat/r33-be-om-retur` på vent |
| 33 | Gjenåpne | Grået ut på forhånd ved attestert linje (`timer.gjenaapne.laastAttestert`) | Sier fra først etter kallet (`GjenaapneKnapp.tsx`); to kopier (prosjektkort, dagskort) | MP20 | — | 🔴 |
| 34 | Slett dag | Bare utkast (`SLETT_BARE_UTKAST`, S1) | Knappen står også på returnert dag og feiler alltid (`slettSedel`) | MP19 | S1 | 🔴 hull |
| 35 | Send | `send`: arbeidslinje og beskrivelse | Status settes lokalt; synken kontrollerer som `send` (`kontrollerSending`, M1); appen sperrer også for normtak og fraværsbeskrivelse | MP7 | B90 | ✅ · 🟢 ekstra sperrer |
| 36 | Kostnad på rett kort | Kortets id med linja | Kortets id fra kortskjermen (M8 `30025a60`); ny dagskort-rad får ikke eget kort lokalt | MK5, D1 | W-B116 (B116 nei) | ✅ prosjektkort · 🔴 dagskort (D1) |
| 37 | Uten nett | Krever nett | Liste, dag og sending virker; gjenåpne, endre synket vare og slette returnert dag krever nett | UN1–UN3 | CLAUDE.md («MÅ fungere offline») | 🟢 |

**Telling (37 linjer):** 🔴 på 25, ❓ på 4, 🟢 på 10, ✅ på 14, 🟡 på 1. En linje kan ha flere markører.

## 3. Forslag fra den nye koden (ingen er bestilt)

Rangert etter hva som hindrer arbeideren mest. **Vedtatt** = Kenneth har svart 2026-12-04 ([vedtak-timer-web.md](vedtak-timer-web.md)); **hull** = koden
bryter et vedtak eller en regel; resten er mobil-optimalisering (grunnregel 6) som trenger orkestrators bestilling.
Leveransene står i [mobil-timeforing-plan.md](mobil-timeforing-plan.md) § 6.

| # | Forslag | I dag | Ved ja | Ved nei | Anbefaling |
|---|---|---|---|---|---|
| F1 | **Vedtatt + hull:** Bekreft dag (leveransen F1): Fra føres og Til = Fra + dagsnorm, alltid redigerbare (`fix/r33-fra-til-alltid` @ `3bb42fe6`); «Fortsett senere» ut, utkastet beholdes; pausen tallfelt som web (30 min fra 4 t etter start, ingen ±15 og 120-tak). Hull: datobytte og ±15/±60 beholder rettingene (grunnregel 2) | Arbeideren kan bli stående fast (rad 21); rettinger forsvinner uten melding (rad 23); pausen 0–120 i steg på 15 (rad 22) | Som vedtatt | — | Bygg. Vedtatt § Fra og Til pkt 1, 2, 4 |
| F2 | **Hull:** Skjul «Slett» på returnert dag på telefonen, som web | Knappen feiler alltid (rad 34) | Knappen vises bare på utkast | En knapp som aldri virker | Ja. Én linje |
| F3 | **Vedtatt:** beskrivelse i begge moduser på web og server (W-BESK, testpanel); telefonen godtar tomt kort 1 når en senere tekst dekker det (`jobberSomManglerBeskrivelse`, M4) | Web krever bare i prosjektkort-modus (rad 10); telefonen sperrer tomt kort 1 (rad 11) | Som vedtatt | — | Bygg. Vedtatt § Beskrivelse pkt 2 og innledningen |
| F4 | Grå ut «Gjenåpne» på forhånd ved attestert linje, med webens tekst; én knapp i stedet for to kopier | Feilen kommer etter kallet (rad 33) | Arbeideren ser hvorfor før trykket | Som i dag | Ja (grunnregel 5: webens regel) |
| F5 | Ett tallformat: telefonen bruker `formaterTimer` fra shared | Tre formater (rad 2) | Samme tall som web overalt | Ulike tall på samme dag | Ja. B117 og S0 er vedtatt |
| F6 | Tekst i timeradvinduet når firmaet mangler overtidsart, som web | Overtiden blir timelønn uten melding (rad 9) | Arbeideren ser at firmaet må sette opp overtidsart | Stille feil i firma uten oppsett | Ja (grunnregel 5). Gjelder prod-firmaet (vedtak § Overtid) |
| F7 | Dagssum som web: én sumlinje øverst, arbeid + reise (`sumlinjeDag`) | Ulik betydning (rad 6) | Samme sum på PC og telefon | Avvik fra B121 A | Ja, i AK1. Avgjort av B121 A og grunnregel 5 (S3) |
| F8 | Ta i bruk shared `grupperPaaKort` på telefonen | To kopier med ulik tie-break (rad 7) | Samme kortrekkefølge alltid | Kan drive fra hverandre | Ja, i M4 |

**Rekkefølge etter F1–F3:** planen § 6 står: M3 + G1 → M4 (+ AK1) → D1 → M5 → M6/M7 → G2 → G4 → P1 → G3 → G5.
G4 forvalger som web (Telefonplanen pkt 5), M5 deler som web (pkt 4).

## 4. Spørsmål til Kenneth

Vedtaksfila og transkriptet er sjekket før hvert spørsmål. Der web har en regel, er spørsmålet avgjort etter grunnregel 5
og stilles ikke.

| # | Gjaldt | Status |
|---|---|---|
| S1 | «Fortsett senere» i Bekreft dag | **Besvart 2026-12-04:** meldingen og knappen fjernes; det som er fylt inn, blir liggende (S1b «Ja, behold»). Vedtak § Fra og Til i Bekreft dag pkt 2. Leveranse F1 |
| S2 | Pausen i Bekreft dag | **Besvart 2026-12-04:** tallfelt i minutter som web, forslag 30 min fra 4 t etter start, ingen øvre grense. Vedtak § Fra og Til pkt 4. Leveranse F1 |
| S3 | «Sum i dag» | **Avgjort:** som web, arbeid + reise i én sumlinje (B121 A, grunnregel 5). Fravær står på egen linje. Leveranse AK1 |
| S4 | Beskrivelse i dagskort-modus | **Besvart 2026-12-04:** kreves i begge moduser på web og telefon. Vedtak § Beskrivelse på timeraden. Leveranse W-BESK |
| S5 | Tomt kort 1 når et senere kort har tekst | **Besvart 2026-12-04:** «følg web». Vedtak § Beskrivelse pkt 2. Leveranse M4 |
| S6 | Forklaringslinje på stengt kort også på web | **Avgjort:** web endres ikke (grunnregel 5: web skjuler knappene). Telefonens linje står som vedtatt (§ Retur av dag pkt 6); den gir samme resultat som web, bare med forklaring |

Web har ikke Bekreft dag, GPS-forslag eller fravær. S7 og S8 har derfor ikke noe svar fra web og står åpne.

**S7 — Bekreft dag: reise foreslått av GPS-dagen**
- Vedtak: ingen av Kenneth. K12(a) i `timer-gps-lag3-4-spec.md` («reise er regel, ikke valg») er tatt ved gate (grunnregel 1: ikke hjemmel). Nærmeste ord: Kenneth 2026-11-21, «hvem vet best hva som er reise? er det programmet eller bruker?» (vedtak § Reisevinduet, om reisetid eller arbeidstid under terskel).
- Kode i dag: `BD` (søppelkasse bare på overføring, `KjedeLinje`); «+ Reise» bare i manuell modus.
- I dag: arbeideren kan rette tidene på en GPS-reise, men ikke fjerne den eller legge til en reise før dagen er lagret.
- Svarer du ja: en GPS-reise kan fjernes (med angre), og «+ Reise» står også på GPS-dagen.
- Forsvinner: K12(a).
- Svarer du nei: som i dag; reisen fjernes på dagen etter lagring.
- Anbefaling: ja. Det følger grunnregel 2.

**S8 — Bekreft dag: «+ Fravær» i firma med dagskort-modus**
- Vedtak: vedtak § Dagskort-modus pkt 6, ❓. Fravær uten prosjekt er vedtatt for prosjektkort-modus (2026-11-16). Web fører ikke fravær.
- Kode i dag: `BD` viser «+ Fravær» uten å sjekke modus; dagskortet oppretter ikke fravær (`dagskortFravaer.ts`).
- I dag: i et firma med dagskort-modus kan arbeideren føre fravær i Bekreft dag, men ikke i dagen.
- Svarer du ja: «+ Fravær» skjules i Bekreft dag når firmaet bruker dagskort-modus.
- Forsvinner: fravær fra Bekreft dag i dagskort-modus.
- Svarer du nei: fravær kan føres i Bekreft dag i begge moduser, og dagskortet bør da få det samme.
- Anbefaling: ja, til fravær i dagskort-modus er avgjort.
