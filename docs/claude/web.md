# Web — Next.js frontend

## UI-arkitektur

Tre-kolonne layout (skjules på mobil < 768px, hamburger-meny i Toppbar):

```
+----------------------------------------------------------+
| TOPPBAR: [SiteDoc] [Prosjektvelger v]     [Bruker v]    |
+------+------------------+--------------------------------+
| IKON | SEKUNDÆRT PANEL  | HOVEDINNHOLD                   |
| 60px | 280px            | Verktøylinje: [Opprett] [...]  |
|      | - Filtre         |                                |
| Dash | - Statusgrupper  | Tabell / Detaljvisning         |
| Sjekk| - Søk            |                                |
| Oppg |                  |                                |
| Maler|                  |                                |
| Tegn |                  |                                |
| Entr |                  |                                |
| Mapp |                  |                                |
| Opps |                  |                                |
+------+------------------+--------------------------------+
```

## Ruter

```
/                                             -> Landingsside (hero, CTA). Innloggede → /dashbord
/logg-inn                                     -> OAuth (klient-side signIn())
/aksepter-invitasjon?token=...                -> Aksepter invitasjon (Server Component)
/personvern                                   -> Personvernerklæring (GDPR)
/utskrift/sjekkliste/[sjekklisteId]           -> PDF-forhåndsvisning sjekkliste (A4, ?print=true auto-print)
/utskrift/oppgave/[oppgaveId]                 -> PDF-forhåndsvisning oppgave (A4, ?print=true auto-print)
/dashbord                                     -> Prosjektliste (→ kom-i-gang hvis ingen prosjekter)
/dashbord/kom-i-gang                          -> Velkomstside for nye brukere
/dashbord/nytt-prosjekt                       -> Opprett prosjekt
/dashbord/[prosjektId]                        -> Prosjektoversikt (m/prøveperiode-banner)
/dashbord/[prosjektId]/sjekklister            -> Sjekkliste-tabell
/dashbord/[prosjektId]/sjekklister/[id]       -> Sjekkliste-detalj (utfylling + print)
/dashbord/[prosjektId]/oppgaver               -> Oppgave-tabell. Lista bor i `oppgaver/OppgaveListe.tsx` (`dokumenttype="oppgave"`), delt med Godkjenning; serveren utelater domain hms og godkjenning uten domain-input. Kontraktssak-segmentet er fjernet (godkjenning § 6.3, 🟡 ikke merget, `feat/godkjenning-dokumenttype`)
/dashbord/[prosjektId]/godkjenning            -> 🟡 Godkjenning (leveranse 1, ikke merget, `feat/godkjenning-dokumenttype`): samme liste (`OppgaveListe`, `dokumenttype="godkjenning"`, `oppgave.hentForProsjekt` med `domain: "godkjenning"`), opprett fra godkjenningsmaler, detalj via `oppgaver/[id]`, ?-hjelp `hjelp.godkjenning.*`. Sidemeny: `nav.godkjenning`, krever modulen «godkjenning» (`sidebar-elementer.tsx`). [godkjenning-modul-utredning.md](godkjenning-modul-utredning.md)
/dashbord/[prosjektId]/oppgaver/[id]          -> Oppgave-detalj
/dashbord/[prosjektId]/maler                  -> Mal-liste (lese-og-bruk). Opprettelse skjer IKKE her — mal-CRUD ligger i Oppsett › Produksjon (setter kategori/prefiks). «Hent fra arkiv»-knapp åpner `HentFraArkivModal` (firma-/SiteDoc-arkiv-faner, gatet av `arkivTilgang`). `feat/hent-fra-arkiv` 2026-09-12
/dashbord/[prosjektId]/maler/[id]             -> Mal-lesevisning (IKKE malbygger). Redusert fra byggeren 2026-09-12 — bygging skjer i Oppsett › Produksjon. Begge inngangene overlever som lesevisning
/dashbord/[prosjektId]/faggrupper             -> Faggruppe-liste (tabell m/opprett/rediger/slett-modaler, faggruppeNummer, org.nr, dokumenttellere). Erstatter den gamle «entrepriser»-ruten — «entreprise» er forbudt i ny kode
/dashbord/[prosjektId]/mapper                 -> Mapper (read-only, ?mappe=id, filopplasting m/fremdriftsindikator via XMLHttpRequest progress)
/dashbord/[prosjektId]/tegninger              -> Interaktiv tegningsvisning. DWG/DXF → SVG (libredwg, DWG-2): måling rett fra tegningens enheter ($INSUNITS, «fra tegningens enheter»), layouts klippet pr. viewport. Header har revisjonsliste (`RevisjonsListe`, D6b): klikk en tidligere revisjon → forrige fil skrivebeskyttet i modal, inkl. arkiverte DWG-layouts + «Last ned» pr. revisjon KUN når revisjonen har en original. **Diskriminator (2026-10-10):** `originalFileUrl ?? (fileUrl hvis ikke konvertert .svg)` (`revisjonOriginalUrl`) — nye revisjoner arkiverer originalen i `DrawingRevision.originalFileUrl` (DWG/DXF får da knapp); eldre DWG/DXF-revisjoner (arkivert før feltet, kun konvertert SVG) har null → ingen knapp, viser «Originalfil ikke lagret for denne revisjonen» (`tegninger.revisjon.ingenOriginal`). Header har «Last ned» (2026-10-10): laster ned ORIGINALFILA (`originalFileUrl ?? fileUrl`) via signert `/uploads/`-URL + `download`-attributt (`useSignertLenkeApner`), filnavn tegningsnummer\_revX.endelse (`byggTegningNedlastingsnavn`, `@sitedoc/shared`)
/dashbord/[prosjektId]/3d-visning            -> Samlet 3D-visning (IFC + punktsky + overflater + kutt/fyll)
/dashbord/[prosjektId]/tegninger              -> 🟡 Leveranse 1 (2026-10-13, bak flagg): `NEXT_PUBLIC_TEGNING_MOTOR=dxfviewer` + raden har `dxfViewerFileUrl`/`registerWorldUrl` → egen gren rendrer `DxfViewerTegning` (`apps/web/src/components/tegning/DxfViewerTegning.tsx`, dynamic import `ssr:false`) i stedet for SVG-en. Tegner `dxf-viewer` (WebGL) direkte fra en forenklet DXF + O1-registeret; startutsnitt regnes fra registerets bygningsutstrekning (rutenett ekskludert via midlertidig lagnavn-heuristikk, plan § 6), VEDTAK B-rotasjon (`rotasjonOverstyrt`, ingen auto-kamerarotasjon). Objektklikk/lagpanel/måling er IKKE bygget her (leveranse 2/3/5) — se [api.md](api.md) + [infrastruktur.md § Arbeidstegning](infrastruktur.md). DXF-parsingen kjører i en egen worker-tråd (`workerFactory`, `hentDxfWorkerFactory()`) — bunten er bygget av `apps/web/scripts/build-dxf-worker.mjs` (esbuild) FØR `next dev`/`build`, en frittstående innholds-hashet fil i `public/workers/` (ALDRI en Next-chunk). Feiler worker-lastingen faller den tilbake til hovedtråden med en konsollmelding.
/dashbord/[prosjektId]/tegning-3d            -> Split-view tegning + 3D-modell med koordinatsynk og georeferanse
/dashbord/[prosjektId]/punktskyer            -> Redirect → /3d-visning
/dashbord/[prosjektId]/modeller              -> Redirect → /3d-visning
/dashbord/[prosjektId]/kontrollplan            -> Kontrollplan: matrisevisning (områder × maler gruppert etter milepæl) + listevisning (toggle). UkeVelger-kalender, flervalg-opprettelse, inline milepæl/område, fristflytting
/dashbord/[prosjektId]/bilder                 -> Bildegalleri (liste + tegningsvisning)
/dashbord/[prosjektId]/okonomi               -> Økonomi: 4 faner (Oversikt, Avviksanalyse, Rapport, Dokumenter). Kontrakt påkrevd (auto-velg hvis kun én). Oversikt: spec-poster med piltast-nav, sammenligning, overskridelsesmarkering, NS-kode arv, gul prikk (●) ved postnr der split-dokumentasjon finnes. Dobbeltklikk rad → detaljmodal med dokumentasjon-seksjon ("Åpne dokumentasjon (X sider)" + kildeliste "A-nota 4: s.1-3"), NS-kode panel med NS 3420-oppslag. Rapport-fane: Innestående-tabell. Dokumenter-fane: Nr-kolonne, inline type-editor
/dashbord/[prosjektId]/hms                   -> HMS-modul: 4 faner (Avvik, SJA, RUH, Statistikk). Dokumenttabeller per subdomain (avvik/sja/ruh) m/åpen/lukket-status, byggeplassfilter, KPI-kort + måned-søyler + faggruppe-bars. «Meld HMS»-dropdown velger HMS-mal — alle domain="hms" med subdomain avvik/sja/ruh, uansett category (HM1 tillegg A 2026-11-23, `erMeldbarHmsMal` i `@sitedoc/shared`, delt med mobil `HmsMalVelger.tsx`; test `packages/shared/src/utils/meldHmsMal.test.ts`), oppretter saken som utkast og åpner den; melderen sender inn selv (`hms/page.tsx:183-198`, `oppgave.ts:756-764`). Bruker hms.hentDokumenter
/dashbord/[prosjektId]/timer/attestering (+ /[id]), /dashbord/[prosjektId]/timer/godkjenning -> 🟡 w10b (plan web-timeføring § 4.10 DK1–DK3): sender til `/dashbord/attestering` (+ `/[id]`); prosjektet tas ikke med som filter. Prosjektets attesteringsside og menypunktet Prosjekt › Attestering (`sidebar-elementer.tsx`, `kreverTimerLeder`) er fjernet.
/dashbord/[prosjektId]/timer                 -> Timeliste (firma timer-modul): ukevisning m/forrige/neste-navigering, statusfilter (draft/sent/returned/accepted), dagsseddel-rader m/aktivitet og totaltimer. Uka og statusfilteret står i adressen (`?uke=YYYY-MM-DD` mandag, `?status=`; ugyldig → denne uka / alle), og «Åpne» og «+ Registrer timer» sender adressen som `?retur` (🟡 w14 leveranse 1, `feat/web-timer-w14a`). Uka hentes med lokale datoer (`ukeIntervall` i `lib/tilbake-adresse.ts`), så lista er mandag–søndag i uka; før tok `toISOString()` av lokal midnatt med søndagen før og mistet søndagen i uka. Mine timer bruker `mineTimerIntervall` for hurtigvalgene («Denne uken», månedene) av samme grunn (🟡 ukefeilen, plan § 8.17, `feat/web-timer-w14b`). 🟡 O26 (`fix/timerliste-alle-prosjekter`, Kenneth 2026-11-26: «Vis timer for alle prosjekter, ingen filter»): lista viser alle brukerens dagssedler i uka uansett prosjekt — `list` kalles uten `projectId` (`page.tsx`); prosjektet er bare forslag i «+ Registrer timer». Serverens valgfrie `projectId` på `list` står, uten kallere. Undersider: /[id] (dagsseddel-detalj), /ny (ny dagsseddel), /attestering (+ /[id]), /godkjenning
/dashbord/attestering (+ /[id]) -> 🟡 w10b (`feat/web-timer-w10b`, ikke merget): den ene attesteringen, utenfor firma-layouten (`app/dashbord/attestering/layout.tsx`). Tilgang fra `dagsseddel.kanAttestereFirma.omfang`: firma-admin (`alle`) som før; prosjektleder / «kan attestere» (`prosjekter`) får `prosjektKontekst` = sine prosjekter (`ReadonlySet<string>` gjennom `AttesteringTabell`, `attestering-tabell.ts`, `attestering-buckets.tsx`, `AttesteringDetalj.tsx`), uten ukeoversikt og avdeling; fra A4 med ukelinja og ukas totaltall (B54 A, se under). Firmaet velges på siden (`useAttesteringsFirma.ts`: `?firma=`, ellers valgt firma, ellers det første fra `mineAttesteringsFirmaer`; nedtrekk bare ved flere). Menyen: «Attestering» i FIRMA-sonen (`firma-nav.tsx`, `gateFirmaNav`, `kreverAttestering`) — prosjektlederen får bare den raden. `ruteErFirmaKontekst` dekker ruta. Tidsrunding og standardverdier i tabellen og rettevinduene leses med `organisasjon.hentArbeidstidDefaults` (ansettelse holder) i stedet for `hentSetting` (firma-admin). Test: `__tests__/w10b-attestering-ruter.test.ts`. 🟡 R33-R (`feat/r33-til-retting`, Kenneth 2026-12-03 «Ja, egen gruppe «Til retting»»): fanene er «Venter på attestering» · «Til retting» · «Attestert» (`aktivFane` `sent` | `returned` | `accepted`, `?fane=`, `?fraFane=` på detaljsiden). «Til retting» viser dager med status `returned` (hele dagen eller enkeltlinjer returnert, også når andre kort er attestert) som ikke er sendt på nytt; skrivebeskyttet (`readOnly`), ingen handlinger. Ny sending gir `sent` og dagen står i «Venter». Detaljsiden åpnet med `fraFane=returned` har tilbake-lenke til «Til retting» (`fane=returned`). Test: `__tests__/r33r-til-retting.test.tsx`. 🟡 R33-L (`feat/r33-l-retur-hel-dag`, Kenneth 2026-12-03 «Godkjent, rett teksten og merge»): på en returnert dag sier banneret på detaljsiden «Dagen er sendt tilbake til arbeideren for retting.» (`timer.attestering.container.tilRetting`, `AttesteringDetalj.tsx`), ikke «N rader venter på attestering». `AttesteringTabell` viser verken «Gjenåpne» (dagen) eller ↺ (jobben, prosjektattestantens dagsrad) når `AttSedel.status` er `returned`, fordi serveren avviser gjenåpning der (`tilRetting`). Test: `AttesteringDetalj.kontekst.test.tsx` § R33-L, `__tests__/attestering-tabell.test.tsx` § R33-L. 🟡 w15f (`feat/web-timer-w15f`): reiselinja i registreringens del 8 er tekst med ✂ og ✎; ✎ åpner «Rett reisen» (`components/attestering/ReiseRettVindu.tsx`: start, slutt, prosjekt, byggeplass, underprosjekt; prosjektlista = `prosjektKontekst`). 🟡 w15g (`feat/web-timer-w15g`): kortet er tekst; ✎ på timelinja, maskinlinja og tilleggslinja åpner `components/attestering/LinjeRettVindu.tsx` (én `rettRadFelt` ved «Lagre»); «Rediger arbeid» har linja om hva arbeideren ser — [timer.md § «Korrigert av»](timer.md). 🟡 A1 (`feat/attestering-a1-a3`, ikke merget, web-timeforing-plan.md § 4.17 del A): linjene er skjult som standard («Bare oversiktsrader» på), valget huskes pr. bruker i nettleseren (`components/attestering/useBareOversikt.ts`, localStorage `sitedoc_attestering_bareOversikt_<userId>`). Dags- og jobbraden har lønnsartmerkene i Betegnelse og Fra–til (`lonnsartMerker`, `LONNSART_KOLONNER`/`lonnsartPlass` i `attestering-tabell.ts`; navnefeltet dekker nå Pr.nr. og Underprosjekt) med hover på linjene bak; `TimerRadTabell` tar flere spenn pr. sumrad (`SumSpenn[]`). Normmerket måles med `dagensTimer`: arbeid uten reise, fravær fyller normen, hover deler arbeid/fravær/overtid/reise. Overtid og fravær er gule på merket og linja (`linjeVarsel`, `linjeBakgrunn` i `TimerRadTabell`); kantfargen for jobb 2 er byttet fra gul til skifer. Ingen serverendring. 🟡 A2 (samme branch, plan § 4.17 punkt 5, B56 A): standardoppsettet har «Prosjekt» i stedet for Pr.nr. og Underprosjekt (`TIMER_TABELL_STANDARD`), navnefeltet står i Prosjekt (`NAVNEFELT_KOLONNER` = prosjekt, prosjektnummer, underprosjekt; Byggeplass tom). Navnet har «↳» når jobben har underprosjekt og ingen linje 2; hover på navnet (`components/attestering/ProsjektHover.tsx`) viser nummer · navn, byggeplass, underprosjekt og «Hva gjorde du?», og «N jobber» i dagsraden én blokk pr. jobb. Hoveren på hele raden (O6, `hover` i `aapne()`) er tatt ut av attesteringen; `BeskrivelseHover` og dagssiden er urørt. Listenøkkelen er `timer-attestering-v3` (lagrede oppsett nullstilles én gang), «Velg parameter» har alle kolonnene. Ingen serverendring. 🟡 A3 (samme branch, plan § 4.17 del D, B55): en reiselinje der firmaets regel ga arbeidstid, arbeideren førte reisetid og målt avstand/kjøretid er under terskelen, får merket «Reise under terskel» i Avvik på dags- og jobbraden med målt avstand/kjøretid og terskel i hover (`reiseUnderTerskel` fra `@sitedoc/shared`, leser snapshotet `reiseRegel` på linja; `reiseUnderTerskelMerke` i `AttDeps`, bygget i `useAttesteringModell.ts`). Reiselinja og reisens lønnsartmerke er gule (`linjeVarsel` → `"reise"`). Ingen handling i varselet (B83), ingen serverendring; eldre reiser uten snapshot og reiser uten måling får ikke merke. Gate vilkår 1: når Prosjekt, Pr.nr. og Underprosjekt er skjult, velger `navnefeltPlass` ikke en kolonne lønnsartfeltet ligger over (`lonnsartPlass`), så navnet står under ansattnavnet i stedet. 🟡 A4 (`feat/attestering-a4`, ikke merget, plan § 4.17 del B, B50 A, B52 A, B53 A, B54 A, B57, B85 ja): «Etter ansatt» er standardvisningen (`attestering/page.tsx`; `?visning=sedler`/`prosjekt` gjelder fortsatt). Hver ansatt har en ukelinje over dagene (`ukelinje()` i `AttesteringTabell.tsx`, visningsmodellen i `components/attestering/ukelinje.ts`): kryss som velger alle dagene (B57), navn, «Uke N», «36,5 av 37,5 t», ordinært/overtid/fravær/reise og merkene «Under ukenorm N t», «N t av M t overtid kan trekkes» og «+N t over ukenorm» med regnestykket i hover. Tallene er serverens: `hentTilAttesteringFirma` sender `uke` pr. sedel (`lastUkeOvertid` i `dagsseddel.ts`, `beregnUkeregnestykke` i `@sitedoc/shared` `overtidsgrunnlag.ts`) — mandag–søndag, uten reise, bare sendte og attesterte sedler; skjermen regner ikke uka selv (retter AM12). Prosjektlederen får samme totaltall, bare tall, ingen navn fra andre prosjekter. Merkene er gule først når alle arbeidsdager med norm er sendt eller attestert, eller uka er over; før det grå, med «Uka så langt · <dager> mangler» (B53 A). Dagen får «N t kan trekkes» (aldri mer enn dagens overtid), linjene som pekes ut er `ukevarselRader`, og attesterte dager med overtid som kan trekkes står under ukelinja (fane «Venter», `attesterteMedUkevarsel`, `attestertVisning`) med ↺ i stedet for Attester. Varselet sperrer ikke. Snapshotet `attestertSnapshot.overtidsgrunnlag` har ukesum uten reise og `ukeregnestykke`. Ukeoversikten (firma-admin) viser de samme merkene i normkolonnen (`UkevarselMerker`); `Avviksbadge.tsx` er slettet. Detaljsidens banner (`components/timer/AttesteringDetalj.tsx`, `data-ukebanner`) viser de samme merkene fra samme regnestykke (`uke` i `hentForAttestering`), bare når uka er komplett; den gamle regelen `avvikRetning` (ført mot beregnet overtid) brukes ikke lenger der. Snapshotet fryser også `ukeKomplett` og `ukeManglerDager` (`lesFrossetUkeFraSnapshot`); et frosset regnestykke brukes bare når uka var komplett ved attestering, ellers regnes uka live som i lista. Prosjektlederen får `regnestykke.dager[]` bare for datoene hen ser en sedel (lista) eller sedelens egen dato (detaljen); totaltallene som før. Test: `__tests__/ukelinje-a4.test.tsx`, `packages/shared/src/utils/ukeregnestykke.test.ts`, `apps/api/src/routes/attestering-a4-ukelinje.integration.test.ts`. 🟡 A4b (`fix/attestering-a4b`, ikke merget): overtidslinjas «N t av M t overtid kan trekkes» er ukas tall begrenset til linjas overtid, uten «Uke N:» (`linjeKanTrekkes`; `AttDeps.ukeAvvikTekst(s, linjeTimer)`). Ukelinja er mørk blå med hvit tekst (`TimerRadTabell` overskrift `tone: "uke"`, `bg-sitedoc-primary`), merkene i lyse kapsler. Normmerkets hover viser én opplysning pr. linje uten bryting (`AvvikMerke.linjer`, `AvvikMerker` → `Tooltip` `innhold`, `max-w-none`); `forklaring` er uendret én linje med « · ». Test: `__tests__/attestering-a4b.test.tsx`. 🟡 D2a + D2b (`feat/del-opp-d2ab`, ikke merget, skissen `relay/skisser/d2ab-losning.png`): etter «Del opp» står kort A og B åpne side om side på A-ens panelrad (`AttesteringTabell.tsx`: `aapenKort = { nokkel, par }`, rutenett `repeat(auto-fit, minmax(min(100%, 632px), 1fr))` — to kolonner fra ca. 1 280 px, ellers B under A), merket «Kort A»/«Kort B» (`RegistreringPanel` prop `parRolle`). ✕ lukker ett kort; klikk på B-ens rad lukker bare B, en annen rad lukker paret. Del 8 «Reise» står alltid når kortet kan rettes. Linjene under Maskiner, Varer, Tillegg, Utlegg og Reise har flytteknappen (`FlyttKnapp`, `flyttLinjeTilKort`): i paret «→ Kort B»/«← Kort A»; alene «→ underprosjekt · fra–til» for ett mål, «→ Flytt til ▾» for flere, ingen knapp uten mål (`flyttMaal` i `attestering-tabell.ts`). Vare åpner mengdefeltet (`VareFlyttSkjema`). Test: `__tests__/attestering-tabell.test.tsx` § «D2a»/«D2b» — [timer.md § Del opp med paret og flytting (D2a + D2b)](timer.md). 🟡 D2h (`fix/del-opp-r1-d2h`, ikke merget): kort B fra «Del opp» har «Angre del opp» (ikon ↶) til venstre for «Rediger jobben» (`RegistreringPanel.tsx` `kanAngre`, `data-angre-del-opp`; vises når kortet står i `sedel.angreDelOppKort`). Etter klikk lukkes paret og kort A står åpent alene (`AttesteringTabell.tsx` `onAngret`). Feil vises i kortet — [4-16-del-opp.md § Del H](web-timeforing/4-16-del-opp.md). 🟡 R33-L del B (`feat/r33-l-retur-hel-dag`): ↩ returnerer alltid hele dagen (`returner`, tekst «Returner dagen», `timer.attestering.returnerDag`). Firmavisningen og prosjektvisningen har ↩ på dagsraden; i «Etter prosjekt» (ingen dagsrad) står den på prosjektseddelen, og den gjelder også der hele dagen (`AttesteringTabell.tsx` `onReturnerDag`). Returvinduet på lista (`attestering/page.tsx`) og på detaljsiden (`AttesteringDetalj.tsx`) sier at også attesterte linjer går tilbake og at attesteringen nullstilles (`timer.attestering.returnerDagBeskrivelse`); detaljsiden sender ikke lenger et rad-utvalg. `ReturnerRaderDialog` er fjernet.
/dashbord/firma/timer/attestering (+ /[id]) -> 🟡 w10b: sender til `/dashbord/attestering` (+ `/[id]`) med visning/uke/fane og retur-konteksten (`lib/attestering-ruter.ts`, bare et lukket sett parametre). Før w10b: Firmaattesteringen: `AttesteringTabell.tsx` med registreringskortet `RegistreringPanel.tsx` (`apps/web/src/components/attestering/`). 🟡 w10a (`feat/web-timer-w10a`, ikke merget): knapper og avkrysning bare på jobb- og dagsradene, cellene bare lesing, retting av fra/til/pause, ✂ og «Rediger jobben» i kortet, kvitteringen også i kortet (`Kvitteringer.tsx`), ↗ heter «Åpne dagsseddelen», detaljsidens tabell i full bredde (`AttesteringDetalj.tsx`). 🟡 w12 (`feat/web-timer-w12`, ikke merget): reisen står sist i jobbens kort, jobbraden viser «reise X t», registreringen har del 8 «Reise» med «Føres på». Detaljer: [timer.md § Attesteringstabellen](timer.md)
/dashbord/attestering/slettet-korrigert, /dashbord/timer/mine/slettet-korrigert -> ✅ SL2 (merget `24a3ed32`): siden «Slettet og korrigert», bare lesing, felles visning `components/timer/SlettetKorrigertVisning.tsx`. Attestantens side har uke (`?uke`, `?firma`) og dagfilter fra merket «N slettet» (`?dag`, `?ansatt`); arbeiderens side fra–til (høyst 93 dager), bare egne dager, uten ansatt-filter. Inngang: lenken «Slettet og korrigert (N)» ved overskriften i `attestering/page.tsx`, merket i dagsraden (`AttesteringTabell` prop `slettetMerke`) og lenken i `timer/mine/page.tsx` — [timer.md § SL2](timer.md)
/dashbord/timer/mine, /dashbord/timer/[id], /dashbord/timer/ny -> Arbeiderens egne dagssedler. **Tilbake-knappen** (🟡 w14 leveranse 1, `feat/web-timer-w14a`, web-timeforing-plan.md § 4.14 TK1–TK5): dagen og «Ny dagsseddel» bruker `<TilbakeLenke reserve={RESERVE_MINE_TIMER}>` (`components/nivaa/TilbakeLenke.tsx`); `?retur` (vakt `gyldigRetur` i `lib/tilbake-adresse.ts`: kun `/dashbord/`, ikke `//`, `\`, `..`) gir «Tilbake til Timer» / «Tilbake til Mine timer», uten den «Til Mine timer». Sletting og «Avbryt» bruker samme adresse (`useTilbakeAdresse`). «Ny dagsseddel» og `registrerLenke` sender `?retur` videre til dagen; de to videresendingene under `[prosjektId]/timer/` beholder søkeparametrene (`soketekst`). Sidemenyen (`hooks/useAktivSeksjon.ts`): på dagen og «Ny dagsseddel» lyser «Timer» når `?retur` er prosjektets Timer, ellers ingenting (B40 A); «Dashbord» lyser ikke lenger der. Kroken leser `?retur` med `useSearchParams` og kalles derfor ett sted, `AktivSeksjonSporer` i `dashbord/layout.tsx` (Suspense-grense for statisk bygg); `NavSidebar` og `Toppbar` leser seksjonen fra `useNavigasjon()`. `/dashbord/timer/ny` er pakket i Suspense av samme grunn. /[id] = dagsseddel-detalj (page.tsx): rad-dialog m/matpause-avkrysning (V20-W, PK3 — «Matpause trukket», radens pauseMin driver timetallet, PK1), «Arbeidstid i dag» utledet av radene (PK7, ikke hodet), pause-felt fjernet fra Rediger-hode-dialogen; Fra og Til er tekst der og på «Ny dagsseddel» (🟡 R33-K, timer.md § PK7). Rad-lista viser kryss/tom avkrysning pr. rad. Attesteringsdetaljen viser matpause-avkrysningen skrivebeskyttet på bæreren via `MatpauseRadMerke` (V20-W TILLEGG 2); firma-attesteringens Sedler-tabell (`AttesteringTabell`, 🟡 `feat/kortid-d2b1-tabell`) viser den i Pause-kolonnen (timer.md § Attesteringstabellen). Tillegg/utlegg med underprosjekt står i underprosjektets bøtte; rad-dialogene har byggeplass og underprosjekt (`useRadSted`, 🟡 `feat/timer-tillegg-utlegg-kort`, se timer.md § Tillegg og utlegg på prosjektkortet). «+ Reise» i prosjektkortet åpner `ReiseKort.tsx` (Tur/Retur/overføring, 🟡 `feat/reise-kort-l2`, se timer.md § Reise-kort og overføring). Prosjektkort-modus: «+ Registrer timer» (`RegistrerTimerKnapp.tsx`) på Mine timer og prosjektets Timer-side lager dagen stille og åpner neste jobb med ny `kortId`; dagskort-modus beholder «Ny dagsseddel» (🟡 `feat/web-timer-w2`, web-timeforing-plan.md § 9.2). Prosjektkort-modus viser ett kort pr. jobb (kort-id) med linjene, blyant/søppelkasse og lenkeraden pr. jobb; rader uten kort-id i samlekortet «Ført uten jobb»; vinduene som åpnes fra en jobb arver prosjekt, byggeplass, underprosjekt og kort-id og viser ikke de feltene for en ny linje («Rediger timer-rad» fra blyanten står med feltene), mens «+ Reise» har jobbens sted forvalgt (🟡 `feat/web-timer-w3a`, timer.md § Kortet pr. jobb på PC). Se timer.md § V20 leveranse W w3b (🟡 `feat/web-timer-w3b`): i prosjektkort-modus er maskin fra jobben Utstyr + Antall timer (ingen Fra/Til/Mengde/Enhet); `TimerRadDialog` har maskindelen «Jobbens maskiner» både ved Legg til og Rediger; firmaadministrator ser «Slå på Varelager →» når Varelager er av ([timer.md](timer.md)). Etter «+ Registrer timer» og «Ny dagsseddel» er jobbens kort åpent, og `registrer`/`nyttProsjekt`/`eksisterte` ryddes fra adressen når flyten er kjørt (🟡 `feat/web-timer-w15a`, timer.md § Åpent kort etter «+ Registrer timer»). **Reisen på dagen** (🟡 w15d, `feat/web-timer-w15d`, web-timeforing-plan.md § 4.15 del C): reiselinja (`ReiseLinje`) har merket «Reise», sted og klokke uten aktivitet og matpause; kortets hode regner sted og klokke av arbeidet; kort uten timerad har tre lenker; timerad-vinduet sier hvor reisen havner (`reiseHavnerI`) — detalj i timer.md § «Dagssiden viser reisen». 🟡 w15f: pennen på en reiselinje har prosjektfeltet åpent (arbeid: låst som før). 🟡 w15g: merket «Korrigert av» (`components/timer/KorrigertMerke.tsx`) på linja på dagen (prosjektkort-modus; dagskortet er urørt) og på dagen i Mine timer. 🟡 L1 (`feat/web-timer-maskinliste-hoyde`): maskinlista i `MaskinVelger` står i full høyde i vinduet (`iVindu`) i prosjektkort-modus og i attesteringen — timer.md § Maskin-velger. 🟡 L2 (`feat/web-timer-l2-ikke-ferdig`, plan § 8.22): i prosjektkort-modus merkes en jobb uten «Hva gjorde du?» med «Mangler beskrivelse» i kortets hode, «Send dagen» åpner første jobb som mangler i stedet for å sende, og feltet er påkrevd i `TimerRadDialog` — timer.md § «Ikke ferdig». 🟡 L3a (`feat/web-timer-l3-jobbskjema`, plan § 8.22): i prosjektkort-modus på redigerbar dag står jobben i jobbskjemaet (`JobbSkjema.tsx`): Fra–Til, pause, lønnsart med overtidslinje, «Hva gjorde du?» og radene Maskiner, Varer, Reise, Tillegg/utlegg; lagres ved blur (`lagreJobbTid`), «Ikke lagret» sperrer «Send dagen»; «+ Registrer timer» lander i skjemaet med kilde-merke — timer.md § Jobbskjemaet. 🟡 L3b (`feat/web-timer-l3b-underprosjekt`): underprosjektet velges i skjemaets hode — knapper ved ≤ 6 åpne, ellers søkbar nedtrekk, «Uten» forvalgt, raden skjult uten åpne underprosjekter; valget flytter hele jobben (`flyttJobbEco`). Blyanten «Sted og aktivitet» åpner vinduet for linje 1 som før. 🟡 O1 (`fix/web-timer-o1-reise-terskel`, plan § 8.22): «+ Reise» fra en jobb sender jobbens `kortId` når turen er under terskel og har jobbens nøkkel, så den står i den jobben, og forklaringslinja sier «… på denne jobben»; vinduet har «Føres som» Reisetid/Arbeidstid (terskelen forvelger, arbeideren bestemmer) og «Antall timer» som regner Slutt kl. — timer.md § Reise-kort, «Under terskel fra en jobb». 🟡 O2 (`feat/web-timer-o2`, plan § 8.22): timer kan skrives rett i jobbskjemaets «= X t» (Til = Fra + timer + pause, `tilFraAntall`); Fra/Til er klokkefelt (`type="time"`) med timevinduets steg og rundes ved blur som timevinduet; feilmelding først ved blur — timer.md § Jobbskjemaet, «Timer i feltet». 🟡 O12 (`fix/web-timer-o12-reisevindu`, vedtak-timer-web.md § Reisevinduet): i prosjektkortet står reisens sted som tekst og reisen føres i kortet; gult varsel og «Føre turen som reisetid?» over terskel; forslaget uavrundet; kortsjekk før lagring; tidsfelt uten kjøretid; arbeidstid-reise merkes (`arbeidReiseRetning`); pennen på reise har stedet låst med «Feil sted?»; flytt jobb med reise spør Flytt/Slett/Avbryt — timer.md § «Reisevinduet etter vedtaksfila (O12)». 🟡 O26 (`fix/timerliste-alle-prosjekter`): ett kort pr. prosjekt — prosjektet fra «+ Registrer timer» (`nyttProsjekt`) som står som utkast i jobbskjemaet, vises ikke i tillegg som tomt prosjektkort (også etter «Gjenåpne»); slettes jobben («Slett jobben») eller forsvinner prosjektets siste rad, tas prosjektet ut av de tomme kortene og utkastet nullstilles, så det slettede ikke kommer tilbake (`timer/[id]/page.tsx`, test `o26-tomme-kort.test.tsx`). **Reise under terskel (🟡 `feat/reise-under-terskel`, Kenneth 2026-12-08):** `ReiseKort.tsx` lagrer under terskel en egen «Reise»-rad som arbeidstid (`erReise:false` + `arbeidReiseRetning`) inne i jobbens ramme og flytter kanten automatisk; feltene følger `reiseFeltEndret` (shared); «Før som reisetid likevel» er erstattet av «Føres som» — se [timer.md](timer.md) § Reise under terskel.
/dashbord/[prosjektId]/vareforbruk           -> Vareforbruk (firma varelager-modul): registrerings-liste m/dato, vare, antall, byggeplass, eksternt kostobjekt. Opprett/rediger/slett via modal. Bruker vareforbruk-routeren. Byggeplassfilteret følger toppbarens aktive byggeplass til brukeren velger selv, og ny rad får aktiv byggeplass forhåndsvalgt; redigering beholder radens egen (ORDRE 29 #8, `apps/web/src/lib/vareforbrukByggeplass.ts`)
/dashbord/[prosjektId]/sok                   -> Dokumentsøk: AI-søk (NorBERT hybrid vektor+leksikalsk+re-ranking) med fallback til tekstsøk. Modusveksler, NS-dokumentfilter (dropdown med enkeltdokumenter), dedup per dokument, søkeord-highlighting, dobbelt-klikk åpner original. Tilgangskontrollert via hentTilgjengeligeMappeIder
/dashbord/[prosjektId]/mapper                -> Mapper: dokumentliste med embedding-statusindikator + oversettelsestatus (grønn prikk/spinner på BookOpen-ikon). Les-knapp åpner Reader View
/dashbord/[prosjektId]/dokumenter/[id]/les   -> Dokumentleser (Reader View): PDF-sider med bilder rendres som hele sidebilder (pdftoppm 150 DPI + sharp JPEG 80%), rene tekstsider viser headings/tekst. Språkvelger, fallback til nb, nedlastingsknapp «Last ned original». Uten blokker viser siden én av tre tilstander (`beregnLesertilstand`, `apps/web/src/lib/lesertilstand.ts`, DL-1; DL-2 ⚠️ venter gate): **klargjøres** (spinner, poller hvert 5. s — `pending`/`processing`, eller ferdig PDF/DOCX uten blokker yngre enn 10 min etter `updatedAt`), **kan ikke vises her** (andre filtyper: «søkbart, men kan ikke vises her»; `unsupported`: SiteDoc kan ikke lese filen; PDF/DOCX med markøren `INGEN_LESERBLOKKER` — blokkuttrekket ga 0 blokker — med én gang, «søkbart»-teksten når dokumentet har chunks (`hentDokumentBlokker.antallChunks`), ellers «kan ikke lese»; ai-sok.md § PDF-blokkreparasjon), **feilet** (`failed`, eller ferdig PDF/DOCX uten blokker eldre enn 10 min: `processingError` eller generisk tekst + «Prosesser på nytt» via `mappe.reprosesserDokument`). Sammenlign-panel for oversettelsesmotorbytte. ?embed=true for mobil WebView
/dashbord/[prosjektId]/dokumentleser         -> Dokumentleser med mappenavigering: venstre panel (mappetreet + dokumentliste med flagg), høyre panel (inline Reader View)
/dashbord/innstillinger                       -> Innstillinger-hub (navigasjonsredesign, branch redesign/navigasjon): FIRMA/PROSJEKT-seksjoner m/kort + underlenke-chips, søk + segmentert filter [Alt|Firma|Prosjekt], seksjonsfarge-headere (blå/amber), gating (kanAdministrereFirma / prosjektId / firmamoduler / manage_field m/admin-registrator-bypass som speiler HovedSidebar). Direkte nåbar via URL; synlig nav gates av nyNavigasjon-flagget (hook useNyNavigasjon: localStorage + ?nyNav=1, eneste flaggkilde). Hjelpetekst. Spec: docs/redesign/redesign-handoff.md + redesign-paritetssjekkliste.md
/dashbord/prosjekter, /dashbord/prosjekter/[id]/* -> Legacy-rutetre (K9-opprydding): server-redirects til kanonisk /dashbord/[prosjektId]/* (Toppmeny.tsx slettet — var død kode). Redirects beholdes til redesign er utrullet
/dashbord/oppsett/ai-sok                     -> AI-søk innstillinger: embedding-status, generer/stopp, NorBERT/OpenAI modellvalg, LLM-konfig, recall/precision/latency sliders
/dashbord/oppsett                             -> Innstillinger
/dashbord/oppsett/brukere                     -> Kontakttabell med grupper (default kollapsert). Sticky header: «+ Ny gruppe» + «Inviter ny» (inline form med fornavn/etternavn/e-post/telefon/firma). Modul-badges direkte klikkbare for toggle (sjekklister/oppgaver/tegninger/3D). Firma-dropdown i redigeringsvisning (endrer organizationId på brukernivå, inkl. «+ Nytt firma»). Firmaansvarlig via rolle-dropdown. Skjold: blått=Admin, gult=Firmaansvarlig. Tidligere medlemmer (myk fjerning, L2b) er skjult; avkrysningen «Vis tidligere medlemmer» under filteret tar dem med som grå rader med «Sluttet {dato}», ikke klikkbare (`page.tsx`, `medlem.hentForProsjekt` `inkluderTidligere`). Legg til person i gruppe via custom dropdown (ikke native select). HjelpKnapp øverst til høyre
/dashbord/oppsett/brukere/tillatelser         -> Tillatelsesmatrise (read-only)
/dashbord/oppsett/lokasjoner                  -> Lokasjonsliste med georeferanse
/dashbord/oppsett/produksjon                   -> Produksjon-oversikt (tidligere field/)
/dashbord/oppsett/produksjon/dokumentflyt      -> Dokumentflyt (roller med tilpassbare labels, maler per flyt, medlemmer). Sidebar viser Dokumentflyt (ikke Kontakter) under Produksjon
/dashbord/oppsett/produksjon/entrepriser       -> Entrepriser med dokumentflyt. Hovedansvarlig markeres med blå prikk (erHovedansvarlig). hovedansvarligPersonId for person innenfor gruppe. Dropdown i dokumentflyt viser kun personer og brukergrupper (ikke entrepriser/systemgrupper). Feilmelding ved sletting med tilknyttede dokumenter
/dashbord/oppsett/produksjon/oppgavemaler      -> Oppgavemaler (Kontraktssak-typevalget er fjernet, godkjenning § 6.3)
/dashbord/oppsett/produksjon/godkjenningsmaler -> 🟡 Godkjenningsmaler (`MalListe kategori="godkjenning"`, lagrer category/domain «godkjenning», ingen typevalg, ingen arkiv-knapp i leveranse 1); malbyggeren `godkjenningsmaler/[id]` gjenbruker oppgavemal-byggeren. Godkjenningsmaler kobles til flyter i flytoppsettets «+ Legg til mal» under egen overskrift (`nav.godkjenning`), som oppgave- og sjekklistemaler; ingen egen flyt seedes. Lenken står i oppsettmenyen og i innstillingshubens Maler-kort (`lib/innstillinger-kort.tsx`, `HUB_LENKER.godkjenningsmaler`), ikke modulgatet. En godkjenningsmal står alene i sin flyt: ugyldige valg i «+ Legg til mal» og i flytvelgeren (`FaggruppeTilknytningModal`, opprett/rediger mal) vises deaktivert med grunnen som tekst (`components/GodkjenningKoblingGrunn.tsx`, godkjenning § 3). Godkjenningsmalen kjennes på kategorien (ikke prefikset) og vises med `FileCheck` via `components/MalKategoriMerke.tsx` i lista, i flytoppsettets mal-piller og i opprett-velgeren (godkjenning § 5.2)
/dashbord/oppsett/produksjon/sjekklistemaler   -> Sjekklistemaler
/dashbord/oppsett/produksjon/hmsmaler          -> HMS-maler (alle maler med domain="hms"; subdomain avvik/sja/ruh + hmsSynlighet). D3-vedtak 2026-07-24. HM1 (2026-11-23): lista viser alle maler med domain="hms" uansett category (også standardmodulens HMS-avvik/RUH = "oppgave" og SJA = "sjekkliste"); Oppgavemaler/Sjekklistemaler skjuler domain="hms" — `_components/mal-liste-filter.ts` `hørerTilMalListe`, test `__tests__/mal-liste-filter.test.ts`. HM1 tillegg B: rediger-dialogen viser typen «HMS» for domain hms-maler, men lagrer category etter `lagretMalKategori` — seedet HMS-mal beholder oppgave/sjekkliste (form følger undertypen ved bytte), så den beholder egenskapene og kan lagres selv med dokumenter; test `__tests__/mal-rediger-kategori.test.ts`. HM2 (Kenneth 2026-11-24, ✅ merget `6193665d`): «Ny HMS-mal» lagrer category etter undertypen — avvik/RUH → "oppgave", SJA → "sjekkliste" — med domain="hms" (`nyMalKategori`), så nye HMS-maler får oppgave-/sjekkliste-egenskapene og står i HMS-lista; under undertypevalget står én linje som forklarer formen (`hmsFormForklaringNokkel`, i18n `hms.subdomain.formOppgave`/`formSjekkliste`). Undertype→form er én kilde, `SUBDOMAIN_FORM` i `packages/shared/src/utils/subdomainForm.ts`, brukt av serveren (`valideerSubdomainKombinasjon`) og malbyggeren. Eldre maler med category "hms" er urørt; test `__tests__/mal-ny-hms-form.test.ts`
/dashbord/oppsett/produksjon/moduler           -> Forhåndsdefinerte mal-pakker
/dashbord/oppsett/produksjon/psi              -> PSI-oppsett: Multi-byggeplass støtte (én PSI per byggeplass), deaktiver/reaktiver (soft delete), kopier mal til annen byggeplass, QR-kode per byggeplass, gjestebeskjed-editor, auto-opprett standardmal med 8 seksjoner. Vises under Produksjon når modul er aktiv
/dashbord/oppsett/produksjon/psi/[psiId]/mal  -> Malbygger i PSI-modus: filtrert palett (kun PSI-typer), bredere config-panel (480px), bildeopplasting, større textarea, "INNHOLD"-labels, forhåndsvisningspanel (560px) med seksjonsnavigering, tilbake-knapp til PSI-oppsett, språkvelger (Psi.languages) + auto-oversett-knapp
/dashbord/[prosjektId]/psi                   -> PSI-dashboard: Byggeplassfaner, signaturtabell med HMS-kort-kolonne, statistikk (fullført/pågår/utdatert)
/psi/[prosjektId]                            -> Offentlig PSI-side for gjester (QR): Byggeplassvalg, HMS-kort felt + "Har ikke HMS-kort"-avkrysning, gjestebeskjed-visning, Forrige/Neste-navigering mellom seksjoner → quiz → signatur. Språkvelger filtrert til PSI-ens languages. Innhold rendres via oversatt()/oversattOptions() med fallback til norsk
/dashbord/oppsett/produksjon/mapper            -> Mappeoppsett: tre-visning, kontekstmeny (ny undermappe, rediger tilgang, gi nytt navn, koble til kontrakt, slett). Mapper koblet til kontrakt viser blått ikon + kontraktnavn
/dashbord/oppsett/prosjektoppsett             -> Prosjektoppsett
/dashbord/oppsett/firma                       -> Firmainnstillinger
/dashbord/admin                               -> SiteDoc-admin (kun sitedoc_admin)
/dashbord/admin/firmaer                       -> Firmaer
/dashbord/admin/prosjekter                    -> Alle prosjekter (m/prøveperiode-kolonner)
/dashbord/admin/testsider                     -> Testsider (prøveprosjekter uten firma, aktive/deaktiverte)
/dashbord/admin/tillatelser                   -> Global tillatelsesmatrise
/dashbord/firma                               -> Firma-admin (oversikt + integrasjonsstatus)
/dashbord/firma/prosjekter                    -> Firmaets prosjekter
/dashbord/firma/brukere                       -> Firmaets brukere (rolleskifte user↔company_admin)
/dashbord/firma/ansatte                       -> Ansatte (registreringsmodellen). `DeaktiverModal` viser `DeaktiverOppsummering` fra `organisasjon.forhandsvisDeaktivering` (L3, 2026-11-05): prosjekter som avsluttes, flytledd og ledd der personen er alene, og prosjekter som hoppes over med grunn, og hvor mange dokumenter som går tilbake til innsender (M3, `firma.ansatte.deaktiver.tilInnsender`)
/dashbord/firma/fakturering                   -> Fakturering (placeholder)
/dashbord/firma/innstillinger                 -> Innstillinger (redigerbar firmainformasjon + ?-hjelp). 🟡 Godkjenning leveranse 1 (`feat/godkjenning-dokumenttype`): seksjonen «Godkjenninger» (`GodkjenningerSeksjon`, etter prosjekttilgang) — to knapper med `aria-pressed`, «Bare de som er med i flyten» (standard) / «Prosjektadmin og firmaadmin ser alle», lagrer `OrganizationSetting.adminSerAlleGodkjenninger` via `organisasjon.oppdaterSetting`. 🟡 H1a (`feat/h1a-norm-pr-dagtype`): seksjonen «Helg som arbeidsdag» (`HelgNormSeksjon` i `apps/web/src/components/firma/HelgNormSeksjon.tsx`, etter arbeidstiden) — «Lørdag/Søndag er arbeidsdag» med bare avkrysning (🟡 `fix/helg-tekst`: dagen får hverdagsnormen fra firmakalenderen); avkrysning av sletter raden (`timer.dagtypeNorm`). «Lagre» er sperret til minst én avkrysning avviker fra det lagrede (test `components/firma/__tests__/helg-norm-lagre.test.tsx`). Dagssiden i prosjektkort-modus regner forslaget og bunnlinja mot `dagensNorm` (`kortNormTimer`/`kortNormKjent` i `timer/[id]/page.tsx`, `JobbSkjema` `normKjent`); dagskortet er urørt. Attesteringstabellen måler normmerket mot dagens norm (`normForMerke`) og viser «Helg»/«Helligdag» (`dagtypeMerke`)
```

### Tilbake-knappene utenfor timeføringen (🟡 w14 leveranse 2, `feat/web-timer-w14b`, web-timeforing-plan.md § 4.14 TK6–TK26)

Samme mønster som timeføringen (B39 A): lenken som åpner en underside, legger på `?retur=<adressen du står på>` (`medRetur`, `herAdresse` i `lib/tilbake-adresse.ts`); undersiden går dit med `useTilbakeAdresse(reserve)` (`components/nivaa/TilbakeLenke.tsx`), og til reserven — knappens gamle mål — når `?retur` mangler eller er ugyldig (vakt `gyldigRetur`: kun `/dashbord/…`). Teksten følger adressen (`tilbakeEtikett`, lukket liste): Timer, Mine timer, Mapper, HMS (prosjektets og Firma › HMS), Sjekklister, Innstillinger, ellers «Tilbake».
- **TK6 dokumentleseren** (`[prosjektId]/dokumenter/[dokumentId]/les`): mapperaden sender mappeadressen med `?mappe=`; Ctrl+K-treffet (`leserHref` i `lib/dokument-sok-ctrlk.ts`, `SokModal`) sender siden søket ble åpnet fra. Reserve: Mapper. Pilen har `title`/`aria-label` med målet.
- **TK7–TK10, TK22 HMS-dokumenter og sletting** (`oppgaver/[oppgaveId]`, `sjekklister/[sjekklisteId]`, `dokumentRetur`): Firma › HMS, tegningen og kontrollplanen (`PunktStartHandling`) sender `?retur`. «← HMS» går til HMS-lista brukeren kom fra, ellers prosjektets HMS; sletting går til `?returnerTil` → `?retur` → lista. Oppgavens `?returnerTil` har nå vakten `gyldigRetur`. «Opprett oppgave» fra en sjekkliste sender fortsatt sjekklistens egen adresse.
- **TK11** firmasiden for SiteDoc-admin (`admin/firmaer/[id]`): fra Mine timer «Tilbake til Mine timer»; reserve firmalista.
- **TK12–TK13** maskin- og vareimporten: Innstillinger-huben sender `?retur=/dashbord/innstillinger` på de to importlenkene (`HUB_RETUR_TIL`); pilen og «Ferdig» går dit, og «Ferdig» sier hvor («Tilbake til Innstillinger», `ferdigKnappNokkel` i `lib/tilbake-adresse.ts`; gate (110) V1). Uten retur: «Til maskinregister» / «Til varekatalog». Reserve: Maskin og utstyr / Varelager.
- **TK24** utskrift av sjekklister: «Tilbake» går til lista med filtrene; reserve Sjekklister (før: `router.back()`).
- **TK25** punktvelgeren i tegningen beholder `router.back()`; når siden ble lastet helt med `?posisjonsvelger` (rehydreringen gir «start»), går «Avbryt» til Tegninger.
- **TK26** «Nytt prosjekt»: Firma › Prosjekter og firmaoppsettet sender `?retur`, Kom i gang videresender den; «Avbryt» går dit, ellers til prosjektvelgeren (`/dashbord`, som ikke er gyldig retur og derfor er reserven).
- Maskinimporten, vareimporten og «Nytt prosjekt» er statiske sider som leser `?retur` (`useSearchParams`); de er pakket i `<Suspense>` (kald `next build` krever det).
- Urørt: attesteringen (TK21), mal-sidene (TK16–TK19), maskinsidene (TK14–TK15), papirkurven (TK23), sider uten knapp (TK27).

## Kontekster og hooks

- `ProsjektKontekst` — Valgt prosjekt fra URL `[prosjektId]`, alle prosjekter, loading
- `ByggeplassKontekst` — Aktiv byggeplass + `standardTegning` (persistent, localStorage) + `aktivTegning` (visning). Posisjonsvelger: `startPosisjonsvelger(feltId)` → `fullførPosisjonsvelger(resultat)` → `hentOgTømPosisjonsResultat(feltId)`
- `BilderKontekst` — Visningsmodus (liste/tegning), plasseringsmodus (rapportlokasjon/GPS), datofilter, områdevalg
- `TreDViewerKontekst` — Persistent IFC 3D-viewer som lever i prosjekt-layouten. Holder modellStatuser, valgtObjekt, skjulteObjekter, aktiveFiltre, viewerRef (ViewerAPI). `ViewerCanvas`-komponenten rendres i 3d-visning/page.tsx men Three.js-scenen overlever navigasjon mellom ruter fordi all state og OBC-initialisering styres av konteksten. Typer, konstanter og hjelpefunksjoner er ekstrahert til separate filer under `3d-visning/`.
- `NavigasjonKontekst` — Aktiv seksjon + verktøylinje-handlinger
- `useAktivSeksjon()` — Utleder seksjon fra pathname
- `useVerktoylinje(handlinger)` — Registrerer handlinger per side med auto-cleanup
- `useAutoVaer(...)` — Auto-henter værdata fra Open-Meteo

### Feiltekst i tRPC-klienten (2026-11-05)

Dialogene viser `error.message` rått. Derfor oversettes to feiltyper ett sted, i `klientfeilLink` ([klientfeil.ts](../../apps/web/src/lib/klientfeil.ts)). Linken ligger først i lenkekjeden i `opprettTrpcKlient` ([trpc.ts](../../apps/web/src/lib/trpc.ts)). Ingen visning endres, og det kommer ingen toast eller banner.

| Tilfelle | Gjenkjennes ved | Tekst |
|---|---|---|
| Ingen kontakt | fetch-`TypeError` («Failed to fetch» / «Load failed» / «NetworkError when attempting to fetch resource»), eller 502/503/504 uten tRPC-kropp (`res.json()` gir `SyntaxError`) | `feil.ingenKontaktServer` |
| Sesjon utløpt | tRPC-kode `UNAUTHORIZED` | `feil.loggetUt` |

Alle andre feil slipper gjennom uendret. Det gjelder også serverens egne meldinger når feilen har tRPC-`data`/`shape`. Vakt: `src/lib/__tests__/klientfeil.test.ts` kjører hele kjeden mot falsk fetch.

### Personnavn i dokumentflyt: e-post og personkort (2026-11-05)

To personer kan ha samme navn. Personnavnene i dokumentflyt-oppsettet bruker derfor `PersonNavn` ([PersonNavn.tsx](../../apps/web/src/components/PersonNavn.tsx)). Det gjelder rollekolonnenes enkeltpersoner, personene i en utvidet gruppe og HMS-flytens behandlerliste ([HmsFlytKort.tsx](../../apps/web/src/components/hms/HmsFlytKort.tsx)).

- **Hover** viser e-posten via `Tooltip` fra `@sitedoc/ui`.
- **Klikk** åpner `PersonKort` (slide-over med bakteppe, samme kort som på Kontakter-siden). Kortet viser e-post, firma og faggruppe.
  - Medlemmet slås opp i `medlem.hentForProsjekt` på `projectMemberId`, ellers på `userId`. Det er samme cache som siden har fra før.
  - Kortets øvrige data og admin-gaten (`gruppe.hentMinFlytInfo.erAdmin`) hentes først når kortet åpnes.
  - Det er ingen API-endring.
- **Ikke prosjektmedlem:** firmaets HMS-ansvarlige som ikke er medlem av prosjektet, får bare e-post på hover. De har ingen knapp, fordi det ikke finnes noe kort.
- **Grupper og faggrupper** rendres som før.
- **Knappene på raden** (hovedansvarlig, redigerer, ×, «Legg til») er uendret. Klikk i navnet eller kortet bobler ikke videre til raden.

### Faggrupper og flyter uten faggruppe på flyt-siden (F13c, 2026-11-23)

[page.tsx](../../apps/web/src/app/dashbord/oppsett/produksjon/dokumentflyt/page.tsx), hjelpere i [flyt-gruppering.ts](../../apps/web/src/app/dashbord/oppsett/produksjon/_components/flyt-gruppering.ts):

- **«Uten faggruppe» (4A):** flyter med `faggruppeId = null` vises som en egen rad nederst i faggruppetabellen og utvides til de samme `DokumentflytKort`-ene (rediger/slett) som andre flyter. Før ble de hoppet over. **F13c-2 (F1):** HMS-flyter (eierløse, med en mal i domenet `hms`, `erHmsFlyt`) vises bare i HMS-flyt-kortet, ikke her. `dokumentflyt.hentForProsjekt` sender malens `domain` for dette.
- **Slett faggruppe (B):** søppelbøtta åpner en modal som lister flytene faggruppen eier eller står som ledd i, med rollen per flyt (`finnBerorteFlyter`). Står den i en flyt eller har kontakter, er «Slett» sperret med forklaring. Serverens avvisning vises i modalen (før: stille 412).
- **«Legg til faggruppe» (5A):** blå knapp rett under tabellen, over HMS-flyt. Feil fra `faggruppe.opprett` vises ved feltet.
- **Bare prosjektadmin endrer faggrupper (E):** rediger/slett-knappene på faggrupperadene og «Legg til faggruppe» vises bare når `gruppe.hentMinTilgang.erAdmin`. Samme på [faggrupper/page.tsx](../../apps/web/src/app/dashbord/[prosjektId]/faggrupper/page.tsx). Vanlige medlemmer ser faggruppene uten knapper; serveren avviser uansett.
- **Kontaktkortet (2A):** `PersonKort` har «Fjern fra prosjektet» for prosjektadmin på aktive medlemmer. Modal, så `medlem.fjern`; siste admin avvises av serveren og meldingen vises i modalen.

Vakt: `src/__tests__/f13c-flyt-gruppering.test.ts`.

### Fjerning fra dokumentflyt: bekreftelse og tomt ledd (L1, 2026-11-05)

×-knappen på et flytmedlem åpner `FjernMedlemModal` ([FjernMedlemModal.tsx](../../apps/web/src/app/dashbord/oppsett/produksjon/_components/FjernMedlemModal.tsx)). Den henter `dokumentflyt.forhandsvisFjerning` og sender `fjernMedlem`. Fjerningen er myk: raden avsluttes, loggen står.

- **A** — andre i leddet, ingen åpne dokumenter: bare bekreft. `nyHovedansvarligPmId` utelates; serveren velger bare ny hovedansvarlig hvis den fjernede var det.
- **B** — andre i leddet, åpne dokumenter: velg ny hovedansvarlig blant gjenværende (leddets hovedansvarlig er forhåndsvalgt). Knappen viser antallet som flyttes.
- **C** — eneste i leddet: velg erstatter blant prosjektmedlemmer utenfor leddet. Med åpne dokumenter er erstatter påkrevd; uten kan leddet stå tomt via «Fjern uten erstatter» (sender `null`, B10).

Et ledd uten medlemmer viser en gul stripe (`dokumentflyt.leddTomt`) for flytadmin i `FlytBoks` ([page.tsx](../../apps/web/src/app/dashbord/oppsett/produksjon/dokumentflyt/page.tsx)). Vakt: `_components/__tests__/fjern-medlem-modal.test.tsx`.

Vakt: `src/components/__tests__/person-navn.test.tsx`.

## Flerspråklig støtte (i18n)

**Teknologi:** `i18next` + `react-i18next`, initialisert i `apps/web/src/lib/i18n.ts`

**Språk:** støttes per `STOETTEDE_SPRAAK` i `packages/shared/src/i18n/index.ts` (kanon-liste med flagg). Norsk (nb) er kilde, engelsk (en) har manuell oversettelse. Andre språk genereres via `packages/shared/src/i18n/generate.ts` med Google Translate.

**Oversettelserfiler:** `packages/shared/src/i18n/nb.json` og `en.json`

**Arkitektur:**
- `SpraakVelger` i Toppbar — dropdown med flagg + språknavn
- `SpraakSynkroniserer` i Providers — synkroniserer localStorage ↔ DB
- `bruker.hentSpraak` / `bruker.oppdaterSpraak` — tRPC-endepunkter
- `User.language` felt i Prisma (default "nb")
- **Bare valgt språk lastes** (2026-11-17, ORDRE 3D-mobil 6; før lå alle 15 statisk i root layout, ~1,5 MB gzip på hver side): `nb` er statisk (fallback); de 14 andre er hver sin chunk via dynamisk `import()` i `lastere` (`apps/web/src/lib/i18n.ts`). `spraakKlart` henter lagret språk (`sitedoc-language`) ved oppstart; `byttSpraak` henter → `addResourceBundle` → `changeLanguage` → lagrer (feiler hentingen, beholdes gjeldende språk). i18next starter alltid på `nb`, så klientens første render matcher server-HTML-en.
- **Siste språkvalg vinner** (2026-11-24, ORDRE I18N-RACE): `aktiver()` nummererer forespørslene (`sisteForesporsel` i `apps/web/src/lib/i18n.ts`); en forbigått forespørsel laster fila ferdig, men kaller ikke `changeLanguage`, rører ikke `<html lang>` og lagres ikke — så en treg `spraakKlart` overstyrer aldri et `byttSpraak`. Feiler den siste hentingen, får forrige forespørsel gjelde. Test: `apps/web/src/lib/__tests__/i18n-race.test.ts`.
- **Ingen nb-blink:** `Providers` rendrer `SPRAAK_VENTER_SKRIPT` inline øverst; det skjuler siden (`visibility:hidden` på `<body>`, som har `suppressHydrationWarning`) før første maling **bare** når lagret språk ≠ nb, og `Providers` viser den igjen (`visSiden`) når `spraakKlart` er ferdig og nytt språk er tegnet — senest etter 4 s uansett. nb-brukere venter aldri. Unntak: første innlogging der språket bare finnes i DB (`SpraakSynkroniserer`) viser nb til fila er hentet, som før til `hentSpraak` svarte. Test: `apps/web/src/lib/__tests__/i18n-lazy.test.ts`.
- `StatusBadge` i `packages/ui` bruker `useTranslation()` direkte. Tar valgfri `lestAvMottakerVed`-prop — viser «Lest» med dato-tooltip når status er `sent` og mottaker har åpnet dokumentet

**Konvensjoner:**
- Nøkkelstruktur: `seksjon.nøkkel` (f.eks. `nav.dashbord`, `status.utkast`, `handling.lagre`)
- Statiske data utenfor komponenter bruker `labelKey` i stedet for `label`, kaller `t()` ved rendering
- Interpolering: `t("dashbord.proveperiode", { dager: X })`
- Nye strenger: legg til i **både** `nb.json` og `en.json`

**Oversatte sider:** Alle hovedsider, navigasjon, statuspaneler, modaler, malbygger, innstillinger, prosjektoppsett

## Oversettelsessystem (3 lag)

### Lag 1: UI-strenger (i18n)
Standard `i18next` + `react-i18next`. Alle UI-tekster i JSON-filer. Automatisk basert på `User.language`.

### Lag 2: Mal-innhold → arbeider (on-demand)
Firmainnhold (feltlabels, hjelpetekst, valgalternativer) oversettes on-demand når arbeider trykker 🌐-knappen.
- **Trigger:** 🌐-knapp i FeltWrapper, kun synlig når `User.language !== Project.sourceLanguage`
- **API:** `mal.oversettFelter` — batch-oversetter med TranslationCache
- **Visning:** Oversettelse under originaltekst (blå, italic). Erstatter ikke — viser begge
- **Motor:** Prosjektets konfigurasjon (OPUS-MT standard, Google/DeepL valgfritt)
- **Cache:** TranslationCache (SHA-256) — oversetter kun én gang per tekst per språkpar
- **Hook:** `useOversettelse` i `apps/web/src/hooks/useOversettelse.ts` (web) og `apps/mobile/src/hooks/useOversettelse.ts` (mobil) — kobler FeltWrapper til API. Web bruker `i18n.language`, mobil bruker `useAuth().bruker.language`

### Lag 3: Fritekst → firma (automatisk)
Arbeiderens fritekst auto-oversettes til prosjektspråket ved lagring.
- **Trigger:** Automatisk i `oppdaterData` (sjekkliste + oppgave) når `User.language !== Project.sourceLanguage`
- **Lagring:** `verdi` = oversettelse (prosjektspråk), `original` = { spraak, verdi, kommentar }
- **Visning:** Prosjektspråk som hovedtekst, original i grå boks under
- **Felttyper:** `text_field` verdier + `kommentar` på alle felttyper
- **Forbedring:** `forbedreOversettelse` mutation — manuell redigering ELLER re-oversett med bedre motor (DeepL)
- **Beskyttelse:** Admin-redigering overskrives ikke ved neste lagring (original-sjekk)

### Språkinnstillinger
- **Prosjekt.sourceLanguage:** Kildespråk (firma definerer). Velges i Prosjektoppsett
- **Folder.languages:** Målspråk per mappe (for dokumentoversettelse). Arv via `languageMode` (inherit/custom)
- **Folder.languageMode:** "inherit" arver fra forelder, "custom" har egne innstillinger
- **User.language:** Brukerens UI-språk (14 valg)
- **FtdDocument.detectedLanguage:** Auto-detektert språk fra innhold
- **FtdDocument.languageConfirmed:** Bruker har bekreftet språkavvik

### Språkdeteksjon
- `apps/api/src/services/spraak-deteksjon.ts` — ordfrekvens-basert, ~60 ord per språk, 14 språk
- Returnerer ISO 639-1 kode. Terskel: 3% treffrate
- Ved avvik mot prosjektspråk: varsel i dokumentlisten med 3 valg (bekreft+oversett, bekreft uten oversettelse, bruk forventet)

### Språkarv i mapper
- `apps/api/src/services/folder-spraak.ts` — `resolverSpråk()` med syklusdeteksjon (visited-set)
- Går opp foreldrekjeden til nærmeste `languageMode = "custom"` ancestor
- Rot med inherit → kun prosjektets kildespråk
- Batch: `resolverAlleSpråk()` for hele prosjektet

## Layout-komponenter

- `Toppbar` — Klikkbar logo (→ `/`), prosjektvelger, brukermeny, `SpraakVelger`, hamburgermeny (mobil). Admin: ShieldCheck-ikon, Firma: Building2-ikon
- **Runde 26-funn** (Kenneth 2026-12-02; 🟡 branch `fix/runde26-funn`, ikke merget): (1) feilen fra `prosjekt.settLivssyklus` vises via `livssyklusFeiltekst` (`lib/livssyklus-feil.ts`) på Firma → Prosjekter og i Prosjektoppsett — arkivgatens nøkkel (`livssyklus.gate.*`) oversettes i stedet for å vises rått. (2) `nytt-prosjekt` kaller `invaliderProsjektlister` (`lib/invalider-prosjektlister.ts`: `prosjekt.hentAlle/hentMine/hentSistBrukte` + `organisasjon.hentProsjekter`) i `onSuccess`, så toppbaren og venstre prosjektliste viser det nye prosjektet straks. (3) «Prosjektinnstillinger» i ⋮-menyen på prosjektets oversikt er åpen for prosjektadmin ELLER firmaadmin for prosjektets eierfirma (`prosjekt.erFirmaAdmin`). Test: `lib/__tests__/runde26-funn.test.ts`.
- **Modulsjekk på prosjektsider** (ORDRE 01.12, Kenneth «Sider som bare skal finnes når en modul er på, skal selv sjekke modulen, ikke bare menyen. Dette er et hull, ikke en funksjonsendring.»; 🟡 branch `fix/modulsjekk-prosjektsider`, ikke merget): `[prosjektId]/layout.tsx` pakker sidene i `ProsjektModulVakt` (`components/layout/ProsjektModulVakt.tsx`). Vakta slår opp menyelementet for adressens første ledd (`elementForProsjektSti`, via `hrefForSidebarElement`) og bruker samme regel som menyen, `modulSynlig` (`sidebar-elementer.tsx`): prosjektmodul aktiv (`kreverModul`), Timer/Varelager aktiv på prosjektet, og gjesteregelen (15). Er modulen av, vises «Modulen er ikke aktivert på dette prosjektet» (`prosjekt.modulIkkeAktivert.tittel/beskrivelse`) i stedet for sida; mens modullista hentes, en spinner. Gjelder HMS, Kontrollplan, Økonomi, PSI, Mannskap, Timer (med undersider) og Vareforbruk; 3D (gruppemodul/IFC) er utenfor. Menyen er uendret. Tester: `components/layout/__tests__/prosjekt-modulvakt.test.ts` (VAKTTEST: vakta og menyen gir samme svar).
- **Prosjekter i andre firma** (POST 2026-11-15 (15), ✅ merget `ca50ba1f`): prosjektvelgeren i `KontekstChip.tsx` viser prosjekter der brukeren er medlem, men eierfirmaet ikke er et firma brukeren er aktivt ansatt i, i egen gruppe «Prosjekter i andre firma» (`prosjektVelger.andreFirma`, ?-tekst `prosjektVelger.andreFirmaHjelp`), med eierfirmaets navn bak prosjektnavnet. Kilde: `prosjekt.hentGjesteprosjekter`; de tas ut av hovedlista. `prosjekt-kontekst.tsx` nullstiller ikke et valgt gjesteprosjekt ved firmabytte (`skalNullstilleProsjekt`, `lib/gjesteprosjekt.ts`) og eksponerer `gjesteprosjekter` + `valgtGjest`. Sidemenyen (`sidebar-elementer.tsx`) skjuler Timer for gjest uten firmakobling og Vareforbruk alltid for gjest (`skjulFirmaModulForGjest`, `@sitedoc/shared`).
  - 🟡 **Skjules alltid for sitedoc-admin, også i eget firma** (ADMIN-UTEN-GJESTEGRUPPE, Kenneth 2026-11-26, branch `fix/admin-uten-gjestegruppe`, ikke merget; utvider ADMIN-GJEST `e4fd5839`, som bare skjulte gruppen i et firma admin ikke er ansatt i). Kenneth, innlogget i eget firma SiteDoc Myrhaug: «jeg skal ikke se andre prosjekter en sitedoc sine. Jeg må forstå at skal jeg til A.markussen sitt prosjekt, da bytter jeg firma først». På spørsmålet om gruppen skal skjules for sitedoc-admin alltid, mens vanlige brukere beholder den: «2 ja». Begrunnelse: admin kan bytte til ethvert firma; en vanlig bruker eller company_admin kan ikke bytte til et firma hen ikke er ansatt i, og for dem er gruppen eneste vei inn — den står uendret for dem.
    - **Kode:** `erAdminUtenGjestegruppe(rolle)` (`packages/shared/src/utils/gjesteprosjekt.ts:64`) er sann for `sitedoc_admin`, uavhengig av valgt firma; ukjent rolle gir ikke admin-atferd. Den erstatter `erAdminIFremmedFirma`, som tok `erAnsattIValgtFirma` i tillegg. Gruppen bygges med `velgerGjestegruppe` (`KontekstChip.tsx:262`). Hovedlista er uendret: `prosjekt.hentAlle` gir sitedoc-admin bare det valgte firmaets prosjekter, så gjesteprosjektene vises ikke noe sted før admin bytter firma. Uten valgt firma gir `hentAlle` alle kundeprosjekter i hovedlista, som før.
    - **Valgt gjesteprosjekt:** står admin med et gjesteprosjekt valgt som ikke eies av valgt firma, nullstilles valget som ved firmabytte (`gjesteIderForNullstilling`, `prosjekt-kontekst.tsx:132`). Effekten kjører ved hver endring av valgt prosjekt, firma og gjesteliste, så et lagret valg (`localStorage` `sitedoc-valgt-prosjekt`, eller prosjekt-ID i URL) nullstilles også uten firmabytte; på prosjekt-URL sendes admin til `/dashbord`. Et gjesteprosjekt eid av valgt firma beholdes. Vanlige brukere og company_admin: uendret (15). `valgtGjest`/Timer-skjuling og `verifiserProsjektmedlem` er urørt.
    - **Test:** `packages/shared/src/utils/gjesteprosjekt.test.ts` § ADMIN-UTEN-GJESTEGRUPPE (admin i eget firma rød mot `erAdminIFremmedFirma`-regelen, vist med negativkontroll), kildevakter `lib/__tests__/prosjektvelger.test.ts` og `lib/__tests__/gjesteprosjekt.test.ts`.
- **Prosjekt- og byggeplassvelger** (ORDRE 2026-11-15 (18) + TILLEGG, 🟡 `feat/prosjektvelger-byggeplass`, ikke merget): `KontekstChip.tsx` har to nivåer, firma og prosjekt. Det eget byggeplass-steget og B2-auto-avanseringen (`avventerByggeplass`) er fjernet. Prosjektnivået viser prosjektlista øverst (`max-h-56`, inkl. «Prosjekter i andre firma») med «N byggeplasser» under hvert navn, og byggeplassene for det **markerte** prosjektet under (`kontekstChip.byggeplasserFor`, søk ved > 6, «Sist brukt»). Det er likt for ett og flere prosjekter.
  - **Markering vs. valg:** trykk på prosjekt markerer bare (`markertId`; startverdi er aktivt prosjekt). Trykk på byggeplass kaller `velgByggeplass(b, markertId)`, deretter `velgProsjekt` hvis prosjektet er et annet, og lukker. Aktiv byggeplass har hake (`Check` i `TraktRad`s `handling`-slot, `erByggeplassAvhuket`). Prosjekt med 0 byggeplasser, eller der `bygning.hentForProsjekt` feiler, velges direkte (`vedProsjektTrykk`).
  - **Antall:** `trpc.useQueries`, én `bygning.hentForProsjekt` pr. synlig prosjekt, bare mens velgeren er åpen (`staleTime` 60 s, `retry: false`).
  - **Filterets byggeplass — husk siste valg** (ORDRE 2026-11-15 (22), 🟡 `fix/byggeplassfilter-husk`, ikke merget; erstatter (18) A1): `byggeplass-kontekst.tsx` avleder `aktivByggeplass` med `velgFilterByggeplass` (`@sitedoc/shared`): ny innsjekk → sist valgte → null («Velg byggeplass»). Web har ingen GPS. Nyeste hendelse vinner. Innsjekk = PSI `mannskap.minStatus` (`byggeplassId` + `innsjekkTid`), bare når PSI-modulen er aktiv (`modul.hentForProsjekt`, `retry: false`). Sist valgte = nyeste av nettleseren (`sitedoc-aktiv-bygning`, nå `{id,name,number,tid}`; eldre format uten `tid` leses som tid 0) og brukerminnet `sistBruktByggeplass` (radens `oppdatert`). Aldri «første»: en utgått lagret streng fra før TILLEGG (22) (`rensLagretByggeplassValg`, `@sitedoc/shared`) og en id som ikke finnes i prosjektet leses som intet valg. `opprettByggeplass` (nye dokumenter) er satt bare når det manuelle valget er det aktive — en innsjekk-avledet byggeplass går ikke inn på nye dokumenter. `harByggeplasser`/`byggeplasserLastet` styrer `components/ByggeplassFilterPort.tsx`. Firmabytte nullstiller ikke lenger noe. `velgByggeplass(b, prosjektId)` for et annet prosjekt skriver bare den prosjektets storage ((18) vilkår 1 står). Test: `kontekst/__tests__/byggeplass-kontekst-a1.test.tsx`.
  - **Lister uten valg (22):** sjekklister, oppgaver, HMS (avvik/SJA/RUH; statistikk urørt) og bilder (listevisning; kart- og tegningsvisning urørt) pakkes i `ByggeplassFilterPort`. Har prosjektet byggeplasser og ingen er valgt, vises «Velg byggeplass» med ett-klikks-knapp pr. byggeplass (`velgByggeplass` = manuelt valg, huskes); bildelista spør ikke serveren da. Prosjekt uten byggeplass: én linje «Prosjektet har ingen byggeplass» + «Legg til byggeplass» (`/dashbord/oppsett/byggeplasser`, kun for `useKanManageField()`), og lista vises som før. Sjekklisters `byggeplassFilterAv`-bryter er fjernet. Uten valg viser toppvelgeren (`KontekstChip.tsx`) «· Velg byggeplass». Med valgt byggeplass sier sjekklistens filterlinje «Viser denne byggeplassen + dokumenter uten byggeplass» (`byggeplass.viserByggeplassOgUtenByggeplass`). `TegningerPanel.tsx` har ikke «Alle lokasjoner», og klikk på aktiv byggeplass fravelger ikke lenger. Dokumentsøk søker fortsatt hele prosjektet; kontrollplan er uendret.
  - **Fjernet atferd (TILLEGG (22), Kenneth 2026-11-15):** «Hele prosjektet» er borte fra all web-UI: sjekklistekolonnen viser «—» og bilde-kortet ingen merkelapp for dokumenter uten byggeplass (før grå «Hele prosjektet»), mannskapslista har ikke lenger suffikset, og detalj-chipen på sjekkliste/oppgave viser alltid «—» uten byggeplass. Eksporten `HELE_PROSJEKTET_VALG` og `velgStandardByggeplass` i `@sitedoc/shared` er fjernet. Slettede i18n-nøkler: se [hjelpetekster.md](hjelpetekster.md). Vakt: `lib/__tests__/byggeplassChipVisning.test.ts` (inkl. negativkontroll over web- og mobilfiler).
  - **Byggeplass på nye dokumenter** (ORDRE 2026-11-15 (20), 🟡 `fix/dokument-byggeplass-ikke-valgt`, ikke merget): sjekklister-, oppgaver- og HMS-siden sender `opprettByggeplass`/`opprettTegning` fra `byggeplass-kontekst.tsx` til `sjekkliste.opprett`/`oppgave.opprett`, ikke `aktivByggeplass`/`standardTegning`. `opprettByggeplass` avledes med `velgByggeplassUtenGjett` (= `velgTimerByggeplass`, `@sitedoc/shared`): lagret valg (eget trykk, `sitedoc-aktiv-bygning` eller (a) brukerminnet), ellers ingen. A1-forvalget (c) «første» merkes `erForvalgtForste` og lagres ikke lenger i `sitedoc-aktiv-bygning`, slik at gjettet ikke leses inn igjen som lagret valg. Velgeren og listefilteret viser fortsatt forvalget. Rester lagret av det gamle A1-autovalget før (20) teller som lagret valg. Tegning med byggeplass bestemmer fortsatt på serveren (`oppgave.ts`). Tester: `kontekst/__tests__/byggeplass-kontekst-a1.test.tsx` (20), `app/dashbord/opprett-byggeplass-kilde.test.ts`.
  - **«Byggeplass ikke valgt · Velg»** (ORDRE 2026-11-15 (20) linja + (20b), 🟡 samme branch, ikke merget): `lokasjonOmfang` er `punkt|byggeplass|omrade|null` (`apps/api/src/routes/lokasjon-omfang.ts`, uendret fra før (20)). Oppretting under filteret sender `opprettByggeplass` (lagret valg → GPS → ingen); en utgått lagret streng gir null og når aldri dokumentet. Sjekkliste- og oppgave-detaljen viser `components/ByggeplassIkkeValgtLinje.tsx` når `visByggeplassIkkeValgt` er sann; «Velg» åpner chip-nedtrekket (sjekkliste, `åpneSignal` på `DokumentKontekstChipLinje`) eller `LokasjonVelger` (oppgave, `åpneSignal`). Byggeplass-chipen på sjekklisten har ikke tomvalg (byttet går via `byggeplassByttInput`, flyttet til `@sitedoc/shared` og re-eksportert fra `lib/dokument-lokasjon.ts`). Byggeplass-chipen på sjekkliste og oppgave viser «—» når dokumentet mangler byggeplass (`lib/__tests__/byggeplassChipVisning.test.ts`). `LokasjonVelger` henter alltid byggeplassene og kan sette byggeplass uten tegning; uten valgt byggeplass (`manglerByggeplassValg`, `lib/dokument-lokasjon.ts`) viser nedtrekket «Velg byggeplass …», og «Gjelder hele byggeplassen» og fritekst er sperret med forklaring. Linja skjules når malen har `showLocation=false`. Ingen PDF-endring. Tester: `byggeplassIkkeValgt.test.ts` (shared), `lib/__tests__/dokument-lokasjon.test.ts`.
  - (POST 2026-11-15 (16), ✅ merget `0ec0cc0c`) Gruppen «Prosjekter i andre firma» tar bare prosjekter der eierfirmaet ≠ valgt firma (`gjesteprosjekterIAndreFirma`, `@sitedoc/shared`). Har brukeren valgt et firma hen ikke er ansatt i (typisk sitedoc_admin), står det firmaets prosjekter i hovedlista med Alle/Mine-filteret. Raden for `valgtProsjekt` er markert uansett side og i begge grupper (`erProsjektRadValgt`, `lib/prosjektvelger.ts`) — før krevde markeringen `prosjektScope === "enkelt"` (prosjekt-ID i URL), så ingen rad var markert på firmasider. `valgtGjest`/Timer-skjuling er uendret.
- **Avstander-fanen, kontor↔kontor** (POST 2026-11-15 (16) punkt 3, ✅ merget `0ec0cc0c`): «Rett avstand» i `apps/web/src/app/dashbord/firma/oppmotesteder/AvstanderFane.tsx` viser både km og kjøretid for et kontor-par, forhåndsutfylt, og lagrer begge (`kontorAvstandSkjema.ts`). Manglende par fylles på serveren når fanen leses — se [timer.md § Kontor↔kontor-avstand](timer.md).
- `HovedSidebar` — 60px ikonbar (`hidden md:flex`), deaktiverte ikoner uten prosjekt
- `SekundaertPanel` — 280px panel (`hidden md:flex`)
- `Verktoylinje` — Kontekstuell handlingsbar
- `SokModal` — «Søk overalt» (Ctrl/Cmd+K). Grupper INNSTILLINGER + SIDER fra `useSokRegistry` (hub-kort + sidebar, `matchScore`), vises straks. **SØK-2 (2026-11-11):** inne i et prosjekt kommer gruppa DOKUMENTER etter: `useDokumentSok` kaller `ftdSok.sokDokumenter` (`limit` 20) — samme port som Dokumentsøk (medlemskap + `hentTilgjengeligeMappeIder`/`mappeKlausulSql` på serveren, ingen klientfiltrering). Regler i `lib/dokument-sok-ctrlk.ts`: minst 3 tegn, debounce 250 ms, ett treff pr. dokument (beste chunk), maks 5. Rad = filnavn + utsnitt (`byggUtsnitt`/`UtsnittVisning`, som Dokumentsøk). Enter/klikk → `/dashbord/{p}/dokumenter/{id}/les?highlight={q}` (leseren scroller første `<mark>` i syne); siste rad «Se alle i Dokumentsøk» → `/dashbord/{p}/sok?q={q}` (siden fyller inn og søker). «Søker i dokumenter …» mens kallet går; «Ingen treff» først når begge er tomme og kallet er ferdig. Tastaturnavigasjonen går over alle grupper i visningsrekkefølge. Modul-gating av dokumentgruppa: egen BACKLOG-sak. Tester: `lib/__tests__/dokument-sok-ctrlk.test.ts`, `apps/api/src/services/sok-tsquery.test.ts`.

## Paneler

- `DashbordPanel` — Prosjektliste med søk
- `SjekklisterPanel` — Statusgruppe-filtrering, standard-tegning badge
- `OppgaverPanel` — Status- og prioritetsgrupper
- `MalerPanel` — Malliste med søk
- `EntrepriserPanel` — Entrepriseliste med søk
- `TegningerPanel` — Byggeplass+tegningstrevisning med etasje-gruppering, stjerne-standard
- `BilderPanel` — Visningsmodus-toggle (liste/tegning) + tegningsvelger med byggeplass/etasje-tre
- `MapperPanel` — Klikkbar mappestruktur med søk

**Metadata S-pakke (`feat/metadata-s-pakke`, 2026-11-04):**
- **B-0 periodefilter:** `DokumentPeriodeFilter.tsx` i verktøylinja på `sjekklister/page.tsx` og `oppgaver/OppgaveListe.tsx` —
  velg felt (opprettet / endret) og hurtigvalg. Filtreringen er klient-side via `filtrerPaaPeriode`
  (`@sitedoc/shared` `utils/periode.ts`); ingen API-endring. Til-datoen er inklusiv hele dagen; midnatt dagen etter er
  utenfor (`innenforPeriode`, `>=`).
- **B-1 område:** kolonnen `tabell.omrade` (`rad.omrade?.navn`) i begge listene, filtrerbar via `Table`. Regelen ligger i
  `apps/web/src/lib/omradeFilter.ts` (`omradeFilterAlternativer` + `visOmradeFilter`: vises bare når lista har minst ett
  område). Krever omrade-include i `sjekkliste/oppgave.hentForProsjekt` (låst av `hentForProsjekt-omrade.test.ts`); mot
  eldre API er alle verdier tomme og filteret skjules.
- **Metadata M-pakke (`feat/metadata-m-pakke`, 2026-11-04) — B-2/B-3/B-4:** valgbare kolonner (av som standard, gruppe
  `kolonne.hvemOgNaar` i kolonnevelgeren) i `sjekklister/page.tsx` og `oppgaver/OppgaveListe.tsx`: «Sendt av/Sendt»,
  «Godkjent av/Godkjent», «Lukket av/Lukket», «Sist utfylt av/Sist utfylt», «Signatur». Felles kolonnedefinisjoner i
  `components/DokumentMetadataKolonner.tsx` (`METADATA_KOLONNE_IDER`, `byggMetadataKolonner`), rene hjelpere i
  `lib/dokumentMetadata.ts` (celle-tekst, filterverdi, adaptive personlister, `signaturSorterVerdi`: komplette malfelt
  først, så rene SJA-dokumenter med signaturer (flest først), så de som mangler (mest signert først), uten
  signaturfelt sist). Signaturcella: malfelt «✓»/«m/n», SJA bare «N signert» (`tabell.sjaSignert`, aldri «av N» —
  Kenneth 04.11), begge «m/n · N signert», SJA med 0 signert legger ikke til noe. Person-kolonnene er filtrerbare; «Sist utfylt av»-filteret («Utfylt av»)
  treffer alle i endringsloggen via `hentFlereVerdier` i `@sitedoc/shared` `tabellFilter.ts`. Signatur filtreres på
  Signert / Mangler / Uten signaturfelt (`signaturFilter.*`); malfeltene styrer kategorien, et rent SJA-dokument er
  Signert med minst én signatur, ellers Mangler. `utfylling === null` (endringslogg av i malen) → «—» med
  tooltip `metadata.endringsloggAv`. `DokumentPeriodeFilter` får `statusFelt` (sendt/godkjent/lukket) når lista har
  `statushendelser`; datoen hentes av `periodeDato` (`utils/periode.ts`). Mot eldre API mangler feltene → personlister
  tomme, statusfeltene skjules. Test: `lib/__tests__/dokumentMetadata.test.ts`.
- **B-5 tegningsmetadata i `TegningerPanel`:** hver rad får en metalinje «Rev. B · Godkjent · DWG · Utgitt 03.11.2026»
  (bare delene som finnes; `tegningMetaTekst` i `tegningListeFilter.ts`, datoen i UI-språket). Kildeformat = filendelsen i `originalFileUrl` (`utledKildeformat`), siden `fileType`
  overskrives til svg/png etter konvertering. Under søkefeltet ligger adaptive nedtrekk for status, kildeformat og
  georeferanse (`apps/web/src/lib/tegningListeFilter.ts`): et nedtrekk vises bare når tegningene har ≥ 2 ulike verdier
  eller filteret er satt. Med aktivt filter skjules byggeplasser uten treff, også ved navnetreff. Data kommer fra
  `bygning.hentForProsjekt` (select utvidet med `revision`, `status`, `issuedAt`, `originalFileUrl`). Status-etikettene
  deles med `RedigerTegningModal` via `TEGNING_STATUS_NOEKKEL`. B-6 (tegningsfilter på mobil) er ikke med.

## Malbygger

Drag-and-drop i `apps/web/src/components/malbygger/`: `MalBygger`, `FeltPalett`, `DropSone`, `DraggbartFelt`, `FeltKonfigurasjon`, `BetingelseBjelke`, `TreprikkMeny`.

- **Faste felt** (metadata): Emne, Bestiller-entreprise, Lokasjon — vises øverst i «Faste felt»-seksjonen med øye-toggle (`showSubject`, `showEnterprise`, `showLocation` på `ReportTemplate`)
- **Lokasjon settes IKKE i opprettelsesmodal** — settes automatisk fra tegning ved klikk, eller kobles etterpå via tegningsvisning. Byggeplass/tegning-dropdown er fjernet fra opprettelseskjema (web + mobil)
- **Byggeplass følger dokumentet (ORDRE 28, 2026-11-06):** opprett-stedene (oppgaver-siden, HMS avvik/RUH, tegninger-siden) sender aktiv byggeplass som `byggeplassId`; lister og detalj viser `byggeplass ?? drawing.byggeplass` (`apps/web/src/lib/dokument-lokasjon.ts`). Tegningsbytte på web går allerede via `LokasjonVelger` (byggeplass- og tegningsnedtrekk) i oppgave- og sjekkliste-detalj så lenge dokumentet er utkast — ingen ny knapp
- **Oppgavelisten følger toppbaren (TILLEGG ORDRE 28):** `oppgaver/OppgaveListe.tsx` sender aktiv byggeplass til `oppgave.hentForProsjekt` via `oppgaveListeInput` (`apps/web/src/lib/oppgaveListeInput.ts`); serveren scoper med fire-ledds `byggeplassFilterViaTegning`. Ingen aktiv byggeplass = ufiltrert, (22) bare for prosjekt uten byggeplasser (ellers viser `ByggeplassFilterPort` «Velg byggeplass»). Paritet med HMS-siden og mobil. Område/«hele byggeplassen» i oppgavens `LokasjonVelger` (`drawingId: null`) beholder oppgavens byggeplass (integrasjonstest `task-byggeplass.integration.test.ts`).
- Rekursiv `RekursivtFelt`-rendering med nesting
- Repeater: grønn ramme, uten BetingelseBjelke
- Slett-validering: blokkeres ved bruk (JSONB `?|` operator)
- Rekkefølge: topptekst-sone først, deretter datafelter
- Entreprise-dropdown i opprettelse viser kun brukerens entrepriser (`hentMineEntrepriser`)

## Opprettelsesflyt — ett-klikk (P4b, 2026-07-29)

Oppgaver og sjekklister opprettes med **maks 2 klikk før utfylling** (ideal 1). «Opprett»-knappen (`useVerktoylinje`) → dokumentet opprettes som utkast → detaljsiden i **utfyllingsmodus**. Alt utledes fra kontekst; overstyring skjer INNE i utfyllingen, aldri som forhåndssteg. Auto-utledet ved opprett:
- **Bestiller-/utfører-faggruppe**: fra valgt dokumentflyt (flyt-kandidat)
- **Tittel**: malnavn (løpenummer vises separat, `sjekkliste.ts` `number`-kolonne → `prefix-NNN`)
- **Byggeplass/tegning**: aktiv header-kontekst (`useByggeplass` — sjekkliste tar `byggeplassId`+`drawingId`, oppgave kun `drawingId`)
- **Prioritet**: default «medium»

**Auto-hopp (`åpneMalVelger` i `sjekklister/page.tsx` + `oppgaver/OppgaveListe.tsx`):**
- Nøyaktig 1 opprettbar mal → opprett direkte (1 klikk).
- Flere maler → sist-brukt-signal (`useSistBrukteMal`, hooks/) avgjør. Entydig treff → opprett direkte (1 klikk); ellers ETT mellomvalg (mal-velger, 2 klikk). Aldri gjett blindt.
- ⚠️ **`useSistBrukteMal` er KLIENT-LOKAL INTERIM** (localStorage, nøkkel per bruker+flyt) — flyttes server-side hvis/når malbytte-saken bygger server-støtte.
- ⚠️ Toppknappens onClick bruker en **ref** (`åpneMalVelgerRef.current()`), ikke funksjonen direkte: `useVerktoylinje` re-registrerer kun ved deps-endring, så en direkte referanse frøs en stale `åpneMalVelger` (tom data) → auto-hopp utløstes aldri (gjaldt òg P2s 1-mal-auto-hopp). Fikset 2026-07-30.

**Flyt-gruppert mal-velger:** ved flere registrator-flyter grupperes velgeren per dokumentflyt (flyt = overskrift v/≥2, maler under) — klikk entydig, ingen steg-2. Klient-side invertering av `mal.opprettbareFlytIder`.

**pkt 0 — tilgjengelighets-filter (server, delt kilde):** `mal.hentForProsjekt` (`api/routes/mal.ts`) returnerer additivt `opprettbar` + `opprettbareFlytIder`, utledet via `hentBrukersOpprettFlytMedlemskap` (`tilgangskontroll.ts` — SAMME fn opprett-valideringen avviser på). Velgeren + auto-hopp tilbyr KUN opprettbare maler; utilgjengelige skjules bak «vis utilgjengelige (N)» m/grunn. HMS-maler alltid opprettbare. **Ikke hard-filter** — mal-admin trenger alle. Mobil `MalVelger` arver samme kall. Bakgrunn: mal-velgeren tilbød maler som ble avvist ved innsending (Kenneth-mobiltest).

**Malhenting fra arkiv (én modal, `feat/hent-fra-arkiv` 2026-09-12):** all henting av maler til et prosjekt går nå via `HentFraArkivModal` (`components/bibliotek/`) med to faner — Firmaarkiv og SiteDoc-arkiv — gatet av `arkivTilgang` (prosjektadmin: kun firmaarkiv; firmaadmin: begge; vanlig medlem: ingen; standalone-prosjekt m/`organizationId=null`: ingen SiteDoc-fane). Erstatter både «Importer fra firma»-dropdown-valget (foldet inn i modalen) og det gamle **`BibliotekPanel.tsx` som er SLETTET** — det bar to-nivå-hoppet arkiv→prosjekt, mot Kenneths vedtak «lån kun fra nivået rett over». 🔴 **Tilsiktet funksjonsbortfall:** prosjektadmin mister direkteimport fra NS 3420-biblioteket (vedtatt, ikke regresjon). Steg 3 versjonspublisering er egen runde.

**Kontekst-chip-linje i utfyllingsmodus:** `DokumentKontekstChipLinje` (`components/kontekst-chip/`, delt m/ P4c timer, bygd på hevede trakt-primitiver fra `KontekstChip`) viser prosjekt · byggeplass · faggruppe · mal øverst på detaljsiden. Byggeplass/faggruppe = velgere (overstyring via eksisterende `oppdater`-mutasjon; faggruppe kun i utkast). Redigerbar tittel (blyant → input, Enter/blur lagrer). **Mal-chip = display-only** — malbytte etter opprettelse krever ny server-mutasjon (`templateId`-bytte + sjekkpunkt-migrering), backlogget som egen sak.

Ingen skjemamodal med felter — kun (evt.) mal-velger. Emne/beskrivelse/lokasjon redigeres i detaljvisningen.

**Oppgave fra felt — flere oppgaver pr. felt (C, 2026-10-07):** Et felt kan ha FLERE oppgaver — hver vises som en egen blå chip, og `+Oppgave` blir stående ved siden av (erstattes ikke), så ett felt kan utløse flere oppgaver. Datamodellen tillot dette alt (`Task.checklistFieldId` ikke unik, ingen server-sjekk); kun klienten begrenset til én. `FeltWrapper` tar nå `oppgaver: {id, nummer?}[]` (ikke `oppgaveNummer`/`oppgaveId`), og speiler repeater-radenes chip-mønster (`RepeaterObjekt.tsx`). Repeater-radene er uendret (per-rad `radOppgaver`).

## Lokasjon i detalj

`LokasjonVelger`-komponent (`apps/web/src/components/LokasjonVelger.tsx`): klikkbar lokasjon-rad i oppgave/sjekkliste-detalj.
- Viser byggeplass + tegning (eller "Ikke satt")
- Klikk → modal med byggeplass/tegning-velger + tegningsvisning
- For oppgaver: klikk på tegning for å plassere punkt (positionX/Y)
- API: `oppgave.oppdater` og `sjekkliste.oppdater` aksepterer `drawingId`, `positionX`, `positionY`, `buildingId`
- **Åpner på dokumentets byggeplass** (ORDRE 29 #1/#5, 2026-11-06): prop `byggeplassId` (dokumentets egen); velgeren starter der, ikke på toppbarens aktive. Områdelista filtreres til valgt byggeplass (`filtrerOmrader`, `apps/web/src/lib/dokument-lokasjon.ts`); bytte byggeplass nullstiller valgt område. Handlerne sender byggeplassen med (`byggeplassForLokasjon`) — prosjekt-tegning gir `undefined` (uendret byggeplass)
- **Byggeplassen følger tegningen** (ORDRE 2026-11-15 (21), 🟡 `fix/byggeplass-folger-tegning`, ikke merget): har sjekklisten tegning, er byggeplass-chipen deaktivert med forklaringen «Byggeplassen følger tegningen. Velg en tegning fra en annen byggeplass for å bytte.» (`kontekstChip.byggeplassFolgerTegning`, `kanVelgeByggeplassDirekte` i `@sitedoc/shared`), og «Byggeplass ikke valgt»-linja vises ikke. I `LokasjonVelger` er byggeplass-nedtrekket da bare et filter for tegningslista: fritekst, område og «Gjelder hele byggeplassen» holdes på dokumentets byggeplass, og en tegning fra en annen byggeplass flytter dokumentet dit (tegning og punkt beholdes). Uten tegning er byttet som før.
- **Byggeplass-chipen** (ORDRE 29 #6) sender `byggeplassByttInput` (bare uten tegning, se over): ny byggeplass + `drawingId`/`omradeId`/`lokasjonOmfang`/pinne = `null`, så dokumentet aldri peker på en tegning eller et område på en annen byggeplass. Tomt omfang på et utkast gjør at velgeren åpnes automatisk (eksisterende `autoÅpne`-regel i sjekkliste-detalj)

## Tabellvisning — konfigurerbar kolonnevelger

Oppgave- og sjekkliste-lister bruker konfigurerbar tabellvisning med:

**Velg parameter** — `KolonneVelger` i `sorterbar`-modus (2026-11-04): valgte kolonner øverst som dra-liste, så
tilgjengelige kolonner som avhukinger. Prefix, Nr og Status er låst (flyttbare, ikke fjernbare). **Plassering** (RETUR 4, Kenneth 2026-12-10: «når velg parameter benyttes. da er en del av valgene skjult nederst»): panelet står fast i vinduet, regnet fra knappen (`beregnVelgerPlass` i `KolonneVelger.tsx`). Høyden er plassen som er igjen under knappen; er det mer plass over, åpner det oppover. Plassen under slutter over testpanelet: velgeren trekker fra `--sitedoc-bunn-dekket` (`lesBunnDekket`, samme kontrakt som `useFlytendeListe`; Kenneth 2026-12-10 runde 55: «flere av parametermodalene ble skult nederst av testpanelet»). Uten testpanel er variabelen 0 og plasseringen som før. Test: `__tests__/kolonnevelger-plass.test.tsx`. Lista ruller inne i panelet. Knappen er forelderen (`relative`-boksen), eller `anker` der velgeren står et annet sted i DOM-en (attesteringen). Gruppene:
- **Kolonner**: Prefix, Løpenummer, Tittel, Status, Flyt, Emne, Ansvarlig, Opprettet av, Entrepriser, Mal, Datoer
- **Posisjon**: Byggeplass, Etasje, Tegning (separate kolonner)
- **Verdier**: Dynamiske felt fra malenes `ReportObject`-er (`list_single`, `traffic_light`, `integer`, `decimal`, `text_field`, `person`, `signature`, `calculation`, etc.)
- **Spesialformatering**: Trafikklys 🟢🟡🔴, dato nb-NO format, signatur ✓/—, person/firma-navn (ikke ID)

**Flyt-kolonnen**: `FlytIndikator`-komponent per rad. Filtrering/sortering via `hentFlytLedd()`.

**Ansvarlig** = hvem som har dokumentet nå: `recipientUser` → `recipientGroup` → fallback `responderEnterprise`. Oppdateres ved videresending.

**Resizable kolonner**: Dra-håndtak i header. Header-styling: `bg-gray-100`, `border-b-2`, `text-[11px] font-semibold tracking-wider`. `table-layout: fixed`.

**Filtrering**: Dropdown per kolonne (filter-ikon i header). Verdier bygges dynamisk fra data. Filter-tags vises over tabellen med × og nullstill.

**Sortering**: Klikk header for å sortere opp/ned.

**Flytte kolonner** (2026-11-04): grep-håndtak til venstre i hver overskrift (`components/FlyttbareKolonner.tsx`,
dnd-kit `horizontalListSortingStrategy` + `KeyboardSensor`). `@sitedoc/ui` `Table` har ingen dnd-kit; den tar en
valgfri `renderKolonneHode`-render-prop (`KolonneHode` med ferdige th-props og innhold), og web pakker `<Table>` i
`<FlyttbareKolonner>`. Håndtaket stopper klikk, så sortering, bredde-dragning og filterikonet virker som før.
Avkrysningskolonnen (`velgbar`) er ikke en kolonne og står alltid først.

**Lagring**: `useTabelloppsett` hook — aktive kolonner, rekkefølge og bredder lagres i database per bruker
(`User.tabelloppsett` JSON, ingen migrering). Én kilde til rekkefølgen: hodet og velgeren kaller begge
`handleRekkefolgeEndring`. `kolonner: string[]` er visningsrekkefølgen når `rekkefolge: true`; oppsett uten flagget
(lagret før 04.11, også migrert fra localStorage) vises i sidens standardrekkefølge (`kanoniskRekkefolge`). Påslått
kolonne havner sist; «Nullstill» lagrer standardkolonnene uten flagg. Logikk: `lib/kolonneRekkefolge.ts`. Debounced
saving (800ms).

## Standardemner (EMNE_KATEGORIER)

Forhåndsdefinerte emnekategorier i `@sitedoc/shared`: HMS (14), Kvalitet (15), Befaring (6), Godkjenning (6). I malbyggeren velges kategori via dropdown → fyller `subjects`-arrayen automatisk. Emner vises som tags med × for fjerning. Øye-toggle skjuler emne-feltet.

## E-postvarsling

Ved sending og videresending av oppgaver/sjekklister sendes e-post til mottaker (person eller alle i gruppe) via Resend. Inneholder dokumentinfo, avsendernavn, kommentar og direktelenke. Fire-and-forget — blokkerer ikke statusendring.

## Dokumentheader og handlingsknapper

### Header-layout (sticky)
Detaljsider (sjekkliste/oppgave) har sticky header med tre rader:
- **Rad 1:** Prefix+nummer (bold grå) · Tittel (truncate) · LagreIndikator · Dato (skjult på mobil) · StatusBadge
- **Rad 2:** FlytIndikator (kompakt på mobil, full på desktop)
- **Rad 3:** Handlingsknapper (DokumentHandlingsmeny) · Skriv ut-ikon

Layout: `<main>` har `px-6 pb-6` (IKKE pt) slik at `sticky top-0` fester seg helt øverst. Listesidene har `pt-6` på rot-div.

### FlytIndikator
Kompakt flytvisning. Viser alle ledd med ● på aktiv boks. Aktiv boks-format: `● Elektro · HE-Leder` (entreprise først, deretter person/gruppe med · separator).
- **Web:** `apps/web/src/components/FlytIndikator.tsx` — desktop (full) + mobil (`kompakt` prop, aktiv + naboer, tap for full)
- **Mobil (React Native):** `apps/mobile/src/components/FlytIndikator.tsx` — native View, kompakt, blå bar
- Brukes i listevisning (tabellkolonne), web detaljside-header, og mobil detaljside-header
- `hentFlytLedd()` eksportert for filtrering/sortering i tabeller
- Data: `dokumentflyt.medlemmer` med `steg`, `rolle`, `enterprise`, `projectMember`, `group`

### DokumentHandlingsmeny — Posisjon-basert logikk
Handlingsknapper basert på brukerens **posisjon i flyten** (`apps/web/src/components/DokumentHandlingsmeny.tsx`).

«+ kommentar»-knappen ved siden av handlingene er ren tekst: plusset står i `statushandling.leggTilKommentar` på alle 15 språk, så knappen har ikke et Plus-ikon i tillegg (det ga «+ + kommentar», rettet 2026-10-29, test i `dokument-handlingsmeny-kvittering.test.tsx`).

**Knapper per status:**

| Status | Første/midtre boks | Siste boks (godkjenner) |
|--------|-------------------|------------------------|
| draft | `[Send ▾]` + `[Slett]` | — |
| sent | `[Trekk tilbake]` | — |
| received/in_progress | `[Send ▾]` (entrepriser + send tilbake) | `[Send ▾]` (svar avsender + videresend) |
| responded | — | `[Godkjenn]` + `[Avvis]` + `[Send ▾]` |
| approved | `[Lukk]` + `[Videresend ▾]` | — |
| cancelled | `[Gjenåpne]` + `[Slett]` | — |

**Send-dropdown innhold:**
- Primærmottaker (entreprisenavn fra `byggVideresendValg()`)
- Separator + "Send tilbake" (kun midtre boks, `in_progress`)
- Separator + andre entrepriser (videresend)

**Admin-seksjon:** Registrator/admin ser "Admin"-header i dropdown med:
- Alle flytbokser (kan sende til hvilken som helst)
- Manuelle statusendringer (Godkjenn, Lukk, Trekk tilbake, Gjenåpne)

**Bekreftelse-modus:** Klikk på handling → kommentarfelt + Bekreft/Avbryt. Responsiv: stacker vertikalt på mobil.

**Nøkkelbegreper:**
- `null`-rolle = lesevisning (ingen knapper)
- "Trekk tilbake" = `sent → cancelled` (ikke "Avbryt" som er UI-avbryt)
- **API:** `gruppe.hentMinFlytInfo` returnerer `userId`, `projectMemberId`, `entrepriseIder`, `gruppeIder`, `erAdmin`
- **API-validering:** `verifiserRetningsrett()` sjekker posisjon/retning før statusendring (403 ved mismatch). Erstattet rolle-matrisen `verifiserFlytRolle` i fase 3.4
- **Videresend med flytbytte:** Oppdaterer `dokumentflytId` + `utforerEnterpriseId` automatisk
- `cancelled → draft` er gyldig overgang (gjenåpning)

### Rettighetsbasert UI (leser/redigerer/admin)

`utledDokumentRettighet()` i `@sitedoc/shared/utils/flytRolle.ts` bestemmer hva brukeren kan gjøre:

| Steg | Sjekk | Resultat |
|------|-------|----------|
| 1 | Admin / registrator | `"admin"` (alltid full tilgang) |
| 2 | Terminal status (closed/approved/cancelled) | `"leser"` |
| 3 | Kladd + edit-tillatelse | `"redigerer"` / `"leser"` |
| 4 | Har ikke ballen | `"leser"` |
| 5 | `DokumentflytMedlem.kanRedigere = false` | `"leser"` |
| 6 | Gruppetillatelse (`checklist_edit`/`task_edit`) | `"redigerer"` / `"leser"` |

**Fallback:** Brukere uten gruppemedlemskap (`tillatelser.size === 0`) får redigering hvis de har ballen — forhindrer blokkering av eksisterende flyter.

**harBallen:** `recipientUserId === userId` eller `recipientGroupId in gruppeIder`. I kladd: `bestillerUserId === userId`.

**Hooks:** `useOppgaveSkjema(id, rettighetInput?)` og `useSjekklisteSkjema(id, rettighetInput?)`. Valgfri `rettighetInput` — uten den faller hooken tilbake til gammel status-basert logikk (bakoverkompatibilitet for mobil).

**kanRedigere-toggle:** I dokumentflyt-oppsettet (kontaktsiden) vises en toggle per flytmedlem: "Redigerer" (default, grå) / "Leser" (amber). Settes via `dokumentflyt.settKanRedigere` mutation. Gjelder per flytledd — en gruppe kan være redigerer i én flyt og leser i en annen.

### Responsiv tilpasning (mobil)
- Tittel: `text-base` + truncate 60vw (desktop: `text-lg`)
- Dato: skjult på mobil (`hidden sm:inline`)
- Redaktør-indikator: viser kun antall på mobil, fullt navn på desktop
- FlytIndikator: kompakt modus (aktiv + naboer), desktop: full
- Knapper på egen rad (ikke inline med FlytIndikator)
- Bekreftelse: vertikal stack, kommentarfelt full bredde
- Beskrivelse: `line-clamp-2` på mobil

### TODO: Mobilapp
Mobilappen bruker `hentStatusHandlinger()` direkte — skal migreres til posisjon-basert logikk med `utledMinRolle()`.

## Bildevedlegg

- Fullskjerm-visning i sjekkliste/oppgave (ORDRE 2026-12-04, `feat/sjekkliste-bildevisning`): klikk på miniatyr → `BildeVisning` (`apps/web/src/components/BildeVisning.tsx`) med zoom (musehjul mot pekeren 1–5×, + − «Tilpass», dobbeltklikk, dra når zoomet — `lib/bildeZoom.ts`), ‹ › og ←/→ (går rundt, shared `blaIndeks`), Esc, «n / N» øverst. «Annoter» og «Slett bilde» nederst som før, ikke i lesemodus. Tastaturet er av mens annoteringen ligger over. Samme størrelse som før (`storrelse="felt"`: `black/80`, bildet inntil 90 % × 90 % av visningen). Prosentene gjelder visningens egen boks, ikke vinduet (🟡 `feat/kvittering-pdf`, runde 41, Kenneth «bildet er for mye innzoomet. ferdig knappen vises ikke»). `lib/bildeBoks.ts` `useBoks` måler visningen og bildeflaten med `getBoundingClientRect` + ResizeObserver, og `bildeMaks` gir største høyde/bredde i px. Bildet blir aldri høyere enn bildeflaten over knapperaden. Før ga `vh` et bilde på 927 px i en visning på 699 px når testpanelet var åpent. Editoren (`BildeAnnotering.tsx`) har ingen vindu-enheter: Avbryt/Ferdig ligger i toppraden i samme boks, og tegneflaten har fått `min-h-0`, så verktøyraden ikke skyves ut i et lavt vindu. Iframen måler sin egen høyde. Test: `components/__tests__/bildevisning-egen-boks.test.tsx`. Bildeflaten er klippet (`data-bildeflate`, `overflow-hidden`), og knapper og piler ligger over den (z-20), så et zoomet, dratt bilde aldri dekker dem (runde 39 steg 3). «Annoter»/«Slett bilde» står i en egen knapperad under bildet med trygg bunnmarg (`data-knapperad`, `safe-area-inset-bottom`; runde 39 funn A) — med rad går bildet aldri inn i raden. Godkjent-låsen (2026-10-21) gjelder også radfeltene i en repeater: sidene sender `vedleggLaast` til rendereren, og `RepeaterObjekt` gir radfeltenes tilbehør lesemodus (runde 39 steg 5, BLD-020; test `rapportobjekter/__tests__/repeater-vedleggslaas.test.tsx`). Annoteringen henter bildet via `lib/hentMedFornyelse.ts`: utløpt signatur fornyes via tRPC-invalidering før/etter henting, maks 3 ganger, i stedet for «Bildet kunne ikke åpnes» (runde 39 funn C; test `lib/hentMedFornyelse.test.ts`). Fornyelsen virker bare når hookens state får den ferske url-en. Re-hydreringen i `useSjekklisteSkjema`/`useOppgaveSkjema` går derfor rekursivt gjennom hele feltet, også vedlegg i tabellrader (`lib/rehydrerSignerteUrler.ts`), og løfter `url` og `originalUrl` til serverens signerte form for samme rå sti. Før fikk et radbilde aldri ny signatur, og Annoter feilet etter utløp (runde 40 steg 5; test `hooks/__tests__/slett-bilde-hook.test.tsx`). Etter «Slett bilde» viser visningen nabobildet (shared `indeksEtterSletting`). Ferdig og Avbryt i annoteringen lukker bare editoren. Visningen under står på samme bilde, nå med laget (runde 40 steg 2, Kenneth 2026-12-05; før lukket Ferdig også visningen, funn 2 fra 2026-09-29). Test: `rapportobjekter/__tests__/feltdokumentasjon-annotering.test.tsx`, «går tilbake til bildevisningen». Gjelder sjekkliste- og oppgavedetalj (også HMS, som åpner de sidene). Vakter: `components/BildeVisning.test.ts` (kilde) + `components/__tests__/bilde-visning.test.tsx` (render: bla, Esc, tastatur av, zoom, nullstilling, bildesiden)
- Sletting fra vedlegg: fjerner fra `data`-JSON OG fra `images`-tabellen via `bilde.slettMedUrl`
- Bilder andre har lagret (🟡 `feat/annotering-ett-bilde`, ikke merget; ORDRE 2026-12-05, Kenneth: «bildene dukker opp i felt du ikke har endret selv»): når den åpne sjekklisten/oppgaven henter på nytt (fokus, invalidering etter lagring), tar `useSjekklisteSkjema`/`useOppgaveSkjema` serverens ukjente vedlegg inn i felt og tabellceller som ikke er endret lokalt (`endredeRef`) og ikke er under sending (`iLuftaRef`). Den delte `taInnNyeVedlegg` (`@sitedoc/shared`) legger dem bakerst i feltets egen liste og i celler i rader som finnes lokalt; verdi, kommentar og nye rader røres ikke. `basisRef`, `basisVedleggRef` og `basisVedleggUrlRef` (rå url) følger med, så feltet sendes ikke av seg selv, og når det endres senere kjenner `baseVedlegg` bildet og serveren sletter ingenting. `kjenteVedleggRef` holder alle id-er klienten har kjent: et bilde som er slettet her, tas aldri inn igjen fra en eldre henting. Innhentingen regnes ut i effekten, ikke i state-updateren, og updateren er ren: React kjører en updater to ganger i Strict Mode (dev) og ved avbrutt render, og en updater som endret refene, viste ikke bildet mens basisen hadde det, så neste lagring av feltet slettet det fra serveren (runde 41 steg 7). Test: `hooks/__tests__/hent-andres-bilder-hook.test.tsx` (også i Strict Mode med annen ventende state, slik siden har)
- Bilder med GPS men uten tegningskobling: plasseres via georeferanse-fallback i Rapportlokasjon-modus

### Bildeannotering (web, 2026-09-29)

Web-flaten kan annotere bilder — verktøy pil/sirkel/firkant/frihånd/tekst + **Flytt** (velg og dra eksisterende objekt). Inngang: «Annoter»-knappen i lightboxen (`FeltDokumentasjon.tsx`). Tegnemotoren er den DELTE HTML-en i `@sitedoc/shared` (`ANNOTERINGS_HTML`), lastet i en `<iframe srcDoc>` — samme motor som mobil bruker via WebView (se [shared-pakker.md § Bildeannotering](shared-pakker.md) + [mobil.md](mobil.md)).

🔴 **Én fil pr. annotert bilde (A6, Kenneth 2026-12-05 «2 ja», [plan](annotering-ett-bilde-plan.md)) — originalen røres aldri:**
- `Vedlegg.url` = `Vedlegg.originalUrl` = originalfotoet (bevis). «Ferdig» laster ikke opp noen fil (`håndterAnnoteringFerdig` → `byggAnnoteringsPatch`).
- `Vedlegg.annotering` = Fabric-laget som DATA (`AnnoteringsLag`) — objektene, canvas-dims og Fabric-versjonen. Tegnes oppå originalen der bildet vises (`AnnotertBilde`, under), og lar annoteringen gjenåpnes og REDIGERES (pilen flyttes, ikke tegnes på nytt).
- Gammel modell (2026-09-29 → A6): `url` var en utflatet JPEG i tillegg. Slike vedlegg vises som før; annoteres de på nytt, går de over til ny modell. Innbrent bilde uten lag med egen `originalUrl` (`trengerUtflatetKopi`) får fortsatt JPEG: `BildeAnnotering medJpeg`, opplasting og `byggUtflatetPatch`.
- Editorens Avbryt og Ferdig (`BildeAnnotering.tsx`, `ANNOTERING_KNAPP`) er fylte knapper øverst i topplinjen. Ferdig er deaktivert til motoren har sendt `bildeLastet`. Mens bildet laster, viser den «Laster...» (`handling.laster`) som en tydelig grå knapp. Kunne bildet ikke åpnes, står den deaktivert med teksten Ferdig. Før runde 41 var deaktivert Ferdig grå tekst på mørk linje med kontrast ~2,3:1, og Kenneth meldte «ferdig knappen vises ikke». Nå er kontrasten minst 4,5:1 i hver tilstand. Test: `rapportobjekter/__tests__/annotering-knapper.test.tsx`

Lagres via `oppdaterVedlegg` (in-place patch i `useSjekklisteSkjema`/`useOppgaveSkjema`/`RepeaterObjekt` — **aldri** fjern+legg-til, som ville slettet originalfila). Bare på JPEG-veien lastes en utflatet JPEG opp som en NY fil (`/api/upload?privat=1`); `url` peker på den, `originalUrl` på originalen. Kilde- og patch-reglene bor i `@sitedoc/shared` `annotering/vedlegg.ts` (delt med mobil fra 2026-10-28) og re-eksporteres fra `annotering-lag.ts` (+ `__tests__/annotering-lag.test.ts`, `feltdokumentasjon-annotering.test.tsx`). Koordinat-normalisering (lag laget på én skjermstørrelse åpnet på en annen) i `@sitedoc/shared` `reskalerLagObjekt` (tvilling inlinet i HTML-en).

🟢 **Laget som SVG oppå originalen** (A2 i [annotering-ett-bilde-plan.md](annotering-ett-bilde-plan.md), 2026-12-05). `components/AnnotertBilde.tsx` tegner fotoet med `SignertBilde` og legger laget over som et `<img>`.
- Overlegget er en SVG-data-URI fra `lagTilSvgDataUri`. Et `<img>` kjører aldri skript i SVG.
- Det bruker samme `object-fit` som fotoet: `object-cover` gir cover, ellers contain.
- Laget velges med `visningsBilde(v)` fra shared. Bare ny modell, der `url` = `originalUrl`, får lag. Gamle vedlegg rendres uten ramme, med samme DOM som før.
- Stedene som bruker det:
  - `FeltDokumentasjon`: filmrull, fullskjerm (`BildeVisning` tar `lag`) og utskrift;
  - `RapportObjektVisning`: repeater-vedlegg og attachments (papirkurv og utskriftsside). Her går det via hjelperen `visVedlegg`, som kaster via `unknown`. Med `AnnoteringsLag` i de inline typene bikket papirkurvens tRPC-spørring over TS2589 (målt kaldt).
- Tester:
  - `components/__tests__/annotert-bilde.test.tsx`, med en vakt som teller `visningsBilde(` pr. sted;
  - `tests/e2e/annotering/lag-svg-piksel.spec.ts` (object-fit), som måler at overlegget treffer som det utflatede bildet: bom 1,9 % i miniatyr og 0 % i fullskjerm. Negativkontrollen med `fill` gir over 45 %.

⚠️ **Bakover:** bilder annotert på mobil før 2026-10-28 (eller før web-runden) har `url` men intet lag → vises som flatt bilde, ikke redigerbart. 🔴 Fra 2026-10-28 åpnes et slikt bilde på `url` (det innbrente) **også når det har en `originalUrl`** — før åpnet web originalen, og markeringene forsvant uten lag å gjenskape dem (`annoteringsKilde`, test 4b). Lag laget på mobil åpnes redigerbart på web, og omvendt (`tests/e2e/annotering/lag-paa-tvers.spec.ts`).

## Signert filservering — selvfornyelse (S1 Fase 1b)

`/uploads/`-filer serveres bak en HMAC-signaturgate (default-deny, se [sikkerhet.md](sikkerhet.md)); hver `fileUrl` fra en tRPC-query er ALT signert ved emisjon (`?exp=&sig=`) med en begrenset levetid (`STANDARD_LEVETID_MS`). Klienten legger ALDRI signeringslogikk til — og kaller ALDRI en `fil.signer({ sti })`-prosedyre (den måtte autorisert stien selv → kryssfirma-orakel). To komponenter håndterer selvfornyelse når en signatur utløper, ved å invalidere tRPC-queriene DEBOUNCET (`lagInvalideringsDebounce`, delt i `@sitedoc/shared`) så serveren re-emitterer ferske signaturer gjennom en ALT autorisert vei:

- **`SignertBilde`** (`<img>`-klassen) — fanger 401 via `onError` og invaliderer (maks ETT forsøk; 404 skiller seg fra 401 via `erUtloptSignatur`).
- **`SignertLenke`** (lenke-klassen) — nedlasting / ny fane / PDF-visning med `#page=N`. 🔴 **Kontrakt:** komponenten MÅ hete `apps/web/src/components/SignertLenke.tsx` — snubletråden `levetid-snubletraad.test.ts` (`lenkerSelvfornyer()`) detekterer eksistensen av denne stien. En `<a href>`/`window.open` kan IKKE fange et 401 (nettleseren navigerer og får feilen; ingen `onError`), så sjekken skjer FØR åpning: gyldig signatur → åpne direkte; utløpt/rå → invalidér, VENT på fersk `fileUrl`, åpne DEN (fragmentet `#page=N` bevares). Ny fane åpner et placeholder-vindu synkront i klikk-gesten (unngår popup-blokk). 🔴 **IKKE `fetch→blob→a.download`** (blob mister PDF-sidefragmentet; punktsky/E57 er titalls MB i minnet). To flater: `<SignertLenke url fragment nyFane download>`-komponenten (anker), og `useSignertLenkeApner(kildeUrls)`-hooken for imperative `window.open`-steder (rad-dobbeltklikk) — samme kjerne. De ni kallstedene (dokumentleser, mapper ×2, økonomi ×2, timer-vedlegg ×2, spec-post-tabell, FTD-søk) går alle gjennom den.

## Print-til-PDF

### Sjekkliste-PDF fra detaljsiden (`arkiv.rendr`, PDF-1 2026-11-12)
«Last ned PDF» på `sjekklister/[sjekklisteId]/page.tsx` er en delt knapp: hoveddelen laster ned med gjeldende valg, pila (`ChevronDown`, `eksport.pdfValg`) åpner et nedtrekk med to avkrysninger — **Ta med oppgaver** og **Ta med vedlegg**, begge av som standard (`STANDARD_PDF_VALG`, `packages/shared/src/dokument/pdf-valg.ts`). Uten valg blir PDF-en som før, pluss henvisningslinjen. Valgene sendes som `medOppgaver`/`medVedlegg` til `arkiv.rendr`; samme motor og samme valg som mobil ([mobil.md § PDF-utskrift og deling](mobil.md)). Henvisningslinjen «Oppgaver: …» under felt/rad med oppgaver kommer alltid. Massutskrift (`sjekklister/skriv-ut`) har ikke valgene.

### Arkitektur
Dedikerte utskriftssider: `/utskrift/sjekkliste/[sjekklisteId]` og `/utskrift/oppgave/[oppgaveId]`. Åpnes via `window.open(url + "?print=true", "_blank")` fra detaljsider.

**Auto-print (`?print=true`):** Viser spinner ("Forbereder utskrift…") på skjerm, A4-innhold `hidden print:block`. Triggerer `window.print()` etter 500ms. Lukker fanen automatisk via `afterprint`-event.

**Manuell forhåndsvisning (uten `?print=true`):** Verktøylinje med "Skriv ut / Lagre PDF"-knapp + "Åpne sjekkliste/oppgave"-lenke.

### Table-layout for gjentakende header/footer
Utskriftsidene bruker `<table>` med `<thead>` (header gjentas på hver side) og `<tfoot>` (sidenummer via CSS counter). `@page { margin: 0; size: A4; }` fjerner nettleserens URL/dato.

**CSS-klasser:**
- `.print-tabell` — wrapper for table-layout
- `.print-footer` — footer med CSS counter: `content: "Side " counter(page)`
- `.print-no-break` — `break-inside: avoid` for felt
- `.print-skjul` — `display: none !important` i print
- `.print-sideskift` — `page-break-after: always` (batch-utskrift)
- `.a4-ark` — 794px bredde, 15mm padding, visuell sidekant via `::after`
- `print-color-adjust: exact` — bevarer farger i print

**Layout-reset i print:** `html, body, #__next, .min-h-screen { min-height: 0 !important }`. Sidebar, toolbar og header skjules.

### Header (styrt av utskriftsinnstillinger)
Logo, prosjektnummer · prosjektnavn, lokasjon · tegning, dato med klokkeslett, dokumenttittel, fra→til, vær. Alle felt kan skjules via prosjektoppsett (`Project.utskriftsinnstillinger` JSON).

**Utskriftsinnstillinger** (`/dashbord/oppsett/prosjektoppsett`): 7 avkrysninger — logo, eksternProsjektnummer, prosjektnavn, fraTil, lokasjon, tegningsnummer, vaer. Lagres på Project-modellen. Default: alle synlige.

### Tegningsutsnitt og bilder
**TegningPosisjonPrint** (eksportert fra `RapportObjektVisning.tsx`): oversikt med rød markør + canvas-generert detalj-utsnitt.
- `useTegningSomBilde()`: laster tegning, skalerer til maks 2400px, konverterer til data-URL via canvas (PDF→pdfjs-dist→canvas)
- `useDetaljCanvas()`: tar data-URL, klipper 12.5%-utsnitt rundt posisjon, tegner prikk, returnerer data-URL
- 3s fallback-timer: viser oversiktsbilde hvis canvas feiler
- Bildedimensjoner (`Drawing.imageWidth/imageHeight`) brukes for korrekt aspect ratio

**Bildegrid** (`.bilde-grid`): 2 kolonner, `object-fit: contain`, `max-height: 260px`. Bilder beskjæres ikke. Grid brytes fritt over sider. Individuelle `.bilde-celle` har `break-inside: avoid`.

### Feltvisning
**FeltRad:** Tomme felt (`tom=true`) returnerer `null` — kun utfylte felt vises i utskrift.

**Layout-prinsipp:** Feltlabel+verdi i `print-no-break` (ubrytbar). Vedlegg (`FeltVedlegg`) utenfor `print-no-break` — bildegrid kan brytes naturlig over sider.

**Kollisjonsnotat (`rapportobjekter/TilfoyelseNotat.tsx`):** tapte offline-kollisjonsverdier vises under feltet. `tilfoyelseVerdiTekst(verdi, t)` viser en tapt vær-verdi slik `VaerObjekt` viser den (`vaerOppsummering` i `rapportobjekter/vaerTekst.ts`, delt kilde); tom → `felt.ingenVaerdata`; ukjent objekt → `kollisjon.notat.kompleksVerdi` (ordre 2026-11-04 (3) P3). Test: `TilfoyelseNotat.test.ts`.

### Batch-utskrift
`/dashbord/[prosjektId]/sjekklister/skriv-ut?ider=id1,id2,...` — flere sjekklister på én utskrift med `print-sideskift` mellom. Maks 10 parallelle queries. Bruker `PrintHeader`-komponent (ikke inline header).

### Tekniske detaljer
- **ProsjektId-oppslag:** Sjekkliste bruker `template.projectId`, oppgave bruker `bestillerEnterprise.projectId`
- **Fil-URL-mønster:** `logoSrc`/`vedleggSrc` konverterer `/uploads/x` → `/api/uploads/x` (Next.js rewrite). Opplasting via `POST /api/upload`
- **Bildekomprimering før opplasting (2026-12-05):** `komprimerBilde(fil)` (`apps/web/src/lib/komprimerBilde.ts`) gir samme resultat som telefonens fil-vei (`KOMPRIMERING_FIL`): hele bildet krympet til pikselbudsjettet 1920×1536 (aldri oppskalering), JPEG med kvalitetsløkken fra `@sitedoc/shared` `bilde/komprimering.ts` til ≤400 KB. PDF, Word, SVG og GIF går urørt. Kan nettleseren ikke dekode bildet (HEIC i Chrome), sendes originalen. Kallsteder: `FeltDokumentasjon` `lastOppFil` og kvitteringsopplastingene for tillegg og utlegg i `timer/[id]/page.tsx`. Web beskjærer aldri (🟡 `feat/kvittering-pdf`, ikke merget; Kenneth 2026-12-05 «plassen bildene i pdf dokumentene må være 5:4, men dersom bildet er høyere, så må vi heller zoome vinduet ut slik at hele kommer med»): `komprimerBilde` tar ikke beskjæringsvalg, så en 1:3-kvittering blir 991×2974 og et stående 3:4-bilde 1487×1982. Bare appens kamera tar bildet i 5:4 (`mobil.md` § Komprimering). **5:4 er plassen:** rapport-, PDF- og utskriftsflatene har 5:4-ramme med hele bildet (contain, lys bakgrunn): `RapportObjektVisning.tsx` (to steder), utskriftsvisningen i `rapportobjekter/FeltDokumentasjon.tsx`, bildeoversiktens utskrift (`[prosjektId]/bilder/page.tsx`, `.bilde img`) og `@sitedoc/pdf` `css.ts` `.bilde-img` (`aspect-ratio: 5 / 4`, `object-fit: contain`). Miniatyrer (72 px filmrull, bildeoversiktens rutenett) beholder cover; lightboxen viser alltid hele bildet. Arkivmalen (`@sitedoc/pdf` `arkivmal/arkiv-css.ts`) har samme 5:4-plass med contain (Kenneth 2026-12-05: «ja, 5:4-plass i PDF-en»): `.ark-bilde-img` (objektnivå-radbilde), `.ark-radkort-bilde img` (radkort, 75 mm bred) og `.bilde-img`. Uten ramme: malens instruksjonsbilde (`.ark-instruksjon-bilde`), logoer (`.ark-logo`, `.ark-fs-logo`) og signatur. I arkivet er annoteringen brent inn i bildet (`apps/api/src/services/arkiv/bilde-inliner.ts`), så den følger bildet i plassen. I `felt.ts` og `css.ts` er `max-height` byttet til tilsvarende `max-width` (høyde × 1,25), som ellers ville klemt en bred 5:4-plass. Annoteringslaget (`AnnotertBilde`, SVG oppå originalen) arver fotoets `object-fit`, så det ligger i contain og står på samme sted i bildet som i editoren. Laget har fotoets sideforhold. I bildeoversiktens utskrift er `.bilde .foto img.lag` gjennomsiktig, så fotoets bakgrunn ikke dekker det. Vakter: `components/__tests__/bilde-plass-5-4.test.ts` (også arkivmalens klasser) og `annotert-bilde-5-4.test.tsx` (pilspissen havner på samme piksel; negativkontroll med cover). Annoteringen komprimeres alt i `annoterings-html.ts`. Tegnings-skjermbildet (`TegningsModal`, PNG) komprimeres ikke. Web leser ikke EXIF; EXIF strippes. Tester: `lib/__tests__/komprimerBilde.test.ts` (inkl. kildevakter på kallstedene).
- **Kvittering som PDF (🟡 `feat/kvittering-pdf`, ikke merget; Kenneth 2026-12-05 «Ja»):** filvelgeren for tillegg og utlegg i `timer/[id]/page.tsx` godtar `image/*,application/pdf`. PDF sendes urørt, bilder går via `komprimerBilde`. En PDF over 10 MB stoppes før opplasting med `timer.vedlegg.pdfForStor`. Regelen bor i `@sitedoc/shared` `bilde/kvitteringFil.ts` (`kontrollerKvitteringFil`, `KVITTERING_PDF_MAKS_BYTE`). Serveren avviser det samme (`kvitteringPdfInnenforGrense` som Zod-refine i `tilfoyTilleggVedlegg`/`tilfoyUtleggVedlegg`). Alle fire kvitteringsvisninger i timeføringen går via `components/KvitteringMiniatyr.tsx` (PDF-ikon; i redigeringsvisningen åpner PDF-en seg i ny fane, bilder er uendret). Attesteringen (`attestering/Kvitteringer.tsx`) viser PDF-ikon. Zip-eksporten (`api/src/services/eksport/filer.ts`) filtrerer ikke på type og tar PDF-en med. Tester: `components/__tests__/kvittering-pdf.test.tsx`.
- **Sjekkliste vs oppgave:** Sjekkliste har vær-felt i header. Oppgave har prioritet-felt og oversikt+utsnitt-tegning

**Data-attributter:** `data-panel="sekundaert"`, `data-toolbar`.

## Tegninger — serieopplasting (T1, 2026-10-06)

Opplasting skjer i byggeplass-kontekst (`oppsett/byggeplasser/page.tsx`, `RedigerLokasjon`). Fil-feltet har `multiple`:
- **Én fil** → dagens detalj-modal (bevart uendret).
- **Flere filer** → serieflyt (R1/R2): felles-felt-modal (fag · opphav · etasje, settes én gang) → parallell opplasting (`lastOppSerie`, maks 4 samtidig, `apps/web/src/lib/tegningSerieOpplasting.ts`) → etterfyllings-tabell `TegningSerieTabell`. Hver fil opprettes straks som tegning (navn=filnavn, status utkast, felles-feltene); detaljer fylles i tabellen og lagres pr. rad (`tegning.oppdater`, **kun endrede felt** via `byggTegningRadEndring`). Feil på én fil stopper ikke de andre — raden står med årsak + «Prøv igjen».
- **R3-forhåndsutfylling:** `tegning.opprett` returnerer `metadataForslag` (tegningsnummer/-type fra filnavn + PDF-Title + tittelfelt-tekst, `packages/shared/src/utils/tegningMetadata.ts`) — **skrives ikke** på raden, vises merket «foreslått» i tabellen til brukeren lagrer. Entydig treff eller tomt.
- **R6 fag-gruppering:** venstre tegningsliste grupperes fag → tegningsnummer som standard, med veksel til etasje-gruppering. «Uten fag» sist.
- **R8 ny revisjon:** `LastOppRevisjonKnapp` (tegningsrad i serietabell + rediger-dialogen) → `tegning.lastOppRevisjon`, som nå **starter konvertering** for den nye fila (delt helper `startTegningKonvertering` i `apps/api/src/routes/tegning.ts`, samme vei som `opprett`) — ny revisjon viser aldri gammel PNG. Revisjonskode foreslås som neste bokstav (`nesteRevisjon`), redigerbar. **🔴 Modal-i-modal-lås (reparasjon 2026-10-11):** alle knappene i `LastOppRevisjonKnapp` har eksplisitt `type="button"`. Komponenten gjenbrukes inne i `RedigerTegningModal` sitt `<form>`; uten type arvet de `type="submit"` → klikk på «Last opp ny revisjon» submittet det ytre skjemaet → rediger-modalen lukket seg (`setRedigerModalApen(false)`), og den indre revisjons-dialogen (en DOM-etterkommer av den ytre native `<dialog>`) ble da rendret 0×0 men forble `:modal` i top-layer → hele siden ble inert og låst (kun reload hjalp), opplastingen ble aldri sendt. Fra `TegningSerieTabell` (ingen ytre form/modal) traff fella aldri. Målt i ekte Chrome; regresjonstest `revisjon-laas-modal-i-modal.test.tsx`. **Opptatt-lås (reparasjon 2026-10-11, issue 1):** fra klikk på «Last opp ny revisjon» til revisjonsdialogen er åpen (filvelger + opplasting) melder `LastOppRevisjonKnapp` `onOpptatt(lasterOpp || valgt)` til `RedigerTegningModal`, som deaktiverer «Lagre»/«Avbryt» og blokkerer lukking (X/ESC/backdrop) i hele vinduet — før hadde den ytre «Lagre» et aktivt vindu i `lasterOpp` (før den indre dialogen gjorde den ytre inert) der et klikk avbrøt oppdateringen. Test `rediger-tegning-revisjon-opptatt.test.tsx`.
- **Konverteringsmarkør (FUNKSJONSENDRING m/hjemmel, 2026-10-11):** stille metadata-linje som BEVISER hvilken kode som sist konverterte tegningen — svar på «er vi sikre på at en ny konvertering faktisk ble gjennomført?». `KonverteringMarkorLinje` (`components/tegning/`) leser `Drawing.konverteringRapport.markor` (`{ kodeversjon, konvertertTid, motor }`, `lib/konverteringMarkor.ts`) og vises to steder: i tegningssidens header ved siden av revisjonslista, og i «Rediger tegningsdetaljer» under «Gjeldende revisjon». Tekst: «Konvertert 11.10 10:45 · versjon `2034396e`» (8-tegns sha). `kodeversjon="ukjent"` (manglende build-sha i prod/test) → «… · ukjent versjon». Tegning uten markør men med arkivert original (`originalFileUrl`, dvs. konvertert før merkingen) → «Konvertert før versjonsmerking»; ren bildeopplasting (aldri konvertert) → ingen linje. Ingen ny knapp, `t()`-nøkler `tegninger.markor.*`. `hentMedId` returnerer alt `konverteringRapport` (include uten select) — ingen API-endring på web-siden. **Under konvertering (reparasjon 2026-10-11, issue 2):** `conversionStatus` `pending`/`converting` → `konverterer`-prop → linja viser `tegninger.konverterer` («Konverterer …»), ALDRI den gamle markøren (forrige revisjons versjon var falsk informasjon mens neste ble konvertert). Samtidig: «Konverter DWG»-knappen i visningsfallbacken vises KUN ved `failed`/manglende status — under `pending`/`converting` vises en venteflate (spinner + «Konverterer …»), ikke knappen, så den ikke kan trigges mens en konvertering går. Server-porten: `tegning.provKonverteringIgjen` er idempotent — kalt mens status er `pending`/`converting` returnerer den gjeldende status uten å starte/avbryte noe (`tegning-konverter-idempotent.test.ts`). **Rømningsvei (RETUR 1):** står status på `pending`/`converting` i mer enn **10 min** (prosessen døde midt i; `updatedAt`), bytter banneret til «Konverteringen ser ut til å ha stoppet» (`tegninger.konvStoppet`) med «Prøv igjen», og senter-venteflaten viser samme tekst uten spinner. Polling (3s) re-rendrer så terskelen krysses. `provKonverteringIgjen` slipper da gjennom og starter en ny konvertering — uten rømningsveien ville idempotens-vakten gjort en hengende tegning umulig å konvertere igjen.
- **«Oppdater visning» / «Oppdater alle tegninger» (2026-10-16, `feat/tegning-rekonverter`):** backfiller dxf-viewer-artefakter (`dxfViewerFileUrl`/`registerWorldUrl`) på eksisterende DWG/DXF-tegninger — rekonverterer fra lagret original med gjeldende motor, SAMME revisjon (gjenbruker `provKonverteringIgjen`/`anvendDwgResultat`, markører/rotasjonsoverstyring/georeferanse/historikk bevares uendret). Pr. tegning: RefreshCw-ikon i tegningshodet (admin, `kanAdministrereOmrade`), kun synlig når `erTegningDwgDxfOpphav` (`@sitedoc/shared`) er sann. Pr. prosjekt: «Oppdater alle tegninger» i `TegningerPanel` (admin), bekreftelse i `Modal` (ikke `confirm()`).
  - **Fremdrift UTEN migrering (2a-mønster):** `tegning.rekonverteringStatus` (prosjekt-nivå, speiler `mappe.reprosesseringStatus`) utleder `{totalt, pågår, feilet, manglerOriginal, ferdig}` av `Drawing.conversionStatus`/`updatedAt` — DB-utledet, overlever sideoppdatering, riktig på tvers av web/api (to prosesser), i motsetning til en in-memory-teller i ÉN av dem. Polling 3 s kun mens `pågår>0`.
  - **DWG/DXF-opphavs-heuristikk (ingen ny kolonne):** `originalFileUrl` (arkivert siden 10.10) er den direkte kilden. For eldre tegninger uten arkivert original finnes ingen egen «opprinnelig filtype»-kolonne — men PDF→PNG og DWG/DXF→SVG er de ENESTE to veiene som setter `conversionStatus`, og de produserer alltid hhv. `png`/`svg` (aldri omvendt). `fileType IN ('dwg','dxf','svg')` + ikke-null `conversionStatus` identifiserer derfor DWG/DXF-opphav uten feilmargin (`erTegningDwgDxfOpphav`/`erRekonverterbarOriginal`, `packages/shared/src/tegning/rekonvertering.ts` — delt mellom api-scope-filteret og web-knappens synlighet, én kilde). Tegninger uten brukbar original telles i `manglerOriginal` og vises «Originalfil mangler — last opp på nytt» (`tegninger.manglerOriginalfil`), aldri en rå feil.
  - **Batch-kø (maks 2 samtidig), RETUR 6-oppdatert:** `Semafor`-klassen trukket ut av NorBERT-embeddingkøen (`apps/api/src/services/semafor.ts`) til en delt, testet enhet — tegningskøen (`tegningRekonverteringKø`, `tegning.ts`) bruker SAMME klasse. Fra RETUR 6 (2026-10-16) eies den ALENE av arbeideren i api (`tegningKonverteringPoll`) — web-knappene markerer kun `pending` i DB og rører den aldri selv (web har ingen DWG-motor).
  - **Livstegn/utløpsgrense, RETUR 6-oppdatert:** `erKonverteringStrandet`/`erKonverteringPågår` (`apps/api/src/services/tegningRekonvertering.ts`) speiler `reprosessering.ts`s `erStrandet`-mønster (10 min). `pending` er ALDRI strandet lenger (arbeideren garanterer at den blir plukket opp uansett kø-ventetid) — kun `converting` sjekkes, med et livstegn (`lagTegningLivstegn`) hvert 30 s mens `konverterDwg` faktisk kjører, slik at en legitimt treg konvertering (5–10+ min observert) ikke feilklassifiseres som strandet.
  - **RETUR 2 (Kontrollør/Kenneth 2026-10-16, test på `7125c773`): gammel visning stod ikke.** «Oppdater alle tegninger» viste spinner/tom flate for en tegning som ALLEREDE hadde et gyldig render — `erDwgKonvertering` (pending/converting) blokkerte visningen uansett om `fileUrl`/`fileType` pekte på et ferdig render (rekonvertering, urørt til `anvendDwgResultat` lykkes) eller en rå original (førstegangskonvertering, ingenting å vise). Skillet er nå `tegningVisningTilstand()` (`apps/web/src/lib/tegningRekonverteringVisning.ts`, testet): `harGyldigGammelVisning = erBilde || brukDxfViewer` — blokkerer KUN når det IKKE finnes noe å vise. Rekonvertering med gyldig gammel visning får i stedet en diskret grå linje («Oppdaterer visning …», `tegninger.oppdatererVisning`), ikke den amber blokkerende banneren. `kjorRekonvertering` logger nå også `[DWG] start rekonvertering …` (manglet før — en jobb som hang FØR sitt eget første interne loggpunkt var usynlig i loggen).
  - **RETUR 3 (orkestrator/Kenneth 2026-10-16, rotårsak MÅLT): «kø 3–9 henger» var en API-OMSTART, ikke en hengende jobb.** `docker inspect` viste `sitedoc-test-api` startet `18:08:09Z`, 41 s inn i Kenneths batch (trigget `18:07:28Z`), `restarts=0` — en vanlig `up -d` etter test-deploy tømte `tegningRekonverteringKø`s minnetilstand og lot 7 av 9 rader stå i `pending` FOR ALLTID (reprodusert uten omstart: alle 9 ferdig på 4 min 41 s, ingen hang). En semafor-tidsgrense (RETUR 2s `kjorRekonverteringMedKøvakt`) ble derfor **fjernet igjen** — en `setTimeout`-vakt dør sammen med resten av prosessen ved nøyaktig den hendelsen den skulle dekke. Fiksen den gangen: en engangs-oppstartssjekk (`gjenopptaStrandedeRekonverteringer`) som plukket opp strandede rader ved HVER api-restart. **Fjernet i RETUR 6 under** — erstattet av en periodisk watchdog, ikke bare en oppstartssjekk.
  - **RETUR 5 (orkestrator 2026-10-16, MÅLT fra api-loggen): konverteringen virket, statusen ble feil — kappløp, ikke omstart.** «Oppdater alle tegninger» sin «sett alle til pending»-skriving var blind (ingen sjekk av om raden hadde rørt seg siden lesingen) — et senere, overlappende kall (nytt klikk, eller «prøv igjen» på en enkelt tegning) kunne overskrive et `done` en raskere jobb nettopp hadde satt. Brukeren ser: konverteringen fullføres (synlig i api-loggen), men tegningen står likevel fast på «Konverterer …»/pending. Fikset server-side (betinget opptak pr. rad, se [api.md](api.md)) — ingen endring i web sin polling/visning.
  - **RETUR 6 (orkestrator 2026-10-16, avgjort — MÅLT i RETUR 4): web kjører tRPC in-process, har ALDRI DWG-motoren. DB som kø, ÉN arbeider i api.** Begge knappene («Oppdater visning», «Oppdater alle tegninger») kjører sin mutasjon i WEB-containeren når Kenneth klikker i nettleseren (Next.js' egen tRPC-rute, in-process) — målt: null `tegning`-forespørsler i api-loggen i hele vinduet. Web har aldri hatt libredwg/ezdxf tilgjengelig, så radene stod stille på `pending`. Mutasjonene gjør nå BARE markeringen; selve konverteringen kjøres ALLTID av en arbeider i api (`tegningKonverteringPoll`, se [api.md](api.md) § RETUR 6), uavhengig av hvilken prosess brukeren klikket i. Ingen endring i web sin polling (`rekonverteringStatus`, 3 s) eller visning (gammel visning under rekonvertering, RETUR 2) — kun hvem som faktisk utfører jobben.
- **R7:** målestokk forblir valgfri; ingen ny «mangler målestokk»-flate.
- Ingen schema-endring i T1. T2 (Tegningsserie-gruppering) bygget 2026-10-08 — se T2-seksjonen nedenfor + `tegning-serieopplasting-spec.md`.

### T1b — rediger etter opplasting, vis og tilbake, kollaps (2026-10-07)

- **«Rediger flere» (R4):** `TegningSerieTabell` gjenåpnes fra tegningslista (knapp i gruppe-veksle-baren) med **alle** tegningene på byggeplassen, og pr. rad via et blyant-ikon (filtrert til den ene). Samme komponent, samme `tegning.oppdater` — ingen ny dialog. Rader bygges fra alt opprettede `Drawing` (`radFraTegning`, tempId = drawingId, ingen fil/forslag).
- **Vis og tilbake:** «Vis»-knapp pr. rad (`onVis`) åpner tegningen i sidens egen forhåndsvisning. Tabell-overlayet **skjules med `hidden` (avmonteres ikke)**, så ulagrede radendringer bevares og tabellen lastes ikke på nytt; en floating «Tilbake til tabellen» henter overlayet tilbake. Valgt mekanisme fordi den gjenbruker den eksisterende viewer-en (SVG/PNG/pan/zoom) uten duplisering.
- **Kollaps (localStorage):** fag-/etasje-gruppene kan kollapses enkeltvis via gruppe-headeren; valget huskes pr. byggeplass (`sitedoc_tegning_kollaps_<byggeplassId>`, try/catch). Nøkkel skilt på grupperingsmodus (`fag|etasje::navn`). Standard: alt åpent.

### T1c — fag + rådgiver i tabellen, ekte ARK-filnavn (2026-10-07)

- **Fag- + Rådgiver-kolonne** i `TegningSerieTabell` (gjelder både serieopplasting og «Rediger flere»): «Fag» er nedtrekk fra `DRAWING_DISCIPLINES` plassert før tegningsnummer; «Rådgiver» (`originator`) er fritekst. Begge lagres via `tegning.oppdater` og sendes bare når endret (`byggTegningRadEndring` — `discipline` som enum sendes aldri tomt, `originator` kan tømmes). Var før bare i felles-skjemaet ved opplasting; nå redigerbare pr. rad. (Kenneth: «jeg kan ikke redigere fag dersom det er feil».)
- **Tegningsnummer-mønster** utvidet for ekte 6-segments ARK-filnavn (`B3-06-A-20-31-02`): `packages/shared/src/utils/tegningMetadata.ts`, 3–7 bindestrek-separerte 1–4-tegns segmenter, krav om både bokstav og siffer (stenger datoer/rene bokstavsløp). Alle gamle forslag uendret.

### T2 — Tegningsserie: merk-og-flytt-gruppering (2026-10-08)

Lett gruppering oppå T1 (Kenneth-gatet 2026-10-06: «merk tegninger → flytt dem inn i en serie … gi serier nye navn/metadata etterpå»). `oppsett/byggeplasser/page.tsx`, venstre tegningsliste.

- **Modell:** egen `Tegningsserie` (`packages/db`) + `Drawing.serieId` (FK `onDelete: SetNull`). Tom `serieId` = «ikke i serie» (gyldig). Serien bærer **ikke** revisjon/målestokk/status — de er alltid pr. tegning. API: `tegningsserie.opprett/oppdater/slett/flyttTegninger/hentForByggeplass/brukPaAlle` (`apps/api/src/routes/tegningsserie.ts`, tilgang via `verifiserProsjektmedlem`).
- **Gruppering:** i fag-modus deles hver fag-gruppe i serie-bøtter (fag → serie → nummer) + løse tegninger (uten serie). Seriegruppen kan kollapses (samme `localStorage`-mekanisme som T1b, nøkkel `serie::<id>`). Etasje-modus er flat som før.
- **Merk-og-flytt:** «Merk»-knapp i gruppe-veksle-baren slår på avkryssing pr. rad. Handlingslinje (sticky i panelet) viser antall valgt + «Ny serie fra valgte» (navneforslag = felles fag + rådgiver blant de valgte) · «Flytt til serie» (velger blant eksisterende) · «Ta ut av serie» (`serieId = null`). «Flytt» rører **kun** `serieId` — aldri tegningens eget fag/opphav.
- **R10 standardverdier:** serie-dialogen (opprett/rediger) har navn + fag + rådgiver + beskrivelse. «Bruk på alle i serien» er en egen knapp som viser antallet som berøres («N tegninger får seriens fag og rådgiver») før den skriver — ingen automatikk. i18n `tegninger.serieGruppe.*`.
- **Mobil:** ingen serie-UI; `serieId` følger bare med i `hentForProsjekt`-responsen (ignoreres av de lokale interface-castene).
- **Last ned som ZIP (2026-10-10):** handlingslinja har «Last ned (n)» (valgte), og hver serie-gruppe har et «Last ned serie»-ikon ved blyanten. `lastNedZip`-helper gjør FØRST en `HEAD`-preflight mot `/api/tegning/last-ned-zip?ider=…`/`?serieId=…`; ved 413 (over 200 tegninger / 2 GB, `x-zip-grense`-header) vises en `alert` (i18n `tegninger.nedlasting.forMange`/`forStor`/`feil` — `alert` matcher filas eksisterende feil-mønster), ellers trigges nedlastingen via skjult `<a>` (cookie-sesjon). Serveren strømmer zip-en med originalfilene — prosjektet utledes server-side, en fremmed id avviser hele forespørselen. Ingen mobil-UI.


### Forhåndsvisning i byggeplass-oppsett — zoom mot pekeren og startutsnitt (ordre ZOOM-OPPSETT, 2026-11-25)

🟡 `oppsett/byggeplasser/page.tsx` (`RedigerLokasjon`, høyre forhåndsvisning) er en transform-visning (`translate(pan) scale(zoom)`, `transformOrigin: "0 0"`, ingen `transition`), ikke tegningssidens scroll-visning. Kenneth i prod 2026-11-25: tegningen åpnet «veldig utzoomet», og ett hjulhakk flyttet bildet for mye mot pekersiden.
- **Zoom mot pekeren:** `handleWheel` bruker samme gest-logikk som tegningssiden: `klassifiserWheel`, `hjulFaktor` (×1,25/×0,8) og `knipFaktor`, og `anvendZoomFaktorPan` (`lib/tegningZoomGest.ts`). Den gjenbruker `anvendZoomFaktor` uendret med `scroll = −pan`. Punktet under pekeren står stille, og ett hakk er samme relative endring ved alle zoomnivå (testet i `tegningZoomGest.test.ts`). Styreflate-scroll med horisontal komponent panorerer. Grenser 10 %–5000 % som før.
- **Startutsnitt:** har en SVG-tegning `startutsnitt`, åpner den der (samme vedtak som § Tegningsvisning, delt `beregnStartutsnittZoom`), målt mot SVG-ens faktiske boks ved zoom 1 og klemt til ≥ 100 %. Dobbeltklikk går tilbake til startutsnittet, ellers til hele tegningen. Visningen er `visibility:hidden` til utsnittet er satt. PDF/PNG og SVG uten startutsnitt åpner som før.

## Tegningsvisning

Interaktiv visning med musesentrert zoom (0.25x–50x / 25%–5000%):

**SVG-rendering (DWG-konverterte tegninger):**
- Inline SVG via `dangerouslySetInnerHTML` (ikke `<img>` — kreves for zoom-uavhengig strektykkelse)
- Injisert CSS: `stroke-width: calc(1.5 / var(--svg-zoom, 1)) !important` — tynne linjer uansett zoom
- `--svg-zoom` CSS-variabel settes på container via `style={{ "--svg-zoom": zoom }}`
- SVG hentes, width/height fjernes, erstattes med `width="100%" height="auto"`
- Originale `<style>`-blokker fjernes, egen zoom-aware style injiseres
- SVG-elementer har `data-layer` (lagnavn) og `data-type` (entitetstype) attributter fra DWG-konverteringen
- **Rotasjon (DWG-2/RETUR 2, vedtak A):** auto-rotasjonen er allerede BAKT inn i SVG-en ved konvertering (bygget aksejevnt, tekst motrotert vannrett). Vieweren viser «Rotert N° automatisk» i verktøylinja + en Roter-knapp (90°-trinn / «Auto» = tilbake til auto). En brukeroverstyring (`rotasjon_overstyrt`) legges på som CSS `transform: rotate(delta)` på `maleInnerRef`-wrapperen — SVG og markører roterer sammen, så prosent-koordinatene holder. Lagres via `tegning.settRotasjon`. **RETUR 3 §3:** et NYTT klikk (markør/målepunkt/dra) mens overstyringen er aktiv inverse-roteres med `inverseRoterKlikk` (shared) FØR prosenten regnes — ellers leses den fra den roterte wrapperens AABB og punktet havner feil. Uten overstyring er veien identisk med før. (Georefererte tegninger roteres aldri automatisk — CRS funnet → rotasjon 0, RETUR 3 §1; se `tegning-dwg-spec.md`.)
- **Startutsnitt (DWG-2/RETUR 2 §3):** ved åpning zoomer vieweren til `tegning.startutsnitt` ({x,y,w,h}-brøk av viewBox der innholdet er tett) — løser «DWG åpnes veldig lite». **Begge akser (reparasjon 2026-10-11):** zoomen får HELE utsnittet inn i både bredde og høyde — `z = min(0.98/w, 0.98·ch/(h·cw·forhold))`, klemt til `[STANDARD_ZOOM, MAKS_ZOOM]` (ren DELT funksjon `beregnStartutsnittZoom`, `packages/shared/src/tegning/startutsnitt-zoom.ts`, testet — brukes av både web og mobil). `forhold` = `imageHeight/imageWidth`, eller SVG-ens `viewBox`-forhold når de mangler (`svgViewBoxForhold`) — **aldri kvadratisk gjetning**. Rotårsak: den gamle `0.98/max(w,h)` regnet kun bredden og antok kvadratisk innerflate, så en stående tegning (fallplan etter rotasjon, forhold ≈ 1,75) sprengte høyden og måtte scrolles (Rev. F åpnet på 640 %). Liggende tegninger (bredde-bindende) er uendret. Scroll sentrerer klyngen (via `ønsketScrollRef` + `useLayoutEffect[zoom]`). Alt annet er fortsatt med og synlig når man zoomer ut. Kjøres én gang pr. tegning (`startutsnittAnvendtId`-state), overstyrer ikke brukerens egen zoom. **Før første synlige frame (reparasjon 2026-10-11, issue 3):** SVG-containeren holdes `visibility:hidden` (`venterStartutsnitt`, beregnet i render) til startutsnittet er satt — `setZoom`+`setStartutsnittAnvendtId` batches i samme rAF-commit, så `[zoom]`-layouteffekten anvender scroll og containeren avdekkes samme frame. Før rendret SVG-en i full størrelse og scrollet synlig etterpå. `visibility` (ikke `display:none`) så `clientWidth/clientHeight` er målbar; avdekkes alltid (aldri stuck hidden) selv om containeren ikke kan måles.

**Zoom og panorering:**
- **Gest-skille (`lib/tegningZoomGest.ts`, `klassifiserWheel`) — RETUR 2 A, 2026-10-07:** hvert `wheel`-event klassifiseres som `knip` / `hjul` / `styreflate-scroll`. Kenneth spurte «er det mulig å oppdage om zoomhjul eller touchpad benyttes?» → ja, heuristikk på `ctrlKey`/`deltaMode`/`deltaX`/`deltaY`. Ren funksjon, testet isolert (`tegningZoomGest.test.ts`).
  - **Knip** (`ctrlKey=true` — styreflate-knip OG ctrl+hjul på Mac): **kontinuerlig** zoom, faktor `exp(-akkumulertDeltaY · k)`, samlet pr. animasjonsramme (rAF), forankret i pekeren. `preventDefault` (`passive:false`) blokkerer nettleserens egen side-zoom på tegningsfeltet. **🔴 RETUR 3 B (2026-10-07) — baseline-forankring:** knipet forankres fra GEST-STARTEN (zoom + scroll + peker, `knipBaseRef`), ikke fra forrige rammes `el.scrollLeft`. `knipTotalRef` = netto deltaY siden start (`faktor = exp(-total·k)`); baselinen nullstilles etter 160 ms stillhet (wheel-knip har ikke eget slutt-event). Hvorfor: per-ramme-forankring leste scroll på nytt hver ramme — i fit→overflyt-overgangen er den fortsatt klippet, så forankringen regnet fra feil origo og hoppet akkumulerte. Ett fast origo for hele knipet → ingen akkumulert drift; punktet lander rett når innholdet blir stort nok.
  - **Styreflate-scroll** (tofinger, uten ctrlKey): ingen `preventDefault` → `overflow-auto`-containeren panorerer selv (x + y).
  - **Hjul** — 🔴 **RETUR 3 A (2026-10-07), regresjonsfiks «ved tvil → zoom»:** pikselmodus panorerer KUN ved entydig signatur (horisontal komponent, `deltaX ≠ 0`); alt annet (også smått/desimalt rent vertikalt `deltaY`) er hjul → diskrete trinn `0,8 / 1,25`. Forrige heuristikk krevde et helt, rent vertikalt hakk ≥ 40 px; mus med jevn/akselerert scrolling gir desimale/små `deltaY`, ble tolket som styreflate-scroll og **panorerte i stedet for å zoome**. En regresjon i musehjul-zoom er verre enn at styreflatens vertikale tofinger-scroll zoomer. `HJUL_PIKSEL_TERSKEL` er fjernet.
  - **Safari:** `gesturestart/change/end` håndteres (Safari gir knip som gesture-event, ikke ctrl+wheel); `e.scale`-forholdet anvendes pr. event. No-op i Chrome/Firefox.
- Felles forankring: `anvendZoomFaktor` (gjenbruker `ønsketZoomScroll`) gir ny zoom + ønsket scroll for ett faktor-steg.
- Zoom-nivåer for knapper: [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10, 20, 50]
- Klikk på prosenttall tilbakestiller til 100%
- Dra-for-å-panorere: venstre museknapp + dra (>5px) panorerer tegningen
- Pan/klikk-skilling: musedown-posisjon lagres, onClick ignoreres hvis bevegelse >5px
- useEffect med `[tegningId, isLoading]` dependencies — registrerer wheel/pointer/gesture-handlers når container mountes etter data-lasting
- Scroll-matematikken ligger i `lib/zoom-scroll.ts` (`ønsketZoomScroll`); ønsket scroll settes i en `useLayoutEffect([zoom])` **etter** at innholdet har fått ny bredde, ellers klipper nettleseren verdien til gammelt maksimum

**Definit containerhøyde (`lib/tegningVisningshoyde.ts`, `settVisningshøyde`) — rotårsak-fiks 2026-10-07:**
- Scroll-containeren får en eksplisitt høyde = fra sin egen topp til bunnen av vinduet (`window.innerHeight − getBoundingClientRect().top`), satt i en `useLayoutEffect` + `ResizeObserver` på forelderen (fanger banner/panel-omflyt) + `resize`-lytter. `flex: none` overstyrer `flex-1`.
- **Hvorfor:** den delte dashbord-`<main>` er `display:block`, så `flex-1` nedover kjeden er inert og ingen definit høyde når frem. Uten dette (a) scroller hele siden i stedet for tegningen — verktøylinja forsvinner oppover — og (b) får ikke containeren vertikal overflyt, så musehjul-zoomens `scrollTop`-korreksjon blir en no-op og zoomen låser seg til toppkanten (vertikal bom målt til −63 px). `<main>` kan ikke gjøres til flex uten å klippe de 11 prosjektsidene som er avhengige av at den scroller — derfor måles høyden scoped her.
- Verifisert i nettleser (test.sitedoc.no, to ekte tegninger): piksel under peker holdt seg innen ±0,9 px og hele-siden-scrollen forsvant (main-scrollbar 110→0). Formelen i `ønsketZoomScroll` er urørt.
- **`scrollbar-gutter: stable` (RETUR 1, 2026-10-07):** `settVisningshøyde` setter også dette. Rotårsak for «første zoomtrinn hopper litt opp» på en tegning som får plass i feltet: det vertikale rullefeltet reserverte bredde FØRST ved fit→overflyt-overgangen, så innholdsbredden krympet ~15 px midt i zoomen. Bildet er bredde-styrt (`w-full`, sideforhold-låst) → vertikal skala ble `nesteZoom/forrigeZoom × (nyBredde/gammelBredde)` i stedet for `nesteZoom/forrigeZoom` → punktet drev. Målt: 29 → 3 px (naturlige) med gutter på. Overlay-rullefelt (Mac-standard) reserverer ingenting → no-op der. **Ikke** en feil: kant-klipping når ønsket scroll > maks (et punkt helt nede kan ikke holdes fast ved innzoom) — iboende, likt med/uten fiks.

**Måleverktøy og målestokk (bilde-tegninger PNG/JPG/SVG) — RETUR 2 B/C/D, 2026-10-07:**
- Låsen er delt: `kanMale(scale, mmPrPiksel, scaleKilde)` (`packages/shared/src/utils/maaling.ts`). 🟢 **Kenneth-vedtak 2026-10-07:** `scaleKilde="tittelfelt"` er nå GYLDIG for måling direkte (før: avslått som «forslag»). Rotårsaken til «måling virker ikke»: PDF→PNG setter automatisk `scale` + `scaleKilde="tittelfelt"` + `mmPrPiksel` (`api/tegning.ts:269`), og gamle `kanMale` avviste `tittelfelt` → Kenneths 1:50-ARK-tegninger var sperret. Rene SVG/DWG uten PDF-steg mangler ofte `mmPrPiksel` → fortsatt sperret.
- **Håndskrevet målestokk blir «manuell» (reparasjon 2026-10-09):** detaljtabellen (`TegningSerieTabell`) / «Rediger flere» sendte bare `scale` — kilden ble `null` og `kanMale()` avslo måling selv om 1:50 sto i feltet. `tegning.oppdater` utleder nå `scaleKilde="manuell"` når `scale` settes uten eksplisitt kilde (ren funksjon `utledScaleKildeVedLagring` i `maaling.ts`; in-viewer-panelet/kalibrering sender kilde eksplisitt → beholdes).
- **Eldre PDF-tegninger uten målegrunnlag (reparasjon 2026-10-09):** tegninger konvertert før måling-i-tegning (2026-09-24) har `mmPrPiksel = null` og `rekonverterPdf` tar dem aldri (de er `done`). Der `mmPrPiksel == null` viser målestokk-panelet «Tegningen mangler målegrunnlag. Oppdater den på web.» + en **«Hent målegrunnlag»**-knapp (admin, samme gate som rekonverter). Knappen kaller `tegning.backfillMaalegrunnlag` som leser papirbredden på nytt fra original-PDF-en (`pdfinfo`) og utleder `mmPrPiksel` mot lagret `imageWidth` — **ingen ny rendering, `fileUrl`/`scale` røres ikke**. Begrenset til PDF-kilde (DWG/DXF sin `mmPrPiksel = null` er legitim → kalibrering). Mobil viser samme tekst (uten knapp — «Oppdater den på web»).
- **Kilde vises ved resultatet:** «2,87 m (Målestokk 1:50, fra tittelfeltet)» / «(bekreftet)» / «(kalibrert)» / «georeferanse». Måling via `malMm` (papir) eller GPS-avstand (georeferert, 3+ punkter har fortrinn).
- **Kalibrering er korreksjonen, ikke et forsteg:** «Stemmer ikke? Kalibrer» ved måleresultatet (kun papir-veien). Kalibreringsflyten har et eget banner over tegningen med synlige steg (1. klikk første punkt · 2. klikk andre punkt · 3. skriv lengden i mm), trådkors-markør (`cursor-crosshair`) og tegnede punkter (`MaalingOverlay`). Lagrer `scaleKilde="kalibrert"`.
- **Berører IKKE 3D-kalibrering:** 3D GPS/similarity-kalibrering bor i `tegning-3d/page.tsx` (`gpsOverride`), importerer verken `kanMale`, `maaling` eller zoom-gest — helt adskilt kodebase og begrep.
- ✅ **Topplinja: ikoner med hover i stedet for lange tekster** (Kenneth 2026-11-25, ved test av `718c9025`: «Bytt lange tekster med hover i topplinjen. behold rene iconer heller. jeg tror det er et godt tiltak»). Raden (`tegninger/page.tsx:1799`, `data-testid="tegning-verktoylinje"`) har `flex-wrap` som sikkerhetsnett (forelderen har `overflow-hidden`). Knapper som hadde tekst er rene ikoner med navnet i `title` + `aria-label`: Last ned, Målestokk uten skala, Linjal, Polylinje, Areal, Referanse, Snap, Oppgave, Inspeksjon, Område og lagknappene (antallet står som tall ved ikonet). Linjal/Polylinje/Areal har fortsatt avslagsgrunnen i `title` når måling ikke er mulig; Referanse/Snap har «navn — hjelpetekst». Lange statustekster er ett ikon med hover: konverteringsmarkøren (`KonverteringMarkorLinje` `visning="ikon"`; modalen viser fortsatt tekst), «Rotert N° automatisk» (eget ikon ved Roter-knappen), «Klikk i tegningen for å opprette» og GPS-ventelinja. Beholdt som tekst: navn, tegningsnummer, «Rev. X», tidligere revisjoner, zoom −/%/+, skala (f.eks. «1:1»), «90°», «Auto», GPS-koordinatene. Aktiv-markering uendret. Vakter: `tegninger/verktoylinje-kilde.test.ts`, `components/tegning/__tests__/konverteringsmarkor-linje.test.tsx`.
- **Tre måleverktøy (RETUR 3 C, 2026-10-07) — som Adobe:** verktøylinja har tre ikoner, ett aktivt om gangen (`maleVerktoy: "linjal" | "polylinje" | "areal"`). Esc avbryter, klikk på aktivt verktøy slår det av.
  - **Linjal** (`Ruler`): to punkter → én avstand, så stopp (`maleFerdig`); neste klikk starter ny måling.
  - **Polylinje** (`Waypoints`): summert lengde, per-segment-etiketter. 🔴 **RETUR 6:** auto-lukker ALDRI (lukket før på klikk nær et punkt → figuren ble ferdig utilsiktet). Avsluttes bare eksplisitt: Enter eller dobbeltklikk (web), «Fullfør» (mobil).
  - **Areal** (`VectorSquare`): lukket, skravert polygon. Viser m² (sentroide-etikett + stripe) og omkrets. Lukkes ved klikk på FØRSTE punkt (≤ `PUNKT_TREFF_PX` = 12 px) — et klikk nær et annet punkt setter et nytt hjørne (RETUR 6 § 1). m² via ny delte `malArealMm2` (shoelace på pikselkoordinater → `(mmPrPiksel · målestokk-nevner)²`; sideforhold ivaretatt som `pikselAvstand`); omkrets via lukket ring. Areal krever papir-målestokk (`mmPrPiksel` + tolkbar `scale`); uten → «—» (omkrets vises likevel).
  - Kilden («1:50 (fra tittelfeltet)» osv.) vises ved alle tre. `MaalingOverlay` fikk `fyll`-prop (polygon ved areal, polyline ellers). Regnestykke testet isolert (`packages/shared/src/utils/maaling.test.ts`).
  - **Dra satte punkter (TILLEGG RETUR 1, 2026-10-08):** punkt-prikkene i `MaalingOverlay` er dragbare med musa (`onPunktNed` → `startPunktDrag`); vindu-`pointermove`/`pointerup` oppdaterer punktet live, `punktDragRef` hindrer at tegningen panorerer under draget, og `nettoppDrattRef` undertrykker klikket etter slipp (ingen nytt punkt). Rører ikke «ferdig»-tilstanden — et lukket areal kan justeres. Mobil har samme funksjon med lupe (se `mobil.md`).
- **Flere målinger · aktiv · slett (RETUR 2, 2026-10-08):** måletilstanden er nå `MaleTilstand = {malinger[], aktivId}` fra den delte, rene modulen `packages/shared/src/utils/malinger.ts` (reducers + hit-test, **ingen kopi** — mobil bruker samme). En ferdig måling blir liggende; trykk på verktøyknappen starter en NY (`startMaling`, forrige beholdes). Den aktive vises i stripa med dragbare punkter; inaktive tegnes dempet (slate) og klikkes for å velges (`finnMalingTreff` + `onVelg` på linja/flaten). «Slett» fjerner den aktive (`slettAktiv`); «Slett alle» (`slettAlle`) bekreftes i modal (`maaling.slettAlleTittel/Bekreft`, ikke `confirm()`). Kalibrering har egen punktsamling (`kalibrerPunkter`), uavhengig av målingene. **🔴 Et bom-trykk sletter ALDRI en ferdig figur** (ingen reset-på-neste-klikk — punktlegging skjer kun i en påbegynt aktiv måling). Målinger lagres IKKE. Tester: `malinger.test.ts`.
- **RETUR 3 (2026-10-08) — eksplisitte verktøy er en MOBIL-fiks; web uendret (målt):** RETUR 3 erstatter mobilens tvetydige én-finger-gest (nytt punkt / dra / velg / langt trykk gjettet ut fra posisjon og varighet) med eksplisitte verktøy + lupe + sett-ved-slipp. Web har ikke denne tvetydigheten: musa er presis, hover finnes, og dagens modell skiller allerede plassering (aktivt måleverktøy setter punkt), valg (klikk på en inaktiv måling) og dra (punkt-prikk i den aktive). Lupe/sett-ved-slipp gir ingen mening med mus. Derfor er web **ikke endret** i RETUR 3 (minst mulig endring, ingen regresjon) — den delte `malinger.ts` holder datamodell-pariteten. En eksplisitt «Flytt»/«＋ Opprett»-merking på web er mulig senere, men vurdert unødvendig nå.
- **RETUR 6 § 2 (2026-10-08) — rediger figur etter etablering:** delte, testede `malinger.ts`-funksjoner
  (`settInnPunktPaaKant`, `fjernPunkt`, `finnNaermesteKant`, `nyKantPunktIndeks`) brukes av begge flater.
  **Web-valget (meldt):** **shift-klikk** på en kant av den aktive figuren setter inn et nytt hjørne der
  (velges straks, kan dras); **klikk** på et hjørne velger det (gul ring via `MaalingOverlay`-prop
  `valgtIdx`); **Delete/Backspace** fjerner det valgte hjørnet (`fjernPunkt` beholder min 3 areal / 2
  linje). Areal regner med sluttkanten (`lukket`). Mobil bruker samme funksjoner med trykk-på-kant +
  langt-trykk-fjern (se `mobil.md`). § 1 (polylinje auto-lukker aldri; areal kun første punkt) gjelder
  web via den delte `punktTilMaling` — ingen egen web-kode.
- **90°-lås + snapping (ordre + GJENOPPTA, 2026-10-08):** verktøylinja fikk tre toggler — **90°**
  (`TriangleRight`), **Referanse** (`Spline`, kun når 90° på), **Snap** (`Magnet`, PÅ som standard). Alt via
  delt `beregnSnap` (`maaling.ts`): klikk/dra/hover kjører `beregnSnapForKandidat` (leser `snapParamRef`).
  **Forhåndsvisning** på `onMouseMove`: svak markør der klikket lander + stiplet ortho-akse + H/V-hjelpelinjer
  + «90°»-etikett (`visVinkelrett`). **Referanselinje:** «Referanse»-knapp → klikk på et segment i en måling
  → neste linje låses parallelt/vinkelrett på den (gul strek). Snap-til-egne-punkter (12 px) på klikk + dra.
- **TILLEGG (2026-10-08) — polylinje-paritet:** dobbeltklikk-avslutt FJERNET (var web-spesifikk). Polylinje
  avsluttes nå KUN eksplisitt: **«Fullfør»**-knapp (grønn, i stripa) eller **Enter**. En ferdig polylinje får
  **«Fortsett»** (`gjenoppta` i shared → `ferdig=false`) for å legge til flere punkter. Areal lukkes
  fortsatt ved klikk på første punkt / «Lukk flate». (Klikk-nær-punkt lukker ikke lenger — delt § 1.)
- **RETUR 1 (2026-10-09) — snap fester seg ikke til usynlige objekter:** `beregnSnap` tar nå et
  valgfritt `utsnitt` (synlig del av bildet i prosent). Web beregner det fra `containerRef` (viewport)
  mot `maleInnerRef` (zoomet bilde) i `beregnUtsnitt()` og sender det inn; snap-mål og 90°-hjelpelinjer
  utenfor utsnittet ignoreres (margin pr. akse = treffradius→prosent, krymper riktig ved innzoom). I
  tillegg nullstilles `maleTilstand` ved tegningsbytte (målinger er flyktig klient-state, ikke persistert
  pr. tegning) så de ikke henger igjen som snap-kandidater på neste tegning. Treffradiusen var allerede
  i skjerm-px (`rect.width` fra `getBoundingClientRect`) — ingen endring der. Tester: `maaling.test.ts`.

**Klikkemodus (toggle i verktøylinjen, kun SVG-tegninger):**
- **Oppgave** (standard): klikk plasserer blå markør → opprett-modal (oppgave/sjekkliste)
- **Inspeksjon**: klikk på SVG-element viser DWG-egenskaper (lag, type, tekstinnhold) i popup. Elementer med `data-layer` får bredere stroke (5px) og blå hover-highlight. For TEXT/MTEXT-elementer hentes tekstinnholdet fra DOM via `target.textContent`
- Eksisterende markører: røde MapPin fra `oppgave.hentForTegning`
- PDF: Pressable overlay (ikke injisert JS) for koordinatregistrering

**PDF→PNG auto-konvertering:**
- PDF-tegninger konverteres automatisk til PNG ved opplasting (pdftoppm, 200 DPI)
- Konvertering skjer asynkront med `conversionStatus: "converting" → "done"/"failed"`
- Georeferering gjøres alltid på PNG — sikrer at web og mobil bruker identisk koordinatsystem
- `UPLOADS_DIR` env-variabel peker til `apps/api/uploads/` (påkrevd for Next.js server-side)
- Server-krav: `poppler-utils` (pdftoppm) installert

**GPS-koordinater (georefererte tegninger):**
- Tegninger med `geoReference` viser live GPS-koordinater i headeren ved musebevegelse
- Bruker `tegningTilGps()` fra `@sitedoc/shared` med tegningens transformasjon
- Fungerer for ALLE georefererte tegninger (ikke bare "Utomhus"-gruppert)
- Grønn MapPin-ikon + monospace koordinater (lat, lng med 6 desimaler)

**IFC-metadata:**
- Klikkbar "IFC"-badge i header viser uttrukket metadata (prosjekt, org, GPS, etasjer, programvare)
- Data fra `Drawing.ifcMetadata` (Json-felt, uttrukket ved opplasting)

### Kartvisning og bildeeksport (implementert)

Tredje visningsmodus i Bilder-seksjonen: kart med markører for bilder med GPS.

**Kartvisning:** `BildeKart.tsx` — Leaflet-kart med 📷-markører. Klikk åpner popup med thumbnail. Dynamic import (SSR-safe).

**Velgemodus:**
- Klikk markør = toggle valgt (grønn ✓)
- Shift+dra = rektangelvalg for flere bilder
- Sidepanel (280px) viser valgte bilder sortert etter dato med metadata
- Eksporter-knapp åpner utskriftsvennlig HTML (2 bilder per rad, kompakt metadata, A4)

**Annoteringslaget i Bilder-modulen** (A5, 2026-12-05, `feat/annotering-ett-bilde`, [plan](annotering-ett-bilde-plan.md)): `bilde.hentForProsjekt` slår opp vedlegget i dokumentets `data` via `Image.vedleggId` (`lagForImageRad`, `services/vedleggUrl.ts`) og sender `lag` med hvert bilde; `data` går aldri ut i svaret. Regelen er `lagForBildefil` i `@sitedoc/shared`: laget hører til rad-fila bare når raden peker på `originalUrl` — ny modell, og et mobilfoto annotert på web (raden beholdt originalen, så pilene manglet her før). Raden som peker på en utflatet JPEG får intet lag. Rutenettene og valgt-lista bruker `AnnotertBilde` (hover-skaleringen ligger på rammen når laget vises), lightboxen sender `lag` til `BildeVisning`, utskriften og kartpopupen legger `lagTilSvgDataUri` som eget `<img>` oppå. Zip-eksporten (`services/eksport/`) brenner laget inn i en kopi i full oppløsning (`brennInnLag`, `arkiv/bilde-inliner.ts`, EXIF-orientering rettes først som i PDF-en); fila på disk røres ikke, og feiler brenningen pakkes originalen. Vakter: `components/__tests__/bilder-modul-annoteringslag.test.ts`, `routes/bilde-lag-hentForProsjekt.test.ts`, `eksport/{arkiv,filer}.test.ts`.

### Planlagt: Kartfilter og utvidet eksport

**Dynamisk filtersystem for kartvisning:**
- **Byggeplass** — dropdown, filtrer bilder etter hvilken byggeplass de tilhører (via sjekkliste/oppgave → building_id)
- **Rapportmal** — dropdown, filtrer etter mal (template_id på sjekklisten/oppgaven)
- **Datoperiode** — fra/til datovalg (datoFra/datoTil finnes allerede i BilderKontekst)
- Filtrene bør ligge i en kompakt verktøylinje over kartet, eller i BilderPanel
- Filtrene er dynamiske — byggeplasslisten hentes fra prosjektet, mallisten fra tilgjengelige maler

**Utvidet eksport — forsideinformasjon:**
- Prosjektnavn, prosjektnummer, adresse
- Byggeplass bildene tilhører
- Dato-range for utvalget
- Antall bilder
- Valgfri: kartutsnitt med markerte posisjoner (Leaflet canvas export)

**Datakrav:** `NormalisertBilde` trenger utvidelse med `byggeplassId`, `byggeplassName`, `templateId`, `templateName` for filtrering. Disse kan utledes fra `parentId` (sjekkliste/oppgave) → building_id/template_id. Kan kreve utvidelse av `bilde.hentForProsjekt`-queryen.

**Berører:** `BildeKart.tsx`, `page.tsx` (KartVisningMedValg), `BilderPanel.tsx`, `apps/api/src/routes/bilde.ts`

## Malliste-UI

Delt `MalListe`-komponent: +Tilføy (dropdown), Rediger, Slett, Søk. Enkeltklikk velger, dobbeltklikk åpner.

## 3D-visning (samlet side)

Samlet 3D-visningsside `/dashbord/[prosjektId]/3d-visning` med tre faner.

**Filstruktur (etter fase 1-refaktorering):**
- `typer.ts` — Alle interfaces (ValgtObjekt, ModellStatus, ViewerAPI, etc.)
- `konstanter.ts` — INTERNE_FELT, ifcFilCache, KLASSE_FARGER, QUANTITY_ENHETER
- `hjelpefunksjoner.ts` — hentNavn, hentVerdi, formaterVerdi, finnIfcTypeKode, parseLandXMLFil
- `komponenter/EgenskapsPopup.tsx` — Flytende egenskapspanel for valgt objekt
- `komponenter/FilterChipBar.tsx` — Chip-bar for aktive filtre/skjulte objekter
- `page.tsx` — Tynt skall med fane-bar, sidebar og delegering til kontekst
- `kontekst/tred-viewer-kontekst.tsx` — Provider (state) + ViewerCanvas (Three.js/OBC)

### Fane 1: 3D-modell (IFC + punktsky)
Sammenslått IFC-viewer som laster ALLE prosjektets IFC-modeller i én @thatopen-scene. Avmerkingsbokser styrer synlighet per modell. `TreDViewerKontekst` holder all viewer-state i prosjekt-layouten slik at Three.js-scenen overlever navigasjon.

**Layout:** Sidepanel (280px, IFC-modeller med checkboxes + punktskyer) + 3D-viewer + flytende egenskapspanel.

**IFC-funksjonalitet:** Klient-side WASM-parsing, objektvelging med highlight, klippeplan (snitt). Norske IFC-kategorinavn i egenskapspanelet. Prioriterte attributter vises øverst. Scrollbart panel med større visningsområde.

**Mus (camera-controls via OBC `SimpleCamera`):** venstre = rotasjon rundt punktet midt på skjermen: ved `pointerdown` legges target på blikklinja med samme avstand som sist, og flyttes til nærmeste treff fra skjermmidten i synlige modeller når raycasten svarer (`settOrbitPunkt`/`finnTreffISkjermmidten` i `tred-viewer-kontekst.tsx`, regel `orbitPunkt` i `lib/tredKamera.ts`; Kenneth 2026-11-17, erstatter rotasjon rundt eget ståsted). Står kameraet inne i byggets boks (`kameraBoks`, uten objekter langt unna), holdes punktet innenfor bygget: treff utenfor boksen (gjennom en åpning) og bom med stor forrige avstand kortes til der blikklinja forlater boksen (`orbitAvstandIBygg` i `@sitedoc/shared/tred`, `packages/shared/src/tred/orbit.ts`, § 3c (iv) 2026-11-17). Første bom etter lasting går rundt modellsenteret · høyre = pan · midtre = dolly · hjul = kamera og target flyttes langs blikket (`flyttLangsBlikk`/`hjulAvstand`, `lib/tredKamera.ts`) med fart etter avstanden til flaten midt på skjermen: ett hakk = `zoomSteg(avstand)` = maks(0,05; 0,05·d²/(d+1)) m fra `@sitedoc/shared/tred` (samme kurve som mobil, § 3b punkt 2; nærhet 1 m og gulv 5 cm etter § 3c (ii), 2026-11-17). Avstanden måles med raycast fra skjermmidten etter hvert hakk (én om gangen); til svaret kommer trekkes steget fra (`avstandEtterSteg`), og bom beholder avstanden fra sist; camera-controls' egen hjul-dolly er av (`ctrl.mouseButtons.wheel = 0`). Før W6 (2026-11-17) brukte hjulet `ctrl.forward`, som flytter vannrett (`camera.up × høyre`), og OBC-dollyen mot markøren kjørte i tillegg — skrått ovenfra gled modellen ut av bildet ved innzoom. Pan-farten følger avstanden kamera→target, så ved høyre/midtre `pointerdown` flyttes target til modellsenterets dybde langs blikket (`panTargetPaaModellDybde`, `lib/tredKamera.ts`, W4 2026-11-16). Ligger senteret bak eller under 2 enheter foran, beholdes target. Gjelder også tegning-3d (samme `ViewerCanvas`).

**Objekter langt unna bygget** (§ 3b punkt 3, 2026-11-17): etter lasting hentes objektboksene (`getItemsIdsWithGeometry` + `getBoxes`) for synlige modeller, og `finnUtliggere` fra `@sitedoc/shared/tred` (samme regel som mobil) peker ut objekter langt unna. De skjules som standard; kamera, `modellSenter` (W4) og `flyTil` bruker `kameraBoks` (samlet boks uten dem), mens `far` rekker hele modellen. Bryteren «Vis objekter langt unna (N)» står i verktøylinja på 3d-visning når N > 0 (`antallUtliggere`/`visUtliggere`/`settVisUtliggere` i provideren). Den viser aldri objekter som er skjult av en annen grunn — rom/åpninger fra lasting, aktive filtre, enkeltskjulte objekter (`settUtliggereSynlige`, regel `utliggereSomKanVises` i `lib/tredKamera.ts`) — og når et filter eller et enkeltobjekt vises igjen med bryteren av, skjules utliggerne i det på nytt (`skjulUtliggereIgjen`/`utliggereBlant`). Gjelder også tegning-3d (samme viewer), som ikke har bryteren. Vakter i `lib/__tests__/tredKamera.test.ts`. Raycasten (objektvalg, orbit-punkt, zoom-avstand) treffer ikke objekter skjult med `setVisible(false)`: fragments-workeren filtrerer på `itemConfig.visible` (målt 2026-11-17, gate (85) M4; vakt `lib/__tests__/tred-raycast-skjulte.test.ts`, som feiler hvis `public/fragments-worker.mjs` byttes uten ny måling). Scene-enheten er alltid meter: web-ifc skalerer lengdeenheten (en mm-modell gir 32,6 × 8,3 × 108,8 m), så zoom-kurven trenger ingen enhetsfaktor (M1).

**Snitt:** Snitt-knappen setter `klippModus` og har hjelpetekst via `Tooltip` (`3d.snittHjelp`: «Dobbeltklikk på en flate for å lage snitt»); dobbeltklikk på en flate lager snittplan (`clipper.create`). OBC-raycasteren opprettes ved oppsett (`Raycasters.get(world)`), så musa spores fra start og første dobbeltklikk treffer markøren. I snitt-modus gjør enkeltklikk ikke objektvalg (dobbeltklikket gir to `click`). Sperren følger `klippModus`, ikke klipperens `enabled`, fordi etasjeklipp i tegning-3d bruker klipperen med objektvalg på (W2 2026-11-16, vakt `kontekst/__tests__/tred-snitt-w2.test.ts`). `klippModus` lever i provideren som deles med tegning-3d, så `Fane3DModell` (`3d-visning/page.tsx`) slår av snittet ved avmontering slik «Fjern alle» gjør — ellers ville sperren tatt objektvalget i tegning-3d (GATE (79) V1, vakt `kontekst/__tests__/tred-snitt-navigasjon.test.ts`). **Snittpilen følger skjermmidten** (§ 3d, 2026-11-17): når kameraet har stoppet eller gesten slippes (camera-controls `rest`/`sleep`/`controlend` — står kameraet i ro før slipp, kom `rest`/`sleep` mens knappen var nede), flyttes pilen på hvert synlig, aktivt snittplan dit planet krysser strålen fra skjermmidten — står planet parallelt med siktet eller bak kameraet: kameraets nærmeste punkt på planet. Snittet er uendret (samme normal, punkt i samme plan, OBC `setFromNormalAndCoplanarPoint`). Ikke mens pilen dras (`clipper.onBeforeDrag`/`onAfterDrag`) eller en knapp er nede (`ctrl.currentAction !== 0`); skjulte håndtak (etasjeklippet i tegning-3d) røres ikke. Regel: `snittPilPunkt` i `packages/shared/src/tred/snitt-pil.ts`; kobling: `flyttSnittpilerTilMidten` i `lib/tredSnittPil.ts` (felles med mobil-viewer). Tester: `packages/shared/src/tred/snitt-pil.test.ts`, `lib/__tests__/tredSnittPil.test.ts` (mot ekte OBC `SimplePlane`: `three.constant` og normal før = etter).

**Skjul objekt — øyeknapp og X-snarvei** (ordre 3D-SKJUL-SNARVEI, Kenneth 2026-11-25, 🟡 ikke merget): øyeknappen i `EgenskapsPopup` kaller `skjulObjektOgLeggTil`, som skjuler objektet og legger det i lista over skjulte objekter (`FilterChipBar`, «N skjult»). Snarvei: hold X og venstreklikk på et objekt i 3d-visning — objektet skjules direkte via samme `skjulObjektOgLeggTil`, uten markør og uten egenskapskort; navnet i lista hentes fra fragments-attributtet `Name` (`getAttributes`). X følges med keydown/keyup/blur på `window` (`lyttEtterSkjulSnarvei` i `3d-visning/skjulSnarvei.ts`): ikke i input/textarea/select/contenteditable, ikke med Cmd/Ctrl/Alt, og `blur` nullstiller så X ikke henger. Grenen i `handleKlikk` ligger etter dra-sperren (> 5 px = kamera, ingen skjuling) og etter Snitt-sperren. Gjelder bare `/3d-visning` (`snarveiGjelderSiden`): tegning-3d deler lerretet, men har verken øyeknapp eller liste å vise objektet igjen fra. X var ikke i bruk (målt 2026-11-25: @thatopen/components 3.3.3 og camera-controls 3.1.2 har ingen tastelyttere; egne globale lyttere er Cmd/Ctrl+K og Escape). Hover på øyet: `3d.skjulObjektHint` (nevner snarveien), `aria-label` `3d.skjulObjekt`. Vakt: `kontekst/__tests__/tred-skjul-snarvei.test.ts`.

**Egenskapskortet** (W3/M5 (2), 2026-11-17): ved objektvalg henter `tred-viewer-kontekst.tsx` objektets egenskaper fra web-ifc (`getItemProperties`/`getPropertySets`/`getTypeProperties`, `recursive = true`), og den rene funksjonen `trekkUtIfcEgenskaper` i `packages/shared/src/tred/ifc-egenskaper.ts` grupperer dem: direkte attributter (øverste tabell i `EgenskapsPopup`), egenskapssett (Pset_*), type-egenskaper (type-objektets attributter og `HasPropertySets`, merket «Type:») og mengder (IfcElementQuantity, merket «Mengder:», til slutt). Enheten følger verdien og leses fra modellens `IfcUnitAssignment` (`lesIfcEnheter`, oppslag `hentModellEnheter` i `lib/ifcEgenskaper.ts`), eller fra egenskapens egen `Unit`; uten enhetstabell vises verdien uten enhet. Tomme verdier, NOTDEFINED/USERDEFINED og interne ID-er (expressID, GlobalId, referanser) utelates; tall rundes til 3 desimaler. Før 2026-11-17 ble type-objektet lest som et egenskapssett (`HasProperties` i stedet for `HasPropertySets`), så type-egenskapene falt bort, og lengdemengder fikk alltid «mm». Overordnet element (IfcRelAggregates), materialer, Type/Layer/System og klikk-koordinater er som før. Kortet ruller innenfor visningen (`max-h-[calc(100%-72px)] overflow-y-auto`). Mobil-viewer sender samme uttrekk som `grupper` i `objektValgt` (i tillegg til `attributter` og `punkt`); objektinfo-kortet i appen (`apps/mobile/src/components/IfcViewer.tsx`) eies av 3D-mobil. Tester: `packages/shared/src/tred/ifc-egenskaper.test.ts`.

**3D-visning som modul:** 3D-visning er en modul (`3d-visning`, kategori `funksjon`) i `PROSJEKT_MODULER`. Deaktivert som standard — aktiveres per prosjekt via Innstillinger > Feltarbeid > Moduler. Sidebar-ikonet for 3D skjules når modulen er deaktivert.

**@thatopen initialisering (kritisk rekkefølge):**
1. `components.init()` — initialiserer Components-systemet
2. `SimpleScene.setup({ backgroundColor, ambientLight, directionalLight })` — MÅ kalles for lys (constructor alene legger ikke til lys)
3. `fragmentsManager.init("/fragments-worker.mjs")` — starter worker for tile-basert rendering
4. `ifcLoader.settings.autoSetWasm = false` — forhindrer at unpkg overskriver lokal WASM-bane
5. `ifcLoader.settings.wasm = { path: "/", absolute: true }` — peker til lokale WASM-filer i `public/`
6. Etter lasting: `model.useCamera(threeCamera)` — påkrevd for LOD/tile-lasting
7. Render-løkke: `fragmentsManager.core.update()` via `requestAnimationFrame` — oppdaterer tiles
8. `scene.add(model.object)` — legger modellens Object3D til scenen manuelt

**Modell-lasting (ytelsesoptimalisert):**
- Alle IFC-filer lastes ned parallelt (`Promise.all`) — nettverks-I/O
- WASM-parsing skjer sekvensielt (web-ifc er enkelttrådet)
- Lasting uten `addAllAttributes()`/`addAllRelations()` — gir rask parsing uten feil
- Rå IFC-data (Uint8Array) lagres per modell for on-demand egenskapsoppslag
- `clipper.create(world)` kalles eksplisitt på `dblclick` — Clipper har ingen auto-lytter

**Objektklikk og egenskaper (on-demand via web-ifc):**
- `hitModel.getItem(localId)` → `item.getCategory()` for rask IFC-type
- Dedikert `WEBIFC.IfcAPI()`-instans åpner IFC-data on-demand ved klikk
- `propsApi.properties.getItemProperties()` → element-attributter
- `propsApi.properties.getPropertySets()` → PropertySets med verdier (HasProperties/HasQuantities)
- `propsApi.properties.getTypeProperties()` → type-egenskaper
- Web-ifc instans og åpne modeller caches mellom klikk for rask respons
- IFC-typekode konverteres til lesbart navn via WEBIFC-konstanter (IFCWALL → "Wall")
- Interne felt (OwnerHistory, ObjectPlacement, Representation) filtreres bort

**Raycasting og objektvelging:**
- Raycast itererer kun synlige modeller via `model.raycast()` — skjulte modeller blokkerer ikke klikk
- **VIKTIG:** `model.raycast()` og `fragmentsManager.raycast()` forventer rå `clientX`/`clientY` pikselkoordinater (IKKE NDC -1 til 1). Internt konverterer de via `dom`-elementet. Å sende NDC gir treff på helt feil objekter
- Three.js `Raycaster` krasjer på fragment-geometri (BufferAttribute.getX på zero-length) — IKKE bruk
- Skjulte modeller MÅ fjernes fra scene (`scene.remove`), ikke bare `.visible = false` — fragments raycast ignorerer visible-flagg
- `synligeModeller` Set sporer hvilke modeller som er synlige

**Skjulte IFC-typer:** `IfcSpace` (rom-volumer) og `IfcOpeningElement` (hull i vegger) skjules automatisk via `model.setVisible(ids, false)` etter lasting. web-ifc `GetLineIDsWithType()` finner element-IDer. `IfcBuildingElementPart` (isolasjon, platekledning etc.) beholdes synlig — noen kan "lekke ut" visuelt (f.eks. isolasjonslag over tak).

**Kontekstdrevet filtersystem:**
Brukeren kan skjule enkeltobjekter eller filtrere på tvers av alle modeller basert på IFC-kategori, lag (layer) eller system. Tre typer state:

1. `skjulteObjekter` — array av `{modelId, localId, kategori, navn}`, sporer individuelt skjulte objekter. EyeOff-knappen i EgenskapsPopup legger til her.
2. `aktiveFiltre` — array av `{type: 'kategori'|'lag'|'system', verdi: string}`, representerer batch-filtre. FilterChipBar viser alle aktive filtre/skjulte objekter som chips med X-knapp.
3. `FilterChipBar` — kompakt bar mellom verktøylinjen og 3D-canvas, vises KUN ved aktive filtre/skjulte objekter. Nullstill-knapp gjenoppretter alt.

ViewerRef-metoder for filtrering:
- `visObjekt(modelId, localId)` — gjenopprett enkeltobjekt
- `skjulAlleAvKategori(ifcTypeKode)` / `visAlleAvKategori(ifcTypeKode)` — batch-vis/skjul alle av en IFC-type via `GetLineIDsWithType`
- `skjulAlleAvLag(lagNavn)` / `visAlleAvLag(lagNavn)` — batch-vis/skjul via `IFCPRESENTATIONLAYERASSIGNMENT`
- `skjulAlleAvSystem(systemNavn)` / `visAlleAvSystem(systemNavn)` — batch-vis/skjul via `IFCRELASSIGNSTOGROUP`

Filterknapper (EyeOff-ikoner) i EgenskapsPopup ved kategori-header, Layer og System attributter. `finnIfcTypeKode()` konverterer lesbart kategorinavn tilbake til WEBIFC-konstant (caches ved init).

**Egenskapsoppslag (on-demand via web-ifc):**
- Klikkkoordinater (Øst/Nord/Høyde) fra `hitResult.point`
- Type via `IfcRelDefinesByType` → `RelatingType.Name`
- Layer via `IfcPresentationLayerAssignment` → traverserer `IfcProductDefinitionShape.Representations`
- System via `IfcRelAssignsToGroup` → `RelatingGroup.Name` (IfcSystem/IfcDistributionSystem)
- Foreldre-element via `IfcRelAggregates` for underdeler (BuildingElementPart etc.) — henter foreldrens PropertySets, TypeProperties og BaseQuantities
- Quantity-enheter: LengthValue→mm, AreaValue→m², VolumeValue→m³, WeightValue→kg

**Solo-modus:** Layers-ikon per modell i sidepanelet. Klikk → skjuler alle andre modeller. Klikk igjen → viser alle.

**3D-markør:** Rød sfære (radius 0.15, `depthTest: false`, `renderOrder: 999`) plasseres på `hitResult.point` (det faktiske treffpunktet fra raycast). Fjernes ved klikk utenfor objekt.

**Objekt-highlight:** Blå semi-transparent overlay (`#3b82f6`, opacity 0.6) via `hitModel.highlight([localId], material)`. Resettes ved nytt klikk.

**Render-løkke:** `requestAnimationFrame` → `fragmentsManager.core.update()` (oppdaterer LOD-tiles basert på kamera). Idle-deteksjon pauser render-loop når kamera ikke beveger seg. Visibilitetspause stopper rendering når fanen ikke er synlig — reduserer strømforbruk.

**Z-fighting fiks:** Camera `near`/`far` settes dynamisk basert på modellstørrelse for å unngå z-fighting artefakter.

**Filer i `public/`:** `web-ifc.wasm`, `web-ifc-mt.wasm`, `fragments-worker.mjs`

**Avhengigheter:** `@thatopen/components`, `@thatopen/fragments`, `web-ifc`, `three`, `potree-core`

### Fane 2: Overflatemodeller
Vis triangulerte overflater (TIN) fra LandXML-filer i 3D.

**LandXML-parser** (`src/lib/landxml-parser.ts`): Parser `<Surface>` → `<Pnts>` + `<Faces>` med `fast-xml-parser`. Returnerer `TINData` (vertices + triangles + bbox).

**Punktsky-triangulering** (`src/lib/punktsky-triangulering.ts`): Subsample + Delaunay-triangulering med `delaunator`.

**Avhengigheter:** `fast-xml-parser`, `delaunator`

### Fane 3: Kutt/fyll-analyse
Sammenlign to overflatemodeller med rød/blå visualisering og volumberegning.

**Kutt/fyll-algoritme** (`src/lib/kutt-fyll.ts`):
1. Finn overlappende bounding box
2. Regulært rutenett (konfigurerbar oppløsning: 0.5m–5m)
3. Barycentric interpolasjon for Z-verdier
4. ΔZ > 0 → fyll (rød), ΔZ < 0 → kutt (blå)
5. Volum = Σ(|ΔZ| × celleAreal)

**Layout:** Sidepanel (280px, overflatevalg + oppløsning + resultat) + 3D-viewer med rød/blå differansemesh.

### Navigasjon
Erstatter separate `/punktskyer` og `/modeller`-ruter. Gamle URLer redirectes via `next.config.js`. Sidebar viser én "3D"-knapp i stedet for to.

### 3D-viewer isolering (viktig arkitekturbeslutning)

`TreDViewerProvider` og `ViewerCanvas` rendres **kun på 3D-sider** (`/3d-visning` og `/tegning-3d`), IKKE i prosjekt-layouten for alle sider.

**Bakgrunn:** Tidligere levde `TreDViewerProvider` i prosjekt-layouten (`/dashbord/[prosjektId]/layout.tsx`) for å gjøre 3D-scenen persistent mellom ruter. Dette forårsaket:
1. **129 MB IFC-lasting** på alle prosjektsider (økonomi, sjekklister, etc.)
2. **React #310 krasjt** — IFC fragment-worker feil ("Model not found") propagerte som ugyldige React children på andre sider
3. **680+ console errors** fra 3D-debug og IFC-feil på ikke-3D-sider

**Nåværende arkitektur:**
- `layout.tsx` sjekker `er3DVisning` via `erTreDVisning(pathname)` (`lib/tredLayout.ts`: pathname slutter med `/3d-visning` eller `/tegning-3d`)
- **Høyde (W1, 2026-11-16):** `dashbord/layout.tsx` pakker sidene i en blokk-`<main>` (`flex-1 overflow-y-auto`, `cebe06f1`), så `flex-1` gir ingen høyde. På 3D-sidene får prosjekt-layoutens rot `h-full` (`prosjektLayoutRotKlasse`, `lib/tredLayout.ts`), ellers ble lerretet bare så høyt som modellista. Andre sider beholder innholdshøyde og scroll i `main`. Vakt: `lib/__tests__/tredLayout.test.ts`.
- `TreDViewerProvider` + `ViewerCanvas` wraps kun innholdet når `er3DVisning === true`
- Andre sider (økonomi, sjekklister, etc.) får ren layout uten 3D-overhead
- **Konsekvens:** 3D-scenen re-initialiseres ved navigasjon til/fra 3D-sider (IFC-modeller caches i `ifcFilCache` for rask re-lasting)

**ALDRI** flytt `TreDViewerProvider` tilbake til å wrappe alle sider — det krasjer økonomi og andre sider.

## Dokumenttidslinje

Visuell tidslinje i sjekkliste- og oppgave-detaljsider. Delt komponent `DokumentTidslinje.tsx`:
- Vertikal linje med prikker per hendelse (blå for siste, grå for eldre)
- Viser avsender → mottaker (person/gruppe) per overføring
- Status-badges, kommentarer, tidspunkt
- Data fra `DocumentTransfer` (kronologisk, `asc`)
- API inkluderer `recipientUser` og `recipientGroup` i transfer-queries

## Feltvis merge (samtidighetsbeskyttelse)

`oppdaterData`-mutasjonene (sjekkliste + oppgave) bruker **feltvis merge** i transaksjon:
1. Henter fersk `data` fra DB inne i transaksjonen
2. Merger innsendte felt: `{ ...eksisterende, ...input.data }`
3. Lagrer merget resultat

Forhindrer at samtidige brukere overskriver hverandres endringer på ulike felt.

## Sanntids presence (WebSocket)

WebSocket-tilkobling til Fastify API (`/ws?token=...`) for å vise hvem som redigerer samme dokument.

**Arkitektur:**
- `apps/api/src/services/presence.ts` — in-memory store (transient)
- `apps/api/src/routes/ws.ts` — WebSocket-endepunkt med auth + meldingshåndtering
- `apps/web/src/kontekst/presence-kontekst.tsx` — React context med WS-tilkobling
- `apps/web/src/hooks/usePresence.ts` — hook for dokumentspesifikk presence

**Meldingsprotokoll:**
- Klient→Server: `join` (åpner dokument), `leave` (lukker), `heartbeat` (30s)
- Server→Klient: `presence` (liste over aktive brukere per dokument)

**UI:** Amber pille med pulserende blyantikon + navn i dokumentheader (sjekkliste/oppgave).

**URL-logikk:** `test.sitedoc.no` → `wss://api-test.sitedoc.no/ws`, `sitedoc.no` → `wss://api.sitedoc.no/ws`

**Auto-reconnect:** Eksponentiell backoff (1s→2s→4s→...→30s maks). Ventende joins sendes på nytt ved reconnect.

## Sjekkliste-endringslogg

`enableChangeLog` på mal → server-side diff i `oppdaterData` → `ChecklistChangeLog`-poster. `EndringsloggSeksjon` i detaljsiden.

## Oppgavedialog

Kommentarseksjon med `TaskComment`. `DialogSeksjon` med innlinjet tekstfelt, Enter sender.

## Automatisk værhenting

`useAutoVaer` → `trpc.vaer.hentVaerdata` (Open-Meteo, gratis). Kl. 12:00, kilde: "automatisk"/"manuell".

## Prosjektlokasjon og kartvelger

`KartVelger.tsx`: Leaflet + OpenStreetMap, `dynamic(ssr: false)`. Prosjektoppsett: firmalogo, generell info, kartvelger.

## LokasjonObjekt og TegningPosisjonObjekt

Begge i `SKJULT_I_UTFYLLING` — kun lesemodus/print.
- `location`: Leaflet-kart + adresse
- `drawing_position`: Navigasjonsbasert velger via `ByggeplassKontekst`

## Bildegalleri

Samlet oversikt over alle bilder i prosjektet. To visningsmodus:

**Listevisning (standard):** Alle bilder sortert etter dato (nyeste først), gruppert dato → rapport. GPS-varsel (AlertTriangle) på bilder utenfor alle georefererte tegninger. Datofilter med hurtigvalg.

**Tegningsvisning:** Velg tegning fra sidepanelet, bilder vises som prikker på tegningen. Verktøylinje med:
- Plasseringsmodus: "Rapportlokasjon" (solid blå prikker fra drawingId+positionX/Y) eller "GPS" (stiplet prikker via gpsTilTegning())
- Datoperiode-filter med hurtigvalg
- Områdevalg: dra rektangel for å filtrere bilder i et område
- Zoom (0.25x–3x)

`BildeLightbox`: Fullskjerm overlay med pil-navigering, metadata, rapport-lenke. Escape lukker. Bygger på den felles `BildeVisning` med `visTeller={false}`, `rundt={false}`: zoomer som sjekklistefeltet (RETTING 2026-12-04), ellers som før — teller i metadata-linja, stopper i endene, ingen Annoter (vakter i `components/BildeVisning.test.ts` og `components/__tests__/bilde-visning.test.tsx`).

## Byggeplassvelger (toppbar)

`ByggeplassVelger` i `apps/web/src/components/layout/ByggeplassVelger.tsx`.
Dropdown i toppbar etter prosjektvelger. Auto-velger første byggeplass.
Lagrer valg per prosjekt i localStorage via `ByggeplassKontekst`.

Byggeplassvalg påvirker:
- 3D-viewer (filtrerer IFC-modeller)
- Tegning+3D split-view (filtrerer tegninger)
- Sidebar: 3D og Tegning+3D skjules hvis byggeplass ikke har IFC
- API-filtrering: oppgaver, sjekklister og bilder filtrerer på `aktivByggeplass.id`

## Tegning+3D split-view

Rute: `/dashbord/[prosjektId]/tegning-3d`

Split-screen med plantegning (venstre) og 3D-modell (høyre).
Draggbar skillelinje.

**PDF-rendering (pdf.js canvas):**
- Canvas-basert rendering via pdf.js (erstattet iframe)
- Zoom mot musepeker — punktet under pekeren forblir fast
- Auto-fit PDF til container ved oppstart
- Full scroll-zoom og panorering

**Live kamera-tracking (blå prikk med retningsindikator):**
- Blå prikk med trekant-pil viser kameraposisjon og blikkretning på tegningen
- **Retningsberegning:** 3D `cam.getWorldDirection()` → `treDDeltaTilTegning(dir.x, dir.z)` → `atan2` → CSS `rotate()`. Oppdateres i RAF-loopen, også ved ren rotasjon
- **Inkrementell delta-tracking:** Startposisjon fra klikk (presis), bevegelse via `treDDeltaTilTegning` (lineærdel av similarity-transform)
- **Markør-posisjonering:** Prosent-basert (`left: X%, top: Y%`) inne i transform-div med eksplisitt `width/height = naturalWidth/Height`. `scale(1/zoom)` holder markørstørrelse konstant
- `flyTil` returnerer `Promise<void>` som resolves ved camera-controls `rest` event (kamera har stoppet). Fallback: 3s timeout
- Hint "Klikk på tegningen for å plassere kamera" vises uten markør

**IFC GPS-kalibrering** (`gpsOverride` JSON-felt på Drawing):
- **4-stegs klikk-kalibrering:** Klikk 2 matchende punkt-par (tegning → 3D) → beregner similarity-transform (a, b, tx, tz) som mapper tegning-% til 3D xz-koordinater. Håndterer posisjon, rotasjon, skalering og speiling automatisk
- **Finjustering:** Klikk 1 punkt-par → korrigerer bare tx/tz (offset) uten å endre rotasjon/skala
- **Grov kalibrering:** Hent GPS fra georeferert tegnings sentrum (ett klikk)
- **Manuell input:** WGS84, UTM eller Norgeskart-format
- **Tilbakestill:** Fjern override, tilbake til IFC-metadata GPS
- API: `tegning.settGpsOverride` / `tegning.fjernGpsOverride`

**Kamerakontroller (førsteperson):**
- Venstreklikk-drag: roter rundt ståsted (target 2 enheter foran kamera, settes ved pointerdown)
- Høyreklikk-drag: truck/pan (sidelengs bevegelse, standard orbit-kontroll)
- Scroll: `ctrl.forward()` langs blikkretning (hastighet 2.5, symmetrisk). Bruker IKKE dolly (som begrenses av target)
- Hjelpefunksjoner: `blikkretning()` (kopi, ikke muter), `oppdaterTarget()` (2 enheter foran)

**Kamerahøyde-kalibrering:**
- Klikk på gulv i 3D for å kalibrere kamerahøyde
- Lagres i localStorage per byggeplass

**Etasjeklipp:**
- OBC `Clipper.createFromNormalAndCoplanarPoint()` klipper modellen horisontalt
- Viser kun valgt etasje i 3D-vieweren

**Koordinatbro** (`@sitedoc/shared/utils/koordinatBro.ts`):
- `gpsTil3D(gps, ifcOrigin, system, hoyde)` — GPS → Three.js
- `tredjeTilGps(punkt3d, ifcOrigin, system)` — Three.js → GPS
- `wgs84TilUtm/wgs84TilNtm` — WGS84 → UTM/NTM projeksjon
- `tegningTil3D` / `treDTilTegning` — direkte similarity-transform (matematisk korrekt begge veier)
- `treDDeltaTilTegning` — lineærdel for inkrementell tracking og retningsberegning

**Georeferanse:**
- Georeferanse-redigering skjer KUN i Lokasjoner-siden (`/dashbord/oppsett/lokasjoner`)
- Tegning-3d viser kun status: "Georeferert" (grønt) eller "Georeferér i Lokasjoner"
- Støtter 3+ punkter: affin transformasjon med `ekstraPunkter`-array, viser kalibreringsfeil i meter

**Tilgangskontroll:**
- Georeferanse og kalibrering kun tilgjengelig for felt-admin (`manage_field`/`drawing_manage`)

## Brukergrupper (oppsett)

Brukergrupper under Oppsett → Brukere. Opprettet via «+ Ny gruppe».
Modulikoner med tooltip (sjekklister, oppgaver, tegninger, 3D).

**Rettigheter per gruppe:**
- Moduler: sjekklister, oppgaver, tegninger, 3D (default alle på)
- Byggeplassfilter: velg spesifikke byggeplasser (null = alle)
- Gruppeadmin: `isAdmin` på `ProjectGroupMember` — badge + toggle i brukergrupper-UI (`settGruppeAdmin` mutation)
- Slett: kun feltarbeid-admin

**Dokumentflyt:**
- Opprett/send og Mottaker: bruker eller gruppe (ikke entreprise)
- Dokumentflyt kobles til entreprise via `forvalgtEntrepriseId` på bestiller-medlemmet
- Entrepriser fjernet fra sidebar — kun i Oppsett

**Entreprise fargevelger:**
- 20 forhåndsdefinerte farger i opprettelsesveiviseren

## Mer-meny

⋮-knapp: Prosjektinnstillinger (admin), Skriv ut, Eksporter (TODO).
