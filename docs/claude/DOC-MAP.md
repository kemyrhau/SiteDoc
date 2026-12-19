---
name: DOC-MAP
description: Kart over hvilken dokumentasjonsfil som skal oppdateres ved hvilken type hendelse. Bruk ved usikkerhet.
sist_verifisert_mot_kode: 2026-05-16
---

# Dokumentasjonskart — hvilken fil oppdateres når

| Hendelse | Fil(er) som MÅ oppdateres |
|---|---|
| 🔴 **Skal opprette en NY .md-fil** | **Grep først på BEGREPET, ikke filnavnet** — `grep -rl "<begrep>" docs/`. Filnavn divergerer: sikkerhetsfunn lå i seks filer med ulike navn, og masterplanen fantes som både `MASTERPLAN.md` og `REDESIGN-MASTERPLAN.md` (forgrenet, begge levende). Finnes temaet: skriv der, ikke ved siden av |
| Sikkerhetsfunn, angrepsflate, tilgangsmodell | `sikkerhet.md` (vurdering + sammenhenger) · `BACKLOG.md` § 0 (oppgaver m/estimat) · `gdpr-kartlegging.md` (persondata) — **ikke ny fil** |
| Ny arkitektur-/designbeslutning | `fase-0-beslutninger.md` |
| Feature deployet til prod | `STATUS.md` (prod-deploys) + `historikk-YYYY-MM.md` — fjernes fra STATUS-AKTUELT.md |
| PR merget til develop | `STATUS-AKTUELT.md` § Pågående arbeid (maks 3 aktive) |
| 🔴 **Merge endret noe brukeren SER, KLIKKER eller LESER** | `FUNKSJONSENDRINGER.md` — føres av orkestrator **ved merge**, aldri i ettertid. To seksjoner: funksjonsendring (krevde hjemmel fra Kenneth **før** ordren ble sendt) eller reparasjon med synlig virkning (til orientering). **Klassifisering + smutthull-guard: [SAMARBEIDSREGLER § LUKKER HULL vs ENDRER FUNKSJON](SAMARBEIDSREGLER.md)** |
| Ny planlagt/deprioritert oppgave | `BACKLOG.md` (ikke STATUS-AKTUELT.md) |
| Halvferdig feature parkeres | `BACKLOG.md` |
| Ny prosess-/arbeidsregel | `CLAUDE.md` |
| UI-standard endres (filter, toppbar-filtre, adaptive nedtrekk, slett-bekreftelse, fargepalett) | `retningslinjer/ui-standarder.md` |
| Presens-påstand skrives i docs (systemet «gjør» noe) / dokumentasjons-standard endres | `dokumentasjons-standard.md` (referanse eller markør kreves) |
| Parallell-arbeid / worktree-koordinering / frossen sone endres | `parallell-arbeid-lock.md` |
| Tvil om hvem gjør hva / meldingsflyt | `SAMARBEIDSREGLER.md` (kjernen) |
| Orkestrators fremdrift: stillstand, BACKLOG-oppstart, tema ferdig, merge/push develop, deploy-kommandoer | `orkestrator.md` |
| Ordre skrives, /clear-REGELEN, SJEKKPUNKT, funksjonsfredning, paritet, kjøreregler fra feilklasser, exit-spørsmål | `ordre-og-agent.md` |
| Regel 9/10, merge-kjeden, gaten i kommandoen, rydding etter merge | `merge-og-gate.md` |
| Kommando til Kenneth skrives (form, maskin, BSD-flagg) | `deploy-detaljer.md` § Kommandoer til Kenneth |
| **Lokal testflate** (Kenneths testrunder: tre, DB, rutine pr. runde, melding) | `lokal-dev.md` § 7 |
| **Skal se/teste en endring før test-deploy** (localhost) | `lokal-dev.md` |
| **Localhost virker ikke** — `AccessDenied`, `psql: command not found`, tom lokal DB | `lokal-dev.md` § 2 Feilsøking |
| **Lokal test-data må oppdateres** (DB bak test / etter migrering) | `lokal-dev.md` § 3 |
| Lokal dev-oppsett endres (postgres-versjon, rolle, porter, pgvector) | `lokal-dev.md` |
| Fil opprettet/arkivert/slettet | `STATUS.md` (fil-register) |
| Gammel STATUS § Sist oppdatert-changelog-oppføring (docs-endring historikk) | `historikk-docs.md` (arkiv) — STATUS beholder kun de 3 nyeste |
| Kundeønske-status endres | `STATUS-AKTUELT.md` § Kundeønsker |
| Timer-modul spec endres | `timer.md` |
| Timeradens livsløp (lagring, visning, sletting, synk, overtid, reise) målt — rotårsaker R1–R7 og hva som er rettet | `maaling-timerad-livslop.md` (statusseksjonen øverst føres når en R rettes) |
| Kenneth vedtar eller snur noe om bilder i rapporter og PDF (5:4-plass, beskjæring, kamera vs fil/bildearkiv) | `vedtak-bilder.md` — bare orkestrator skriver vedtak, med Kenneths ord; teknikken står i `web.md` § Bildekomprimering og `mobil.md` § Komprimering |
| Kenneth vedtar eller snur noe brukeren ser i timeføringen på web (ført: reisevinduet) | `vedtak-timer-web.md` — bare orkestrator skriver vedtak, med Kenneths ord; koderen endrer bare status. Punktet byttes ut, ikke stables |
| Timeføring på web — planen endres (§ 3–10) | Fila for seksjonen i `web-timeforing/` — tabellen nederst i `web-timeforing-plan.md` sier hvilken. Indeksen (§ 0–2 og tabellen) i `web-timeforing-plan.md`. Ny seksjon = ny fil + ny rad i tabellen; ingen fil over ~80 000 tegn |
| Timeføring på telefonen — planen for likhet med web og GPS-veien som lager kort endres | `mobil-timeforing-plan.md` (skisser i `skisser-mobil-timeforing/`; registreringsvinduene § 9). Spørsmål til Kenneth fortsetter B-serien fra `web-timeforing/8-apne-sporsmal.md` |
| Timer på telefonen — status mot web måles på nytt (vindu for vindu, tapte vedtak, forslag, spørsmål S-serien) | `mobil-timer-status.md` (rettes, ikke tilføyes; planen følger i `mobil-timeforing-plan.md`) |
| Timer — utfylling av dagen i dag, web og telefon side om side (automatikk, kort, reise, summer/sperrer, offline/synk) måles på nytt | `timer-utfylling-tilstand.md` (målt tilstand mot kode; avvik mot `vedtak-timer-web.md` listes, rettes ikke der) |
| Bildeannotering — lagringsmodell (original + lag uten utflatet JPEG), visningssteder for piler, overgang | `annotering-ett-bilde-plan.md` (plan; tegnemotoren og lag-formatet står i `shared-pakker.md` § annotering) |
| Timer — attestering pr. dag, attesteringsrekkefølge (ett/to trinn som firmainnstilling) endres eller bestilles | `timer-attestering-pr-dag-spec.md` (spec B118; skisser `skisser-web-timeforing/skisser-b118.html`) |
| Timer — samlet analyse plan → Kenneths vedtak → kode (avvik, vurdering står/planlegges om/tilpasses planen) måles på nytt | `timer-analyse-plan-vedtak-kode.md` (analyse; vedtakene står i `vedtak-timer-web.md`, planen i `web-timeforing-plan.md` og `mobil-timeforing-plan.md`) |
| Kvitteringer (utlegg og tillegg) — skanning, komprimering, PDF-vedlegg | `kvittering-skanning-vurdering.md` (vurdering; komprimeringen står i `apps/mobile/src/services/bilde.ts`) |
| Lønnsgrupper i Timer (grupper pr. firma, «Gjelder lønnsgrupper», overtid innen gruppa) — spec eller Kenneths svar endres | `spec-lonnsgrupper.md` (🟡 spec, ikke bygget). Når en ordre er merget, føres det bygde i `timer.md` |
| Timer/GPS/prosjekt-utredning (dag-flyt, T.8 m.fl.) | `timer-gps-prosjekt-utredning.md` |
| PSI/§15-geofence-håndheving (nivåer, per firma/byggeplass) | `psi-geofence-handhevning-utredning.md` (🟡 parkert grunnlagsdok) |
| Maskin-modul spec endres | `maskin.md` |
| Tillegg/utlegg på prosjektkortet (byggeplass/underprosjekt) spec endres | `tillegg-utlegg-prosjektkort-spec.md` (🟡 UTKAST, Fabel) |
| Målt avreise/ankomst via lokal geofence (S3-kilde i timer, firmabryter, GDPR-grunnlag) spec endres | `timer-geofence-avreise-ankomst-spec.md` (🟡 UTKAST, Fabel) |
| Prosjektkort med kort-id, dagskortet som sum av prosjektkort, lønnsart-forslag fra døgnets registreringer — spec endres | `prosjektkort-kortid-spec.md` (🟢 VEDTATT 2026-11-16, Fabel; F12 = A) |
| Dokumentflyt-regler endres | `dokumentflyt.md` |
| Hvem som leser et dokument i flyt (flytmedlemskap, admin-innstillingen, domener på brukergruppe) endres | `dokumenttilgang-flyt-spec.md` (⏸ parkert 2026-12-19, tas i dokumentflyt-gjennomgangen i BACKLOG; godkjenningssaker har egen regel i `godkjenning-modul-utredning.md` § 3) |
| Dokumenttypen Godkjenning (sak, tilgang, utfall, kobling til underprosjekt i timer, kilde SiteDoc/ProAdm) endres | `godkjenning-modul-utredning.md` (🟡 spec, ikke bygget) |
| HMS-flyt-regler endres (hvem melder, behandler, får svaret og ser saken; firma-HMS) | `hms-domenemodell.md` — eneste kilde; `dokumentflyt.md` § 2 HMS peker dit |
| Domeneflyt/arbeidsflyt endres | `domene-arbeidsflyt.md` |
| Mobil-spec endres | `mobil.md` |
| 3D-visning (web/mobil): funnstatus, grense mot DWG/DXF, 3D-agentenes arbeidsform | `3d-agent-prinsipper.md` |
| EAS-bygg/credentials-endring | `eas-build-veileder.md` |
| Dev-login/agent-testing-endring (testbrukere, `/dev-login`, secrets) | `dev-login-agent.md` |
| **Deploy-KOMMANDO (test/prod/OTA/env-filer/rollback)** | 🔴 `DEPLOY-RUNBOK.md` — ENESTE kilde; andre filer peker hit og bærer kun *hvorfor* |
| Server-drift/provisjonering/herding (server-ny, Docker) | `ny-server-veileder.md` |
| Simulator-oppstart/feilsøking (Metro, tunnel, brukerbytte, symptom→fiks) | `simulator-runbook.md` |
| Simulator-Opus-rolle (oppkobling, input-repertoar, auth, handoff/rapportering) | `simulator-opus-oppkobling.md` |
| Redesign-arbeidstre (`redesign/navigasjon`) fil-klassifisering / isolering / re-base | `f1-f5-arbeidstre-manifest.md` |
| Web-spec endres | `web.md` |
| Terminologi/hierarki endres | `terminologi.md` |
| Arkitektur-syntese endres | `arkitektur-syntese.md` |
| Navigasjonsredesign — paritet/funksjon flyttes | `redesign-paritetssjekkliste.md` |
| Redesign-handoff / designreferanse / strategi endres | `docs/redesign/redesign-handoff.md` |
| Ny eller revidert sjekklistemal (NS 3420) | `MAL-METODE.md` + `MALBYGGER.md` |

## Regel

Ingen PR-commit uten at riktig doc er oppdatert i samme commit. Se også
[merge-og-gate.md § Merge-kjeden](merge-og-gate.md) og
[dokumentasjons-standard § Dokumentasjons-disiplin](dokumentasjons-standard.md) — status-dokumenter
som oppdateres i en glemt oppfølger-commit drifter.

Ved tvil om hvor noe dokumenteres: les denne tabellen først.
