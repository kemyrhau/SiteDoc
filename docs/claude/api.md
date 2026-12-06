# API — tRPC-routere og prosedyrer

Alle routere i `apps/api/src/routes/`:

| Router | Prosedyrer |
|--------|-----------|
| `prosjekt` | hentMine (utelater prosjekter eid av firma der brukeren er deaktivert, L3), hentAlle (filtrert på medlemskap), hentMedId, opprett (auto-admin, auto-tilknytt firma), opprettTestprosjekt (m/standardgrupper+moduler). **F13c 1A (2026-11-23):** oppretteren blir prosjektadmin bare når hen er aktivt ansatt i prosjektets firma (`skalOppretterBliMedlem`, `services/oppretterMedlemskap.ts`). Oppretter sitedoc_admin for et annet firma, lages ingen `ProjectMember` og ingen Byggherre-kobling — gjelder `opprett`, `opprettTestprosjekt` og `admin.opprettProsjekt`; tilgangen etterpå går via sitedoc_admin-bypassen i `verifiserAdmin`/`verifiserProsjektmedlem`. Seeden (`prosjektSeed.ts`) lager grupper, moduler+maler, fire eksempel-faggrupper (Byggherre, Elektro, VVS, Ventilasjon — F13c-2: Bygg fjernet, «prosjektet må bygge egne faggrupper») og ingen faggruppeflyter. **HMS-flyten (F13c-2 F1)** lages med `seedHmsModulOmradet` (`services/hmsFlyt.ts`, samme som `modul.aktiver`): melder-leddet er et null-ledd (kontaktlisten), behandler-leddet er HMS-gruppa, ingen faggruppe-ledd, alle HMS-maler koblet. Tester: `routes/f13c-prosjekt-faggruppe.test.ts`, `services/prosjektSeed.test.ts`, oppdater |
| `faggruppe` | hentForProsjekt, hentMedId, opprett, oppdater, kopier, settAnsvarlig, slett. **`slett` (F13c B, 2026-11-23)** avviser med `PRECONDITION_FAILED` når faggruppen har sjekklister/oppgaver, aktive koblinger, eier en flyt eller står som aktivt ledd i en flyt; meldingen navngir flytene. Leddene er `onDelete: Cascade`, så uten vakten ble de revet ut av andres flyter i stillhet. Tester: `routes/f13c-prosjekt-faggruppe.test.ts`. **Tilgang (F13c E, Kenneth 6A, 2026-11-23):** `opprett`, `oppdater`, `kopier`, `settAnsvarlig` og `slett` krever `verifiserAdmin` (prosjektadmin; sitedoc_admin og firma-admin som før); lesing krever medlemskap. `memberIds` må være aktive `ProjectMember` i målprosjektet, og ansvarlig (`ansvarligId`/`userId`) må være aktivt medlem av faggruppens prosjekt — ellers `BAD_REQUEST`. `kopier` fra et annet prosjekt krever medlemstilgang til kildeprosjektet. Tester: `routes/f13c-faggruppe-admin.test.ts`. _Note: montert også som `entreprise`-alias (bakoverkompat for mobil) — samme `faggruppeRouter`. «entreprise» er forbudt i ny kode._ |
| `sjekkliste` | hentForProsjekt (m/statusfilter + buildingId-filter, inkluderer `omrade { navn }` — metadata B-1; hver rad får additivt `statushendelser`, `utfylling`, `signatur` via `berikMedMetadata` — metadata M-pakke), hentMedId (m/changeLog), opprett, oppdater (metadata + entrepriser, kun draft), oppdaterData (m/automatisk endringslogg; 🟡 sletter vedlegg som forsvinner — [§ Sletting av bilde](#sletting-av-bilde-i-sjekkliste-og-oppgave)), endreStatus, slett (kun draft, blokkeres ved tilknyttede oppgaver) |
| `oppgave` | hentForProsjekt (m/statusfilter, inkluderer `omrade { navn }` — metadata B-1; additivt `statushendelser`, `utfylling`, `signatur` — metadata M-pakke), hentForTegning (markører per tegning), hentMedId (m/template.objects+kommentarer), hentForSjekkliste, hentKommentarer, leggTilKommentar, opprett (m/tegningsposisjon, templateId påkrevd, valgfri `byggeplassId` — avvises om den ikke hører til prosjektet; tegningens byggeplass vinner), oppdater (m/entrepriser, kun draft; ny `drawingId` nullstiller posisjon og regner byggeplass på nytt fra tegningen, `drawingId: null` beholder byggeplassen), oppdaterData (🟡 sletter vedlegg som forsvinner, som sjekkliste), endreStatus, slett (kun draft) |
| `mal` | hentForProsjekt, hentMedId, opprett, oppdaterMal, slettMal, leggTilObjekt, oppdaterObjekt, oppdaterRekkefølge, sjekkObjektBruk, slettObjekt |
| `byggeplass` | hentForFirma (R4: member-lesbar firma-byggeplass-liste for reisetid-matrise-cache, firma-scopet via `project.primaryOrganizationId`), hentForProsjekt (m/valgfri type-filter; drawings-select har `revision`, `status`, `issuedAt`, `originalFileUrl` for B-5), hentMedId, opprett (m/type), oppdater, beregnGeofence, settGeofence, publiser, hentSletteSammendrag, slett. _Note: montert også som `bygning`-alias (bakoverkompat) — samme `byggeplassRouter`._ |
| `tegning` | hentForProsjekt (m/filtre; hver rad får additivt `kildeformat` = `utledKildeformat(originalFileUrl, fileType)` — metadata B-5), hentForBygning, hentMedId, opprett (m/asynkron DWG-konvertering + layout-splitting, IFC-metadatautvinning), oppdater, lastOppRevisjon, hentRevisjoner, tilknyttBygning, settGeoReferanse, fjernGeoReferanse, hentKonverteringsStatus, provKonverteringIgjen (m/layout-splitting), rekonverteringStatus (prosjekt-aggregat, 2a-mønster, ingen migrering), oppdaterAlleTegninger (admin-batch, maks 2 samtidig), slett |
| `punktsky` | hentForProsjekt (m/buildingId-filter), hentMedId, opprett (m/asynkron konvertering via CloudCompare+PotreeConverter), hentKonverteringsStatus, slett |
| `dokumentflyt` | hentForProsjekt, opprett, oppdater, oppdaterRoller, slett, leggTilMedlem, leggTilAnsatteIRolle, forhandsvisFjerning, fjernMedlem. **Myk fjerning (L1, 2026-11-05):** `fjernMedlem` setter `periodeSlutt` (raden står, Activity `flytmedlem_avsluttet`), flytter ballen på åpne dokumenter til `nyHovedansvarligPmId` eller leddets første gjenværende (kun når den fjernede var hovedansvarlig eller har åpne dokumenter; `null` = leddet står tomt) og avgrenses til prosjektet. `forhandsvisFjerning` gir antall åpne + gjenværende. `oppdaterRoller` sperrer bare når et ledd som forsvinner har åpne dokumenter. `leggTilMedlem` gjenåpner avsluttet rad. Tjenester: `services/flytFjerning.ts`; lesestier filtrerer `aktivtMedlemWhere` (`tilgangskontroll.ts`). **L2a:** `settHovedansvarlig`, `settGruppeHovedansvarlig` og `settKanRedigere` gir NOT_FOUND på en avsluttet rad eller en rad i et annet prosjekt (`hentAktivtFlytmedlem`; M1-tester i `dokumentflyt-myk-fjerning.test.ts`); `leggTilMedlem` krever aktivt prosjektmedlem (L2b); tilgangsportene følger aktivt medlemskap ([arkitektur.md § Tilgangskontroll](arkitektur.md)). Tester: `dokumentflyt-myk-fjerning.test.ts`, `dokumentflyt-flytvern.test.ts` |
| `arbeidsforlop` | _(bakoverkompatibilitet for mobil)_ hentForProsjekt, hentForEnterprise, opprett, oppdater, slett, leggTilStegMedlem, fjernStegMedlem |
| `mappe` | hentForProsjekt (m/tilgangsoppføringer + kontrakt-info), hentDokumenter, opprett, oppdater, slett, hentTilgang, settTilgang, settKontrakt (koble/fjern kontrakt fra mappe), lastOppDokument (m/auto prosessering) |
| `medlem` | hentForProsjekt, hentMineEntrepriser, leggTil (m/invitasjon), fjern (F13c 2A: siste aktive prosjektadmin avvises med `PRECONDITION_FAILED`), oppdater (navn/e-post/telefon/rolle), oppdaterRolle, sokBrukere. **Myk medlemsfjerning (L2b, 2026-11-05):** `fjern` sletter ikke — `avsluttProsjektmedlem` (`services/prosjektmedlemskap.ts`) setter `periodeSlutt` på prosjektmedlemmet og dets aktive faggruppe- og gruppekoblinger, avslutter flytmedlemskapene etter B7 (`avsluttFlytmedlemskapForPerson` i `services/flytFjerning.ts`: ballen går til første gjenværende i leddet, ellers ligger den på leddet) og skriver Activity `prosjektmedlem_avsluttet`. **M3 (2026-11-05):** åpne dokumenter som fortsatt har ballen hos personen etter B7 (uten flyt, eller på et faggruppe-ledd uten personpeker) går tilbake til innsender (`bestillerUserId`) i samme transaksjon (`flyttMottakerTilInnsender`); er innsender personen selv eller ikke lenger aktivt medlem, blir mottaker `null`. Payloaden bærer `mottaker: {tilInnsender, utenMottaker}`. `fjernFraFaggruppe` er også myk (Activity `faggruppekobling_avsluttet`). `registrer`, `leggTilEksisterende` og `sikreProsjektmedlemmer` (`services/ansatt.ts`) gjenåpner den samme raden (`gjenapneEllerOpprettProsjektmedlem`); faggruppe-upserts nullstiller `periodeSlutt`. `hentForProsjekt` gir bare aktive medlemmer; `inkluderTidligere: true` tar med avsluttede (B6). `hentProsjektFirmaer`/`hentLedigeFirmaBrukere` regner bare aktive som «allerede medlem». Tester: `medlem-myk-fjerning.test.ts`. **L3:** `endreFirma` skiller feilregistrering (`ansatt_firma_rettet`, ingen avslutning) fra firmabytte (gjenåpner Y om deaktivert, avslutter X etter L3-vilkårene, Activity `ansatt_deaktivert` med `aarsak: "firmabytte"`) |
| `gruppe` | hentMineTillatelser, hentMinTilgang, hentForProsjekt, opprettStandardgrupper, opprett, oppdater, slett, leggTilMedlem (m/invitasjon), fjernMedlem, oppdaterEntrepriser, oppdaterDomener. **L2b:** `fjernMedlem` og `fjernSegSelv` setter `periodeSlutt` og skriver Activity `gruppemedlem_avsluttet`; `meldMegInn` gjenåpner prosjekt- og gruppemedlemskapet på samme rader. `settGruppeAdmin` virker bare på aktive rader i prosjektet. **Ordre (9) 2026-11-05:** `hentHmsAnsvarlige` gir bare aktive ansatte (`status: "aktiv"`) og bærer `organizationId`, `organisasjonNavn` og `kanFjerne` (sitedoc_admin eller aktiv `firma_admin` i firmaet som ga rollen); dedup på `userId`, raden med `kanFjerne` vinner |
| `invitasjon` | hentForProsjekt, validerToken, aksepter, sendPaNytt, trekkTilbake |
| `vaer` | hentVaerdata (Open-Meteo proxy: latitude, longitude, dato → temperatur, værkode, vind) |
| `modul` | hentForProsjekt, aktiver (oppretter maler+objekter automatisk; hms-avvik kjører `seedHmsModulOmradet` i `services/hmsFlyt.ts`, delt med prosjektSeed), deaktiver (soft-deactivate), hent/oppdaterOversettelsesInnstillinger, sammenlignOversettelse, reOversettDokument. aktiver/deaktiver/oppdaterOversettelsesInnstillinger og motorbytte i reOversettDokument krever `verifiserAdmin` (sikkerhet.md § 8i) |
| `organisasjon` | hentMin, hentForProsjekt (firma via OrganizationProject), hentMedId, hentProsjekter, hentBrukere, oppdater (m/organizationId for sitedoc_admin), leggTilProsjekt, fjernProsjekt. **L3 (2026-11-05):** `settAnsattStatus` avslutter (deaktiver) eller gjenåpner (reaktiver) personens prosjekt-, flyt-, faggruppe- og gruppemedlemskap i firmaets prosjekter i samme transaksjon (`services/ansattDeaktivering.ts`, vilkår og payload: [arkitektur.md § Tilgang følger aktivt medlemskap](arkitektur.md)). `forhandsvisDeaktivering({organizationId, userId})` (krever at personen er ansatt i firmaet, samme sjekk som `settAnsattStatus` — FORBIDDEN ellers, 7b) → berørte prosjekter, flytledd, ledd der personen er alene, og prosjekter som hoppes over med grunn, og `antallTilInnsender` (M3: dokumenter hos personen utenom en personflyt, som går til innsender), og `antallHmsSaker` (ordre (11): HMS-sakene HMS-sweepen flytter — de er utelatt fra `antallTilInnsender`). **Ordre (11), A (2026-11-05):** deaktiveringen kaller `flyttHmsSakerVedDeaktivering` (`services/hmsAnsvarlig.ts`) i samme transaksjon, FØR `avsluttMedlemskapForPerson`: samme utvalg som ved rollefjerning (åpne HMS-saker der personen har ballen som behandler, i prosjekter firmaet eier), `recipientUserId: null`, `recipientGroupId` urørt, én `DocumentTransfer` per sak (kommentar `HMS_ANSATT_DEAKTIVERT_KOMMENTAR` = nb-teksten `hms.historikk.ansattDeaktivert`) og Activity `hms_ansvarlig_deaktivert` per prosjekt. Prosjektmedlemskap som avsluttes i samme deaktivering gir ikke beholdt ball (`avsluttesProjectMemberIder`). **Atferdsendring:** før gikk slike saker via M3 til melderen uten historikk; nå blir de hos HMS-gruppa med historikklinje. Reaktivering gir ikke pekeren tilbake. Ikke-HMS-saker (mal med annet domene) er utenfor HMS-utvalget og går M3-veien (`template.domain = "hms"`, test i `services/ansattDeaktivering.test.ts`). **Ordre (12) E:** feiler `forhandsvisDeaktivering`, er «Deaktiver» sperret i `DeaktiverModal` (`firma/ansatte/_components/DeaktiverModal.tsx`) — feilmeldingen står og modalen kan lukkes. Medlemstall (M2) teller bare aktive medlemmer. **POST 2026-11-14 (8):** `hentReiseForutsetninger` (firma-admin, `verifiserFirmaAdmin`) gir det reise-regelsettet trenger: antall aktive oppmøtesteder, byggeplasser i firmaets aktive prosjekter uten punkt/radius, og par oppmøtested → byggeplass uten avstand eller uten kjørbar rute — alle spørringer filtrert på `organizationId` (vakt `organisasjon-reiseForutsetninger.test.ts`). `hentSetting.reiseLonnsartMatchAntall` teller kun aktive ordinære arter via `reiseLonnsartKandidater` 🟡 B118 leveranse 2 (`feat/attestering-trinn`): `oppdaterSetting` tar `attesteringTrinn: "ett"|"to"`; lagring av «ett» setter «Klar for lønn»-dager `accepted` etter regelen for ett trinn (`fullforKlareDagerEttTrinn`) og logger byttet (`bytt_attesteringtrinn`); ny `tellKlarForLonn({ organizationId })` (firma-admin) → `{ antall }`. |
| `mobilAuth` | byttToken (public, OAuth→sesjon), verifiser (m/tokenrotasjon), loggUt (sletter sesjon) |
| `bilde` | hentForProsjekt (alle bilder via sjekklister + oppgaver, m/tilgangsfilter, inkl. parent+tegningsdata), opprettForSjekkliste |
| `admin` | erAdmin, hentAlleProsjekter (m/sjekkliste-/oppgavetellere; `members` bare aktive, `aktivtMedlemWhere`, 7b), hentAlleOrganisasjoner, opprettOrganisasjon, oppdaterOrganisasjon, settBrukerOrganisasjon, tilknyttProsjekt, fjernProsjektTilknytning, opprettProsjekt, hentProsjektStatistikk, slettProsjekt, slettUtlopteProsjekter, hentAlleBrukere, seedManglendeFirmakatalog, importerKatalog, sweepE2EFirmaer (E2E-firma-søppel-sweep — **env-guardet mot `sitedoc_test`**, sitedoc_admin, sletter `E2E%` eldre enn 24t uten prosjekter; kalles av E2E global-setup) |
| `mengde` | hentDokumenter (m/mappetilgangsfilter, docType != null, inkl. harPeriode+periodId), hentPerioder, hentSpecPoster (m/periodId→FtdNotaPost ELLER dokumentId→FtdSpecPost, sammenligningPoster), hentAvviksanalyse, lagreNotat, importerTilPeriode (mutation→nota-import service), registrerDokument (m/kontraktId, notaType, notaNr), oppdaterDokument (inline type/nota/kontrakt), reprosesser, fjernFraOkonomi (nullstiller type, beholder i mapper), slettPeriode, hentNotaRapport (deduplisert per notaNr, header-verdier), hentDokumentasjonForPost (side→postnr fra FtdDocumentPage, scopet til kontraktens mapper) |
| `ftdSok` | sokDokumenter (tsvector m/norsk stemming; hele ord først, prefiks `term:*` bare ved 0 helordstreff, `services/sok-tsquery.ts`; deretter ILIKE fallback; også Ctrl K-kilden, mappetilgangsfilter, valgfritt `dokumentIder`/`ekskluderMappeIder`), hentDokumentChunks (krever `projectId` + medlemskap + mappetilgang, sikkerhet.md § 8d), nsKoder, nsChunks (krever `projectId` + medlemskap, § 8d-2), nsStandardSok (søk i NS 3420-standarddokumenter), nsKoderMedDok (batch-sjekk hvilke NS-koder har split-dokumentasjon) |
| `bruker` | hentSpraak (brukerens valgte språk), oppdaterSpraak (lagre språkvalg i DB) |
| `kontrakt` | hentForProsjekt (m/building, _count), opprett (navn, type 8405/8406/8407, byggherre, entreprenor, buildingId), oppdater (alle felter inkl. bygning), slett (fjerner kobling fra entrepriser og dokumenter, m/bekreftelsesmodal) |
| `hms` | hentDokumenter (avvik/sja/ruh på tvers av maler, m/statusfilter + byggeplassId-filter + synlighetsfilter), hentFirmaOversikt (firma-bred HMS-aggregering på tvers av prosjekter, krever `harFirmaHmsTilgang`), firmaBehandleAvvik (firma-HMS statusendring/kommentar på Task) |
| `bibliotek` | hentStandarder (BibliotekStandard m/maler), hentProsjektValg (aktiverte bibliotekmaler per prosjekt), importerMal (kopier bibliotekmal til prosjekt), fjernValg. _Sjekklistebibliotek/kontrollplan-maler — se kontrollplan.md_ |
| `omrade` | hentForProsjekt (m/valgfri type-filter, inkl. byggeplass+tegning), hentForByggeplass, hentForTegning, opprett, oppdater, slett |
| `kontrollplan` | hentForByggeplass, opprettEllerHent, opprettPunkter, oppdaterPunkt, slettPunkt, opprettMilepel, oppdaterMilepel, slettMilepel, oppdaterStatus, skyvOmrade, kopierPunkter, skyvKaskade, hentKaskadeBerort, hentHistorikk, hentSluttrapportData, hentStatusForProsjekt. **F13c-2 (Kenneth 2026-11-23):** alle mutasjoner som endrer planen krever `verifiserAdmin`; `koblePunkt` og «Start» (`sjekkliste.opprett` med `kontrollplanPunktId`) krever bare medlemskap — [kontrollplan.md § Tilgang](kontrollplan.md) |
| `maskin` | Nestet (`maskin/index.ts`): `equipment` (list, antallPerKategori, hentMuligeAnsvarlige, hentMedId, opprett, oppdater, settStatus, hentFraVegvesenForhandsvisning, opprettMedVegvesen, oppdaterFraVegvesen), `vegvesenKo` (hentStatus), `ansvarlig` (list, tilfoy, fjern), `import` (importerForhandsvisning, importerBekreft). _Firmamodul, `db-maskin` — se maskin.md_ |
| `avdeling` | hentAlle, opprett, oppdater, slett (firmaadmin-scope, krever organizationId) |
| `oppmotested` | hentAlle, hentForFirma, hentMatriseForFirma (R4: member-lesbar reisetid-matrise for mobil-cache), geokod (adressesøk → treffliste `AdresseTreff[]` via `sokAdresser` — Kartverket/Geonorge, samme som `bygning.geokod`, firma-admin; TILLEGG 2026-11-15 (13) L2 del C, `oppmotested.ts:166`. Før: Nominatim `geokodAdresse`, ett treff), beregnMatrise (R3: on-demand full firma-backfill av reisetid-matrise, firma-admin), opprett, oppdater, slett (firma-isolert oppmøtested-katalog + reisetid-matrise) |
| `kompetansetype` | hentAlle, opprett, oppdater, slett (firmaets kompetansetype-katalog) |
| `kompetanse` | hentMatrise (AnsattKompetanse-matrise), hentForBruker, opprett, oppdater, slett, importerForhandsvisning, importerBekreft (CSV/Excel-import) |
| `timer` | Nestet (`timer/index.ts`): `onboarding` (status, aktiverNivaa1/Nivaa2/TomKatalog), `lonnsart` (list, opprett, oppdater, settStandard, deaktiver), `dagtypeNorm` (🟡 H1a, `feat/h1a-norm-pr-dagtype`: `hent`/`lagre` firmaets avkryssede lørdag og søndag (raden = arbeidsdag; tallet leses ikke av normen, web sender eksisterende tall eller firmaets dagsnorm — 🟡 `fix/helg-tekst`) — bare firmaadministrator via `autoriserAdminForFirma`; `lagre` med `null` sletter raden, tall 0,25–24 med to desimaler upserter, i én transaksjon; `apps/api/src/routes/timer/dagtypeNorm.ts`), `aktivitet` (list, opprett, oppdater, deaktiver), `tillegg` (list, opprett, oppdater, deaktiver), `dagsseddel` (list (🟡 w15g: `korrigertAv` pr. dag — `{navn, flere}` eller null, bare for eieren, tre spørringer uansett antall dager), hentMedId (🟡 w15g: `korrigeringer` pr. radtype og rad-id — felt, før/etter, navn og tidspunkt — bare for eieren; `services/timer/kortLeser.ts` `hentKorrigeringer` — [timer.md § «Korrigert av»](timer.md)), opprett, oppdater, tilfoy/oppdater/lagreJobbTid (🟡 L3a, `feat/web-timer-l3-jobbskjema`: jobbskjemaets Fra–Til/pause/lønnsart for én jobb i én transaksjon, serveren regner overtidslinja med `regnJobbTid`; endret tid med hele jobben over normen setter firmaets overtidsart på linje 1 (gate 129 V1), og svaret har `linje1LonnsartId`; bare prosjektkort-firma — [timer.md § Jobbskjemaet](timer.md)), flyttJobbEco (🟡 L3b, `feat/web-timer-l3b-underprosjekt`: arbeideren velger underprosjekt for hele jobben — `sheetId`, `kortId`, `externalCostObjectId | null`; tilgang som `lagreJobbTid`, `validerEcoForFlytt` (aktivt og åpent, samme prosjekt og firma), så samme kjerne som attestantens `flyttTimerRadEco` `helJobb` (`flyttHeleJobben`); bare prosjektkort-firma — [timer.md § Jobbskjemaet](timer.md)), fjernTimerRad (🟡 w12: regner kort-id på nytt, så reisen følger jobbene; 🟡 w3a A7: `oppdaterTimerRad` som bytter underprosjekt eller byggeplass tar med koblede, ikke-attesterte maskiner og varer; varesynken kjøres ved hvert lagre, og feiler den, gir svaret `vareIkkeFlyttet: true` — [timer.md § Kortet pr. jobb på PC](timer.md)), tilfoy/oppdater/fjernTilleggRad (🟡 `fix/mobil-prosjektkort-funn`: `fjernTilleggRad` sletter tilleggets vedlegg i samme transaksjon), send (🟡 L2, `feat/web-timer-l2-ikke-ferdig`: `BAD_REQUEST` når firmaet bruker prosjektkort-modus og en jobb mangler beskrivelse, `jobberSomManglerBeskrivelse` (🟡 R33-B: pr. kombinasjon prosjekt + byggeplass + underprosjekt — et kort som arver den førende teksten sperrer ikke) — [timer.md § «Ikke ferdig»](timer.md); 🟡 `feat/beskrivelse-vare-timerad`: dagskort-modus sperrer også, `timer.feil.manglerBeskrivelseSend` via `dagskortRaderSomManglerBeskrivelse`; en timerad med vare slettes i dagskort-firma bare når klienten bekrefter (`fjernTimerRad` `slettVarer` sletter varen med raden), ellers `timer.feil.timeradHarVare` (`krevIngenVarePaaTimerad`) — [timer.md § «Beskrivelse og vare i dagskort-modus»](timer.md)), slett, ~~hentTilAttestering~~ (🟡 fjernet i w10b, plan web-timeføring § 4.10 DK7: prosjektlederen bruker `hentTilAttesteringFirma` med sitt omfang, og kravene under bæres der — testene i `prosjektliste-isolasjon.test.ts` er skrevet om. Før w10b: 🟡 ordre d2b-2, R13: gir også `project` pr. rad, `utlegg`, `prosjekt`, `dagsnorm`, `tilleggHarKrav`, `redigerTillatt` og `manglerMaskinforerbevis` — bare lesing, eksisterende felt uendret. Rader på andre prosjekter får `project: null` når brukeren mangler tilgang til det prosjektet (`verifiserProsjektmedlem`, `prosjekterMedTilgang` i `routes/timer/dagsseddel.ts`); `redigerTillatt` og maskinførerbeviset regnes pr. sedelens firma som i `hentForAttestering`. Test: `routes/timer/prosjektliste-isolasjon.test.ts`), ~~kanAttestere~~ (fjernet i w10b, § 4.10 DK8), hentTilAttesteringFirma (🟡 w10b, plan web-timeføring § 4.6: tilgang via `attesteringsOmfang(bruker, firma)` i `routes/timer/dagsseddel.ts` — `alle` for firma-admin/sitedoc_admin med uendret svar, ellers prosjektene der brukeren er aktivt medlem med admin eller «kan attestere» og aktiv ansatt i firmaet, likt `attesteringsFirmaer` pr. prosjekt; tom liste = FORBIDDEN. Prosjektlederen får firmaets sedler med rad på sine prosjekter, uten sedler med bare fravær, med navneskjul (`navnSynlighet`) og `kortId` + `project` på utlegg for alle omfang (S2 A, Kenneth, plan § 8.12: utlegget står i jobbens kort også for firma-admin; ellers samme svar som før). Nye felt pr. sedel: `mineProsjektIder` (null = alle) og `tidsrundingMinutter`. Test: `routes/w10b-attestering-omfang.integration.test.ts`. 🟡 R33-R (`feat/r33-til-retting`): `status` tar også `"returned"` (fanen «Til retting»), ren lesing med samme firma- og prosjektisolering — test `routes/r33r-til-retting.integration.test.ts`), kanAttestereFirma (🟡 w10b: `kanAttestere` betyr fortsatt firma-admin — telefonen leser bare den; nye felt `omfang` (`alle` | `prosjekter` | `ingen`) og `prosjektIder`), slettetOgKorrigert (🟡 SL2, `feat/web-timer-sl2-slettet-korrigert`: slettede og korrigerte linjer pr. dag og ansatt, bare lesing — `egne: true` gir bare egne sedler, ellers attesteringens omfang (`krevAttesteringsOmfang`) og navneskjul (`navnSynlighet`); høyst 93 dager; leser `services/timer/slettetKorrigert.ts` — [timer.md § SL2](timer.md); test `sl2-slettet-korrigert.integration.test.ts`), mineAttesteringsFirmaer (🟡 w10b: firmaene brukeren er ansatt i og kan attestere i, med `omfang` og `harTimerModul` — meny, søk og firmavalg på `/dashbord/attestering`), hentForAttestering (🟡 ordre d2a: de tre attesteringsleserne gir også varer, stednavn, maskinens enhet og «mangler timerad», rettede felter og `ukeAvvikRadIder` — [timer.md § Attesteringens grunnlag](timer.md)); 🟡 ordre d2b-3: `hentForAttestering` og listene (fra w10b: `hentTilAttesteringFirma` med prosjektleder-omfang) sender navn på prosjekt, underprosjekt og byggeplass bare der brukeren har tilgang til radens prosjekt eller er firma-admin i sedelens firma (`navnSynlighet`), ellers `project: null` og navnefeltene `null` — id-ene står; utleggene i alle tre leserne har `vedlegg` (server-signert URL) bare på rader brukeren kan attestere (`utleggVedleggForAttestant`, samme rett som `attesteringsFirmaer`); `hentForAttestering` gir også `dagsnorm` (`hentEffektivArbeidstid`) og `tilleggHarKrav`. Test: `routes/timer/attestering-navn-vedlegg.test.ts`), flyttTimerRadEco (🟡 w5: `helJobb` flytter hele jobben; 🟡 w12: `helJobb` på en reiserad avvises med `reiseErIkkeJobb`, enkeltflytt av reisen plasserer den på nytt — [timer.md § Reisen i jobbens kort](timer.md)), delJobb (🟡 w5: del opp ved klokkeslett, `forhandsvis`), flyttLinjeTilKort (🟡 D2b, `feat/del-opp-d2ab`: flytter én maskin-, tillegg-, utlegg-, reise- eller varelinje til et annet kort på samme sedel og prosjekt — `sheetId`, `radType`, `radId`, `tilKortId`, valgfri `mengde` for vare; krav som `delJobb`, målkortets linjer må vente, utlegg bare når alle linjene i kortet venter; maskinen kobles med `velgTimeradForMaskin` og DO15 håndheves; vare deles i én varelager-transaksjon — [timer.md § Del opp med paret og flytting (D2a + D2b)](timer.md)), angreDelJobb (🟡 D2h, `fix/del-opp-r1-d2h`: angrer «Del opp» — kort B legges tilbake i kort A fra historikken; `sheetId`, `kortId` (kort B); krav som `delJobb`; avvises når en linje i A eller B er attestert, de delte radene er rettet eller B har linjer fra et tredje kort; logg `angre_del_jobb`; svarer `{ kortIdA }`; `hentTilAttesteringFirma`/`hentForAttestering` sender `angreDelOppKort` pr. sedel; `flyttLinjeTilKort` avviser også attestert vare i målkortet — [web-timeforing/4-16-del-opp.md § Del H](web-timeforing/4-16-del-opp.md)), attesterRader (🟡 B118, `feat/attestering-pr-dag`: dagsvakt — et utvalg som etterlater kallerens egne ventende linjer på en berørt dag, avvises med `PRECONDITION_FAILED` `timer.feil.attesterHeleDagen`; kroppen er `utforAttesterRader`), attesterDager (🟡 B118: `{ sheetIds }` (1–400); serveren tar på hver dag alle ventende linjer kalleren har rett til (`ventendeMedRett`, samme `krevAttesteringsrettForRader`) og kjører samme vakter som attesterRader; dag uten egne linjer står i `hoppetOver`, bare slike → `timer.feil.ingenLinjerAaAttestere`; web og telefon attesterer bare her — [timer.md § Attestering pr. dag](timer.md); 🟡 B118 leveranse 2 `feat/attestering-trinn`: i et firma med to trinn (`attesteringTrinn`) setter bare lønnsansvarlig dagen `accepted` (`kanSetteDagenAttestert`, også i `attester`), og en «Klar for lønn»-dag uten egne linjer tas av lønnsansvarlig (`attesterKlareDager`, samme vakter); `gjenaapneRader` avviser prosjektleder på `accepted` dag (`timer.feil.gjenaapneEtterTrinn2`); `hentForAttestering` → `lonnsansvarlig`, `hentTilAttesteringFirma` → `klarForLonn`; `rapport` eksporterer i to trinn bare `accepted` dager (`linjeTilLonn`/`sedelUtvalgLonn`) — [timer.md § Rekkefølge for attestering](timer.md)), returnerRader (🟡 R33-L del A: begge krever at dagen er `sent`; `gjenaapneRader` `sent`/`accepted` — `krevDagHosAttestant`, [timer.md](timer.md); 🟡 del B: `returnerRader` godtar bare et utvalg som dekker alle ventende linjer på dagen, ellers `timer.feil.returHeleDagen`), redigerSedelRader, rettRadFelt (🟡 w5/B10: attesteringsrett i stedet for firma-admin når «rediger ved attestering» er på; 🟡 w15f: nytt `projectId` uten `externalCostObjectId` tømmer underprosjektet (F51), med underprosjekt holdes det mot det nye prosjektet, og en reise med koblet maskin eller vare avvises — [timer.md § Prosjektet på en reise](timer.md)), gjenaapneRader (🟡 ordre d2a: retting på stedet som beholder koblingene, én rad om gangen og gjenåpning av enkeltrader — [timer.md § Attesteringens grunnlag](timer.md)), splittRad (🟡 w10a: alle delene arver originalens `beskrivelse`, som `delJobb`; test `kortid-d2a.integration.test.ts` «w10a (A9)»), attester, returner (🟡 R33-L del B: den ene returveien — hele dagen, også attesterte linjer åpnes; rett på minst én ventende linje holder), hentEndringerSiden (🟡 `feat/m2-m1-status-regler`, ikke merget: `attestertStatus` og `korrigertAv` pr. timer-, tillegg- og maskinlinje; 🟡 `fix/mobil-synk-status`: `utenProsjekt` pr. timerlinje — uten feltet lagret telefonen en rad uten prosjekt som prosjektrad, vakt `m2-m1-synk-regler.test.ts`), syncBatch (🟡 `feat/m2-m1-status-regler`, ikke merget: PC-reglene for telefonen — statustabell, aldersgrense, sending uten arbeid/beskrivelse, fravær over normen avvises (erstatter F9=A), returnerte linjer til «venter» ved ny sending; avvist svar har `serverStatus` (🟡 `fix/mobil-synk-status`: også når sendingen avvises fordi en rad mangler prosjekt, så telefonen går tilbake til kladd), ok-svar `serverData.hoppetOverRader`; ny linje på et kort med attestert linje skrives ikke og meldes der (`nyeLinjerPaaStengtKort`, B118); 🟡 `fix/mobil-prosjektkort-funn` funn 5: payload-erstatningen beholder `arbeidReiseRetning` på rader som overlever (`arbeidReiseRetningVedSync`, leser lagret verdi før `deleteMany`), test `funn5-arbeidreise-synk.test.ts`; gravsteinen for tillegg sletter vedleggene (`sheetTilleggVedlegg`, svak FK) først, så de ikke blir foreldreløse (vakt `retur-vedlegg-ryddes.test.ts`; integrasjon `tillegg-uten-prosjekt.integration.test.ts` «RETUR 2 V2» — tillegg og vedlegg borte, tillegg på annen sedel beholder sitt) — [mobil-timeforing-plan.md § 3.3](mobil-timeforing-plan.md)), maskin-undergruppe tilfoy/oppdater/fjern (🟡 w3a S4 C: `maskin.tilfoy` med kort-id lagres med timeradens sted, uten kort-id med vinduets; 🟡 ordre d2c-1: `maskin.tilfoy`/`maskin.oppdater` tar `sheetTimerId` og håndhever R24; `fjernTimerRad` tar `slettMaskiner`; `oppdaterTimerRad` avviser reise og 0 timer på rad med maskin som krever den; 🟡 w15f: valgfri `projectId`, bare for en reise (etter skrivingen), med firma-, medlems-, byggeplass- og underprosjektsjekk mot det nye prosjektet — [timer.md § Sperren ved føring på PC](timer.md)), hentDagstotal; byggeplass-grense mot radens prosjekt i alle skriveveier (🟡 også underprosjekt på tillegg/utlegg, og `flyttTimerRadEco` med `radType: "tillegg"` — `feat/timer-tillegg-utlegg-kort`, [timer.md § Tillegg og utlegg på prosjektkortet](timer.md)), `tilfoyTimerRad` tar valgfrie reise-sporfelt, validert med synkens `byggReiseFelterForSynk` (🟡 `feat/reise-kort-l2`, [timer.md § Reise-kort og overføring](timer.md)); `syncBatch` vasker til `null` i stedet for å avvise — [timer.md § Byggeplass per rad](timer.md)); `forsonDagskort` relinker maskinlinjer som hang på et forslag, og hver rad i svaret har `relinketFra: string[]`; `syncBatch`s konfliktsvar har `serverData.skrevet?: boolean` (`false` = ingenting fra pushen skrevet) (🟡 `fix/timer-forsoning-ab`, [timer.md § Telefontest A/B](timer.md)), apenAnnetStedReise (🟡 runde 4, `fix/timer-r4`: lesing — siste «Annet sted»-utreise uten hjemreise, 31 dager, sedeleierens egne sedler i sedelens firma; bare forslag i reisevinduet, [vedtak-timer-web.md § Reisevinduet](vedtak-timer-web.md) pkt 31), tilfoyDeltReise/finnReiseDel/fjernDeltReise (🟡 O19, `feat/web-timer-o19-midnatt`: reise over midnatt som to rader på sedel D og D±1 i én transaksjon, paret med `reiseRegel.midnatt`; nabosedel sendt/attestert/annet firma → ingenting skrives — [timer.md § Reise over midnatt (O19)](timer.md)), `rapport` (firmaPeriodeRapport, hentFirmaProsjekterMedTimer, hentFirmaAnsatteMedTimer). _Firmamodul, `db-timer` — se timer.md_ |
| `eksternKostObjekt` | list (ExternalCostObject = «Underprosjekt» i UI; firma-isolert via `krevBrukersOrg`, ikke prosjekt-isolert — lese-only for timer-velgere) |
| `vareKategori` | list, opprett, oppdater, slett (vareforbruk-modulens kategorikatalog) |
| `vare` | list, hentMedId, opprett, oppdater, deaktiver (vareforbruk-modulens varekatalog) |
| `vareforbruk` | list, hentMedId, opprett, oppdater, slett (vareforbruk-registrering, m/byggeplass + eksternt kostobjekt; linje på dagsseddel følger sedelens eier/status — [sikkerhet.md § 8m](sikkerhet.md); `opprett` avviser eierens nye vare på et kort med attestert linje, `krevNyLinjeKortAapen` + `nyVareKortId`, M1 RETUR 3); 🟡 `feat/beskrivelse-vare-timerad`: `opprett` avviser vare på en dag uten timerad i dagskort-firma, `oppdater` tar `sheetTimerId` (bare sette). _Firmamodul, `db-varelager` — se steg-4b-plan.md_ |
| `vareImport` | importerForhandsvisning, importerBekreft (vare-/kategori-import) |
| `firmaIntegrasjon` | list, lagre, slett (firma-integrasjonskonfigurasjon; API-nøkler returneres ALDRI — kun `harNøkkel`. Rotfil `routes/firma-integrasjon.ts`) |
| `firma` | Nestet (`firma/index.ts`): `kalender` (hentForAar, importerNorskStandard, opprett, oppdater, slett, hentForMobil — firma-arbeidskalender/helligdager) |
| `psi` | hentForProsjekt, hentMedObjekter, opprett, bumpVersjon, byttMal, deaktiver, reaktiver, oppdaterGjesteBeskjed, oppdaterSpraak, oversettInnhold, hentSignaturer, hentMinStatus, startGjennomforing, oppdaterProgresjon, guestStart (public), guestOppdaterProgresjon (public), hentForProsjektPublic (public), kopier. _Prosjektspesifikk sikkerhetsinstruks — multi-byggeplass, quiz, signatur, gjeste-QR_ |
| `aiSok` | sok (hybrid vektor+leksikalsk+re-ranking), blokkSok, genererEmbeddings, stoppEmbeddings, embeddingStatus, hentReferanseDokumenter, hentInnstillinger, oppdaterInnstillinger. _Se ai-sok.md_ |

**Dokumentflyt:**
- **Mapper** → opplasting → FtdDocument → auto scanning/chunking → søkbart (dokumentsøk-modul)
- **Økonomi** → manuell import (velg fra mapper) → sett docType + nota-type/nr + velg kontrakt → spec-poster
- **Fjern fra økonomi** → nullstiller docType/nota-info, dokumentet beholdes i mapper

**Kontrakt-modell (FtdKontrakt):**
- Overliggende gruppering for økonomi: Byggherre → Entreprenør per kontrakt
- Felter: navn, kontraktType (NS 8405/8406/8407), byggherre, entreprenor, buildingId (valgfri bygningsvelger), hmsSamordningsgruppe
- Entrepriser kan kobles til kontrakt (valgfri kontraktId på Enterprise)
- Dokumenter kobles til kontrakt via kontraktId på FtdDocument
- Kontrakt-dropdown i økonomi-toppen som primærfilter
- Redigeringsmodal med alle felter (navn, type, byggherre, entreprenør, bygning) + sletteknapp med bekreftelse

**FTD-prosessering** (Fastify `POST /prosesser/:documentId`):
- tRPC kjører i Next.js, prosessering i API-serveren (ren Node)
- **OCR-fallback:** Skannede PDFer (pdf-parse gir <50 ord) → pdftoppm (300 DPI, batches à 20 sider) + tesseract CLI (norsk) → OCR-tekst erstatter sideData → chunking/tsvector/POST-regex fungerer automatisk
- PDF (anbudsgrunnlag): `ekstraherBudsjettPosterFraPdf()` — pdfjs-dist `getTextContent()` med x/y-posisjoner, grupperer linjer etter y, sammensetter med mellomrom. Hierarkisk postnr-parsing, sub-postnr fra prislinjer (.1 Tid time...), postnr-tail merging (0 BUSKER → 00.03.03.10), seksjonsoverskrifter lagres som poster, full beskrivelsetekst samles mellom poster
- PDF (A-nota/Sluttnota): `ekstraherNotaPosterFraPdf()` — pdfjs-dist posisjonsbasert, parser 11 siste desimaltall per linje, portet fra Python a_nota.py. Mengde-validering via sum/pris-sjekk, importNotat-felt for avvik
- PDF-hjelpefunksjon: `ekstraherPdfMedPosisjoner()` — bruker pdfjs-dist `getTextContent()` med x/y-posisjoner for presis linjerekonstruksjon. Målrettet postnr-tail merge (x<90 kolonnebevisst). Postnr-regex: maks 2 siffer per segment (`\d{1,2}`)
- pdfjs på Node 20 (prod `node:20-bookworm-slim`): prodkoden importerer KUN `pdfjs-dist/legacy/build/pdf.mjs` (`ftd-prosessering.ts`, `blokk-prosessering.ts`); legacy-builden installerer `Promise.withResolvers` via core-js ved import, så Node 20 (som mangler den) fungerer. Vakt: `pdfjs-node20.test.ts`. Testisolasjon (rettet 2026-11-06): Node-20-simuleringen sletter `withResolvers` midlertidig og må IKKE skrive tilbake `undefined` i `finally` — på ekte Node 20 slettet det polyfillen for resten av fila (pdfjs-dist er ekstern og re-evalueres ikke av `vi.resetModules`), og «gjentatt bruk» feilet kun i CI. Prod var aldri rammet: ingen prodkode sletter polyfillen
- Sideattribusjon: `prosesserDokument` henter sider via `ekstraherPdfSider(buffer)` (pdfjs, én tekst pr. side), ikke `.split("\f")` på pdf-parse-tekst. RED-vakten i `pdf-sideattribusjon.test.ts` er en kildevakt mot form-feed-splitt (2026-11-06); den gamle vakten kjørte pdf-parse@1.1.1 (pdf.js 1.10, ubrukt i prod) og kastet «Invalid PDF structure» på Node 20
- Excel: exceljs (xlsx) + SheetJS fallback (xls) → chunks (richText/formel-håndtering) + spec-poster. `cellDesimalRaw()` håndterer richText-celler fra Proadm Excel. Excel A-nota: dato→postnr via numFmt-deteksjon, kolonne-deteksjon med enhetspris som skillelinje mellom mengde/verdi-seksjoner
- GAB/GA1: `prosesserGab()` — ISY Beskrivelse binærfil-parser (.gab/.ga1), ekstraherer postnr/NS-kode/beskrivelse/enhet/enhetspris fra binærformat (enhetspris: IEEE 754 double LE ved offset +31 fra NS-kode-slutt), tekst-segmenter mellom poster, RTF-opprenskning
- XML: fast-xml-parser → NS3459 poster
- **PDF-splitting:** `apps/api/src/services/pdf-splitting.ts` — splitter målebrev per NS-kode (pdf-lib). NS-kode-ekstraksjon fra OCR-tekst (linje 1-10) + POST-regex fallback. Arv fra forrige side. Append-modus: nye sider legges til eksisterende post-PDF. Kilde-sporbarhet via `splitSources` JSON på FtdDocument [{filnavn, dokumentId, kildeSider, startSide}]. Auto-splitting ved opplasting til mappe med kontraktId
- Service: `apps/api/src/services/ftd-prosessering.ts`

**Modulavhengighet:** Økonomi (`okonomi`) krever Dokumentsøk (`dokumentsok`). Auto-aktiveres. Deaktivering blokkeres.

**Dokumentsøk:** Tilgjengelig for alle prosjekter (ingen modulkrav). Tilgangskontroll via `hentTilgjengeligeMappeIder()`. Firma-admin i prosjektets eierfirma (`primaryOrganizationId`) ser alle mapper ([sikkerhet.md § 8g](sikkerhet.md)). Filteret kommer fra `services/mappe-filter.ts`, der en tom mappeliste gir bare dokumenter uten mappe og aldri 500 ([sikkerhet.md § 8d](sikkerhet.md)). Dedup per dokument (DISTINCT ON document_id). NS 3420-standarddokumentasjon søkbar via `nsStandardSok` (ILIKE i NS 3420-chunks). Gul prikk (●) i økonomi-tabell der split-dokumentasjon finnes (sjekker undermapper "Post {kode}").

## Økonomi — A-nota importlogikk

### Datamodell

- **FtdSpecPost** = master-post per postnr per kontrakt (fra budsjett/anbudsgrunnlag). Felter: postnr, beskrivelse, enhet, mengdeAnbud, enhetspris, sumAnbud, nsKode, etc.
- **FtdNotaPeriod** = én importert A-nota/Sluttnota. Felter: periodeNr, periodeSlutt, type, erSluttnota (boolean), gapFlagg, kildeFilnavn, totaler.
- **FtdNotaPost** = per-post per-periode verdier, koblet til FtdSpecPost. Felter: mengdeDenne/Total/Forrige, verdiDenne/Total/Forrige, prosentFerdig, enhetspris.

Sluttnota: `erSluttnota = true`, `notaNr = null`. Korrigert sluttnota: to dokumenter kan ha flagget, siste importdato vinner.

### Fase 1 — komplett (2026-04-13)

**Duplikat-beskyttelse:**
- Unique constraint `(documentId, postnr)` (partial index, WHERE NOT NULL)
- `lagreSpecPoster()` — in-memory deduplisering + `createMany({ skipDuplicates: true })`
- Concurrency guard — `prosesserDokument()` avviser parallelle kjøringer via `updateMany`
- Atomisk sletting i `prosesserDokument`, ikke i kalleren
- PDF header-reset — gjentatte header-linjer hoppes over preventivt

**Økonomi-visning (Oversikt-tabell):**
- Kolonnerekkefølge Proadm-format: Postnr | Beskrivelse | Mengder (Anbudet, Enh, Tot.forrige, Denne, Totalt) | Enhetspris | Verdi (Anbudet, Tot.forrige, Denne, Totalt, %)
- Gruppe-header med fargestrek (blå=Mengder, grønn=Verdi)
- Globalt søkefelt (postnr + beskrivelse)
- Per-kolonne filter (▽): tekst=søk, tall=>/</ min-maks, enhet=verdiliste
- Sortering per kolonne (klikk header)
- +-knapp for vis/skjul kolonnegrupper
- Seksjonsoverskrifter: kursiv/grå, "—" i verdi-kolonner, ekskludert fra totalrad
- "Tot. tom. forrige" hentes fra forrige notas verdiTotal per postnr via server-join
- Sluttnota finner høyeste A-nota som forrige (via notaType-sjekk)

**Parser-fikser:**
- Excel: enhetspris-deteksjon bruker første forekomst (merged cells-fix)
- Alle Excel-dokumenter reprosessert og verifisert mot kontrolltall

**Importlogikk (FtdNotaPeriod / FtdNotaPost):**
- FtdNotaPeriod migrert: kontraktId, documentId (obligatoriske), erSluttnota, gapFlagg, unique [kontraktId, periodeNr]
- FtdSpecPost: ikkeIBudsjett boolean for poster som kun finnes i nota
- `importerNotaTilPeriode()` — hovedfunksjon med batch createMany, scenario-bestemmelse, akkumuleringskontroll
- `bestemScenario()` — scenario 1/2/3 + retroaktiv med påfølgendeNr-varsling
- `kontrollerAkkumulering()` — ±2 øre toleranse for mengde/verdi, ±2 kr for enhetspris
- `mengde.importerTilPeriode` mutation — kobler service til frontend
- Alle notas importert og verifisert: A-nota 25–29 + Sluttnota, 0 avvik, alle matcher kontrolltabell
- Service: `apps/api/src/services/nota-import.ts`

**Datakilde-valg (harPeriode):**
- `hentDokumenter` returnerer `harPeriode` og `periodId` per dokument
- `hentSpecPoster` med `periodId` → ny gren som leser verdier direkte fra FtdNotaPost (ingen beregning)
- `hentSpecPoster` med `dokumentId` → gammel gren via FtdSpecPost med forrige-nota lookup
- Frontend sender `periodId` for importerte notas, `dokumentId` for eldre
- Nota-dropdown viser "✓" etter nummeret for notas med FtdNotaPeriod

**Sekvensielt import-dialog (3 faser):**
- Fase 1: Filvalg — drag-drop eller fra-mappe, flere filer, klikk "Importer N filer"
- Fase 2: Per-fil konfigurasjon — auto-deteksjon (gjettDokType, gjettNotaNr, gjettDato), kontrakt arvet, korrigerbar
- Fase 3: Oppsummering — status per fil (importert/hoppet/duplikat/feil), avvikstall
- Duplikat-sjekk: advarsel med valg "Hopp over" (standard) eller "Reimporter"
- Gap-advarsel inline: viser manglende notas, blokkerer ikke import
- Hjelpefunksjoner med 20 enhetstester (`__tests__/import-hjelpere.test.ts`)

### Importscenarioer (implementert)

**Scenario 1 — Første A-nota:** Alle verdier importeres som-er. Ingen akkumuleringskontroll.

**Scenario 2 — Påfølgende A-nota:** Match via postnr mot forrige FtdNotaPost. Akkumuleringsberegning per post. Toleranse ±2 øre mengde/verdi, ±2 kr enhetspris. Avviksrapport.

**Scenario 3 — Gap i rekkefølge:** Returnerer `kreverGapGodkjenning` med manglendeNr[]. Etter godkjenning: importeres som scenario 1 med gapFlagg.

**Retroaktiv import:** Returnerer `påfølgendeNr[]` — frontend viser informasjonsmelding. Ingen automatisk revalidering i fase 1.

**Innestående / oppsummering (ferdig):**
- Oppsummeringslinje under tabellen i Proadm-format: utført, innestående, netto, mva, sum inkl. mva
- Verdier leses direkte fra FtdDocument-felter via eksisterende relasjon — ingen duplisering, ingen ekstra API-kall
- NULL vises som "—", negativ innestaaendeDenne vises med minus
- Vises kun når utfortTotalt != null
- A-nota 18 og 24 importert — alle 8 perioder komplett (18, 24, 25, 26, 27, 28, 29, Sluttnota)

**Drag-and-drop kolonneorder (ferdig):**
- Native HTML drag events på kolonne-headers med GripVertical-ikon
- localStorage-persistering med nøkkel `ftd-kolonne-orden-{userId}`
- SSR-safe med try-catch, nye kolonner legges til på slutten
- Synlige kolonner persisteres sammen med rekkefølge

**Mva (ferdig — header-nivå):**
- Parseren leser mva fra PDF/Excel header-seksjon og lagrer på FtdDocument
- Vises i NotaOppsummering (+ Mva: / = Sum inkl. mva:)
- Per-post mva finnes ikke i Proadm-kildedata — FtdNotaPost.mvaDenne/sumDenne er tomme

### Fase 2 — komplett (2026-04-13)

Alle planlagte fase 2-oppgaver er ferdigstilt eller bevisst utsatt.

### Fase 3 — ved behov

1. **Retroaktiv revalidering** — automatisk revalidering fremover når nota importeres midt i kjeden. Løsning beskrevet: oppdater mengdeForrige/verdiForrige på påfølgende FtdNotaPost-rader, kjør kontrollerAkkumulering() på nytt. Implementeres når reelt behov oppstår.
2. **Mva per post** — krever parser-utvidelse og skjemaendring. Proadm-kildedata har kun mva i header, ikke per rad. Egen oppgave.
3. **Avviksanalyse-fane** — rapport over enhetsprisendringer og akkumuleringsavvik på tvers av perioder.

## Dokumentmetadata i listene (metadata M-pakke B-2/B-3/B-4, 2026-11-04)

`sjekkliste.hentForProsjekt` og `oppgave.hentForProsjekt` beriker hver rad via `berikMedMetadata`
(`apps/api/src/services/dokumentMetadata.ts`) — alternativ U + L i spec-metadata-filter.md, **ingen migrering**.
Fast antall ekstra spørringer pr. liste (ikke N+1): `documentTransfer` (avgrenset til lista og
`toStatus ∈ sent/received/approved/closed`), `*ChangeLog.groupBy([dokId, userId])` kun for maler med
`enableChangeLog`, ett `user`-oppslag for navn, og — kun når lista har SJA (`signature_list`) — `signaturRunde` +
aktive `dokumentDeltaker`. Reduksjonene er rene funksjoner i `@sitedoc/shared` `utils/dokumentMetadata.ts`:

- `statushendelser` `{ sendt, godkjent, lukket }` (hver `{ av: {id, navn}, ved } | null`): sendt = eldste `draft → sent|received`; godkjent/lukket = nyeste overgang dit.
  **Gjenåpning:** godkjent vises bare når `terminal` er godkjent eller lukket, lukket bare når `terminal` er lukket.
- `utfylling` `{ sist, alle }`; `null` når endringsloggen er av i malen (UI viser «—» + forklaring).
- `signatur` `{ felt, sja } | null` (`beregnDokumentSignatur`, kildene holdes adskilt — Kenneth 04.11):
  `felt` `{ kreves, signert, komplett } | null` = synlige, ikke-betingede malfelt `signature` på toppnivå
  (repeater-felt og betinget skjulte felt kreves ikke); `sja` `number | null` = signert + bekreftet i siste SJA-runde
  (telleregelen i `signaturliste.ts`, krevd-ny teller ikke), uten «av N» og 0 uten runde. `null` = verken signaturfelt
  eller signaturliste.

Låst i `apps/api/src/routes/hentForProsjekt-metadata.test.ts` og `packages/shared/src/utils/dokumentMetadata.test.ts`.

## Auth-nivåer

`publicProcedure` (åpen) og `protectedProcedure` (krever autentisert userId i context). Context bygges i `context.ts` som verifiserer Auth.js-sesjonstokens. De fleste routere bruker `protectedProcedure` med tilleggs-sjekker fra `tilgangskontroll.ts`.

**Autorisasjonssjekker per router:**
Alle routere som opererer på prosjektdata har `verifiserProsjektmedlem`-sjekk. For prosedyrer som ikke tar `projectId` direkte (f.eks. `mal.hentMedId` med template-ID), slås prosjekt-ID opp fra entiteten først. Spesifikke sjekker:
- `sjekkliste`, `oppgave`: `verifiserDokumentTilgang` (entreprise + domain)
- `invitasjon.sendPaNytt/trekkTilbake`: `verifiserAdmin`
- `prosjekt.oppdater`: `verifiserAdmin`
- `endreStatus`: bruker `ctx.userId` som `senderId` (ikke bruker-input)
- `medlem.sokBrukere`: krever `projectId` + prosjektmedlemskap
- `medlem.*`-mutasjoner (M6, 2026-11-05): id-er fra klienten er bundet til `projectId` i input — `hentMedlemIProsjekt` og `verifiserIderIProsjekt` (`services/prosjektmedlemskap.ts`) gir NOT_FOUND for medlem, faggruppe, gruppe eller flyt fra et annet prosjekt. Gjelder `oppdater`, `oppdaterRolle`, `settFirmaansvarlig`, `settKanAttestere`, `leggTilFaggruppe`, `fjernFraFaggruppe`, `registrer`, `leggTilEksisterende`, `leggTilEksisterendeMange` (`fjern` og `endreFirma` var bundet fra før; i `registrer` gjelder det faggruppene — flyt og gruppe hadde allerede eget vern med BAD_REQUEST «Ukjent dokumentflyt/brukergruppe»). Tester: `medlem-myk-fjerning.test.ts`
- `sjekkliste`/`oppgave` personmottaker (7a, 2026-11-05): `endreStatus` (videresending, rutet mottaker som Besvar tilbake til bestiller, e-postmottaker ved terminal status) og `flytt` sender `recipientUserId` gjennom `sikreAktivMottaker` (`services/prosjektmedlemskap.ts`). Er personen ikke aktivt prosjektmedlem, avvises ikke kallet (mobilens offline-kø kan bære en gammel medlemsliste) — M3-regelen gjelder: innsender (`bestillerUserId`) tar ballen, ellers blir mottaker `null`. Historikken (`DocumentTransfer.comment`) får linjen fra `omdirigeringsNotat`, og e-posten går til den nye mottakeren, aldri til eks-medlemmet. Ved terminal status lagres ingen mottaker, så der byttes bare e-postmottakeren. Tester: `mottaker-aktiv-sikring.test.ts`
- `sjekkliste`/`oppgave` `flytt` prosjektgrense (ordre 8, 2026-11-05): dokumentet (oppgave via `hentProjectId`, sjekkliste via `template.projectId`) og den nye `Dokumentflyt` må høre til `input.projectId`, ellers NOT_FOUND — sjekket før rettighetssjekk, statussjekk og skriving. Deling på tvers av firmaer (f.eks. RUH fra et innleid firma) er en egen fremtidig mekanisme, ikke flytting mellom prosjekter. Øvrige mutasjoner i sjekkliste/oppgave/hms som tar dokument-id utleder prosjektet fra dokumentet selv. Tester: `flytt-prosjektgrense-hms-mottaker.test.ts`
- HMS-løpet (dom 30 M1, 2026-11-05): `hmsBesvar`, `hmsGjenapne` (sjekkliste og oppgave) og `hmsReturner` (oppgave) sender rutet mottaker gjennom `sikreHmsMottakere` (`services/prosjektmedlemskap.ts`) — M3-regelen som i 7a: innsender tar ballen, ellers `null`; aldri BAD_REQUEST, og omdirigeringen logges i historikken. `sendHmsVarsel` går til melderen bare når melderen er aktivt prosjektmedlem, også i `hmsLukk` (der lagres ingen mottaker og skrives ikke notat). En avsluttet melder kan fortsatt lese egen melding (L2a/B4), men kan ikke handle på den, så ballen gis aldri til vedkommende. Tester: `flytt-prosjektgrense-hms-mottaker.test.ts`
- `mengde.oppdaterDokument`: `verifiserProsjektmedlem` + kontraktisolering (kontraktId må tilhøre samme prosjekt)
- `admin.*integrasjon*`: `verifiserSiteDocAdmin` (kun superadmin, aldri company_admin). API-nøkler returneres aldri — kun `harNøkkel: boolean`
- `company_admin`-fallback i `verifiserProsjektmedlem`/`verifiserAdmin`: sjekker `OrganizationProject`-kobling, hindrer kryssorg-tilgang
- `gruppe.hentMineTillatelser` → `hentBrukerTillatelser`: speiler `verifiserAdmin`-mønsteret (fix `c22a345d` 2026-05-28). Returnerer alle `PERMISSIONS` for `sitedoc_admin`, prosjekt-admin, og `firma_admin` i prosjektets eierfirma (`primaryOrganizationId`, [sikkerhet.md § 8g](sikkerhet.md)) — **uavhengig av om ProjectMember-rad finnes**. Tidligere asymmetri: firma-admin med `ProjectMember.role = "member"` i eget prosjekt fikk kun gruppe-permissions, mens `verifiserAdmin` ga full tilgang. Treffer 8+ UI-callsites som leser `tillatelser?.includes("manage_field")` (oppsett-sidebar, maler, tegninger, `OpprettOppgaveModal`)
- `prosjekt.erFirmaAdmin({ projectId })` (runde 26 funn 3, 🟡 branch `fix/runde26-funn`): ren lesespørring, returnerer `erFirmaAdminForProsjekt` — samme predikat som firma-admin-bypasset i `verifiserAdmin` (prosjektets eierfirma, aldri et annet firmas prosjekt). Endrer ingen tilgang; web bruker den så «Prosjektinnstillinger» i prosjektets ⋮-meny ikke sperres for en firmaadmin serveren allerede slipper inn. Test: `prosjekt-firmaadmin-innstillinger.integration.test.ts` (inkl. annet firma → false/FORBIDDEN).
- `eksternKostObjekt.list`: bruker `krevBrukersOrg(ctx.userId)` og filtrerer på `organizationId` — **firma-isolert, ikke prosjekt-isolert**. Designvalg: ECO er firma-bredt synlig på tvers av firmaets prosjekter (Proadm-import lager dem firma-globalt). Bruker som sender `projectId` for et prosjekt de ikke er medlem av (men er i samme firma) får fortsatt resultatet. Bevisst — ikke en manglende sjekk

## Modulsperre for modulskjulte prosjektsider (`krevProsjektModul`, 01.12)

🟡 Branch `fix/modulsjekk-prosjektsider`, ikke merget. Kenneth 01.12: «Sider som bare skal finnes når en modul er på, skal selv sjekke modulen, ikke bare menyen. Dette er et hull, ikke en funksjonsendring.» `krevProsjektModul(projectId, slug)` (`services/modul/krevProsjektModul.ts`) leser `effektivTilstand` (prosjektfamilien: `ProjectModule.status = "aktiv"`) og kaster `PRECONDITION_FAILED`, som vareforbruk. Den kalles etter medlemskaps-/adminsjekken, så ikke-medlemmer får fortsatt `FORBIDDEN`.

- **`okonomi`:** alle 13 prosedyrer i `mengde`, og `kontrakt.opprett/oppdater/slett`.
- **`kontrollplan`:** alle 22 andre prosedyrer i `kontrollplan`.
- **`psi`:** `psi.hentSignaturer`, og alle fem `mannskap`-prosedyrene (`krevPsiModul` gikk fra `FORBIDDEN` til `PRECONDITION_FAILED`; målt: ingen kaller på web eller mobil leser koden).
- **Unntatt (delte kallere, meldt som oppfølgere):**
  - `kontrakt.hentForProsjekt` (mappeoppsettet `oppsett/produksjon/box`).
  - `kontrollplan.hentForTegning` (tegningssida) og `hentStatusForProsjekt` (modul-oppsettet).
  - `kontrollplan.hentForByggeplass` og `andreByggeplasserMedPunkter`: mobilens kontrollplan-skjerm, som hjem-skjermen viser uten modulsjekk.
  - `psi.hentForProsjekt` og PSI-oppsettets mutasjoner (`oppsett/produksjon/psi`, `MalBygger`).
  - `hms.hentDokumenter`: mobilsøket kaller den; gamle apper oppdateres ikke straks.

Tester: `routes/modulsjekk-prosjektsider.integration.test.ts` (ekte Postgres: modulen av/på/arkivert, ikke-medlem, unntakene) og `routes/modulsjekk-dekning.test.ts` (VAKTTEST: hver prosedyre utenom unntakene kaller sperra).

## Firma-HMS-tilgang (Trinn 1–3 av firma-HMS-dashboard, 2026-05-29)

Tre tRPC-prosedyrer + én helper etablerer rolle-modellen `firmaRoller += "hms_ansvarlig"` på `OrganizationMember`. Ingen schema-endring — utvidelse av eksisterende array-felt.

**Helper (`apps/api/src/trpc/tilgangskontroll.ts`):**
- `harFirmaHmsTilgang(userId, organizationId): Promise<boolean>` — returnerer `true` for `sitedoc_admin` eller bruker med `"hms_ansvarlig"` i `firmaRoller` på orgId. **`firma_admin` arver IKKE HMS-tilgang** (Kenneth-vedtak 2026-09-10, `tilgangskontroll.ts:401`): en firmaadmin som skal se HMS-flyten må settes eksplisitt som `hms_ansvarlig`. **Deaktivert ansatt (`OrganizationMember.status === "deaktivert"`) → `false`**, selv om rollen står igjen i `firmaRoller` (Kenneth 2026-11-05, ordre (9)) — slår gjennom i `erHmsAdmin` (firma-grenen), `hms.hentFirmaOversikt` og `harHmsTilgang`. Tester: `trpc/tilgangskontroll.test.ts`. Eksportert; brukes av server-prosedyrer + klient-gating.

**tRPC-prosedyrer (`apps/api/src/routes/organisasjon.ts`):**
- `settFirmaHmsAnsvarlig({ userId, organizationId, harTilgang })` — speil av `settFirmaAdmin`. Skriver til `OrganizationMember.firmaRoller` via spread/filter. Krever firma-admin via `verifiserFirmaAdmin`. Sitedoc-admin-vern bevart. **Ordre 2026-11-05 (9), A:** fjerning kjører i én `$transaction` med `flyttHmsSakerVedRollefjerning` (`services/hmsAnsvarlig.ts`): åpne HMS-saker der personen har ballen som behandler (Ledd 2, eller ikke egen melding) i firmaets prosjekter får `recipientUserId: null` — ballen blir liggende på leddet og HMS-gruppa (`recipientGroupId` urørt). Prosjekter der personen fortsatt er prosjekt-admin eller aktivt medlem av en HMS-gruppe (de to første grenene i `erHmsAdmin`) er unntatt. Hver flyttet sak får en `DocumentTransfer` (samme status, kommentar `HMS_ROLLE_FJERNET_KOMMENTAR` = nb-teksten `hms.historikk.rolleFjernet` — API-et har ingen server-i18n, så nb lagres, ordre (11)), og hvert berørt prosjekt får Activity `hms_ansvarlig_fjernet` (`targetType: "hms_ansvarlig"`, payload `{ organizationId, sjekklister, oppgaver }`).
- `forhandsvisFjernHmsAnsvarlig({ userId, organizationId })` (ordre 2026-11-05 (9)) → `{ antallApne }`: åpne HMS-saker (sjekkliste + oppgave, `APENT_DOKUMENT_WHERE`) med ballen hos personen i prosjekter der firmaet er `primaryOrganizationId` (`tellHmsSakerHosPerson`, `services/hmsAnsvarlig.ts` — samme utvalg som sweepen i `settFirmaHmsAnsvarlig`, så tallet er det som flyttes). Krever firma-admin og at personen er ansatt i firmaet — FORBIDDEN ellers. Brukes av fjern-modalen på HMS-flytkortet. Tester: `hms-behandler-fjerning.test.ts`.
- `harHmsTilgang({ organizationId }): boolean` — klient-side gating-query. Tynn wrapper rundt `harFirmaHmsTilgang`. Brukes i `firma/layout.tsx` for å skjule HMS-sidebar-lenke + i `firma/hms/page.tsx` for å vise «ingen tilgang»-tilstand.

**Ny prosedyre (`apps/api/src/routes/hms.ts`):**
- `hms.hentFirmaOversikt({ organizationId, prosjektIds?, byggeplassIds?, status?, subdomain? })` — aggregerer HMS-dokumenter på tvers av alle prosjekter i firmaet. Auth: `harFirmaHmsTilgang` → 403 FORBIDDEN ellers. **Bypass av `byggHmsSynlighetsFilter` og `byggTilgangsFilter`** — firma-rollen er auth-grunnlaget; firma-HMS ser alt inkl. private dokumenter. Returnerer `{ prosjekter, dokumenter: { avvik, sja, ruh }, statistikk: { apneAvvikPerProsjekt, sjaFrekvensPerMaaned, ruhRatePerMaaned, saksbehandlingstidMedianDager } }`. Asymmetri Task vs Checklist for byggeplass-filter (Task via `drawing.byggeplassId`, Checklist direkte).

**Synlighetsfilter-utvidelse (`byggHmsSynlighetsFilter`):**
Eksisterende filter (admin → null; HMS-gruppe-medlem → null; ellers privat-policy) utvidet med firma-HMS-bypass mellom HMS-gruppe-sjekk og fallback. Hvis prosjektet har `primaryOrganizationId` og brukeren har `harFirmaHmsTilgang` på den org-en, returneres `null` (full synlighet). Påvirker også prosjekt-nivå-HMS-siden.

**Byggeplass-filter på `hms.hentDokumenter` (HMS-byggeplass-filter, 2026-05-29):**
`hentDokumenter` utvidet med `byggeplassId: z.string().uuid().optional()`. Asymmetri-mønster:
- Task (HMS-avvik): `byggeplassFilterViaTegning` (`apps/api/src/services/byggeplassFilter.ts`) — fire ledd siden ORDRE 28 (2026-11-06): egen `byggeplassId` = valgt · egen null + tegning på valgt · egen null + prosjekt-tegning · egen null + uten tegning. Egen verdi styrer når den finnes. HMS-avvik/RUH opprettes via `oppgave.opprett` og får samme `byggeplassId`-vakt. `TASK_SELECT` bærer skalar `byggeplassId` + `byggeplass { id, name }` for visning.
- Checklist (SJA, RUH): `OR: [{ byggeplassId }, { byggeplassId: null }]` — Checklist har feltet direkte.
- Prosjekt-brede dokumenter (`null`) inkluderes alltid — de er relevante for arbeid på alle byggeplasser.
- Eksisterende Task-`OR` (bestillerFaggruppe vs null) konvertert til `AND: [...]`-struktur for å kombinere med byggeplass-`OR` uten Prisma-OR-konflikt.

**Byggeplassen følger tegningen (ORDRE 2026-11-15 (21), 🟡 `fix/byggeplass-folger-tegning`, ikke merget):** `sjekkliste.opprett` og `sjekkliste.oppdater` velger byggeplass med `velgTaskByggeplass` (`apps/api/src/services/taskByggeplass.ts`), som `oppgave` allerede gjør: har dokumentet (eller input) en tegning med byggeplass, vinner tegningens byggeplass, og en `byggeplassId` som strider mot den lagres ikke. Prosjekt-tegning (uten byggeplass) eller ingen tegning → ønsket (`byggeplassId` i input) → nåværende. `oppdater` nullstiller `positionX`/`positionY` bare når `drawingId` byttes (eller fjernes) uten ny posisjon i samme kall; byggeplassbytte via tegning beholder tegning og punkt. Kontrollplan-speilingen bruker de faktisk lagrede verdiene. Test: `apps/api/src/routes/sjekkliste-byggeplass-folger-tegning.test.ts` (7 tester; 4 røde mot develop).

**Filterfelt på `hms.hentDokumenter` (filter-hms, 2026-11-03):** additiv select for mobilens HMS-filterark —
Task: `subject`, `priority`, `drawing.name` (ved siden av `drawing.byggeplassId`), `utforerFaggruppe.name`;
Checklist: `subject`, `drawing.name`, `utforerFaggruppe.name`. Ingen ny prosedyre, tilgangssjekk eller skjemaendring.
Låst av `apps/api/src/routes/hms-hentdokumenter-filterfelt.test.ts`.

**Audit-spor:** `hentFirmaOversikt` logger til `console.log` for hver oppslag. Activity-tabell-integrasjon krever schema-beslutning om null-projectId-policy og er ikke prioritert ennå.

## Impersonering audit (`ImpersonationAudit`-tabell, 2026-05-28)

`admin.startImpersonering` og `admin.stoppImpersonering` skriver til den isolerte `ImpersonationAudit`-tabellen (Variant B) — ikke `Activity`-tabellen. Designet holder `Activity` rent og gir spesifikke audit-felter uten å kreve null-projectId-policy.

**Skjema (`packages/db/prisma/schema.prisma`):**
- `adminUserId`, `targetUserId` — FK til `User` med `onDelete: RESTRICT` (audit kan ikke forsvinne ved User-sletting)
- `targetOrganizationId` — for fremtidig firma-filter
- `sessionId` — ren string uten FK (overlever `Session.delete()`)
- `startetVed`, `utloperVed` — tidssone-aware
- `avsluttetVed`, `avsluttetGrunn` — null mens aktiv; grunn er `"manuell"` ved eksplisitt stopp (utløps-markering utledes ved spørring)

**Skrive-prosedyrer:**
- `startImpersonering` — `INSERT` etter `Session.update`, defensiv `.catch` så audit-feil ikke blokkerer impersoneringen
- `stoppImpersonering` — `updateMany` med `WHERE adminUserId, sessionId, avsluttetVed: null` (idempotent — gjør ingenting hvis ingen aktiv rad)

**Lese-prosedyre + UI:** Ikke implementert — venter på tilgangs-oversikt-UX-sesjon. Tabellen er tilgjengelig via direkte SQL for `sitedoc_admin` i mellomtiden.

## Mobil session-token rotasjon (H1)

Mobil `Session.sessionToken` roteres ved aktiv bruk hvis token er eldre enn 7 dager. Implementert som tRPC-middleware (`mobilTokenRotasjon` i `apps/api/src/trpc/trpc.ts`) på `protectedProcedure` etter rate-limit-middleware. Reduserer worst-case eksponering ved token-lekkasje fra 30 dager til 7 dager. Deployet til prod 2026-05-27 (`29bdded8` + web-fix `43460d80`).

**Trigger-vilkår (alle må være sanne):**
- `type === "mutation"` — queries roterer aldri (for hyppig, ville generert mye DB-skriving)
- `ctx.tokenKilde === "bearer"` — kun mobil-sessions; web-cookie eies av Auth.js
- `ctx.sessionToken` er satt
- `session.lastRotatedAt < now - 7 dager`

**Hvordan klient mottar ny token:** Server setter `X-Session-Token`-respons-header via `responseMeta` på `fetchRequestHandler` (`apps/api/src/server.ts`). Mobil-klientens `httpBatchLink` i `apps/mobile/src/lib/trpc.ts` har custom `fetch` som leser headeren og kaller `lagreSessionToken(nyttToken)` (SecureStore på native, localStorage på web). Neste request bruker automatisk den nye tokenet via `headers()`-callback.

**Session-tabell-felter (fra migrasjon `20260527200000_session_rotation_tracking`):**
- `createdAt` — settes ved Session.create, røres aldri etter. Audit-spor for opprinnelig sesjon-alder.
- `lastRotatedAt` — oppdateres ved hver rotasjon. Middleware-terskelen sammenligner mot denne.

Backfill-strategi: eksisterende sessions fikk `created_at = last_rotated_at = expires - INTERVAL '30 days'` — worst-case-antagelse om at de er ~30 dager gamle.

**Race-vern:** Rotasjonen kjører `UPDATE sessions ... WHERE id = session.id AND session_token = oldToken`. Parallelle mutations som begge prøver å rotere får én vinner; tapere ser `count === 0` og ignorerer stille uten å velte handler-responsen.

**Web-flyten urørt:** `apps/web/src/app/api/trpc/[...trpc]/route.ts` setter `tokenKilde: "cookie"` slik at middleware hopper over. Auth.js eier web-cookie-rotasjon.

**Oppstart-rotasjon (`mobilAuth.verifiser`):** Kalles ved app-oppstart. Roterer alltid (uavhengig av 7-dagers terskel), forlenger `expires` med 30 dager, oppdaterer `lastRotatedAt`. Returnerer `nyttToken` i respons-body (egen mekanisme — verifiser-flyten er eldre enn middleware).

## Filopplasting

`/upload`-endepunkt (REST, ikke tRPC) i `apps/api/src/routes/upload.ts`:
- Krever autentisert sesjon (sjekker cookie/Authorization-header)
- Tillatte filtyper: `.pdf`, `.dwg`, `.dxf`, `.ifc`, `.png`, `.jpg`, `.jpeg`
- Maks 100 MB per fil
- UUID-baserte filnavn (forhindrer path traversal)
- Rate limiting: 30 forespørsler/minutt per IP
- Filer serveres med `X-Content-Type-Options: nosniff`

**`tegning.lastOppRevisjon` (2026-10-10):** når gjeldende versjon arkiveres som `DrawingRevision`, kopieres `Drawing.originalFileUrl` med inn i revisjonens `originalFileUrl` — så også tegninger lastet opp før feltet beholder originalen ved neste revisjon (deres `Drawing.originalFileUrl` er alt satt). NULL kun for rene bilder. Revisjonsnedlasting (web) bruker dette som diskriminator (ikke `.svg`-endelse).

**Konverteringsmarkør (FUNKSJONSENDRING m/hjemmel, 2026-10-11):** hver fullført konvertering lagrer `{ kodeversjon, konvertertTid, motor, fallbackFra?, fallbackAarsak? }` under `markor` i `Drawing.konverteringRapport` (`Json?`, **ingen migrering**). BEVISER at en ny konvertering faktisk kjørte, med hvilken kode/motor. Skrives i alle fire veier: DWG/DXF→SVG via `anvendDwgResultat` (delt av `opprett`/`lastOppRevisjon`/`provKonverteringIgjen`, `tegning.ts:296`) og PDF→PNG inline (`startTegningKonvertering`) + batch (`rekonverterPdf`). DWG-fullstendighetsrapporten (RETUR 4) beholdes — markøren spres ved siden (`{ ...rapport, markor }`); PDF (ingen rapport) får `{ markor }`.
- `kodeversjon` = build-sha der koden FAKTISK kjører (`hentKodeversjon()`). 🔴 **Målt:** nettleser-opplasting konverterer in-process i WEB-containeren (`appRouter` i Next-route `apps/web/src/app/api/trpc/[...trpc]/route.ts`), ikke api — så `GIT_SHA || NEXT_PUBLIC_BUILD_SHA` dekker både api- (`Dockerfile.api:48-50`) og web-runtime (`Dockerfile.web:62-63`). **Stille tomhet forbudt:** tom sha i prod/test (`NODE_ENV=production`) → `console.error` + `"ukjent"` (vises som «ukjent versjon»), ALDRI tom streng; kun lokal dev får `"dev"`. Enhetstest `konverteringsmarkor.test.ts` feiler hvis sha kan bli tom.
- `motor` = motoren som **faktisk tegnet** (stram markør 2026-10-11), ikke env-valget `DWG_MOTOR`. `konverterDwg` returnerer den (`dwgKonvertering.ts`): `"ezdxf"` kun når ezdxf-web faktisk lyktes, ellers `"egen"` (libredwg/TS-parser). PDF-motor er `"pdf"` (pdftoppm). **Falt ezdxf tilbake til egen** (venv/render mangler i containeren, eller render.py feilet på fila): `motor: "egen"` + `fallbackFra: "ezdxf"` + `fallbackAarsak` (`"ezdxf ikke konfigurert"` / `"ezdxf-render feilet"`). En markør som sier `"ezdxf"` når egen tegnet er nettopp feilklassen den skal hindre. `dwgMotor()`-env-leseren er fjernet; web-lib `lesKonverteringMarkor` leser `fallbackFra`/`fallbackAarsak`.

**Arbeidstegning leveranse 1 — `TEGNING_MOTOR=dxfviewer` (2026-10-13, 🟡 bak flagg):** `genererDxfViewerArtefakter()` (`dwgKonvertering.ts`) kaller `render.py --forenklet-dxf --register-world` (samme invokasjon, uavhengig av `DWG_MOTOR`) og skriver `Drawing.dxfViewerFileUrl` (forenklet DXF) + `Drawing.registerWorldUrl` (O1-register) — satt SAMMEN (som `mobilFileUrl`) i `anvendDwgResultat`, speilet til `DrawingRevision` ved arkivering. Begge NULL = flagget var av eller konverteringen feilet (web faller tilbake til SVG). O1-typen (`RegisterVerden`/`RegisterVerdenObjekt`) ligger i `@sitedoc/shared` (`tegning/objektmodell.ts`), speiler registeret 1:1 (ingen oversettelse). Se [infrastruktur.md § Arbeidstegning](infrastruktur.md) for env-flagg og [web.md](web.md) for klient-komponenten.

**`tegning.provKonverteringIgjen` idempotent med rømningsvei (reparasjon 2026-10-11 + RETUR 1):** kalt mens `conversionStatus` er `pending`/`converting` OG `updatedAt` er yngre enn **10 min** returnerer den `{ status }` uendret UTEN å starte ny `konverterDwg` — en pågående konvertering skal verken dobles eller avbrytes. **Men** er statusen eldre enn 10 min (prosessen døde midt i; ezdxf-tidsavbruddet er 300 s), regnes den som hengende og en ny konvertering startes — ellers ville raden stått på `converting` for alltid og aldri kunne konverteres igjen (stille felle Kontrollør fant). Starter også ved `failed`/`done`/manglende status. Test `tegning-konverter-idempotent.test.ts` (fersk avvist, > 10 min slipper gjennom). (`rekonverterPdf` filtrerer alt kun på `null`/`failed`.)

**`tegning.rekonverteringStatus` + `tegning.oppdaterAlleTegninger` (2026-10-16, `feat/tegning-rekonverter`):** «Oppdater alle tegninger» rekonverterer alle DWG/DXF-hovedtegninger (`parentDrawingId IS NULL`) i prosjektet fra lagret original med gjeldende motor, på SAMME revisjon — `verifiserAdmin`-gatet. `rekonverteringStatus` er prosjekt-aggregatet (2a-mønster, speiler `mappe.reprosesseringStatus`, **ingen migrering**): `{totalt, pågår, feilet, manglerOriginal, ferdig}` utledet direkte av `Drawing.conversionStatus`/`updatedAt` — en in-memory-teller ville gitt feil svar siden web og api er to separate prosesser. Scope (ingen egen «opprinnelig filtype»-kolonne nødvendig): `originalFileUrl` som ender på `.dwg`/`.dxf` ER direkte reconverterbar; for eldre tegninger uten arkivert original er `file_type IN ('dwg','dxf','svg')` + ikke-null `conversion_status` en entydig heuristikk (PDF→PNG og DWG/DXF→SVG er de eneste to veiene som setter `conversion_status`, og de produserer aldri samme filtype) — delt mellom SQL-filteret og web sin knapp-synlighet via `erTegningDwgDxfOpphav`/`erRekonverterbarOriginal` (`packages/shared/src/tegning/rekonvertering.ts`). Tegninger uten brukbar original telles i `manglerOriginal`, hopper over uten å feile. Selve konverteringen kjøres IKKE av denne mutasjonen (se RETUR 6 under) — den markerer kun `pending`; en arbeider i api (`tegningKonverteringPoll`) henter dem gjennom `tegningRekonverteringKø` (`Semafor(2)`, `apps/api/src/services/semafor.ts` — trukket ut av NorBERT-embeddingkøen for gjenbruk, ikke kopiert). Strandet-grense (`erKonverteringStrandet`, `apps/api/src/services/tegningRekonvertering.ts`) speiler `reprosessering.ts`s mønster: 10 min, med livstegn (`lagTegningLivstegn`) hvert 30 s mens konverteringen faktisk pågår (RETUR 6 — kun `converting` kan være strandet, `pending` aldri).

**RETUR 2→3 (orkestrator/Kenneth 2026-10-16, rotårsak MÅLT, ikke antatt): api-omstart, ikke en hengende konvertering.** Feil 1 fra RETUR 2 («jobb 2 av 9 henger, tom logg, ingen prosess») ble FØRST møtt med en semafor-tidsgrense (`kjorRekonverteringMedKøvakt`, et `Promise.race` mot 10 min) — RETUR 3 **fjernet den igjen**, fordi `docker inspect` viste `sitedoc-test-api` startet `18:08:09Z`, 41 s inn i Kenneths batch (trigget `18:07:28Z`), `restarts=0` (en vanlig `up -d` etter test-deploy). Omstarten tømte `tegningRekonverteringKø`s in-memory-tilstand øyeblikkelig — INGEN prosess (den døde med containeren), INGEN fersk logg, og 7 av 9 rader ble stående i `pending` FOR ALLTID (reprodusert: samme kode/filer uten omstart i veien → alle 9 ferdig på 4 min 41 s, ingen hang). En `setTimeout`-vakt i minnet løser ikke dette — den dør sammen med resten av prosessen ved nøyaktig den hendelsen den skulle dekke, og er en reell oversubscription-risiko for den delte `Semafor`-KLASSEN (samme kode som NorBERT-køen, egne instanser) uten å løse noe her. **Fiksen er at API-en gjenopptar strandede rader ved HVER oppstart:** `gjenopptaStrandedeRekonverteringer` (`tegning.ts`, kalt fra `server.ts` rett etter `embedding recovery`) finner alle DWG/DXF-hovedtegninger i `pending`/`converting` — en NY prosess-generasjon har per definisjon INGEN pågående jobb, så alt som står der er strandet fra forrige generasjon — og kjører dem gjennom samme `tegningRekonverteringKø` (maks 2 samtidig, ingen oversvømmelse). Testet i `tegning-rekonvertering-oppstart.test.ts` (simulerer en strandet `pending`-rad → blir `done`). `kjorRekonvertering` logger fortsatt `[DWG] start rekonvertering <id> (<navn>)` FØR noe annet skjer (RETUR 2, beholdt — en jobb som hang FØR sitt eget første `[DWG]`-loggpunkt var usynlig i root cause-saken).

**RETUR 5 (orkestrator 2026-10-16, MÅLT fra api-loggen): konverteringen virket, statusen ble feil — kappløp, ikke omstart.** `oppdaterAlleTegninger` sin «sett alle til pending»-skriving var ETT blindt bulk-`updateMany` på en liste av id-er, UTEN å sjekke om raden hadde rørt seg siden `findMany`-snapshotet rett over. To overlappende kall mot SAMME prosjekt (et nytt «oppdater alle»-klikk mens et annet kall/`provKonverteringIgjen` alt har fullført en rad til `done`) kunne derfor la det SENERE, blinde skrivet overskrive et `done` en raskere jobb nettopp satte — konverteringen lyktes (synlig i loggen), men raden endte likevel i `pending`. **Fiksen:** betinget opptak PR. RAD, i samme transaksjon — `updateMany({ where: { id, updatedAt }, data: {...} })` for hver kandidat, der `updatedAt` er verdien fra snapshotet. Traff skrivet 0 rader (en annen kjøring har alt tatt/fullført raden), telles den IKKE i `startet` og får INGEN ny jobb. Samme vakt i `provKonverteringIgjen` (enkelt-tegning): treffer den 0, returneres gjeldende status (fersk oppslag) i stedet for å starte en konkurrerende konvertering. Testet i `tegning-oppdater-alle.test.ts` (kappløps-casen, rødt uten vakta) og `tegning-konverter-idempotent.test.ts`. `gjenopptaStrandedeRekonverteringer` (RETUR 3) var IKKE årsaken til RETUR 5s symptom — men funksjonen er selv **fjernet** i RETUR 6 under, erstattet av en periodisk watchdog i stedet for en engangs-oppstartssjekk.

**RETUR 6 (orkestrator 2026-10-16, avgjort — MÅLT i RETUR 4): web kjører tRPC in-process, har ALDRI DWG-motoren. DB som kø, ÉN arbeider i api.** Et nettleser-klikk («Oppdater alle tegninger», «Oppdater visning») kjører `oppdaterAlleTegninger`/`provKonverteringIgjen` IN-PROCESS i `sitedoc-test-web` (Next.js' egen tRPC-rute), IKKE i api — målt direkte: api-loggen viste null `tegning`-forespørsler i hele vinduet rundt Kenneths klikk. Web-containeren har aldri hatt `konverterDwg`/libredwg/ezdxf tilgjengelig, så radene ble markert `pending` og stod der for alltid — tidligere RETUR-er (2–5) la selve kjøringen (`void tegningRekonverteringKø.kjør(...)`) i MUTASJONEN, som derfor stille gjorde ingenting når kallet kom fra web.
**Arkitektur etter RETUR 6:**
1. `provKonverteringIgjen`/`oppdaterAlleTegninger` gjør BARE den atomiske markeringen til `pending` (uendret betinget `updateMany` fra RETUR 5) og returnerer — ALDRI `kjorRekonvertering` direkte, uansett prosess.
2. `tegningKonverteringPoll` (`tegning.ts`, startet KUN fra api sin `server.ts` via `startTegningKonverteringWorker`) poller `pending` hvert 3 s, tar opp maks 2 rader atomisk (`updateMany({ where: { id, conversionStatus: 'pending', updatedAt }, data: { conversionStatus: 'converting' } })` — «bare én vinner» ved samtidig opptak), og kjører `kjorRekonvertering` gjennom samme `tegningRekonverteringKø` (`Semafor(2)`).
3. `tegningKonverteringWatchdog` (samme fil, hvert 60 s) setter en strandet `converting`-rad (ingen livstegn siden `KONVERTERING_STRANDET_MS`=10 min) tilbake til `pending` — neste poll plukker den opp uten eget gjenopprettings-steg. **Erstatter** `gjenopptaStrandedeRekonverteringer` (kun ved oppstart): en `pending`-rad blir nå ALLTID plukket opp uansett alder, så det trengs ingen egen «etter omstart»-sjekk.
4. `kjorRekonvertering` skriver et livstegn (`lagTegningLivstegn`, `tegningRekonvertering.ts`, speiler `reprosessering.ts`) hvert 30 s mens `konverterDwg` kjører — uten dette ville en legitimt treg konvertering (observert 5–10+ min) blitt feilklassifisert som strandet.
5. **Strandet-semantikken endret:** `pending` er ALDRI strandet lenger (arbeideren garanterer at den blir plukket opp, uansett hvor lenge en stor batch (maks 2 samtidig) lar den vente i kø — tidligere var `pending` en kortvarig synkron mellomtilstand der >10 min var et reelt crash-symptom). Kun `converting` sjekkes mot grensen. `erKonverteringStrandet`/`erKonverteringPågår`/`rekonverteringStatus`s SQL er alle oppdatert til dette (`apps/api/src/services/tegningRekonvertering.ts`).
Testet i `tegning-konvertering-arbeider.test.ts` (atomisk opptak/«bare én vinner», strandet→pending→fullført) + oppdaterte `tegning-oppdater-alle.test.ts`/`tegning-konverter-idempotent.test.ts` (mutasjonene starter aldri `konverterDwg` selv lenger).

**RETUR 7 (Kontrollør gate-funn/orkestrator 2026-10-17): opplasting ble dobbel-konvertert av arbeideren fra RETUR 6.** `opprett`/`lastOppRevisjon` satte DWG/DXF-raden til `pending` (uendret) OG kalte `startTegningKonvertering`, som konverterte INLINE i samme prosess (`konverterDwg(...).then(anvendDwgResultat)`) UTEN å sette `converting` først. Arbeideren (`tegningKonverteringPoll`, poll hvert 3 s) ser samme fortsatt-`pending` rad innen ett poll-intervall og tar den opp SAMTIDIG — to konverteringer av samme fil, to sett utdata-filer, foreldreløse filer på disk, to `anvendDwgResultat` som kappes om samme rad. Deterministisk for api-betjent opplasting (mobil); for nettleser-opplasting kolliderer web (inline) mot api (arbeider). **Fiksen («én vei»):** `startTegningKonvertering` gjør nå INGENTING for DWG/DXF — raden står `pending` til arbeideren plukker den opp, akkurat som ved rekonvertering/«prøv igjen». Funksjonen håndterer fortsatt PDF→PNG og IFC-metadata inline (de kolliderer ikke: PDF settes direkte til `converting`, ikke `pending`, og IFC har ingen `conversionStatus`-vei arbeideren leser). Testet i `tegning-opplasting-dobbel-konvertering.test.ts` (verifisert RØD mot gammel kode: `opprett` kalte `konverterDwg` synkront FØR arbeideren også tok raden). **Kjent kostnad, ingen migrering (orkestrator-avgjort, `drawings` er liten):** `tegningKonverteringPoll` (hvert 3 s) og `tegningKonverteringWatchdog` (hvert 60 s) gjør seq scan på `drawings` — ingen `@@index` på `conversion_status` i `packages/db/prisma/schema.prisma`.

**Teststabilitet (`fix/ustabil-api-test`, 2026-10-19):** `@sitedoc/api#test` feilet ~2 av 8 ganger under parallell `turbo run test --force` (3/5 tasks), mens `vitest run` i api alene var grønn. **Målt rotårsak:** `tegning-konvertering-arbeider.test.ts` og `tegning-opplasting-dobbel-konvertering.test.ts` isolerte modul-singletonen `tegningRekonverteringKø` med `vi.resetModules()` + dynamisk `await import("./tegning")` PR. TEST. Instrumentering viste at den re-importen av den store `tegning.ts` tok **5533 ms** under full-suite vite-transform-contention (CPU oversubscribert når alle pakker kjører vitest samtidig) og sprengte 5 s-testgrensen. Når test (a) gikk over tid midt i importen, fullførte dens forlatte kropp importen etterpå og kalte den delte `konverterDwg`-mocken under test (b) → «called once, got 2 times». **Fiks:** modulen importeres nå ÉN gang statisk; singletonens tilstand nullstilles billig i `beforeEach` via `tegningRekonverteringKø.nullstill()` (ny metode på `Semafor`, kun for test-isolasjon) — samme isolasjon uten re-import. I tillegg returnerer `tegningKonverteringPoll` nå de startede jobb-promisene (`Promise<Array<Promise<void>>>`, `tegning.ts:613`) så testene kan avvente dem deterministisk (`await Promise.all(...)`) i stedet for `vi.waitFor` på sanntid; produksjonsveien (`startTegningKonverteringWorker`) ignorerer returen — fortsatt fire-and-forget, uendret atferd.

`/tegning/last-ned-zip`-endepunkt (REST, ikke tRPC) i `apps/api/src/routes/tegningNedlasting.ts` (2026-10-10):
- `GET` pakker tegninger som ZIP og **strømmer** (`archiver` → `reply.raw`, `reply.hijack()`) — aldri inn i nettleseren. `HEAD` kjører SAMME vakter uten kropp (web-preflight) og setter `x-zip-grense: antall|storrelse` ved 413, så UI kan vise en melding før nedlasting. Enkeltfil-nedlasting går IKKE hit (web laster ned originalfila direkte via signert `/uploads/`-URL + `download`-attributt).
- Query: `?serieId=<uuid>` (hel serie) ELLER `?ider=a,b,c` (valgte) — nøyaktig én kilde, ellers 400.
- Auth: cookie-sesjon (samme mønster som `/upload`) → `verifiserProsjektmedlem` (SAMME sjekk som å åpne tegningen). **Prosjektet utledes server-side fra id-ene/serien** — ingen prosjekt-id fra klienten. Spenner id-ene flere prosjekter, eller finnes en id ikke → HELE forespørselen avvises (403). Ren avvisnings-helper `utledProsjektForZip` (enhetstestet).
- **Path traversal:** disksti-oppslaget går gjennom herdet `diskSti` (se under). En avvist sti gir **400 FØR strømmen starter** — aldri en zip der fila stille mangler. Renbygging + grense i testbare helpere (`byggOppforinger`, `vurderZipGrenser`).
- **Grenser:** maks **200 tegninger** og maks **2 GB** samlet (summert via `stat` før strøm) → **413** med `x-zip-grense`. Over → web viser i18n-melding (`tegninger.nedlasting.forMange`/`forStor`).
- Hver oppføring = originalfila (`originalFileUrl ?? fileUrl`), filnavn via `byggTegningNedlastingsnavn` (tegningsnummer\_revX.endelse), kollisjoner → `-2`/`-3` (`unikNedlastingsnavn`, `@sitedoc/shared`). Zip-navn = serienavn / «tegninger». Filer som er registrert i DB men mangler på disk (ENOENT) **føres i `MANGLER.txt`** i zip-en (tegningsnummer + filnavn pr. linje, `byggManglerTekst`) — aldri stille utelatt (stille-tomhet, Kontrollør-gate 2026-10-10); 0 gyldige filer igjen → 404.
- Rate limiting: 30/min per IP (`tegning-zip`).

🔴 **`diskSti` (`services/eksport/felles.ts`) er HERDET mot path traversal (2026-10-10).** `fileUrl` lagres uvalidert ved `tegning.opprett`, så en klient kan plante `/uploads/../../etc/passwd`. `diskSti` stripper query, dekoder prosent-koding, resolver stien og **kaster** hvis den havner utenfor uploads-roten. Sentralt → beskytter ALLE kallere: zip-nedlasting (`tegningNedlasting.ts`), eksport-arkiv (`arkiv.ts:128`), bilde-render til PDF (`arkiv/disk-bilde.ts:23`), eksport-worker (server-genererte stier). Negativkontroll: `felles.test.ts`. (`tegning.opprett`-input-validering er egen BACKLOG/sikkerhet-sak.)

### Sletting av bilde i sjekkliste og oppgave

🟡 `fix/slett-bilde-tabellrad` (ikke merget). Kenneth 2026-12-05: «jeg sletter bildet -> da skal alle tilhørende bilder slettes fra server». `sjekkliste.oppdaterData` og `oppgave.oppdaterData` avleder slettingen fra lagringen (`services/vedleggSletting.ts`), så den virker for alle dokumenttyper (HMS er sjekkliste/oppgave), web og telefon, i tabellrad og utenfor, og offline på telefonen (følger vanlig synk):
- Et vedlegg (id) som fantes i et **sendt** felt før, som klienten **kjente** (id-en står i `baseVedlegg` for feltet), og som ikke finnes i noe sendt felt etter kollisjonsmergen, er slettet (`beregnVedleggSletting`). Felt telefonen holder tilbake (lokal URL) sendes ikke og sletter ingenting; et vedlegg mergen bevarte eller som er flyttet mellom sendte felt, slettes ikke.
- `baseVedlegg` (Kontrollør-RETUR 2026-12-05): `oppdaterData` tar valgfritt `baseVedlegg: Record<feltId, vedleggId[]>` — id-ene i klientens basis pr. sendt felt, også i tabellrader (`vedleggIder`/`byggBaseVedlegg` i `@sitedoc/shared`). Mergen lar innkommende `vedlegg` vinne blindt (egen sak), så uten denne ville en stale klient som aldri så et bilde en annen la til, slettet det permanent. Uten `baseVedlegg` (eldre app) slettes ingenting. Web holder `basisVedleggRef` (init fra serveren, flyttes til det som ble sendt); telefonen holder `vedleggBasisRef` (`apps/mobile/src/lib/vedleggBasis.ts`), lagret i SQLite med kladden (`basis_vedlegg` på `sjekkliste_feltdata`/`oppgave_feltdata`). Brukes en usynket offline-kladd ved init, er basisen den lagrede — aldri serverens nåværende vedlegg, som ville slettet et bilde en annen la til mens telefonen var offline (RETUR 2); kladd fra før kolonnen → kladdens egne id-er. Begge sender i samme synk-kall, så det virker offline.
- I transaksjonen: gjenværende kopier med samme id fjernes fra `data` (topp-nivå-kopien `settVedleggUrl` legger når raden ikke er synket ennå, funn BLD21), og `Image`-radene i dokumentet for vedlegg-id, `url` og `originalUrl` slettes (`slettBilderader`).
- **Slett før synk** (🟡 `feat/annotering-ett-bilde`, ikke merget; runde 40 RETUR 2, 2026-12-05). Telefonen holder et tabellfelt med lokal url tilbake; køens `settVedleggUrl` finner ikke vedlegget og legger det på toppnivå under barnefeltets id. Slettes bildet før raden ble sendt, fantes id-en aldri i det sendte tabellfeltet. Nå ser `beregnVedleggSletting` også i det sendte feltets etterkommere på toppnivå (`etterkommere`, `etterkommerePrFelt` fra malens `parentId` — rutene henter `parentId` på malobjektene), men bare etter id-er klienten oppga i `baseVedlegg` for feltet: en stale klient som ikke oppga id-en, sletter aldri kopien, og et annet tabellfelts barn røres ikke. Telefonen gjør id-en kjent når køen er ferdig (`leggTilKjentVedlegg` i opplastings-callbacken, `kjentVedleggIKladd` i køens SQLite-skriving når skjermen er lukket), og sender feltet når et kjent vedlegg mangler lokalt selv om det ellers er likt serveren (`lagreUtvalg`). Topp-nivå-kopier for felt som aldri sendes, ryddes ikke her (egen sak).
- **Kollisjonsvern for vedlegg** (🟡 `feat/annotering-ett-bilde`, ikke merget; runde 40 RETUR 3, 2026-12-05). Før så `kollisjonsmerge` bare `verdi`; klientens `vedlegg` vant blindt, så en telefon med eldre kopi fjernet et radbilde web nettopp hadde lagt til (BLD-021, uten `tilfoyelser`). Nå tar `kollisjonsmerge` imot `baseVedlegg` fra begge rutene. Vedleggslista blir klientens, pluss serverens vedlegg som klienten verken sendte eller kjente: de står sist, og samme id står aldri to ganger (`flettVedlegg`). Det gjelder feltet, hver tabellcelle (tabellens kjent-sett) og tabellens objektnivå. Et felt som mangler i `baseVedlegg`, kjente ingen vedlegg. Fjerning av et kjent vedlegg honoreres som før, og slettingen over tar resten. Eldre app uten `baseVedlegg`: klientens liste vinner, som før. Tester: `services/kollisjonsmerge.test.ts` «vedlegg klienten ikke kjente står» + rutevakt.
- Etter commit: filene (`url` + `originalUrl`) slettes fra `uploads/` når ingen `Image`-rad eller sjekkliste/oppgave refererer dem (`slettVedleggFiler` + `byggReferansesjekk`); hver sletting logges `[VEDLEGG-SLETT] dokument= vedlegg= sti=` med rå sti. Feil der velter ikke lagringen. Uploads-roten finnes med `finnUploadsRot` (`services/vedleggSletting.ts`). Web kjører tRPC-routeren i Next-prosessen (cwd `apps/web`). Mangler `apps/web/uploads`, som lokalt, brukes `apps/api/uploads`; i Docker er volumet montert begge steder. Før ga hver `unlink` fra web ENOENT, som svelges, og filene ble liggende (runde 40 steg 6/7/11). Test: `vedleggSletting.test.ts` (`finnUploadsRot`).
- **Rydd pil-kopi ved ny annotering** (🟡 `fix/annotering-rydd-kopi`, ikke merget; Kenneth 2026-12-05: «ikke ønskelig å lagre to bilder for hver gang»). Annotering beholder vedlegg-id og får ny utflatet `url`; forrige utflatede kopi ryddes (`beregnKopiRydding`). Klienten sender `baseVedleggUrl: Record<vedleggId, url>` — url-en den kjente pr. vedlegg i `baseVedlegg` (`vedleggUrler`/`byggBaseVedleggUrl` i `@sitedoc/shared`; web `basisVedleggUrlRef`, telefonen `vedleggBasisRef.urler`, lagret i `basis_vedlegg` format 2). Den kjente url-en U0 ryddes når vedlegget finnes før og etter mergen med samme `originalUrl`, U0 ≠ ny `url`, U0 ≠ `originalUrl` og U0 ikke står igjen noe sted i dokumentet. Da slettes `Image`-rader med `fileUrl = U0` (`slettKopiBilderader`, aldri på `vedleggId`), og fila etter commit via `slettVedleggFiler` (samme referansesjekk, sti-vern og logg). Første annotering rydder ingenting (U0 = original); originalen røres aldri; uten `baseVedleggUrl` ryddes ingenting. **Telefonen** synker ikke et felt med lokal url, så den nye annoteringen når serveren via køens `settVedleggUrl`. Køraden husker forrige kopi (`opplastings_ko.forrige_url`, `forrigeKopiUrl` i `apps/mobile/src/lib/annoteringLagring.ts`; arves fra en eldre ikke-fullført oppføring for samme vedlegg, `arvForrigeUrl` i `utils/koDedup.ts`), og `settVedleggUrl` tar `forrigeUrl` og rydder (`beregnUrlPatchRydding`) med samme vern: serverens nåværende `url` for vedlegget er `forrigeUrl` (stale kø-rad rydder ingenting), vedlegget har `originalUrl` og `forrigeUrl` er ikke den, `forrigeUrl` ≠ ny url og står ikke igjen i dokumentet. `Image`-rader på `fileUrl` i transaksjonen, fila etter commit med referansesjekk. Gjelder også når skjermen er lukket. Eldre app uten `forrigeUrl` rydder ingenting. Kjent rest: en eldre annotering som ble foreldet mens den lastet opp (kappløp-vern), skriver aldri sin url — fila den lastet opp er aldri referert og ryddes ikke her.
- **Én fil pr. annotert bilde (A6, 2026-12-05):** annotering gir ingen ny fil; `url` settes til `originalUrl`. Den kjente U0 (gammel utflatet JPEG) ryddes da av samme `beregnKopiRydding`. `SlettetVedlegg.nyUrl` bærer vedleggets nye `url`, og `slettKopiBilderader` repointer først `Image`-rader på (dokument, `vedleggId`, `fileUrl` = U0) til `nyUrl` og sletter bare resten — ellers forsvant bildet fra Bilder-modulen når JPEG-raden var den eneste (mobil-annotert). Det retter også web-re-annotering av et mobil-annotert foto, som før slettet raden. 🔴 Avvik fra plan § 3 («ligger på disk»): U0-fila slettes etter commit av den eksisterende referansesjekken, som for rydd pil-kopi. Tester: `vedleggSletting.test.ts` (repoint + `nyUrl`).
- Godkjent-låsen avviser vedleggsendring før dette; fra A6 også endret `annotering` (`vedleggSignatur`, [shared-pakker.md § annotering](shared-pakker.md)). Eksisterende kopier og foreldreløse filer ryddes ikke.
- Web-hookenes `bilde.slettMedUrl` ved slett utenfor tabell står (overflødig, ufarlig).
- Tester: `services/vedleggSletting.test.ts` (inkl. negativkontroll for sendte felt og refererte filer, stale klient med/uten base og stale tabellcelle gjennom ekte `kollisjonsmerge`, annotering med samme id, rydd pil-kopi med negativkontroll pr. vilkår, rydd pil-kopi på telefonen (`beregnUrlPatchRydding`), og kildevakter for begge rutene inkl. `settVedleggUrl` og `parentId`, spøkelsesplassen med negativ for stale klient og annet tabellfelt); telefonen: `hooks/slettFoerSynk-hook.test.ts` (ekte hooks gjennom `src/test/renderHook.ts`, begge dokumenttyper, rad og felt), `lib/lagreUtvalg.test.ts`, `lib/vedleggBasis.test.ts`, kildevakt `providers/kjentVedlegg-vakt.test.ts`, `lib/annoteringLagring.test.ts`, `utils/koDedup.test.ts`, `db/migreringer.koForrigeUrl.test.ts`, kildevakt `providers/forrigeUrl-vakt.test.ts`; `@sitedoc/shared` `vedleggIder.test.ts`; kildevakter `apps/web/src/hooks/__tests__/base-vedlegg-vakt.test.ts` og `apps/mobile/src/hooks/base-vedlegg-vakt.test.ts`.

## Lagringsstatistikk (`lagring`-router, 2026-08-11)

`SUM(file_size)` per prosjekt/modell over de fem fil-modellene (`images`, `drawings`,
`drawing_revisions`, `point_clouds`, `ftd_documents`). Aggregering ved forespørsel
(ingen akkumulert teller — ~54 rader i prod), cache 1 time. Ren summering i delt
`@sitedoc/shared` (`aggregerLagring`, `formaterBytes`).

- **`lagring.oversikt`** (sitedoc-admin): per firma × prosjekt × modell + standalone
  («uten firma») + foreldreløse. Flate: `dashbord/admin/lagring` (plain strenger, admin-konvensjon).
- **`lagring.firmaOversikt`** (firma-admin, `autoriserAdminForFirma`): eget firma, per
  prosjekt + totaltall filer. Flate: `dashbord/firma/fakturering` (i18n).

**🔴 Isolasjonsakse = `primaryOrganizationId` (EIERSKAP), ikke `projectOrganization`
(medlemskap).** Fakturering følger eierskap — et firma betaler for prosjekter det EIER,
ikke prosjekter det bare deltar i via kryssorg-deling. **Divergerer bevisst** fra
admin.ts/sjekklistegrensen (som bruker `projectOrganization` for PRØVE-deteksjon — annet
spørsmål). Fjerde gang `primaryOrganizationId`-vs-`projectOrganization`-asymmetrien dukker opp.

**Foreldreløse bilder:** `Image` har ingen `projectId` — kobles via `checklistId`/`taskId`
(begge FK `ON DELETE SET NULL`). Sletting av sjekkliste/oppgave nuller koblingen → bildet blir
foreldreløst (24 % av bildene i prod 2026-08-11). Reell diskbruk, men kan ikke attribueres →
**aldri fakturerbart, men med i «faktisk diskbruk».** Derfor: **fakturerbart volum ≠ faktisk
diskbruk**, merket i UI. DB-volum vises som «estimat» (radtelling × grov snitt), prises ikke.

**Tre ærlige restposter i sitedoc-admin** (hver et sted summen ikke er hele sannheten, alle
synlige): (1) foreldreløse filer, (2) filer uten målt størrelse (`file_size NULL` — `manglerStorrelse`
per modell, vist når > 0; drawings kan produsere NULL), (3) DB-volum som estimat. Fabels regel:
**fakturering mot volumet krever 100 % dekning i firmaet** — firma-flaten flagger `manglerStorrelseAntall > 0`.

**🟡 `drawings.file_size` IKKE strammet til NOT NULL** (mot opprinnelig ordre): skrivestien
oppretter DWG-layout-tegninger uten `fileSize` (`tegning.ts:187,539`) og revisjons-update
setter `fileSize ?? null` (`tegning.ts:362`). Prod-dekningen (4/4) er data-tilfeldighet, ikke en
robust skrivevei — NOT NULL ville gitt 500 ved første DWG-med-layouts-opplasting. Står `Int?`
som de tre tomme modellene. Ingen migrering i denne runden.

## Rate limiting

Minnebasert rate limiter i `apps/api/src/utils/rateLimiter.ts`. Automatisk opprydding hvert 5. minutt. Bruker `hentKlientIp(req)` som prioriterer `cf-connecting-ip`-header (Cloudflare Tunnel sender klient-IP der, ikke i X-Forwarded-For).

| Endepunkt | Grense | Per | Aktivert |
|-----------|--------|-----|----------|
| **Alle protectedProcedure-mutations** (default) | 100/min | userId | M1 (2026-05-27) |
| `organisasjon.inviterBruker` (`inviteProcedure`) | 10/min | userId | M1 (2026-05-27) |
| `prosjekt.opprett` + `opprettTestprosjekt` + `admin.opprettProsjekt` (`opprettProsjektProcedure`) | 20/min | userId | M1 (2026-05-27) |
| `/upload` | 30/min | cf-connecting-ip (Cloudflare) | Original |
| `/tegning/last-ned-zip` | 30/min | cf-connecting-ip (Cloudflare) | 2026-10-10 |
| `mobilAuth.byttToken` | 10/min | cf-connecting-ip (Cloudflare) | Original |
| `invitasjon.validerToken` | 20/min | cf-connecting-ip (Cloudflare) | Original |
| `invitasjon.aksepter` | 10/min | cf-connecting-ip (Cloudflare) | Original |

**Merknader:**
- **Queries rate-limites ikke.** Middleware i `protectedProcedure` sjekker `type !== "mutation"` og skipper queries — read-only er trygt og typisk høyfrekvent.
- Throttle-hendelser logges via `ctx.req.log.info({ bucket, userId, path, retryAfterSeconds }, "rate-limit hit")` for telemetri.
- `inviteProcedure` og `opprettProsjektProcedure` arver også standard 100/min — strengeste limit vinner i praksis.
- Begrensning: per-userId only, ikke per-IP. Misbruk fra delt-IP-network (NAT, kontor) er ikke aggregert.

## Gratis-grenser

**Interim-vedtak 2026-07-26 (pilot-blokker):** grensen på 10 sjekklister/oppgaver per
prosjekt gjelder **KUN standalone-prosjekter** (prøve — uten firma-tilknytning).
Firma-tilknyttede prosjekter er **grenseløse**. Delt logikk i `@sitedoc/shared`
(`grenseNaadd`, `GRATIS_DOKUMENT_GRENSE = 10`) + delt DB-oppslag i
`apps/api/src/utils/prosjektGrense.ts` (`erStandaloneProsjekt` = `projectOrganization.count === 0`,
speiler admin.ts' trial-akse `admin.ts:613,626`), brukt i BEGGE guards så regelen ikke divergerer.

- Standalone (prøve): maks 10 sjekklister (`sjekkliste.opprett`) / 10 oppgaver (`oppgave.opprett`)
- Firma-tilknyttet: ingen grense
- `sitedoc_admin` har alltid bypass
- Soft-slettede teller ikke (`IKKE_SLETTET`) — papirkurv frigjør kvote. Utkast (`sendt:false`, HMS 5a-draft) teller.
- Feilmeldingen er lesbar norsk tekst formulert for prøvebrukere (ikke en i18n-nøkkel — se oppfølger under).

**Interim, ikke permanent** (Kenneth 2026-08-11): den varige modellen er abonnement
**per modul** med deaktivering ved utløp — egen fabel-utredning, ikke bygget. Firma-
tilknytning er stopgap-aksen som låser opp piloten.

**Navngitte oppfølgere:**
- **i18n av server-feilmeldinger (strukturelt):** dagens API returnerer lesbar tekst; en
  helhetlig løsning ville la klienten alltid `t()`-oversette en kjent nøkkel med fallback til
  teksten. Konkret bevis på skjørheten: da grense-branchen prøvde nøkkel-konvertering, lekket
  den rå nøkkelen på upatchede opprett-kallsteder (`apps/mobile/app/hms/index.tsx:90,95`,
  `apps/web/.../[prosjektId]/hms/page.tsx`). Egen sak.
- **`primaryOrganizationId` vs `projectOrganization` — hva gjør et prosjekt til firmaets:**
  `erStandaloneProsjekt` bruker `projectOrganization.count` (speiler admin.ts). Et prosjekt som
  er `primaryOrganizationId`-lenket men mangler `projectOrganization`-rad (testprosjekt-stien
  lager slike) klassifiseres som standalone → begrenset. Ingen prod-effekt (alle prod-prosjekter
  har begge lenker), men tredje sted samme uenighet dukker opp (jf. U5 `hentProsjekter` vs
  `settOverstyring`). Fortjener én avklaring.

## Prosjektnumre (tre numre, 2026-08-12)

Se [terminologi.md § Tre prosjektnumre](terminologi.md). `projectNumber` (SD, `@unique`,
SiteDocs nøkkel) vises kun i `dashbord/admin/*`; `internalProjectNumber` (entreprenørens
eget) vises med prosjektnavnet når satt; `externalProjectNumber` (byggherrens) i utskrift.

- **Utskrift-referanse:** ÉN kilde — `prosjektReferanseForUtskrift()` i `@sitedoc/pdf/header.ts`.
  Kjede: eksternt (toggle på + satt) → internt (satt) → SD (siste utvei, gated av `visSiteDocNummer`).
  `header.ts`, web-utskriftssidene og `PrintHeader` kaller alle denne.
- **`Project.visSiteDocNummer`** (omdøpt fra `showInternalProjectNumber` — feilbenevnelse: gater
  SD, ikke internt). Prisma-felt omdøpt; DB-kolonnen beholder `show_internal_project_number` via
  `@map` (ingen migrering). **🟡 Oppfølger:** kolonne-omdøping `show_internal_project_number` →
  `vis_sitedoc_nummer` som to-stegs migrering (ikke gjort — den som kjører rå SQL ser fortsatt gammelt navn).
- **🟡 `internalProjectNumber` mangler `@unique` + formatvalidering** (kun `z.string().max(100)`).
  En Pro Admin-integrasjon keyet på feltet trenger minst unikhet per firma. Forutsetning for
  integrasjonsrunden, ikke bygget.

## Prøveperiode og testsider

- Prøveperiode styres av `trialExpiresAt`-feltet (default: `createdAt + 30 dager`). Prosjekter med `organizationProjects` har ingen prøveperiode.
- Etter utløp: prosjektet deaktiveres (`status: "deactivated"`)
- 60 dager etter utløp: prosjektet slettes permanent
- `admin.forlengProsjekt` — forlenger prøveperiode med N dager (reaktiverer deaktiverte)
- `admin.slettUtlopteProsjekter` — deaktiverer utløpte, sletter 60+ dager etter utløp uten firma
- Prøveperiode-banner i prosjektoversikt (gul/rød varsling ≤14 dager, rød ved deaktivert)
- Admin prosjektliste har forleng-knapp (kalenderikon, +30 dager per klikk)

**Testside-opprettelse (`prosjekt.opprettTestprosjekt`):**
- Én-klikks opprettelse fra `/dashbord/kom-i-gang`
- Prosjektnavn: `"Testside " + brukerens navn`
- Auto-oppsett: standardgrupper + alle moduler (Godkjenning, HMS-avvik, Befaringsrapport) med maler og objekter
- Bruker blir automatisk admin
- Auto-tilknyttes brukerens firma hvis det finnes

**Admin-oversikt:** `/dashbord/admin/testsider` — viser kun prøveprosjekter (uten firma), splittet i aktive/deaktiverte

## DWG-konvertering

**Fil:** `apps/api/src/services/dwgKonvertering.ts`

Pipeline: DWG → DXF → SVG med automatisk koordinatdeteksjon og georeferanse.

**Konvertere:**
- **ODA File Converter** (primær): Industri-standard, krever xvfb for headless Linux, `--auto-servernum`
- **libredwg dwg2dxf** (fallback): Åpen kildekode, `--as r2000` for komplekse filer

**DXF → SVG:**
- Bruker `dxf-parser` for parsing + custom SVG-generering
- Paper space-entiteter filtreres bort (`inPaperSpace`)
- Paper space-blokker (`*Paper_Space*`) og dimensjonsblokker (`*D*`) hoppes over
- Iterativ block-utfoldelse (INSERT) med grenser: maks 500k entiteter, 10k per blokk, 5 nesting-nivåer
- Extents fra DXF header ($EXTMIN/$EXTMAX), fallback til persentil-basert beregning
- Entiteter utenfor extents (50% margin) filtreres bort
- Støttede entitetstyper: LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC, ELLIPSE, SPLINE, SOLID, 3DFACE, TEXT, MTEXT, DIMENSION, POINT, INSERT
- B-spline evaluering via De Boors algoritme
- TrueColor (DXF color > 255) støttes

**Layout-splitting:**
- DWG-filer med multiple layout-tabs (faner) splittes til separate Drawing-records
- Layout-info parses fra rå DXF-tekst (LAYOUT-objekter, BLOCK_RECORD, VIEWPORT)
- Alle layouts deler samme model space SVG (viewport-klipping krever UCS-data)
- Brukeren tilordner etasje til hvert layout manuelt

**Koordinatdeteksjon:**
- UTM-33 detekteres automatisk fra filnavn eller extents-heuristikk
- Auto-georeferanse genereres for UTM-koordinater

## IFC-metadatautvinning

**Fil:** `apps/api/src/services/ifcMetadata.ts`

Parser IFC-filer (STEP-format) med regex og trekker ut metadata ved opplasting.
Kjører asynkront (som DWG-konvertering) og lagrer i `Drawing.ifcMetadata` (Json).

**Uttrukne felter:**
- `prosjektnavn`, `prosjektbeskrivelse`, `fase` — fra IFCPROJECT
- `organisasjon`, `forfatter` — fra IFCORGANIZATION og FILE_NAME
- `programvare`, `tidsstempel` — fra FILE_NAME
- `gpsBreddegrad`, `gpsLengdegrad`, `gpsHøyde` — fra IFCSITE (DMS→desimalgrader)
- `bygningNavn` — fra IFCBUILDING
- `etasjer` (navn + høyde) — fra IFCBUILDINGSTOREY, sortert etter høyde
- `fagdisiplin` — gjettes fra filnavn (ARK, RIB, RIV, RIE, etc.)

**IFC-strengdekoding:** `\X\HH` (ISO 8859-1), `\X2\HHHH\X0\` (Unicode), `\S\c` (Latin supplement)

**Auto-utfylling:** `discipline` og `originator` settes automatisk fra metadata hvis ikke angitt manuelt.

## Punktsky-konvertering

**Filer:**
- `apps/api/src/services/punktskyKonvertering.ts` — Konverteringspipeline
- `apps/api/src/services/lasHeader.ts` — LAS header-parser

**Pipeline:** Opplastet fil → [CloudCompare CLI] → LAS → [PotreeConverter] → Potree octree (metadata.json + hierarchy.bin + octree.bin)

**CloudCompare** (GPL v2, headless via `xvfb-run`):
- Konverterer E57, PLY → LAS for PotreeConverter
- CLI: `xvfb-run CloudCompare -SILENT -O input.e57 -C_EXPORT_FMT LAS -SAVE_CLOUDS`

**PotreeConverter** (v2.0 eller v1.7):
- Genererer octree LOD-struktur for Potree web-viewer
- Output-attributter: RGB, INTENSITY, CLASSIFICATION, RETURN_NUMBER, NUMBER_OF_RETURNS
- Output lagres i `uploads/potree/{uuid}/`

**LAS header-parser:**
- Leser binært LAS-filhode: versjon, punktformat, antall, bounding box
- Sampler 100K punkter for klassifiseringsstatistikk
- Detekterer: `hasClassification` (koder utover 0/1), `hasRgb` (punkt-format med RGB)
- ASPRS-klassifiseringskoder: Bakke (2), Vegetasjon (3-5), Bygning (6), Vann (9), Vei (11), Bro (17) etc.

**Fallback for uklassifiserte filer:** Viewer tilbyr fargemodus: RGB (hvis tilgjengelig), intensitet, eller høyde (Z).

## Løste bugs

### React #310 — "Rendered more hooks than during the previous render"

**Status:** LØST 2026-04-14

**Symptom:** SpecPostTabell.tsx krasjet på re-render ved spesifikke datamønstre i økonomi-siden — typisk når kontrakt ble valgt.

**Løsning:**
- `useMemo` flyttet før early return (`SpecPostTabell.tsx` linje 503–515)
- Decimal→Number sanitisering (`SpecPostTabell.tsx` linje 196–219)
- `DebugErrorBoundary` lagt til i okonomi/page.tsx layout

**Commits:** `a70f03f`, `aa97c3e`, `dfc2da7`

**Referanser:** React-feilkode #310 = "Rules of Hooks"-brudd (hooks i betingelser/løkker eller etter early return).

## Firma påkrevd ved prosjekt-opprettelse (ufravikelig låst 2026-05-20)

Alle prosjekt-opprettelse-mutasjoner MÅ kreve `organizationId` for å hindre orphan-prosjekter (`primaryOrganizationId = null`). Steg 1 (fella — `organizationId: z.string().uuid()` **uten** `.optional()`) står inline i [CLAUDE.md § Viktige regler](../../CLAUDE.md). Fullt mønster:

1. Zod-input: `organizationId: z.string().uuid()` — **uten** `.optional()`
2. Project.create: `primaryOrganizationId: input.organizationId` (eller `valgtOrgId` etter tilgangs-sjekk)
3. Tilgangs-sjekk: `sitedoc_admin` → enhver org, vanlig bruker → kun egen org via `OrganizationMember`
4. Klient-side: UI-knapp `disabled` uten valgt firma + amber-banner som gjenbruker `t("nyttProsjekt.ingenFirma")` der det er relevant

Referanse-impl (fil + søkestreng, ikke linjenr — jf. dokumentasjons-standard.md § 7):
- `apps/api/src/routes/prosjekt.ts` — søk `opprett: opprettProsjektProcedure` og `opprettTestprosjekt: opprettProsjektProcedure` (begge setter `primaryOrganizationId: valgtOrgId` på `Project.create`).
- `apps/api/src/routes/admin.ts` — søk `opprettProsjekt: opprettProsjektProcedure` (setter `primaryOrganizationId: input.organizationId`).

Standalone-prosjekter beholdes (schema nullable for bakover-kompat); kun opprettelse-flyten er strammet — speil mønsteret ved ny opprettelse-mutasjon. Bakgrunn: 5 prod-orphans 2026-05-20.

## Feilformat — rå Prisma-tekst når aldri klienten (ERRFMT, 2026-11-11)

`initTRPC.create({ errorFormatter })` i `apps/api/src/trpc/trpc.ts` kaller `formaterFeil` (`apps/api/src/trpc/feilformat.ts`). Én fiks for alle `findUniqueOrThrow`-kall — ingen ruter er endret.

| Årsak (`error.cause`) | Kode / HTTP | `data.feilKode` | Melding |
|---|---|---|---|
| Prisma `P2025` (ikke funnet) | `NOT_FOUND` / 404 | `IKKE_FUNNET` | «Fant ikke det du ba om. Det kan være slettet.» |
| Prisma `P2002` (unik-brudd) | `CONFLICT` / 409 | `FINNES_ALLEREDE` | «Dette finnes allerede.» |
| Prisma `P2003` (fremmednøkkel) | `CONFLICT` / 409 | `HENGER_SAMMEN` | «Endringen kan ikke gjøres fordi den henger sammen med andre data.» |
| Annen Prisma-feil (validering, init, ukjent kode) | `INTERNAL_SERVER_ERROR` / 500 | `INTERN` | «Noe gikk galt. Prøv igjen.» |
| Ukjent kastet feil (ikke `TRPCError`) | 500 | `INTERN` | Generisk i prod; i dev beholdes detaljene |
| Egen `TRPCError` (også med `cause`) og Zod-input | uendret | — | uendret |

- **Prisma gjenkjennes på `name.startsWith("PrismaClient")`, ikke `instanceof`** — Timer/Maskin/Varelager har egne genererte klienter med egne klasser. Låst i `feilformat.test.ts` (mutant `instanceof` → rød).
- **En `TRPCError` med egen melding OG Prisma-`cause` får likevel den generiske teksten** — Prisma-sjekken går før «egen feil»-sjekken. Bevisst: årsaken avgjør, så rå Prisma-tekst kan ikke snike seg ut via en egen melding som gjengir den. Vil flaten ha egen tekst, fanges Prisma-feilen lokalt og kastes uten `cause` (se § P2002 → CONFLICT).
- **Prisma-feil oversettes også i dev**, så det brukeren ser er likt overalt. I prod slettes `data.stack`.
- **Originalen logges** via `onError` → `loggTrpcFeil` i begge inngangene: Fastify (`apps/api/src/server.ts`, `req.log`) og web-ruten (`apps/web/src/app/api/trpc/[...trpc]/route.ts`, `console`). Oversatt Prisma-feil = `warn` med `prismaKode`, `modell`, `path`; ukjent/intern = `error`. Egne 4xx logges ikke.
- **Klienter skal skille på `data.feilKode`**, ikke på meldingstekst. Fraværende `feilKode` = feilen kom fra vår egen kode (eller en gammel server).
- Teksten er norsk, ikke i18n (fase 2 ligger i BACKLOG hos orkestrator). Flater som vil ha egen tekst, kaster fortsatt egen `TRPCError` — den passerer urørt.

## P2002 → CONFLICT ved unik-brudd (mønster; `psi.opprett` 2026-09-27)

Et unik-brudd i Postgres når klienten som `PrismaClientKnownRequestError` med `code === "P2002"`. Fanges den ikke, oversetter feilformatet den til `CONFLICT` med den generiske teksten «Dette finnes allerede.» (§ Feilformat). Trenger flaten å si HVA som finnes, fanges den lokalt. Mønsteret — samme struktur i `overflate.ts` (søk `catch (e)` i `beregnFraPunktsky`), `avdeling.ts` og nå `psi-feil.ts`:

```ts
} catch (e) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    throw new TRPCError({ code: "CONFLICT", message: "..." });
  }
  throw e;   // 🔴 alt annet må boble URØRT — en for bred catch skjuler neste feil
}
```

**Når flere unike indekser kan kaste P2002 på samme `create`, må meldingen si HVILKEN.** `psi.create` kan bryte to:
- `psi_project_id_building_id_key` (sammensatt) → byggeplassen har alt en PSI
- `psi_prosjektniva_unik` (partiell, `WHERE byggeplass_id IS NULL`) → prosjektet har alt en PSI på prosjektnivå

Skill dem på **`e.meta.target`** (indeksnavnet — jf. `nummerRetry.ts`). `tolkPsiOpprettFeil` (`apps/api/src/routes/psi-feil.ts`, søk `export function tolkPsiOpprettFeil`) gjør dette:
- `target` inneholder `prosjektniva` → kode `PSI_KONFLIKT_PROSJEKTNIVA`
- `target` inneholder `building_id` → kode `PSI_KONFLIKT_BYGGEPLASS`
- PSI-indeks men uklart mål → `PSI_KONFLIKT` (én melding sann for begge — aldri gjett)
- **ikke en PSI-indeks** → rethrow urørt (falsk-positiv-vakt, låst i `psi.tolkOpprettFeil.test.ts`)

Serveren sender **stabile koder**, ikke brukertekst; klienten oversetter via `t()` (`psi.konflikt.*` + `psi.opprettFeil`) og viser meldingen **inline ved skjemaet**, ikke som toast (brukeren står midt i opprettelsen). Ingen test-DB i api-harnessen → oversettelsen testes ved å mocke `PrismaClientKnownRequestError` med riktig `meta.target`. 🔴 Behavioral ende-til-ende-test av selve `psi.opprett` gjenstår til en test-DB er koblet.

## TS/tRPC-fallgruver

Flyttet fra CLAUDE.md § Kodestil 2026-07-10. Kjerneregelen står som peker der.

- **tRPC-include TS2589-fallgruve:** `user: { include: { organization } }` eller `user: true` triggrer «Type instantiation excessively deep» i tRPC-klient. Bruk alltid eksplisitt `user: { select: { id, name, ... } }`. Lærdom fra O-5c 2026-05-13. (Den opprinnelige `MapperPanel.tsx:154`-referansen lot seg **ikke** re-verifiseres 2026-07-10 — `user: {`-include-mønsteret finnes ikke i fila (søkt: hele fila) — så eksakt kildested er fjernet. Mønsteret er uansett generelt.)
- **Prisma-felt-cleanup-verifikasjon:** grep alene er ikke pålitelig — filtrerer ut `where: { felt: ... }` med `-v "felt:"`. Kjør alltid `npx tsc --noEmit` etter schema-endring og bruk typecheck som sannhetskilde for gjenstående bruks-steder. Lærdom fra O-5b → O-5b-fix → O-5c (grep ga to oversette runder).
