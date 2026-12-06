# Offline-sync — SQLite lokal database

## Oversikt

SQLite-laget (expo-sqlite + Drizzle ORM) er kjernen i offline-first-strategien. All data skrives lokalt først (<10ms), deretter synkroniseres til server.

## Tabeller

| Tabell | Nøkkelkolonner | Formål |
|--------|---------------|--------|
| `sjekkliste_feltdata` | sjekklisteId, feltVerdier (JSON), erSynkronisert, sistEndretLokalt, basisVedlegg (JSON `{v:2, ider, urler}`; format 1 = bare id-er pr. felt leses fortsatt; nullable — `KLADD_BASIS_KOLONNER`, slett bilde/rydd pil-kopi 2026-12-05) | Lokal sjekkliste-utfylling |
| `oppgave_feltdata` | oppgaveId, feltVerdier (JSON), erSynkronisert, sistEndretLokalt, basisVedlegg (JSON `{v:2, ider, urler}`; format 1 = bare id-er pr. felt leses fortsatt; nullable — `KLADD_BASIS_KOLONNER`, slett bilde/rydd pil-kopi 2026-12-05) | Lokal oppgave-utfylling |
| `opplastings_ko` | sjekklisteId?, oppgaveId?, objektId, vedleggId, lokalSti, status, forsok, serverUrl, forrigeUrl? | Bakgrunnskø for filopplasting. `forrige_url` (2026-12-05, additiv ALTER via `KO_FORRIGE_URL_KOLONNER`, NULL = ingenting å rydde): forrige pil-kopi annoteringen erstatter, sendes med `settVedleggUrl` (rydd pil-kopi). Vakt: `migreringer.koForrigeUrl.test.ts` |
| `sjekkliste_local` | id (server), projectId, byggeplassId?, + navn-kolonner lista viser | **Offline-katalog for sjekklistelista** (read-only mirror, fase 1 2026-09-11). Full-overskrives per prosjekt via `sjekklisteKatalog.refreshSjekklisteKatalog`. Bærer KUN det lista viser/filtrerer på (målt mot `app/sjekkliste/index.tsx`). Synkes aldri opp — utfylling bor i `sjekkliste_feltdata` |
| `oppgave_local` | id (server), projectId, **userId** (synlighetsvakt), byggeplassId? (UTLEDET: egen `byggeplass.id` (ORDRE 28) ?? `drawing.byggeplass.id`), priority, templateSubdomain, + navn-kolonner lista viser; fra 2026-11-03 også subject, bestiller_navn, recipient_user_navn, recipient_group_navn, drawing_navn, dokumentflyt_navn, bestiller_faggruppe_navn (filter/sortering offline, additiv ALTER i `migreringer.ts`, NULL til neste refresh) | **Offline-katalog for oppgavelista** (read-only mirror, 2026-10-03). Full-overskrives per prosjekt via `oppgaveKatalog.refreshOppgaveKatalog` (`oppgave.hentForProsjekt`, HMS ekskludert). Lesing filtrerer på `userId` → en ny bruker på samme telefon ser aldri forrige brukers liste. `byggeplassId` er den utledede effektive byggeplassen (fire-ledds serverfilter → to-ledds «valgt ELLER løs»). Synkes aldri opp — utfylling bor i `oppgave_feltdata` |
| `hms_local` | id (server), projectId, **userId** (synlighetsvakt), kategori (avvik/sja/ruh), byggeplassId? (UTLEDET), + navn-kolonner lista viser, + filterkolonner (`HMS_LOCAL_FILTERKOLONNER`, 2026-11-03) | **Offline-katalog for HMS-lista** (read-only mirror, 2026-10-03). ÉN tabell for alle tre kategorier (serveren leverer dem i ett `hms.hentDokumenter`-kall). Full-overskrives per prosjekt via `hmsKatalog.refreshHmsKatalog`; lesing filtrerer på `userId`. 🔴 Bærer ALDRI `data`/signerte vedleggs-URL-er — kun visningsfelt. Synkes aldri opp |
| `arbeidsdag_besok_local` | arbeidsdagId, rekkefolge, byggeplassId?, prosjektId?, ankomstAt, avreiseAt?, kilde | **L4-A byggeplass-besøk** (2026-11-12). Bekreftede stopp gjennom dagen; ingen posisjon lagres. Kun lokal, synkes aldri. Ryddes med `arbeidsdag_local` (avsluttet/forkastet > 14 d). Logikk: `services/arbeidsdagBesok.ts` |
| `oppmote_periode_local` | id (server), **userId**, organizationId, type (kontor/byggeplass), fast, oppmotestedId?, projectId?, fraDato, tilDato?, kilde (`admin`/`overforing`, del B) | **Ansattens oppmøtested-perioder** (POST 2026-11-15 (12) D). Speil av egne perioder i firmaet så den delte resolveren `løsOppmote` virker offline — også ved etterregistrering i en gammel periode. Full-overskrives pr. (bruker, firma) via `oppmotePeriodeKatalog.refreshOppmotePeriodeKatalog` (TimerSyncProvider ved login + nett-gjenkomst); feilet pull beholder cachen. Kun lokal; overføringer (del B) skrives optimistisk hit av `registrerOverforing` og overskrives av refresh |
| `oppmote_overforing_ko` | id (= periodens id), userId, organizationId, handling (start/slutt), oppmotestedId?, dato, opprettet, forsok, feilmelding? | **Kø for overføring til annet kontor** (POST 2026-11-15 (13) del B). `sendOverforingKo` (`services/oppmoteOverforing.ts`) sender i rekkefølge etter `syncTimer` + `syncVareforbruk`; suksess/permanent avvisning sletter raden, nettfeil teller `forsok` og stopper |

## Kritisk logikk

### Synkroniseringsstrategi
- `erSynkronisert`-flagg sporer om lokal data matcher server
- Ved initialisering: SQLite leses først — **usynkronisert lokal data prioriteres over server**
- Konflikthåndtering: last-write-wins med `sistEndretLokalt`
- Nettverksovergang: auto-synk når nett kommer tilbake

### Migreringer (`migreringer.ts`)
- Idempotent `CREATE TABLE IF NOT EXISTS` — trygt å kjøre flere ganger
- Kjøres av `DatabaseProvider` ved app-oppstart, **blokkerer rendering**
- `RADFORM_LOCAL_KOLONNER`: additive kolonner (PRAGMA-sjekk + ALTER, ingen backfill). `sheet_timer_id` på `vareforbruk_local` (radform) og på `sheet_tillegg_local`/`sheet_utlegg_local` (runde 8 timer: koblingen til timeraden, sendt i `syncBatch` bare når timeraden finnes i samme prosjekt)

### Opprydding (`opprydding.ts`)
- Fullførte køoppføringer slettes ved oppstart
- Foreldreløse lokale bilder (uten køoppføring) slettes i bakgrunn
- `ryddOppForProsjekt(sjekklisteIder, oppgaveIder)` — rydder feltdata + kø for avsluttede prosjekter

## Fallgruver

- `expo-file-system/legacy` MÅ brukes (IKKE `expo-file-system`) for `documentDirectory`
- Feltdata lagres som JSON-strenger — komplekse verdier (vedlegg, repeater-rader) krever forsiktig serialisering
- Køens `status = "laster_opp"` resettes til `"venter"` ved oppstart (krasj-recovery)
- Dual document types (sjekkliste/oppgave) deler mønster men har separate tabeller — endringer må gjøres i begge
