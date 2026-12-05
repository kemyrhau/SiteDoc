---
name: STATUS-AKTUELT
description: Løpende statusrapport for pågående arbeid, pauset arbeid og planlagte faser. Oppdateres ved hver vesentlig fremdrift.
sist_verifisert_mot_kode: 2026-08-09
---

> 🔴 **OVERTAR DU ORKESTRERINGEN? Les [OVERLEVERING-2026-09-30.md](OVERLEVERING-2026-09-30.md)
> først.** Cowork-flaten fases ut 6. oktober. Fila bærer de fire åpne trådene med hash, hva
> hver venter på, Kenneths beslutninger i hans egne ord, og tre ferske lærdommer om gaten som
> ikke står andre steder ennå. **Uten den må du rekonstruere alt fra `relay/` — som er
> gitignorert og ikke synkes mellom arbeidstrær.**

> 🔴 **TIMER + GPS-KOMPLEKSET ER UNDER PLAN, IKKE UNDER BYGGING (2026-10-01).**
> [timer-gps-helhetsplan.md](timer-gps-helhetsplan.md) — fem lag, 20 hull, ni beslutninger.
> **To ordrer er merket HOLDT** (`inbox-dokgen-byggeplass-origo`,
> `inbox-kontrollplan-bekreft-dagsforslag`). **Kun LAG 0 kan bestilles.**
> ⚠️ **Kenneth 2026-10-01:** *«det er ikke bare å bygge i vei»* — orkestratoren bestilte kode i
> hver runde mens modellen ennå ble formet, og to ordrer motsa hverandre.
> 🟢 **Revidert kveld 2026-10-01:** K1, K6–K9 vedtatt som dagsmodell V1–V14 (§ 4b). K2–K5 åpne.
> **Fabel eier planen, orkestrator gater den** (§ 7b). Origo-ordren kan omskrives til V14 etter gate.
> 🟢 **LAG 0 LEVERT 2026-10-02:** km-tak `89acee95` (api) + beregn/anvend-splitt `a13f4343` (mobil, OTA).
> 🟢 **Lag 0c LEVERT `c78bc14f`** — regel 10 er fire ledd, `turbo run typecheck` gater 10 pakker. ⚠️ **`pnpm install` kreves i alle trær** (`@types/node`).
> 🟢 **LAG 1 KOMPLETT 2026-10-03:** L1-C+L1-A `9d67367a` + L1-B `2e993250`. H21+H22 lukket. Test-deploy `fd92736d` (lag 0 + L1-A/C, migrering `20261002120000` kjørt). 🟢 **`20261002130000_timer_normkilde_pausereferanse` KJØRT** — verifisert av Kenneth i UI 2026-10-03 (firma → innstillinger viser «Dagsnorm-kilde: Fast (7,5 t)» og «Pausen starter fra: Ankomst»). ⚠️ Pull krever `pnpm install` + `prisma generate` ×4. **K10 VEDTATT → V17:** byggeplass-lokasjon = punkt+radius (standard) eller polygon (infrastruktur), én delt gjenkjenning for timer OG PSI; bygges før lag 3/4. 🟢 **K5 vedtatt (mottak med sporbarhet).** 🟡 **LAG 2 BESTILT 2026-10-03** ([timer-gps-lag2-spec.md](timer-gps-lag2-spec.md), gatet; krav på `docs/design-lag2-krav` @ `ed2c9e54` venter merge): L2-A → L2-B ∥ L2-C. Funn: L1-B-etappene lagres ikke på raden, `syncBatch` stripper ukjente felt. 📄 **V17-spec skrevet 2026-10-04** ([v17-geofence-spec.md](v17-geofence-spec.md)) — til gate; bygges før lag 3/4. 📄 **V19-spec skrevet** ([timer-overlapp-pc-mobil-spec.md](timer-overlapp-pc-mobil-spec.md), H25 overlapp PC↔mobil) — til gate.

> 🟢 **PROD-DEPLOY 2026-10-09: `64de37bd`** (main, bygget 00:21Z). Migreringer kjørt mot prod: `20261008120000_tegningsserie`,
> `20261008130000_dwg_layout_kobling`. DB-dump før release: `~/backup/sitedoc-pre-release-20261009.dump` (forutsatt tatt, ikke målt her).
> libredwg verifisert: `dwg2dxf 0.14` i `sitedoc-api` og `sitedoc-web`. 🟢 **OTA prod-kanal** fra `64de37bd`, verifisert på telefon (Mer viser `64de37bd`).
> Innhold: T2 tegningsserie (`19dbc187`) · V20-M pause mobil (`948c564a`) · 90°-lås/referanselinje/snap + polylinje Fullfør/Fortsett
> (`e633d27c`) · DWG-1 libredwg (`732ce826`) · DWG-2 konvertering, måling fra DWG-enheter, layouts, revisjonsliste (`510aa11c`) ·
> DWG retur 1 HATCH/lagfarge/extents/blokk-base (`d0ea3a93`). Detaljer + arkiverte innslag: [historikk-2026-10.md](historikk-2026-10.md).
> ⚠️ **IKKE i prod:** DWG retur 2 (auto-rotasjon, startutsnitt, LEADER) · DWG retur 4 (fullstendighet: ATTRIB-tegning + `konvertering_rapport` + gate-test, branch `fix/dwg-retur4-strek`) · snap-retur 1 — under arbeid. DWG-3 (georeferanse fire hjørner) ikke levert — se § 2026-09-24 under.

> ✅ **Gjestevern ved firmabytte, mobil (19) MERGET 2026-11-15** (merge `1a287c5d` av `38f4dffa`; Kontrollør GODKJENT GATE (44) nederst i `inbox-orkestrator.md`). `skalNullstilleProsjekt` flyttet til `@sitedoc/shared` (`gjesteprosjekt.ts`, web re-eksporterer); mobil `ProsjektKontekst.tsx` holder ventende firmabytte til gjestelista er lastet (`firmabyttProsjekt.ts` `firmabyttUtfall`) — gjesteprosjekt beholdes ved firmabytte. **Ikke deployet.** Lukker (18) åpent punkt (b).
> ✅ **O14 (reisen) og O15 («Del opp» + attesteringen) MERGET 2026-11-23** (merge `50f480c8` av `ae1d76a4` og `6cf48d6e` av `654cf138`, gate trinn 2 RETUR → re-gate GODKJENT; tre = Kontrollørens prøvemerge; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Integrasjon: 5 kjente feil på develop (`flytt-jobb-prosjekt` ×4, `ftd-reprosess-modus` ×1) — egen ordre. Åpent til Kenneth: S1–S4 oppmøtested (Fabel (40), `relay/skisser/reise-oppmote-*.png`).

> 🟢 **PROD-DEPLOY 2026-11-25: `e844ce70`** (main; `/version` + containermåling bekreftet av Kenneth: `TEGNING_MOTOR=dxfviewer` i `sitedoc-api`/`sitedoc-web`, `angreDelOppKort` i api-kilden, `dxfviewer` i web-`.next`). Bærer D2a/D2b/D2h (Kenneth testet D2h på test 25.11: «angre del opp fungerer») + dxf-viewer på i prod. Ingen migreringer. Første release `ccfcf7b8` ble bygget fra lokal develop @ `b9757bc5` (tre commits bak) og manglet dxf-viewer — rettet med `e844ce70`; runbok § 2 steg 1 rettes i ordre ZOOM-OPPSETT (w5). Etter deploy: «Oppdater alle tegninger», dxf-viewer verifisert av Kenneth i prod. Nytt funn 🟡: «Rediger tegninger» (byggeplass-oppsett) åpner utzoomet og zoomer ikke mot pekeren (`oppsett/byggeplasser/page.tsx:180–200`) — ordre ZOOM-OPPSETT til w5. OTA ikke aktuelt (ingen mobil-endring).
> 🔧 **deploy-*.sh 2026-11-25:** `--exclude .claude` i rsync (Kenneth: «hver gang jeg deployer til test får jeg op en liste med mapper som ikke kan slettes»). Lokale worktrees ble rsynket til `~/stack/sitedoc/.claude` og kunne ikke slettes når worktreet forsvant (apps/mobile/** beskyttet). Docker bruker ikke `.claude` (.dockerignore). Engangsrydding på server: `rm -rf ~/stack/sitedoc/.claude` (Kenneth kjører).
> ✅ **ADMIN-UTEN-GJESTEGRUPPE MERGET 2026-11-26** — `4b9ca595` (`fix/admin-uten-gjestegruppe` @ `f81691f7`, w5; Kontrollør GODKJENT). `erAdminUtenGjestegruppe` i `packages/shared/src/utils/gjesteprosjekt.ts` erstatter `erAdminIFremmedFirma`. Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7. **Ikke deployet; mobil krever OTA.**
>
> ✅ **TESTPANEL MERGET 2026-11-27** (merge `d0edc410` av `ccf23304`, Kontrollør GODKJENT etter re-gate; regel 10 i merge-treet: typecheck 11/11, web-tsc 0, build 0, test 7/7, integrasjon 823 passed). Panelet nederst på lokal testflate: testagent, markering før klikk, pause, forbedring og tegning. Kun dev, 404 i prod. Ingen migrering. Ikke en funksjonsendring for brukere.

> ✅ **RUNDE 4 TIMER MERGET 2026-11-27** (merge `e614b0d7` av `1b9a65fe`, Kontrollør GODKJENT etter rebase; Kenneth godkjente steg 2–6 i testpanelet på lokaltest `9a042139`; VAKTTEST-prefiks i `51522bc2`; regel 10: typecheck 11/11, web-tsc 0, build 0, test 7/7, integrasjon 827 passed). Hjemreise fra «Annet sted» foreslås og sperrer aldri. Ingen migrering. Ikke deployet.

> 🟡 **TIMER-RUNDER PARALLELT (2026-11-27, metode: [lokal-dev.md § 7 Parallelle runder](lokal-dev.md))** — **Runde 5** ✅ merget `7f7e97aa` (w1 `fix/timer-r5` @ `aa0b2d2c`; vare koblet til maskinraden, «+ flere varer»; Kenneth Godkjent steg 1–4). ⚠️ Migrering db-varelager kjøres av Kenneth ved deploy. **Ikke deployet.** **Runde 7** ✅ merget `1bbfb521` (w1 `fix/timer-r7` @ `cdb791ca`; maskin og vare arver timeradens underprosjekt; Kenneth Godkjent steg 1–3) + a7 ✅ `f9925a05` (`fix/a7-vakt-flaky` @ `4d078556`; ukoblet førermaskin følger timeraden, A7-vakt stabil). A7b ✅ `f57f4606` (`fix/timer-a7b` @ `b371f18b`; lederens retting/flytting tar med maskin og vare, også ved prosjektbytte). A7c ✅ `71050889` (`fix/timer-a7c` @ `a2279b28`; reise-sperren i `redigerSedelRader`; Kontrollør N2: positiv test for tidsretting på reise med kobling legges neste gang fila røres). **Runde 8** 🟡 w5 `fix/timer-runde8`: arbeiderens «Del opp» deler maskin/vare/tillegg/utlegg og reise (Kenneth «Ja, begge» 28.11); server+web grønt, mobil etter A (ny lokal kolonne, Kenneth «A» 28.11). **Runde 9** ✅ merget `0c96f380` (w1 `fix/timer-runde9` @ `c73de5c9`; søk i nedtrekk >5, sletting i modal, Lagre fast; Kenneth Godkjent steg 1–5). **Runde 11** ✅ merget `1db0cc5f` (w5 `fix/timer-runde11` @ `4bc4957b`; tillegg/utlegg uten timerad, «Ingen timerad» forvalgt; Kenneth Godkjent steg 1, 2, 4, 5, 7; avvik 3+6 = visning → runde 12). Runde 8 testet (avvik) → RETUR 2+3, Kontrollør-GODKJENT @ `edeeaea7`, retest på testflaten. **Runde 10** Kontrollør-GODKJENT @ `8952ae0e`, venter test. **Runde 12** w1: tillegg/maskin/vare under sin timerad, «Ingen timerad»-gruppe (Kenneth: maskin og vare knyttes hver for seg til timeraden, ikke til hverandre). **Testpanel** ✅ modal merget `e5921f3d`, høyde merget `7c790b4c` (w1 `fix/testpanel-hoyde` @ `c99daace`). Funn: `RedigerRadModal` (attestering) har samme mangel — egen retting, ikke bestilt. **Runde 6** ✅ merget `8b298620` (w5 `fix/timer-r6` @ `d9babd36`; tillegg og utlegg på timeraden, retur 1–3; Kenneth Godkjent steg 4–6). ⚠️ Migrering db-timer kjøres av Kenneth ved deploy. Steg 7 godkjent (Kenneth 28.11; hoppingen var testpanelet, ikke attesteringen). **Ikke deployet** (runde 5, 6, 7, A7b, A7c, 9, 11). **Vedtak dagskort** merget (`3b93e90e`, `455bec81`, `bdf2047a`, Kenneths svar 1–5). Gjenstår: runde B (vare-hullene), C (telefonen), D (byggeplass påkrevd). **Kø (mål mot kode først):** «Detaljer / Arbeidstid i dag»: datobytte beholdes, fra/til ikke redigerbar, vis dagsnorm (Kenneth 27.11). Reisevinduet: forslag til tider. **Testpanel** ✅ merget `c4995d4c` (w1 `fix/testpanel-forbedringer` @ `18f947e0`; merknad bevart ved omlasting, fet «Forventet», status `klar` + «Start steg», «Gå til start»; Kontrollør GODKJENT). Kun lokal testflate. **Runde 8** RETUR 4 → RETUR (3 testvilkår, beskrivelse i splitt). **Overtid A** (o13 `fix/timer-overtid-dagskort` @ `0571d626`) RETUR: mobilens prosjektkort endret. **Runde 12** ✅ merget `76206a74` (w1 `fix/timer-runde12` @ `9ea00f8d`; timeraden viser maskin → vare → tillegg → utlegg, «Ingen timerad» egen gruppe; Kenneth Godkjent steg 1, 3, 4). **Ikke deployet.** Kenneth 28.11 vedtok overtid-bytte til timelønn, tillegg krever prosjekt/timerad pr. type, reiseprosjekt kan byttes + B33-forvalg, lederen retter beskrivelse, modalmal — ført i `vedtak-timer-web.md`. **Runde 8** ✅ merget `9ea8bc9c` (w5 `fix/timer-runde8` @ `3b79deba`; Kenneth Godkjent steg 1–4, «ja» til merge). **Ikke deployet.** **Runde 13** (overtid + modalmal + reiseprosjekt, lokaltest `11e99a74`): overtid ✅ merget `3ddc13ec` (o13 `fix/timer-overtid-dagskort` @ `12cf9a26`; Kenneth Godkjent steg 1–4). **Ikke deployet.** Testpanel-r13 ✅ merget `4a3260cb`. Modalmal ✅ merget `6b7d2ceb` (o13 `fix/modal-mal` @ `325e54af`; Kenneth Godkjent steg 5–7 og 11, F1 godtatt). **Ikke deployet.** Runde 13 ferdig; reiseprosjekt ✅ merget `477662d6` (`fix/timer-reise-prosjekt` @ `a067ae8a`; Kenneth Godkjent steg 8–10). **Ikke deployet.** **Runde 14** (tillegg A + reise uten prosjekt, lokaltest `586d5b96`): tillegg A ✅ merget `565d2799` (w1 `fix/timer-tillegg-krav` @ `70eec009`; Kenneth Godkjent steg 1–6). ⚠️ Migrering `20261128120000_tillegg_prosjektkrav` (db-timer) kjøres av Kenneth ved deploy. **Ikke deployet.** Reise uten prosjekt (w5 `fix/timer-reise-uten-prosjekt` @ `b1500373`; Kenneth Godkjent steg 7–14) venter rebase + retur (rediger-vinduet mangler «Uten prosjekt»). Testpanel «Åpne stegets startside» ✅ merget `1ac4d4fc` (o13 `fix/testpanel-start-tekst` @ `c8af67cc`). **Runde 15** (lokaltest `16e41d35`): tillegg V1–V3 ✅ merget `f1416e06` (w1 `fix/timer-tillegg-timerad` @ `906a787d`; Kenneth Godkjent steg 1–3, 5–6; steg 4 avvik = arbeidsrad kan ikke bytte prosjekt på web, fra før). **Ikke deployet.** Reise uten prosjekt (w5 @ `254c57cb`): avvik steg 9–11 → RETUR 3 (byggeplass-forslag, synlig melding; mål utlegg/attestering/prosjektbytte arbeidsrad). Oppfølging: hjelpetekst «Prosjektkortet og telefonen er ikke berørt ennå» fjernes i w1 V4. **Runde 16/17** (lokaltest `b7e59fe0` → `11f2a35e`): tillegg «Ingen» ✅ merget `864ecbe3` (w1 `fix/timer-tillegg-ingen` @ `d1c2316a`); reise/utlegg uten prosjekt ✅ merget `1bb6fe62` (w5 `fix/timer-reise-uten-prosjekt-v4` @ `11f2a35e`, RETUR 3–7b, Kontrollør GODKJENT; Kenneth Godkjent alle 9 steg runde 17). ⚠️ Migreringer db-timer `reise_uten_prosjekt`, `tillegg_uten_prosjekt`, `utlegg_reise_uten_prosjekt` kjøres av Kenneth ved deploy. **Ikke deployet.** Kø: w1 «Valgfritt» + «Føres mot»-kolonne; w5 K3 statusikoner i attestering (Kenneth: alternativ B med hover), K1 påkrevd beskrivelse uten prosjekt, K2 flytt timerad med maskin/vare; firmavalg «hvem attesterer» venter vedtak. **Tillegg «Valgfritt»** ✅ merget `76559952` (w1 `fix/timer-tillegg-valgfritt` @ `d595cccb`; «Føres mot»-kolonne, «Valgfritt», avvisningstekst; runde 18 steg 1–4 godkjent). **Statusikon K3** ✅ merget `6cce078b` (w5 `feat/attestering-statusikon` @ `5128275a`; runde 18+19 godkjent). **«Valgfritt» følger reisen (KØ V5)** ✅ merget `a4c9492d` (w1 `fix/timer-valgfritt-folger-reise` @ `0d8d5c0d`; runde 19 godkjent); ⚠️ ny migrering db-timer `20261130120000_tillegg_reise_uten_prosjekt` kjøres av Kenneth ved deploy. **Ikke deployet.** **Prosjektkort-kobling** ✅ merget `5e9d959a` (w1 `fix/prosjektkort-timerad-kobling` @ `5fa574cf`; tillegg/utlegg fra jobben på jobbens arbeidsrad; runde 20 godkjent; ingen migrering). **Ikke deployet.** **Attesteringskø eierfirma** ✅ merget `7c2d2190` (w5 `fix/attestering-eierfirma-prosjekter` @ `5a559f8c`; runde 21 steg 1–4 godkjent). **Splitt rad timer fra klokka** ✅ merget `ca9f12e7` (w1 `fix/splitt-timer-fra-klokka` @ `57e22498`; runde 21 steg 9 godkjent). Ingen migrering. **Ikke deployet.** Kø: firma kan slå av «Internt arbeid» (Kenneth «ja» 30.11, ikke målt). Splitt-mal = kortene A/B («Del opp») overalt (Kenneth 30.11 «så slipper brukere å lære ny måte i ulike vinduer»): linjer i riktig kort ved deling, prosjekt/byggeplass pr. kort, `splittPause`, angre etter omlasting, én komponent; splitt-vinduet fases ut. w1 beskriver (grunnlag `19947f9c` + Fabel § 4.21 E `ef0c6541`), Fabel snur mobil § 9.6. **«Del opp» redesign** ✅ merget `0346be7d` (w1 `feat/del-opp-c2` @ `248acd19`; én kortmal, delt linje «A x · B y», attestantens «Lagt til av»; Kontrollør GODKJENT; runde 23 godkjent). Ingen migrering. **Ikke deployet.** Gjenstår: Fabel fører § 4.21/§ 9.6; funn 2–10 fra runde 23 ligger hos Kenneth. **Modulsjekk prosjektsider** ✅ merget `a284b321` (w5 `fix/modulsjekk-prosjektsider` @ `37512108`; runde 24 steg 10 godkjent). Ingen migrering. **Ikke deployet.** Oppfølgere (ikke bestilt): `hms.hentDokumenter` mobilsøk, kontrollplan-tegning, kontrakt/psi. **Runde 23-funn + runde 24 steg 1/7/8 (A) + én desimal** ✅ merget `1631ecb0` (w1 `fix/del-opp-funn-r23b` @ `0af09608`, Kontrollør GODKJENT; runde 25 8/8 godkjent). Ingen migrering. **Ikke deployet.** Funn fra runde 25 (ikke bestilt): attesteringsvelgeren mangler interne prosjekter; km/min ikke hos arbeider; attesteringstabellen to desimaler på maskin/Kost; testpanelet kaster ut av merknadsfeltet ved agentNaa-skriving. **Runde 25-funn** ✅ merget `01227073` (w1 `fix/runde25-funn` @ `0dcaf3d5`; attestantens velger med interne, vare én desimal, testpanel-fokus; runde 26 steg 5–6 godkjent). **Prosjekttilgang + desimalregel + runde 26-funn** ✅ merget `899751b3` (w5 `fix/prosjekttilgang-tekst` @ `82a77a4d`), `8093b5dd` (w1 `fix/desimalregel` @ `85605e71`), `bc1b11c7` (w5 `fix/runde26-funn` @ `cb154592`); alle Kontrollør GODKJENT; runde 27 godkjent av Kenneth (steg 9-avviket var testagentens statuslinje). Ingen migrering. **Ikke deployet.** Lav prioritet i BACKLOG: «Rediger arbeid»-feltene to desimaler + arbeideren ser «Prosjektinnstillinger» gråtonet. **Deploy 02.12:** test `6840bf2d` og prod `d902fe78` (release runde 23–27) — alt merget til og med `6840bf2d` er ute; «Ikke deployet» over gjelder ikke lenger for dette. Ingen migrering, ingen OTA. **Runde 28–31** ✅ merget `20ebb14f` (`feat/attestant-del-opp` @ `ccd5d727`, w5: V0 + W-B93 + attestantens «Del opp» + nedtrekk ved knappen) og `ab16a149` (`fix/delt-merke-last-dag` @ `e76b0083`, w1: dagssum B92 + A/B-merke); Kontrollør GODKJENT alle hasher; Kenneth Godkjent runde 28, 30, 31; regel 10 i merge-treet: typecheck 11/11, test 7/7. Ingen migrering. **Deployet 02.12: test `511bb243`, prod `7af1f0c0`** (release-merge av develop `511bb243`; `/version` bekreftet av Kenneth). **Runde 32** ✅ merget `08e26e0e` (w1 `refactor/s0-delt-timerlogikk` @ `c9fdb637`; S0, ingen synlig endring), `9d7b85ba` (w5 `feat/w-b116-eget-kort` @ `df89ffcc`; W-B116, Kenneth «Ja på begge») og `fc045e91` (w1 `feat/testpanel-bla-steg` @ `134f1549`; kun lokal testflate); Kontrollør GODKJENT alle; Kenneth Godkjent steg 1–5; regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Ikke deployet.** **M8** ✅ merget `6d8b42c9` (o13 `fix/m8-kostnad-rett-kort` @ `30025a60`) og **P0** ✅ merget `dda11b08` (`fix/p0-hjem-moduler` @ `0ffb6683`); Kontrollør GODKJENT begge; Kenneth «Ja, merge» for telefontest; regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test + OTA test `06f3b919` (2026-12-03).** **M2 + M1** ✅ merget `580a8e6c` (o13 `feat/m2-m1-status-regler` @ `b54fab3b`; Kontrollør GODKJENT RE-GATE 4) og **R33-H** ✅ merget `75007aa0` (w5 `feat/r33-hjem-moduler` @ `6769ed20`; Kontrollør GODKJENT); begge simulator-testet mot lokaltest (M8/P0 regresjon OK); Kenneth «Ja, merge selv» 03.12; regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test + OTA test `06f3b919` (2026-12-03).** Ikke gjenskapt i simulator: vare på stengt kort uten nett, «Korrigert av», Hjem punkt 5. **R33-F** ✅ merget `2dd69a75` (o13 `fix/r33-forklaring-returnert` @ `b2ff28af`; forklaringslinje på stengt kort når dagen er returnert; Kontrollør GODKJENT; simulator OK); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test + OTA test `06f3b919` (2026-12-03).** **R33-T** ✅ merget `84a20ef6` (w1 `feat/r33-tastatur-trykk` @ `364224ff`; Kontrollør GODKJENT, simulator OK @ `2704f0dd`); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test + OTA test `06f3b919` (2026-12-03).** **R33-B** ✅ merget `3e2439dc` (w5 `feat/r33-web-beskrivelse` @ `a4c2d71f`; web-beskrivelse pr. kombinasjon + web lagrer arvet tekst; Kontrollør GODKJENT; testpanel runde 34+35 godkjent); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test `06f3b919` (2026-12-03).** **R33-A** ✅ merget `4913d560` (w1 `feat/r33-arv-kort` @ `4f67a415`; Kontrollør GODKJENT; simulator OK); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test + OTA test `06f3b919` (2026-12-03).** **R33-K** ✅ merget `abcf811c` (w5 `feat/r33-ramme-last` @ `a0a8aca4`; Fra/Til i «Arbeidstid i dag» som tekst; Kontrollør GODKJENT; testpanel runde 36 godkjent); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test `731bfe9a` (2026-12-03).** **R33-S** ✅ merget `c1b9b10e` (w1 `feat/r33-shared-regel` @ `810c63dd`; telefonen bruker shared-beskrivelsesregelen med effektiv byggeplass i raddialog, Bekreft dag og send-sperre; Kontrollør GODKJENT; simulator OK); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Ikke deployet — krever OTA.** **R33-R** ✅ merget `4e4262be` (w5 `feat/r33-til-retting` @ `b6c79eaf`; egen fane «Til retting» i attesteringen for returnerte dager, uten handlinger; Kontrollør GODKJENT; testpanel runde 37 godkjent); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Ikke deployet.** **R33-P** ✅ merget `27dcc919` (w1 `fix/r33-sendt-dag-avslutt` @ `a8bfdb51`; sendt dag ved Start/Slutt dag: gjenåpne, start likevel, avslutt uten timer; Kontrollør GODKJENT; simulator OK); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test + OTA test `8ec92880` 2026-12-03.** **R33-L** ✅ merget `df54040f` (w5 `feat/r33-l-retur-hel-dag` @ `6d4a14f4`; retur alltid hele dagen, attesterte linjer åpnes, sperre på returned, tekst «til retting» web+mobil; Kontrollør GODKJENT; testpanel runde 37 godkjent); regel 10: typecheck 11/11, test 7/7. Ingen migrering. **Deployet test + OTA test `8ec92880` 2026-12-03.** ⏸ **R33-B** (Be om retur) **PÅ VENT** (Kenneth 2026-12-03 «stopp alt»): w5 `feat/r33-be-om-retur` @ `e0307853`, gate stoppet uten dom, ikke merget; venter spec mot `vedtak-timer-web.md` § Retur av dag punkt 4. ✅ **Upload-signering** merget `42cc52f3` 2026-12-05 (`fix/upload-visningsurl` @ `839cf2a2`, testagent + o13; Kontrollør GODKJENT re-gate 3; mobil simulator OK); ingen migrering. **Ikke deployet** — Kenneth vil ha den på test og prod. ✅ **Tillegg/utlegg på sendt dag (mobil)** merget `5932f83f` 2026-12-05 (fast-forward av o13 `fix/mobil-tillegg-utlegg-sendt-dag`; Kontrollør GODKJENT re-gate H; simulator OK): pull-nettet dekker tillegg og utlegg, 📷-telleren følger vedleggene; ingen migrering. **Ikke på OTA.** 🔎 Kenneths Diett-utlegg 04.12 (mangler på server med bilde) — rotårsak ikke funnet, o13 måler. ⏳ **Bildevisning i sjekkliste** (w1 `feat/sjekkliste-bildevisning` @ `303b2b08`) i re-gate 4. ✅ **R33-F + F1–F6 mobil** merget `7622293e` 2026-12-04 (w1 `fix/r33-fra-til-alltid` @ `e9e5b0bb`, Kontrollør GODKJENT etter én retur, simulator mot lokaltest OK); ikke OTA. Venter Kenneth: S8 («+ Fravær» i dagskort-modus); W-BESK (web) ikke bestilt. R33-S/R33-R/R33-P/R33-L deployet test (api/web `8ec92880`) + OTA test `6daa70b0` 2026-12-03; venter Kenneths telefonprøve før prod.

> ✅ **RUNDE 3 TIMER MERGET 2026-11-27** — `e146308a` (`fix/timer-r3` @ `a58d1d3e`, w1; Kontrollør GODKJENT @ `6f4cf064` og retur 1 @ `a58d1d3e`; Kenneth testet på lokal testflate: pkt 1–3 «ok», «merge runde 3 nå»). Dagskortet: «+ Legg til maskinbruk» pr. bøtte og Varer-blokk med «+ Legg til vare»; maskin føres uten Mengde/Enhet (også i «Legg til timer-rad»); valgfri vare i maskinvinduet lagres på samme timerad. Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7, integrasjon 823 passed. Ingen migrering. **Ikke deployet** (test = `f77306a5`, prod = `c47e5a1d`). Funn → runde 5: varen er ikke koblet til maskinen.

> ✅ **RUNDE 2 TIMER MERGET 2026-11-27** — `cadb7eea` (`fix/timer-runde2` @ `b75bff96`, w1; Kontrollør GODKJENT @ `b75bff96` etter RETUR 1–4; Kenneth testet på lokal testflate: «alt fungerer såvidt jeg kan se»). (b) reise fra 07:00 i dagskortet følger jobben i samme prosjekt (Slutt = Start + kjøretid, «Flytt jobbens start/slutt», også «Til annet oppmøtested»); (c) «Antall timer» i reisevinduet i minutter; «Annet sted» (kursreise på «Internt arbeid», stedet i raden og i attesteringen); R2-1 «Velg kontor»-tekst; R2-4 én «Avslutt»; R2-5 stedet på reiseraden; R2-6 jobb etter minuttnøyaktig reise lagres (3,62 t); V2 alle timefelt for timer-rader og maskin på web, også attesteringen, godtar minutter (`step="any"`; piler går i hele timer — Kenneth valgte ikke kvarter-piler). Vakttester: 15 describe merket «VAKTTEST 2026-11-26 (Kenneth: «alt fungerer såvidt jeg kan se», runde 2)». Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7, integrasjon 75/75 filer. Ingen migrering. **Test kjører `f77306a5`** (deployet av Kenneth 2026-11-27, `/version` OK; sedel 09.11 med maskin, overtid og reise 07:00–10:50 Kontor Tromsø → Kontor Narvik verifisert av Kenneth: «nå ser alt ut til å virke»). Hendelse etter deployen: 500 «too many connections» på `sitedoc_test` — DB-kvotene hevet (test 32, prod 48), se [infrastruktur.md](infrastruktur.md). **Prod kjører `c47e5a1d`** (release develop `9293fce2` → main, deployet av Kenneth 2026-11-27, `/version` OK; verifisert innlogget av Kenneth som Silje, A.Markussen AS, sedel 27.11 med reise 07:00–07:48 / 19:30–20:40, maskin og Overtid 50 %: «timer fungerer nå svært godt»). Mobil uendret (bare web, ingen OTA). Vedtatt videre (ikke bestilt): reise teller ikke mot dagsnormen (behold); helge-overtid står i BACKLOG; maskin+vare i dagskort og hjemreise fra «Annet sted» egne runder.
> ✅ **RUNDE 1 TIMER MERGET 2026-11-26** — `ca2b7bf9` (`fix/timer-runde1` @ `52d4f275`, w1; Kontrollør GODKJENT @ `52d4f275`; Kenneth testet på lokal testflate: «ja, runde 1 virker, merge»). R1 ny jobb som ett kall + skjermen hentes alltid, R3 overtid sier fra når overtidsart med nivå mangler, R7 «+ Reise» i dagskort-modus. Vakttester låst i merge-commiten (VAKTTEST 2026-11-26). `02cf6b0e`: FTD-testen `ftd-reprosess-modus` skrevet om til DL-2 (rød på develop siden 11.11; Kenneth «Ja, skriv om»). Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7, integrasjon 815/0 (sitedoc_o25). Ingen migrering. **Ikke deployet.** Neste Timer-runde venter på Kenneths valg: (b) reise fra 07:00, (c) antall timer i minutter, kursreise «Annet sted» på internt prosjekt (løsning 1 valgt); senere (a) returmarkering pr. kort, (d) lønnsartnavn på deaktivert art, R5.

> ✅ **O26 TIMERLISTE-ALLE-PROSJEKTER MERGET 2026-11-26** — `ef100411` (`fix/timerliste-alle-prosjekter` @ `a52782c0`, o13; Kontrollør GODKJENT @ `a52782c0`). Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7. Ingen migrering. **Ikke deployet** (web-deploy test). Åpent til Kenneth: del C — `syncBatch` gjenskaper en sedel slettet på web når telefonen har den pending (integrasjonstest `o26-gjenoppstandelse.integration.test.ts`); fiks = slettespor på server + mobilsvar, krever migrering. Serverens `projectId` på `dagsseddel.list` står uten kallere.

> ✅ **O25 REISE-KUN-FRA-REISEVINDU MERGET 2026-11-26** — `514afe66` (`fix/reise-kun-fra-reisevindu` @ `9021fe26`, o13; Kontrollør RETUR @ `296151a3` (mobilens forsoning sendte ikke `erReise`), re-gate GODKJENT @ `9021fe26`). Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7. Ingen migrering. **Ikke deployet.** Venter samlet test-deploy + OTA med O21–O24. Åpent til orkestrator: `erReiseLonnsartLokalt` (`timerKatalog.ts`) uten kallere — fjerning krever ordre; overgangsgrenen `dagsseddel.ts:2082` fjernes etter OTA.
> ✅ **O24 REISE-MERKE-UTEN-OPPMOTE MERGET 2026-11-26** — `07d9afb2` (`fix/reise-merke-uten-oppmote` @ `c8050692`, o13; Kontrollør @ `f239d81b` med 2 docs-vilkår, lukket i `c8050692` og verifisert av orkestrator mot diff). Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7. **Ikke deployet.** O21–O24 venter samlet test-deploy + OTA (O22 mobil).

> ✅ **O23 REISE-FRA-SLUTT-I-JOBB MERGET 2026-11-25** — `23f9f8ec` (`fix/reise-fra-slutt-i-jobb` @ `05c454cc`, o13; Kontrollør GODKJENT). Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7. **Ikke deployet.** Kenneth 25.11 «1 nei, 2 ja, 3 nei»: O20 utvides ikke; merke bygget i O24; mobil «Antall timer» forblir tekst (vedtak pkt 30). Sidefunn: «Til byggeplass» uten kjøretid, Start etter Slutt inne i jobben → pkt 24 «kvelden før» 23 t (har forklaring).

> ✅ **O22 REISE-UTEN-OPPMOTESTED MERGET 2026-11-25** — `b37233e8` (`fix/reise-uten-oppmotested` @ `0a7fc689`, o13; Kontrollør GODKJENT). Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7. **Ikke deployet; mobil krever OTA.** Avvik meldt (ikke vilkår): mobil «Antall timer» er tekst, ikke felt — spørsmål til Kenneth; mobil har ingen overlapp-sperre mot annet kort (uendret). O23 pågår hos o13 på denne basen.

> ✅ **O21 REISE-START-I-JOBB MERGET 2026-11-25** — `4abc6187` (`fix/reise-start-i-jobb`, o13; Kontrollør GODKJENT). Regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7. **Ikke deployet.** I kø hos o13: O22 REISE-UTEN-OPPMOTESTED (web+mobil, pågår) → O23 REISE-FRA-SLUTT-I-JOBB (speilregel, Kenneth 25.11 «ja -> jeg tror det er lurt»).

> ✅ **O20 REISE-FLYTT-JOBB + 3D-SKJUL-SNARVEI MERGET 2026-11-25** — `17517eb4` (`feat/reise-flytt-jobb` @ `1abdbbb3`, o13; Kontrollør GODKJENT inkl. integrasjonstest mot sandkasse `sitedoc_gate_o20` — kan droppes lokalt) og `f6aca6df` (`feat/3d-skjul-snarvei` @ `fbb39f0f`, 3D-web; GODKJENT med 7 mutasjonsprøver). Regel 10 begge: typecheck 11/11, web tsc 0, kald build 0, test 7/7. **Ikke deployet.** Observasjoner (ikke vilkår): O20 `finnKantFlytt` filtrerer ikke `utenProsjekt` (billig vakt ved senere arbeid); i18n-ordvalg pl (O20) og ru «Ярлык»/et+de «gjenstander» (3D) kan tas i en i18n-runde. Gjenstår: O20 mobil (eget spor, ikke bestilt).
> ✅ **REGISTRER-DATO + SYSADMIN-IKKE-DEAKTIVERT MERGET 2026-11-25** — `75f36aa1` (`feat/registrer-timer-dato` @ `f969ee95`, w5; Kontrollør retur ett vilkår fr/sq-oversettelse @ `b591e73a`, lukket i `f969ee95`, diff kun fr.json/sq.json verifisert av orkestrator; Kenneth godtok mandag-forslag og «I dag» = i dag) og `644b4e3f` (`fix/sysadmin-ikke-deaktivert` @ `704c1e39`, o13; Kontrollør GODKJENT første runde, rød/grønn stikkprøvd). Regel 10 begge: typecheck 11/11, web tsc 0, kald build 0, test 7/7. **Ikke deployet** — går i test-deploy sammen med FIRMAADMIN-TILGANG og VERKTOYLINJE-IKONER. Åpent (egen ordre ved behov): eksisterende `timer.registrerTimer`/`timer.prosjektkort.registrerTimer` er feiloversatt på fr og sq («tider»).
> ✅ **VERKTOYLINJE-IKONER (topplinja i tegningsviseren: ikoner med hover, raden bryter) MERGET 2026-11-25** (merge `1006e2a7` av `fix/tegning-verktoylinje-bryt` @ `55975317`, w5; Kenneth 25.11 «Bytt lange tekster med hover i topplinjen. behold rene iconer heller»; Kontrollør GODKJENT første runde; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Gjelder SVG/PDF-visningen; dxf-viewer har ikke disse verktøyene (`page.tsx:691`). Ikke sett i nettleser. Ingen migrering. Ikke deployet.
> ✅ **FIRMAADMIN-TILGANG A–D MERGET 2026-11-25** (merge `f5fa26cc` av `fix/firmaadmin-tilgang` @ `5b8bcafd`, w5; Kontrollør GODKJENT første runde med egen negativkontroll for eierfirma-grensen; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7). A: «Alle»/«sist brukte» viser firmaadmin eget firmas prosjekter. B: dokumenter for firmaadmin uten medlemsrad. C: ingen automatisk Byggherre-kobling. D: varer for ansatte i eierfirmaet ved «alle-ansatte» (avvik godtatt: bare eierprosjekter, også oppdater/slett). Firmaadmin må fortsatt legge seg til som medlem for å *opprette* sjekkliste/oppgave (`hentMineFaggrupper`). Ingen mobilkode, ingen migrering. Ikke deployet.
> 🔴 **Prod-data 2026-11-25 (Kenneth kjørte):** kemyrhau@gmail.com fikk aktiv ansattrad i SITEDOC MYRHAUG; raden i A.Markussen (fra 2026-06-05) satt `deaktivert`. Hendelse: et første forsøk deaktiverte A.Markussen-raden alene → Kenneth stengt ute av hele web, fordi `bruker.hentMin` (`bruker.ts:39`) gir `erDeaktivert` uten unntak for sitedoc_admin og `dashbord/layout.tsx:30` da skjuler alt. Rettet med raden i SITEDOC MYRHAUG. Kodefeilen (sitedoc_admin skal aldri regnes som deaktivert) er ikke bestilt — venter Kenneth.
> ✅ **ADMIN-GJEST (sitedoc-admin i fremmed firma ser ikke «Prosjekter i andre firma») MERGET 2026-11-25** (merge `e4fd5839` av `fix/admin-skjul-gjestegruppe` @ `9f711d17`, o13; Kenneth 25.11 «Jeg var innlogget selv i prod, ja til anbefalingen» + tillegg A: valgt gjesteprosjekt nullstilles ved firmabytte; Kontrollør GODKJENT første runde; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Web + mobil, regel `erAdminIFremmedFirma` i `@sitedoc/shared`. Vanlige brukere og admin i eget firma uendret. Ingen migrering. **Test-deploy `718c9025` 25.11, web godkjent av Kenneth:** «bytte av firma fungerer godt. dashbord vises med tilgjengelige prosjekter ->god løsning». Test-OTA ikke bekreftet.
> ✅ **ZOOM-OPPSETT («Rediger tegninger» zoomer mot pekeren, åpner på startutsnitt) MERGET 2026-11-25** (merge `04296d92` av `fix/oppsett-zoom-peker` @ `6dca367e`, w5; Kenneth 25.11 «scroll /zoom mot muspeker er den normale måten på web»; Kontrollør GODKJENT `inbox-orkestrator.md:50225`; regel 10 grønn). Delt `tegningZoomGest` erstatter egen hjulhåndtering i `oppsett/byggeplasser/page.tsx`. DEPLOY-RUNBOK § 2 steg 1 henter nå develop før release-merge. Ingen migrering. **Test-deploy `718c9025` 25.11, godkjent av Kenneth:** «passe utzoomet start, zoom fungerer svært godt». Nye funn ved samme test: 🟡 topplinja i tegningsviseren bryter ikke og klipper knapper på smal skjerm (`tegninger/page.tsx:1794`, ordre VERKTOYLINJE-OVERFLYT til w5); 3D «klikk på objekt → skjules» savnes (koden har i dag egenskapskort med «Skjul», `3d-visning/page.tsx:350`; venter på kontrollspørsmål til Kenneth).
> ✅ **dxf-viewer standard PÅ i prod-compose MERGET 2026-11-25** (merge av `fix/dxfviewer-prod-standard` @ `ebf0fd37`, w5; Kenneth 25.11 etter test av `b9757bc5`: «det fungerer. vi må rette opp prod nå»; Kontrollør GODKJENT `inbox-orkestrator.md:50079`). Ikke i prod før neste release; etter deploy: «Oppdater alle tegninger» pr. prosjekt (DEPLOY-RUNBOK § 2 steg 5). `DWG_MOTOR` i prod uendret (egen).
> ✅ **D2h («↶ Angre del opp») MERGET 2026-11-25** (merge `820a1ee3` av `fix/del-opp-r1-d2h` @ `b82e2fa5`, o13; Kenneth 25.11 «ja, angre del opp»; Kontrollør GODKJENT første runde `inbox-orkestrator.md:49959`, api 1972/1972, web 1742/1742, integrasjon 43/43, negativkontroll 2 røde; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7 med `--concurrency=1`). Ingen migrering. Ikke deployet. Lukker (c) under D2a + D2b: `flyttLinjeTilKort` avviser nå attestert vare i målkortet. Åpent: R1 (bildet rister ved ✕) ikke gjenskapt — venter på nettleser/bredde/zoom fra Kenneth.
> ✅ **dxf-viewer standard PÅ i test-compose MERGET 2026-11-25** (merge `af30cb58` av `fix/dxfviewer-test-standard` @ `54b11b49`, w5; Kenneth 25.11 «Ja» til «skal dxf-viewer stå på permanent på test?»; Kontrollør GODKJENT). Årsak målt: `TEGNING_MOTOR`/`NEXT_PUBLIC_TEGNING_MOTOR` hadde tom standard, så hver vanlige test-deploy slo dxf-viewer av. Prod urørt (målt 25.11: `TEGNING_MOTOR` og `DWG_MOTOR` tomme i `sitedoc-api`/`sitedoc-web`). Åpent 🔴: prod-«Plan 06 MR fallplan alt 01» er egen-motor-SVG fra 08.10; samme fil på test i dag er ezdxf-SVG (`DWG_MOTOR=ezdxf` i test-env) og ser dårligere ut — sammenligning etter deploy.
> ✅ **D2a + D2b («Del opp» side om side, flytt linje mellom kortene) MERGET 2026-11-25** (merge `c1e6b4a3` av `feat/del-opp-d2ab` @ `16509573`, o13; Kenneth 24.11 «bygg o13, D2a + D2b slik skissen viser»; Kontrollør GODKJENT første runde `inbox-orkestrator.md:49765`, integrasjon 26/26 mot engangs-DB; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7 med `--concurrency=1`). Ingen migrering. Ikke deployet. Åpent: (a) flytting mellom kort med samme underprosjekt og byggeplass gir ingen «Korrigert av» (⚠️ i timer.md); (b) `delJobb` legger pausen i del B (eksisterende atferd, egen ordre ved ønske); (c) serveren sjekker ikke vare/utlegg i målkortet for «venter helt», bare klienten (D2f).
> ✅ **A4b (linjevarsel, ukelinjas kontrast, det sorte kortet) MERGET 2026-11-24** (merge `98427663` av `fix/attestering-a4b` @ `3d931390`; Kenneths funn ved test av `c203e501`; Kontrollør GODKJENT første runde; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7 — to røde kjøringer først på `pdfjs-node20.test.ts` (5 s-tidsavbrudd) under last fra lokalt Docker-bygg, samme feil på `c203e501` under samme last, grønn når maskinen var ledig). Ingen migrering. Ikke deployet.
> 🟢 **PROD-DEPLOY 2026-11-24: `f5c9506e`** (main, release av develop @ `4a126ed2`; bygget 21:46Z, `/version` bekreftet av Kenneth). Bærer alt merget 17.–24.11: attestering A1–A4b, reise W12/W15c/O12, O14/O15, selvattestering nei (Kenneth 24.11: «ja, selvattestering skal være av i prod»), språkbytte-race, DOCKER-SLANK del 1. Migreringer (fire) bekreftet i `_prisma_migrations` (finished, ikke rullet tilbake): `20261118120000_selvattestering_nei`, `20261120120000_w12_reise_kortid`, `20261121120000_w15c_reise_kort`, `20261122120000_o12_arbeid_reise_retning`. Dump før deploy: `~/sitedoc-pre-release-20261124.dump` (14 MB) på server-ny; `:rollback`-tagg = forrige prod-image. Innlogget verifisert av Kenneth (innstillinger med «Bygg f5c9506e», attesteringen). Ikke med: DOCKER-SLANK del 2 (`7c5bc9a7`, venter test-deploy). ⚠️ Releasen endrer mobilkode (50 filer siden `2319102e`); **OTA production ikke publisert**.
> ✅ **DOCKER-SLANK del 2 (T3 Next standalone, T4 filtrert api-install) MERGET 2026-11-24** (merge `7c5bc9a7` av `fix/docker-slank-2` @ `99467349`; Kontrollør GODKJENT første runde `inbox-orkestrator.md:49542`; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Web kjører `node server.js` fra standalone-bygget; `sharp` er nå eksplisitt avhengighet av `@sitedoc/web` (var skjult via pnpm-shimmens `NODE_PATH`); api installerer kun `@sitedoc/api...`. Lokalt (arm64): web 5,58 → 1,20 GB, api 3,66 → 2,01 GB. Ingen migrering. Ikke deployet; sharp og `@napi-rs/canvas` på x86-64 bevises ved test-deploy (arkiv-PDF med bilde, DWG/PDF-opplasting, Excel-eksport).
> ✅ **DOCKER-SLANK T0 T1 T2 T5 MERGET 2026-11-24** (merge `7738d63b` av `fix/docker-slank` @ `dfbd098f`; Kontrollør runde 1 VILKÅR pdf-render → runde 2 GODKJENT; regel 10: typecheck 11/11, web tsc 0, kald build 0, test 7/7). `.dockerignore` er tillatelsesliste: `uploads/` (4,4 G brukerfiler inkl. privat/), `.claude`, 3D eksempelfiler, kilder og docs er ute av alle fire imagene; libredwg én kopi; avhengighetsfiler før kildekoden. Første bygg etter merge bygger alt; gevinsten kommer fra andre deploy. Gamle images med brukerfiler ligger på server til Kenneth beslutter prune. Ikke deployet. Neste i samme spor (egen leveranse etter verifisering på test): T3 Next standalone, T4 filtrert api-install, `.next/cache` (978M) ut.
> ✅ **A4 (ukelinja i attesteringen) + språkbytte-race MERGET 2026-11-24** (merge `b69918a9` av `feat/attestering-a4` @ `acd68eb3`: gate RETUR (3 vilkår: prosjektleder fikk dagstall fra andres prosjekter i `regnestykke.dager[]`; frosset snapshot uten `komplett`; foreldet linje i ui-standarder.md) + banneret i detaljen → runde 2 GODKJENT `ae7981c9`; regel 10 ga 6/7 to ganger: race i `i18n-lazy.test.ts` som fantes fra før (fr-testen ventet ikke på `spraakKlart`), rettet i én testlinje `acd68eb3` godkjent av orkestrator; regel 10 deretter typecheck 11/11, web tsc 0, kald build 0, test 7/7. Merge `726f8939` av `fix/i18n-sprakbytte-race` @ `6075e688` (o13, Kenneth «Ja, bestill»): siste språkvalg vinner over treg oppstartslasting; Kontrollør GODKJENT; regel 10 11/11, 7/7). Ingen migrering. Ikke deployet. AM12 (skjerm og server regnet uka ulikt) er lukket for web; mobil `beregnUkeAvvik` teller fortsatt reise (oppfølger, ikke bestilt). Neste hos w5: A5 → A3b.
> ✅ **A1–A3 (attesteringen: gult på dagen og lønnsartmerker, «Prosjekt» med hover og «↳», «Reise under terskel» ved målt verdi) MERGET 2026-11-24** (merge `c76b838d` av `8bbd234d`, gate RETUR (2 vilkår: navn borte når Prosjekt er skjult; merke uten måling) → runde 2 GODKJENT `inbox-orkestrator.md:48880`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen server, ingen migrering. Ikke deployet. Neste hos w5: A4 (ukeregelen, B85) → A5 → A3b.
> ✅ **Plan delt i filer + V22-svar 2 + regler «billigere drift» MERGET 2026-11-24** (merge `70a9a67a` av `docs/fabel` @ `057912f7`: `web-timeforing-plan.md` er indeks, innholdet i `docs/claude/web-timeforing/` (29 filer, null innholdstap målt), kryssreferanser ikke lenker; merge `3b0d68b1` av `0852181a`: Kenneths svar på B53, B79–B85, leveranseoppdeling A1–A5, A3b, H1a–H1c, H1m, T1, U1; `46542625` + `b578bf80`: regler for billigere drift i SAMARBEIDSREGLER § 0.4, § 0b.3, § 0b.6, ordre-anatomi blokk 2 — `46542625` bar bare `.mcp.json`, teksten kom i `b578bf80`). Docs-only. A1–A3 (`feat/attestering-a1-a3` @ `bcde02da`) rebases på den delte planen før Kontrollør-gate. Åpent hos Kenneth: B65–B67, B86, B87, avtaleteksten for anleggsgartnerfaget (B82), resultat av test-deploy av `7a4e8930`.
> ✅ **HM2 («Ny HMS-mal» lagres som oppgave/sjekkliste etter undertypen) MERGET 2026-11-24** (merge `6193665d`, gatet av Kontrollør trinn 2 @ `c2810530`, kald gate 11/11 · webtsc 0 · webbuild 0 · 7/7). Plan versjon 22 med Kenneths svar på B50–B62 merget `6f09096e`; åpne B53-lesning, B65–B67, B79–B85. **D2 kjørt av Kenneth:** `sitedoc_test` 0 endringer (alle felt satt); `sitedoc` 6 HMS-maler i 2 prosjekter utfylt (2 avvik, 2 RUH privat; 2 SJA åpen), etter: alle 17 har undertype og synlighet. Ikke deployet.
> ✅ **K1-S (kontrollplanen viser og kobler ikke private HMS-sjekklister for admin som ikke er HMS-behandler) MERGET 2026-11-23** (merge `1cb0f3d3`, gatet av Kontrollør trinn 2 @ `8c3a508e` etter V1, kald gate 11/11 · webtsc 0 · webbuild 0 · 7/7). Neste i K1: K1-3 (flere sjekklister pr. punkt, migrering Kenneth kjører) hos o13 når ordre gis. Ikke deployet.
> ✅ **HM1 (HMS-maler viser HMS-avvik, RUH og SJA; Meld HMS aktiv i nye prosjekter) MERGET 2026-11-23** (merge `a93be33b`, gatet av Kontrollør trinn 2 @ `33576700`, kald gate 11/11 · webtsc 0 · webbuild 0 · 7/7). Mobil (`HmsMalVelger`) krever OTA. **D3 kjørt av Kenneth 2026-11-23:** `sitedoc_test` 0 mål; `sitedoc` 16 eierløse flyter slettet (Prosessanlegg 8, UNN - prosjekter 8), vakt OK, igjen 0. Konsekvens: Befaringsrapport (BEF) og Godkjenning (GM) i Prosessanlegg står i ingen flyt til en admin kobler dem. K1-S i retur hos o13 (V1: firma-admin med PM-rad `member` mister bygg-kandidater). Ikke deployet.
> ✅ **H3 (bare HMS-behandlerne behandler; private HMS-saker skjult for prosjektadmin som ikke er part) og FG1 (dokumentflyt krever eier-faggruppe) MERGET 2026-11-23** (merge `8a481d48` + `eac32493`, gatet av Kontrollør trinn 2 @ `b353c341` / `4ae75bb4`, kald gate 11/11 · webtsc 0 · webbuild 0 · 7/7). D3 (`relay/d3-flyt-uten-faggruppe.sql`, gatet) venter på Kenneth: test, så prod. Prod har i dag 8 eierløse flyter i Prosessanlegg (12 malkoblinger) og 8 i UNN - prosjekter (4). K1-S neste hos o13; HM1 + tillegg hos w5. Ikke deployet.

> ✅ **SL2 (siden «Slettet og korrigert» for attestant og egne timer; merke i attesteringen) MERGET 2026-11-23** (merge `24a3ed32`, gatet av Kontrollør trinn 2 @ `0d1bebaa`, kald gate 11/11 · webtsc 0 · webbuild 0 · 7/7). Ikke deployet.

> ✅ **P1-2 (PSI-administrasjon via verifiserAdmin) MERGET 2026-11-23** (merge `451ebfbb` av `fac71492`, gate trinn 2 GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ikke deployet. Neste i P1: byttEier/flytt/tegning. **D1 kjørt av Kenneth 2026-11-23:** sitedoc_test 0 mål-flyter; sitedoc 2 HMS-flyter i 2 prosjekter rettet — 11 faggruppe-ledd avsluttet (`periode_slutt`), 9 faggrupper ikke lenger sperret, 2+2 ledd lagt til, `ball_hos_andre` 0. D2 venter på Kenneths utskrift.

> ✅ **H1+H2 (nye HMS-meldinger til HMS-behandlergruppa på systemNokkel; seed setter HMS-malfelt) og SL1 (slettespor på alle sletteveier på returnert dag) MERGET 2026-11-23** (merge `aefa1b0e` av `518d6e0e` og `8f7f863f` av `524b9e7c`, gate trinn 2 GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Neste: H3 (bare behandlerne i HMS-flyt-kortet behandler) og SL2 (siden «Slettet og korrigert»). D1/D2 (SQL) godkjent, kjøres av Kenneth.

> ✅ **P1-1 (deaktivert firma-admin mister tilgang til andres dagssedler) MERGET 2026-11-23** (merge `90532315` av `7d5a83ff`, gate trinn 2 GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Neste i P1: PSI, deretter byttEier/flytt/tegning.

> ✅ **F14 (kanonisk HMS-flyt-seksjon, HF1 nei / HF2 ja, bannere på daterte HMS-delplaner; plan § 4.18 v24 «Slettet og korrigert» med B76 ja / B77 nei / B78 ja, SL1/SL2 bestillingsklare) MERGET 2026-11-23** (merge `506bd876`, docs-only, Fabel). HF2 bygges som H3 (web-timer-o13) etter H1+H2.

> ✅ **F13c + E + F13c-2 (faggrupper, flyter uten faggruppe, «Fjern fra prosjektet», ingen standardflyter, HMS-flyt uten faggruppe-ledd, kontrollplan bare for prosjektadmin) MERGET 2026-11-23** (merge `41a39801` av `a2f0da9d`, gate trinn 2 GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Neste: H1+H2 (`fix/hms-h1-h2`) rebases og gates. Åpent hos Kenneth: D1 (datarettelse i 2 prod-prosjekter med faggruppe-ledd i HMS-flyt), D2 (SJA-backfill).

> ✅ **R1 + B75 (returnert sedel: overlappmelding sier hvor, flytting av egne returnerte linjer, spor ved sletting; dag med bare midnattsdeler «—») MERGET 2026-11-23** (merge `641bcd41` av `f5e412df`, gate trinn 2 GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Åpent hos Kenneth: S1 (visning av slettesporet for leder) og S2 (varer/utlegg i historikken, krever migrering) — anbefalt lagt i F12 D2c.
> ✅ **O19b (+F4: «Dagens ramme» 24:00, «Arbeidstid i dag» uten midnattsdelene på web) MERGET 2026-11-23** (merge `e1eb7ac3` av `1bc42ff5`, gate trinn 2 med vilkår 1 valg (a) GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Bare visning. Ingen migrering. Ikke deployet. Åpent: B75 (dag med bare deler viser prefyll), F3, mobilrunden.
> ✅ **O19 (reise over midnatt deles ved 24:00, kveldsreise, stopp ved feil byggeplass, blå under-terskel-boks) MERGET 2026-11-23** (merge `63e7b8f6` av `be2d733c`, gate trinn 2 med vilkår 1 rettet og GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Kun web; mobil sperrer som før (B1). Ingen migrering. Ikke deployet. Åpent: F2 «Dagens ramme» viser 24:00 som 23:59 (Kenneth «F2 ja», egen liten runde), F3 `reiseRegel` mangler i to API-selects, mobilrunden (pkt 20/23/24; prøv `manuellDag.ts` `T24:00` i Hermes først).
> ✅ **O18 (reise under terskel føres ikke som reise på web; «Lagre oppmøtested», gult hint) MERGET 2026-11-23** (merge `4bc05499` av `8752c67b`, gate trinn 2 GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Kun web; server og mobil urørt. Ingen migrering. Ikke deployet — O17+O18 deployes samlet (Kenneth «ja, deploy samlet etter O18»). Gjenstår: mobil-runden for pkt 20.
> ✅ **O17 (kontorreise «Kontor Tromsø → Kontor Narvik» i kortliste, attestering og eksport; «… fjernes» ved Avslutt) MERGET 2026-11-23** (merge `6ee3b632` av `6695989f`, gate trinn 2 GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Eksport uendret for alt som ikke er kontor↔kontor (Kontrollør 372/384 målt). Ingen migrering. Ikke deployet. Åpent: org-filter i oppmøtested-oppslaget i `rapport.ts` (fantes før O17, egen ordre ved behov). O18 merget `4bc05499`.
> ✅ **O16 (reisevinduet: oppmøtested som ett felt, «Til annet oppmøtested», periodene, R7a/R7b) MERGET 2026-11-23** (merge `0e650523` av `f38ceb94`, gate trinn 2 RETTELSER V1/V2 → re-gate GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Mobilens utfall uendret (web-flagg `medSluttdato`; Kontrollørens rutenett 7850/7850 likt). Ingen migrering. Ikke deployet — O14+O15+O16 deployes samlet (Kenneth «Vent på O 16»). Åpent til Kenneth: funn 1 (kortlisten viser kontorreise som «Fra {prosjekt}», også eksporten) og funn 2 («… fjernes»-tekst ved «Avslutt» når siste dag < start).

> 🟢 **TEST-DEPLOY 2026-11-21: `3fa1bf2b`** (bygget 14:32+01, `/version` og delte tjenester verifisert av Kenneth). Innhold: forenklingen (§ 8.22) + tallformat. Ingen migreringer. Kenneths funn samme dag (plan § 8.22): «+ Registrer timer» skal åpne redigerbart vindu (snur B41 A); maskinvinduet for lite; reiser «koblet feil» (avklares).

> ✅ **O12 reisevinduet etter vedtaksfila MERGET 2026-11-22** (merge `ac0a146c` av `685e533d`, Kontrollør gate trinn 2 runde 3 GODKJENT). Regel 10 kaldt: 5×=0, typecheck 11/11, webtsc 0, webbuild 0, test 7/7. 🔴 Migrering `20261122120000_o12_arbeid_reise_retning` (ADD COLUMN nullable + CHECK) **ikke kjørt** — Kenneth kjører før deploy. Ikke deployet. ✅ **O13 attesteringskolonner MERGET** (merge `72d375ae` av `f7b20897`, re-gate GODKJENT): prosjektnavn i dags-/jobbrad, Reise og Overtid som egne kolonner, full bredde. Regel 10 kaldt: 5×=0, 11/11, webtsc 0, webbuild 0, 7/7. Ingen migrering. Ikke deployet.
> ✅ **O10 MERGET 2026-11-22** (merge `037f6448` av `6e1a40ce`, gate (139) GODKJENT). Retter O8s regresjon: reisevinduet med «Arbeidstid» som før O8; «Bytte til reisetid?» beholder rettede tider; forslagsteksten avrundet. O8 (`fbe4aff2`) står ellers. Regel 10 kaldt: 5×=0, typecheck 11/11, webtsc 0, webbuild 0, test 7/7. Ingen migrering. Ikke deployet. ✅ **O11 MERGET** (`e88e94a5`, gate (140)): varer på prosjekt uten varelager kan endres og slettes, ikke opprettes. Regel 10: 5×=0, 11/11, webtsc 0, webbuild 0, 7/7. Attestering på hold. ✅ `vedtak-timer-web.md` merget (`ce317e12`): reisevinduet står bare der; SAMARBEIDSREGLER har «to sannheter», fast spørsmålsform og smalt «ja». Neste vindu i samme form når Kenneth sier fra.
> ✅ **O7 reise-rad uten maskinseksjon + «Til byggeplass» holder Slutt MERGET 2026-11-22** (merge `99b5b9b2` av `a6eda95f`, gate (137) GODKJENT). Regel 10 kaldt: 7×=0, typecheck 11/11, pnpm test 7/7, kald next build OK. Ingen migrering. Ikke deployet.
> ✅ **O6 reise «Til byggeplass» + beskrivelse ved hover MERGET 2026-11-22** (merge `87272320` av `af35e282`, gate (136) RETUR → re-gate GODKJENT). Regel 10 kaldt: 7×=0, typecheck 11/11, pnpm test 7/7, kald next build OK (første forsøk rødt: TS18047 i af35e282, rettet fe05d356). Ingen migrering. Ikke deployet.
> ✅ **O5 «+ Maskin» trekker fra / overtid deles automatisk MERGET 2026-11-21** (merge `25b40350` av `6e1a792f`, gate (134) RETUR → re-gate GODKJENT). Regel 10 kaldt: 7×=0, typecheck 11/11, pnpm test 7/7, kald next build OK. Ingen migrering. Ikke deployet.
> ✅ **S1 «Slett dagsseddel sletter alt» MERGET 2026-11-21** (merge `d35af35c` av `0108e767`, gate (135) GODKJENT). Regel 10 kaldt: 7×=0, typecheck 11/11, pnpm test 7/7, kald next build OK. Ingen migrering. Ikke deployet. Oppfølger: mobil skjuler ikke slett-knappen på returnert dag.
> ✅ **O3+O4 «Legg til timer-rad» MERGET 2026-11-21** (merge `8b858340` av `3025c96f`, gate (133) GODKJENT). Regel 10 kaldt: install+generate ×4, typecheck 11/11, web tsc 0, kald build 0, test 7/7 (GATE_OK). Ingen migrering. Ikke deployet. Neste: test-deploy (L3b, O1–O4) med testveiledning, deretter L4.
> ✅ **O2 timer rett i jobbskjemaet + klokkefelt MERGET 2026-11-21** (merge `d815c465` av `eac0ca63`, retur før gate (datalist → native klokkefelt), gate (132) GODKJENT). Regel 10 kaldt: install+generate ×4, typecheck 11/11, web tsc 0, kald build 0, test 7/7 (GATE_OK). Ingen migrering. Ikke deployet. Neste: O3+O4 «Legg til timer-rad».
> ✅ **O1 reisevinduet (reisetid/arbeidstid, antall ↔ slutt) MERGET 2026-11-21** (merge `5ec7f1e0` av `f254c332`, gate (131) GODKJENT). Regel 10 kaldt: install+generate ×4, typecheck 11/11, web tsc 0, kald build 0, test 7/7 (GATE_OK). Ingen migrering. Ikke deployet. Neste: O2 timer direkte i jobbskjemaet + tidsfeltene.
> ✅ **L3b underprosjekt i hodet MERGET 2026-11-21** (merge `af91e7e0` av `217a66c8`, gate (130) RETUR (retry etterlot vare) → runde 2 GODKJENT). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ingen migrering. Ikke deployet. Docs-konflikt i planen (L3b-linja) løst i mergen.
> ✅ **L3a jobbskjema MERGET 2026-11-21** (merge `f28b4c4b` av `36ea9a6f`, gate (129) RETUR for to lønnsfeil V1/V2 → runde 2 GODKJENT). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ingen migrering. Deployet test `68e1e637` 2026-11-21. Neste: L3b underprosjekt i hodet.
> ✅ **L2 «Mangler beskrivelse» + sperre i «Send dagen» MERGET 2026-11-21** (merge `7965ffb0` av `5c7493c3`, gate (128) RETUR → runde 2 GODKJENT). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Integrasjon (gate): 511 grønne, kjent rød `ftd-reprosess-modus`. Ingen migrering. Deployet test `68e1e637` 2026-11-21. Målingen av sperrede dager i `sitedoc_test` (`relay/sql/l2-maaling.sql`, bare lesing) kjørt 2026-11-21: 1 sperret seddel, 2 jobber uten beskrivelse.

> ✅ **Maskin uten fra–til i attesteringen og «Del opp» MERGET 2026-11-21** (merge `2ed0259a` av `4b6b1f4b`, gate (127)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ingen migrering. Deployet test `68e1e637` 2026-11-21. Lukker funnet fra gate (126). Merknad gate (127): «Rediger arbeid» viser fortsatt punktum-tall («7.5», «Bruk 8.00t») — hører til ⚠️ i `ui-standarder.md` (attesteringsvisningene).

> ✅ **L1 maskinlista i full høyde MERGET 2026-11-21** (merge `080fce48` av `8da911f3`, gate (126)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ingen migrering. Deployet test `68e1e637` 2026-11-21. Funn (gate 126): maskinradene i attesteringen og «Del opp» har fortsatt fra–til (`RedigerMaskinRad.tsx:95–114`, `KompaktMaskinRad` i `RedigerRadModal.tsx` ~1082–1110) — i strid med § 8.22 punkt 1; egen ordre.

> ✅ **Tallformat på dagssiden MERGET 2026-11-21** (merge `cface3e4` av `b4e4d497`, gate (125) GODKJENT; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). «4.00 t» → «4,0 t», også dagskort-modus (Kenneth «A»). Ingen migrering. Ikke deployet — deployes sammen med forenklingen. Neste: «Del opp» med begge kortene (§ 4.16).

> ✅ **Forenklingen (§ 8.22) MERGET 2026-11-21** (merge `e4b1208f` av `d860d5dc`, gate (123) VILKÅR → (124) GODKJENT `inbox-orkestrator.md:38872`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Åpent til Kenneth: språksjekk av `timer.reiseKort.annetKontorFraIDag` (maskinoversatt); lokal gate-DB `sitedoc_gate123` kan slettes. Neste: timeformat i kortlinjene («4.00 t» → «4,0 t»), så «Del opp» med begge kortene (§ 4.16).

> 🟢 **TEST-DEPLOY 2026-11-21: `310ecf43`** (bygget 10:55+01, `/version` verifisert av Kenneth). Migreringer kjørt mot `sitedoc_test`: `20261120120000_w12_reise_kortid` og `20261121120000_w15c_reise_kort` (`relay/sql/w12-w15c-status.sql` viser begge kjørt; w15c-tellingen før ble ikke tatt). Innhold: w15b, w15c, w15d, w15f, w15g, F68, sumlinja. Ikke i prod. Plan versjon 21 merget (`d3afab8d`): «Del opp» med begge kortene (§ 4.16). Kenneth godkjente dagssiden på test samme dag («dette tilsvarer mine forventninger»). 🟡 Funn, egen ordre etter forenklingen (Kenneth «ja»): linjene i prosjektkortet viser timer med punktum og to desimaler («4.00 t»), kortoverskrift og sumlinje med komma («4,0 t»).

> ✅ **Sumlinja (sum i dag = arbeid + reise, arbeid mot normen står) MERGET 2026-11-21** (merge `c03aa0e6` av `862c6caf`, gate (122) GODKJENT `inbox-orkestrator.md:38615`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Plan versjon 20 (rydding, `0d48eb89`) og § 8.22 merget. Neste: reisens kort uten særregler, maskin uten fra–til i firmavalget dagskort-modus (web) og «Del opp» med begge kortene (§ 8.22). Merknad fra gaten: `de.json` blander «h» og «Std».
> ✅ **w15g (attesteringskortet tekst med ✎, «Korrigert av» hos arbeideren) MERGET 2026-11-21** (merge `4e2680ce` av `926c7727`, gate (120) RETUR → (121) koden GODKJENT `inbox-orkestrator.md:38442`, docs-vilkåret lukket i `926c7727`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering, ingen e-post. Ikke deployet. Neste: sumlinja (totalt = arbeid + reise, § 8.21) hos web-timer-w5; plan-rydding (versjon 20) hos Fabel etter Kenneths svar på fire punkter.
> ✅ **F68 («Rediger arbeid» tømmer ikke byggeplassen) MERGET 2026-11-21** (merge `6ab36520` av `0cb5d282`, gate (119) GODKJENT `inbox-orkestrator.md:38161`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Plan versjon 18 merget (`9e1f220b`): samlet e-post utløses av ✓/↩, B49 hos Kenneth. Neste: w15g når B49 er besvart.

> ✅ **w15f (reisen rettes helt, også prosjektet) MERGET 2026-11-21** (merge `bda2aae4` av `05d6caaa`, gate (117) RETUR → (118) GODKJENT `inbox-orkestrator.md:38059`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Kenneth svarte på w15g samme dag (§ 8.20): kortet tekst med ✎, vinduet er redigering («ja»); én samlet e-post pr. dagsseddel. Neste: F68 (byggeplass tømmes i «Rediger arbeid») hos web-timer-w5 før neste deploy; Fabel versjon 18 (hva som utløser den samlede e-posten), så w15g. Funn ikke bestilt: `utforRedigerSedelRader` holder ikke underprosjekt mot prosjekt; i18n `foresPaa` ubrukt.

> ✅ **w15c (reisens kort på serveren) MERGET 2026-11-21** (merge `a690363d` av `7d4428ea`, gate (115) RETUR → (116) GODKJENT `inbox-orkestrator.md:37880`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). **Migrering `20261121120000_w15c_reise_kort` (bare data) IKKE kjørt** — Kenneth kjører etter w12: `relay/sql/w15c-telling.sql` → migrering → `relay/sql/w15c-gate.sql` (alle 0). Ikke deployet. Kjent: `ftd-reprosess-modus.integration.test.ts` rød på develop (ikke w15c). Neste: w15f (prosjektbytte, pennen på reiselinja) og F68 (byggeplass tømmes i «Rediger arbeid») før neste deploy; w15g venter på Kenneth.

> ✅ **w15d (dagssiden viser reisen) MERGET 2026-11-21** (merge `94fe0b77` av `2ceefe53`, gate (113) RETUR → (114) GODKJENT `inbox-orkestrator.md:37665`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Plan versjon 17 merget (`1997884a`). Neste: w15c (regel + utfylling, data) og w15f (prosjektbytte på reise, pennen i attesteringen); w15g venter på Kenneths svar (pennen på alle linjer i attesteringskortet, snur w10 A1). Funn ikke rettet: målkontorets navn lagres ikke på overføringsraden (teksten er generisk).

> ✅ **w15b (reisevinduet: når, hvor, klokkeslett) MERGET 2026-11-21** (merge `cee0c03e` av `06458834`, gate (112) GRØNN `inbox-orkestrator.md:37405`; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Merknad fra gate til w15c: linja «havner i» under terskel ser bare timerrader (serveren ser også maskin/tillegg/utlegg) — bare visning. Funn ikke rettet: lint `page.tsx:623 totaltimer` (fra før). Neste: w15d etter w15b; w15c venter på Kenneths svar om «Flytt til …» og annet prosjekt.
>
> ✅ **w15a (åpent kort etter «+ Registrer timer») + plan versjon 16 MERGET 2026-11-21** (merge `d5ae514e` av `a2abb1b2`, gate (111) GODKJENT `inbox-orkestrator.md:37219`; Fabels `docs/fabel` @ `e4940458` merget `97fd3a06`, STATUS.md-konflikt løst med begge linjer; regel 10 i merge-treet: typecheck 11/11, web tsc 0, kald build 0, test 7/7). Ingen migrering. Ikke deployet. Funn ikke rettet: de to w15a-skjermbildene er samme fil (docs-presisjon). Åpent til Kenneth: B47, B48 (w15c venter). Neste: w15b bestilt.
>
> ✅ **w14 leveranse 2 (tilbake-knappene utenfor timeføringen TK6–TK26) + ukefeilen MERGET 2026-11-21** (merge `1330e66c` av `f125e113`, gate (110) GODKJENT MED V1 — «Ferdig»-teksten på importsidene — V1 GODKJENT `inbox-orkestrator.md:37205`; koderens Regel 10: typecheck 11/11, test 7/7, kald build; avvik mot branch bare develops plan-docs). Ingen migrering. Ikke deployet. Funn ikke rettet: samme `toISOString`-mønster i rapport, vareforbruk, kalender, kompetanse og «i dag»-feltene (egen sak); russisk `tilbake.tilHms` feiloversatt. Neste: w15a i gate.
> ✅ **w14 leveranse 1 (tilbake-knappene i timeføringen, web) MERGET 2026-11-20** (merge `47b1c2d1` av `74a7b906`, gate (109) GODKJENT uten vilkår; koderens Regel 10: 11/11, kald build, test 7/7; tre identisk med branch). Ingen migrering. Ikke deployet. Neste: w14 leveranse 2 (TK6–TK26). Funn utenfor ordren: prosjektets Timer henter uka med `toISOString()` av lokal midnatt (søndag før med, søndag i uka ute) — egen sak. F1-måling (Kontrollør `inbox-orkestrator.md:36754`): F1 oppstår ikke med nye data via API-et; sletting av timedata i testfirmaet på `sitedoc_test` venter på Kenneths telling.

> ✅ **w3b (maskin = utstyr + antall timer, web) MERGET 2026-11-20** (merge `ed518b7d` av `f03567ce`, gate (108) GODKJENT med V1 — B37-lenken velger sedelens firma — rettet i `f03567ce`; koderens Regel 10 på `71f6e8a4`: 11/11, test 7/7, kald build; tre identisk med branch). Ingen migrering, ingen serverendring. Ikke deployet (test = `6f9d364c`). Kenneth godkjente w3a på test (§ 8.15). Neste: w14 (tilbake-knappene, Fabel v13 § 4.14) venter på B39/B40; w3c etter Kenneths test av w3b. Egen sak: F1 (`sikreKortId` adopterer eldre kort-id-løs maskinrad; serveren avviser forslaget «høyst»; Kontrollør anbefaler serverregel).

> ✅ **w3a (kortet pr. jobb, web + server) MERGET 2026-11-20** (merge `67a4a114` av `70592eec`, gate (107) + retur med uavhengig kald Regel 10 og integrasjon mot engangs-DB fra null: 11/11, test 7/7, integrasjon 446/1 rød (`ftd-reprosess-modus`, som før); tre identisk med gatet hash). Ingen migrering. Ikke deployet. Neste: w3b (maskin = utstyr + timer, B37 A lenke for firmaadmin, B38 A), så w3c. Egen ordre trengs: funn 6 (`flyttTimerRadEco` uten `helJobb` og `rettRadFelt` flytter ikke koblet maskin og vare). Lint rød på develop (api 52, mobil 12, web 13) — egen opprydding.
> ✅ **w12 (reisen i jobbens kort, web + server) MERGET 2026-11-20** (merge `c19cad6c` av `70338d62`, gate (106) med uavhengig Regel 10 og migrering mot engangs-DB fra null: 11/11, test 7/7, integrasjon 440/1 rød som også er rød på `85ff079a` (`ftd-reprosess-modus`); tre identisk med gatet hash). 🔴 **Migrering `20261120120000_w12_reise_kortid` (bare data) kjøres av Kenneth** — telle-SQL (`relay/sql/w12-telling.sql`, skrivebeskyttet) mot test og prod FØR migreringen. Ikke deployet. Neste: w12m (telefonen), w3 (B35 A). Egne ordrer trengs: `flyttTimerRadEco` sjekker ikke `attestertStatus`; `dagsseddel.returner` autoriserer på første rad; `timer.lonnsart.list` for ikke-admin i flere firma.
> ✅ **w10b (én attestering på firmanivå, web) MERGET 2026-11-20** (merge `c0932ac2` av `573249e6`, gate (105) med uavhengig Regel 10: 11/11, tsc 0, kald build 0, test 7/7, integrasjon 157/157; tre identisk med gatet hash). Ingen migrering, ingen OTA. Ikke deployet (w10a + w10b går samlet til test). Neste: w12 (reise i jobbens kort, migrering), så w12m; w3 tar «Ingen byggeplass» på PC (B35 A). Funn som trenger egen ordre: `dagsseddel.returner` (hele sedelen) autoriserer bare på første rad med prosjekt (`dagsseddel.ts:8177`); `timer.lonnsart.list` kaster for ikke-admin i flere firma (`tilgangskontroll.ts:329`).
> ✅ **w10a (attesteringskortet, web) MERGET 2026-11-20** (merge `bc2bd462` av `37413d25`, gate (104) runde 2). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ingen migrering, ingen OTA. Ikke deployet. Neste: w10b (firmaattestering for prosjektleder), deretter w12/w12m (reise i jobbens kort, venter Fabels B34-plan). Oppfølgere: «Rediger jobben»/`splittRadEier` mister beskrivelsen; ukeavvik som merke (M7); telefonens attestering viser ikke «Hva gjorde du?».
> ✅ **w9m (telefonen) MERGET 2026-11-19** (merge `3225e93c` av `653b685d`, gate (103) runde 2). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ingen migrering, ingen EAS. Ikke deployet: w9 + w9m går til test samlet (Kenneth: «Vent på w9m»), så OTA test; prod krever ny app samtidig (B22 A). Neste: testdata (§ 8.7), w6. Åpent: Kontrollørens `sitedoc_w8gate`/`sitedoc_w9gate` slettes på Kenneths ja i Kontrollør-økta; `pauseMin` i `TimerSeksjon` ubrukt (oppfølger).

> ✅ **Web-timeføring w9 MERGET 2026-11-19** (merge `044fac2f` av `2a03afc7`, gate (102)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ingen migrering. Ikke deployet (test = `5823552f`). Synken er strammet (B22 A): w9m (telefonen) bestilles nå, og prod-slipp av w9 krever ny app samtidig. Deretter: testdata (§ 8.7), w6. Kontrollørens merknader: ?-hjelp mangler «Over arbeid»; ingen egen avvisningstest for `forsonDagskort`/`flyttHeleJobben`. Rød `ftd-reprosess-modus`-integrasjonstest er rød også på develop.

> ✅ **Web-timeføring w8 MERGET 2026-11-19** (merge `3026d37b` av `46076897`, gate (101)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet (test = `5823552f`). Plan v6 (w9 maskintak) merget `1f2b2934`; B21–B23 til Kenneth. Neste: kuttet tekst «Uten førerbevis» (Avvik) og «Norm…» (Betegnelse).

> ✅ **Web-timeføring w7 (B15, egne timer) MERGET 2026-11-18** (merge `692ec011` av `30184a2f`, gate (100) runde 2). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. 🔴 **Migrering `20261118120000_selvattestering_nei` må kjøres ved deploy (Kenneth).** Mobilmerket krever OTA (ikke hastende; serveren sperrer). Ikke deployet (test = `52d795f7`). Funn fra w5b: datoen i dagsraden kuttes («man. 16....») ved 1 440 — avventer Kenneth.

> ✅ **Web-timeføring w5b MERGET 2026-11-18** (merge `1aa91654` av `96d9b77f`, gate (99) runde 2). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet (test = `52d795f7`). Neste: w7 (B15, egne timer) — løsning før kode bestilt hos web-timer-w5.

> ✅ **Web-timeføring w2 + w5 og 3D-mobil trykk MERGET 2026-11-17** (merge `1e792946` av `566da356`, gate (97); merge `3ef97e7f` av `1cdc98f2`, gate (96); merge `2347af8a` av `9729c584`, gate (98) runde 2). Regel 10 kaldt for hver: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet (test = `52d795f7`); 3D-trykk går med web-deploy, ikke OTA. Til Kenneth: radtredobling i attesteringen (én jobb = tre rader) og sperre mot retting av egne rader etter B10.

> ✅ **Web-timeføring w1 + 3D-mobil egenskaper MERGET 2026-11-17** (merge `7abb7155` av `f0a35019`, gate (95); merge `86e395c6` av `64f19353`, gate (94)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet (test = `b3dc6ec8`); 3D-mobil krever OTA. Åpent fra w1: årsvelger i prosjektets attestering krever periode i `hentTilAttestering` (ikke bestilt).

> ✅ **3D egenskaper ved klikk (W3/M5 (2)) MERGET 2026-11-17** (merge `59efcf5a` av `2b7d129f`, gate (93)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet (test = `b3dc6ec8`). Neste: 3D-mobil-ordre for appens objektinfo-kort (`IfcViewer.tsx`, felt `grupper`).

> ✅ **3D snittpil MERGET 2026-11-17** (merge `1b3edab6` av `956696ef`, gate (92)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. First Load 3d-visning 332 kB, mobil-viewer 114 kB. Ikke deployet (web-deploy, ikke OTA).

> ✅ **Kort-id d2b-3 MERGET 2026-11-17** (merge `30ca2935` av `87c2e8ed`, gate (91)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet. Neste i specen: d3 (eksport/fakturagrunnlag), d, c2, e.

> ✅ **3D i–v + kort-id d2c-2 + d2b-2 MERGET 2026-11-17** (merger `000f08c1` av `d05af644` gate (88), `338de16a` av `e3b502a5` gate (89), `acc97b70` av `769e9a49` gate (90)). Regel 10 kaldt på samlet merge: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet; d2c-2 krever test-OTA. Neste: d2b-3 (dagsnorm på detaljsiden, vedlegg på utlegg i attesteringen, ukeavvik-tekst, tilgangssjekk `hentForAttestering`/`berikRad`, slett ubrukt kode) — `relay/inbox-kortid-d2b2.md`.

> ✅ **3D-web ORDRE 5 MERGET 2026-11-17** (merge `73ae7b0d` av `c628bd5f`, gate (87)): subpath-import, ?-hjelp i 3d-visning, vakter (scenen alltid i meter; raycast hopper over skjulte). Regel 10 kaldt 11/11, tsc 0, build 0, test 7/7. Ikke deployet. Åpent: `erMm`-grenen i `flyTil` (`tred-viewer-kontekst.tsx:1305-1307`) død og feil — fjernes i neste 3D-web-ordre.

> ✅ **Web laster bare valgt språk MERGET 2026-11-17** (merge `d3b7bfe8` av `bd79053a`, gate (86)). Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet.

> ✅ **3D-web ORDRE 4 MERGET 2026-11-17** (merge `4a5e1663` av `5aa828ca`, gate (85)): zoom-fart etter avstand + objekter langt unna skjult med bryter på web. Regel 10 kaldt: 11/11, tsc 0, build 0, test 7/7 seriell. Ikke deployet. Kontrollørens merknader M1–M4 (mm-modeller, subpath-import, ?-hjelpetekst, raycast mot skjulte) → ORDRE 3D-web 5.

> ✅ **3D-web ORDRE 3 + 3D-mobil kamera MERGET 2026-11-17** (merge `23427bdb` av `48be4d58`, gate (82); merge `5266492e` av `ac5d7e71`, gate (81)+(83)). Regel 10 kaldt på `5266492e`: typecheck 11/11, web tsc 0, build 0, test `--concurrency=1` 7/7. Ikke deployet. M2 (`/mobil-viewer` 92 → 284 kB) lukket: merge `dd415207` av `ee376ee4`, gate (84) — First Load 111 kB, faktisk nedlasting uendret ~1,8 MB gzip (M2 var ingen reell regresjon). 1,5 MB av den er språkfilene i root layout → ORDRE 3D-mobil 6 (Kenneth «ok, kjør»).

> ✅ **Kort-id d2b-1 + 3D-web W1/W4/W2 MERGET 2026-11-17** (merge `80f165cf` av `65389b4c`, gate (77) + Kenneths ja på B1; merge `470f9d57` av `d6d0b453`, gate (79)+(80)). Regel 10 på `470f9d57`: testleddet rødt parallelt-lastet på `pdfjs-node20`-flaken, api alene 204/204 grønt (målt etter push). Ikke deployet. (81) 3D-mobil kamera: Kenneth valgte 2026-11-17 «Ja til begge» (§ 3b) → RETUR 3D-mobil 3.

> ✅ **3D M5 (1) objektinfo fra cache MERGET 2026-11-16** (merge `1dfb6191` av `63fb5bc8`; Kontrollør GODKJENT GATE (78) `inbox-orkestrator.md:30818`). `mobil-viewer/page.tsx` + `ifcRaadata.ts`. Krever web-deploy til test før Kenneth tester på telefon (klikkplan i leveransen). Oppfølger anbefalt av Kontrollør: lagre råfila med fragmentene / hent ved første tapp (mobildata).


> ✅ **Kort-id d2c-1 MERGET 2026-11-16** (merge `274e7fb2` av `c2badc8f`; Kontrollør GODKJENT GATE (75) `inbox-orkestrator.md:30527`). PC: maskin som krever timerad (R24, H12/H13/H15 A) lagres ikke uten koblet timerad; nedtrekk «Timerad» i maskinvinduet; sletting av timerad med maskiner bekreftes og sletter dem i samme transaksjon; timerad med slik maskin kan ikke bli reise eller 0 t. `syncBatch` uendret. Merknad: dialogen viser «—» når maskinlista ikke er lastet (kosmetisk). Ikke deployet.

> ✅ **Sammendraget teller dagssedler med rader (37) MERGET 2026-11-16** (merge av `dc0056b2`; Kontrollør GODKJENT GATE (76) `inbox-orkestrator.md:30504`). Eksportveien (PDF/Excel) teller «Sedler» + Kladd/Sendt/Attestert bare for dagssedler med rader i tabellen; skjermen uendret (spec § 12.8.5). Ikke deployet. Ustabile tester identifisert: `pdfjs-node20` og `bilde-inliner` går ut på tid ved parallell kjøring, grønne med `--concurrency=1`.

> ✅ **Timerapport-PDF kolonner (36) MERGET 2026-11-16** (merge `1bac9f7f` av `f9214e2d`; Kontrollør GODKJENT GATE (72) A1 godtatt + GATE (74) `inbox-orkestrator.md:30179`). Korte kolonner brytes ikke; valgte kolonner tomme for alle rader skjules i PDF (unntak fra B1, kun PDF, Kenneth 2026-11-16); th høyrejustert over tall. Ikke deployet (følger d2a). **Venter Kenneth:** funn 2 — skal sammendragets «Sedler»/statusfordeling i PDF/Excel telle bare sedler med rader i tabellen?

> 🚀 **PROD 2026-11-16:** api/web `85ff903c` (release av develop @ `24c607fd`: kort-id b (30), (31), (32), PDF-eksport (34), a/a2/a3/(25)/(26)); tre migreringer kjørt (`kortid_fravaer_normtak`, `kortid_vareforbruk`, `fravaer_attesteres_av_prosjektleder`). Gate-SQL mot `sitedoc`: 1, 2, 3a, 3b = 0; C = 23 fravær-arter, verdier etter backfill-regelen. Innlogget verifisert av Kenneth. **OTA production** fra main `ac933d8b` (c mobil (33) + (35) «Flytt raden» kollisjonssjekk), update group `c2682d69`. ✅ **(35) MERGET** `d799072e` (GATE (71)). ✅ **d2a MERGET** `274be011` (GATE (73) `inbox-orkestrator.md:30077`) — server/shared, ikke deployet. (36) funn 1 gatet (72) med avvik A1 (th høyrejustert) — venter Kenneth. FTD-testen `ftd-reprosess-modus` rød på develop fra før — uten eier.

> ✅ **Kort-id ordre c (mobil) MERGET 2026-11-16** (merge `5f2004f5` av `4ac20759`; Kontrollør GODKJENT GATE (70) `inbox-orkestrator.md:29792`). Kort-id i mobilens prosjektkort-modus + fraværskort (spec § 8.2, § 11). Ingen server- eller skjemaendring. **Ikke ute:** krever OTA etter at b er i prod. Neste: liten mobilordre «Flytt raden» med kollisjonssjekk; d2a (server+shared, spec § 12.6.1).

> ✅ **Rapport: PDF-eksport med tilbakemelding (34) MERGET 2026-11-16** (merge `e18953e9` av `8c0ca1a2`; Kontrollør GODKJENT GATE (69) `inbox-orkestrator.md:29490`). `pdfEksport` svarer `tomtUtvalg`; klienten viser fil/tomt/feil-linje; `lastNedBase64` i `apps/web/src/lib/pdf-eksport-nedlasting.ts`. Ingen migrering. Ikke deployet; følger b + (31) + (32) til prod. Rotårsak hos Kenneth sannsynligvis mal-raden (vedtatt atferd siden `86a91047`), ikke målt på test.

> ✅ **Rapport: kladd og erstattet (32) MERGET 2026-11-16** (merge `27cf1ac9` av `107422bc`; Kontrollør GODKJENT GATE (68) `inbox-orkestrator.md:28860`). `rapport.ts`: `statusNokkel` (`draft`/`returned` → kladd, `sent` → sendt), `IKKE_ERSTATTET` i `firmaPeriodeRapport`, `sedelUtvalgRapport` og `hentFirmaProsjekterMedTimer`. Bare api, ingen migrering. Ikke deployet; følger b + (31) til prod.

> ✅ **Eksport kun attesterte (31) MERGET 2026-11-16** (merge `ecc2e3c3` av `acfe566c`; Kontrollør GODKJENT GATE (67) `inbox-orkestrator.md:28800`). Eksporten tar som standard bare attesterte rader; avkryssing «Ta med uattesterte» (config v4, ingen migrering). Ikke deployet. Funn O1 (aggregatet teller erstattet-rader) + O2 (kladd = attestert i statusFordeling) → ordre (32).

> ✅ **Ordre b i kort-id-specen (30) MERGET 2026-11-16** (merge `eca8dd1f` av `9e4c9c21`; Kontrollør GATE (65) med avvik A1, GODKJENT GATE (66) `inbox-orkestrator.md:28716`). Kort-id på radene (b1), fravær uten prosjekt + F1 (b2), B10 fravær med tak + F9-sperre (b3). 🔴 **IKKE deployet; to migreringer** (`db-timer` `20261116120000_kortid_fravaer_normtak`, `db` `20261116120200_fravaer_attesteres_av_prosjektleder`) kjøres av Kenneth. Etter migrering: gate-SQL § 3.4 (1, 2, 3a = 0; 3b orientering) og § 11.10.2 C (les fraværsartene, rett tak-merket før attestering — Kontrollør O2). b må i prod før c sendes som OTA. Åpent: K5 bygges i c/d (bare prosjektkort-modus); lønnseksport kun attesterte = Kenneth «ja» 2026-11-16, tolkning A/B venter.

> ✅ **Ordre a2 i kort-id-specen (29) MERGET 2026-11-16** (merge `6bd55753` av `669a20cb`; Kontrollør GATE (63) med retur A1, GODKJENT GATE (64) `inbox-orkestrator.md:28405`). Normregelen i shared `klassifiserArbeidstid` (`bruktAvNorm`), GPS-dag og manuelt kort samme grunnlag, V21-forslaget rettet (B3). Mobil + shared (web V21). Ingen migrering. **Ikke OTA-et/deployet** (a3 holdes til c, F12). Observasjon O1 (godtatt): manuell rad i GPS-pausen gir 0,5 t for lite overtid; dagen går uansett til overlapp-varsel. Eldre atferd 1b (normallinja viker helt ved overlapp) uendret.

> ✅ **Ordre a3 i kort-id-specen (28) MERGET 2026-11-16** (merge `6d611b05` av `2a75866b`; Kontrollør GATE (57)–(61) med retur A1–A5 + B1, GODKJENT GATE (62) `inbox-orkestrator.md:28069`). Lønnsart pr. linje i Bekreft dag (`utils/linjeLonnsart.ts`), velger filtrert på firma og gruppert; fravær bruker ikke normen (B8); «Fravær til» deler kortet (B9). Mobil-only, ingen migrering. **Ikke OTA-et.** Neste i specen: a2, så b (venter F1–F8 i § 11).

> ✅ **Ordre a i kort-id-specen (27b) MERGET 2026-11-16** (merge `ebaba3ec` av `8e97c81a`; Kontrollør GODKJENT GATE (55) + GATE (56)). Overtid på manuelt kort mot døgnets registreringer, overtid av/på med samme knapp, dagskortet med prosjektkort og linjer; maskin/varer pr. linje som før. Mobil — krever OTA til test. Neste i specen: a2 (regelen inn i `klassifiserArbeidstid` + GPS-grunnlag + B3). Åpent: «Betong 3 m3» = to lagrede varelinjer, krever DB-spørring.

> ✅ **Bekreft dag stopper når en valgt dato er sendt mens skjermen står (26) MERGET 2026-11-16** (merge `780f388c` av `f45735a9`; Kontrollør GODKJENT GATE (54)). Mobil — krever OTA til test. Lukker oppfølgeren fra (25).

> 🟢 **PROD-DEPLOY 2026-11-16: `a01ba576`** (main, bygget 00:33Z, `/version` bekreftet av Kenneth). Bærer develop `24d236f1`: (12)–(24) — oppmøtested med perioder/overføring, prosjektvelger, gjestevern, byggeplassfilter husker valg, gjenåpne på kortskjerm, byggeplass følger tegningen, prosjektkort én beskrivelse/aldri to datoer. Migreringer (fem, additive): `20261106120000_task_byggeplass`, `20261112000001_vareforbruk_sheet_timer_id`, `20261113120000_tillegg_utlegg_byggeplass_eco`, `20261115120000_oppmote_perioder`, `20261115130000_oppmote_overforing`. ⚠️ Ikke bekreftet ennå: migrate-utskrift og innlogget sjekk på sitedoc.no. ⚠️ **OTA prod-kanal ikke publisert** — venter telefon-verifisering av (24)+(25) på test.
>
> ✅ **Tillegg og utlegg følger datokortet (25) MERGET 2026-11-16** (merge `0aa1b3ef` av `f07e662c`; Kontrollør GODKJENT GATE (53)). Åpent: oppfølger — vakt når datoen blir sendt mens Bekreft dag står åpen (linja faller i dag til første åpne seddel; målt GATE (53) pkt 4).
>
> ✅ **Én beskrivelse og ett maskin/varer-sett pr. prosjektkort, aldri to datoer (24) MERGET 2026-11-16** (merge `3417d893` av `18baf540`; Kontrollør GODKJENT GATE (52), etter VILKÅR i (50) og (51)). Nattevakt = to datokort; «+ Maskin» forvalg = kortets timer. Mobil — krever OTA til test. Åpent: tillegg/utlegg velger datokort (🟡 Kenneth 2026-11-16, egen ordre); 0-t-rad lagres med tekst (eksisterende atferd, målt GATE (52) pkt 3).
>
> ✅ **Byggeplassfilteret husker valg (22) MERGET 2026-11-15** (merge `467e0e04` av `94e01a2a`; Kontrollør GODKJENT GATE (49) re-gate). Ny innsjekk → GPS → sist valgte → «Velg byggeplass»; «Hele prosjektet» fjernet fra filteret; web-valg overlever sidelasting. Ikke deployet/OTA-et (samles med (18)–(23)). Skjermbilder web tas på test etter deploy. Åpent spor: mobil `hjem.tsx:152/158` bruker `m.active` (finnes ikke) for 3D/PSI-knapp; byggeplass-nøkler feiloversatt «site»→nettsted i genererte språk.
>
> ✅ **Gjenåpne på kortskjermen (23) MERGET 2026-11-15** (merge `eceec8e0` av `3cc79d22`; Kontrollør GODKJENT GATE (48)). Kortskjermen for sendt seddel tilbyr gjenåpne via felles `useGjenaapneDagsseddel`, feil vises synlig, «Se hele dagen (N prosjekter)» med `dismissTo`. Dagskort, syncBatch urørt, ingen migrering. Ikke deployet/OTA-et (samles med (18)–(22)). `relay/timer-dagskort/slett-1311.sql` ikke kjørt (13.11 gjenåpnet av Kenneth).
>
> ✅ **Byggeplass følger tegningen (21) MERGET 2026-11-15** (merge `979cafec` av `d50039b5`; Kontrollør GODKJENT GATE (47)). Uten tegning velges byggeplass direkte; med tegning er chip/rad visning og byggeplass byttes via tegningsvalg; sjekkliste-server bruker `velgTaskByggeplass` (tegningen vinner) og nullstiller punkt ved tegningsbytte uten posisjon; mobil prosjekt-tegning sender `undefined`. **Ikke deployet.** Ikke-blokkerende fra gate: ingen test for `opprett`-grenen/kontrollplan-speiling; mobil oppgave sender ikke `drawingId` til `visByggeplassIkkeValgt` (`oppgave/[id].tsx:948`); gamle klienter kan bytte byggeplass direkte til OTA. Åpne spor: rettighetsparitet web/mobil for lokasjon (Kenneth: eget spor senere); rad utenfor dagsramme — eget spor senere, avvik aksepteres når firmaet har valgt avrunding (Kenneth 2026-11-15).
>
> ✅ **«Byggeplass ikke valgt»-linja (20) + «Hele prosjektet» kun som visningsfilter (20b) MERGET 2026-11-15** (merge `a3e5de2e` av `df47a6da`; Kontrollør GODKJENT GATE (46) + re-gate). Linja `ByggeplassIkkeValgtLinje` (web + mobil, `visByggeplassIkkeValgt` i shared); API identisk med `c8ff679f` (ingen `lokasjonOmfang` «prosjekt»); mobil `TegningVelgerListe` byggeplasser øverst via `byggeplassByttInput`; web `LokasjonVelger` byggeplass uten tegning; chip «—» uten byggeplass. **Ikke deployet.** Åpne hos Kenneth: API-konsistens tegning↔byggeplass (sjekkliste beholder gammel tegning ved byggeplassbytte via API), filter «Hele prosjektet» overlever ikke sidelasting (web), forvalgt første byggeplass i `LokasjonVelger` kan lagres passivt.
> ✅ **Dokumentopprettelse uten gjettet byggeplass (20) punkt 1 MERGET 2026-11-15** (merge `cdf53af4` av `d145fb54`; Kontrollør GODKJENT GATE (44)). Sjekklister/oppgaver/HMS (web `ByggeplassProvider` `opprettByggeplass`/`opprettTegning`, mobil `OpprettVelger`/`OpprettDokumentModal` `kontekstByggeplassId`) opprettes med sist brukt → GPS → ingen, aldri «første»; forvalg i velgeren lagres ikke; tegning kun når byggeplass er satt. **Ikke deployet.** Lukker (18) åpent punkt (a). Åpent: punkt 2 (linja «Byggeplass ikke valgt») venter Kenneths valg A (`lokasjonOmfang="prosjekt"`) eller droppe; observasjoner fra GATE (44): utdatert A1-kommentar i `byggeplass-kontekst.tsx`, mobil `lokasjoner.tsx:379-382` kan lagre `bygninger[0]` i oppstartsvinduet, web `ByggeplassVelger.tsx` uimportert.

> ✅ **Prosjektvelger med byggeplassliste (18) MERGET 2026-11-15** (merge `61b230fb` av `0681105a` = `4b54a491` + RETUR `0681105a`; Kontrollør VILKÅR GATE (42), GODKJENT GATE (43) nederst i `inbox-orkestrator.md`). Mobil `ProsjektVelger.tsx` + web `KontekstChip.tsx`: prosjekter øverst, byggeplasser for markert prosjekt under; trykk byggeplass velger prosjekt + byggeplass; 0 byggeplasser velges direkte; «Hele prosjektet» nederst, kun ved eget trykk. Standardvalg i velgeren: sist brukte → GPS → første (`standardByggeplass.ts`). Bekreft dag/innsjekk/ny timer-rad får kun lagret/GPS (`velgTimerByggeplass`), aldri «første». **Ikke deployet.** Åpent: (a) Kenneth avgjør om `OpprettDokumentModal`/`OpprettVelger` skal bruke verdien uten «første» (anbefalt); (b) egen ordre etter merge: mobil `ProsjektKontekst.tsx:83-90` gjestevern ved firmabytte (Kenneth «ja»); (c) kjent flaky `pdfjs-node20.test.ts`-timeout under last.

> ✅ **Overføringsdag og reiser (17) MERGET 2026-11-15** (merge `22948f5c` av `0539df71` = `df9a2558` P4 dato-felt + `0539df71` P1/P3/ordlyd/P2-hook; Kontrollør GODKJENT GATE (41) nederst i `inbox-orkestrator.md`). Reisekjeden i Bekreft dag ankres i kortet brukeren retter (`sekvenserReisekjede`, `packages/shared/src/utils/reiseKjede.ts`): beregnede naboer følger, rettede står. Overlapp/over midnatt sperrer «Bekreft og lagre» med begrunnelse (`bekreftSperre = "kjedeKonflikt"`) i stedet for stille dropp; amber overlapp-varsel i prosjektkortet (`finnOverlappVarsel`). Målt ankomst fra `arbeidsdag_besok_local` vises ved siden av beregnet, default beregnet. Ordlyd «Til byggeplass»/«Fra byggeplass» (15 språk). Dagskort urørt (vakt 88/88), `syncBatch` urørt, ingen migrering. Ikke deployet; krever `./deploy-test.sh` + OTA. Åpne: skjermbilder før/etter fra DoD ikke levert — verifiseres på telefon etter OTA; målt avreise finnes ikke (`arbeidsdagBesok.ts:74`) → geofence-spec hos Fabel (`docs/fabel` `ec0cefd5`, B1/B9 venter Kenneth); `docs/claude/timer-gps-lag3-4-spec.md` ~:122–126 gir konflikt når `docs/fabel` merges — løses da.
> ✅ **Prosjektvelger + kontoravstand + ukesum (16) MERGET 2026-11-15** (merge `0ec0cc0c` av `2370e71f` = ORDRE (16) + TILLEGG punkt 3–5 + RETUR gate (39); Kontrollør VILKÅR GATE (39), GODKJENT GATE (40) nederst i `inbox-orkestrator.md`). Aktivt prosjekt markert i begge grupper i prosjektvelgeren; «Prosjekter i andre firma» regnes mot valgt firma (web + mobil). Kontor↔kontor: «Rett avstand» med km + kjøretid; manglende kontorpar fylles automatisk ved lesing (én OSRM-matrise pr. firma, 10 min pause, oppretter bare — MANUELL røres aldri). Mobil ukesum/uke/måned på lokal dato; UkeTotalBanner leser på nytt med lista. Ingen migrering. Ikke deployet; krever `./deploy-test.sh` + OTA. Åpne funn: Timer skjult for sitedoc_admin uten ansettelse; død web `ProsjektVelger.tsx`; UTC-dato i oppgave-/sjekkliste-skjema; `dagsseddel.ts:959` fyller ikke manglende par; `recomputeKontorAvstand` (full omregning) har samme overskrivingsvindu. Simulator-funn 6 (dobbel reise på overføringsdag) + 7 (prosjektkort regnes ikke om etter Avslutt) venter Kenneths regel.
> ✅ **Prosjektvalg på tvers av firma (15) MERGET 2026-11-15** (merge `ca50ba1f` av `380d0ea4` = GODKJENT PLAN (15) + RETUR gate (37); Kontrollør VILKÅR GATE (37), GODKJENT GATE (38) nederst i `inbox-orkestrator.md`). Gjesteprosjekt (aktivt ProjectMember uten ansettelse i eierfirmaet) vises i egen gruppe «Prosjekter i andre firma» i web KontekstChip og mobil ProsjektVelger/Hjem (`prosjekt.hentGjesteprosjekter`, shared `erGjesteprosjekt`); web nullstiller ikke gjesteprosjekt ved firmavalg; Timer/Vareforbruk skjult for gjest; Bekreft dag/manuell dag ignorerer gjesteprosjekt som aktivt timerprosjekt (`dagsforslag.ts` `aktivtTimerProsjektId`); `medlem.registrer` sperrer andre ansettelse (FORBIDDEN). Kenneth-vedtak: timer føres mot eget prosjekt; `ProjectOrganization`-kobling urørt. Ingen skjemaendring. **Ikke deployet** (test/OTA venter sammen med (14) + del B). Oppfølgere ikke bestilt: deling av tegning/byggeplass mellom prosjekter (lenke, ikke kopi); telling av timer på koblet-men-ikke-eid prosjekt før evt. fjerning av koblingsregelen; `medlem.sokBrukere` persondata.
> ✅ **Timer firmafilter (14) MERGET 2026-11-15** (merge `089c86e0` av `b0a175ec` = POST (14) + RETUR + TILLEGG + RETUR gate (34); Kontrollør VILKÅR GATE (34), GODKJENT GATE (36) nederst i `inbox-orkestrator.md`). Mobil: timerliste, ukesum, statusbar og konflikt-/avvist-tellere filtreres på valgt firma; push grupperes pr. firma. Ikke-ansatt sperres på alle innganger (+, Start dag, Bekreft dag, GPS-utkast); sedel i annet firma samme dato gir lesbar melding. Server: underprosjekt (ECO) valideres mot firma + prosjekt i tilfoy/oppdater timerrad og maskin, nulles i `syncBatch`; `maskin.tilfoy` sjekker prosjektets firma. sitedoc_admin uten ansettelse får varsel om skjulte timer (web lenke til Admin → Firmaer → Brukere; mobil uten knapp). Ingen skjemaendring. **Oppfølgere (ikke bestilt):** `HjemTimerChip` ikke firmafiltrert; overlevende mutant `sedelIAnnetFirma`-grenen i `bekreft-dag.tsx` (kildevakt bør kreve `handling.type`); `medlem.sokBrukere` (`medlem.ts:930-942`) søker alle brukere på tvers av firma (persondata, egen sak).
> ✅ **Midlertidig oppmøtested via overføring (13) del B MERGET 2026-11-15** (merge `e56430e0` av `5d7950a4` = RETUR (13) del B + GODKJENT PLAN; Kontrollør GODKJENT GATE (35) nederst i `inbox-orkestrator.md`). Tur til annet kontor starter åpen midlertidig kontorperiode, Retur avslutter (kl. 12-regel; samme dag = slettes); «Midlertidig: Kontor X fra dd.mm · Avslutt» i reise-kortet; ingen automatisk sletting; serveren vinner mot firmaadmin; `syncBatch` urørt. ⚠️ **Migrering `20261115130000_oppmote_overforing` IKKE kjørt** — Kenneth kjører på test ved neste deploy.
> ✅ **Reise-kort (13) L2 del A + C MERGET 2026-11-15** (merge `54a2df79` av `acddf047` = POST (13) + RETUR (gate (32)) + TILLEGG del C; Kontrollør VILKÅR GATE (32), GODKJENT GATE (33) nederst i `inbox-orkestrator.md`). Eget reise-kort Tur/Retur på web og mobil (`løsReiseKort`, `packages/shared/src/utils/reiseManuell.ts`), årsak «reise-lønnsart mangler» i Bekreft dag, web reise-spor i `tilfoyTimerRad` med firmasjekk, overføringsforslag i Bekreft dag, `ikkeValgt` sperrer Lagre (Kenneth-vedtak 15.11). Del C: oppmøtested-adressesøk via `sokAdresser` + delt `AdresseTreffliste`, normaliserte varianter ved 0 treff (gjelder også byggeplass). Ingen migrering. Ikke deployet; krever web-deploy + OTA. «Mobil»-bildene i leveransen var web i smal viewport — RN-kortet verifiseres av Kenneth på telefon etter OTA. **Del B (midlertidig oppmøtested via overføring) venter Kenneth:** migrering med åpen midlertidig periode + `kilde`, og «Avslutt/angre» i kortet i stedet for auto-sletting. Kontrollør-oppfølgere (ikke vilkår): stopp variantforsøk ved Geonorge-feil (verste fall 20 s → 5 s); vis treffadressen for auto-geokodet byggeplass-punkt. `geokodAdresse` (Nominatim) har ingen kallere — ikke slettet.
> ✅ **Oppmøtested med perioder (12) L1 MERGET 2026-11-15** (merge `a6ef73ab` av `2fde9130` = POST (12) + RETUR nr. 2; Kontrollør VILKÅR POST (29), GODKJENT POST (31) nederst i `inbox-orkestrator.md`). Ny kjernetabell `OppmotePeriode` (fast/midlertidig/byggeplass) + `OppmotestedAvstand`, delt resolver `løsOppmote` (`packages/shared/src/utils/oppmote.ts`), API `oppmotePeriode`, mobil-cache og web-spørsmål. **Migrering `20261115120000_oppmote_perioder` IKKE kjørt på test/prod** — Kenneth. Ikke deployet; krever migrering + web-deploy + OTA. Åpent: skal byggeplass-perioder gjelde UE-prosjekter (i dag kun firmaets egne)? **Neste:** L2 (reise-kort Tur/Retur via `løsReiseKort`, årsak «reise-lønnsart mangler», web reise-spor, overføring, OSRM kontor↔kontor).
> ✅ **Reise-oppfølger (11) MERGET 2026-11-14** (merge `d1528d43` av `9cbe9d0c` = POST (11) + RETUR nr. 2; Kontrollør GODKJENT POST (26)+(27) nederst i `inbox-orkestrator.md`). Terskel på web-«+ Reise» med Lagre sperret til regelsett er lastet, kjøretid «1 t 35 min», veiledning ved manglende standard lønnsart (egen tekst + lenke for firmaadmin). Ingen migrering. Ikke deployet; krever web-deploy + OTA. **Neste reise-runde (Kenneth 2026-11-14):** (a) web reise-spor — avstand, oppmøtested og `reiseRegel` sendes med fra web-«+ Reise» (egen ordre); (b) ny årsak «reise-lønnsart mangler» i Bekreft dag — i dag forsvinner reise-raden stille når reise-lønnsart mangler eller er tvetydig (`apps/mobile/src/utils/dagsforslag.ts:843`); arbeider får tekst, firmaadmin tekst + lenke til Firmainnstillinger → Reise.

> ✅ **Terskel på manuell reise + redigerbar avstandsliste MERGET 2026-11-14** (merge `2732ac53` av `cdcdc839` = POST (9), merge `3689d6b5` av `2ee42cb6` = POST (10); Kontrollør GODKJENT POST (24)+(25) nederst i `inbox-orkestrator.md`). Ingen migrering. Ikke deployet; krever web-deploy + OTA (mobil). Neste: POST (11) samlet oppfølger (Redesign) — terskel på web-«+ Reise», kjøretid «1 t 35 min», veiledning ved manglende standard ordinær lønnsart (Kenneth 2026-11-14). Kjent funn (ikke vilkår): byggeplass uten punkt som får ny adresse geokodes ikke.
> ✅ **Reise-regelsett veileder + «+ Reise» i Nytt prosjektkort MERGET 2026-11-14** (merge `60ab2442` av `01f14158`, Kontrollør GODKJENT nederst i `inbox-orkestrator.md`): POST (8) punkt 1, 2, 4, 5 + gul GPS-linje. Ikke deployet; krever OTA (mobil). Småting: brutt kommentar `timerKatalog.ts:203-205`.
> ✅ **Firma-katalog på server + sitedoc_admin som firma-admin MERGET 2026-11-14** (merge `1fb9b1fb` av `d80e26c6`, Kontrollør GODKJENT etter RETUR 1 [V1 BAD_REQUEST i docs, V2 splitt-test, V3 (a) synk-overgang], nederst i `inbox-orkestrator.md`): ORDRE (7) punkt 1–6, lukker `sikkerhet.md` § 8o. Ikke deployet; krever OTA (mobil-banner). 🔴 Oppfølger (eier: orkestrator): overgangskonstanten for slakk maskinregel i `syncBatch` (`timer.md`) settes til `false` når OTA-en med reiseskille er i bruk. Ikke bestilt: `validerReiseInvarianter` (synk) godtar `erReise` på enhver lønnsart; timer-splitt kjører ikke maskinkontroll.
> ✅ **Reisetid skilt fra arbeid MERGET 2026-11-14** (merge `87e55bbc` av `7b3dc15c`, Kontrollør GODKJENT etter RETUR 1 [nøytral maskinlinje], nederst i `inbox-orkestrator.md`): «+ Reise», arbeidstimer-overskrift, maskin mot arbeid uten reise, «Send dagen» med reise. Ikke deployet; krever OTA (mobil). ORDRE (7) merget `1fb9b1fb`.
> ✅ **Firma-kataloger fra valgt/sedelens firma MERGET 2026-11-14** (merge `8ece4b34` av `19a549b6`, Kontrollør GODKJENT nederst i `inbox-orkestrator.md`): reise-innstillingen og attesteringsvelgerne sender firma-ID. Ikke deployet (kun web). Åpent hos Kenneth (`sikkerhet.md` § 8o): 1) server-vakt mot fremmed katalog-ID i `redigerSedelRader`/`oppdaterTimerRad`, 2) `eksternKostObjekt.list` utleder firma fra prosjektet, 3) `timer/[id]` sender `sheet.organizationId`, 4) `sitedoc_admin` i `verifiserOrganisasjonTilgang`. Rettet i ORDRE (7), `1fb9b1fb`.
> ✅ **Timer sumlinja teller ikke reise MERGET 2026-11-14** (merge `43eb9c0c` av `555acbd7`, Kontrollør GODKJENT nederst i `inbox-orkestrator.md` etter VILKÅR 1, kun docs): web-sumlinja og trafikklyset bruker `sumlinjeMotNorm` (arbeid uten reise). Ikke deployet (kun web, ingen OTA). Åpent hos Kenneth: «Send dagen» web med reise vs mobil uten; «Arbeidstimer (N t)»-overskrift og maskinlinje i web-kortet teller reise.
> ✅ **Timer spørsmål ved innsending (> 5,5 t uten pause) MERGET 2026-11-14** (merge `99e556aa` av `b0920b40`, Kontrollør GODKJENT nederst i `inbox-orkestrator.md`): modal ved innsending på alle fire veier (mobil dagskort/prosjektkort, web samleside/Send). Ikke deployet. Kjent kant: rader uten Fra/Til teller 0 i brutto. pl-oversettelse ikke QA-et.
> ✅ **Timer reise teller mot 5,5-grensen MERGET 2026-11-14** (merge `3a206848` av `441eee09`, Kontrollør GODKJENT nederst i `inbox-orkestrator.md` etter VILKÅR 1): reisetid teller mot pausegrensen, pausen bæres av arbeid etter 4 arbeidstimer. Ikke deployet. Neste: spørsmål ved innsending av dag > 5,5 t uten pause (Kenneth 14.11 «still spørsmål, aksepter ved bekreftelse»); fastStart beholdes som firmavalg (Kenneth 14.11 «Firma velger b»).
> ✅ **Timer pauseregel + Fra/Til-avrunding MERGET 2026-11-14** (merge `9bb79f37` av `3f10e34b`, Kontrollør GODKJENT nederst i `inbox-orkestrator.md` etter VILKÅR 1, regel 10 re-kjørt): pausen trekkes etter firmaets «Pause etter timer» i arbeidstimer, én pause pr. dag, Fra/Til rundes til 15 min. ⚠️ Deploy: API/web FØR eller samtidig med OTA. Åpent hos Kenneth: dag > 5,5 t uten pause (stopp ved innsending?), reise mot 5,5-grensen, fastStart-tolkning; oppfølger maskin-klokkevindu.
> ✅ **Timer konflikt synlig i lista MERGET 2026-11-13** (merge `0f53386f` av `8bf9d933`, Kontrollør GODKJENT): konflikt-sedel skjules aldri, banner åpner eldste konflikt. Punkt 2 (ramme) lukket som allerede levert (`26c4c7cb`).
> ✅ **Timer plan A MERGET 2026-11-13** (merge `7b43b592` av `65732941`, Kontrollør GODKJENT `inbox-orkestrator.md:22773`, regel 10 rød-kontroll re-kjørt): konflikt løst på web → telefonen beholder usendte tillegg/utlegg/maskin, sedel `pending`, entydig relink ellers «Uten rad». Lokal SQLite-kolonne `paa_server`, ingen servermigrering. Develop-lint `kortTilleggUtlegg.test.ts` rettet. ✅ På telefon: OTA `6088d33b` (`01a1d6e`). Telefontest 13.11 kveld → ordre Redesign `fix/timer-til-ramme-konflikt` (Til = faktisk slutt, ramme fra faktisk start, konflikt-sedel synlig + entall). Åpent: `@sitedoc/api:lint` 51 feil fra før på develop (egen ordre ved behov).
> ✅ **Timer telefontest A/B MERGET 2026-11-13** (merge `9bac6caf` av `58077324`, Kontrollør GODKJENT `inbox-orkestrator.md:22676` + re-gate V1, regel 10 re-kjørt): funn 1–5 (forsoning sender tillegg/utlegg/maskin, kvittering bekreftet + redning + 404-rydding, byggeplass eget prosjekt, «Bruk mobilen» tar `slettet_pc`, maskin/varer følger raden som vant) + konflikt-tekst + vare Endre/Slett. Ingen migrering. ✅ På telefon: OTA `6088d33b` (`01a1d6e`). Egen rydding: RolldownError-støy fra kø-timere i `OpplastingsKoProvider.test.ts` under turbo.
>
> ✅ **Timer tillegg/utlegg på prosjektkortet MERGET 2026-11-13** (merge `6fe2958e` av `5022edcc`, Kontrollør GODKJENT `inbox-orkestrator.md:22357`, regel 10 re-kjørt). ⚠️ Migrering `20261113120000_tillegg_utlegg_byggeplass_eco` **ikke kjørt** — Kenneth: migrering + test-deploy før OTA. Oppfølger: `RedigerRadModal` nuller byggeplass på alle ventende timer-/maskinrader ved attesteringsredigering (siden mai) + vakt i `redigerSedelRader` — egen ordre.
>
> ✅ **Timer mobil F1 MERGET 2026-11-13** (merge `98bb4887` av `e9f45fb4`, Kontrollør GODKJENT `inbox-orkestrator.md:22244`, regel 10 re-kjørt): utlegg og arbeidsdag-peker følger sedelen når den får ny id (én transaksjon) · foreldreløse utlegg reddes ved sync når koblingen er entydig (kun GPS-dager; manuelle har ingen kobling). Åpent hos Kenneth: reddet utlegg på allerede **sendt** sedel havner hos attestanten (Kontrollør anbefaler godta). ⚪ Ikke på telefon: venter OTA testkanal.
>
> ✅ **Timer mobil TELEFONTEST 13.11 MERGET 2026-11-13** (merge `e5aea2f4` av `2399c71e`, Kontrollør GODKJENT `inbox-orkestrator.md:22171` + `:22208`): manuell føring henter dagsnorm ved datobytte, så «Norm fra siste kjente svar» ikke vises med nett · «+ Nytt prosjektkort» blå og større · pågår-kortet viser «Nå: X (siden HH:MM)» fra første besøk, unntatt når besøk 1 = oppmøtestedet eller start på verksted/kontor uten byggeplass (B-9). ⚪ Ikke på telefon: venter OTA testkanal.
>
> ✅ **Timer mobil UTKAST FOR PROSJEKTKORT MERGET 2026-11-13** (merge `1499458a` av `df69aaee`, Kontrollør GODKJENT etter to RETUR-er, gate 3 `inbox-orkestrator.md:22057`): endringer i Bekreft dag lagres lokalt som utkast · «Ikke nå» heter «Fortsett senere» når noe er endret og lagrer i stedet for å forkaste · Timer-lista viser dagen med 0,00 t og gult «Ikke bekreftet», trykk gjenoppretter · «Avslutt uten timer» spør med modal når utkastet har innhold · åpning fra lista henter slutt-GPS og norm som «Slutt dag» (`forberedSluttDag`) · sjekkliste/oppgave mister ikke tekst ved rask tilbake/bakgrunn. Valg 3 (GPS-utkast blir manuelt kort) dekkes kun av test (Kenneth «Ja, bare test»). Kun lokal SQLite (additiv tabell), ingen server/Prisma. OTA testkanal kjørt; telefontestet av Kenneth 13.11 (utkast lagres). Fire nye funn: 3/4/9 i `fix/timer-telefontest-1311`, 5 = spec `tillegg-utlegg-prosjektkort-spec.md` (merget `3d19c81d`). **Kenneth 13.11 «Ja til alle»:** B1–B8 som anbefalt (dagskortet urørt, ingen backfill), B-9 (verksted-start viser bare «Startet på X») som retur på `18fb4db3`, F1 (utlegg/vedlegg re-nøkles ikke i `forsonSedelIdentitet`) rettes før specen. Rekkefølge Redesign: B-9 → F1 → spec (6 commits, migrering kjøres av Kenneth, API før OTA).
>
> ✅ **Timer mobil TILLEGG OG UTLEGG I BEKREFT DAG MERGET 2026-11-13** (merge `3b9e7d0d` av `aee2e4cc`, Kontrollør GODKJENT etter én RETUR, mobil 1241 tester): tillegg og utlegg føres i Bekreft dag og skrives ved Bekreft på første åpne sedel med valgt prosjekt (standard = flest arbeidstimer) · ny stopp når ingen dag er åpen, også ved sendt-race (linjer og kvitteringer beholdes) · tillegg-vedlegg legges etterpå i prosjektkortet (Kenneth 13.11) · mobilens ?-ikon (`HjelpIkon`) med Kenneths tekster ved «Tillegg»/«Utlegg» i Bekreft dag og prosjektkortet, 15 språk · maskin/vare følger raden ved lønnsartbytte (nøkkel uten lønnsart) · sedel uten prosjekt får maskin/vare med radens prosjekt (ingen stille retur). Dagskortet uendret. Migrering kjørt på test 2026-11-13; OTA testkanal `e441b5b1`. Gate-observasjon (ikke RETUR): stoppen gir «Alle dagene er allerede sendt» også når `anvend` returnerer tidlig (ikke ansatt / kilde mangler) — ingen datatap, rettes ved neste berøring. Neste i kø: dagskort (sortering/utplukk til faktura), deretter web-radvisning.
>
> ✅ **Timer mobil DAGSOVERSIKT I RADFORM MERGET 2026-11-13** (merge `cdafad72` av `6538cd5a`, Kontrollør GODKJENT, 13/13 mutanter RØD, mobil 1208 tester): én boks pr. timerad i tidsrekkefølge (fra–til, lønnsart, beskrivelse, maskiner + timer, varer + mengde/enhet), ingen sammenslåing · beskrivelse påkrevd pr. rad (Lagre, Bekreft dag og Send; også på dagskortet, Kenneth 13.11) · redigering pr. rad · flere maskiner pr. rad med egne timer ≤ radens (lagring stopper ved over, appen retter aldri selv) · varer koblet til rad · raden eier prosjekt/byggeplass/underprosjekt, maskin og vare følger ved Flytt · Bekreft dag: maskin/vare registreres pr. rad. **Migrering `20261112000001_vareforbruk_sheet_timer_id` (db-varelager) IKKE kjørt — Kenneth kjører før test-deploy.** **Ikke på OTA.** Oppfølger: lønnsartbytte i Bekreft dag gjør maskin/vare foreldreløse (stopp m/ melding) + stille retur `dagsforslagAnvend.ts:345` — tas i neste leveranse. Kø (Kenneth 12.11): Tillegg/Utlegg i Bekreft dag → dagskort (sortering/utplukk til faktura) → web-radvisning.
>
> ✅ **Timer mobil DEL 5 glemt dag MERGET 2026-11-12** (merge `c9c58aad` av `f647233d`, Kontrollør GODKJENT, mobil 1153 tester): ingen stille sperre i Bekreft dag (egen melding ved delvis lagret, økten lukkes) · sendte datoer vises før lagring · estimert slutt må godkjennes/rettes · estimat kappes ved midnatt · rettet slutt etter midnatt blir eget prosjektkort på neste dato · «Jeg jobber fortsatt» uendret. Dagskortet uendret. **Ikke på OTA.** Testhull M11/M12/M14 (sendte datoer ved delvis sendt, «N prosjektkort», etiketten «Jeg jobber fortsatt») — oppfølger. Neste: dagsoversikt i radform (`feat/timer-dagsoversikt-radform`), plan levert, beslutninger hos Kenneth.
>
> ✅ **Timer mobil, Kenneths test 12.11 del 1–4 MERGET 2026-11-12** (merge av `e8a48baa`, Kontrollør GODKJENT): V21-forslaget også i prosjektkort-visningen · «Ukjent prosjekt» i stedet for ID · SD-nummer fjernet fra visning på mobil (søkbart, web uendret) · overtidsrader med fra–til. **Ikke på OTA.** Gate-merknad M10: ingen test fanger at overtid-delen ikke lagres i kortvisningen — oppfølger. Kosmetisk: lv/sq liten forbokstav. Del 5 (glemt dag: a, c og d godkjent, b avslått; d med tillegg om at delen etter midnatt blir eget prosjektkort) er bestilt hos Redesign på `fix/timer-glemt-dag`. Åpent: UUID-raden `e81e1189…` (Kenneth sletter) og «1 konflikter» (sannsynligvis sedel 08.07).
> ✅ **V22 MERGET 2026-11-12** (`ca757d92`, Kontrollør GODKJENT `1c3a7258`): «Prosjekt · Byggeplass» på web-timeraden — **på test `51a39d8d`** (deployet av Kenneth 2026-11-12), verifisert innlogget av orkestrator på to sendte sedler: sekundærlinja vises per rad (også ulike byggeplasser på samme sedel), tittellinja uten byggeplass, maskinraden beholder « · navn», låst sedel gir `<p>` (ikke knapp). Arvet/ingen/klikk ikke sett på test (ingen åpen sedel; sett lokalt). Gate-notater: klikk/låst variant mangler test (M6/M7 overlevde); mobil `byggeplassForNyRad` (`nyTimerRad.ts:126`) mangler ett-klikk-regelen web har — egen beslutning.
> ✅ **L4-A2T + PDF-1T MERGET 2026-11-12** (`aad87554`, Kontrollør GODKJENT `7b291a99` / `e800a90b`): bare tester. `kjorS1` uten firma måler ikke, rutetest for `oppgaveTilgang` og escape-test for henvisningslinja. Gate-merknadene Q4 (L4-A2) og G1/G3/G7 (PDF-1) er lukket.
> 🟢 **Test kjører `e441b5b1`** (deployet av Kenneth 2026-11-13, `/version` byggTid 08:49): Timer mobil del 1–5, dagsoversikt i radform, tillegg/utlegg i Bekreft dag. OTA testkanal `e441b5b1` (OTA `01a1d45`, publisert 2026-11-13). ✅ Migrering `20261112000001_vareforbruk_sheet_timer_id` kjørt: kolonnen `varelager.vareforbruk.sheet_timer_id` finnes i `sitedoc_test` (målt av Kenneth 2026-11-13). Web timer (Mine timer + sedel 08.11) verifisert innlogget av orkestrator: laster uten konsollfeil, varer/maskiner/tillegg-seksjon vises. ✅ OTA sett på Kenneths telefon (Mer: `e441b5b1 · OTA 01a1d45`); funksjonstest pågår.
>
> 🟢 **Test kjører `397068ea`** (deployet av Kenneth 2026-11-12): V21 verifisert innlogget av orkestrator på web (utkast i Sitedoc Myrhaug, «Internt arbeid» 12.11): rad 15–17 etter normen → «Før som overtid» lagret Overtid 50 %; rad 07–17 → «Del raden» ga Timelønn 07–15 + Overtid 50 % 15–17. PDF-1 verifisert av Kenneth («pdf virker godt»). Mobil-delen (V21 mobil, L4-A, L4-A2, PDF-1 mobil) venter på OTA. Hendelse: timer ga 500 rett etter deployen — `too many connections for database "sitedoc_test"` (zombie-tilkoblinger etter rebuild, samme som 2026-07-09/23); 9 ledige zombier avsluttet av Kenneth, timer svarer igjen. Varig fiks står i [BACKLOG](BACKLOG.md) (`tcp_keepalives_idle` / zombie-rydding i `deploy-test.sh`).
> ✅ **L4-A2 MERGET 2026-11-12** (`187d869f`, Kontrollør GODKJENT `6e6d613f`): S1-banneret måler nå også når Start/Slutt dag-kortet monteres mens dagen pågår (kaldstart, fanebytte); 10/30-min-vakten gjelder pr. app-prosess; testhull K1/K9/K12/K13 lukket. **Ikke på OTA.** Gate-merknad: `kjorS1` uten `orgId` utestet (lav).
> ✅ **PDF-1 MERGET 2026-11-12** (`6db57534`, Kontrollør GODKJENT `c0563328`): sjekkliste-PDF viser alltid «Oppgaver: …»-henvisning under felt med oppgaver; tilleggsvalg «Ta med oppgaver» / «Ta med vedlegg» (begge av) på mobil «Forhåndsvis PDF» og web-utskrift. Én servermotor (`arkiv.rendr`). **På test `397068ea`** (web verifisert av Kenneth); ikke på OTA. Gate-oppfølgerne er levert i PDF-1T.
> ✅ **L4-A MERGET 2026-11-12** (`4ac2cb4a`, Kontrollør GODKJENT `aeb9da48`): byggeplass-besøk gjennom dagen på mobil — besøk 1 fra Start dag, S1-banner «Ankommet ny byggeplass?» når appen går til aktiv (kun med gitt GPS-tillatelse, maks 1/10 min, [Nei] demper 30 min), S2 [Bytt byggeplass] ved siden av [Slutt dag] (nå halv bredde), avreise ved avsluttet dag, rydding etter 14 d. Ny lokal SQLite-tabell `arbeidsdag_besok_local` (ingen synk). **Ikke på OTA.** Beslutningsfunn (Kenneth): S1 måler ikke ved kaldstart eller fanebytte til Timer — anbefalt oppfølger før L4-B. L4-B må tåle dager uten `start_dag`-besøk (dager som pågår når OTA kommer).
> ✅ **V21 MERGET 2026-11-12** (`04f819b9`, Kontrollør GODKJENT `d1eeb830` etter én RETUR): overtidsforslag i dagskortets rad-dialog, web + mobil (Kenneth «1 ja, 2 ja» 12.11). **Web på test `397068ea`, verifisert 2026-11-12; mobil ikke på OTA.** Forslaget vises kun når firmaets overtids-lønnsarter har `overtidsnivaa`; prod-firmaene har det satt (Kenneth 2026-11-12); på test.sitedoc.no har Sitedoc Myrhaug Overtid 50 %/100 % med nivå (skjermbilde Kenneth 12.11). Det var Kontrollørs lokale seed-firma som manglet feltet. L3-B var avhengig av V21 og er nå ublokkert.

# 🔴 TAVLA — hvem sitter hvor

**Eneste skribent: orkestrator.** 🔴 **Føres FRA MÅLING — `git log origin/develop`, `git worktree list`, `git branch -r` — aldri fra hukommelse.**

**Sist ført: 2026-11-15 · develop `467e0e04` · test web: gitSha `a8caf6a9` · OTA testkanal `a8caf6a9` (OTA `01a1e014`, sett på Kenneths telefon 2026-11-15).** Forrige tavle (sist ført 2026-09-23 → 2026-11-05) og coworks kø er flyttet ordrett til [historikk-2026-11.md](historikk-2026-11.md).

| Agent | Worktree | Branch @ hash | Tilstand |
|---|---|---|---|
| **Kontrollør** | `SiteDoc-gate` | detached `6e6d613f` | ⚪ LEDIG — plan A GODKJENT, merget `7b43b592` |
| **Dokumentleser** | `SiteDoc/.claude/worktrees/dokumentleser-docx-b367dc` | `feat/sjekkliste-pdf-oppgaver-vedlegg` `c0563328` (merget `6db57534`) | ⚪ LEDIG |
| — | `SiteDoc/.claude/worktrees/dokumentleser-pdf-blokker` | detached `7334e868` | ubrukt (branch `fix/trpc-errorformatter` slettet 2026-11-12, merget `8b18ae77`) |
| **Redesign** | `SiteDoc-redesign` | `fix/timer-konflikt-web-usendte` `65732941` (merget `7b43b592`) | ⚪ LEDIG |
| **Fabel** | `SiteDoc-fabel` · `SiteDoc-fabel-docs` | `docs/fabel` `3c619872` · `docs/timer-gps-k19-21` `88f310e7` | ⚪ LEDIG — spec tillegg/utlegg på prosjektkortet merget `3d19c81d` 2026-11-13; B1–B8 vedtatt |
| **Dokgen** | `SiteDoc-dokgen` | `feat/arbeidstegning-prod-klar` `954a2ac0` | ikke målt denne runden |
| **Kontrollplan** | `SiteDoc-kontrollplan` | `feat/v17b-soner` `301da63e` | ikke målt denne runden |
| **Mal-Opus** | `SiteDoc-mal` | `feat/mal-7b-standardnavn-vakt27` `eb5af56a` | ikke målt denne runden |
| **3D-web** | app-tre `3d-web-maaling-a15d10` | `feat/3d-egenskaper` merget `59efcf5a` | ⚪ LEDIG — neste: W5/M6 måling |
| **3D-mobil** | app-tre `3d-mobil-maaling-a07340` | `feat/3d-mobil-trykk` merget `3ef97e7f` | ⚪ LEDIG — neste: M6 måling |
| **web-timer-w1** | app-tre `web-timer-w1-2396e3` | S1 `fix/timer-slett-dagsseddel` merget `d35af35c` (w2 `1e792946`) | ⚪ LEDIG |
| **web-timer-w5** | app-tre `web-timer-w5-c80b84` | R1+B75 merget `641bcd41`, O19b merget `e1eb7ac3`, O19 merget `63e7b8f6`, O17 merget `6ee3b632`, O16 merget `0e650523`, O14 merget `50f480c8` (ikke deployet), O12 merget `ac0a146c`, O10 merget `037f6448`, O11 merget `e88e94a5`, O8 merget `fbe4aff2`, O7 `99b5b9b2`, O6 `87272320`, O5 `25b40350`, O3+O4 `8b858340`, O2 `d815c465`, O1 `5ec7f1e0`, L3b `af91e7e0` (O6–O7 deployet `4bfc7a84`; O8 deployet `8dea75dc`; O10/O11/O12 ikke deployet); O9 (returnert dag) og L4 venter | ⏳ W5 |
| **web-timer-o13** | app-tre `web-timer-o13-df1226` | F13c+E+F13c-2 merget `41a39801`; H1+H2 levert på `fix/hms-h1-h2` (rebase + gate neste) | 🟢 AKTIV |
| **Kort-id d2b-2/3** | app-tre `kortid-d2b2-c544cf` | `feat/kortid-d2b3` merget `30ca2935` | ⚪ LEDIG — neste i specen: d3 |
| **Kort-id d2c-2** | app-tre `kortid-d2c2-4fb489` | `feat/kortid-d2c2-mobil` merget `338de16a` | ⚪ LEDIG |
| **Merge** | `SiteDoc-merge` | detached på develop | ⚪ LEDIG |

**Tilstander:** ⚪ LEDIG · 🟠 FERDIGSKREVET (ikke relayet) · 🔵 ORDRE GITT · 🟢 LEVERT · 🔴 BLOKKERT

### 🟡 Funn fra testoppsettet 2026-11-15 (Kenneth satte opp agent-testfirma på test — oppsett i [dev-login-agent.md § Fast testoppsett](dev-login-agent.md))

1. **Områder på byggeplass** — sjekk senere om oppsettet virker som det skal. Kenneth: «vi tar det senere». Ingen eier ennå.
2. **Prosjektlokasjon dupliserer byggeplass-punktet.** Målt: `Project.latitude/longitude` (`schema.prisma:672-673`) brukes kun til vær (`useAutoVaer`, web + mobil) og `LokasjonObjekt` i rapporter; reise-matrisen bruker bare byggeplassens punkt (`reisetidMatrise.ts:106`). Anbefaling: avled prosjektlokasjon fra byggeplassen. Egen ordre, ikke bestilt.
3. **Geokoding av oppmøtested feiler på vanlig skrivemåte.** «sommerfeldtsgate 65, tromsø norge» gir 0 treff; «sommerfeldts gate 65 tromsø» gir treff. Oppmøtested geokoder via Nominatim (`rute-service.ts:82`, `geokodAdresse`), byggeplass via Geonorge med treffliste (`rute-service.ts:156`, `sokAdresser`) — to ulike søk i samme produkt. Meldingen «Fant ingen treff …» (`oppmotesteder/page.tsx:293`) blokkerer ikke lagring, men leses som at adressen ikke kan lagres. Årsak: offisielt gatenavn er «Sommerfeldts gate»; Kartverket og Nominatim krever nær eksakt navn, mens Google normaliserer «-sgate»/«gt.». Kenneth har sett det samme i Xledger. Forslag til Kenneth: oppmøtested bruker samme `sokAdresser` + treffliste som byggeplass, og søket prøver normaliserte varianter når første søk gir 0 treff («gt»/«gt.» → «gate», «…sgate» → «…s gate»).
4. **Vedtak 2026-11-15 (endrer «kun firmaadmin endrer etter første valg»):** den ansatte setter **midlertidig** oppmøtested via overføring i Reise-kortet — Tur til et annet kontor gjør det kontoret til midlertidig oppmøtested (kjøring kvelden før → gjelder fra neste dag; kjøring om morgenen → samme dag); Retur avslutter perioden. **Fast** oppmøtested endres fortsatt kun av firmaadmin, som ser «satt av / når» og kan rette. Begrunnelse (Kenneth): i sesong med mange ansatte kan ikke firmaadmin vedlikeholde personkortene; byttet skjer samtidig som overføringskjøringen. Lagt inn i L2-returen til Redesign.

## 📋 STATUSTAVLE — hvem gjør hva nå (vedlikeholdes av cowork, **målt 2026-09-12**)

🔴 **Forrige tavle sto på 11.09 natt gjennom rundene 74–84** — fem agenter, ~15 ordrer, ingenting
ført. **Tredje gang samme drift** (28.08→07.09 · 07.09→11.09 · 11.09→12.09). **Rotårsak målt:
cowork påsto i ~15 t at dokgen arbeidet uten å kjøre `git branch -r` én gang.** Tavla er coworks
ansvar, måles ved sesjonsstart — den er det eneste som overlever en compact
(SAMARBEIDSREGLER `:610`).

**Målt tilstand nå (verifisert mot git 2026-09-12):**

| Hva | Hash | Merknad |
|---|---|---|
| `develop` | **`758a193a`** | Verifisert `= origin/develop` |
| `main` / prod | **`af0093b8`** | 🔴 **Uendret siden 11.09 — 62 commits bak develop** (git-målt, ikke ~45 som meldt). Ingen release planlagt |
| **test** | `758a193a` | Cowork verifiserte med `/version`. ⚠️ Kan ikke git-verifiseres herfra (`/version` gir HTML, ikke SHA); test≠prod bekreftet via ulik CSS-hash |

🟢 **Ingen åpne fjernbranches** — `git branch -r` viser kun `develop`, `main`,
`redesign/navigasjon`, `wip/diag-exif`, `wip/diag-ko-trigger` (de to `wip/`-ene er umerget MED
VILJE, se under).

🟢 **Gate ved siste måling (cowork-tall):** db 2 · api **457** · pdf 120 · shared **796** · web **223**.

### 🔴 Agentregister — målt med `git branch -r` + `git worktree list` 2026-09-12

⚠️ **Cowork kan IKKE måle worktree-HEAD selv.** Et worktree har en `.git`-**fil** med absolutt sti
til `.git/worktrees/<navn>` i hovedtreet — den stien finnes ikke i coworks sandkasse, så `git`
feiler der. **Cowork kan lese FILER i trærne og kjøre `git branch -r` (delte refs), men ikke
HEAD/branch/status per tre. Det må Kenneth (eller merge-agenten i hovedtreet) kjøre:**

```sh
cd ~/Documents/Programmering/SiteDoc && git fetch -q origin && for w in dokgen kontrollplan redesign mal merge simulator; do p=~/Documents/Programmering/SiteDoc-$w; if [ -d "$p" ]; then echo "$w: $(git -C $p rev-parse --short HEAD) [$(git -C $p rev-parse --abbrev-ref HEAD)] · $(git rev-list --count $(git -C $p rev-parse HEAD)..origin/develop) bak · $(git -C $p status --porcelain | wc -l | tr -d ' ') urene"; else echo "$w: MANGLER"; fi; done
```

⚠️ **`prunable` i coworks `git worktree list` er STØY** — det speiler bare at sandkassen ikke når
stien. **Det betyr ikke at treet kan ryddes.**

| Agent | Worktree | Tilstand | Spor |
|---|---|---|---|
| **kontrollplan** | `SiteDoc-kontrollplan` | 🔴 **STOPPET** — `fix/kontrollpunkt-laasning` | ⚠️ **Duplikat — skal IKKE gjenopptas.** Låsningen ble løst av dokgen (`44487811`, merget runde 85) mens dokgens arbeid lå upushet og usynlig i `git branch -r`. Cowork bestilte samme fiks her; det var coworks feil, ikke kontrollplans |
| **redesign** | `SiteDoc-redesign` | 🟢 **LEDIG** — `515f0fc0` detached (merget commit) | 🟢 **Tre veier ut MERGET runde 97 (`b5b4a490`):** à jour-tilstand (`malbygger.firmaarkiv.oppdatert`), papirkurv-retur (retur-sti fra `usePathname()`, whitelistet mot open redirect), sperre-lenker (til dokumenter/kontrollplan). `mal.ts` urørt (bygget fra data i lista → api stille). Bevisste valg: mal-filter i papirkurv **avvist** (kolliderer med «Tøm papirkurv»-telling), HMS-lenke **ufiltrert** (lokalt søk, ikke URL-drevet). Tidligere: typefilter på SiteDoc-fanen + rollestyrte bunntekst-lenker **merget runde 94 (`ecd390c6`)**: klient-typefilter (`arkiv-fane-filter.ts`), `kanRedigereFirma`/`kanRedigereSitedoc` fra `autoriserMalTilgang`, forklarende tom-tilstand. `bibliotek.ts` kun `select` (`kategori`/`domene`), ingen serverfilter. api 465→468 (+3 rediger-signal), web 223→228 (+5 typefilter, m/eksklusjons-asserts). 🟢 **Synliggjøring + bekreftelse (#1/#2/#3/#17) MERGET runde 96 (`da23361f`, `c03c2d1a`):** `versjonerBak`/↻ i mallista, sperrelenker, avslutt-bekreftelse, og `OppdaterFraHovedmalModal` på BEGGE prosjekt-↻ (`MalListe.tsx` + `MalBygger.tsx`) — ikke på firma←SiteDoc (`malarkiv/page.tsx` urørt, tilsiktet: bytte der er trygt). api 468→473 (+5, alle i `prosjekt-livssyklus-gate.test.ts`). Scope-avvik godkjent av cowork (mal.ts +5 `copiedFromOrgTemplate`, teller kun i mallista, ingen web-test). 🔴 **Nytt funn IKKE fikset: `faneWhere` (`firmamal.ts:64-77`) mangler negativkontroll — egen runde.** Forrige: fjern Rapportmaler-flata runde 90 (`71202903`) |
| **dokgen** | `SiteDoc-dokgen` | 🟢 **LEDIG** — `04341d18` detached (merget commit) | 🟢 **Avslutt-gaten måler arkivets ferskhet MERGET runde 97 (`62381fc4`, løsning B):** nyeste `updatedAt` på `Checklist`+`Task` (via `template.projectId`, `deletedAt: null`), tre feilveier (`arkivMangler`/`arkivUtlopt`/`arkivForGammelt`), `utloperVed=null`=aldri. 🔴 **Målte coworks `Activity`-premiss FEIL og stoppet:** `sjekkliste.ts`/`oppgave.ts`/`hms.ts` skriver ingen `Activity`-rad → valgte `updatedAt`. api 473→478 (+5). Tidligere: iOS-forhåndsvisning av arkiv-PDF **merget runde 93 (`75d9e70d`)**: `allowingReadAccessToURL` på WKWebView-source (Android-propene var no-op på iOS), `onError`/`onHttpError` → feil-overlay som stopper spinneren, `kilde` fortsatt ren `useMemo([filUri])`. 2 i18n-nøkler. 🟢 **GATE OPPFYLT 13.09: Kenneth bekreftet PDF-forhåndsvisningen virker på fysisk iPhone.** 🟢 **`arkiv.lokalFallback` (foreldreløs, 0 kode-kallere) SLETTET × 15 språk, MERGET runde 96 (`d363ef25`, `b08035ad`).** `shared` stod på 814 gjennom slettingen — ingen test leste nøkkelen. Tidligere: auto-kollaps runde 91 (`758ea071`). 🟢 **Runde 96 var ren i18n → ingen OTA.** |
| **mal-Opus** | `SiteDoc-mal` | 🟢 **LEDIG** — `a66c18f4` detached (merget commit) | KB6 v2 Planting (10 felter/3 faser) **merget runde 93 (`c3a92b7a`)**. 🟢 **Gatet av KENNETH 13.09** («gjennomgått og godkjent … bilder kontrollert mot telefon»), **ikke av fabel** — Kenneth er produkteier, ikke let etter et fabel-svar. 🟢 **NS 4400-tråden lukket som PRINSIPP** (MAL-METODE §7a: NS-standarder refereres med utgave/år, ordlyd gjengis aldri) — KB6 trengte ingen innholdsendring, ikke gjenåpne per mal. create-only bekreftet på merge-resultat. Også: MAL-METODE §7/§7a docs-branch merget samme runde. 🟢 **LEDIG også etter unik-indeks-runden (95, `fe3e2ed6` merget).** 🔴 **`feat/mal-kc31-revisjon` venter fortsatt på Kenneths innholdsgate.** Tidligere: KA7 + KB2 + KB4 v2 (runde 86) |
| **merge-agent** | `SiteDoc-merge` | 🟢 **LEDIG** — `merge-restart` @ develop `b5b4a490` | Runde 97 sist: merget dokgen (`62381fc4`, arkivgate-ferskhet) FØRST, så redesign (`b5b4a490`, tre veier ut) på toppen — i18n-mergen ren, begge nøkkelsett verifisert intakt (dokgen +4, redesign +5 pr. språk), all JSON parser. Gaten verifisert i kode: `updatedAt` på `Checklist`+`Task` (ikke `Activity`), `deletedAt: null`, tre distinkte feilveier, `sitedoc_admin`-nødutgang uendret. `mal.ts` bekreftet IKKE i redesigns diff. api 473→478 (+5 livssyklus-gate), øvrige stille (db 2 · pdf 120 · shared 814 · web 228), kald web-bygg grønn. 🔴 **Web-deploy samles.** 🔴 **Migreringen fra runde 95 (`20260913140000_firmaarkiv_unik_indeks`) venter FORTSATT på Kenneths deploy — prod-dry-run-kravet står under.** 🔴 **OTA-gjeld runde 91 (kollaps) + 93 (iOS-PDF) — én OTA dekker begge.** |
| **simulator** | `SiteDoc-simulator` | ⚠️ **UTE AV DRIFT** — `bc3efdca` detached | Se «To trær som trenger et vedtak» under. Ikke i coworks 12.09-tabell, men treet finnes |
| **deploy** | `SiteDoc-deploy` | 🟢 **LEDIG** — `4d00e94f` detached | Ingen ordre |

🔴 **`SiteDoc-mobil-device` er BORTE** — sto foreldreløs 11.09, er ikke lenger i `git worktree
list`. Fjernet fra registeret.

🟡 **Lærdom (runde 92, KB6 trukket tilbake):** en teknisk ren mal-branch er IKKE klar for merge —
maler har en **innholdsgate hos fabel** i tillegg til kodegaten. Cowork skal ikke bestille merge av
`seed-bibliotek.ts`-runder før fabel har gatet innholdet. KB6 gatet teknisk (create-only, én fil),
men innholdet (NS 4400-detalj i Plantekvalitet) var ikke avklart. *(KB6 senere gatet av Kenneth selv 13.09 og merget runde 93.)*

🔴 **Lærdom (runde 93/94, inbox-overskriving):** cowork overskrev `relay/inbox-merge.md` med en ny ordre
FØR den forrige var meldt ferdig — ordren (rettighetsmatrisen) forsvant uten å ha vært kjørt.
**Regelen som følger: en inbox-fil overskrives ALDRI før forrige ordre er meldt ferdig.** Er den ikke
meldt, er den enten fortsatt aktiv eller tapt — begge krever at cowork spør, ikke skriver over.

🔵 **Rettelser fra runde 93 (ført så de ikke gjentas):** coworks ordre sa «KB6 v2 Grasdekker» —
**KB6 er Planting; Grasdekker er KB4** — og oppga base `652cdbda`, mens faktisk merge-base var `4564d4ed`.
Merge-agenten målte begge og rettet commit-meldingen til «Planting».

### 🔴 Åpne tråder uten eier (målt 12.09)

- 🔴 **`firmamal.ts:64-77` `faneWhere` mangler negativkontroll (åpen etter runde 94):** firmaarkiv-fanens SERVERfilter er aldri bevist med en feil-type-rad. Egen runde — eksisterende flate
- 🔴 **`firmaadmin → SiteDoc-arkiv *les*` uttrykt men ikke wiret (åpen, nå mer aktuell):** cellen finnes i `autoriserMalTilgang`, men kallstedet `bibliotek.hentStandarder` er ikke strammet. Modalen leser arkivet oftere nå (runde 94), så strammingen haster mer. Egen runde
- ~~**Forhåndsvisning + flervalg i papirkurven**~~ — ✅ levert av dokgen + merget runde 85 (`652cdbda`), inkl. slett-vakt på levende kobling som løste låsningen
- **Arkivredigering med versjonering (= redesign steg 3)** — fabels designnotat `arkivredigering-designnotat-fabel-2026-09-12.md` + `MAL-PLAN.md` + KB4-ordre committet `docs/redesign/`/`docs/claude/` (runde 86). 🔴 **Versjonspublisering er egen runde:** ingen versjonsrader for maler finnes i dag (kun tellere — `BibliotekMal.versjon` er `String "1.0"`, `OrganizationTemplate.version` er `Int`). Krever ny tabell etter `DrawingRevision`-mønsteret (`schema.prisma:961-973`) + skjemaendring **Kenneth gater**
- 🟢 **Pilotsjekk «Hent fra arkiv» — DEKKET I UI, DB-måling ikke ført (runde 89):** Kenneth har lånt inn alle seks NS 3420-malene inkl. KD1 i Sitedoc Myrhaugs firmaarkiv, **verifisert i UI.** ⚠️ Sluttmålingen i DB er ikke kjørt skriftlig. Prosjektadmins tapte direkteimport fra NS 3420-biblioteket (tilsiktet vedtak) er dermed dekket i praksis
- 🟢 **`@@unique` på `OrganizationTemplate(organizationId, laantFraBibliotekMalId)` LEVERT + merget runde 95 (`ebda4946`, mal-Opus `fe3e2ed6`):** DB-garantien mot dobbelt-lån er på plass. Duplikatene ryddet av Kenneth på test 13.09 (`DELETE 3`, negativ kontroll `(0 rows)` ×2), så blokkeringen fra runde 88 er opphevet. `@@index([laantFraBibliotekMalId])` beholdt ved siden av (revers-oppslag + `SetNull`-cascade — det sammensatte kan ikke betjene det). Krav (b) i «stille tomhet» oppfylt. 🔴 **KREVER DEPLOY MED MIGRERING** (`20260913140000_firmaarkiv_unik_indeks`, ren `CREATE UNIQUE INDEX` — ingen DELETE/ON CONFLICT, FEILER HØYT på duplikater). Se prod-krav under
- 🔴 **NYTT FUNN (runde 95): integrasjonstester kjøres ikke av CI og har ingen kjørerutine.** Gjelder hele `*.integration.test.ts`-suiten, ikke bare den nye indeks-testen. Målt: `apps/api/package.json:12` har `test:integration` som script · `apps/api/vitest.config.ts:13` ekskluderer `*.integration.test.ts` fra `pnpm test` · `.github/workflows/ci.yml:56` kjører **kun** `pnpm test`. `firmaarkiv-unik-indeks.integration.test.ts` er merket «cowork-gatet», men ingen rutine gater den. mal-Opus kjørte den selv med negativ kontroll (droppet indeksen → rød), så vi VET at den biter i dag — men fra og med merge er den stille. **Samme klasse som «stille tomhet»: en test som aldri kjøres er ikke en vakt.** Eier: ikke tildelt
- 🔴 **PROD-KRAV NESTE RELEASE (runde 95): prod har egen database og kan ha egne duplikater.** `20260913140000_firmaarkiv_unik_indeks` er `CREATE UNIQUE INDEX` og **stopper prod-deployen midt i** (BUILD → MIGRATE feiler høyt) hvis `-d sitedoc` har dobbelt-lånte firmamaler. **Samme dry-run + rydding som ble kjørt mot test 13.09 må kjøres mot `-d sitedoc` FØR migreringen når prod.** Dry-run: `SELECT "organization_id","laant_fra_bibliotek_mal_id",count(*) FROM organization_templates WHERE laant_fra_bibliotek_mal_id IS NOT NULL GROUP BY 1,2 HAVING count(*)>1;` — må gi `(0 rows)` før deploy
- 🔴 **Kundeansvar for NS-verifisering har ingen flate (åpen etter runde 93):** MAL-METODE §7a punkt 5 sier ansvaret skal plasseres «ÉN gang sentralt (bruksvilkår/onboarding/last ned avvik), aldri per sjekkliste». **Den sentrale plasseringen finnes ikke ennå — prinsippet er skrevet, ingen flate håndhever det.** Samme form som «stille tomhet». **Eier: ikke tildelt.**
- ✅ **RETTELSE (runde 93): `arkiv.rendr` STØTTER oppgave** (`arkiv.ts:46` håndterer oppgave eksplisitt, kaster kun når prosjekt-kontekst mangler). Coworks tidligere påstand om at den kaster for oppgave (`arkiv.ts:51`) var utdatert. Sjekkliste + oppgave deler samme `ArkivPdfForhandsvisning`; HMS går gjennom de to skjermene. **Ikke bestill «oppgave-støtte i arkiv.rendr» — den finnes**
- 🔴 **Mobil-rendering av auto-kollaps utestet (åpen etter runde 91):** `apps/mobile/.../UtfyllingSeksjoner.tsx` rørt, men `apps/mobile` har ingen testharness (BACKLOG §153). Sømmen er dekket i `shared` (`seksjoner.test.ts`, 12 tester). Kollaps-oppførselen på mobil er ikke verifisert i app
- 🔴 **Kenneth gater undertittel-nivået visuelt (åpen etter runde 91):** undertittel er nå egen foldbar seksjonsgrense (flat form). Krever test-deploy for visuell godkjenning
- 🔴 **Gammel URL → redirect ikke verifisert ende-til-ende (åpen etter runde 90):** `/dashbord/[prosjektId]/maler` er nå en `redirect()`. `/dashbord/*` er auth-gatet, så uautentisert `curl` fanges av middleware før redirecten — agenten kunne ikke teste e2e. `redirect()` er samme mønster som eksisterende legacy-redirecter i prod, og kald bygg kompilerte sidene, men det er ikke sett virke. **Verifiseres ved neste test-deploy (Kenneth/fabel).**
- 🔴 **Fabels designgate mot «Hent fra arkiv»** — mockupens fire nøkkeltilstander må verifiseres mot flaten. Krever at test er deployet
- 🔵 **Notert: `KD1 – Utendørsbelegg` har `verifisert = f`** — to prosjekter bygger sjekklister på et ikke-verifisert utkast. Ikke rutet
- ⚠️ **Klient-hintet «Allerede lånt» er fane-skopet** (akseptert, runde 88): gjenbruker tabellens liste per fane. **Server-vakten er den fulle gaten på tvers av faner** — hintet er kun UX
- **Bug: `ProsjektBibliotekValg` orphanes** ved firmamal-sletting — verifisert, ikke rutet til agent
- **Prod ligger 62 commits bak develop** — ingen release planlagt
- 🔴 **NYTT FUNN runde 96 (ikke fikset): slett-sperren har en TREDJE grunn — `iKontrollplan`** — som peker til kontrollplanen, ikke papirkurven. De to andre sperregrunnene fikk sperrelenke i denne runden (#3); denne mangler lenke til stedet som opphever den. Egen runde
- 🔴 **NYTT FUNN runde 96 (ikke fikset): papirkurv-lenken mangler mal-filter** — lenken fra slett-sperren peker til papirkurven, men uten filter på malen. Krever `useSearchParams` i `papirkurv/page.tsx` slik at brukeren lander på riktig mals dokumenter. Egen runde
- 🔴 **NYTT FUNN runde 96: den ekte løsningen på ↻-risikoen er diff/merge, ikke full erstatning** (`firmamal.ts:765`, merket «backlog» i koden). Bekreftelsesmodalen (#1-runden) **kjøper tid, den fjerner ikke årsaken** — full objekt-tre-erstatning foreldreløser dokumentdata. Egen større runde
- 🔵 **RETTELSE runde 96: «Avslutt prosjekt»-flaten fantes fra `36dc3029` (06.09).** De tre «neste runde»-kommentarene i `prosjektoppsett/page.tsx`/`EksportSeksjon.tsx` var STALE og er rettet av redesign. **Cowork (og BACKLOG-funn #17) leste kodekommentarer som gjeldende tilstand** — koden er fasit, ikke kommentaren

### 🟢 Trærne har IKKE driftet — målt, ikke antatt

**Spørsmål (Kenneth 11.09): «plutselig er de driftet? bør vi migrere dem?»**

| Måling | Svar |
|---|---|
| `pnpm-lock.yaml` i hovedtreet | **7. september**, uendret i git siden |
| Lockfil i dokgen · kontrollplan · redesign · merge | **7. september — identisk** |
| Urene filer i alle fem trær | **0** |

🟢 **Ingen migrering nødvendig.** Avhengighetene er i takt, trærne er rene, og hver ordre starter
med `git fetch` + ny branch fra `origin/develop`. **`pnpm install` i gate-kommandoen blir en no-op.**
**At et tre står 15 commits bak spiller ingen rolle — det er urene filer som ville vært problemet.**

### ⚠️ To trær som trenger et vedtak

**`SiteDoc-simulator`** — 382 commits bak, lockfil fra **4. september** (eldre enn hovedtreets 7.).
🔴 **Skal den brukes til røykliste, må den oppdateres og `pnpm install` kjøres først** — ellers
måler den en app fra en annen tid. **Som den står, er den ute av drift.**

**`SiteDoc-mobil-device`** — mappa finnes med `node_modules`, `.git`-fila peker på
`.git/worktrees/SiteDoc-mobil-device`, **men treet står IKKE i `git worktree list`.**
🔴 **Registreringen er borte; mappa står igjen som foreldreløs.** Den har **ingen `pnpm-lock.yaml`**.
**Den tar plass og kan forvirre neste cowork. Rydding krever Kenneths ord — cowork sletter ikke.**

### 🔴 PROD-AVBRUDD samme kveld — Entra client secret utløp 3. sept

Microsoft-innlogging på web lå nede i **prod i fire døgn** før noen oppdaget det. **Funnet av en
gate satt av en helt annen grunn.** Ingenting varslet. Full hendelse, de fire lookalike-GUID-ene i
Azure og kontinuitetsrisikoen (begge appregistreringer i en privat tenant, én admin):
[sikkerhet.md](sikkerhet.md).

⚠️ **Gaterekkefølgen «Microsoft først, feiler den stopper alt» var riktig av gale grunner** —
cowork fryktet sin egen PKCE-linje. Den var uskyldig; gaten fanget en utløpt secret i stedet.

### ⚠️ `pnpm lint` kan ikke bli grønn på web — cowork har gatet på et umulig steg

To agenter rapporterte uavhengig at web-lint feiler på **forhåndseksisterende** gjeld på
develop-baselinen, i filer ingen av dem rørte. **Cowork har likevel lagt `pnpm lint` som siste
steg i hver gate-kommando hele dagen.** 🔴 **Et gate-steg som aldri kan passere, lærer agentene å
ignorere gaten.** Tallene spriker (65 mot 107 rapportert) — **selve gjelden er ikke målt.**
Ført i [BACKLOG](BACKLOG.md); lint står ikke som blokkerende steg før baselinen er ren.

🔴 **Sporfordeling (Kenneth-vedtak 2026-08-31, [SAMARBEIDSREGLER § Arbeidsform](SAMARBEIDSREGLER.md)):**
**kontrollplan = PLAN-sporet** (masterplanens neste punkt, røres ikke av feltfunn) ·
**dokgen = FUNN-sporet** (feltfunn, ellers BACKLOG) · **simulator = måling og røykliste**.
Kun 🔴-blokkerere avbryter plan-sporet.

> 🔴 **REGISTERET MÅLES, DET HUSKES IKKE** (Kenneth-krav 2026-09-06). Kjør før hver
> statusrapport og hver ny ordre:
>
> ```sh
> git fetch origin -q --prune && git worktree list && git branch -r
> ```
>
> | Signal | Betyr |
> |---|---|
> | Branch i treet, ingen commits | 🟡 Ordren er TATT, agenten koder |
> | Treet på `develop`/detached | 🟢 Ledig — ordren er ikke tatt |
> | Branch på origin, ikke ancestor av develop | 🟢 Levert, venter merge |
>
> **«Branch finnes i treet» er det eneste målbare signalet på at en agent jobber** — cowork kan
> ikke se agentøkter, bare Kenneth kan. ⚠️ **En ordre er ikke RELAYET før Kenneth har limt den.**
> «Skrevet» og «gitt» er to tilstander, og tavla skiller dem. Cowork påstod agentstatus tre
> ganger 06.09 uten å måle: to ganger sto agentene ledige fordi ordren aldri var relayet, én gang
> var øktene borte.

| Agent | Spor | Worktree (målt) | Tilstand | Neste ordre |
|---|---|---|---|---|
| **merge-agent** | 🟢 **LEDIG** | `SiteDoc-merge` @ `2b235e8a` [merge-restart] | **33 runder.** I synk med develop. Runde 33: to brancher, null filoverlapp, testtall målt api 328→330 · pdf 110→113 (de to api-testene kom fra `tegningsmarkorer.test.ts`, ikke forutsett i coworks ordre men matcher diffen) | **Runde 34:** rebase + merge `feat/innboks-skjerm`, og docs-commit i hovedtreet |
| **dokgen** | 🟡 **I ARBEID** | `SiteDoc-dokgen` @ `8ff106ec` [fix/web-google-state] | `fix/google-doed-implisitt-vei` merget (`24505fbd`). 🔴 **Målte coworks premiss FEIL og meldte imot:** native Google brukte allerede code+PKCE med verifisert `state`. Cowork sluttet fra responsformen; agenten leste `expo-auth-session`s kildekode. Tidligere: byggeplassfilteret (9 kopier → 1, 3 bugger) | 🔴 **`fix/web-google-state`** — Google-tilbyderen i web mangler `state` (`checks ?? ["pkce"]`); Microsoft har linja, Google har den ikke. **Konsollens «SiteDoc» er web-klienten, ikke mobil** |
| **kontrollplan** | 🟡 **ORDRE GITT** | `SiteDoc-kontrollplan` @ `a0048f3b` detached — **6 bak, må oppdateres** | `fix/tegning-forvrengning` merget (`2b235e8a`). 🔴 **Fant at rotårsaken ikke var der cowork pekte:** `preserveAspectRatio="none"` er en no-op i normaltilfellet; strekket oppstår kun når `Drawing.imageWidth/Height` er `null`. Holdt `packages/pdf/src/tegning.ts` urørt → frossen baselinetest grønn | 🔴 **Nå-rapport reisetid** (`na-rapport-reisetid-2026-09-07.md`) — A.Markussen-krav med frist denne måneden. **Måling, ingen kode, ingen branch.** ⚠️ **Derfor gir treet ingen «ordren er tatt»-signal** — den eneste kvitteringen er hans melding |
| **redesign** | 🟡 **ORDRE GITT** | `SiteDoc-redesign` @ `b1bba893` detached | Dedikert innboks-skjerm: hele den aktive lista med søk/filter/sortering. 🔴 **Korrigerte coworks SQLite-antakelse** — sjekkliste/oppgave har ingen SQLite-speiling, kallene er nett-baserte. Gjenbrukte dokgens delte predikat uten utvidelse (ingen femte kopi). ⚠️ **Bygget på develop FØR runde 33** (hans testtall api 328/pdf 110) — må rebases | 🟠 **`fix/oppgave-vedlegg-paritet`** — oppgave sender `file://` rått til server (funn C kun i sjekkliste). **Tre koblede deler**, kan ikke gjøres halvt. *Innboks-skjermen levert og merget (`341cb26f`)* |
| **simulator** | 🟢 **LEDIG** | `SiteDoc-simulator` @ `bc3efdca` detached | — | Ingen |
| **deploy** | 🟢 **LEDIG** | `SiteDoc-deploy` @ `4d00e94f` detached | — | Ingen |
| **fabel** | ⏸ **STOPPET RENT 06.09 ~96 % bruksgrense** | — | **Alle bestillinger besvart, ingen halvferdige leveranser.** Døgnet: SJA-signaturrunder · FL-designlås + tilgangs-revisjon etter Kenneth-overstyring (stoppside, aldri 404) · grensekrav-ordvalg · trafikklys-etiketter · sekvens-frigivelse tatt imot. 🔴 **Åpne poster han peker på til neste økt:** trinn 3-gaten (PDF-atferdstest) · Kenneths gate på AG-systemteksten · FL/timeprosjekt-kost-sjekkene · **Proadm-eksportfila fra A.Markussen** | Neste økt — Kenneth avgjør om han skal fortsette utover grensen |
| ~~fabel (gammel rad)~~ | — | — | **SJA-signaturrunder lukket 06.09** — designlås over fire dokumenter + mockup, ordre skrevet. Alle tre nå-rapport-funn tiltrådt. Tidligere: modulhierarki-notatet komplett 31.08 | **Designgate på skjermbilder** når redesign leverer. Usendt fra cowork: `fabel-nav-gating-modellen.md` · `fabel-eksport-arkivering.md` |

⚠️ **`origin/wip/diag-exif` og `origin/wip/diag-ko-trigger` er umerget MED VILJE** —
`__DEV__`-logging, skal aldri merges. De dukker opp i hver `branch -r`-måling; **ikke tolk dem som
ventende arbeid.**

### 📋 Feltfunn-liste (B — funn samles, blir ikke ordrer på minuttet)

Kenneth melder som før; cowork fører her med alvorlighet. **Kun 🔴 avbryter plan-sporet.**
Kontrollspørsmål: *kommer noen ikke videre uten dette?*

🟠 **FUNN 2026-09-07 (Kenneth, test på enhet) — «Forbered til offline» forbereder bare tegninger.**
Menyvalget i `Mer` dekker **tegninger**. **Oppgaver, sjekklister og HMS er ikke med.**
🟢 **Samsvarer med koden:** redesign målte 07.09 at `sjekkliste/oppgave.hentForProsjekt` er
nett-baserte tRPC-kall, og at SQLite-katalogene dekker timer/maskin/vær/byggeplass — ikke dokumenter.

🔴 **To ting skiller lag her, og de må ikke slås sammen:**
- 🟢 **Opplastingskøen er robust offline** — målt samme kveld: bilde tatt i flymodus nådde serveren
  da telefonen kom på nett. **Den delen holder det den lover.**
- 🔴 **Dokument-TILGANG offline gjør det ikke.** Kenneths test virket fordi dokumentet var **åpnet
  før** han gikk offline. Et dokument han ikke hadde åpnet, ville ikke vært nåbart.

⚠️ **Løftebrist-klassen:** et menyvalg som heter «Forbered til offline» lover mer enn det gjør.
Samme form som `nb.json:2218` («arkivert og skrivebeskyttet»), `hms.ts:207-209` og innboks-pila.
🔴 **CLAUDE.md sier «Mobil-appen MÅ fungere offline» — ufravikelig.** Avviket mellom regel og kode
er reelt og udokumentert til nå.

**Ikke ordre.** Alternativene spenner fra å presisere etiketten (billig, ærlig) til å speile
dokumenter i SQLite (stort, berører sync-modellen). **Kenneth-beslutning, egen sak.**

🟡 **FUNN 2026-09-07 (cowork-måling) — åttende kopiklasse, halvlukket.** Redesign trakk
`formaterNummer` + `MedUtheving` ut til `apps/mobile/src/components/dokumentliste/DokumentRadHjelpere.tsx`
og migrerte `sjekkliste/index.tsx`. **Fire kopier står igjen:** `(tabs)/hjem.tsx:100` ·
`hms/index.tsx:43` · `oppgave/index.tsx:65` · `oppgave/[id].tsx:88`.
🔴 **Dette er nøyaktig formen byggeplassfilteret hadde** — en delt modul opprettet, migreringen
stanset ved første kallsted, og resten driftet fra hverandre til tre av ni var ødelagte.
**Ordren var riktig avgrenset; oppfølgingen er coworks, ikke agentens.** Egen ordre, funn-sporet.

🟢 **LUKKET SAMME DØGN — `a076236f`, ni kopier → én kilde, tre bugger borte.**
`apps/api/src/services/byggeplassFilter.ts` bærer regelen alene. Testen fanget dessuten en stille
atferdsendring uttrekket ville innført (tom streng måtte forbli falsy). **Historikken under står
fordi den forklarer hvorfor gaten trenger å måle mønstre, ikke bare filer.**

🔴 **BYGGEPLASSFILTERET VAR NI KOPIER — TRE AV DEM ØDELAGTE (målt 2026-09-06, dokgen).**
Regelen «et objekt uten byggeplass gjelder der du står» er håndspeilet ni steder i `apps/api`
over **to former**: via tegning (`drawing: { byggeplassId }`, 4 kopier) og direkte
(`byggeplassId`, 5 kopier). 🔴 **Tre av via-tegning-kopiene mangler tredje ledd** —
`oppgave.ts:168`, `hms.ts:213`, `hms.ts:373`. **En oppgave eller RUH på en PROSJEKT-tegning
forsvinner fra lista når en byggeplass velges.**
⚠️ **`hms.ts:207-209` bærer en kommentar som lover oppførselen koden ikke gir** — samme
løftebrist-klasse som Innboks-pila og «arkivert og skrivebeskyttet».
🟢 Ordre skrevet: `relay/inbox-byggeplassfilter-uttrekk.md` (uttrekk 9 → 1, buggene lukkes som
bivirkning, én test på setningen som ikke holdt).
🔴 **Coworks gate sa «bare to steder, ingen klasse» — det var feil.** Cowork lot dokgens måling
av andre BILDE-veier svare på et spørsmål om `drawing:{byggeplassId}`-mønsteret. **Agenten målte,
sa imot, og hadde rett.** Fjerde runde på byggeplass-tilhørighet.

🟢 **LUKKET SAMME DØGN — `d58e080f`.** Fem prosedyrer gates nå på `verifiserProsjektmedlem` via
resolvert `projectId`; `prosesser.ts` slettet og den offentlige flaten finnes ikke lenger.
Detaljer + metode i [`sikkerhet.md`](sikkerhet.md). **Historikken under står fordi den viser hvor
funnet kom fra: bifangst fra en kostnadsmåling ingen hadde bedt om.**

🔴 **FIRMAGRENSEN VAR ÅPEN PÅ FIRE SKRIVEVEIER (målt 2026-09-06, redesign).**
`kontrakt.oppdater`/`kontrakt.slett` og `mengde.lagreNotat`/`mengde.slettPeriode` er
`protectedProcedure` — innlogget, men **uten firma- eller prosjektsjekk**. De gjør
`update({ where: { id } })` rått. **Enhver innlogget SiteDoc-bruker kan endre eller slette et
annet firmas kontrakt hvis han kjenner id-en**, og `slett` nuller `kontraktId` på faggrupper og
dokumenter på veien.
🔴 **Bryter den ufravikelige regelen i CLAUDE.md:** *«Firma-admin ser KUN sitt eget firmas data»*
og *«firma-grense-sjekk ligger ALLTID i server-laget»*.
⚠️ **`POST /prosesser/:documentId` (`server.ts:160`) har ingen autentisering** og er eksponert på
`api.sitedoc.no`. Krever en gyldig UUID for å gjøre noe, så terskelen er høyere — men den er åpen.
🟢 Egen branch `fix/ftd-tenantgrense`, **prioritert foran FL-funksjonen**. Funn skrives til
`sikkerhet.md` i samme commit.
**Funnet som bifangst da redesign målte FL-ordrens guard-kostnad** — ingen lette etter det.

🟡 **ET GLEMT UTKAST SPERRER MALENDRING PERMANENT (Kenneth-funn 2026-09-07).**
Endringsvernet teller dokumenter med faktisk verdi i feltet — **et utkast med verdi er et utfylt
dokument**, som er teknisk riktig etter Kenneths eget vedtak. Men konsekvensen er at en
malforfatter kan låses av **andres uferdige arbeid**, uten vei rundt annet enn å kopiere malen.
⚠️ **Hos A.Markussen med 50 ansatte er dette en sannsynlig tilstand, ikke en teoretisk.**
**Egen beslutning — Kenneth avgjør. Ingen har rørt predikatet.**

🟡 **`antallDokumenterFeilet` vises ikke i eksport-UI (målt 2026-09-07, kontrollplan).**
Feltet finnes ikke i modellen; ny kolonne = migrering. **Men dataen bæres migreringsfritt:** på
status `klar` er feilede = `antallTotalt − antallFerdig`, og begge felt ligger allerede i
`hentForProsjekt`-selecten. **En web-oppfølger på klar-kortet er reelt tre linjer, ingen
api/schema-endring.** Uten den må kunden åpne `manifest.json` for å oppdage at dokumenter manglet.

🟡 **Task har ingen egen `byggeplassId`** — tilhørighet finnes kun via tegningen, og det er
roten til hele asymmetrien over. Å legge feltet på `Task` ville fjernet den, men er **en
migrering på produktets nest mest sentrale tabell rett før pilot**. **Egen beslutning når noen
vil ta den** — ikke smuglet inn i en bugfiks.

🟡 **Innboksen har et HARDT TAK på 10 rader (målt 2026-09-06, redesign-Opus).**
`hjem.tsx:472` — `.slice(0, visAlleInnboks ? 10 : INNBOKS_MAKS)`. Ved 40 aktive dokumenter viser
badgen **40**, «Se alle» folder ut til **10**, og **de resterende 30 er ikke nåbare fra
innboks-seksjonen** — kun via Oppgaver- og Sjekklister-fanene.
🔴 **Seksjonen viser altså et tall den ikke kan liste.** Fra ~11 aktive dokumenter er den
ufullstendig. **Egen innboks-skjerm (variant B) er berettiget** — med søk/filter/sortering fra
dokgens dokumentliste-komponenter (`31002232`), ikke en ny flate uten dem.
⚠️ **Ikke akutt, men ikke hypotetisk.** A.Markussen med 50 ansatte passerer 10 aktive fort.

🔴 **PROSESSFUNN 2026-09-06 — ANDRE GANG: standardgaten mangler `pnpm test`.**
Gate-kjeden i coworks ordrer er `install → prisma generate ×4 → web build → mobil typecheck
→ mobil lint`. **Ingen tester.** Dokgens `e49e8ea3` passerte hele gaten og brakk likevel
`tilbehorVisning.test.ts` — testen forventet `vis: true` for `signature` etter at typen ble
lagt i deny-lista. Merge-agenten fanget det og stoppet før push, men da hadde allerede tre
ledd vært involvert.
**Samme hull som 03.09** (SafeAreaView-importen som lint forbød, men gaten ikke kjørte).
🟢 **Rettet: `pnpm test` fra ROT er nå del av standardgaten i alle nye ordrer.** Samme
kommando CI kjører — kostnaden er ventetid hos agenten, som er billigere enn en runde
gjennom Kenneth.

🟡 **Status-brudd i endringslogg-koalesceringen — bevisst utsatt (2026-09-05).**
Koalesceringen bryter vinduet på tid (10 min) og bruker, **men ikke på statusskifte** — fordi
`endreStatus` ikke skriver noen loggrad, så det finnes intet lagret signal. Det riktige fikset er
`statusEndretAt` på `Checklist` + `Task`, altså **en migrering på produktets to mest sentrale
tabeller, rett før pilot**. Cowork utsatte den bevisst framfor å smugle den inn i en bugfiks.
Eksponering lav: krever samme bruker, samme felt, før OG etter statusskifte, innen ti minutter —
konsekvens er én sammenslått rad, aldri tapt data. **Egen beslutning når noen vil ta den.**
Dokumentert i `apps/api/src/services/endringslogg.ts:27-34`.

🔴 **`seed.ts` PRODUSERER ORPHAN-PROSJEKTER (funn 2026-09-05, redesign-Opus).**
CLAUDE.md-regelen fra 2026-05-20 sier at prosjekt-opprettelse **må** kreve firma. Regelen er
håndhevet i API-mutasjonene, men **hoved-seeden bryter den selv** — den setter ikke
`primaryOrganizationId`. Funnet da `seed:sja` gjorde samme feil og Kenneth ikke fant
demo-prosjektet fra sin firmakontekst på test.
⚠️ **Merk feltnavnet:** `Project.primaryOrganizationId`, **ikke** `organizationId` — firmakontekst
lister på det feltet (`prosjekt.ts:30/56/90`). `ProjectOrganization`-join er kun visning.
**Egen sak, ingen agent tildelt.** `seed:sja` er rettet (`8b3110b8`).

🟡 **Tvilling-paritetstest mangler (dokgen-funn 2026-09-06).** `packages/pdf/src/hjelpere.ts`
speiler `packages/shared/src/utils/signaturVerdi.ts` fordi `@sitedoc/pdf` har dokumenterte
null-avhengigheter. Speilet har peker-kommentar, men **ingen test som fanger drift** — endres
den kanoniske leseren, sier ingenting fra. Gjelder også den eldre `repeaterRad`-tvillingen.
**Fiks: én test som kjører begge implementasjonene på samme inndata og krever likt svar.**
Liten sak — kandidat for kontrollplan eller dokgen.

🟡 **Drift målt 2026-09-05 under SJA-målingen: `TILBEHOR_REN_FJERNING` har FIRE typer i web
og FEM i mobil** (`weather` ekstra på mobil). `RapportObjektRenderer.tsx:59` vs `:47`.
To sett som skal være ett — samme klasse som `IKKE_UTFYLLBARE_FELTTYPER`-driften dokgen fant.
**Fiks = ÉN delt kilde i `@sitedoc/shared`**, og `weather`-avviket avklares mot Kenneth
(er vær-tilbehør bevisst av på mobil, eller glemt?). Egen liten sak — ingen agent tildelt.
⚠️ **Dokgen legger `signature` inn i begge sett nå** — driften vokser til to sett à 5/6 hvis
den ikke lukkes snart.

🔴 **Kenneth 2026-09-03: «fiks alle de feil jeg meldte inn før nytt EAS-bygg → #1-6.»**
Seks funn fra bygg 50. **Byggkvoten gater rekkefølgen** — vi bruker ikke ett av ~15
månedlige iOS-bygg på et halvt sett. To agenter i parallell, ett bygg når begge er merget.

| Funn (bygg 50, 2026-09-03) | Alvorlighet | Status |
|---|---|---|
✅ **ALLE FEM ER PÅ DEVELOP** (`dc454d22`). A/B/D `f9ea2255` (kontrollplan) · C/E `da4d3035` (dokgen) ·
safearea-fiks `dc454d22`. Venter på simulator-røyklisten før EAS-bygg 51.

🔴 **Prosessfunn samme dag — lint er ikke i regel 10.** Bygg 50-E introduserte en `SafeAreaView`-import
som lint-regelen fra 31.08 forbyr eksplisitt («0 padding inne i `<Modal>`»). Gaten kjører `web build` +
`mobile typecheck`, **ikke `pnpm lint`** — så regelen fantes, var riktig, og fanget ingenting.
Lukk/del-knappene i PDF-forhåndsvisningen lå under Dynamic Island. Fanget av dokgen som «preeksisterende
støy», omklassifisert av cowork etter å ha lest regelmeldingen. **Samme mønster som `pnpm test`-fella i
august: en gate ingen har målt er en påstand.** Eget punkt: lint inn i regel 10.

| **#1** Bilder tatt tidligere vises ikke i rapportobjekt-raden — ser ut som datatap | 🔴 blokkerer | ✅ Ordre C → dokgen, merget `da4d3035`. Additiv `settVedleggUrl` + sletting gatet på server ELLER SQLite. ⚠️ Krever **prod-deploy** for full effekt hos testerne |
| **#2** Ingen PDF-kontroll før sending (finnes, men kun som iOS share sheet fra ett ikon) | 🔴 for dette bygget | ✅ «Forhåndsvis PDF» rett over Send-knappen, WebView i appen. Merget `da4d3035` + insett-fiks `dc454d22` |
| **#3** Endringsloggen står åpen i UI (mobil **og** web) og viser rå UUID-er | 🟡 skjemmer | Ordre D → **kontrollplan**. 🔴 **Loggen BEVARES** — skjules bak knapp, lukket som standard, på begge flater (Kenneth 03.09). UUID-visningen er eget funn: mobil bruker allerede delt `ekspanderEndring`, så det er kolonne-oppslaget som bommer |
| **#4** Tegningslista ignorerer valgt byggeplass — kaos ved 30-40 tegninger | 🔴 blokkerer | Ordre B → **kontrollplan** |
| **#5** Byggeplass-velgeren usynlig: chippen leser **timer-modulens** cache (`ByggeplassChip.tsx:26`, `:44`) | 🔴 blokkerer | Ordre A → **kontrollplan** |
| **#6** Bekreftet at enheten kjører bygg 50 (`da0f018`) | — | Ingen feil |

✅ **ALLE SEKS LUKKET OG SIMULATOR-VERIFISERT 2026-09-03** — develop `79540337`, test-API `dc454d22`.
Røyklisten dekket A/B/D/E på `da4d3035`, C og miniatyr-fiksen på `451cbb3a`.

🟢 **Funn #3 «eget funn» (endringsloggen sa ikke HVA som ble endret) løst — branch `fix/endringslogg-innhold`:**
Rot målt: `diffRepeater` (`packages/pdf/src/arkivmal/endringsdiff.ts`) leste `Object.keys` på den innpakkede
rad-formen `{_radId, felter}` i stedet for `.felter` → «Kolonne N» (posisjon, ikke navn) OG tom celle-diff
(«til «Ikke utfylt»» uten «fra»). Ett symptom, én fiks: uttrekk via **kanonisk tvilling** `feltKartFraRad`
(`packages/pdf/src/arkivmal/repeaterRad.ts`, null-dep-tvilling av `@sitedoc/shared/utils/repeaterRad.ts`,
toveis-peker) → riktig kolonnenavn + fra/til på web + mobil + arkiv-PDF samtidig. Bar UUID-verdi (historisk
tegningsreferanse) skjules som «(tegningsreferanse)» i `lesbarVerdi` — aldri rå UUID i et kvalitetsdokument.
Lærdom: repeater-testene traff aldri produksjonsformen (flat legacy) — nå testes `{_radId, felter}` FØRST.
Gate: web build + mobil typecheck grønt, api-arkiv 41 + pdf 90 + shared 7 + web 189. OTA-kandidat (ren JS).
Tidslinje-fletting (mangel 4) skilt ut til fabel — informasjonsarkitektur, egen designbeslutning. Ikke deployet.

🔴 **Simulatoren gjorde noe vi skal gjenta: den lette etter BILDET, ikke etter fravær av feilmelding.**
Miniatyr-fiksen bygger den lokale stien av vedleggets filnavn; hadde navnet ikke matchet fila på disk,
ville den falt stille tilbake til gammel oppførsel — grønt uten å være en fiks. Ordren ba eksplisitt om
å se etter det positive beviset. **Formen bør inn i alle verifiseringsordrer:** si hva som skal SEES,
ikke hva som skal være borte.

✅ **LUKKET 2026-09-04 — filteret var riktig, teksten er feil.** Chippen sier «Viser kun denne
byggeplassen», mens `sjekkliste.ts:185` filtrerer **mykt** (`OR: byggeplassId = null`). Det ble ført
som mistenkelig. **Kenneths domeneforklaring 04.09 avgjør det:** et dokument uten byggeplass gjelder
*hele prosjektet* — altså også denne byggeplassen — og skal være med. Filteret er korrekt.
🟡 **Gjenstår: chip-teksten**, som lover en avgrensning systemet med rett og vilje ikke gjør.
⚠️ **Og et nytt spørsmål:** tegninger filtrerer **hardt**. Sannsynligvis riktig (en tegning hører til
ett sted), men forskjellen er ikke vedtatt noe sted.
Full begrunnelse: [domene-arbeidsflyt.md § byggeplass er et valgfritt oppdelingsnivå](domene-arbeidsflyt.md).

🔴 **NYTT FUNN 2026-09-04 — byggeplasser har TID og ANTALL. Modellen bærer ingen av delene.**

Kenneth, to utsagn samme kveld:
> *«Et prosjekt kan ha flere byggetrinn → prosjektet kan vare i 5 år, med tre forskjellige bygg,
> som starter når det første er ferdig.»*
>
> *«Et prosjekt kan leve i 30 år eller mer — men bestå av mange kortvarige prosjekter som varer en
> uke eller en måned. Kanskje vi må skjule og lukke disse etter behov.»*

**To skalaer.** Byggetrinn = tre enheter over fem år. Rammeavtale/driftskontrakt = **hundrevis av
ukelange enheter i én beholder over tiår.** `Byggeplass` har i dag verken tilstand, start/slutt
eller arkivering.

**Forutsigbart brudd ved stor skala:** byggeplass-velgeren (`ByggeplassChip` + dokumentskjemaer) er
ubrukelig i felt med 500 valg · dokumentlister vokser uten grense · «vis kun aktive» går fra
bekvemmelighet til forutsetning.

✅ **Modellspørsmålet er AVKLART — intet nytt nivå trengs.** Cowork spurte om en ukelang jobb egentlig
var et `Project` med avtalen over. Kenneth: *«En SiteDoc-kunde har prosjektnummer 100 → dette
prosjektet heter «Småprosjekter» → i SiteDoc heter disse byggeplasser.»* `Project` ER beholderen.

🔴 **Da er saken ren: `Byggeplass` mangler LIVSSYKLUS, ikke struktur.** Prosjekt 100 samler
hundrevis av byggeplasser over tiår, og ingen kan avsluttes eller skjules. Det gjør funnet konkret
nok til å bli en ordre — men modellen og UI-et (hva skjer med PSI, mannskapsliste, velgere) hører
til fabel først.

**Fabels domene. Ingen ordre skrevet.** Full utredning:
[domene-arbeidsflyt.md § byggeplass er et valgfritt oppdelingsnivå](domene-arbeidsflyt.md).

> 🔴 **Kenneths kritikk av arbeidsformen, 2026-09-03 — skal stå:**
> *«Istedenfor å forsvare tidligere valg og si at jeg leter på feil plass, så må man erkjenne at
> vi endret ikke på riktig plass når enkel logikk ikke fører til målet.»*
>
> Cowork svarte først at chippen fantes på fem skjermer og at Kenneth hadde åpnet feil kontroll.
> **Målingen ga ham rett:** chippen returnerer `null` uten feilmelding når timer-cachen er tom.
> **Akseptkriteriet som følger:** en runde er ikke levert før noen som *ikke vet hva som er
> endret* kan finne endringen. En komponent som finnes i koden er ikke en endring brukeren har fått.
>
> **Og modellen han beskrev — velg prosjekt + byggeplass på hjem, alt nedstrøms følger — er
> allerede appens modell.** Ti skjermer sender `byggeplassId` fra `ByggeplassKontekst`.
> Tegninger er den ene som meldte seg ut. Vi innfører ingenting; vi tetter.

### 🔴 FUNN 2026-09-05 — PROD har tomt sentralarkiv OG tom dokumentsøk-indeks

🟢 **Arkivdelen LUKKET 2026-10-07:** SiteDoc-arkivet seedet i prod etter DEPLOY-RUNBOK § 8 — 4 standarder / 17 kapitler / 27 maler / 402 objekter (fra 0). ⚠️ Dokumentsøk-indeksen er ikke målt på nytt — den delen står åpen.

Målt i tre miljøer 05.09 mens malverkstedet ble kartlagt:

| Database | Bibliotekmaler | Chunks | Med embedding | Dokumenter |
|---|---|---|---|---|
| **`sitedoc_test`** (server-ny) | 6 | 6 389 | **5 745** | 277 |
| **`sitedoc`** (PROD) | **0** | **0** | **0** | **0** |
| `sitedoc` (Kenspill, legacy) | 0 | — | 0 | — |

🔴 **Logger A.Markussen inn i prod i dag, er «Lån fra SiteDoc-arkivet» TOM, og AI-søket har
ingenting å søke i.** Malarkivet som ble bygget 04.–05.09 (`91e3e5a6`, `2cfdbaea`, `51bad500`) er
en tom hylle i produksjon.

**Ikke en kodefeil:** `seed-bibliotek.ts` er aldri kjørt mot prod, og dokumentene er aldri lastet
opp dit. Men det må lukkes før pilot.

⚠️ **Kan ikke lukkes ved å kjøre seeden som den står** — se § seed-bibliotek under: den sletter
`ProsjektBibliotekValg` og nuller B4-avstamningen. Ordre skrevet
(`relay/inbox-seed-bibliotek-idempotent.md`).

### 🟡 FUNN 2026-09-05 — malarkivet mangler INNHOLD, og feltet for å kvalitetssikre det er dødt

Kenneth lastet opp **NS 3420-kildedokumentene** til prosjektets mappestruktur 05.09 (ti kapitler
som PDF: a, cd, d, f, gu, j, k, l, z, 1 — alle `_2024_`). Det svarer på hvor ekte maler skal komme
fra, men avdekker tre ting som henger sammen:

| | Målt |
|---|---|
| **Sentralarkivet** | 13 maler, alle fra `seed-bibliotek.ts` (håndskrevet) |
| **`BibliotekMal.verifisert`** | 🔴 **Død kolonne.** Finnes i schema med kommentaren *«True når malen er verifisert mot kilde-norm»* — settes ikke i seed, leses ikke i `apps/api` eller `apps/web`. Samme klasse som `ansvarsmerke` |
| **Kilde-normen** | Ligger nå i systemet, men **ingen kobling** til `BibliotekMal` finnes |

🔴 **Malarkivet mangler innhold, ikke funksjonalitet.** AM 4b (`51bad500`) gjorde flaten brukbar
ved hundrevis av maler — vi har tretten, og ingen av dem er merket kontrollert mot normen.

**Spørsmål som hører til fabel, ikke til en kodeordre:**
- Skal maler lages **fra** NS 3420-postene, og i så fall av hvem? Det er domenearbeid — noen må
  avgjøre hvilke felter en sjekkliste for «KB4 Grasdekke» skal ha.
- Kan SiteDocs egen AI-søk/embedding brukes til å foreslå malstruktur fra en NS 3420-post?
  **Ikke utredet — ikke anta at det er lett.**
- Skal `verifisert` tas i bruk, eller strykes som `ansvarsmerke`? En død kolonne som beskriver en
  kvalitetsprosess vi ikke har, lover mer enn systemet holder.
- ✅ **LISENS AVKLART 2026-09-05 (Kenneth) — ikke en blokkerer.**
  > *«Jeg har tilgang hver dag til disse dokumentene og kan lese selv. Vi skal bygge våre egne
  > sjekklister basert på NS 3420. Om jeg gjør det manuelt eller en agent gjør det for meg er det
  > samme. Vi lager ikke en kopi av NS 3420.»*
  >
  > *(Kenneth sa først «tester» og korrigerte til «sjekklister» — **«test» er ikke et
  > SiteDoc-begrep.** Se [terminologi.md](terminologi.md). Malene vi bygger er sjekklistemaler.)*

  🔴 **Den operative regelen for den som bygger maler:** en sjekkliste som **kontrollerer mot** et
  krav er vårt eget verk. En som **gjengir kravteksten** er en kopi.

  | Lov | Ikke lov |
  |---|---|
  | «Kontroller at jordblanding tilfredsstiller NS 3420-K **KB2.1**» + felt for måling og avvik | Å lime inn kravtekst, tabeller eller toleranseverdier ordrett fra standarden |
  | Referere til punktkode som kilde | Gjengi standarden slik at malen erstatter den |

  **Cowork overvurderte dette 04.09** — samme feil som med eksponeringsregisteret (se
  [domene-arbeidsflyt.md § ansvarsgrense](domene-arbeidsflyt.md)). To juridiske hensyn blåst opp
  på to dager. **Mål før du kaller noe en blokkerer.**

⚠️ **Blokkerer ikke piloten i seg selv**, men et malarkiv med tretten maler er ikke et arkiv.
Hører sammen med EX og BL på fabels bord.

### 🔴 FUNN 2026-09-05 — SJA kan ikke dokumentere HVEM som har signert

Kenneth: *«Jeg trodde vi hadde kontroll → Opus sa tidligere at alle 7 arbeiderne kunne signere →
jeg tok det for gitt at vi også dokumenterte at alle 7 hadde signert.»*

**Målt: tre mekanismer, ingen løser det.**

| Mekanisme | Hva den gir |
|---|---|
| `signature`-rapportobjekt (`felt.ts:131`) | **Kun bildet.** Ingen navn, tidspunkt eller identitet — anonym strek |
| Signaturseksjon i arkiv-PDF (`arkivmal/signatur.ts`) | **Maks to navngitte**, og de er dokumentflyt-roller («Utført av»/«Godkjent av») |
| `persons`-felttype (`felt.ts:112`) | Syv navn i en liste — **deltakerliste, ikke signaturer**. ⚠️ Skriver i tillegg ut rå UUID-er (åpent backlog-funn) |

🔴 **Kun ÉN signatur-modell i hele schemaet: `PsiSignatur`.** Ingen deltaker-modell.

**Sannsynlig kilde til misforståelsen:** `persons` lar syv personer legges til. «Syv kan legges
til» og «syv kan signere» ligner hverandre, og grensesnittet skiller dem ikke.

**Konsekvens i felt:** en SHA-koordinator som tar med utskrevet SJA ut på plassen for å
kontrollere at alle har signert, **finner ikke svaret der.**

🟢 **Mønsteret finnes:** `PsiSignatur` (`schema.prisma:1942`) har userId ELLER gjest
(navn/firma/telefon), HMS-kortnr, `completedAt`, unik per person — og
`gjeldende: psiVersion === psi.version`, som **viser om signaturen gjelder dokumentet slik det er
nå.** Kritisk for SJA: endres risikovurderingen, er tidligere signaturer på feil dokument.

**Fabels domene — bestilling sendt 05.09**
([BESTILLING-sja-signaturer](../redesign/til-fabel/BESTILLING-sja-signaturer-2026-09-05.md)).
Ingen ordre skrevet. ⚠️ **Cowork vurderer dette som høyere pilotprioritet enn resten av
malarbeidet** — SJA er lovpålagt, og A.Markussen bruker innleid mannskap.

### 🔴 AVKLART 2026-09-04 — RUH og avvik kan IKKE leveres som PDF (lovpålagt dokumentasjon)

**Målt i `hms.ts:221-269` — hvilken Prisma-modell hver HMS-type faktisk bruker:**

| Dokumenttype | Modell | Arkiv-PDF i dag | Web | Mobil |
|---|---|---|---|---|
| Sjekkliste | `Checklist` | ✅ | ✅ | ✅ |
| HMS **SJA** | `Checklist` | ✅ | ✅ | ✅ |
| **Oppgave** | `Task` | ❌ | ❌ | ❌ |
| **HMS avvik** | `Task` | ❌ | ❌ | ❌ |
| **HMS RUH** | `Task` | ❌ | ❌ | ❌ |

🔴 **RUH og avvik er lovpålagt HMS-dokumentasjon.** At de ikke kan leveres som PDF er en
pilotblokkerer, ikke en skjønnhetsfeil.

**Rotårsaken er ÉN:** `services/arkiv/render.ts:94` kaster for alt annet enn sjekkliste
(«task-innholdsleser mangler»). `arkiv.rendr` godtar allerede `type: "oppgave"` i kontrakten
(`arkiv.ts:51`) — kun leseren mangler.

✅ **Flate-pariteten er derimot allerede på plass.** Web og mobil kaller samme `arkiv.rendr`; begge
har PDF for sjekkliste, begge mangler for task. **Kenneths premiss «web tilbyr et sett utskrifter,
det samme bør gjelde app» er målt — hullet er dokumenttype, ikke flate.** Bygges task-leseren, får
tre dokumenttyper PDF på to flater i samme runde.

*(Web har i tillegg timer-rapportens printmotor. Den er en firmaflate og hører i web —
[feltarbeid-skillet](SAMARBEIDSREGLER.md), Kenneth 04.09.)*

Funnet kom fram fordi dokgen rapporterte et sidefunn i stedet for å la det passere
(lokasjonOmfang-runden, 04.09), og fordi Kenneth samme kveld påpekte at han sier «sjekklister» om
funksjoner som er generelle. Se [SAMARBEIDSREGLER § «sjekkliste» betyr ofte «dokument»](SAMARBEIDSREGLER.md).

### Feltfunn 2026-09-04 (prod-verifisering av `96eebc13`)

Kenneth sammenlignet samme befaringsnotat i mobil, web og arkiv-PDF etter prod-deployen.

| Funn | Alvorlighet | Status |
|---|---|---|
| Web viste ikke bildets opptakstidspunkt — mobil og PDF gjorde. Målt: **null treff på `opptakTidspunkt` i `apps/web`** | 🟡 skjemmer | ✅ Merget `d610acb8`. Gjenbruker `formaterDatoTidPunkt` fra `@sitedoc/pdf` (ingen tredje kopi); `undefined` ⇒ tomt (historiske bilder urørt), `null` ⇒ `felt.opptakTidMangler` (15/15 språk), aldri innleggingstid. **Web — når ikke brukeren via OTA, venter på neste prod-deploy** |
| `RapportObjektVisning.tsx:143` (oppgave-detalj + web-utskrift) viser fortsatt `opprettet` = innleggingstid | 🟡 skjemmer | Samme paritetsbrudd, annen flate med egen vedleggstype uten `opptakTidspunkt`. Ikke ordre — hører sammen med den flatens egen opprydding |
| Arkiv-PDF: overskriften «BILDER» står alene med ~halv side tomrom, bildene rendres på neste side | 🔵 notert | Sidebrekk-regelen holder ikke overskrift og innhold sammen. Rotårsak ikke funnet (dokgen var ikke i arkivmal-layouten og gjettet ikke) |
| Arkiv-PDF: felt vises som `_` med «Ikke utfylt» — etikett mangler eller er tom | 🔵 notert | Rotårsak ikke funnet |
| Bildeteksten i web er satt til **9 px** — PDF og mobil bruker vesentlig større | 🔵 notert | Vurderes visuelt når endringen er på test; justeres hvis den er for smått til å leses før godkjenning |

### Eldre feltfunn

| Funn | Alvorlighet | Status |
|---|---|---|
| Tegningsminne mangler i repeater-raden (fem trykk mot ett) | 🟡 skjemmer | ✅ Merget 01.09 (`5b5f5442`). **Ikke i noe bygg** — verifiseres av røykliste flyt 3 (kostet 7 trykk sist) |
| Endringslogg-støy i oppgave (rå `JSON.stringify` mot sjekklistens `likForDiff`) | 🟡 skjemmer | Ordre klar 01.09, funn-sporet |
| «Lagre» dekkes av tastaturet i dagsseddel (røykliste flyt 9) | 🟡 skjemmer | Ikke ordre |
| «Bekreft»/«Opprett» disabled uten forklaring (røykliste flyt 3, 6) | 🟡 skjemmer | Ikke ordre |
| Ingen lenke mellom firmamoduler og prosjektmoduler | 🟡 skjemmer | ✅ Levert i steg 3 (`97d074b8`) — toveis lenke + grå-under-tak. Gates på test |
| `as unknown as ProjectModuleRad[]` (`oppsett/produksjon/moduler/page.tsx:90`) | 🔵 notert | Fra før steg 3. Mønsteret SAMARBEIDSREGLER flagger — cast som skjuler manglende felt |
| Fototilgang førstegang → app falt til hjemskjerm (én gang, ikke reprodusert) | 🔵 notert | Overvåkes i røyklisten |

🔵 **DEPLOY-RYTME ENDRET (Kenneth 2026-08-29 kveld):** *«Det er ingen vits å deploye nå — vi
kan utvikle mer fra masterplan først. Dette er små endringer som bare koster tid og er
ineffektiv utvikling.»* Åtte test-deployer og to prod-releaser på én dag, flere for
tofils-endringer. **Ny form: brancher merges til develop løpende** (så de ikke råtner — vi så
i dag hva som skjer når 20 innslag blir stående), **men test-deploy skjer når det finnes et
sett verdt å gate.** Cowork eier vurderingen av når settet er stort nok.

✅ **PROD À JOUR 2026-09-04** — **`96eebc13`** (14 commits, 38 filer, +803/−209): EXIF-opptakstid
og -sted på bilder · lesbar endringslogg (kolonnenavn + fra→til, rå UUID skjult) · kanonisk
`repeaterRad`-tvilling. **Ingen migreringer** («No pending migrations to apply»). Api og web
bygget sekvensielt, begge oppe.
⚠️ **Ustemplet deploy** — `/version` svarer `{"gitSha":"dev"}` fordi den lim-klare prod-blokken
manglet `GIT_SHA`/`BUILD_TID`. Rettet i [deploy-detaljer.md § PROD-deploy](deploy-detaljer.md)
samme dag; prod er stemplet fra og med neste deploy.

✅ **OTA I DRIFT fra 2026-09-04** — første `eas update` publisert til kanal `production`,
runtime `1`, commit `cdb53296`, verifisert på Kenneths iPhone mot bygg 54. **JS-fikser koster
ikke lenger byggkvote.** Web måtte tas ut av `platforms` (`app.json`, `2b73ae68`) — `eas update`
kaller eksporten med `--platform=all`, og web-bundelen har to uavhengige feil. Full mekanikk:
[eas-build-veileder.md § OTA](eas-build-veileder.md).

📌 **Historikk:** prod sto på `af49823f` fra 2026-09-02 21:11 (132 commits, 175 filer, +10124/−1272).
Én migrering: `20260830120000_registrering_fase2_prosjekttilgang` (rent additiv, to `ADD COLUMN`).
De tre andre db-pakkene: «No pending». Migreringsgaten verifiserte `sitedoc`, ikke `sitedoc_test`.

**Verifisert som innlogget bruker på A.Markussen-data:** eksisterende sjekklister rendrer uten
«Felttype ikke støttet» (legacy-vernet for `location` holder) · nytt prosjekt fikk **ingen**
automatiske medlemmer under default `manuell` · endringslogg og PDF-tidsstempler stemmer med
veggklokka — **både formatereren og de lagrede øyeblikkene er riktige**, den fryktede
dobbeltforskyvningen finnes ikke.

📱 ✅ **TestFlight-bygg #54 ER UTE** (`d9ce38c0`, 04.09 12:36, 6m 9s, runtime `1` → TestFlight «Processing»).
Bærer alle seks funnene fra bygg 50, PDF-forhåndsvisning som virker, `expo-updates`, galleri-flervalg
med nummerering, kø-robusthet, vedlegg som overlever gjeninngang, og repeater-traverseringen.
**Forutsetning som måtte i prod først:** `settVedleggUrl` (prod-deploy `4eb05f73`) — uten den svarte
serveren 404 og vedlegg nådde aldri dokumentet.

⚠️ **BYGG 51 — to målinger som ikke lar seg forene, og cowork har tatt feil om den TO ganger.**

| Kilde | Hva den viser |
|---|---|
| `eas build:list` (04.09) | #51 = «iOS internal distribution build», profil `preview`, Runtime `None`, Channel `None` |
| App Store Connect → TestFlight (04.09) | #51 står som **«Testing»**, 5 invites, **2 installs, 53 økter** |

**Testerne HAR altså brukt bygg 51.** Cowork påsto først at den var et produksjonsbygg (feil grunnlag),
så at den aldri nådde testerne (også feil — TestFlight viser bruk). **Hvordan et internal
distribution-bygg havnet i TestFlight er ikke forstått, og skal ikke gjettes på.**

🔴 **Lærdommen, som gjelder uansett hvilken av de to som er «riktig»:** cowork førte begge påstandene
fra hukommelsen om hva som ble *startet*, ikke fra en kilde. Samme feilklasse som 31.08 («bygg 47 er hos
testerne» etter at 48 var fyrt). **Byggnummer, profil OG distribusjon leses fra `eas build:list` +
App Store Connect — og når de to er uenige, står begge i loggen til noen har målt hvorfor.**

⚠️ **Foreldet linje under — gjaldt bygg 50:**

📱 ✅ **TestFlight-bygg #50 ER UTE** (`28f117a8`, commit `da0f0181`, 02.09 23:43 → TestFlight 03.09).
Syv mobil-runder, **alle verifisert på simulator FØR bygget** — første gang
[kvalitetssikringsplanens](kvalitetssikring-plan.md) lag 2 fungerte som tenkt.
Se [eas-build-veileder.md § Bygg-logg](eas-build-veileder.md).

**Hva testerne er bedt om å se på:** tegningsminne + repeater-arv (målt 7→4 og 5→0 trykk) ·
«Hele prosjektet»-utveien i byggeplass-chip · språk pl/lt/sq med HMS-kategoriene.

⚠️ **Foreldet linje under — tavla sa `ba234fd1` mens prod faktisk var `3a2f7dc3` (29.08).
En prod-deploy ble aldri ført.**

✅ **PROD À JOUR 2026-09-06 17:15** — `82cd4459`. Verifisert: `/version` → `82cd4459`.
Migreringer: «No pending» (ingen nye siden `ad18df93`). **Innhold:** byggeplass-tilhørighet på
raden · ærlig chip-tekst · mykt tegningsfilter · «bekreftet av» på gjestesignatur · splittet
teller «X signert + Y bekreftet» · fritekst-lokasjon.
🟢 **OTA `c0d556ce`** publisert etter (api-filteret måtte ut først), pluss `42ef3059` tidligere
samme dag (utlogging + byggeplass-velger).

**Forrige prod: `ad18df93`** (2026-09-06 13:40, over tjue merger fra to døgn).
Stempel verifisert: `curl https://api.sitedoc.no/version` → `ad18df93`.
**Tre migreringer anvendt mot prod-DB:** `20260906000000_sja_signaturrunder` ·
`20260906120000_sja_innholdsversjon` · `20260906130000_signatur_bekreftet_av` ·
`20260906140000_lokasjon_fritekst` — alle additive, ingen kolonner slettet.

**Innhold:** SJA-signaturrunder (tre tabeller, felttypen `signature_list`, manko-liste,
serverlås, innholdsversjon per signatur, «bekreftet av» for gjest) · signaturfeltet bærer navn
og tidspunkt · kollapset signaturflate · endringsloggen koalescert + lukket som standard ·
malrevisjon D med utkast-badge · fritekst-lokasjon · delt `TILBEHOR_REN_FJERNING_BASE` ·
paritetsvakt på PDF-tvillingen.

🟢 **OTA publisert samme runde** (`333359a6`, runtime `1`, kanal `production`, update group
`523c0f61`) — rekkefølgen var **prod-deploy FØRST, så OTA**, fordi mobilkoden leser tabeller
som måtte finnes i prod-DB-en først.

⚠️ **Mobilflaten er IKKE verifisert av et menneske ennå.** Expo Go på Kenneths telefon er
SDK 57, prosjektet er SDK 54 — iOS tillater ikke eldre Expo Go, så test mot `sitedoc_test` var
en blindvei. Valgt vei: prod → OTA → verifiser på den ekte appen, med `eas update:rollback` som
nett (minutter, ingen byggkvote). **Risikoen ble vurdert lav fordi `signature_list` er inert i
prod til en mal bruker objektet.**

**Forrige prod: `ba234fd1`** (2026-08-28 16:00, 26 commits). **TestFlight-bygg #46** (`5605775d`)
sendt inn i runden før (`5dcdeb58`).

**Test: `1e259d55`** (deployet 2026-09-05 21:38, verifisert: `/version` → `1e259d55`).
🔴 **Hele SJA-signaturrunde-settet er nå på test** — rundene 2–5 merget 05/06.09: signatur bærer
navn+tidspunkt · kollapset signaturflate · tre nye tabeller + felttypen `signature_list` + PDF +
manko-chip · serverlås mot skriving på avsluttet runde · malrevisjon D · drift-konsolidering.

🟢 **Migreringen `20260906000000_sja_signaturrunder` ANVENDT** mot `sitedoc_test` — første og
eneste gang den har møtt en database. Den var generert offline (`migrate diff`) fordi lokal DB
har historikk-drift og mangler pgvector i shadow-basen; **den gikk gjennom på første forsøk.**
Øvrige tre db-pakker: «No pending».

🟢 **Testdata seedet 21:42** (`SEED_SJA_BRUKER=kemyrhau@gmail.com`): firma **SITEDOC MYRHAUG**,
prosjekt `SD-DEMO-SJA-0001`, SJA «Løft mobilkran — Akse 4». Deltakere: Kenneth (ansvarlig/admin),
Ola Tømrer, Nina Elektriker, gjest Truls Kranfører. Runde 1 avsluttet m/alle fire signert
(`antallDeltakere` frosset), **runde 2 åpen på 1 av 4** — Kenneths egen rad står usignert.
🔴 **Kenneth logger inn som seg selv via OAuth** — ingen demo-bruker kan logge inn.

⚠️ **Første seed-forsøk (21:15) lagde et ORPHAN-prosjekt** uten firma, og brukere uten
OAuth-kobling som aldri kunne logge inn. Rettet i `8b3110b8`; den idempotente `update`-grenen
reparerte raden på stedet. **Cowork gatet branchen, leste seed-fila og sjekket prod-guarden i
stedet for firmaregelen** — gaten sviktet, ikke bare koden.

🔴 **VENTER: fabels skjermbilde-gate.** Underlaget lister åtte flater
(`docs/redesign/til-fabel/skjermbilde-underlag-sja-signaturrunder-2026-09-06.md`).
**Ingenting av dette går til prod før gaten er kjørt.**

**Forrige test: `345de5e3`** (deployet 2026-09-02 11:00). Nytt siden
`d2b9d189`: **REG fase 3 — prosjekttilgang-evaluatoren** (`23a52504`) og **lokasjon-begrepsryddingen**
(`81225a93` — paritetsregel, `location` avviklet fra palett+seeds, repeater arver tegning fra rad
n−1). Migreringer: «No pending» på alle fire.

🔴 **FEM ugatete runder på test nå.** Anbefalt rekkefølge (én handling gater to ting): opprett et
prosjekt → tester **både** prosjekt-veiviserens tekst **og** at evaluatoren ikke slapp inn noen
under default `manuell`. Sett så én ansatt til `alle` → nytt prosjekt → kun han med, som vanlig
medlem. Deretter firma-veiviser, lokasjonsparitet og timer-rapporten.

⚠️ **Foreldet linje under — gjaldt forrige deploy:**

**Test: `d2b9d189`** (deployet 2026-09-02 00:09, verifisert med `/version`). Nytt siden `7b413263`:
**firma-veiviser** + **prosjekt-oppsettveiviser** (masterplanens punkt 1, begge ugatet) og **fem
timer-rapport-funn** fra Kenneths gate (velger i filterraden · innholdsbevisste bredder ·
maskinlinje foldet når `utleieEnhet="time"` · disabled-knapper forklart · «Last ned PDF»).
Migreringer: «No pending» på alle fire.

⚠️ **Foreldet linje under — gjaldt forrige deploy, beholdt til gaten er kjørt:**

**Test: `7b413263`** (deployet 2026-09-01 21:19, verifisert med `/version`). Migreringer:
«No pending» på alle fire pakker — settet har ingen schema-endringer (`db-timer/schema.prisma`
ble kun kommentert om til v3).

**Foran prod, web-synlig:** ANSVARLIG-kolonnen · modulhierarki steg 3 (✅ **gatet av Kenneth
18:30** — familieskillet holder) · endringslogg-speiling i oppgave (⚠️ **ugatet** — loggen vises
ikke i oppgavens UI, kun i arkiv-PDF, se BACKLOG) · **kolonnevelger + tabellbredder** (⚠️ venter
gate).

**Foran prod, kun mobil — når EAS-bygg fyres:** tegningsminne i repeater-raden · «Hele
prosjektet»-utvei i byggeplass-chip · modulgating av Timer-flatene. Fire mobil-endringer
uverifisert på enhet; røyklisten kjøres før bygget.

**Ellers står test og prod på samme innhold.** Alt som lå her som «på test» er live:
registreringsmodell fase 1 (ansatt-status-guard i 11 porter), ansattvelger, fundament ut
av gruppemodul-gatingen, tre slettevakter, deaktivert-på-dyplenke, `@xenova` fjernet.
Detaljer per spor: [historikk-2026-08.md § Prod-deploy 2026-08-28](historikk-2026-08.md).

🔴 **Første release som kan FRATA tilgang.** `OrganizationMember.status` styrer 11
prosjekt-porter. Deaktivering er manuell — ingen ansatt endret status ved deploy
(migreringen er additiv med default `aktiv`). Følg med på A.Markussen: sjekklister,
oppgaver og tegninger dukket samtidig opp for ansatte som ikke så dem før.

🔴 **`deploy-prod.sh` printet migrate-linja for kun `@sitedoc/db`, og etter `up`.** Begge
rettet i skriptet 28.08. Det var den linja som lot `20260811130000_utlegg_ordning_justering`
(`db-timer`) ligge ukjørt i prod i to uker — releasenoten på `a8750601` sa «ingen
migreringer», sant for `packages/db`, usant for `db-timer`. Utleggskategori-siden var
ødelagt i prod hele perioden; ingen meldte fra fordi timer-modulen ikke er i bruk der.
**Regel: spør databasen, ikke diffen** — alle fire pakker, hver gang, FØR `up`. Se
[deploy-detaljer.md](deploy-detaljer.md).

✅ **EAS-bygget er IKKE lenger blokkert (2026-08-27 kl. 22).** Opprett-frysen er lukket
og gatet 3/3 i Release/Fabric (`fix/malvelger-intree`, merget `52495604`).

**Fire runder på samme feilklasse, og den fjerde traff fordi premisset ble motbevist:**
`MalVelger.tsx:50` påsto at Fabric rendrer `<Modal>` inline uten native VC. Simulator
observerte svart pageSheet **med grabber** — en glyf bare UIKit tegner for en presentert
VC. `a29f89b2`, `df86b817` og `d4a76020` fjernet hver sitt nabo-ledd og lot det native
arket stå, fordi kommentaren sa det ikke kunne være kilden. Fiksen var å fjerne arket.
🔴 **D1 («krasj ved sending») fantes aldri som egen sak** — det var denne frysen,
feilaktig tilskrevet send-knappen. Send-flyten er verifisert frisk i både dev og Release.

**Veien til TestFlight er åpen:** merge develop→main → prod-deploy → migrering →
prod-verifisering som innlogget → env-diff (`eas-build-veileder.md`) → EAS
production-bygg → submit. Kvote ~8 igjen, reset 1. sept.

**Gjenstår på mobil, ingen av dem blokkerende:** timer-splitt som omgår server-validering
(lønn-integritet, høyest), papirkurv-guard, tab-bar-oppfølger fra
`relay/inbox-malvelger-intree.md`, og `BackHandler` uverifisert på Android.

**Printmotoren fase 1–4 er levert og på test.** Modellen ble snudd 2026-08-27: malen
styrer **skjermen**, og eksporten skriver ut det som vises. Se
[printmotor-faser-2026-08-25.md](delplaner/printmotor-faser-2026-08-25.md)
§ Retningsrettelse. Neste retning er **arkivering framfor nedlasting** — fabel eier
designet; det harde premisset er at `Folder.projectId` er påkrevd mens timer-rapporten
er en firma-flate.

**✅ TIMER-SPORET LUKKET 2026-08-24.** Fabels designgate på D3 bestått skriftlig:
[gatekvittering-d3-pivot-fabel-2026-08-24.md](../redesign/gatekvittering-d3-pivot-fabel-2026-08-24.md).
Rettecommiten for småfeilene er `5b104725` (verifisert i develop med `merge-base`).
Levert i samme runde: D3-pivotene, norm-kolonne med union-avvik, dagskort-hover med
tillegg/utlegg og tre innganger, URL-båret retur-navigasjon, kollaps/utvid alle,
«Krever vurdering» med auto-utvidede avvikssedler, og fem firma-guarder.

**Lukket 2026-08-23:** `mobil-device`-raden. `feat/mobil-arkiv-pdf` er merget (verifisert med
`merge-base --is-ancestor`); raden sto åpen på arbeid som lå i develop. Samme feilklasse som
utlegg-raden 2026-08-15 — en `❓ ingen status`-rad er ikke bevis for at noe gjenstår.

🔵 **Prod-releasen 2026-08-25 (`a8750601`, 198 commits) tømte etterslepet.** Develop er
nå 60 commits foran igjen — se tavla øverst for gjeldende tall og migrerings-status.
Den gamle 132-advarselen er avløst av den releasen og fjernet 2026-08-27.

**🔓 Frysen på `packages/pdf/src/felt.ts` er opphevet (2026-08-23).** Kontrollplan målte at
fila ligger i mobil-bundlen (Metro tree-shaker ikke barrel-re-eksporter), og konkluderte at
frysen sto. Cowork målte kallveien: null kallsteder i `apps/mobile`, og mobilens eneste
`@sitedoc/pdf`-import (`ekspanderEndring` m.fl. i `arkivmal/endringsdiff.ts`) har ingen kant
inn i `felt.ts`. **Bundlet ≠ kjørt** — død kode som endres, endrer ingenting for noen.
Vedtak ført i [dokumentgenerering-plan.md](dokumentgenerering-plan.md), branch
`docs/felt-frys-opphevet`. Bundle-størrelse er eneste gjenværende kostnad (egen sak).

**🗑️ PROD-DATAFIKS 2026-08-20 — timerader tømt for A.Markussen (før demo).** Ustrukturerte
testdata slettet på Kenneths ordre: 18 `daily_sheets`, 16 `sheet_timer`, 2 `sheet_tillegg`,
4 `sheet_machines`, 2 `sheet_tillegg_vedlegg` (0 utlegg, 0 historikk). Én transaksjon med
`ON_ERROR_STOP=1`; alle tall verifisert mot forhåndstelling. **Backup:**
`server-ny:~/backup/timer-for-sletting-20260820-0753.sql` (54K, hele `timer`-skjemaet).
De to vedleggsfilene flyttet til `~/backup/karantene-timer-20260820/` — **ikke slettet**,
fordi prod og test deler uploads-volum (test-DB verifisert til 0 referanser før flytting).
**Ikke rørt:** lønnsarter, aktiviteter, tilleggskatalog, maskinregister — oppsettet står.

**✅ KP MOBIL TOM-TILSTAND — LIVE-VERIFISERT 2026-08-21 (alle tre grønne).**
iOS-simulator fra `SiteDoc-simulator` mot api-test/`sitedoc_test`. Bevis:
`SiteDoc-simulator/kontrollplan-bevis/` (tre PNG).

| Tilstand | Kontekst | Skjermen viste |
|---|---|---|
| **A** | B12 → sommerfeldtsgt 65 (0 punkter) | «Ingen kontrollpunkter på denne byggeplassen» + trykkbart «Bygg B12 [7] ›» |
| **B** | Agent-testprosjekt → Testområde 1 (0 i hele prosjektet) | «Ingen kontrollpunkter» — ingen liste, ingen bytt-til |
| **C** *(edge)* | B12 → Narvik — **plan finnes, 0 punkter** | Identisk med A |

**Edgen var den som kunne gått galt:** `harPunkter` nøkler på `plan.punkter.length > 0`,
ikke på om planen finnes. En tom plan faller derfor til «ligger på»-grenen, ikke til
B-teksten. Verifisert i kode og live.

**404-degraderingen er verifisert borte** — ved capture svarte
`kontrollplan.andreByggeplasserMedPunkter` 200. Uten deployen ville queryen gitt 404 →
tomt kandidatsett → **A og C ville falskt vist seg som B**. At de viser «ligger på Bygg B12»
beviser at skjermbildene viser koden i drift, ikke feilmodusen. Verdt å huske som mønster:
en feilende query kan degradere til noe som ser ut som riktig oppførsel.

🟡 **Sidefunn å vurdere:** byggeplass-katalogen på mobil er per-firma og refreshes **ved
login** — firma-bytte alene synker den ikke. Verifiseringen krevde frisk innlogging for å få
Testfirma AS' byggeplasser. Om det er bevisst eller en mangel er ikke avklart.

**✅ AM ORDRE 2 STEG 1 LEVERT 2026-08-20** — `feat/am-ordre2-attestering`, 2 commits.
Design: [designnotat-attestering-fabel-2026-08-20.md](../redesign/designnotat-attestering-fabel-2026-08-20.md).
Grunnlag: [na-rapport-attestering-2026-08-20.md](na-rapport-attestering-2026-08-20.md).

- **`e4755aaa` — API-fikser + shared.** `erstattet`-filter i `hentTilAttestering` (+ alias)
  — dobbelttelling var en bug uavhengig av dette designet. Multi-status i
  `hentTilAttesteringFirma` (union, bakoverkompatibel). **`beregnUkenorm`** i shared med
  **injisert** dagsnorm-oppslag (server: `hentEffektivArbeidstid`, mobil: lokal variant) —
  37,5/40 forekommer aldri som literal, overgangsuker regnes blandet. Fallback-konstanten
  samlet til én `STANDARD_ARBEIDSTID_FALLBACK`; Prisma-`@default` forblir literal.
- **`9afc8951` — backstop (B) + snapshot.** `beregnOvertidsgrunnlag` +
  `lesOvertidsgrunnlagFraSnapshot` i shared. Backstoppen er **lese-avledning**, ikke
  persistert kolonne: overtidsgrunnlaget beregnes on-the-fly per sedel fra radenes timer ×
  effektiv dagsnorm (sommertid-bevisst). `attestertSnapshot` utvides **ved attestering**
  med uke-nivå grunnlag → etterprøvbart i ettertid.

🔴 **Vedtaket bak (B):** persistering ved skriving ble avvist fordi den fryser normen på
**feil tidspunkt** — attestanten skal se normen som gjaldt da *han* vurderte, ikke da
arbeideren førte. Systemet har allerede riktig mønster i `attestertSnapshot` (prissnapshot,
Fase 0 A.7), som fylles ved attestering. Fabel endret sitt eget designord («lagrer») da
argumentet ble lagt fram. Se [domene-arbeidsflyt.md](domene-arbeidsflyt.md) —
`lonnsartId` røres aldri av backstoppen; avvik mellom beregnet og valgt er noe attestanten
**ser**, ikke noe systemet retter.

**Tester:** 19/19 i shared, inkl. de to gate-testene — at beregningen aldri muterer input
(`lonnsartId`-invarianten), og at gamle snapshot-former gir `null`, aldri `0` (et `0` ville
sett ut som et faktum). Typecheck 5/5. Ingen migrering.

**Ytelse (målt av dokgen):** lese-avledningen gjør ett `hentEffektivArbeidstid`-kall per
unike dato, uke-scopet → ≤ 7 kall uansett antall rader eller ansatte.

**⏸ STEG 2 (D3-visningene) venter fabels designgate.** Ikke bygget.

**✅ AM ORDRE 1 (timer-bugs) LEVERT 2026-08-20** — `fix/am-ordre1-timer`, 3 commits, merget develop.
Fabels ordreliste: [referat-markussen-ordreliste-fabel-2026-08-20.md](../redesign/referat-markussen-ordreliste-fabel-2026-08-20.md).

- **1a `5eb47e6b` — delete-propagering server→mobil.** Rotårsak: `hentEndringerSiden`
  hadde **ingen delete-kanal**; juli-tombstonen (`slettede_rader_local`) er en lokal
  mobiltabell som kun går mobil→server. Server hard-sletter uten spor, klienten fjernet
  aldri lokale rader som manglet i svaret → splitt doblet timetall, og de 18 slettede
  sedlene levde videre. Fiks: pull-svaret bærer nå et autoritativt id-sett for et
  **eksplisitt intervall**. To vakter i delt, testet `finnSedlerÅSlette`
  (`packages/shared/src/utils/timerSyncSletting.ts`, 9/9): klienten sletter kun innenfor
  serverens uttalte intervall, og rører aldri `pending`/`avvist`.
  **Tombstone-tabell ble avvist** — hver delete-vei måtte da huske å skrive den, samme
  feilklasse som ga oss `steg`-problemet. Ingen migrering.
- **1b `e789ddc4` — play viker for manuell føring** (fabel-gatet regel (a), 2026-08-20).
  Play-genereringen kaller nå samme delte `finnOverlappendeTidsrom` som manuell-veien —
  ikke en kopi. Ved overlapp settes play-raden ikke inn; varselet sier hvilke tidsrom som
  vek og at den manuelle raden er beholdt.
- **1c `668b834f` — eksportfeilen er ikke lenger taus.** `håndterEksport` hadde
  `try/finally` uten `catch`; kast ble stille konsoll-rejection = «virker ikke» uten spor.
  Nå vises `e.message` i rød banner. **`xlsx`-sikkerhetsbyttet er irrelevant her** —
  timer-eksporten bruker allerede `exceljs`; FTD/økonomi er eget spor.

🟡 **ÅPENT på 1c:** det faktiske exceljs-kastet er **ikke pinnet**. Chrome-verktøyet nådde
aldri `document_idle` (presence-WebSocket holder siden «busy»). Vei videre: deploy catch-en
til test, kjør eksporten, les `e.message` i banneret. Server-side-flytt holdes tilbake til
kastet er identifisert.

**DoD klikktelling (fabels krav):** ingen av de tre fiksene endrer klikktall — 1a leser rent
fra lokal SQLite, 1b beholder play på 3 tapp (fjerner kun avvist-risiko), 1c er 2 klikk.
Det er et **funn**, ikke et tomrom: «mange klikk»-inntrykket adresseres i ORDRE 2s
designrunde (dagskort-åpning).

**Reload:** mobil 1a+1b er JS-endringer → Metro-reload i dev. TestFlight krever nytt
EAS-bygg (native uendret, men `@sitedoc/shared`-endringen må inn i bundelen).

**Branch-rydding 2026-08-20:** `fix/pakke-a-sikkerhet` merget + slettet på origin.
`fix/endringslogg-web` merget (`b4159178`) — den var **ikke** overflødig; `ce994756`
(ord-nivå diff, 133/133) hadde ligget ferdig og umerget siden 16.08.

**Venter på Kenneth:**

- **A4 Norkart** — utsatt, dialog tar tid. Kode urørt til ny nøkkel finnes.
- **Browser-verifisering av A1** etter test-deploy: dokument med tabeller rendrer, tegning
  kan inspiseres med hover-highlight. Bommer SVG-profilen, ser man det der.
- **TestFlight bygg 45** — testliste i [testliste-bygg-45.md](testliste-bygg-45.md).
- **Brannmur** — venter på LAN + fysisk konsoll. Ingenting eksponert utenfra (målt).

**Åpne fabel-saker:** repeater-prinsippet · papirkurv-sletterettigheter · mappe-modellens
flyt-spørsmål (punkt 4 i revidert synlighetsvedtak).

⚠️ **Statusfilene i `relay/status/` er utdaterte** (2026-08-20) — `mobil-device` sier
«FERDIG» fra S1-runden, `utlegg` sier «BLOKKERT» på noe som ble merget for en uke siden.
Denne tavla er sannheten; statusfilene oppdateres av agentene selv og drifter.


---

## EAS-byggteller (kvote ~15/mnd, fri plan — nullstilles den 1.)

> Ordre 1 ([SAMARBEIDSREGLER § Cowork leveranse-ansvar](SAMARBEIDSREGLER.md#cowork-leveranse-ansvar-ordre-2026-07-14)): cowork sporer EAS-bygg her. Ved **12 bygg/mnd** → stopp + sjekk klar-tilstand + flagg i status før nytt bygg fyres. Dato/# bekreftes mot `eas build:list`.

🔴 **DENNE TABELLEN ER FJERNET 2026-08-31 — den var et duplikat som drev.**

**Kanonisk byggteller: [eas-build-veileder.md § Bygg-logg](eas-build-veileder.md).**
Ikke før tall her; les dem der, og les dem der fra `eas build:list`.

**Hva som skjedde:** tavla førte kun `production`-byggene og sa «2 brukt, ~13 igjen» for
august. Veilederen var **allerede rettet 28.08** til «12 bygg, 11 tellende, ~4 igjen» — men
cowork leste bare tavla, korrigerte den mot `eas build:list`, og kom til ~3 igjen fordi det
errorede bygget 17.08 ble regnet som brukt. Veilederen visste at det var en CocoaPods 429 fra
EAS-infra som eksplisitt *«does not count towards usage»*.

**To registre for samme tall, og begge tok feil på hver sin måte.** Kenneth 2026-08-30:
*«vi kan aldri duplisere hverken UI eller kode»* — det gjelder tellere også. Tavla peker nå,
og teller ikke.

**Status 2026-08-31: 12 bygg, 11 tellende, ~4 igjen. Reset 1. september.**

**Lærdom 43→44:** to mislykkede fyringsforsøk på 43 brente **null kvote** — begge feilet under credential-validering før byggestart. Første: `~/.zshrc:17` manglet linjeskift mellom to `export`-linjer → `Invalid Apple Team Type: INDIVIDUALexport`. Andre: Apple 403 «This provider does not exist» da de nå korrekt parsede `EXPO_APPLE_*`-variablene ble sendt i stedet for EAS' lagrede credentials. Kvote telles først når bygget faktisk starter.

**Juli 2026 — 4 bygg brukt (av ~15), ~11 igjen.** Kilde: `eas build:list --platform ios` (ikke gjetning — forrige teller hadde feil datoer og utelot #37).

| # | Dato | Commit | Profil | Formål |
|---|------|--------|--------|--------|
| 37 | 2026-07-01 | `bc744f82` | production | mobil-MS + F-G |
| 38 | 2026-07-11→13 | `d1b96cd5` | production | F4-serien (identitetsforsoning + attestering-deadlock + synk-robusthet) |
| 39 | 2026-07-13→14 | `cd3efcb5` | production | S-A tombstone + del 6 (F-b/e/f/g) + footer |
| 40 | 2026-07-15 | `43299d03` | production | timer F2/F3/F5 + edge #1 (byggeplass per rad + matpause-bærer). Build `15a47804` → TestFlight |

Terskel 12/mnd ikke nær. **#40-lærdom:** EAS autoIncrement teller mot EAS' egne byggrecords, ikke ASC — første submit feilet på “build number 40 already used” (ASC hadde en 40 EAS ikke kjente). Bygget var intakt; ingen kvote brent på retry.

## 🔵 PROD-LIVE MERKNAD — sidebar-label byttet for ALLE (2026-07-14)

`nav.sok` «Søk»→«Dokumentsøk» + `nav.kontrollplan` «Kontrollplaner»→«Kontrollplan» rendres i gammel `HovedSidebar` (`sidebar-elementer.tsx:131,145`) — **ikke** bak `nyNavigasjon`-flagg. Kilde: `73f88112` (finnbarhet i18n), live i prod via develop→main-deploy **`43299d03`** (2026-07-15). **Pilot-support:** etiketten byttet for ALLE brukere, ikke bare ny-nav — bevisst (unngår label-mismatch på tvers av flagg-tilstand, jf. Lokasjoner/Byggeplasser). `firmaNav.innstillinger`→«Firmaprofil» er derimot INERT i prod (gammel firma-nav hardkoder «Innstillinger»).

## 🔴 SIKKERHET — flyttet til [sikkerhet.md](sikkerhet.md) (2026-08-28)

Punktet om uautentisert tilgang til sjekkliste-/oppgavebilder sto her med en
overskrift som hadde mistet kroppen sin — innholdet under hadde drevet over til
arkivmal-PDF. Vurderingen, de fire funnene om `/uploads/` og hva som er målt trygt
står nå samlet i [sikkerhet.md](sikkerhet.md). **Ikke dupliser hit.**

> 🟢 **ARKIVMAL I PROD 2026-08-16 (`c0b9f826` + runde 2).** Server-side PDF via Playwright erstatter ikke klient-utskriften ennå, men er komplett i vedtatt form: repeater-bilder i full bredde under egen rad (ikke samlet bakerst), løpenummer «Bilde 07 · 13.08.2026 10:41» lest fra `Vedlegg.bildeNr` med fallback til dokumentrekkefølge, IMG-filnavn og dokument-id ute, side 1-marger rettet (dobbel padding fjernet). **Rendertid 7,46 s på BEF-001** (73 bilder) — Kenneth målte i prod, tallet avblokkerer ytelsesspørsmålet.
>
> **Fabel-vedtak bak dette:** `arkivmal-repeaterbilder-vedtak-fabel-2026-08-15.md` + `arkivpdf-seks-funn-vedtak-fabel-2026-08-16.md`, begge in-repo i `docs/redesign/`. Mockup: `docs/redesign/arkivmal-pdf-mockup/`.
>
> **Gjenstår før klient-utskriften kan fjernes:** endringsloggen er den siste flaten som ikke gir mening for en leser — vær-rader gjentas (nøkkelrekkefølge varierer, ikke reell endring), «5 rader (14 bilder) → 5 rader (14 bilder)» sier ikke hva som endret seg. Samlet runde ligger i `relay/inbox-endringslogg.md` per Kenneths ønske om færre deploys. Sju øvrige saker fra mockup-gjennomgangen er ført i BACKLOG (statusblokk-etiketter, befaring som dokumenttype, to nye utskriftsformer, RUH/HMS, vedlegg-radformat, `bildeNr` i app, værsnapshot).

> 🟢 **LUKKET I PROD 2026-08-15 — målt sum 0.** `audit-sensitive-apen-sti.ts` (read-only, mot prod-DB) viser **null** sensitive fil-referanser på åpen `/uploads/`-sti: timer (tillegg+utlegg), kompetanse, maskin, `Image.file_url` og feltvedlegg i `Checklist`/`Task.data` — alle 0.
>
> **Veien dit, samme dag:** åpen `uploads/` ryddet (104 jpg → 102 slettet: 73 migrerte originaler + 2 foreldreløse + 27 uten referanse, **88 MB**). To rader i `timer.sheet_tillegg_vedlegg` sto igjen på åpen sti og ble migrert med `migrer-sensitive-filer-til-privat.ts --utfor`. Prod-dump før inngrepet: `~/backup/sitedoc-pre-slett-20260815-1251.dump`.
>
> **To hull funnet ved oppryddingen** (branch `fix/s1-feltvedlegg-privat`, merget `160c269a`):
> 1. `apps/mobile/src/components/rapportobjekter/FeltDokumentasjon.tsx:146` kalte `lastOppFil` med tre argumenter → `privat` falt til default `false`. Dette kallet går utenom `OpplastingsKoProvider` (som utleder `privat` korrekt fra id-ene). Steg 4 ville **avvist** disse opplastingene, ikke sikret dem.
> 2. `sheet_utlegg_vedlegg` (U1, 2026-08-08) manglet i alle migreringsscripts — lagt til som Type 4.
>
> **Prosessfunnet er viktigst:** S1 hadde **to** scripts, og bare `migrer-bilder-til-privat.ts` ble kjørt mot prod. `migrer-sensitive-filer-til-privat.ts` dekket timer hele tiden — den ble aldri kjørt. Ingenting fanget det; hullet ble funnet ved en filopprydding, ikke av en gate. Alle 15 kallsteder til `lastOppFil`/`/api/upload` er nå kartlagt (mobil-device punkt 4): de 9 øvrige uten `privat` er prosjektmedia, modeller, punktskyer, mapper og NS3420-import — ikke persondata.
>
> **Gjenstår:** `--rydd-originaler` (venter til test-DB også er migrert) · steg 4 hard validering (etter EAS-adopsjon) · test-miljøet ikke auditert.

## Branch-detaljer — aktive brancher (én rad per branch, ikke per agent)

> Hvem som sitter hvor står i **STATUSTAVLE** øverst. Denne tabellen er detaljnivået: hvilke filer branchen eier, hva som er committet, hva som gjenstår. Rad fjernes når branchen er merget + slettet.

> Kontrollflate for Kenneth ([SAMARBEIDSREGLER § Opus-livssyklus](SAMARBEIDSREGLER.md#opus-livssyklus--fire-faser-vedtatt-2026-07-16)). Rad skrives **før** økta åpnes; fjernes når branchen er merget + slettet. **Tom tavle = ingen aktive økter.** Ingen to rader deler arbeidstre eller fil.

| Økt | Arbeidstre | Branch | Eier filer | Åpnet | Status |
|---|---|---|---|---|---|
| **Malarkiv AM4b (lån-dialog ved skala)** | `SiteDoc-kontrollplan` | `feat/malarkiv-skala` | `apps/api/src/routes/bibliotek.ts` (ny `hentMalInnhold`) · `apps/web/.../firma/malarkiv/page.tsx` (lån-dialog: `LaanFraSentralarkivDialog` + `MalRad` + `FeltForhandsvisning`) · `apps/web/.../malbygger/PalettElement.tsx` (eksporter `felttypeNokler`) · i18n (9 nøkler × 15) | 2026-09-05 | 🟢 **Kodet, pushet (fra develop `a7f112da`).** «Velger ved skala»-mønsteret (L4) i lån-dialogen: **L1** inspiser-før-lån (rad → read-only feltliste, feltnavn+type i rekkefølge gruppert på FØR/UNDER/ETTER slik lån-mutasjonen bygger malen; lån-knapp i preview + på rad) · **L2** kollapsbare kapitler med antall-header, start kollapset >20 maler, kun økt-tilstand (`useState<Set>`, ikke localStorage/DB) · **L3** søk over navn+kode, treff auto-utbrettes, tomt søk → kollaps-tilstand. **🔴 Gate-funn løst (målt):** `hentStandarder` selecter IKKE `malInnhold`; eager-lasting = O(alle felt i hele arkivet) per dialog-åpning → ny **lazy** `bibliotek.hentMalInnhold` henter felt for ÉN mal, kalt først når previewen åpnes. **Ingen delt komponent** (fabel-vedtak 05.09) — BL gjenbruker spesifikasjonen. web build + mobil typecheck + lint (0 errors) + shared 636 grønt, i18n 13-generert. Ingen migrering. **Ingen prod/test-deploy ennå. DoD ÅPEN:** skjermbilder til fabel-gate med seedet arkiv >20 maler (kollapset start, søk, inspiser, lån) + klikk-tall — venter Kenneths test-deploy + >20-seed. |
| **Malarkiv AM4 (bolk 2 UI)** | `SiteDoc-kontrollplan` | `feat/firma-malarkiv-ui` | `apps/api/src/routes/firmamal.ts` (+3 ruter) + `mal.ts` (include) + `modul.ts` (steg 5-seeding) · `apps/web/.../firma/malarkiv/page.tsx` (ny) + `MalBygger.tsx` + `MalListe.tsx` + `firma-nav.tsx` + `firma/layout.tsx` · i18n (57 nøkler × 15) · `docs/claude/migrering-reporttemplate.md` | 2026-09-04 | 🟢 **Bolk 2 committet (fra develop `ca83c9a2`).** Steg 2 (arkivsiden, amber `/dashbord/firma/malarkiv` — rute-avvik fra `/oppsett/firma/*` gatet av Kenneth: den ga prosjekt-sone) + steg 3 (promoter + badges + L6 «Oppdater» i MalBygger) + steg 4 (ny-mal «Fra firmaarkivet» + L2-badges i MalListe) + steg 5 (firmamal-seeding i `modul.aktiver`, additivt, syv inventar-linjer bevart, ingen åttende funksjon). Nye ruter: `kanPromotere`/`listeForProsjekt`/`oppdaterKopiFraHovedmal`. API-typecheck + web build + 189 web-tester + i18n 13-generert grønt. **🔴 L2-nyanse til fabel-gate:** «Erstatter standardmal»-badge er BEREGNET ved visning (ikke lagret). **L8 (full firma-modus i MalBygger) = egen branch `feat/malbygger-firmamodus` etter dette** (Kenneth-vedtak, egen gate). Ingen migrering i denne branchen. Ingen prod/test-deploy ennå. **Venter test-deploy for E2E + skjermbilder til fabel-gate.** |
| **Malarkiv AM4 (bolk 1)** | `SiteDoc-kontrollplan` | `feat/firma-malarkiv` | `packages/db/prisma/schema.prisma` + migrering `20260904120000_malarkiv_hms_kolonner` · `apps/api/src/routes/firmamal.ts` (ny) + `trpc/router.ts` · `docs/claude/migrering-reporttemplate.md` | 2026-09-04 | 🟢 **Bolk 1 committet (fra develop `171995ef`).** Additiv migrering (5 kolonner: `organization_templates.subdomain`/`hms_synlighet`/`standard_for_nye_prosjekter`/`laant_fra_bibliotek_mal_id` (B4, FK SetNull→BibliotekMal) + `report_templates.versjon_av_hovedmal`; kun ADD COLUMN, to-stegs-policy) + `firmamal.*` tRPC-ruter (`list`/`hent`/`opprett`/`oppdater`/`slett`/`promoter`/`kopierTilProsjekt`/`laanFraSentralarkiv`). L5 avstamning via `organizationTemplateId`+`versjonAvHovedmal`; slett→SetNull via schema-FK; firma-admin-gate (L7) på skriv/promoter/lån, prosjektadmin-gate på henting; L9 fane-filter; `config.zone` verbatim i begge kopiretninger. **B4 (Kenneth 04.09): `laanFraSentralarkiv` setter strukturert peker `laantFraBibliotekMalId`, ikke fritekst i description** — avviket fra første rapport lukket i bolk 1 (skjemaet ferdig ⇒ bolk 2 = ren UI). API-typecheck + `@sitedoc/web` build + rot-testsuite (189 web) grønt. Ingen prod, ingen test-deploy ennå. **Bolk 2 (UI, steg 2-5) = egen branch etter test-gate.** |
| **Mobil arkiv-PDF (Fase 1)** | `SiteDoc-mobil-device` | `feat/mobil-arkiv-pdf` | `apps/mobile/app/sjekkliste/[id].tsx` · `packages/shared/src/i18n/*.json` (2 nøkler × 15) · `docs/claude/dokumentgenerering-plan.md` (felt.ts-presisering) | 2026-08-18 | 🟢 **Fase 1 committet — additivt.** Mobil kaller nå `trpc.arkiv.rendr` (server-generert arkiv-PDF, samme motor som web) som **primær** vei: base64 → `cacheDirectory` via `expo-file-system/legacy` → deles med eksisterende `expo-sharing`. Mangel-kontrakt speiler web (`renderTimeout`→«prøv igjen», `manglendeVedlegg`→«N mangler», `komplett`→stille; inline, ingen toast). Offline (`useNettverk`) → «PDF krever tilkobling», mutasjon fyres ikke. Header: primær `Share2`=arkiv + fallback-pill «Lokal» (`Printer`-ikon) = urørt `expo-print`-vei. **`expo-print`-koden røres ikke** (Fase 3, egen gate). **Måling meldt:** `felt.ts` kan IKKE avfryses selv etter Fase 3 (`renderFelt` lever i `arkivmal/innhold.ts` = server-arkiv); det er `byggSjekklisteHtml`-grenen i `sjekkliste.ts` som dør. Én PDF-vei i mobil (kun sjekkliste). Auth = Bearer på tRPC-klienten (bekreftet mot `context.ts`). typecheck mobil grønt, i18n +2×15. **⏳ Venter enhets-verifisering i Fase 2 (EAS-bygg, batches — ikke fyrt).** Ingen migrering. Ingen prod. |
| **App-felt (vær + bildeNr)** | `SiteDoc-mobil-device` | `feat/app-vaer-bildenr` | Sak B: `FeltDokumentasjon.tsx` (web+mobil) · 4 skjema-hooks · `shared/utils/bildeNr.ts`. Sak A: `useAutoVaer.ts` (web+mobil) · mobil-prefyll (2 hooks) · `VaerObjekt.tsx` (mobil) · `providers/VaerKoProvider.tsx` (ny) · `lib/trpc.ts` (vanilla) · `shared/utils/vaer.ts` | 2026-08-16 | 🟢 **Sak B committet** (`ead0179b`, pushet). 🟢 **Sak A committet:** målrettet prefyll-fjerning (kun vær-anker; prod: 1 væranker i Befaringsrapport-malen, 22 datofelter urørt), umiddelbar henting ved satt/endret tidspunkt (time nærmest klokkeslett, delt `byggVaerSnapshot`), offline vær-kø (`VaerKoProvider` — «venter»-markør på feltet ER køen; reconnect-sweep henter for LAGRET tidspunkt via archive-API + vanilla-tRPC), tre UI-tilstander. No-op verifisert (`likForDiff`, `sjekkliste.ts:676`). typecheck web+mobil+shared + 475 shared-tester grønt. 🟢 **(d) PDF-resolve ved finalisering committet (isolert):** ved terminal-transisjon (`endreStatus`, sjekkliste+oppgave) løses «venter»-vær-felt server-side for det LAGREDE tidspunktet (archive-vær) og persisteres i `data` — merkes `hentetIEttertid`; feilet henting → `status:"ikke_registrert"` permanent (`services/vaer-finalisering.ts`, 7 tester). Guard i `oppdaterData` (begge): finalisert dokument dropper vær-felt-skriving stille → vær-køen kan aldri overskrive frosset snapshot. `felt.ts` fallback «Ingen værdata»→«Ikke registrert». Server-side vær-henting ekstrahert til `services/vaer.ts`. typecheck+lint+vitest grønt. 🟢 **Simulator-verifisering BESTÅTT (2026-08-16, iOS-sim mot api-test, orakel via dev-login):** (1) online snapshot for satt tidspunkt — befaringstidspunkt 14.08 kl 20:44 → Vær = 12 °C/overskyet/0.76 m/s/7.9 mm = eksakt archive-fasit for 14.08 kl 20, IKKE i dag (16.08: 14.2 °C/0 mm); (2) `VaerKoProvider`-sweepen — plantet «venter»-markør (lagret tidspunkt 15.08 kl 14) resolvet på ~8 s til 15.4 °C/Lett yr/1.41 m/s/8.1 mm = eksakt fasit for 15.08 kl 14, synket til SQLite + server. Begge resolve-veier hentet for LAGRET tidspunkt, ikke tilkoblingstidspunkt. **⚠️ Forbehold:** simulatoren kan ikke gjøres NetInfo-offline (deler Mac-nettet), så `useAutoVaer` sin offline-**skrivegren** ble ikke trigget av ekte offline — «venter»-markøren ble **plantet** for å kjøre sweepen. Begge resolve-veier er dermed enhet-verifisert; residualet er selve markør-skrivingen (dekket av logikk + at sweepen konsumerte nøyaktig markør-formen). Faithful ekte-offline-test krever ekte enhet i flymodus. **Fil-overlapp med «S1 Fase 1b» på web `FeltDokumentasjon.tsx`.** Ingen migrering. **Ingen prod.** |
| **Modul-onboarding (seed-policy)** | `SiteDoc-mobil-device` | `feat/seed-dispatch-settfirmamodul` (steg 3+4) | `apps/api/src/services/seed/index.ts` · `apps/api/src/routes/organisasjon.ts` · `apps/api/src/routes/timer/onboarding.ts` | 2026-08-11 | 🟢 **Steg 1 (`921a221e`) + steg 2 (`2fde8565`) MERGET develop + test-verifisert**; backfill kjørt prod (1 rad: A.Markussen-lonnsart). **Steg 3+4 (generisk seed-dispatch) diff-klar** (ORDRE blokk 24/25): ny `seedFirmamodulKatalog(slug, org)` kalles fra `settFirmamodul` ETTER kjerne-tx commit (kryss-DB → kan ikke være i tx-en). Per-datatype `try/catch` → `feil[]` (én feilende datatype blokkerer ikke resten); logges tydelig med org+datatype, aldri svelget. `aktiverNivaa1` = tynn inngang (base via dispatch + Nivå 2 kun ved `inkluderNivaa2`); `seedTimerForOrganization` retiret. `aktiverTomKatalog` uendret (kun interne prosjekter, ingen katalog). **maskin + varelager: ingen hook** — begge dokumentert i dispatch-koden (maskin=enums; varelager=firma-definert uten universell default, steg-4b Beslutning 8). 4 nye unit-tester (feil-isolasjon + no-op-moduler). Api-only, ingen migrering, ingen prod. **Steg 5** (onboarding.status 3-verdi + `mangler`-rapportering) egen gate. **Navngitt oppfølger:** `aktiverTomKatalog` bør selv skrive `egen_katalog`-policy-rader; datatype `varekategori` reservert for evt. framtidig varelager-hook. |
| **Firmarolle-konsolidering** | `SiteDoc-mobil-device` | `fase2-firmarolle-enkilde` | `apps/web/src/kontekst/firma-kontekst.tsx` + 7 lesebaner | 2026-08-10 | 🟢 **Fase 1 MERGET develop (`97f55fd5`).** **Fase 2 (én lesekilde) fabel-designgodkjent** (`FABEL-GODKJENNING-fase2-firmarolle.md`) — 8 kode-lesninger → `kanAdministrereFirma`, `erCompanyAdmin` fjernet, `BrukereFane` leser `firmaRoller` direkte. DoD browser-verifisert: Mathias (user + firma_admin) firma-lenke synlig i BEGGE nav. Kode-divergens lukket; data-divergens består (vakten = tripwire). **Venter Kenneths merge.** **Fase 3** (skrivebaner + `admin.ts:455` + avvikling `company_admin` fra `users.role`): **venter stabilitet i prod + migreringsgate hos Kenneth — ikke åpnet.** **Navngitt oppfølger (egen sak):** multi-firma firma-admin — `valgtFirma` settes ikke ved >1 medlemskap (`firma-kontekst.tsx:83-87`) ⇒ all firma-gating dør; krever firma-velger m/lagret valg + `hentBrukersOrg`-primærorg. |
| **Lagringsstatistikk** | `SiteDoc-utlegg` | `feat/lagringsstatistikk` | `packages/shared/.../lagring.ts` (+test) · `apps/api/src/routes/lagring.ts` + `trpc/router.ts` · web `admin/lagring/page.tsx` (+layout-nav) + `firma/fakturering/page.tsx` · i18n · `docs/{api.md}` | 2026-08-11 | 🟢 **Kodet, diff-klar (fra develop).** `lagring.oversikt` (sitedoc-admin: per firma×prosjekt×modell + standalone + foreldreløse) + `lagring.firmaOversikt` (firma-admin, per prosjekt). Aggregering on-demand, cache 1t, ren `aggregerLagring` i shared. **Akse = `primaryOrganizationId` (eierskap)**, divergerer bevisst fra admin.ts/grense. **Foreldreløse bilder (24 % prod) = egen post, aldri fakturerbar; fakturerbart ≠ faktisk diskbruk.** **Dekningsgrad-restpost:** filer uten målt størrelse (`file_size NULL`) per modell, vist når >0 (fakturering krever 100 % dekning). 🔴 **`drawings.file_size` IKKE strammet** — skrivestien lager DWG-layouts uten fileSize (`tegning.ts:187,539`); NOT NULL ville gitt 500. Ingen migrering. shared 455 + api/web tsc + api-lint grønt, i18n-paritet 3457/3457. **Ingen prod.** |
| **Deaktiver-mønster** | `SiteDoc-utlegg` | `feat/deaktiver-monster` | `apps/web/src/components/deaktiver/*` (3 nye) · `expenseCategory.ts` (deaktiver/aktiver) · 4 timer-flater · i18n · `retningslinjer/deaktiver-monster.md` | 2026-08-12 | 🟢 **Kodet, diff-klar (fra develop).** Delte `DeaktiverKnapp`/`VisInaktiveToggle`/`InaktivBadge`; `Power`-ikon overalt, `title=`→`Tooltip` (konsekvenstekst «skjules for nye reg., eksisterende beholder den»), «Vis inaktive (N)», hjelpetekst. Ny `expenseCategory.deaktiver`/`aktiver` (integritet verifisert: `ordningVedFoering` NOT NULL, ingen mellomtilstand). 4 timer-flater hevet. api/web tsc + lint grønt, i18n-paritet 3454/3454. Ingen migrering. **Ingen prod.** |
| **E2E-opprydding** | `SiteDoc-utlegg` | `feat/e2e-opprydding` | `apps/api/src/routes/admin.ts` (`sweepE2EFirmaer`) · `tests/e2e/global-setup.ts` · `apps/api/scripts/roykt-grense.ts` · `tests/e2e/README.md` · `api.md` | 2026-08-12 | 🟢 **Kodet, diff-klar (fra develop).** `admin.sweepE2EFirmaer` (sitedoc_admin + **env-guard `sitedoc_test`**, sletter `E2E%` eldre enn 24t uten prosjekter) kalt av `global-setup` ved oppstart. `roykt-grense` fikset (E2E-prefiks + slett org). **Funn:** playwright-suiten oppretter ingen org; org-søppelet var fra seed-live-bevis (ad-hoc). **🟡 Meldt til cowork:** «Testfirma AS (agent-test)» er et permanent fikstur uten E2E-prefiks — omdøpe (berører seed) eller la stå? Venter cowork-svar. api tsc + lint grønt. Ingen migrering. **Ingen prod.** |
| **Utlegg-ordningsmodell** | `SiteDoc-utlegg` | `feat/utlegg-ordningsmodell` | `packages/shared/src/utils/utleggOrdning.ts` · `apps/api/src/routes/timer/expenseCategory.ts` · `apps/web/.../timer/[id]/page.tsx` · `docs/claude/timer.md` | 2026-08-08 | 🟢 **U1 prod (`e37621e1`). U3 web MERGET develop + E2E GATET** (DB CHECK + API-guarder + 6 browser-bevis mot mockup). U2 utsatt. Neste: U4 mobil (bygg 45) |
| **Utlegg U5 — overstyring-UI** | `SiteDoc-utlegg` | `feat/utlegg-u5-overstyring` | `apps/api/.../timer/expenseCategory.ts` · `apps/web/.../firma/timer/utleggskategorier/page.tsx` · `oppsett/prosjektoppsett/page.tsx` · `timer/[id]/page.tsx` (sats-hint) · i18n | 2026-08-11 | 🟢 **Kodet, diff-klar (fra develop).** Firma-admin `settOrdning` + overstyring-CRUD; ny `firma/timer/utleggskategorier`-fane (ordning per kategori + prosjekt-overstyring + navnekollisjon-varsel + immutabilitets-mikrotekst); prosjektadmin read-only i prosjektoppsett; sats-hint-fiks. Ingen migrering. Build 2/2. **Browser-verifisering venter deploy til test.** Gjør U3 ferdig. **Ingen prod** |
| **Dataeksport (server-side dokumentgenerering)** | `SiteDoc-mobil-device` | `feat/eksport-fase2-filer-csv` (fase 2) | `apps/api/src/services/eksport/{arkiv,filer,csv,felles,eksport-worker}.ts` · `routes/eksport.ts` | 2026-08-11 | 🟢 **Fase 1 (infrastruktur) diff-klar** (blokk 28) — `EksportJobb`-tabell + migrering `20260811160000` + poll-worker + stream-zip + `verifiserKanEksportere`. **Fase 2 (filer + manifest-innhold + CSV) diff-klar** (blokk 28/29): `samleProsjektFiler` henter alle filer for prosjektet (bilder via Checklist/Task→ReportTemplate, tegninger + originaler + revisjoner, FtdDocument, utleggs-/tilleggsvedlegg fra timer-db) → strømmes fra disk til zip m/ dedup; manglende disk-fil markeres i manifest (feller ikke). `byggTimerCsv`/`byggUtleggCsv` = rådata-CSV (`;`, UTF-8 BOM, norsk komma). Manifest binder hver fil til domeneobjektet + `avgrensninger[]`. PointCloud + PDF-dokumenter bevisst utelatt (fase 3). Nedlastings-URL bumpet 10→60 min (Range-requests re-valideres per chunk). **Activity-logging** på `bestill` + `hentNedlastingsUrl` (sistnevnte nå mutation — revisjonspliktig utstedelse) m/ ip/userAgent (plumbet gjennom delt context-stamme, TS-tvunget på api+web+test-harness). 10 unit-tester. Live-smoke: kjerne-DB-veien OK (lokal sandbox mangler timer-tabeller → full end-to-end = Kenneths test-verifisering). **Migrering (fase 1) gates av Kenneth.** **Fase 3** (PDF-renderer, egen container) venter fabels mal-mockup + at fase 1+2 er levert/verifisert. **Ingen prod.** |
| **Utlegg modelljustering** | `SiteDoc-utlegg` | `feat/utlegg-ordning-justering` | `packages/shared/.../utleggOrdning.ts` (+test) · db-timer schema + migrering `20260811130000` · `apps/api/.../expenseCategory.ts` (+`.test.ts`) + `dagsseddel.ts` · web `utleggskategorier/page.tsx` + `timer/[id]/page.tsx` · mobil `UtleggSeksjon.tsx` + `timerSync.ts` + `schema.ts` · i18n · `docs/claude/timer.md` | 2026-08-11 | 🟢 **Kodet, diff-klar (fra develop).** Gate 1: **`sats`→`lonnstillegg`** (homonym-fiks, enum+3 CHECK+delt utledning+UI+i18n) · **`fakturert` ut av valgbare** (enum beholdt for historikk, `SETTBAR_ORDNING_ENUM={utlegg,lonnstillegg}`) · nye `satsbasert`+`muligSkattepliktig` på ExpenseCategory (firma-admin-toggle) · **U5 upsert-test** (samme id, aldri delete+create; fakturert avvist). Migrering: data-rename + 3 CHECK-recreate + 2 kolonner. shared 441 + api/web/mobil tsc + api-lint + 3 upsert-tester grønt, i18n-paritet 3446/3446. **🔴 Migrering gates av Kenneth. U4→prod blokkert til dette er inne.** Gate 2 (`refusjonsKontonummer` på kjerne-`OrganizationSetting`) etter. **Ingen prod** |
| **Utlegg U4 — mobil** | `SiteDoc-utlegg` | `feat/utlegg-u4-mobil` | `apps/api/.../timer/expenseCategory.ts` (`katalogForMobil`) + `dagsseddel.ts` (`syncBatch`/`hentEndringerSiden` utlegg) · `apps/mobile/src/components/timer-detalj/UtleggSeksjon.tsx` (ny) · mobil db/schema+migreringer · `timerKatalog.ts` · `timerSync.ts` · `OpplastingsKoProvider.tsx` · `bildeRegistrering.ts` · `app/timer/[id].tsx` · i18n · `docs/claude/timer.md` | 2026-08-11 | 🟢 **Kodet, diff-klar (fra develop).** Utlegg på mobil (mockup 8c), offline-først, speiler tillegg 1:1. **Ordning utledet aldri valgt; klient stempler `ordningVedFoering`+`foertVed` ved FØRING, server re-utleder ALDRI ved sync** (motsatt av web-stien — bevisst). `createdAt`=klient-`foertVed` (reviderbart; tillegg-hullet ikke kopiert → oppfølger). Kamera-primær, beløp før bilde, Lagre gated på kvittering, ≥44 px. Offline-cache via `katalogForMobil` (5. pull, kaster før sletting). api+mobil tsc + lint grønt, i18n-paritet OK. **Reload: ny build (mobil-JS).** **Simulator-verifisering + koordinering med mobil-device-sporet før merge. Ingen prod** |
| **S1 Fase 1b — bilde-signering** | `SiteDoc-mobil-device` | `feat/s1-fase1b-bilde-signering` (steg 1) | `apps/api/src/utils/vedleggSignering.ts` (+test) · `routes/{bilde,hms,sjekkliste,oppgave}.ts` | 2026-08-12 | 🟢 **Steg 1 (signeringsinfra) diff-klar** — prod-tall inne (union 39 filer, 1 foreldreløs, 10 kun-images, 28 i begge). Ny delt rekursiv `signerVedleggIData`/`signerBilder`/`signerDataRad(er)` signerer bilde-URL ved EMISJON (aldri persistert → `slettMedUrl`s eksakt-match består). Påført display-emisjonene: `bilde.hentForProsjekt` (galleri) + `sjekkliste/oppgave.hentForProsjekt`+`hentMedId` (data+images) + `hms.hentForProsjekt`/`hentFirmaOversikt` + `oppdaterData`. `slettMedUrl` normaliserer query bort (`normaliserFilSti`). 6 unit-tester (rekursjon repeater+attachments, ingen mutasjon). **Nyanse rapportert:** post-migrering finnes ingen åpne URL-er → usignert emisjon = brutt visning (401), ikke lekkasje; status-transisjons-returer (ikke gjengivelses-veier, klient refetcher) venter cowork-avklaring. Incidental: pre-eksisterende ubrukt `erAdmin`→`_erAdmin`. **Steg 2 (opplasting→privat) diff-klar** (branch `feat/s1-fase1b-opplasting-privat`, på steg 1): web felt-vedlegg (`FeltDokumentasjon`+`TegningsModal`) → `?privat=1` (umiddelbar); mobil-kø utvidet til bilder (sjekkliste/oppgave, nytt EAS-bygg); `bilde.opprett*` myk validering (advarsel ved åpen sti, aksepterer begge — server kan ikke skille klientversjon). To-stegs: hard validering (steg 4) etter EAS-adopsjon, TODO i kode. **Steg 3** (migrering, gated — disk-script beskrives+gates før bygging) → **4** (hard validering). **Ingen prod.** |
| **Mal-integritet** | `SiteDoc-utlegg` | `feat/mal-integritet` | `packages/db/prisma/schema.prisma` + migrering `20260810120000` · `apps/api/.../mal.ts` + `bibliotek.ts` · `apps/web/.../MalListe.tsx` · i18n | 2026-08-11 | 🟢 **Kodet, diff-klar (fra develop).** SLETT-VERN: `slettMal`/`slettObjekt` teller dokumenter (aktive+papirkurv) → nekt m/ lesbar melding; `Task.template` SetNull→**Restrict** (DB-backstop). UNIKHET: funksjonelle unik-indekser `(projectId, lower(btrim(navn/prefiks)))`, prefiks partiell eks-PSI; app-validering `opprett`/`oppdaterMal` + auto-ledig i `kopier`/`importerMal`. Build 2/2. **🔴 Migrering FEILER ved dubletter — rydd DB først** (skann: `~/mal-dubletter-skann.sql`; prod REN, test ryddes av Kenneth). Oppfølgere under. **Ingen prod — Kenneth kjører** |
| **Seed manglende firmakatalog** | `SiteDoc-utlegg` | `feat/seed-manglende-katalog` (`966ed8db`) | `apps/api/src/services/seed/index.ts` · `apps/api/src/routes/admin.ts` · `seedManglende.test.ts` · `docs/claude/timer.md` | 2026-08-10 | 🟢 **MERGET develop. Live-bevis grønt på test (begge varianter).** `admin.seedManglendeFirmakatalog` (sitedoc_admin) — idempotent, **kun `expenseCategories`**. Import-org: `egendefinert=3` uendret før/etter seed (importerte lønnsarter urørt). Enhets-testet + live 0→5/re-kjør=hoppet. Ingen migrering. **⏳ Venter prod:** etter develop→prod-deploy, seed A.Markussen (`4488fe17-…`) → `{opprettet:5, hoppet:false}`, lønnsart står på 44. Oppfølgere: **tre-tilstands-guarder** (aldri onboardet→seed / onboardet→hopp / bevisst egen katalog→hopp+ikke ufullstendig — føring Kenneth 2026-08-10, A.Markussen `seed_nivaa=1`=0 er ØNSKET; `onboarding.status` overrapporterer ufullstendig; se timer.md § Onboarding) + settFirmamodul-wiring; prosjektmodul-variant (998/RUH) |
| **Firmarolle Fase 2** | `SiteDoc-mobil-device` | `fase1-firmarolle-vakt` → Fase 2 | `firma-kontekst.tsx` · `Toppbar.tsx` · `BrukereFane.tsx` · `kompetanse` | 2026-08-10 | 🔵 **Fase 1 (vakt) i prod.** Fase 2 = én lesekilde (`kanAdministrereFirma`), 8 kode-lesninger. Fabel-godkjent ordre v2. Fase 3 (migrering) IKKE hastet |
| **Mal-integritet** | `SiteDoc-utlegg` | *(ny branch)* | `mal.ts` · `schema.prisma` | 2026-08-10 | 🔴 **Slett-vern først:** `slettMal` teller ikke dokumenter; `Task.templateId` nullable ⇒ `SetNull` ⇒ foreldreløse oppgaver (0 i prod nå). Så: unikt prefiks+navn per prosjekt (Kenneth-vedtak) |
> **Kjent test-residue (`sitedoc_test`, 2026-08-10) — BEVISST, ikke søppel:** seks navngitte «E2E …»-orger fra seed-live-beviset står igjen (ingen org-slett-prosedyre finnes). Tre er «E2E Tom» (variant 1): `30d46d3d`, `16af5ab1`, `d96d4934`. Tre er «E2E Import» (variant 2, **har importerte lønnsarter uten `seedNivaa`** — nyttig fikstur for framtidig seed-testing): `8c66cd2e`, `2bef5939`, `9301e0e6`. cowork: la dem stå.

**Tavla er tom for aktive kode-økter** (2026-07-24) — hele flyt-sporet + A-3b er merget til develop. `SiteDoc-a3b`-treet kan ryddes (branch merget). Fabel-design + backlog-saker (Tooltip v2, `ListeKontroll`, mobil-wiring, flyt-handlingstekster) er ikke aktive økter.

| **Registrator-fiks** | *(økt kan exit)* | `fix/registrator-rettigheter` | `flytRolle.ts` · `statusHandlinger.ts` · `tilgangskontroll.ts` · `DokumentHandlingsmeny` | 2026-07-21 | **✅ MERGET develop (`cb3ce3d1`).** Fase A+B — registrator ikke lenger superbruker. ⚠️ Åpen rest: `rejected→sent` → handlingsmeny-arbeidet ([registrator-rolleforveksling.md](delplaner/registrator-rolleforveksling.md)) |
| **K1+K2 kontekst** | *(lukket)* | `fix/k1k2-kontekst` (`f28aecfd`) | — | 2026-07-21 | **✅ MERGET (`31c831a8`) + på test.** Lukket |
| **K3 + P1 kontekstvelger** | *(deployet prod)* | `feat/k3-kontekstvelger` (`c34b3859`) | — | 2026-07-23 | **✅ DEPLOYET TIL PROD (develop→main 2026-07-23).** Hele K3-sporet live: trakt + to-linjers topplinje + sidehode + ⇄ + timer-hjem + maskin-kontekst + polish. Arkivert → [historikk-2026-07.md](historikk-2026-07.md). P1 subsumert |

> ✅ **Avgjort (fabel 2026-07-21, alternativ c): A-3b HOLDES til registrator-fiksen har landet.**
>
> **Premisset:** perspektivmatrisens REGISTRATOR-kolonne (`utledPerspektiv` — registrator dominerer ballinnehav) bygger på **dagens** semantikk, der registrator er superbruker. Etter [registrator-fiksen](delplaner/registrator-fiks-ordre.md) er registrator en *deltaker med leserett*.
>
> **Hvorfor (c) og ikke (a)/(b):** (a) ville revidert matrisen mot en semantikk som ikke finnes i kode ennå — brudd på fakta-først. (b) ville deployet en etikett-modell vi **vet** skal endres, til alle pilotbrukere — to deploys og forvirring for null gevinst.
>
> **To føringer:**
> 1. Når registrator-fiksen er landet og verifisert, leverer utførende Opus **oppdatert perspektivmatrise som nå-rapport** (REGISTRATOR-kolonnen mot ny semantikk). **Fabel gater den FØR 1c-wiring starter.** Perspektivet består — «oppretter-som-venter» er et reelt syn — det er **etikettene** som måles på nytt.
> 2. **Del 1a+1b merges ikke til develop** i mellomtiden. Ingen perspektiv-etiketter ut til brukere før matrisen er gatet.
>
> ⚠️ **Presisering:** Del 1a+1b **er pushet** til `feat/a3b-perspektiv` (`535f8d8a`) — det er riktig og trygt, en feature-branch når ingen brukere. Det som holdes tilbake er **mergen til develop**. Arbeidet skal ikke un-pushes.

### 🟢 Flytmatrise-fundament — B-sporet (rettighetsmatrise som config)

Fundamentet under A-3b: statusmaskin (A-laget) + config-substrat (B) før perspektiv-visningen bygges oppå. Kilde: [rettighetsmatrise-config-design.md](delplaner/rettighetsmatrise-config-design.md) + [flytmodell-overgangsmatrise.md § FUNDAMENT-GAP](delplaner/flytmodell-overgangsmatrise.md).

| Kloss | Status | Merge |
|---|---|---|
| **A-laget** — statusmaskin (`rejected→sent` + `closed→draft` inert + i18n) | ✅ MERGET develop | `7571e968` |
| **B Kloss 1** — config-plumbing (`FlytRettighetOverride`/`Logg` + `ROLLE_HANDLINGER_DEFAULTS` + `celleTillatt` override-only-snitt + loader). **Bit-identisk.** | ✅ MERGET develop | `33c32f1f` |
| **B Kloss 2** — adminNiva (**kun sitedoc+prosjekt**, firma-admin droppet — Kenneth-vedtak) + PROSJ.ADMIN-kolonne + matrise-UI (`dashbord/firma/flyt-rettigheter`, sitedoc-gatet) + logg-skriving | ✅ MERGET develop (PR #3) | `a3e2cc66` |
| **B Kloss 2b** — firma-innstilling `autoProsjektAdmin` (medlemskap, ikke flyt-nivå — Kenneth-vedtak) + migrering `20260724120000`. Løser firma-admin ⊇ prosjektadmin via auto-medlemskap ved nye prosjekter | ✅ MERGET develop | `cca3f471` |
| **B Kloss 2c** — matrisen til Admin-flaten (§ 1c) + cellespec-kontrast (§ 2) + i18n × 14 | ✅ MERGET develop | `4d563c89` |
| **B Kloss 2d** — global konfig: dropp `orgId` fra `FlytRettighetOverride`/`Logg` + loader/tRPC/2c-UI (Kenneth-vedtak: én global konfig, ikke per-firma) + migrering `20260724130000` (TRUNCATE + drop orgId) | ✅ MERGET develop | `42b77e0c` |
| **B Kloss 3** — endringslogg-fane + les/rediger-fane (levert som ren visning i Kloss 2 — i praksis dekket) | 🟢 dekket av Kloss 2 | — |
| **A-3b perspektiv-visning** (oppå ferdig fundament) | 🟡 PAUSET — fundament nå komplett, kan gjenopptas | — |

**Ett-klikks-prosjektoppsett-visjonen** (firma-mal per kontorsted/avdeling) er ført i [BACKLOG](BACKLOG.md) — Kloss 2b er første konkrete skive (samme `prosjekt.opprett`-hook + `OrganizationSetting`).

🔴 **Migrerings-avhengighet (Kloss 1+2+2b+2d):** neste test-deploy av develop MÅ kjøre `migrate deploy` mot `sitedoc_test` for alle ventende: (1) `20260723120000_flyt_rettighetsmatrise_config` (opprettet tabellene — alt applied på test). (2) `20260724120000_organization_setting_auto_prosjekt_admin` (`ADD COLUMN auto_prosjekt_admin` — alt applied). (3) `20260724130000_flytmatrise_global_dropp_orgid` — **TRUNCATE begge config-tabellene + dropp `org_id` + ny global unik `(rolle, fra_status, til_status)`.** Idempotent (`IF EXISTS`-guards). ⚠️ TRUNCATE avviker fra to-stegs-policyen — begrunnet (kastbar config, aldri prod); **Kenneth bekrefter tilnærmingen ved `migrate deploy`.** Uten (3) er tRPC/loader/UI orgId-frie mens DB fortsatt har `org_id` NOT NULL → `settRettighet` feiler.

🔵 **Pilot-synlig endring ved neste deploy (Kloss 2):** firma-admin ser ikke lenger admin-handlinger i flyt-menyen (web+mobil). **Ikke kapabilitetstap** — serveren (`verifiserFlytRolle`) avviste dem uansett med «Ikke medlem av prosjektet»; menyen viste et fantom. Føres i pilot-endringsloggen når Kloss 2 deployes.

**Lukket 2026-07-24 (flyt-binding + dedikert HMS-løp, seks merger):** **F1 flyt-binding ved opprettelse** (B1–B4, `a98269ed`) + registrator-innstramming B2b + admin-bypass fjernet (`a7924c59`) — et dokument tilhører alltid nøyaktig én flyt (`dokumentflytId` påkrevd på server i standard-grenen), og **kun registrator-medlem** kan opprette (ingen admin-unntak; admin legger seg selv i flyten). HMS-grenen var flyt-løs (vedtak A, Guard 1 avviser innsendt flyt) — *erstattet:* HMS-flyten er nå en egen flyt med melder-ledd og HMS-behandler-ledd, uten faggruppe-ledd; se `hms-domenemodell.md` § HMS-flyt (F14, 2026-11-23). **Sjekkliste-visning:** dokumentflyt-navn-kolonne + person/faggruppe-ikon i Ansvarlig (`39c6897c`). **CI:** K13 onboarding-redirect unntatt + `docs/**`-paths-filter så rene docs-pushes ikke trigger `test` (`687c71e2`). **Dedikert HMS-svar-løp** (Kenneths «eget dyr»-modell, adskilt fra dokumentflyt/rolle-matrisen): server-Ordre A — egen maskin `sent→responded→closed` + `verifiserHmsHandling` + `erHmsAdmin` (delt kilde m/ `byggHmsSynlighetsFilter`) + fire mutasjoner (`hmsBesvar`/`hmsLukk`/`hmsGjenapne`/`hmsTilfoyInformasjon`) + e-postvarsling (`ad9d2e0c`); web-Ordre B — `HmsHandlingsflate` + `hms.erHmsAdmin`-query + tidslinje-append (`85bc4349`); malbygger-Ordre C — HMS egen malbygger-type (`category="hms"` = malbygger-organisering, `domain="hms"` = runtime; dedikert `hmsmaler`-side + «Meld HMS»-inngang + migrering `20260724140000_hms_category`, `07113b89`); **task-Ordre D** — utvidet HMS-løpet til tasks (RUH/avvik var `category="oppgave"` og kjørte generell statusmaskin; nå opprett=send + de fire HMS-mutasjonene på task-tabellen + `HmsHandlingsflate` på oppgave-detaljsiden, speiler A/B, `50f0a232`). Design: [flyt-binding-design](delplaner/flyt-binding-design-2026-07-24.md) · [hms-dedikert-lop-design](delplaner/hms-dedikert-lop-design-2026-07-24.md) · [flyt-rolle-verifisering](delplaner/flyt-rolle-verifisering-2026-07-24.md). **HMS-løpet er komplett (A+B+C+D) — dekker både checklist (SJA) og task (RUH/avvik).** Klikktest 2026-07-24 avdekket task-gapet (kun checklist var dekket) → Ordre D lukket det. **Gjenstår:** klikktest RUH + HMS-avvik (task) ende-til-ende i Chrome-Opus · HMS-vedlegg til «Tilføy informasjon» (backlog, krever server-endring) · `migrate deploy` ved neste test/prod-deploy (kø: flytmatrise-migreringer + `20260724140000_hms_category`). **Data-hygiene:** prod-maltagging ren (audit 2026-07-24: SJA/RUH/HMS-avvik alle `domain="hms"`); test har én feiltagget «Sikkerhetsinstruks» (PSI, `subdomain="avvik"`) — test-only, ikke prod. F1 (a)–(d) verifisert på test 2026-07-24 (alle positive).

**Ordre E — HMS-oppgave polish (branch `feat/hms-oppgave-polish`, ikke merget):** to bugs fra klikktest 2026-07-24, gatet mot kode. (1) **RUH-ruting** — RUH-radklikk gikk til `/sjekklister/${id}`, men RUH er en task (`category="oppgave"`) → rettet til `/oppgaver/${id}` (`hms/page.tsx`). (2) **`[object Object]` i RUH-kolonnene «Type observasjon» + «Innmelder»** — rot: felt-verdier lagres nestet som `{ verdi, kommentar, vedlegg }` (jf. skjema-hooks + endringslogg `oppgave.oppdaterData`), men `hentDataVerdi` (`components/hms/visning.tsx`) rendret wrapper-objektet direkte. Fikset ved å pakke ut `.verdi` + speile `hentFeltVerdi`-mønsteret (type-aware person/firma/liste + `navneLookup` bruker-ID→navn, bygget fra `medlem.hentForProsjekt` og sendt inn i `RuhTabell`). Bonus: samme rot-fiks fjerner latent `[object Object]` i SJA-/avvik-datakolonner (samme delte funksjon). Web typecheck + test grønt (43/43). **Verifisert i Chrome-Opus 2026-07-25** — begge PASS (RUH-lista lesbar tekst, radklikk → `/oppgaver/`). **Hele HMS-sporet (flyt A–D + polish E) er ferdig og ende-til-ende-verifisert på test** — checklist (SJA) + task (RUH/avvik). **✅ DEPLOYET TIL PROD 2026-07-25** (main `661ba3c2`): F1 + HMS A–E + flytmatrise-fundament (Kloss 1–2d) + A-3b — sekvensielt bygg (ingen OOM, ingen kaskade), alle 4 migreringer anvendt mot `sitedoc` (`20260723120000`/`20260724120000`/`20260724130000` TRUNCATE+dropp-orgid/`20260724140000` HMS-kategori), alle containere Up, verifisert innlogget (sitedoc.no kjører). Backup: `~/backup/sitedoc-predeploy.dump`. **Arkiveringsplikt:** hele denne bunten flyttes til [historikk-2026-07.md](historikk-2026-07.md) ved neste doc-rens.

**Lukket 2026-07-20/21 (seks økter):** N3-fiks synlighet (`fix/n3-flytmedlem-synlighet`) · kode-Opus sak 1 (`fd573b61`) · kode-Opus spor 2 + sak 2 (`cf76d81d`, `ecedb7eb`) · mobil-Opus TegningsCapture (`b15dfe56`) · CI-Opus spor 1 (PR #1+#2) · web-Opus testrunder (sak 1 + sak 2, testplaner merket KJØRT). Alle merget til develop; tilgangslaget deployet prod.

> ⚠️ **Tavla var tom for alle seks mens de kjørte.** Rader ble aldri skrevet, og Kenneth måtte avslutte to økter uten oppfølging. Rettet ved [SAMARBEIDSREGLER § Tavle-binding](SAMARBEIDSREGLER.md#tavle-binding--commit-gaten-vedtatt-2026-07-21): ordre ⇒ rad og merge ⇒ rad-fjerning skjer nå i samme commit.

**Del6b fase 1 lukket 2026-07-16** — fabel-designgodkjent, alle punkter. Merget `f9416424` (pkt 2/3/6) + `297f5670` (pkt 1/4/5). Levert: print-fella borte (`q0–q9` droppet stille 7 av 17) · døde søkebokser koblet · prioritet-rader klikkbare · 4 filter-paradigmer → 2 delte kilder, null regresjon · prosjekt-HMS-defaulten synlig som chips · 35 i18n-nøkler × 14 språk. Statuskilde: `verifisering/del6b-verifiseringslogg.md` (designprosjekt «Sitedoc redesign tips»). Exit-funn i [BACKLOG](BACKLOG.md).

**Doc-oppryddingen 2026-07-15/16 er lukket.** Syv økter, alle merget: statuskilde/lesbarhet-reglene (`8ae0a3ac`) · regel 11 + 11b (`d1c6b4c9`) · tre aktive doc-løgner (`be5307be`) · Type 1-rydding, 13 funn (`fc96fcee`) · negative påstander, F1/F3/F21/F22 (`eab9bb85`) · STATUS-changelog + STATUS-AKTUELT-oppbrudd. Auditens 23 funn: 20 lukket, F15 + F24 + F25 ført i [BACKLOG](BACKLOG.md).

⚠️ **Presedens verdt å beholde (2026-07-16):** to økter fikk samme branch-navn (`docs/status-aktuelt-oppbrudd`) — den ene slettet den mens den andre skulle bruke den; ren flaks at rekkefølgen reddet arbeidet. Og to økter fikk samme arbeidstre (`SiteDoc-oppfolgere`), så auditens tre flyttet seg under den mens den kjørte. Begge var coworks feil ved ordreskriving, og begge er nøyaktig det denne tavla finnes for.

---

**Ikke en ny sårbarhet — dette er S1 Fase 1b, planlagt men ikke bygget.** `server.ts` sier det selv: *«Non-privat `/uploads/*` er uendret i Fase 1 (global gate kommer i Fase 1b).»* Målingen viser at hullet fortsatt står åpent.

**Målt på prod 2026-08-12:**

| plassering | bilder | volum |
|---|---|---|
| `uploads/` (åpen, ingen gate) | **50** | **46 MB** |
| `uploads/privat/` (signatur-gatet) | 0 | 0 |

`curl` mot `https://api.sitedoc.no/uploads/<uuid>.jpg` uten innlogging → **200**.

**Årsak:** `privat=1` sendes kun fra timer-siden (utleggsbilag, `dashbord/timer/[id]/page.tsx:2314,2967`) og mobil `opplasting.ts`. `bilde.ts` — som lagrer alle sjekkliste- og oppgavebilder — laster opp uten flagget. Kvitteringer er altså beskyttet; byggeplassbilder er ikke.

**Alvorlighet, ærlig vurdert:** UUID-er er 128 bit og ikke gjettbare, så ingen kan bla gjennom bildene. Men enhver URL som lekker — e-post, skjermdump, serverlogg, nettleserhistorikk på delt PC — gir permanent uautentisert tilgang til et byggeplassbilde som kan inneholde personer, kjøretøy eller skader. Personvernrelevant.

**Ikke løst av kveldens signaturfiks.** Den lukket omgåelse av gaten på `uploads/privat/*`; dette handler om at bildene aldri legges bak den gaten.

**Retning (ikke besluttet):** enten sende `privat=1` fra `bilde.ts` og signere bildelenker som timer-flaten gjør, eller bygge Fase 1bs globale gate på hele `/uploads/*`. Første er mindre, men flytter ikke eksisterende 50 filer; andre er riktig sluttilstand. Krever beslutning + migrering av eksisterende filstier.

## Pågående arbeid (PR-historikk)

### 🔴 Åpne gater og restanser høstet ut av de arkiverte innslagene

Disse fulgte med innslagene over og ville forsvunnet i arkiveringen. Ingen av dem er kode
som venter på merge — alt er i prod. Det som står igjen er **gater ingen tok**, og
**arbeid som aldri ble startet**.

**Gikk i prod uten gaten som var skrevet:**
- **Dataeksport fase 1+2** — fire verifiseringspunkter sto som «gjenstår før prod»
  (bestill→zip→manifest, `activity_log` m/ip+user-agent, lagringsflatene, innlogget
  bilde-lasting). Deployen skjedde uten dem. **Fase 1 rører filserving** — punkt 4 er den
  som betyr noe.
- **Kontekstvelger 1a** — ventet fabels skjermbilde-designgate + Kenneths D7-bekreftelse
  («premiss enkeltmålt»). Begge står ubesvart, koden er live.
- **Arkivmal stage 4** — fabel-skjermbilde-gate etter test-redeploy, aldri kjørt.

**Venter Kenneth:**
- **Bildeblokken i DG-radkortet** får egen «BILDER»-etikett i feltetikett-stil og leses som
  et femte felt. Anbefalt: innrykk + eierreferanse («Bilder — Posisjon i tegning»).
- **`onDelete: Restrict` som DB-backstop** på dokumentflyt (slettevakten er kun i appen).
  Migrering; må tåle den ene flyt-løse raden.
- **«Oppretter-entreprise»-feltet** — mål om det er et malfelt av type `company`. Er det
  det, fjernes feltet i stedet for at det bygges logikk rundt det.
- **Forkorting av lange tekster i endringsloggen** — anbefaling avventer, ikke bygget.

**Venter fabel:**
- **Mockupsiden «Repeater F7» finnes ikke** — null treff i `arkivmal-pdf-mockup/`. Blokken
  er bygget mot ordrens skriftlige spec. Fabel skylder mockupen eller en bekreftelse på at
  spec-en er fasit.

- **Runtime-verifisering på test** av append-only-fiksen og fase M-3a del 2 (skjermbilder,
  funksjonell) — begge sto som utestående og gikk til prod uten den.
- **Pre-eksisterende TS2589** i `sjekklister/[sjekklisteId]/page.tsx:117` — finnes på ren
  develop, feiler ikke `next build`, men står urørt siden juli.

**Ikke startet:**
- **DG funn 6** — tilbehør-fjerning på `drawing_position`, `location`, repeater-radnivå og
  `date`/`date_time`. Migreringsmålt i prod: kun repeater har data (4 kommentarer + 4
  vedlegg av 13 felt), de tre andre er tomme → ren fjerning.
- **Kontrollplan leveranse 2 + 3** — tegningspunkter + passiv fargevarsling, så aktiv
  scheduler-varsling.
- **Ord-nivå diff i web-endringsloggen** (`fix/endringslogg-web`) — holdes bevisst til
  app-runden.
- **`feat/kontrollplan-revisjon` del 1** — lokal hos en avsluttet Opus, aldri pushet.
  🔴 Verifiser at den finnes før noen planlegger på den.

⚠️ **Verifiseringsgrunnlaget for F7 er borte** — BEF-001, BEF-002 og BHO-002 er slettet.
DoD-en peker nå på et nytt kontrolldokument på dagens mal; bygges malen først, dekker samme
runde både funn 6 og F7s skjermbevis.

**Vedtak som må overleve arkiveringen:** H6 er **revidert, ikke reversert** — «Godkjent er
stoppsted i FLYTEN; Lukk er administrativ exit». Slettevakten er `draft || closed`,
`cancelled` er død status (0 rader i prod), Lukk er kun admin i begge lag.

**Høstet ved arkiveringen 2026-10-06** (innslagene ligger i [historikk-2026-10.md](historikk-2026-10.md)).
⚠️ **Ikke remålt ved flyttingen** — kan være lukket siden; mål før noen planlegger på dem:
- **Georeferanse (23.09):** auto-georeferansen fra DWG er to punkter → rotert. Betingelse før koding:
  mål om `detekterKoordinatSystem(filnavn, extents)` i praksis gjetter fra filnavnet.
- **Dokumentprefiks (22.09):** `JH2` og `KD1` manglet prefiks i mal-velgeren (nummerløse maler, unikhetsvakten gjelder ikke).
- **Kapittel-sortering (20.09):** `bibliotek.ts:37` sorterer kun på `sortering` — tiebreaker `kode` mangler.
- **Område (23.09):** admin-krav på `omrade.opprett` krever at `tegninger/page.tsx:235` + `OpprettPunktDialog.tsx:77`
  skjuler/deaktiverer; stille duplikater ved `omrade.slett` (BACKLOG § 1).
- **Direktehentet prosjektmal (13.09):** ingen ↻-vei — krever avstamningsfelt mot `BibliotekMal` (skjemaendring, Kenneth gater).
- **Åpne saker 10.09:** `hr_ansvarlig` (etter pilot) · `kanRedigere` serverhåndheving · ⓘ-forklaring på kortene ·
  duplikat-forebygging på firmanavn · `byttEier` uten dokumenttilgangssjekk (`oppgave.ts:2088`, `sjekkliste.ts:1924`).
- **Annotering (30.09):** ingen miniatyr etter Ferdig — satt på vent til innloggingsmodellen for `/uploads/` er på plass.
- **Tegning (25.09):** zoom-fiksen mangler visuell bekreftelse på ekte A3-tegning; målestokk «husk + overstyr» er egen runde.
- **Punktsky (24.09):** LAS-avledet overflate skal ikke brukes som volumdokumentasjon før én ekte drone-LAS er kjørt gjennom.
- **Test 02.10:** publisert byggeplass `900512 Røstbakken` mangler punkt → ingen reiseavstand før punkt settes.
- **August-innslag merket «venter Kenneths gate»** (ANSVARLIG-kolonnen `12e34ceb`, faste felt «gatet med funn») gikk i prod uten registrert gate.

### 🎨 Redesign navigasjon (branch `redesign/navigasjon`, bak `nyNavigasjon`-flagg — av-default, inert i prod)

**Aktiv front — steg viii (kunderunde mot prod-kopi) + pilot.** Infra reist + runbook komplett (2026-07-08); venter kunde-booking + Kenneth-drift: opprett demo-prosjekt m/ `oversettelse`-modul, kjør pre-flight-SQL, last opp SDS. Deretter pilot (flagg → `company_admin`).

🗑️ **Redesign-stacken er fjernet 2026-11-24** (Kenneth): containerne (stoppet siden juli, `502`) og imagene `sitedoc-redesign-*` slettet, DB `sitedoc_redesign` droppet. Ny navigasjon lever videre i develop bak `nyNavigasjon` og testes på test.sitedoc.no. Også fjernet samme dag (Kenneth, delt infra): ingress-blokka i `/etc/cloudflared/config.yml` (backup `config.yml.bak-20261124`; validert OK, prod `2319102e` + test `2a931e36` svarer, redesign 404), DNS `redesign`/`api-redesign`, redirect-URI `redesign.sitedoc.no` i Entra `d7735b7a` + Google. Historikk: stacken var `docker-compose.redesign.yml` (web 3500 / api 3501), DB `sitedoc_redesign` (prod-kopi). Runbook + env/secrets/demo-strategi: [steg-viii-kunderunde.md](../redesign/steg-viii-kunderunde.md). Dev-login IKKE aktiv på redesign (verifisert 2026-07-09; se [dev-login-agent.md](dev-login-agent.md)). Full paritet + T/G: [redesign-paritetssjekkliste.md](redesign-paritetssjekkliste.md).

**🔴 Blokker før steg viii:** OAuth-redesign gjenbruker prods apper m/ to ekstra redirect-URIer — skal reverseres (egne app-registreringer + fjern URIene fra prod-appene). Kilde: [BACKLOG § OAuth: redesign holder prods nøkler](BACKLOG.md).

**Fullført kode — alt på prod + arkivert (ingen status-/designgodkjenning-kopi her, statuskilde-regelen):**
- Steg ii–vii + K9 URL-kanonisering + K6/P31 Kontakter — prod flagg-inert `0be103fa` (2026-07-07) → [historikk-2026-07.md](historikk-2026-07.md) § Redesign steg ii–vi.
- K13 full søkedekning + restanse-runde (P-a/kildeflagg/FM5/T9) + Plan 2 bruker-lagret flagg — prod flagg-inert (`ffc703df`/`0d3f21ac`, migrering `20260707120000_user_ny_navigasjon`). Presedens `?nyNav`-URL > konto > lokal > env > av i delt `resolverNyNavigasjon` (@sitedoc/shared). Statuskilde K13: designprosjekt «Sitedoc redesign tips» → `verifisering/K13-verifiseringslogg.md`. Detaljer: [k13-sokdekning-rapport.md](k13-sokdekning-rapport.md).
- Finnbarhets-revisjon (søkemotor `sok-match.ts` + begrepsfikser + byggeplasser-kort) — prod `43299d03` (2026-07-15), flagg-inert unntatt `nav.sok`/`nav.kontrollplan`-labels (se PROD-LIVE-merknad øverst) → [historikk-2026-07.md](historikk-2026-07.md).
- Delt `OppsettSidemeny` + sidebar aktiv-seksjon-fix + 🔴 per-rad geofence-indikator (LIVE, ikke bak flagg) — prod `e5859440` (2026-07-15, runde 2) → [historikk-2026-07.md](historikk-2026-07.md).
- Georeferanse-panel v2 + Kartverket-adressesøk (G2), i18n 13 språk `a2a8d5c7` — prod `387d10a2` (2026-07-15, runde 3). Statuskilde: designprosjekt «Sitedoc redesign tips» → `verifisering/georef-panel-verifiseringslogg.md`. Prod-runde: [historikk-2026-07.md](historikk-2026-07.md).

**Åpne oppfølgere (sporet annet sted):** redesign-mobil-restanser + steg vii/2c-leser-funn → [BACKLOG § Redesign-mobil](BACKLOG.md) + [§ Redesign steg vii/2c](BACKLOG.md); GPS-felttest av geofence → [BACKLOG § GPS-felttest](BACKLOG.md); MS-login mobil lokal dev-placeholder → BACKLOG.

### PSI Fase A + Maskin + ③ + timer-paritet — mobil-restanser (web/DB i prod, mobil venter EAS)

Web + DB-migreringer i prod (`80974276`/`0be103fa`); timer-paritet + pause-regler + overlapp/gjenåpne-vakt + nyNav sticky-flag i prod (`224c13f6`, 2026-07-09 → arkivert til [historikk-2026-07.md](historikk-2026-07.md)). **Gjenstår kun mobil-delene**, alle via neste **EAS-batch** (gjeld sporet i BACKLOG, ikke tapt):
- PSI `MannskapInnsjekkKort` inn/ut + dagsseddel-registrering + maskin/③-mobil.
- Timer-paritet mobil: bolk (e) B1–B4, bolk (f) gjenåpne-bekreftelse + `PRECONDITION_FAILED`-mapping, bolk (g) prefill-scope/`fra<til`/0==0 — [BACKLOG § Timer web-vs-mobil paritet](BACKLOG.md).
- maskin-vs-maskin-overlapp, `sedel.pauseMin`-avklaring, dagsnorm-varsel-vs-B2, midnatt-wrap-bug, Piece 2 (1b auto-utkast fra/til), maskin-`fra<til` på synk (SYNC-2-funn) — alle i BACKLOG. (`pauseBeregning.ts`-mobil-dedup ✅ M2.)

**Bolk (h) — mobil offline-synk-blokkere (rekkefølge SYNC-1 → SYNC-2 → M2–M7, én commit per steg, alle utsatt til EAS #38):**

> **Verifiseringsnivå (oppdatert 2026-07-10 — Fase 4):** SYNC-1, SYNC-2, M2, M3, M4, M5, M6, M7 statisk verifisert (typecheck/vitest/web-build/objekt-lesing) **+ bolk-(h)-kjernen nå enhets-verifisert** på simulator mot api-test (SSH-tunnel). **Fase 4-resultat:** punkt **1–6 ✅ runtime** (B3/auto-synk 11:00+3→14:30, hele-sedel-prefill, overlapp-speiling, B2-sperre, maskin B1–B3, SYNC-1 offline-avvisning rødt banner). Punkt **7–8 (M4 gjenåpne-koder + M7 Alert) BLOKKERT** av to attestering-bugger funnet under testen: rader forsvinner på mobil etter attestering (🔴 mulig SYNC-2-regresjon) + attestert-sedel-deadlock (🔴 retur-knapp forsvinner ved `accepted`). **Begge er #38-blokkere** til avklart. Se [BACKLOG § Timer web-vs-mobil paritet → Fase 4 simulator-funn](BACKLOG.md).
- **✅ SYNC-1 (develop 2026-07-10):** `syncBatch.ResultatRad` utvidet med `"avvist"` (permanent avvisning: P2002, katalog-mismatch, maskin>arbeid, FORBIDDEN) skilt fra transient `"feilet"`. Mobil gjør `avvist` terminal (forlater pending → retry stopper) med rødt banner i `timer/[id].tsx` + `TimerSyncStatusBar`. Ny lokal `syncStatus="avvist"` (TS-enum, ingen SQLite-migrering). Bakoverkompat: #37 faller til else på `avvist` → beholder pending (dagens oppførsel). Se [BACKLOG § Timer web-vs-mobil paritet → SYNC-1](BACKLOG.md).
- **✅ SYNC-2 (develop 2026-07-10):** overlapp + `fra<til`-regel løftet til `@sitedoc/shared/utils/tidsromValidering.ts` (ren + vitest 44/44); web (`sjekkTimerOverlapp`/`refineFraForTil`) + mobil-synk (`syncBatch` via `finnTidsromKonflikt`, batch-intern) kaller samme regel. Avvisning via `"avvist"`. **+ datatap-fiks:** `syncBatch` persisterer nå `fraTid`/`tilTid` (input + `createMany`, timer + maskin) — før droppet synken dem samtidig som `deleteMany`+`createMany` slettet tider ført på web. Ingen migrering. Se [BACKLOG § Timer web-vs-mobil paritet](BACKLOG.md).
- **✅ M2 (develop 2026-07-10):** dedup `pauseBeregning.ts` — mobil-kopien (uten `10622ee3`-grensefiksen, målt) slettet, `TimerSeksjon.tsx` importerer nå fra `@sitedoc/shared`. Ingen mobil-funksjonsendring, kun kilde-samling.
- **✅ M3 (develop 2026-07-10):** klient-side speiling i mobil. `TimerSeksjon` blokkerer lagring ved overlapp (`finnOverlappendeTidsrom` mot **alle timer-rader på sedelen, kryss-bøtte** via ny `alleTimerRader`-prop tråret fra `[id].tsx`; ekskl. redigert rad) + `fra<til` (`tilErEtterFra`); `MaskinSeksjon` får `fra<til`-redirect. Prefill forblir bøtte-scopet (ulikt scope). Duplikat `fraErForTil` slettet — begge kaller delt `@sitedoc/shared`. Ny nøkkel `timer.feil.overlapp` (serverens ordlyd). Ren klient, ingen api/migrering.
- **✅ M4 (develop 2026-07-10):** `gjenaapneDagsseddel`-feil mappes nå på tRPC-**kode**, ikke delstreng. Server (`apps/api/src/routes/timer/dagsseddel.ts`) gir distinkte koder — `CONFLICT` (accepted), `PRECONDITION_FAILED` (attestert rad), `BAD_REQUEST` (annen ikke-sent-status); i tillegg arver mutasjonen `FORBIDDEN`/`NOT_FOUND` fra eierskaps-helperen `hentEgenDagsseddel` (`NOT_FOUND` fikk melding «Dagsseddelen finnes ikke», var tom). **Meldingene på de tre gjenåpne-avvisningene uendret** (web-onError `e.message.includes("godkjent")` uberørt). Mobil (`apps/mobile/app/timer/[id].tsx`): `CONFLICT`→`feilGodkjent`, `PRECONDITION_FAILED`→`laastAttestert`, **enhver annen kode→server-melding** (BAD_REQUEST/FORBIDDEN/NOT_FOUND + fremtidig), **kun fravær av `code`→`feilNett`**. Fikser attestert-vakt + eierskaps-feil vist feilaktig som «Krever nett». Ingen nye i18n-nøkler (`laastAttestert` fantes, brukt av web), ingen SQLite-migrering. **To 🟡-oppfølgere lagt i BACKLOG:** mobil mangler webs proaktive `disabled`-guard (krever SQLite-`attestertStatus` + sync-pull) + `providers/index.tsx` `"UNAUTHORIZED"`-substring (samme feilklasse). Se [BACKLOG § Timer web-vs-mobil paritet](BACKLOG.md) + [timer.md § Gjenåpning](timer.md).
- **✅ M5 (develop 2026-07-10):** mobil maskin-modal (`MaskinSeksjon.tsx`) speiler nå webs `MaskinRadDialog` — **B1** (maskin trekker lunsjpause via `effektiveTimerFraSpenn` med `standardPauseMin`, «maskin følger føreren»), **B2** (hard sperre `antall == effektiveTimerFraSpenn` i `lagre()`, `timer.feil.timerAvvik`), **B3** (`timer` init fra prefill-spenn), auto-synk `handterFra/Til/Timer`, **B4-prefill** fra bucketens arbeidsspenn (`defaultTider` leser timer-rader i `(defaultProjectId, defaultEcoId)`). `standardPauseMin`/`pauseEtterTimer` fra `hentOrganizationSettingLokalt`, skiftstart fra `hentEffektivArbeidstidLokal`. **Server:** `syncBatch` validerer nå maskin-`fra<til` (`tilErEtterFra` på `lokal.maskiner`) → `"avvist"` (SYNC-1) — lukker SYNC-2-funnet. Ingen ny i18n, ingen SQLite-migrering. **Docs:** timer.md B2-drift rettet (var «Server-superRefine» — usant) + B1–B4 mobil; ny 🔴 BACKLOG «B2 ikke håndhevet på serveren» (klient-only begge flater); maskin-fra<til-🟡 lukket. Se [timer.md § B1–B4](timer.md) + [mobil.md § Maskin-modal](mobil.md).
- **✅ M6 (develop 2026-07-10):** mobil timer-modal (`TimerSeksjon.tsx`) fikk **B3** (`timer`-init lazy-kaller `effektiveTimerFraSpenn` når `prefillGyldig`; `tilTid` prefylles kun ved gyldig prefill — speiler webs `TimerRadDialog`) + **prefill-scope**: `defaultTider.fra` løftet fra bøtte-scopet siste-rad til **seneste `tilTid` over hele sedelen** (`alleTimerRader`, **maks** via `hhmmTilMin` — ikke array-rekkefølge; fjerner `.reverse().find()`), fallback `effektiv.startTid`. Lukker bolk-(g)-prefill-scope-bulleten (bolk (g) mobil nå KOMPLETT: fra<til M3, overlapp M3, 0==0 allerede vernet, prefill-scope M6). `eksisterendeRader` beholdt for lønnsart/aktivitet-prefill. Ren klient — ingen api, ingen i18n, ingen migrering. **Docs:** timer.md B3 mobil timer ✅; BACKLOG bolk-(g)-rad → 🟢 + usortert-prefill-🟡 avgrenset til maskin-B4 (mobil timer fjernet fra mengden). Se [timer.md § B3](timer.md) + [mobil.md § Timer-modal](mobil.md).
- **✅ M7 (develop 2026-07-10):** bekreftelse før gjenåpning i mobil. `gjenaapne()` (`apps/mobile/app/timer/[id].tsx`) viser nå `Alert.alert(bekreftTittel, bekreftTekst, [avbryt(cancel), bekreftKnapp → utforGjenaapne])`; mutasjons-kroppen (inkl. M4-`onError`, uendret) flyttet til `utforGjenaapne()`. **Ikke** `destructive` — gjenåpning er reversibel. Paritet med webs `<Modal>`-bekreftelse. Gjenbruker webs `bekreft*`-nøkler + `handling.avbryt` (alle nb+en; var web-only). `Alert.alert` er husets bekreftelses-idiom (33/12 — talt 32 i Steg 0 før denne raden selv la til den 33.) og regel-konformt (CLAUDE.md § Slett-bekreftelse treffer webs `confirm()`, ikke RN). Ren klient — ingen api, ingen ny i18n, ingen migrering. **Ny 🟡 BACKLOG:** samle de 33 `Alert.alert` i delt RN-komponent hvis e2e (Detox/Maestro) innføres. **Docs:** timer.md § Gjenåpning, mobil.md. Se [mobil.md § Gjenåpning-bekreftelse](mobil.md).
- **🏁 Bolk (h) FERDIG PÅ DEVELOP + server-delen PROD-DEPLOYET** (SYNC-1 → SYNC-2 → M2–M7, 2026-07-10). **Server-endringene (M4/M5/SYNC i `apps/api`) er live i prod via merge `373a109f`** (arkivert til [historikk-2026-07.md § Prod-deploy 2026-07-10](historikk-2026-07.md)). **Raden holdes AKTIV** fordi mobil-siden (EAS #38) er blokkert av de 2 🔴 Fase-4-funnene (rader-forsvinner-etter-attestering + accepted-deadlock) — se 🧪-raden under. Ingenting nytt startet.
- **🧪 Fase 4 simulator-verifisering (2026-07-10):** kjørt på ekte enhet mot api-test (SSH-tunnel `localhost:3301` → server-ny, dev-login). Punkt 1–6 ✅ runtime; 7–8 blokkert av to attestering-bugger (🔴 rader-forsvinner-etter-attestering + 🔴 accepted-deadlock) → begge #38-blokkere, dokumentert i [BACKLOG § Fase 4 simulator-funn](BACKLOG.md). Prod er deployet (`373a109f`, bolk (h) + M4/M5 + katalog-importer). **#38 IKKE klar** før de to 🔴 er avklart.
- **✅ F4-serien (F4-1/1b/1c/1d/2/2b/3/4) — DEPLOYET TIL PROD 2026-07-11 (`d1b96cd5`):** identitetsforsoning + attestering-deadlock (gjenåpne) + synk-robusthet (touch-parent, projectId-poison, NOT_FOUND-oppslag) + mobil display-fikser. Server/web-delene live i prod; mobil-only (F4-1c dedupe, F4-3 attestert-tittel) ligger i main men når enheter via **EAS #38**. Full detalj + per-rad fil:linje arkivert til [historikk-2026-07.md § Prod-deploy 2026-07-11](historikk-2026-07.md).
- **⚠️ Deploy-rekkefølge — server FØR EAS #38:** `1061dd5a` (M4) og `0b0eb38e` (M5) rører `apps/api/src/routes/timer/dagsseddel.ts` (distinkte tRPC-koder `code: "CONFLICT"`/`"BAD_REQUEST"` + `code: "NOT_FOUND", message: "Dagsseddelen finnes ikke"` + maskin-`fra<til`-vakt `lokal.maskiner.find((m) => !tilErEtterFra(...))`). `8ffb29b0` (M6) og `1d6d616c` (M7) er **mobil-only**. **Server (M4+M5) MÅ prod-deployes FØR #38 når testerne.** Mot gammel server: gjenåpne-avvisningene deler fortsatt `PRECONDITION_FAILED`, så en #38-klient (`timer/[id].tsx` `onError`: `code === "PRECONDITION_FAILED" → laastAttestert`) viser «be leder returnere» for en sedel som faktisk er **godkjent** (`accepted`). Gammel servers meldingsløse `NOT_FOUND` vises som den rå strengen «NOT_FOUND», fordi klienten nå viser `e.message` for ukjente koder (`code != null ? melding`). **Ikke datatap — feil tekst.** Motsatt retning er trygg: gammel klient (#37) mot ny server leser `e.message`, som er uendret.

**Dagsseddel-prod krever `aktiverNivaa1` på prod-firmaet** (lønnsart-katalog seedet) ellers mangler lønnsarter — jf. onboarding-wizard + lønnsart/katalog-import-trådene under. (Redesign steg viii-kontinuitet: se redesign-blokka øverst.)

**Leveransekanal — EAS-bunt #37 / TestFlight (venter Florians funksjonelle device-test):**

Gjeldende TestFlight-bunt (bygg-ID `496b6a63`, commit `bc744f82`, sky-bygget 2026-07-01 da juli-kvoten resatt, status `finished` m/ .ipa). **Kumulativt fra develop** → .ipa inneholder ALL tidligere merget mobil-kode (timer-UX UF-0…UF-4/U1–U3 fra #30-æraen, byggeplass-UX fra #31) + det nye under. Erstatter #30/#31 (juni-kvoten oppbrukt; lokalt bygg = blindvei, se [eas-build-veileder.md](eas-build-veileder.md)). **Ingen schema/server.** A.Markussen-validering av **full timer-UX** skjer via #37 når det er i TestFlight. **Neste bygg = #38, etter bolk (h) (mobil-paritet); #37 er gjeldende TestFlight-bunt til da.**

**Kenneths beslutning (2026-07-10): Florian tester ikke #37 — han venter på #38 (etter bolk (h)).** Grunn (verifisert i kode): en rad serveren avviste ble stående `syncStatus="pending"` og `TimerSyncStatusBar.tsx` viste den som gul spinner → falsk trygghet for tester. **SYNC-1 (develop 2026-07-10) lukker synligheten** — permanent avvisning settes nå til terminal `syncStatus="avvist"` med rødt banner. Rettelsen når først testeren via #38 (SYNC-1 er på develop, ikke i #37s .ipa). Se bolk (h)-punktet over + [BACKLOG § Timer web-vs-mobil paritet](BACKLOG.md).

Nytt i #37 (vs #31): **Mobil Microsoft-auth** (code+PKCE, `f8594d1c`) → [BACKLOG § Mobil Microsoft-auth](BACKLOG.md) (Azure-sjekkliste + Florians test der; ikke duplisert her); **F-G glemt-dag 0-fiks** (`c6babc44`, bug — kort start-segment klampes aldri til 0) → [BACKLOG § Org uten standard-lønnsart](BACKLOG.md).

Fra #31 (venter fortsatt device-verifisering via #37):
- **Byggeplass-UX F1–F6** — `ByggeplassKontekst` eneste kilde, header-chip, GPS auto-set + override, timer-default, favoritter (`a46d58e9`/`b2ee5fb4`/`0eb2c9ef`/`d7419e6b`/`7c3ae7e3`) → [BACKLOG § Mobil global byggeplass-UX](BACKLOG.md).
- **F-A glemt-dag-transparens** — `sluttTidKilde="system"`-utkast viser «Estimert slutt … (gjettet)»-banner. Ikke-blokkerende.
- **F-B auto-rundings-fiks** (bug) — auto-genererte timer-rader rundes til firma-tidsrunding-grid (15 min = 0.25 t) på arbeidstimer før normaltid/overtid-splitt (`rundTimerTilNarmeste`); reise urørt.
- **B2+B6 sedel-nivå byggeplass** — `arbeidsdag.byggeplassId` inn i auto-utkast (`dagsseddelOpprett.ts`), ny `ByggeplassVelgerModal` + blå sedel-topp, myk mismatch-advisory (G1: arbeider-valg autoritativt). Server/schema uendret; i18n 3 nøkler × 15 språk. **Parkert (Besl. 6-oppf.):** per-rad byggeplass / «splitt dagen mellom byggeplasser».

**Device-test (via TestFlight #37, alt før submit):** (a) org uten lønnsart → banner (ikke stille 0) · (b) org m/ lønnsart + start 21:33 → ~2.45t-rad dag-1, pause på lengste segment · + chip/GPS/favoritt + glemt-dag-transparens + 15-min-runding. **Før GPS-test:** prod-prosjekt mangler byggeplasser — opprett + geofence på sitedoc.no → Byggeplasser. **Reload:** Expo JS/TS (Fast Refresh). _(Web-sporet geofence-editor A+B + rename C ble deployet til prod 2026-06-24 `a558db2e` → arkivert til [historikk-2026-06.md](historikk-2026-06.md).)_

### Gjenstående (åpent, ikke sporet annet sted)

- **EAS Android-bygg + Play Store** — Android-distribusjon står igjen (iOS går via TestFlight/EAS). Ikke sporet i BACKLOG/oppryddings-plan → beholdes her.

_Øvrige tidligere «Gjenstående PRs»-punkter er sporet i sannhetskildene og kollapset hit (2026-07-06):_ T7-5h ([BACKLOG](BACKLOG.md), deployet 2026-05-28) · P-KRITISK-1/-2/-3 ([oppryddings-plan-2026-04-28.md § P-KRITISK](oppryddings-plan-2026-04-28.md); -2/-3 deployet, -1 🔴 åpen) · HMS-prosjektvisning teknisk gjeld ([BACKLOG § HMS-prosjektvisning teknisk gjeld](BACKLOG.md)).

## Kundeønsker — A.Markussen (mottatt 2026-05-06)

12 forbedringsønsker fra kunde. Status per 2026-05-11 etter sjekk mot kode og commits. Legenda: 🟢 fikset · 🟡 delvis · 🔴 ikke startet · ❓ trenger verifikasjon · ⏸️ parkert.

### #1 — Sjekkliste for service koblet til timetall og status 🟡

**Side:** Maskin-detaljer (f.eks. 7634 Heatwork MY35). **Prioritet:** Høy.

Kunden ønsker sjekkliste der timetall kobles til servicestatus, og «neste service» oppdateres automatisk.

**Status:** DB-feltet `nesteServiceTimer` finnes allerede i `packages/db-maskin/prisma/schema.prisma:188`. Mangler: UI-felt på maskin-detaljside, serviceintervall-konfigurasjon, visuell terskel-indikator, sjekkliste med avkrysningsbokser, automatisk oppdatering av neste service basert på driftstimer.

### #5 — Registrering av HMS-gruppe på brukere ⏸️ PARKERT

**Side:** Oppsett – Brukere.

**Opprinnelig ønske:** Felt for HMS-gruppe på bruker/kontakt-kortet, knyttet til eksisterende gruppe-struktur, filtrerbart i brukerlisten.

**Status (oppdatert 2026-05-11 etter Sonnet-sesjon):** Parkert til prosjektoppsettet er mer modent og avhengighetene er synlige. Tidligere klassifisert som «lav kompleksitet» — feilvurdert.

**Begrunnelse:**
- To separate konsepter eksisterer i dag: `ProjectGroup` (RBAC/tilgang) og `Faggruppe` (dokumentflyt-deltaker). HMS-gruppe må plasseres i en av disse eller bli et tredje konsept — ikke avgjort.
- Standard HMS-gruppen (`hms-ledere`, `category="field"`) har ingen UI for administrasjon i dag — kan ikke redigeres via noen side.
- Brukergruppe-arkitekturen er uavklart: Kenneth vurderer firma-basert gruppering (ansatte/ledere per firma) som fremtidig modell, men ikke låst.

**Beslutning:** Ikke estimer eller planlegg denne nå. Tas opp igjen når prosjektoppsett-design og brukergruppe-arkitektur er låst.

---

### #7 — Rettighetsmatrise med rolle-styring (Prosjektleder + Bas) 🔴

**Side:** Oppsett – Brukere/Roller.

Ingen treff på `Prosjektleder`/`Bas` som DB-roller. Eksisterende roller: `User.role = sitedoc_admin | company_admin | user` og `ProjectMember.role = admin | member`. Krever ny rolle-modell + matrise-UI som viser tilganger per rolle.

### #9 — Justeringer på SJA (signatur/lesetilgang/deltaker) 🔴

**Side:** Innstillinger – Produksjon – Sjekklistemaler – SJA.

Ingen treff på `SJA`/`sja` i kode — SJA er sannsynligvis en konkret sjekklistemal-instans, ikke egen funksjonalitet. Krever utvidet sjekkliste-mekanikk: re-signaturforespørsel, auto-lesetilgang for alle prosjektmedlemmer, selv-påmelding som deltaker.

### #10 — «Flere personer»-feltet på SJA — definere hvem som er valgbare 🔴

**Side:** Innstillinger – Produksjon – Sjekklistemaler – SJA.

Avklare om feltet henter alle firma-ansatte. Krever felt-konfigurasjon for å begrense/definere valgbare personer per SJA-mal.

### #11 — Pushvarsel/SMS til ansattliste 🔴

**Side:** Generelt.

Ingen treff på `pushvarsel`/`sms` i kode. Krever ny varslingstjeneste (SMS-leverandør integrasjon), målgruppe-velger (alle ansatte eller utvalgte grupper), kostnadsavklaring med SiteDoc/leverandør.

### #12 — Oppretting av ny sjekkliste fungerer ikke 🟢 SANNSYNLIGVIS FIKSET

**Side:** Sjekklister (prosjekt 998 Instinniforbotn).

**Status:** Commit `4e29c88a` («fix: sjekkliste opprett-modal stille død») deployet til prod 2026-05-09. Lukket bug der klikk på mal i opprett-modal gjorde ingenting når innlogget bruker ikke var medlem av noen faggruppe (typisk sitedoc_admin/company_admin uten faggruppe-tilknytning) — `handleOpprettFraMal` returnerte stille. Nå: fallback-kjede henter `bestillerFaggruppeId` fra dokumentflytens `oppretter`-medlem, synlig feilmelding i Modal hvis ingen kandidat finnes. Re-test ønskelig fra kunde for å bekrefte at både «Opprett ny sjekkliste» og «+ Ny sjekkliste» nå fungerer i prosjekt 998.

## Kjente bugs

**~~Lokasjon-modal forhåndsvelger ikke når kun ett alternativ finnes (observert 2026-05-02)~~ — LØST.** Verifisert 2026-05-05 at auto-select er implementert i `apps/web/src/components/LokasjonVelger.tsx:66-81` (to useEffect-hooks: én for bygning, én for tegning, begge sjekker `length === 1` og setter valgt verdi). Sannsynligvis lagt til etter den opprinnelige observasjonen. TegningsModal (skjermbilder, ikke samme flyt) auto-velger kun ved `standardTegningId` — bevisst design.


## Pauset, planlagt og fremtidige faser

→ Se [docs/claude/BACKLOG.md](BACKLOG.md) for konsolidert backlog
(teknisk gjeld, halvferdige features, Fase 0.5-7, kundeønsker ikke startet).
