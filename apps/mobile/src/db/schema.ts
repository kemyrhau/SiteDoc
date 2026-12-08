import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
} from "drizzle-orm/sqlite-core";

/**
 * Lokal kopi av sjekkliste-utfylling.
 * Lagres i SQLite for offline-støtte og krasj-sikkerhet.
 */
export const sjekklisteFeltdata = sqliteTable("sjekkliste_feltdata", {
  id: text("id").primaryKey(),
  sjekklisteId: text("sjekkliste_id").notNull(),
  feltVerdier: text("felt_verdier").notNull(), // JSON-streng av Record<string, FeltVerdi>
  erSynkronisert: integer("er_synkronisert", { mode: "boolean" }).notNull().default(false),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(), // Unix timestamp ms
  sistSynkronisert: integer("sist_synkronisert"), // Unix timestamp ms, null hvis aldri synkronisert
  // Vedlegg-id-ene telefonen kjente pr. felt da kladden ble skrevet (JSON `Record<feltId, id[]>`).
  // «Slett bilde» sender disse som `baseVedlegg` (lib/vedleggBasis.ts). NULL = kladd fra før kolonnen.
  basisVedlegg: text("basis_vedlegg"),
});

/**
 * Bakgrunnskø for filopplasting.
 * Bilder og filer lagres lokalt og lastes opp i bakgrunnen.
 */
/**
 * Lokal kopi av oppgave-utfylling.
 * Lagres i SQLite for offline-støtte og krasj-sikkerhet.
 */
export const oppgaveFeltdata = sqliteTable("oppgave_feltdata", {
  id: text("id").primaryKey(),
  oppgaveId: text("oppgave_id").notNull(),
  feltVerdier: text("felt_verdier").notNull(), // JSON-streng av Record<string, FeltVerdi>
  erSynkronisert: integer("er_synkronisert", { mode: "boolean" }).notNull().default(false),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(), // Unix timestamp ms
  sistSynkronisert: integer("sist_synkronisert"), // Unix timestamp ms, null hvis aldri synkronisert
  // Vedlegg-id-ene telefonen kjente pr. felt da kladden ble skrevet (JSON `Record<feltId, id[]>`).
  // «Slett bilde» sender disse som `baseVedlegg` (lib/vedleggBasis.ts). NULL = kladd fra før kolonnen.
  basisVedlegg: text("basis_vedlegg"),
});

export const opplastingsKo = sqliteTable("opplastings_ko", {
  id: text("id").primaryKey(),
  sjekklisteId: text("sjekkliste_id"),
  oppgaveId: text("oppgave_id"),
  // Funn #2: kvittering-vedlegg på tillegg-rad. Nullable, additivt — eksisterende
  // sjekkliste/oppgave-køoppføringer lar feltet stå null. Tilføyes idempotent.
  sheetTilleggId: text("sheet_tillegg_id"),
  // U4 (2026-08-11): kvittering-vedlegg på utlegg-rad. Speiler sheetTilleggId
  // (privat opplasting, /upload?privat=1). Nullable, additivt, idempotent ALTER.
  sheetUtleggId: text("sheet_utlegg_id"),
  objektId: text("objekt_id").notNull(),
  vedleggId: text("vedlegg_id").notNull(),
  lokalSti: text("lokal_sti").notNull(),
  filnavn: text("filnavn").notNull(),
  mimeType: text("mime_type").notNull(),
  filstorrelse: integer("filstorrelse"),
  gpsLat: real("gps_lat"),
  gpsLng: real("gps_lng"),
  gpsAktivert: integer("gps_aktivert", { mode: "boolean" }).default(false),
  status: text("status", { enum: ["venter", "laster_opp", "fullfort", "feilet"] }).notNull().default("venter"),
  forsok: integer("forsok").notNull().default(0),
  serverUrl: text("server_url"),
  feilmelding: text("feilmelding"),
  opprettet: integer("opprettet").notNull(), // Unix timestamp ms
  // Rydd pil-kopi (2026-12-05): forrige utflatede kopi en annotering erstatter. Sendes med
  // `settVedleggUrl`, som rydder den når serveren fortsatt har den. NULL = ingenting å rydde.
  forrigeUrl: text("forrige_url"),
});

/* ============================================================================
 *  Timer-modul Runde 2 — offline-first dagsseddel
 *
 *  Skrive-tabeller (mobil → server, syncStatus pending/synced/conflict/avvist):
 *    - dagsseddel_local      (id = clientUuid, sync-atom for hele sedlen)
 *    - sheet_timer_local     (rader, slettes/opprettes som del av sedel-sync)
 *    - sheet_tillegg_local   (rader)
 *
 *  Read-only katalog-cache (server → mobil, refresh ved login + delta):
 *    - lonnsart_local
 *    - aktivitet_local
 *    - tillegg_local
 *
 *  Konvensjoner:
 *    - id på alle tabeller speiler server-id (clientUuid for dagsseddel_local).
 *    - Decimal-felt fra Postgres serialiseres som text (sats, prisMotKunde) for
 *      å bevare presisjon — beregninger gjøres på server eller med streng-math.
 *    - dato er ISO-streng YYYY-MM-DD (samme format som server.dato).
 *    - timestamp-felt er Unix ms for konsistens med eksisterende tabeller.
 * ============================================================================ */

export const dagsseddelLocal = sqliteTable("dagsseddel_local", {
  id: text("id").primaryKey(), // = clientUuid (samme som server.id ved synced)
  userId: text("user_id").notNull(),
  organizationId: text("organization_id").notNull(),
  projectId: text("project_id").notNull(),
  aktivitetId: text("aktivitet_id").notNull(),
  avdelingId: text("avdeling_id"),
  byggeplassId: text("byggeplass_id"),
  dato: text("dato").notNull(), // ISO YYYY-MM-DD
  startAt: text("start_at"), // ISO timestamp eller null
  endAt: text("end_at"),
  pauseMin: integer("pause_min").notNull().default(0),
  status: text("status", {
    enum: ["draft", "sent", "returned", "accepted"],
  })
    .notNull()
    .default("draft"),
  // Slice 3 (2026-06-20): markerer at draften ble auto-generert av «Slutt dag»
  // (genererForslag). KUN lokal — synces ALDRI til server. Gater auto-fyll-
  // banneret på review-skjermen. Manuelle «+»-sedler lar feltet stå null.
  autoGenerert: integer("auto_generert", { mode: "boolean" }),
  // Slice 4a (2026-06-20): true når sedelen er ett av flere segmenter fra et
  // skift som krysset midnatt (genererForslag → splittVedMidnatt). KUN lokal.
  // Gir en «delt ved midnatt»-merking på review-skjermen så lave per-dag-timer
  // (f.eks. 5 t av et 12t-nattskift) leses som legitim splitt, ikke feil.
  deltVedMidnatt: integer("delt_ved_midnatt", { mode: "boolean" }),
  // Slice 4b-2 (2026-06-21): kilde for slutt-tiden — "bruker" | "midnatt" |
  // "system". Speiler server DailySheet.sluttTidKilde. Settes i genererForslag
  // (midnatt/bruker/system), nullstilles til "bruker" ved manuell tid-redigering.
  sluttTidKilde: text("slutt_tid_kilde").notNull().default("bruker"),
  beskrivelse: text("beskrivelse"),
  lederKommentar: text("leder_kommentar"),
  attestertVed: text("attestert_ved"), // ISO timestamp fra server
  // LAG 2 (L2-B / B5) — lønnsnormens kilde-status + snapshot følger sedelen fra
  // svar-cachen (B6) til attestanten. Settes ved auto-generering; synkes opp.
  // normStatus: "server" | "cachet" | "ukjent" | null (null = eldre sedel).
  // normSnapshot: JSON (NormSnapshot) — TEXT lokalt, Json på server.
  normStatus: text("norm_status"),
  normSnapshot: text("norm_snapshot"),
  syncStatus: text("sync_status", {
    // "avvist" (SYNC-1): permanent avvist av server — terminal, retry stopper.
    // Ren TS-enum-utvidelse; SQLite-kolonnen er TEXT → ingen migrering nødvendig.
    enum: ["pending", "synced", "conflict", "avvist"],
  })
    .notNull()
    .default("pending"),
  feilmelding: text("feilmelding"), // Server-feilmelding ved siste sync-forsøk
  // V19-B (B-1b) — årsaken til `conflict`, satt fra serverens `aarsak`:
  // "overlapp" | "laast" | "nyere" | "dato_kollisjon". KUN lokal tilstand med ÉN
  // leser (pull-vakten, V19.7b/B-3b), ikke identitet — derfor ingen ny identitets-
  // kolonne (v2s `konflikt_server_id` er strøket, M14). null = ingen/ukjent.
  konfliktAarsak: text("konflikt_aarsak"),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
  sistSynkronisert: integer("sist_synkronisert"),
});

export const sheetTimerLocal = sqliteTable("sheet_timer_local", {
  id: text("id").primaryKey(),
  // M2 (Kenneth 2026-12-02 «Vi mangler dette på telefon»): linjas status fra serveren
  // (pending|attestert|returnert) og «Korrigert av» som JSON `{navn, ved}` — skrevet av pull, vist
  // uten nett fra siste synk. NULL = ukjent (eldre server / ikke pullet ennå). Via RAD_STATUS_KOLONNER.
  attestertStatus: text("attestert_status"),
  korrigertAv: text("korrigert_av"),
  // Kort-id (prosjektkort-kortid-spec § 2–3, 2026-11-16): prosjektkortet raden hører til. Intern,
  // vises aldri. Lagt til + backfilt via KORTID_LOCAL_KOLONNER; satt av services/kortIdLokal.ts.
  kortId: text("kort_id"),
  dagsseddelId: text("dagsseddel_id").notNull(), // FK → dagsseddel_local.id
  // Per-rad prosjekt (T7-3b1 2026-05-14). Tilføyes idempotent via ALTER;
  // backfill fra parent dagsseddel_local.project_id. Nullable for legacy-
  // rader inntil to-stegs-policy fjerner dagsseddel_local.project_id.
  projectId: text("project_id"),
  // Fraværskortet (prosjektkort-kortid-spec § 11.2): bevisst ført uten prosjekt — da er
  // projectId/byggeplassId/externalCostObjectId NULL og sedelens prosjekt arves IKKE
  // (`radProsjektId`). Bare fravær-art. Lagt til via UTEN_PROSJEKT_LOCAL_KOLONNER.
  utenProsjekt: integer("uten_prosjekt", { mode: "boolean" }).notNull().default(false),
  // F3 (2026-07-14) — per-rad byggeplass (override av sedel-nivå). Nullable;
  // tilføyes idempotent via ALTER i migreringer.ts. null = arv fra dagskortet
  // (sedel-nivå), server propagerer da sedel-verdien. Speil av server-skjema
  // sheet_timer.byggeplass_id (T.2). Byggeplass hører alltid til rad-prosjektet.
  byggeplassId: text("byggeplass_id"),
  lonnsartId: text("lonnsart_id").notNull(),
  // Per-rad aktivitet (C9 2026-05-02). Kolonnen tilføyes idempotent via
  // ALTER i migreringer.ts; eksisterende rader backfilles fra parent.
  aktivitetId: text("aktivitet_id").notNull(),
  externalCostObjectId: text("external_cost_object_id"),
  timer: real("timer").notNull(), // Decimal lagres som real — tap av presisjon < 0.01 OK for timer-felt
  // T.4 (T4-d 2026-05-16) — per-rad fra/til-tid (HH:MM). Nullable inntil UI
  // setter dem i T4-e. Server-skjemaet har feltene fra T.1 (2026-05-11).
  fraTid: text("fra_tid"),
  tilTid: text("til_tid"),
  // T.12 — fritekst per rad («hva jeg gjorde»). Tilføyes idempotent via ALTER
  // i migreringer.ts. Nullable, speil av server-skjema (SheetTimer.beskrivelse).
  beskrivelse: text("beskrivelse"),
  // F5 (2026-07-14) — matpause-bærer: minutter lunsjpause denne raden trekker
  // (0 = ingen, >0 = raden bærer dagens pause). Additiv NOT NULL DEFAULT 0,
  // tilføyes idempotent via ALTER. Kun ÉN rad per sedel har pauseMin > 0
  // (kun-én-per-dag, håndhevet som flytt). Invariant: dagsseddel_local.pauseMin
  // = Σ(sheet_timer_local.pauseMin) — bevarer maskin-kapasitetsregelen (sedel-
  // nivå pauseMin). timer = effektiveTimerFraSpenn(fra, til, pauseFra, pauseMin).
  // Speil av server sheet_timer.pause_min (F5). Bærer = lunsj-kryssende rad.
  pauseMin: integer("pause_min").notNull().default(0),
  // LAG 2 (L2-B) — reise-sporet som følger raden fra telefon til server til
  // eksport (K5: mottak med sporbarhet). Alle nullable/additive, tilføyes
  // idempotent via ALTER. Speil av server SheetTimer.*; verditypene bor i
  // @sitedoc/shared (ReiseRetning/ReiseKilde/TidKilde). Reise-rader (auto +
  // manuell) bærer feltene; arbeidsrader har dem null.
  //  - erReise: eksplisitt flagg (M3) — etter lag 2 gjetter ingen leser reise
  //    fra lønnsart/regex. null = ukjent (eldre lokal rad / server-pull før L2-A
  //    returnerer flagget).
  erReise: integer("er_reise", { mode: "boolean" }),
  reiseRetning: text("reise_retning"), // "ut" | "retur" | null
  reiseOppmotestedId: text("reise_oppmotested_id"), // svak FK → Oppmotested
  reiseKjoretidMin: integer("reise_kjoretid_min"), // matrisecellens kjøretid
  reiseAvstandM: integer("reise_avstand_m"), // matrisecellens avstand (meter)
  reiseKilde: text("reise_kilde"), // "matrise" | "manuell" | "overforing" | null
  // JSON-snapshot av reise-regelen (ReiseRegelSnapshot) slik den var da raden
  // ble laget. Lagres som TEXT (JSON.stringify); server tar imot som Json.
  reiseRegel: text("reise_regel"),
  tidKilde: text("tid_kilde"), // V8: "stempel" | "utledet" | "manuell" | null
  // Reise under terskel (Kenneth 2026-12-08: «Telefonen får et nytt felt lokalt»): reise ført som
  // arbeidstid — egen rad merket «Reise» (`erReise` false). "ut" | "retur" | null. Speil av server
  // SheetTimer.arbeidReiseRetning; nullable, additiv, idempotent ALTER.
  arbeidReiseRetning: text("arbeid_reise_retning"),
  // V19.9.1 (B'-1) — radversjonen (`SheetTimer.updatedAt`, ISO-ms) telefonen fikk
  // ved pull/push-`ok`. Sendes tilbake som `serverVersjon` i syncBatch →
  // versjonssjekk pr. rad (R1–R12). NULL = «ikke hentet» (trygt ved konstruksjon:
  // serveren behandler null på en eksisterende rad som ukjent, innhold avgjør —
  // aldri stille overskriving). Nullable, additiv, idempotent ALTER.
  serverVersjon: text("server_versjon"),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
});

/**
 * sheet_machine_local — maskinbruk-rader per dagsseddel (C9 2026-05-02).
 * vehicleId er svak FK til db-maskin Equipment. Equipment-cache lokalt
 * på mobil er utsatt til Runde 2.6 — UI vises kun når Maskin-modul er
 * aktivert via web-flyten.
 */
export const sheetMachineLocal = sqliteTable("sheet_machine_local", {
  id: text("id").primaryKey(),
  // M2 (Kenneth 2026-12-02 «Vi mangler dette på telefon»): linjas status fra serveren
  // (pending|attestert|returnert) og «Korrigert av» som JSON `{navn, ved}` — skrevet av pull, vist
  // uten nett fra siste synk. NULL = ukjent (eldre server / ikke pullet ennå). Via RAD_STATUS_KOLONNER.
  attestertStatus: text("attestert_status"),
  korrigertAv: text("korrigert_av"),
  // Kort-id (prosjektkort-kortid-spec § 2–3, 2026-11-16): prosjektkortet raden hører til. Intern,
  // vises aldri. Lagt til + backfilt via KORTID_LOCAL_KOLONNER; satt av services/kortIdLokal.ts.
  kortId: text("kort_id"),
  dagsseddelId: text("dagsseddel_id").notNull(),
  // Del B pkt 1 (device-funn 2026-08-08) — svak FK → sheet_timer_local.id.
  // Kobler maskin-raden til timer-raden den ble ført sammen med, så rediger-
  // inngangen i TimerRadModal finner igjen «radens» maskin (vis/rediger, ikke
  // dupliser). Tilføyes idempotent via ALTER i migreringer.ts. NULL = ført FØR
  // koblingen fantes (eldre rader / web-opprettede) og kan IKKE utledes i
  // ettertid uten å gjette — null-rader beholder søsken-rad-oppførsel og
  // redigeres inline via maskin-seksjonen. Speil av server sheet_machine.sheet_timer_id.
  sheetTimerId: text("sheet_timer_id"),
  // Per-rad prosjekt (T7-3b1). Se kommentar på sheetTimerLocal.projectId.
  projectId: text("project_id"),
  vehicleId: text("vehicle_id").notNull(),
  // T7-4a (2026-05-16) — ECO på maskin-rad. Speil av server-schema; tilføyes
  // idempotent via ALTER i migreringer.ts. Maskin følger samme prosjekt+ECO-
  // gruppe som arbeidstimer (T.7 låst 2026-05-16).
  externalCostObjectId: text("external_cost_object_id"),
  // ORDRE 36b (2026-11-07) — maskin bærer prosjektkortets byggeplass selv. NULL = arver
  // sedelens byggeplass (samme arv som sheetTimerLocal.byggeplassId). Speil av server
  // sheet_machines.byggeplass_id; tilføyes idempotent via ALTER i migreringer.ts.
  byggeplassId: text("byggeplass_id"),
  timer: real("timer").notNull(),
  mengde: real("mengde"),
  enhet: text("enhet"),
  // T.4 (T4-d 2026-05-16) — per-rad fra/til-tid (HH:MM). Nullable inntil UI
  // setter dem i T4-e.
  fraTid: text("fra_tid"),
  tilTid: text("til_tid"),
  // Plan A (2026-11-13): sann når raden finnes på serveren (lagt inn av pull, eller med i en
  // push serveren svarte `ok` på). NULL/usann = aldri bekreftet sendt. Pull legger tilbake
  // slike rader når en overlapp-konflikt er løst på web. Lagt til via PAA_SERVER_KOLONNER.
  paaServer: integer("paa_server", { mode: "boolean" }),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
});

export const sheetTilleggLocal = sqliteTable("sheet_tillegg_local", {
  id: text("id").primaryKey(),
  // M2 (Kenneth 2026-12-02 «Vi mangler dette på telefon»): linjas status fra serveren
  // (pending|attestert|returnert) og «Korrigert av» som JSON `{navn, ved}` — skrevet av pull, vist
  // uten nett fra siste synk. NULL = ukjent (eldre server / ikke pullet ennå). Via RAD_STATUS_KOLONNER.
  attestertStatus: text("attestert_status"),
  korrigertAv: text("korrigert_av"),
  // Kort-id (prosjektkort-kortid-spec § 2–3, 2026-11-16): prosjektkortet raden hører til. Intern,
  // vises aldri. Lagt til + backfilt via KORTID_LOCAL_KOLONNER; satt av services/kortIdLokal.ts.
  kortId: text("kort_id"),
  dagsseddelId: text("dagsseddel_id").notNull(),
  // Per-rad prosjekt (T7-3b1). Se kommentar på sheetTimerLocal.projectId.
  projectId: text("project_id"),
  tilleggId: text("tillegg_id").notNull(),
  antall: real("antall").notNull(),
  kommentar: text("kommentar"),
  // Tillegg/utlegg på prosjektkortet (2026-11-13): kortets byggeplass + underprosjekt.
  // NULL = arv (byggeplass fra sedelen, intet underprosjekt). Lagt til via KORTVALG_LOCAL_KOLONNER.
  byggeplassId: text("byggeplass_id"),
  externalCostObjectId: text("external_cost_object_id"),
  // Runde 8 (2026-11-28): timeraden tillegget hører til (speil av server). NULL = ikke koblet eller
  // ikke hentet ennå. Lagt til via RADFORM_LOCAL_KOLONNER.
  sheetTimerId: text("sheet_timer_id"),
  // Plan A (2026-11-13): sann når raden finnes på serveren (lagt inn av pull, eller med i en
  // push serveren svarte `ok` på). NULL/usann = aldri bekreftet sendt. Pull legger tilbake
  // slike rader når en overlapp-konflikt er løst på web. Lagt til via PAA_SERVER_KOLONNER.
  paaServer: integer("paa_server", { mode: "boolean" }),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
});

/**
 * slettede_rader_local — tombstones for lokalt slettede dagsseddel-rader (S-A,
 * 2026-07-13). Rå lokal delete + payload-id-begrenset server-`deleteMany`
 * propagerer IKKE sletting (S3-policy) → server beholder raden → pull re-
 * innsetter den. Denne tabellen bærer slette-intensjonen frem til server har
 * bekreftet synken:
 *  - push sender `radId`-ene som `slettedeIder` → server `deleteMany`,
 *  - pull HOPPER OVER re-innsetting av rad med LEVENDE tombstone (race-guard),
 *  - rydding sletter tombstonen KUN når sedelens sync er bekreftet "ok".
 * `radId` er globalt unik (uuid) → naturlig PK. radType ∈ timer|tillegg|maskin.
 */
export const slettedeRaderLocal = sqliteTable("slettede_rader_local", {
  radId: text("rad_id").primaryKey(),
  dagsseddelId: text("dagsseddel_id").notNull(), // = server sheetId
  radType: text("rad_type", {
    // ORDRE 36e (pkt. 2): "sedel" = hele sedelen slettet i prosjektkortet
    // (radId = dagsseddelId = sedel-id). Sendes som `slett` før pull, ikke i
    // push-ens slettedeIder. Kolonnen er TEXT uten CHECK → ingen migrering.
    enum: ["timer", "tillegg", "maskin", "utlegg", "sedel"],
  }).notNull(),
  // V19.9.1 (B'-1) — versjonen (`SheetTimer.updatedAt`) kopiert fra timer-raden da
  // den ble slettet lokalt. Sendes som `slettedeIder.timerVersjoner` → S1–S4
  // (slett vs. avvik `slettet_telefon`). KUN satt for radType "timer" (eneste
  // versjonerte type); null for tillegg/maskin/utlegg og for eldre tombstones
  // (→ S4, trygg retning). Nullable, additiv, idempotent ALTER.
  serverVersjon: text("server_versjon"),
  slettetVed: integer("slettet_ved").notNull(),
});

/**
 * sheet_tillegg_vedlegg_local — kvittering-/bilde-vedlegg på en tillegg-rad
 * (Funn #2). Offline-først: `lokalSti` peker på lokal fil til opplasting,
 * `serverUrl` settes når opplastings-køen har lastet opp (null = «venter»).
 * Speil av server-tabell `SheetTilleggVedlegg`.
 */
export const sheetTilleggVedleggLocal = sqliteTable(
  "sheet_tillegg_vedlegg_local",
  {
    id: text("id").primaryKey(),
    sheetTilleggId: text("sheet_tillegg_id").notNull(),
    lokalSti: text("lokal_sti"), // file://-URI til opplasting; null etter opprydding
    serverUrl: text("server_url"), // /uploads/...; null = venter på opplasting
    filnavn: text("filnavn").notNull(),
    mimeType: text("mime_type").notNull(),
    filstorrelse: integer("filstorrelse"),
    sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
    // Telefontest A funn 2: tidspunktet serveren bekreftet vedlegget (Unix ms). NULL = ikke
    // bekreftet ennå. Lagt til via VEDLEGG_REGISTRERT_KOLONNER, ingen backfill.
    registrert: integer("registrert"),
  },
);

/**
 * sheet_utlegg_local — utleggs-/fakturert-rader per dagsseddel (U4, 2026-08-11).
 * Speiler sheet_tillegg_local, men bærer utleggs-semantikken fra U1-modellen:
 *  - `belop`: real nullable — NULL kun for ordning 'fakturert' (app-speil av
 *    server-CHECK; validert lokalt før lagring og på server ved sync).
 *  - `ordningVedFoering`: STEMPLET ved føring på enheten (utledOrdning fra den
 *    cachede katalogen). IMMUTABELT — endres aldri lokalt etter insert. Sendes
 *    til server som klientens sannhet; server re-utleder ALDRI ved sync.
 *  - `foertVed`: føringstidspunkt (Unix ms). Sendes som ISO ved push → server
 *    createdAt, så stempelet er reviderbart i tid (ikke synk-tid). Sett ÉN gang.
 */
export const sheetUtleggLocal = sqliteTable("sheet_utlegg_local", {
  id: text("id").primaryKey(),
  // Kort-id (prosjektkort-kortid-spec § 2–3, 2026-11-16): prosjektkortet raden hører til. Intern,
  // vises aldri. Lagt til + backfilt via KORTID_LOCAL_KOLONNER; satt av services/kortIdLokal.ts.
  kortId: text("kort_id"),
  dagsseddelId: text("dagsseddel_id").notNull(),
  projectId: text("project_id"),
  expenseCategoryId: text("expense_category_id").notNull(),
  belop: real("belop"), // null kun for 'fakturert'
  kommentar: text("kommentar"),
  ordningVedFoering: text("ordning_ved_foering").notNull(), // "utlegg" | "fakturert" (aldri "lonnstillegg")
  foertVed: integer("foert_ved").notNull(), // Unix ms — føringstidspunkt (immutabelt)
  // Tillegg/utlegg på prosjektkortet (2026-11-13): kortets byggeplass + underprosjekt.
  // NULL = arv (byggeplass fra sedelen, intet underprosjekt). Lagt til via KORTVALG_LOCAL_KOLONNER.
  byggeplassId: text("byggeplass_id"),
  externalCostObjectId: text("external_cost_object_id"),
  // Runde 8 (2026-11-28): timeraden utlegget hører til (speil av server). NULL = ikke koblet eller
  // ikke hentet ennå. Lagt til via RADFORM_LOCAL_KOLONNER.
  sheetTimerId: text("sheet_timer_id"),
  // Plan A (2026-11-13): sann når raden finnes på serveren (lagt inn av pull, eller med i en
  // push serveren svarte `ok` på). NULL/usann = aldri bekreftet sendt. Pull legger tilbake
  // slike rader når en overlapp-konflikt er løst på web. Lagt til via PAA_SERVER_KOLONNER.
  paaServer: integer("paa_server", { mode: "boolean" }),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
});

/**
 * sheet_utlegg_vedlegg_local — kvittering på en utlegg-rad (U4). Speiler
 * sheet_tillegg_vedlegg_local 1:1. `lokalSti` → opplasting; `serverUrl` settes
 * når køen har lastet opp. Speil av server-tabell `SheetUtleggVedlegg`.
 */
export const sheetUtleggVedleggLocal = sqliteTable(
  "sheet_utlegg_vedlegg_local",
  {
    id: text("id").primaryKey(),
    sheetUtleggId: text("sheet_utlegg_id").notNull(),
    lokalSti: text("lokal_sti"),
    serverUrl: text("server_url"),
    filnavn: text("filnavn").notNull(),
    mimeType: text("mime_type").notNull(),
    filstorrelse: integer("filstorrelse"),
    sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
    // Telefontest A funn 2: tidspunktet serveren bekreftet vedlegget (Unix ms). NULL = ikke
    // bekreftet ennå. Lagt til via VEDLEGG_REGISTRERT_KOLONNER, ingen backfill.
    registrert: integer("registrert"),
  },
);

/**
 * expense_category_local — offline-cache av firmaets utleggskatalog (U4). Rått
 * grunnlag for on-device ordnings-utledning (utledOrdning). Full replace ved
 * refreshKatalog (som de andre katalogene). `ordning` = firma-default.
 */
export const expenseCategoryLocal = sqliteTable("expense_category_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  navn: text("navn").notNull(),
  ordning: text("ordning").notNull(), // "lonnstillegg" | "utlegg" | "fakturert"
  aktiv: integer("aktiv", { mode: "boolean" }).notNull().default(true),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * prosjekt_ordning_overstyring_local — offline-cache av firma-admins prosjekt-
 * overstyringer (U4). Slås opp mot (prosjektId, expenseCategoryId) ved føring;
 * `overstyring ?? firma-default` via delt utledOrdning. Full replace ved refresh.
 */
export const prosjektOrdningOverstyringLocal = sqliteTable(
  "prosjekt_ordning_overstyring_local",
  {
    prosjektId: text("prosjekt_id").notNull(),
    expenseCategoryId: text("expense_category_id").notNull(),
    ordning: text("ordning").notNull(),
    sistOppdatert: integer("sist_oppdatert").notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.prosjektId, t.expenseCategoryId] }),
  }),
);

export const lonnsartLocal = sqliteTable("lonnsart_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  type: text("type").notNull(), // "ordinaer" | "fravaer" | "feriepenger" | "diett"
  kode: text("kode"),
  navn: text("navn").notNull(),
  prisMotKunde: text("pris_mot_kunde"), // Decimal som tekst
  internkostnad: text("internkostnad"),
  sats: text("sats"),
  satsEnhet: text("sats_enhet"),
  rekkefolge: integer("rekkefolge").notNull().default(0),
  aktiv: integer("aktiv", { mode: "boolean" }).notNull().default(true),
  // Variant B: firma-default auto-valgt lønnsart på ny timer-rad. ALTER i
  // migreringer.ts for eksisterende klienter; refreshKatalog skriver feltet.
  erStandardvalg: integer("er_standardvalg", { mode: "boolean" })
    .notNull()
    .default(false),
  // ③a: strukturert overtid-nivå (50/100). null = ikke overtid. ALTER i
  // migreringer.ts for eksisterende klienter; refreshKatalog skriver feltet.
  overtidsnivaa: integer("overtidsnivaa"),
  // ORDRE (33) c3, B10 (kort-id-spec § 11.10.4): tak mot dagsnormen for fravær-arter.
  // Nullable — `NULL` (før første katalogsynk, eller API uten feltet) = tak.
  // Leses KUN via `harNormtak` (`@sitedoc/shared`). ALTER i migreringer.ts.
  fravaerNormtak: integer("fravaer_normtak", { mode: "boolean" }),
  seedNivaa: integer("seed_nivaa"),
  sistOppdatert: integer("sist_oppdatert").notNull(), // Unix ms — siste pull fra server
});

/**
 * arbeidsdag_local — «Start dag / Slutt dag»-økt (worker-drevet, 2026-06-06).
 * Lokal arbeidsøkt-logg som produserer et dagsseddel-forslag. KUN lokal state —
 * synkes ALDRI til server (kun den genererte dagsseddelen synkes via timerSync).
 * Egen tabell, ikke kolonner på dagsseddel_local: økten er konseptuelt adskilt
 * fra den formelle dagsseddelen.
 */
export const arbeidsdagLocal = sqliteTable("arbeidsdag_local", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  dato: text("dato").notNull(), // ISO YYYY-MM-DD
  startAt: text("start_at").notNull(), // ISO timestamp
  startLat: real("start_lat"),
  startLng: real("start_lng"),
  endAt: text("end_at"), // ISO timestamp — null = pågår
  endLat: real("end_lat"),
  endLng: real("end_lng"),
  status: text("status").notNull().default("paagaar"), // 'paagaar' | 'avsluttet' | 'forkastet'
  generertDagsseddelId: text("generert_dagsseddel_id"), // FK → dagsseddel_local.id (svak)
  // Fase 1 (2026-06-08): GPS-identifisert oppmøtested ved «Start dag» —
  // dokumentasjon, aldri lønnsgrunnlag. null = ikke innenfor noe geofence.
  oppmotestedId: text("oppmotested_id"),
  oppmotestedNavn: text("oppmotested_navn"),
  // L1 (2026-06-20): GPS-identifisert byggeplass ved «Start dag» — speil av
  // oppmøtested. Dokumentasjon, aldri lønn/reise/prosjektvalg. null = utenfor
  // alle byggeplass-geofence.
  // Lag 1 (2026-10-02): GPS-treff brukes som FORSLAG til destinasjon via A5;
  // arbeider-valg (`aktivtProsjektId`) går foran.
  byggeplassId: text("byggeplass_id"),
  byggeplassNavn: text("byggeplass_navn"),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
});

/**
 * L4-A (spec `timer-gps-lag3-4-spec.md` § 2.2): byggeplass-besøk gjennom dagen —
 * bekreftede stopp, ikke sporing. KUN lokal, synkes aldri. Ingen lat/lng: posisjonen
 * brukes i øyeblikket til gjenkjenning og kastes. Ryddes sammen med arbeidsdagen.
 */
export const arbeidsdagBesokLocal = sqliteTable("arbeidsdag_besok_local", {
  id: text("id").primaryKey(),
  arbeidsdagId: text("arbeidsdag_id").notNull(), // → arbeidsdag_local.id
  rekkefolge: integer("rekkefolge").notNull(), // 1..n
  byggeplassId: text("byggeplass_id"), // null = utenfor kjent byggeplass
  byggeplassNavn: text("byggeplass_navn"), // snapshot for visning offline
  prosjektId: text("prosjekt_id"), // byggeplassens prosjekt
  ankomstAt: text("ankomst_at").notNull(), // ISO
  avreiseAt: text("avreise_at"), // null til neste besøk/Slutt dag
  kilde: text("kilde").notNull(), // 'start_dag' | 'gps_forslag' | 'manuell' | 'slutt_dag'
  bekreftet: integer("bekreftet").notNull(), // 0 = forslag, 1 = arbeideren trykket
  sistEndretLokalt: text("sist_endret_lokalt").notNull(), // ISO
});

export const aktivitetLocal = sqliteTable("aktivitet_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  kode: text("kode"),
  navn: text("navn").notNull(),
  aktiv: integer("aktiv", { mode: "boolean" }).notNull().default(true),
  seedNivaa: integer("seed_nivaa"),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

export const tilleggLocal = sqliteTable("tillegg_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  kode: text("kode"),
  navn: text("navn").notNull(),
  type: text("type").notNull(), // "avhuking" | "antall"
  prisMotKunde: text("pris_mot_kunde"),
  internkostnad: text("internkostnad"),
  rekkefolge: integer("rekkefolge").notNull().default(0),
  aktiv: integer("aktiv", { mode: "boolean" }).notNull().default(true),
  seedNivaa: integer("seed_nivaa"),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * equipment_local — speil av firmaets aktive Equipment (Runde 2.6 2026-05-02).
 * Cache for offline-velger ved sheet_machines-registrering. Refresh ved login
 * + nett-gjenkomst. Soft-skjul-mønster: tom liste = Maskin-modul ikke aktivert
 * eller firmaet har ingen utstyr — UI skjuler maskin-seksjonen.
 *
 * Minimum felt-sett: tilstrekkelig for velger og rad-visning. ansvarligUserId,
 * EU-kontroll, telematikk osv. cachet ikke — hentes ved behov via
 * trpc.maskin.equipment.hentMedId.
 */
export const equipmentLocal = sqliteTable("equipment_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  kategori: text("kategori").notNull(), // kjoretoy | anleggsmaskin | smautstyr
  type: text("type"),
  merke: text("merke"),
  modell: text("modell"),
  internNavn: text("intern_navn"),
  internNummer: text("intern_nummer"),
  registreringsnummer: text("registreringsnummer"),
  status: text("status").notNull().default("tilgjengelig"),
  /**
   * Kort-id d2c-2 (spec § 12.2 R24): enheten maskinen leies ut i — «time», «doegn»
   * eller null (ukjent). Fylles av `refreshMaskinKatalog`. Null før første henting
   * etter oppdatering → krever timerad (H15 = A).
   */
  utleieEnhet: text("utleie_enhet"),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * external_cost_object_local — speil av aktive Underprosjekter (ECO) for
 * firmaet. Refresh ved login + manuell trigger. Brukes som velger på
 * timer-rader (sheet_timer_local.externalCostObjectId).
 */
export const externalCostObjectLocal = sqliteTable("external_cost_object_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  projectId: text("project_id").notNull(),
  proAdmId: text("proadm_id").notNull(),
  kortNavn: text("kort_navn").notNull(),
  kilde: text("kilde").notNull(),
  status: text("status").notNull().default("aktiv"),
  timerregistreringApen: integer("timerregistrering_apen", { mode: "boolean" })
    .notNull()
    .default(true),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * prosjekt_local — offline-cache av brukerens prosjekter (T7-3b1).
 * Brukes som velger for per-rad prosjekt-attribusjon på dagsseddel.
 * lat/lng er valgfritt og brukes av T7-3c for geo-forslag.
 * Refresh ved login + nett-gjenkomst via prosjektKatalog.refreshProsjektKatalog.
 */
export const prosjektLocal = sqliteTable("prosjekt_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  name: text("name").notNull(),
  projectNumber: text("project_number"),
  lat: real("lat"),
  lng: real("lng"),
  aktiv: integer("aktiv", { mode: "boolean" }).notNull().default(true),
  sistOppdatert: integer("sist_oppdatert").notNull(),
  // Kenneth 2026-12-06 (Hjem offline = Hjem på nett): prosjekttypen, så «Internt arbeid» kan stå i
  // timerkatalogen uten å komme i Hjem-lista. ALTER ADD COLUMN, nullable; NULL = vanlig prosjekt.
  type: text("type"),
});

/**
 * oppmotested_local — offline-cache av firmaets oppmøtesteder (kontorer) for
 * GPS-identifikasjon ved «Start dag» (Fase 1, 2026-06-08). KUN lokal, synkes
 * aldri opp. Refresh via oppmotestedKatalog.refreshOppmotestedKatalog.
 */
export const oppmotestedLocal = sqliteTable("oppmotested_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  navn: text("navn").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  radiusM: integer("radius_m").notNull().default(150),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * oppmote_periode_local — offline-cache av brukerens egne oppmøtested-perioder
 * (POST 2026-11-15 (12) D). Delt resolver `løsOppmote` (@sitedoc/shared) leser
 * herfra, så etterregistrering offline treffer perioden som gjaldt. KUN lokal,
 * synkes aldri opp. Full overskriving pr. (bruker, firma) via
 * oppmotePeriodeKatalog.refreshOppmotePeriodeKatalog. userId = synlighetsvakt.
 */
export const oppmotePeriodeLocal = sqliteTable("oppmote_periode_local", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  organizationId: text("organization_id").notNull(),
  type: text("type").notNull(), // "kontor" | "byggeplass"
  fast: integer("fast", { mode: "boolean" }).notNull().default(false),
  oppmotestedId: text("oppmotested_id"),
  projectId: text("project_id"),
  fraDato: text("fra_dato").notNull(), // YYYY-MM-DD
  tilDato: text("til_dato"), // YYYY-MM-DD, null = gjeldende
  /** POST (13) del B: 'admin' | 'overforing'. NULL på gamle rader til neste refresh (= admin). */
  kilde: text("kilde"),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * oppmote_overforing_ko — utgående kø for overføring fra reise-kortet (POST
 * 2026-11-15 (13) del B). Optimistisk skriving går til oppmote_periode_local;
 * kallet `oppmotePeriode.overforing` legges her og sendes av TimerSyncProvider
 * ETTER syncBatch (som ikke røres). id = klient-UUID = periodens id ved
 * «start» (serveren er idempotent på den). Raden slettes ved suksess OG ved
 * CONFLICT/NOT_FOUND/FORBIDDEN (serveren vinner; refresh overskriver cachen).
 */
export const oppmoteOverforingKo = sqliteTable("oppmote_overforing_ko", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  organizationId: text("organization_id").notNull(),
  handling: text("handling").notNull(), // "start" | "slutt"
  oppmotestedId: text("oppmotested_id"),
  dato: text("dato").notNull(), // YYYY-MM-DD, ferdig utregnet (kl. 12-regelen)
  opprettet: integer("opprettet").notNull(),
  forsok: integer("forsok").notNull().default(0),
  feilmelding: text("feilmelding"),
});

/**
 * oppmotested_avstand_local — kontor↔kontor-kjøretid/avstand (L2, POST
 * 2026-11-15 (13) 6b). Speiler server OppmotestedAvstand for overføring
 * første/siste dag i midlertidig periode. Paret normalisert (fra < til);
 * -1 = uoppnåelig, null = ukjent. Refresh via
 * oppmotestedAvstandKatalog.refreshOppmotestedAvstandKatalog. KUN lokal.
 */
export const oppmotestedAvstandLocal = sqliteTable(
  "oppmotested_avstand_local",
  {
    organizationId: text("organization_id").notNull(),
    fraOppmotestedId: text("fra_oppmotested_id").notNull(),
    tilOppmotestedId: text("til_oppmotested_id").notNull(),
    kjoretidMin: integer("kjoretid_min"),
    avstandM: integer("avstand_m"),
    sistOppdatert: integer("sist_oppdatert").notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.fraOppmotestedId, t.tilOppmotestedId] }),
  }),
);

/**
 * byggeplass_local — offline-cache av firmaets byggeplasser (R4, 2026-06-11).
 * Lette felt for prosjekt→primær-byggeplass-resolusjon i reisetid-oppslaget.
 * L1 (2026-06-20): utvidet med navn + geofence (lat/lng/radiusM, alle nullable
 * — geofence er valgfri på server) for GPS-identifikasjon av byggeplass ved
 * «Start dag». Refresh via byggeplassKatalog.refreshByggeplassKatalog. KUN lokal.
 */
export const byggeplassLocal = sqliteTable("byggeplass_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  projectId: text("project_id").notNull(),
  number: integer("number"),
  status: text("status"),
  navn: text("navn"),
  lat: real("lat"),
  lng: real("lng"),
  radiusM: integer("radius_m"),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * reisetid_matrise_local — offline-cache av firmaets reisetid-matrise (R4,
 * 2026-06-11). Speiler server ReisetidMatrise: kjøretid (min) per
 * [kontor × byggeplass]. kjoretidMin < 0 = uoppnåelig. Refresh via
 * reisetidMatriseKatalog.refreshReisetidMatriseKatalog. KUN lokal.
 */
export const reisetidMatriseLocal = sqliteTable(
  "reisetid_matrise_local",
  {
    organizationId: text("organization_id").notNull(),
    oppmotestedId: text("oppmotested_id").notNull(),
    byggeplassId: text("byggeplass_id").notNull(),
    kjoretidMin: integer("kjoretid_min").notNull(),
    // Reise-terskel-km (2026-09-08): kjøreavstand i meter for km-klassifisering.
    // Tilføyes idempotent via ALTER. null = ukjent (rad synket før kolonnen /
    // server-rad uten avstand); -1 = uoppnåelig (symmetrisk med kjoretidMin).
    avstandM: integer("avstand_m"),
    sistOppdatert: integer("sist_oppdatert").notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.oppmotestedId, t.byggeplassId] }),
  }),
);

/**
 * arbeidstidskalender_local — offline-cache av firma-kalender (T4-d / T9d
 * 2026-05-16). Brukes av hentEffektivArbeidstidLokal til å beregne start/
 * slutt/pauseMin for en gitt dato uten nett. Refresh ved login + nett-
 * gjenkomst via kalenderKatalog.refreshKalenderKatalog (periode = currentYear
 * ± 1). Alle rader skrives (også aktiv=false) — `hentLokalt` filtrerer.
 *
 * type-verdier (Zod-validert på server, ikke Prisma-enum):
 *   helligdag | fellesferie | klemdager | sommertid_start | sommertid_slutt
 *   | halvdag | firma_fri
 *
 * timerOverstyr er kun satt for halvdag.
 * standardStartTid/standardSluttTid/pauseMin er kun satt for
 * sommertid_start/sommertid_slutt/halvdag.
 */
export const arbeidstidskalenderLocal = sqliteTable("arbeidstidskalender_local", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  aar: integer("aar").notNull(),
  dato: text("dato").notNull(), // ISO YYYY-MM-DD
  type: text("type").notNull(),
  navn: text("navn").notNull(),
  timerOverstyr: real("timer_overstyr"),
  standardStartTid: text("standard_start_tid"),
  standardSluttTid: text("standard_slutt_tid"),
  pauseMin: integer("pause_min"),
  aktiv: integer("aktiv", { mode: "boolean" }).notNull().default(true),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * organization_setting_local — offline-cache av OrganizationSetting (T4-d
 * 2026-05-16). Én rad per firma (organization_id som PK). Brukes som fall-
 * back i hentEffektivArbeidstidLokal når kalenderen ikke har overstyringer
 * for datoen. Refresh ved login + nett-gjenkomst via
 * organizationSettingKatalog.refreshOrganizationSettingKatalog.
 *
 * Vi cacher kun de feltene mobil trenger i Timer-modulen — ikke hele rad-
 * settet fra server (timezone, tilgang-policies osv. håndteres ved behov).
 */
export const organizationSettingLocal = sqliteTable("organization_setting_local", {
  organizationId: text("organization_id").primaryKey(),
  standardStartTid: text("standard_start_tid").notNull().default("07:00"),
  standardSluttTid: text("standard_slutt_tid").notNull().default("15:00"),
  standardPauseMin: integer("standard_pause_min").notNull().default(30),
  tillattRedigerVedAttestering: integer("tillatt_rediger_ved_attestering", {
    mode: "boolean",
  })
    .notNull()
    .default(false),
  // T.5 (2026-05-16) — null = ingen avrunding. Verdier 15/30/60.
  // Tilføyes idempotent via ALTER. Brukes av FraTilTidFelt + rad-modaler.
  tidsrundingMinutter: integer("tidsrunding_minutter"),
  // 2026-07-08 — pausevindu = skiftstart + standardPauseEtterTimer (t). Default 4,0.
  // Tilføyes idempotent via ALTER. Brukes av TimerRadModal + genererForslag (1b).
  standardPauseEtterTimer: real("standard_pause_etter_timer").notNull().default(4.0),
  // DEPRECATED 2026-07-08 (to-stegs migrering) — erstattet av standardPauseEtterTimer.
  // Beholdes til data er migrert; leses ikke lenger.
  standardPauseFra: text("standard_pause_fra"),
  // Fase 3 (§ B) — reise-regelsett for offline reise-forslag i «Slutt dag».
  // Tilføyes idempotent via ALTER. null på reiseLonnsartId = navne-match-fallback.
  reiseTerskelMin: integer("reise_terskel_min").notNull().default(30),
  // Reise-terskel-km (2026-09-08) — enhet + km-terskel (meter). Default
  // "minutter" bevarer eksisterende klassifisering. Tilføyes idempotent via ALTER.
  reiseTerskelEnhet: text("reise_terskel_enhet").notNull().default("minutter"),
  reiseTerskelM: integer("reise_terskel_m"),
  reiseUnderTerskelType: text("reise_under_terskel_type").notNull().default("arbeidstid"),
  reiseOverTerskelType: text("reise_over_terskel_type").notNull().default("reisetid"),
  // DEPRECATED (L2-B / C5, 2026-10-03): reisetid_teller_overtid leses ikke lenger
  // (V1: reisetid er ALDRI overtid). Drizzle-feltet fjernet så ingen leser kan
  // dra det inn; SQLite-KOLONNEN står (to-stegs — droppes i senere release).
  reiseLonnsartId: text("reise_lonnsart_id"),
  // Prosjektkort L2 (2026-11-05) — "dagskort" | "prosjektkort". Tilføyes
  // idempotent via ALTER. Les via lesTimerModusLokalt (ukjent → dagskort).
  timerRegistreringsmodus: text("timer_registreringsmodus")
    .notNull()
    .default("dagskort"),
  sistOppdatert: integer("sist_oppdatert").notNull(),
});

/**
 * arbeidstid_svar_local — B6 v3 (L1-B): cachet SVAR fra serverens ene
 * norm-utledning (`organisasjon.hentEffektivArbeidstid`), pr. (firma, dato).
 * Telefonen REGNER ikke lønnsnormen — den leser dette svaret. Hentes ved Start/
 * Slutt dag, sedel-åpning, «+ Ny» og pull-sync. KUN lokal, synkes aldri opp.
 */
export const arbeidstidSvarLocal = sqliteTable(
  "arbeidstid_svar_local",
  {
    organizationId: text("org_id").notNull(),
    dato: text("dato").notNull(), // ISO YYYY-MM-DD
    dagsnorm: real("dagsnorm").notNull(),
    startTid: text("start_tid").notNull(),
    sluttTid: text("slutt_tid").notNull(),
    pauseMin: integer("pause_min").notNull(),
    normKilde: text("norm_kilde").notNull(), // "fast" | "kalender"
    pauseEtterTimer: real("pause_etter_timer").notNull(),
    pauseReferanse: text("pause_referanse").notNull(), // "fastStart" | "ankomst"
    hentetAt: integer("hentet_at").notNull(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.organizationId, t.dato] }) }),
);

/**
 * sjekkliste_local — offline-katalog for sjekklistelista (Offline-sjekklister
 * fase 1, 2026-09-11). Speiler KUN det lista viser/filtrerer på (målt mot
 * app/sjekkliste/index.tsx + dokumentliste/dokumentlisteFilter.ts) — ikke hele
 * server-modellen. Read-only mirror: refresh full-overskriver per prosjekt fra
 * `sjekkliste.hentForProsjekt` (uten byggeplassId → hele prosjektet, så lokal
 * lesing selv gjør byggeplass-scopingen som serveren gjør med byggeplassFilterDirekte).
 *
 * Serverens tilgangsfilter + HMS-eksklusjon er allerede anvendt ved henting, så
 * radene her er en tro kopi av det denne brukeren ville sett online.
 *
 * Konvensjoner (schema.ts § Timer Runde 2): id = server-id, datoer som ISO-streng,
 * sistOppdatert Unix ms. Nested relasjoner flates til navn-kolonner (lista viser
 * kun navn). byggeplassId er scoping-nøkkelen; byggeplassNavn er badge-teksten.
 * KUN lokal, synkes aldri opp (utfylling bor i sjekkliste_feltdata).
 */
export const sjekklisteLocal = sqliteTable("sjekkliste_local", {
  id: text("id").primaryKey(), // = server Checklist.id
  projectId: text("project_id").notNull(),
  // Eier-bruker — lesevakt (lagt til fase 2, 2026-10-03). Nullable fordi tabellen
  // fantes før kolonnen; NULL-rader (ukjent eier) filtreres bort av leseren til
  // neste per-prosjekt-refresh skriver riktig userId. Lukker brukerbytte-lekkasjen.
  userId: text("user_id"),
  title: text("title").notNull(),
  status: text("status").notNull(),
  number: integer("number"),
  createdAt: text("created_at").notNull(), // ISO — sortering nyeste/eldste
  updatedAt: text("updated_at").notNull(), // ISO — DokumentRad-paritet
  subject: text("subject"),
  dueDate: text("due_date"), // ISO — frist-filter
  byggeplassId: text("byggeplass_id"), // scoping (null = hele prosjektet)
  byggeplassNavn: text("byggeplass_navn"),
  templateName: text("template_name"),
  templatePrefix: text("template_prefix"),
  utforerFaggruppeNavn: text("utforer_faggruppe_navn"),
  drawingNavn: text("drawing_navn"),
  dokumentflytNavn: text("dokumentflyt_navn"),
  recipientUserNavn: text("recipient_user_navn"),
  recipientGroupNavn: text("recipient_group_navn"),
  bestillerNavn: text("bestiller_navn"),
  // Metadata S-pakke B-1 (2026-11-04): område-filteret offline (ALTER ADD COLUMN, nullable).
  omradeNavn: text("omrade_navn"),
  // Metadata M-pakke B-2/B-4 (2026-11-04): JSON fra hentForProsjekt (`statushendelser`,
  // `utfylling`) for person-/periodefilter og «sendt»-sortering offline. NULL = eldre API;
  // tekststrengen "null" i utfylling = endringslogg av i malen.
  statushendelser: text("statushendelser"),
  utfylling: text("utfylling"),
  sistOppdatert: integer("sist_oppdatert").notNull(), // Unix ms — katalog-freshness (krav 7)
});

/**
 * reise_grensepunkt_local — offline-cache av firmaets reise-grensepunkter
 * (TILLEGG-2, 2026-09-11). Speiler serverens grensepunkt-tabell (redesign bygger
 * den med UNIQUE(organizationId, grenseM)). GRENSEPUNKTER, ikke intervaller:
 * `grenseM` = avstand (meter) der `lonnsartId` begynner å gjelde; oppslaget er
 * «største grenseM <= avstandM». `lonnsartId` null = ingen reise-art fra det
 * punktet (fallback). Komposit-PK (organizationId, grenseM) speiler server-unik
 * og gjør overlapp strukturelt umulig.
 *
 * 🔴 STÅR TOM OG UBRUKT etter denne runden — MED VILJE. Refresh-tjeneste + lesere
 * bygges av `feat/reise-avstandsband`-oppfølgeren (redesign). Ikke rydd bort som
 * ubrukt (jf. group_faggrupper som sto tom i 22 prosjekter et halvt år).
 */
export const reiseGrensepunktLocal = sqliteTable(
  "reise_grensepunkt_local",
  {
    organizationId: text("organization_id").notNull(),
    grenseM: integer("grense_m").notNull(),
    lonnsartId: text("lonnsart_id"),
    sistOppdatert: integer("sist_oppdatert").notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.organizationId, t.grenseM] }),
  }),
);

/**
 * oppgave_local — offline-katalog for oppgavelista (Offline-liste fase 1 for
 * oppgaver/HMS, 2026-10-03). Speiler KUN det lista viser/filtrerer på (målt mot
 * app/oppgave/index.tsx). Read-only mirror: refresh full-overskriver per prosjekt
 * fra `oppgave.hentForProsjekt` (uten byggeplassId → hele prosjektet, så lokal
 * lesing selv gjør byggeplass-scopingen serveren gjør med byggeplassFilterViaTegning).
 *
 * Byggeplass-nøkkelen: Task har egen byggeplassId (ORDRE 28); eldre rader uten egen
 * verdi arver tegningens (drawing.byggeplassId). Serverens FIRE-ledds filter kollapser
 * til den samme to-ledds «valgt ELLER byggeplass-løs»-regelen som Checklist bruker,
 * når vi utleder byggeplassId = egen ?? drawing.byggeplass.id (begge null → gjelder
 * hele prosjektet). Derfor er byggeplassId her den UTLEDETE
 * effektive byggeplassen, ikke en rå kolonne.
 *
 * Serverens tilgangsfilter + HMS-eksklusjon (domain ≠ hms) er allerede anvendt ved
 * henting → radene er en tro kopi av det denne brukeren ville sett online. Bærer
 * ALDRI `data`/vedlegg (ingen URL-er). KUN lokal, synkes aldri opp.
 */
export const oppgaveLocal = sqliteTable("oppgave_local", {
  id: text("id").primaryKey(), // = server Task.id
  projectId: text("project_id").notNull(),
  // Eier-bruker. Lesing filtrerer på denne så en ny bruker på samme telefon ALDRI
  // ser forrige brukers (tilgangs-/synlighets-filtrerte) liste offline — speiler den
  // trygge timer-cache-nøklingen (user_id), ikke sjekkliste_local som mangler den.
  userId: text("user_id").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull(),
  priority: text("priority").notNull(),
  number: integer("number"),
  createdAt: text("created_at").notNull(), // ISO
  updatedAt: text("updated_at").notNull(), // ISO — sortering nyeste først
  dueDate: text("due_date"), // ISO
  byggeplassId: text("byggeplass_id"), // UTLEDET effektiv byggeplass (null = hele prosjektet)
  templateName: text("template_name"),
  templatePrefix: text("template_prefix"),
  templateSubdomain: text("template_subdomain"), // kontraktssak-markering (subdomain="kontrakt")
  utforerFaggruppeNavn: text("utforer_faggruppe_navn"),
  // Filter-mobil D1 (2026-11-03): filterarkets felt offline (ALTER ADD COLUMN, nullable).
  subject: text("subject"),
  bestillerNavn: text("bestiller_navn"),
  recipientUserNavn: text("recipient_user_navn"),
  recipientGroupNavn: text("recipient_group_navn"),
  drawingNavn: text("drawing_navn"),
  dokumentflytNavn: text("dokumentflyt_navn"),
  bestillerFaggruppeNavn: text("bestiller_faggruppe_navn"),
  // Metadata S-pakke B-1 (2026-11-04): område-filteret offline (ALTER ADD COLUMN, nullable).
  omradeNavn: text("omrade_navn"),
  // Metadata M-pakke B-2/B-4 (2026-11-04): se sjekkliste_local.
  statushendelser: text("statushendelser"),
  utfylling: text("utfylling"),
  sistOppdatert: integer("sist_oppdatert").notNull(), // Unix ms — freshness (krav 7)
});

/**
 * hms_local — offline-katalog for HMS-lista (Offline-liste fase 1, 2026-10-03).
 * ÉN tabell for alle tre HMS-kategoriene, skilt på `kategori` (avvik/sja/ruh).
 * Valgt fremfor tre tabeller fordi lista rendrer alle tre identisk (samme HmsRad,
 * samme rad-render; kun fanen skiller) og serveren leverer dem i ETT kall
 * (`hms.hentDokumenter` → {avvik, sja, ruh}). Én tabell gir atomisk refresh per
 * prosjekt (ett delete+insert) og én lesevei.
 *
 * Datamodell: avvik/ruh er Task (byggeplass via tegning), sja er Checklist
 * (byggeplass direkte). Begge kollapser til samme effektive byggeplassId (utledet) —
 * se oppgave_local. Serverens synlighetsfilter (privat/åpen) + draft-guard er
 * anvendt ved henting → radene er en tro kopi av denne brukerens HMS-liste.
 *
 * 🔴 Bærer ALDRI `data`/vedlegg — `hms.hentDokumenter` returnerer SIGNERTE
 * vedleggs-URL-er (utløper 15 min); kun visningsfelt speiles. KUN lokal, synkes aldri.
 */
export const hmsLocal = sqliteTable("hms_local", {
  id: text("id").primaryKey(), // = server Task.id / Checklist.id (uuid, globalt unik)
  projectId: text("project_id").notNull(),
  // Eier-bruker — se oppgave_local. HMS er særlig sensitivt (private utkast +
  // synlighetsfilter), så per-bruker-isolasjon ved lesing er påkrevd.
  userId: text("user_id").notNull(),
  kategori: text("kategori").notNull(), // "avvik" | "sja" | "ruh"
  title: text("title").notNull(),
  status: text("status").notNull(),
  number: integer("number"),
  createdAt: text("created_at").notNull(), // ISO
  updatedAt: text("updated_at").notNull(), // ISO — sortering (server orderBy updatedAt desc)
  byggeplassId: text("byggeplass_id"), // UTLEDET effektiv byggeplass (null = hele prosjektet)
  templateName: text("template_name"),
  templatePrefix: text("template_prefix"),
  bestillerFaggruppeNavn: text("bestiller_faggruppe_navn"),
  // Filter-hms (2026-11-03): filterarkets felt offline (ALTER ADD COLUMN, nullable).
  // priority er null for SJA (Checklist har ingen prioritet).
  subject: text("subject"),
  priority: text("priority"),
  dueDate: text("due_date"), // ISO
  bestillerNavn: text("bestiller_navn"),
  recipientUserNavn: text("recipient_user_navn"),
  recipientGroupNavn: text("recipient_group_navn"),
  drawingNavn: text("drawing_navn"),
  dokumentflytNavn: text("dokumentflyt_navn"),
  utforerFaggruppeNavn: text("utforer_faggruppe_navn"),
  sistOppdatert: integer("sist_oppdatert").notNull(), // Unix ms — freshness
});

/**
 * dokument_speil — offline-speil av HELE dokumentet (`hentMedId`-svaret) for LESING
 * uten nett (Offline-lesing fase 2, 2026-10-03). Én rad pr. (dokumentType, id, userId):
 * serverens `hentMedId`-JSON (mal med `objects`, `data`, faggrupper, transfers,
 * changeLog, images-metadata) lagret som én blob, slik at detaljskjermen kan rendre i
 * tvungen lesemodus når query-en er offline/feilet.
 *
 * 🔴 Signerte vedleggs-URL-er (`?exp=&sig=`) STRIPPES før lagring (`raaUploadsSti`) —
 * samme regel som fase-1-listene. Signaturer (base64 i `data`) består og vises offline;
 * bilder krever nett (vises som rolig plassholder). Nøklet på `userId`: en ny bruker på
 * samme telefon leser ALDRI forrige brukers speil. Synkes ALDRI opp (ren lese-cache —
 * usynkede utkast bor fortsatt i `*_feltdata`). Skrives write-through ved online
 * `hentMedId` + eksplisitt via «Forbered offline» (bieffekt-fri `hentForOffline`).
 *
 * Komposit-PK (dokumentType, id, userId) er DB-garantien mot duplikat/klobbing på tvers
 * av brukere og dokumenttyper (stille-tomhet-regelen § b).
 */
export const dokumentSpeil = sqliteTable(
  "dokument_speil",
  {
    id: text("id").notNull(), // = server Checklist.id / Task.id (uuid)
    dokumentType: text("dokument_type").notNull(), // "sjekkliste" | "oppgave"
    projectId: text("project_id").notNull(), // scope for «Forbered offline» + rydding
    userId: text("user_id").notNull(), // eier-bruker — lesevakt
    json: text("json").notNull(), // hentMedId-svaret, signaturer strippet
    hentetAt: integer("hentet_at").notNull(), // Unix ms — «viser lagret versjon fra {tid}»
  },
  (t) => ({
    pk: primaryKey({ columns: [t.dokumentType, t.id, t.userId] }),
  }),
);

/**
 * tegning_local — offline-katalog for tegningslista (RETUR 2, 2026-10-14). Speiler
 * KUN det lista/velgeren viser/filtrerer på (målt mot `app/(tabs)/lokasjoner.tsx` +
 * `tegninger.tsx`). Read-only mirror: refresh full-overskriver per prosjekt fra
 * `tegning.hentForProsjekt`. Lesing filtrerer på `userId` (synlighetsvakt, speiler
 * oppgave_local) → en ny bruker på samme telefon ser ALDRI forrige brukers liste;
 * tømmes dessuten aktivt ved utlogging. `revisjonsNokkel` = siste ledd av den
 * effektive vis-URL-en (UUID-filnavn) = SAMME nøkkel som filcachen/manifestet, så
 * en ny server-revisjon gir ny nøkkel → gammel og ny blandes aldri. KUN lokal,
 * synkes aldri opp. Selve viewer-metadataen (hentMedId + markører) bor i
 * `dokument_speil` med `dokument_type="tegning"`.
 */
export const tegningLocal = sqliteTable("tegning_local", {
  id: text("id").primaryKey(), // = server Drawing.id
  projectId: text("project_id").notNull(),
  userId: text("user_id").notNull(), // eier-bruker — lesevakt
  byggeplassId: text("byggeplass_id"), // null = prosjekt-tegning (hele prosjektet)
  name: text("name").notNull(),
  drawingNumber: text("drawing_number"),
  discipline: text("discipline"),
  floor: text("floor"),
  fileType: text("file_type"),
  fileUrl: text("file_url"),
  mobilFileUrl: text("mobil_file_url"),
  revisjonsNokkel: text("revisjons_nokkel"), // siste URL-ledd (UUID) = filcache-nøkkel
  antallRevisjoner: integer("antall_revisjoner"),
  // B-5 (2026-11-04): metadata i raden; null for katalog lagret før kolonnene fantes
  revision: text("revision"),
  status: text("status"),
  kildeformat: text("kildeformat"), // dwg/dxf/pdf … utledet av originalFileUrl
  sistOppdatert: integer("sist_oppdatert").notNull(), // Unix ms — katalog-freshness
});

/**
 * byggeplass_nav_local — offline byggeplass-liste for NAVIGASJON (byggeplass-velger
 * + lokasjoner), RETUR 2. SKILT fra `byggeplass_local`: den er firma-scopet (org NOT
 * NULL) og fylles bare når timer er synket, så den er tom for standalone-prosjekter
 * (rotårsaken bak den falske «Ingen byggeplasser»). Denne er PROSJEKT+bruker-scopet
 * og fylles av «Forbered til offline» + online-besøk, så den dekker standalone også.
 * Full-overskrives per prosjekt via `refreshByggeplassNavKatalog`. Tømmes ved utlogging.
 */
export const byggeplassNavLocal = sqliteTable("byggeplass_nav_local", {
  id: text("id").primaryKey(), // = server Byggeplass.id
  projectId: text("project_id").notNull(),
  userId: text("user_id").notNull(), // eier-bruker — lesevakt
  navn: text("navn").notNull(),
  number: integer("number"),
  status: text("status"),
  sistOppdatert: integer("sist_oppdatert").notNull(), // Unix ms — freshness
});

/**
 * vare_local — firmaets vare-katalog for «+ Vareforbruk» på prosjektkortet
 * (Prosjektkort L3, 2026-11-06). Speil av `vareforbruk.katalogForFirma` — kun de
 * fire feltene, ingen priser. Full-overskrives pr. firma via
 * vareKatalog.refreshVareKatalog. KUN lokal.
 */
export const vareLocal = sqliteTable("vare_local", {
  id: text("id").primaryKey(), // = server Vare.id
  organizationId: text("organization_id").notNull(),
  navn: text("navn").notNull(),
  enhet: text("enhet").notNull(),
  varenummer: text("varenummer"),
  sistOppdatert: integer("sist_oppdatert").notNull(), // Unix ms — freshness
});

/**
 * vareforbruk_local — vareforbruk arbeideren har ført fra prosjektkortet
 * (Prosjektkort L3). `id` er klient-uuid og sendes som `id` til
 * `vareforbruk.opprett` (idempotent: to sendinger = én linje). Linjen står
 * `pending` til sedelen er synket; da sendes den med `dagsseddelId` = sheetId
 * når kortet har en timerrad for prosjektet. Server-avvisning → `avvist` +
 * feilmelding (ingen evig retry). KUN lokal.
 */
export const vareforbrukLocal = sqliteTable("vareforbruk_local", {
  id: text("id").primaryKey(),
  // Kort-id (prosjektkort-kortid-spec § 2–3, 2026-11-16): prosjektkortet raden hører til. Intern,
  // vises aldri. Lagt til + backfilt via KORTID_LOCAL_KOLONNER; satt av services/kortIdLokal.ts.
  kortId: text("kort_id"),
  userId: text("user_id").notNull(), // eier-bruker — lesevakt
  organizationId: text("organization_id").notNull(),
  sheetId: text("sheet_id").notNull(), // = dagsseddelLocal.id (re-nøkles ved forsoning)
  projectId: text("project_id").notNull(),
  dato: text("dato").notNull(), // YYYY-MM-DD
  vareId: text("vare_id").notNull(),
  vareNavn: text("vare_navn").notNull(),
  enhet: text("enhet").notNull(),
  antall: real("antall").notNull(),
  byggeplassId: text("byggeplass_id"),
  // ORDRE 36b (2026-11-07) — kortets underprosjekt. NULL = uten underprosjekt.
  externalCostObjectId: text("external_cost_object_id"),
  // Radform (2026-11-12) — timerraden linjen er ført fra. NULL = ikke koblet → «Uten rad».
  sheetTimerId: text("sheet_timer_id"),
  syncStatus: text("sync_status", { enum: ["pending", "synced", "avvist"] })
    .notNull()
    .default("pending"),
  feilmelding: text("feilmelding"),
  sistEndretLokalt: integer("sist_endret_lokalt").notNull(),
});

/**
 * prosjektkort_utkast_local — ikke bekreftet prosjektkort (Bekreft dag-skjermen).
 * Lagrer KUN brukerens rettinger (delta) som opak JSON i `data`; forslaget
 * beregnes på nytt ved gjenåpning og rettingene legges oppå. Nøkkel:
 * `dato:YYYY-MM-DD` (manuell) eller `dag:<arbeidsdagId>` (GPS). Unik pr.
 * (bruker, firma, nøkkel). KUN lokal — synkes aldri (vakt i prosjektkortUtkast.test.ts).
 */
export const prosjektkortUtkastLocal = sqliteTable("prosjektkort_utkast_local", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  organizationId: text("organization_id").notNull(),
  nokkel: text("nokkel").notNull(),
  dato: text("dato").notNull(), // YYYY-MM-DD — lista og opprydding
  arbeidsdagId: text("arbeidsdag_id"), // kun GPS
  skjemaVersjon: integer("skjema_versjon").notNull(),
  data: text("data").notNull(), // JSON — UtkastData
  kvitteringer: text("kvitteringer").notNull().default("[]"), // JSON-liste over lokalSti
  opprettet: text("opprettet").notNull(),
  sistEndret: text("sist_endret").notNull(),
});
