import { openDatabaseSync } from "expo-sqlite";
import { erDatabaseTilgjengelig } from "./database";
import { backfillLokalKortId, type RaaSqlite } from "../utils/kortIdNormalisering";

/**
 * Kjør SQLite-migreringer.
 * Idempotent — trygt å kjøre flere ganger (CREATE TABLE IF NOT EXISTS).
 * Resetter krasj-tilstander (laster_opp → venter).
 * Hopper over på web (SQLite ikke tilgjengelig).
 */
export function kjorMigreringer() {
  if (!erDatabaseTilgjengelig()) return;

  const db = openDatabaseSync("sitedoc.db");

  db.execSync(`
    CREATE TABLE IF NOT EXISTS sjekkliste_feltdata (
      id TEXT PRIMARY KEY NOT NULL,
      sjekkliste_id TEXT NOT NULL,
      felt_verdier TEXT NOT NULL,
      er_synkronisert INTEGER NOT NULL DEFAULT 0,
      sist_endret_lokalt INTEGER NOT NULL,
      sist_synkronisert INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_feltdata_sjekkliste
      ON sjekkliste_feltdata(sjekkliste_id);

    CREATE TABLE IF NOT EXISTS opplastings_ko (
      id TEXT PRIMARY KEY NOT NULL,
      sjekkliste_id TEXT NOT NULL,
      objekt_id TEXT NOT NULL,
      vedlegg_id TEXT NOT NULL,
      lokal_sti TEXT NOT NULL,
      filnavn TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      filstorrelse INTEGER,
      gps_lat REAL,
      gps_lng REAL,
      gps_aktivert INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'venter',
      forsok INTEGER NOT NULL DEFAULT 0,
      server_url TEXT,
      feilmelding TEXT,
      opprettet INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ko_status
      ON opplastings_ko(status);

    CREATE TABLE IF NOT EXISTS oppgave_feltdata (
      id TEXT PRIMARY KEY NOT NULL,
      oppgave_id TEXT NOT NULL,
      felt_verdier TEXT NOT NULL,
      er_synkronisert INTEGER NOT NULL DEFAULT 0,
      sist_endret_lokalt INTEGER NOT NULL,
      sist_synkronisert INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_feltdata_oppgave
      ON oppgave_feltdata(oppgave_id);
  `);

  // Legg til oppgave_id-kolonne på opplastings_ko (idempotent)
  try {
    db.execSync(`ALTER TABLE opplastings_ko ADD COLUMN oppgave_id TEXT`);
  } catch {
    // Kolonnen finnes allerede — ignorer
  }

  // Migrering: gjør sjekkliste_id nullable (nødvendig for oppgave-opplastinger)
  try {
    const tableInfo = db.getAllSync("PRAGMA table_info(opplastings_ko)") as Array<{name: string; notnull: number}>;
    const sjekklisteKol = tableInfo.find((k) => k.name === "sjekkliste_id");
    if (sjekklisteKol && sjekklisteKol.notnull === 1) {
      console.log("[MIG] Migrerer opplastings_ko: sjekkliste_id NOT NULL → nullable");
      db.execSync(`
        CREATE TABLE opplastings_ko_v2 (
          id TEXT PRIMARY KEY NOT NULL,
          sjekkliste_id TEXT,
          objekt_id TEXT NOT NULL,
          vedlegg_id TEXT NOT NULL,
          lokal_sti TEXT NOT NULL,
          filnavn TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          filstorrelse INTEGER,
          gps_lat REAL,
          gps_lng REAL,
          gps_aktivert INTEGER DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'venter',
          forsok INTEGER NOT NULL DEFAULT 0,
          server_url TEXT,
          feilmelding TEXT,
          opprettet INTEGER NOT NULL,
          oppgave_id TEXT
        );
        INSERT INTO opplastings_ko_v2 SELECT id, sjekkliste_id, objekt_id, vedlegg_id, lokal_sti, filnavn, mime_type, filstorrelse, gps_lat, gps_lng, gps_aktivert, status, forsok, server_url, feilmelding, opprettet, oppgave_id FROM opplastings_ko;
        DROP TABLE opplastings_ko;
        ALTER TABLE opplastings_ko_v2 RENAME TO opplastings_ko;
        CREATE INDEX IF NOT EXISTS idx_ko_status ON opplastings_ko(status);
      `);
      console.log("[MIG] Migrering fullført");
    }
  } catch (feil) {
    console.warn("[MIG] Migrering av opplastings_ko feilet:", feil);
  }

  // Resett krasj-tilstander: opplasting som ble avbrutt → prøv på nytt
  const resatt = db.runSync(
    `UPDATE opplastings_ko SET status = 'venter' WHERE status = 'laster_opp'`,
  );
  if (resatt.changes > 0) {
    console.log("[MIG] Resatt", resatt.changes, "krasj-tilstander");
  }

  // Slett køoppføringer som har nådd maks forsøk (permanent feilet)
  const slettet = db.runSync(
    `DELETE FROM opplastings_ko WHERE status = 'feilet' AND forsok >= 5`,
  );
  if (slettet.changes > 0) {
    console.log("[MIG] Slettet", slettet.changes, "permanent feilede oppføringer");
  }

  // Logg gjenværende køstatus
  const koStatus = db.getAllSync(`SELECT status, COUNT(*) as antall FROM opplastings_ko GROUP BY status`) as Array<{status: string; antall: number}>;
  if (koStatus.length > 0) {
    console.log("[MIG] Kø-status ved oppstart:", koStatus.map((r) => `${r.status}: ${r.antall}`).join(", "));
  } else {
    console.log("[MIG] Kø er tom ved oppstart");
  }

  // Timer-modul Runde 2 — offline-first dagsseddel + katalog-cache
  db.execSync(`
    CREATE TABLE IF NOT EXISTS dagsseddel_local (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      organization_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      aktivitet_id TEXT NOT NULL,
      avdeling_id TEXT,
      byggeplass_id TEXT,
      dato TEXT NOT NULL,
      start_at TEXT,
      end_at TEXT,
      pause_min INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      beskrivelse TEXT,
      leder_kommentar TEXT,
      attestert_ved TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending',
      feilmelding TEXT,
      sist_endret_lokalt INTEGER NOT NULL,
      sist_synkronisert INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_dagsseddel_local_user_dato
      ON dagsseddel_local(user_id, dato);
    CREATE INDEX IF NOT EXISTS idx_dagsseddel_local_sync_status
      ON dagsseddel_local(sync_status);
    CREATE INDEX IF NOT EXISTS idx_dagsseddel_local_project
      ON dagsseddel_local(project_id, dato);

    CREATE TABLE IF NOT EXISTS sheet_timer_local (
      id TEXT PRIMARY KEY NOT NULL,
      dagsseddel_id TEXT NOT NULL,
      lonnsart_id TEXT NOT NULL,
      external_cost_object_id TEXT,
      timer REAL NOT NULL,
      sist_endret_lokalt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sheet_timer_local_sheet
      ON sheet_timer_local(dagsseddel_id);

    CREATE TABLE IF NOT EXISTS sheet_tillegg_local (
      id TEXT PRIMARY KEY NOT NULL,
      dagsseddel_id TEXT NOT NULL,
      tillegg_id TEXT NOT NULL,
      antall REAL NOT NULL,
      kommentar TEXT,
      sist_endret_lokalt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sheet_tillegg_local_sheet
      ON sheet_tillegg_local(dagsseddel_id);

    CREATE TABLE IF NOT EXISTS lonnsart_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      type TEXT NOT NULL,
      kode TEXT,
      navn TEXT NOT NULL,
      pris_mot_kunde TEXT,
      internkostnad TEXT,
      sats TEXT,
      sats_enhet TEXT,
      rekkefolge INTEGER NOT NULL DEFAULT 0,
      aktiv INTEGER NOT NULL DEFAULT 1,
      seed_nivaa INTEGER,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lonnsart_local_org_aktiv
      ON lonnsart_local(organization_id, aktiv);

    CREATE TABLE IF NOT EXISTS aktivitet_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      kode TEXT,
      navn TEXT NOT NULL,
      aktiv INTEGER NOT NULL DEFAULT 1,
      seed_nivaa INTEGER,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_aktivitet_local_org_aktiv
      ON aktivitet_local(organization_id, aktiv);

    CREATE TABLE IF NOT EXISTS tillegg_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      kode TEXT,
      navn TEXT NOT NULL,
      type TEXT NOT NULL,
      pris_mot_kunde TEXT,
      internkostnad TEXT,
      rekkefolge INTEGER NOT NULL DEFAULT 0,
      aktiv INTEGER NOT NULL DEFAULT 1,
      seed_nivaa INTEGER,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tillegg_local_org_aktiv
      ON tillegg_local(organization_id, aktiv);

    CREATE TABLE IF NOT EXISTS external_cost_object_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      proadm_id TEXT NOT NULL,
      kort_navn TEXT NOT NULL,
      kilde TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aktiv',
      timerregistrering_apen INTEGER NOT NULL DEFAULT 1,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_eco_local_project
      ON external_cost_object_local(project_id, status);
  `);

  // Timer-modul Runde 2.5 / C9 — aktivitet per rad + sheet_machines
  // Idempotent ALTER: legg til aktivitet_id på sheet_timer_local hvis mangler.
  // Backfill: kopier fra parent dagsseddel_local.aktivitet_id.
  try {
    const tableInfo = db.getAllSync(
      "PRAGMA table_info(sheet_timer_local)",
    ) as Array<{ name: string }>;
    if (!tableInfo.find((k) => k.name === "aktivitet_id")) {
      console.log("[MIG] Legger til aktivitet_id på sheet_timer_local (C9)");
      db.execSync(`ALTER TABLE sheet_timer_local ADD COLUMN aktivitet_id TEXT`);
      db.execSync(`
        UPDATE sheet_timer_local
        SET aktivitet_id = (
          SELECT aktivitet_id FROM dagsseddel_local
          WHERE dagsseddel_local.id = sheet_timer_local.dagsseddel_id
        )
        WHERE aktivitet_id IS NULL
      `);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide sheet_timer_local med aktivitet_id:", e);
  }

  // Variant B (2026-06-05) — firma-default lønnsart. Idempotent ALTER: legg til
  // er_standardvalg på lonnsart_local hvis mangler. Backfill ikke nødvendig —
  // refreshKatalog full-overskriver lonnsart_local fra server ved neste pull.
  try {
    const lonnsartInfo = db.getAllSync(
      "PRAGMA table_info(lonnsart_local)",
    ) as Array<{ name: string }>;
    if (!lonnsartInfo.find((k) => k.name === "er_standardvalg")) {
      console.log("[MIG] Legger til er_standardvalg på lonnsart_local (Variant B)");
      db.execSync(
        `ALTER TABLE lonnsart_local ADD COLUMN er_standardvalg INTEGER NOT NULL DEFAULT 0`,
      );
    }
    // ③a (2026-07-05) — strukturert overtid-nivå. Nullable INTEGER; backfill
    // ikke nødvendig (refreshKatalog full-overskriver fra server ved pull).
    if (!lonnsartInfo.find((k) => k.name === "overtidsnivaa")) {
      console.log("[MIG] Legger til overtidsnivaa på lonnsart_local (③a)");
      db.execSync(
        `ALTER TABLE lonnsart_local ADD COLUMN overtidsnivaa INTEGER`,
      );
    }
    // ORDRE (33) c3, B10 — tak mot dagsnormen. Nullable INTEGER uten default:
    // NULL = tak (`harNormtak`) til refreshKatalog har skrevet serverens verdi.
    if (!lonnsartInfo.find((k) => k.name === "fravaer_normtak")) {
      console.log("[MIG] Legger til fravaer_normtak på lonnsart_local (B10)");
      db.execSync(`ALTER TABLE lonnsart_local ADD COLUMN fravaer_normtak INTEGER`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide lonnsart_local med er_standardvalg:", e);
  }

  // «Start dag / Slutt dag»-økt (2026-06-06) — lokal arbeidsøkt-logg som
  // genererer dagsseddel-forslag. KUN lokal, synkes aldri.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS arbeidsdag_local (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      dato TEXT NOT NULL,
      start_at TEXT NOT NULL,
      start_lat REAL,
      start_lng REAL,
      end_at TEXT,
      end_lat REAL,
      end_lng REAL,
      status TEXT NOT NULL DEFAULT 'paagaar',
      generert_dagsseddel_id TEXT,
      sist_endret_lokalt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_arbeidsdag_local_user_status
      ON arbeidsdag_local(user_id, status);
  `);

  // Fase 1 (2026-06-08): GPS-identifisert oppmøtested på arbeidsdag (dokumentasjon,
  // aldri lønnsgrunnlag). Idempotent ALTER — eksisterende rader får NULL.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(arbeidsdag_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "oppmotested_id")) {
      console.log("[MIG] Legger til oppmotested_id/navn på arbeidsdag_local (Fase 1)");
      db.execSync(`ALTER TABLE arbeidsdag_local ADD COLUMN oppmotested_id TEXT`);
      db.execSync(`ALTER TABLE arbeidsdag_local ADD COLUMN oppmotested_navn TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide arbeidsdag_local med oppmøtested:", e);
  }

  // Ny tabell: sheet_machine_local (maskinbruk per dagsseddel)
  // vehicleId er svak FK til db-maskin Equipment (ingen lokal cache i C9
  // — Maskin-modul på mobil utsatt til Runde 2.6).
  db.execSync(`
    CREATE TABLE IF NOT EXISTS sheet_machine_local (
      id TEXT PRIMARY KEY NOT NULL,
      dagsseddel_id TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      timer REAL NOT NULL,
      mengde REAL,
      enhet TEXT,
      sist_endret_lokalt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sheet_machine_local_sheet
      ON sheet_machine_local(dagsseddel_id);
  `);

  // Runde 2.6 — equipment_local cache for sheet_machine-velger på mobil.
  // Speiler trpc.maskin.equipment.list-resultatet med minimum felter for UI.
  // Refresh ved login + nett-gjenkomst via maskinKatalog.refreshMaskinKatalog.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS equipment_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      kategori TEXT NOT NULL,
      type TEXT,
      merke TEXT,
      modell TEXT,
      intern_navn TEXT,
      intern_nummer TEXT,
      registreringsnummer TEXT,
      status TEXT NOT NULL DEFAULT 'tilgjengelig',
      utleie_enhet TEXT,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_equipment_local_org
      ON equipment_local(organization_id);
  `);

  // R4 (2026-06-11) — byggeplass_local + reisetid_matrise_local for
  // reisetid-oppslag (kontor→primær-byggeplass → kjøretid). Refresh via
  // byggeplassKatalog + reisetidMatriseKatalog.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS byggeplass_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      number INTEGER,
      status TEXT,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_byggeplass_local_prosjekt
      ON byggeplass_local(project_id);

    CREATE TABLE IF NOT EXISTS reisetid_matrise_local (
      organization_id TEXT NOT NULL,
      oppmotested_id TEXT NOT NULL,
      byggeplass_id TEXT NOT NULL,
      kjoretid_min INTEGER NOT NULL,
      sist_oppdatert INTEGER NOT NULL,
      PRIMARY KEY (oppmotested_id, byggeplass_id)
    );

    CREATE INDEX IF NOT EXISTS idx_reisetid_matrise_local_org
      ON reisetid_matrise_local(organization_id);
  `);

  // Reise-terskel-km (2026-09-08) — avstand (meter) på matrise-cachen for km-
  // klassifisering. Idempotent ALTER (tabellen kan finnes fra R4 uten kolonnen).
  // Nullable: null = ukjent (synket før kolonnen); -1 = uoppnåelig.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(reisetid_matrise_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "avstand_m")) {
      console.log("[MIG] Legger til avstand_m på reisetid_matrise_local (km-terskel)");
      db.execSync(
        `ALTER TABLE reisetid_matrise_local ADD COLUMN avstand_m INTEGER`,
      );
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide reisetid_matrise_local med avstand_m:", e);
  }

  // L1 (2026-06-20): GPS-identifikasjon av byggeplass ved «Start dag».
  // Idempotent ALTER — byggeplass_local får navn + geofence (lat/lng/radius_m),
  // arbeidsdag_local får byggeplass_id/navn (speil av oppmøtested). Alle nullable.
  try {
    const bk = db.getAllSync(
      "PRAGMA table_info(byggeplass_local)",
    ) as Array<{ name: string }>;
    if (!bk.find((k) => k.name === "navn")) {
      console.log("[MIG] Legger til navn/lat/lng/radius_m på byggeplass_local (L1)");
      db.execSync(`ALTER TABLE byggeplass_local ADD COLUMN navn TEXT`);
      db.execSync(`ALTER TABLE byggeplass_local ADD COLUMN lat REAL`);
      db.execSync(`ALTER TABLE byggeplass_local ADD COLUMN lng REAL`);
      db.execSync(`ALTER TABLE byggeplass_local ADD COLUMN radius_m INTEGER`);
    }
    const ad = db.getAllSync(
      "PRAGMA table_info(arbeidsdag_local)",
    ) as Array<{ name: string }>;
    if (!ad.find((k) => k.name === "byggeplass_id")) {
      console.log("[MIG] Legger til byggeplass_id/navn på arbeidsdag_local (L1)");
      db.execSync(`ALTER TABLE arbeidsdag_local ADD COLUMN byggeplass_id TEXT`);
      db.execSync(`ALTER TABLE arbeidsdag_local ADD COLUMN byggeplass_navn TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide byggeplass/arbeidsdag med byggeplass-geofence (L1):", e);
  }

  // T7-3b1 (2026-05-14) — per-rad project_id på alle tre rad-tabeller.
  // Server-skjemaet flyttet projectId til rad-nivå 2026-05-11 (T.1/PR 1B);
  // mobil-sync sendte fortsatt sedel-nivå med kompat-shim på server.
  // Denne migrasjonen + tilhørende sync-endring fjerner shimmen fra klient-
  // siden. Nullable i Steg 1 (to-stegs-policy); NOT NULL kommer i T7-4+.
  for (const tabell of [
    "sheet_timer_local",
    "sheet_tillegg_local",
    "sheet_machine_local",
  ]) {
    try {
      const kolonner = db.getAllSync(
        `PRAGMA table_info(${tabell})`,
      ) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === "project_id")) {
        console.log(`[MIG] Legger til project_id på ${tabell} (T7-3b1)`);
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN project_id TEXT`);
        db.execSync(`
          UPDATE ${tabell}
          SET project_id = (
            SELECT project_id FROM dagsseddel_local
            WHERE dagsseddel_local.id = ${tabell}.dagsseddel_id
          )
          WHERE project_id IS NULL
        `);
      }
    } catch (e) {
      console.warn(`[MIG] Kunne ikke utvide ${tabell} med project_id:`, e);
    }
  }
  db.execSync(`
    CREATE INDEX IF NOT EXISTS idx_sheet_timer_local_project
      ON sheet_timer_local(project_id);
    CREATE INDEX IF NOT EXISTS idx_sheet_tillegg_local_project
      ON sheet_tillegg_local(project_id);
    CREATE INDEX IF NOT EXISTS idx_sheet_machine_local_project
      ON sheet_machine_local(project_id);
  `);

  // T7-3b1 — offline-cache av brukerens prosjekter for rad-velger.
  // Refresh ved login + nett-gjenkomst via prosjektKatalog.refreshProsjektKatalog.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS prosjekt_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      name TEXT NOT NULL,
      project_number TEXT,
      lat REAL,
      lng REAL,
      aktiv INTEGER NOT NULL DEFAULT 1,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_prosjekt_local_org_aktiv
      ON prosjekt_local(organization_id, aktiv);
  `);

  // Fase 1 (2026-06-08) — oppmotested_local: offline-cache av firmaets
  // oppmøtesteder (kontorer) for GPS-identifikasjon ved «Start dag». KUN lokal,
  // synkes aldri opp. Refresh via oppmotestedKatalog.refreshOppmotestedKatalog
  // (login + nett-gjenkomst), speiler prosjekt_local.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS oppmotested_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      navn TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      radius_m INTEGER NOT NULL DEFAULT 150,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_oppmotested_local_org
      ON oppmotested_local(organization_id);
  `);

  // T4-d (2026-05-16) — per-rad fra/til-tid på sheet_timer_local +
  // sheet_machine_local. Nullable, ingen backfill — UI (T4-e) skriver verdier
  // når bruker setter dem. Server-skjemaet har feltene fra T.1 (2026-05-11).
  for (const tabell of ["sheet_timer_local", "sheet_machine_local"]) {
    try {
      const kolonner = db.getAllSync(
        `PRAGMA table_info(${tabell})`,
      ) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === "fra_tid")) {
        console.log(`[MIG] Legger til fra_tid/til_tid på ${tabell} (T4-d)`);
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN fra_tid TEXT`);
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN til_tid TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] Kunne ikke utvide ${tabell} med fra_tid/til_tid:`, e);
    }
  }

  // T7-4a (2026-05-16) — external_cost_object_id på sheet_machine_local.
  // Speil av server-skjema (T7-4a migrasjon). Maskin følger samme prosjekt+ECO-
  // gruppe som arbeidstimer per T.7 (låst 2026-05-16). Nullable, ingen backfill
  // — eksisterende maskin-rader regnes som «hovedprosjekt» (NULL ECO).
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(sheet_machine_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "external_cost_object_id")) {
      console.log(
        "[MIG] Legger til external_cost_object_id på sheet_machine_local (T7-4a)",
      );
      db.execSync(
        "ALTER TABLE sheet_machine_local ADD COLUMN external_cost_object_id TEXT",
      );
      db.execSync(
        "CREATE INDEX IF NOT EXISTS idx_sheet_machine_local_eco ON sheet_machine_local(external_cost_object_id)",
      );
    }
  } catch (e) {
    console.warn(
      "[MIG] Kunne ikke utvide sheet_machine_local med external_cost_object_id:",
      e,
    );
  }

  // Del B pkt 1 (device-funn 2026-08-08) — sheet_timer_id på sheet_machine_local.
  // Speil av server sheet_machines.sheet_timer_id. Svak FK → sheet_timer_local.id.
  // NULLABLE, INGEN backfill: en bruker som oppgraderer appen får kolonnen lagt
  // til på den eksisterende tabellen (ALTER, ingen tabell-rebuild), og alle
  // eksisterende maskin-rader beholder NULL — de ble ført før koblingen fantes og
  // kan ikke utledes i ettertid. Uten denne migreringen ville en INSERT med
  // sheet_timer_id feilet på en gammel tabell; her legges kolonnen til trygt før
  // første skriving. Idempotent (PRAGMA-sjekk før ALTER).
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(sheet_machine_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "sheet_timer_id")) {
      console.log(
        "[MIG] Legger til sheet_timer_id på sheet_machine_local (Del B pkt 1)",
      );
      db.execSync(
        "ALTER TABLE sheet_machine_local ADD COLUMN sheet_timer_id TEXT",
      );
      db.execSync(
        "CREATE INDEX IF NOT EXISTS idx_sheet_machine_local_timer ON sheet_machine_local(sheet_timer_id)",
      );
    }
  } catch (e) {
    console.warn(
      "[MIG] Kunne ikke utvide sheet_machine_local med sheet_timer_id:",
      e,
    );
  }

  // T4-d — kalender-cache. Speiler ArbeidstidsKalender (T9a) for periode
  // currentYear ± 1. Brukes av hentEffektivArbeidstidLokal til offline-
  // beregning av start/slutt/pause for en dato. Soft-deleted rader skrives
  // også (filtreres i hentLokalt) per locked design 2026-05-16.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS arbeidstidskalender_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      aar INTEGER NOT NULL,
      dato TEXT NOT NULL,
      type TEXT NOT NULL,
      navn TEXT NOT NULL,
      timer_overstyr REAL,
      standard_start_tid TEXT,
      standard_slutt_tid TEXT,
      pause_min INTEGER,
      aktiv INTEGER NOT NULL DEFAULT 1,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_arbeidstidskalender_local_org_aar
      ON arbeidstidskalender_local(organization_id, aar);
    CREATE INDEX IF NOT EXISTS idx_arbeidstidskalender_local_org_type_aar
      ON arbeidstidskalender_local(organization_id, type, aar);
    CREATE INDEX IF NOT EXISTS idx_arbeidstidskalender_local_org_dato
      ON arbeidstidskalender_local(organization_id, dato);
  `);

  // T4-d — OrganizationSetting-cache. Én rad per firma (organization_id PK).
  // Brukes som fallback for firma-default start/slutt/pause i
  // hentEffektivArbeidstidLokal når kalenderen ikke har overstyringer.
  // Refresh via organizationSettingKatalog.refreshOrganizationSettingKatalog.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS organization_setting_local (
      organization_id TEXT PRIMARY KEY NOT NULL,
      standard_start_tid TEXT NOT NULL DEFAULT '07:00',
      standard_slutt_tid TEXT NOT NULL DEFAULT '15:00',
      standard_pause_min INTEGER NOT NULL DEFAULT 30,
      tillatt_rediger_ved_attestering INTEGER NOT NULL DEFAULT 0,
      sist_oppdatert INTEGER NOT NULL
    );
  `);

  // B6 v3 (L1-B) — cachet SVAR fra serverens norm-utledning, pr. (firma, dato).
  // Telefonen leser normen herfra (regner den aldri). Lokal, synkes aldri opp.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS arbeidstid_svar_local (
      org_id TEXT NOT NULL,
      dato TEXT NOT NULL,
      dagsnorm REAL NOT NULL,
      start_tid TEXT NOT NULL,
      slutt_tid TEXT NOT NULL,
      pause_min INTEGER NOT NULL,
      norm_kilde TEXT NOT NULL,
      pause_etter_timer REAL NOT NULL,
      pause_referanse TEXT NOT NULL,
      hentet_at INTEGER NOT NULL,
      PRIMARY KEY (org_id, dato)
    );
  `);

  // T.5 (2026-05-16) — tidsrunding for picker-input. null = ingen avrunding.
  // Idempotent ALTER for klienter som allerede har T4-d-tabellen uten kolonnen.
  try {
    const kolonner = db.getAllSync(
      `PRAGMA table_info(organization_setting_local)`,
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "tidsrunding_minutter")) {
      console.log("[MIG] Legger til tidsrunding_minutter på organization_setting_local (T.5)");
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN tidsrunding_minutter INTEGER`,
      );
    }
    // 2026-05-28 — firma-default for pause-start (HH:MM, nullable). DEPRECATED
    // 2026-07-08 (erstattet av standard_pause_etter_timer) — beholdes til data migrert.
    if (!kolonner.find((k) => k.name === "standard_pause_fra")) {
      console.log(
        "[MIG] Legger til standard_pause_fra på organization_setting_local",
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN standard_pause_fra TEXT`,
      );
    }
    // 2026-07-08 — pausevindu = skiftstart + standard_pause_etter_timer (t). Default 4,0.
    if (!kolonner.find((k) => k.name === "standard_pause_etter_timer")) {
      console.log(
        "[MIG] Legger til standard_pause_etter_timer på organization_setting_local",
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN standard_pause_etter_timer REAL NOT NULL DEFAULT 4.0`,
      );
    }
    // Fase 3 (§ B) — reise-regelsett-felt for offline reise-forslag i «Slutt dag».
    if (!kolonner.find((k) => k.name === "reise_terskel_min")) {
      console.log(
        "[MIG] Legger til reise-regelsett-kolonner på organization_setting_local (Fase 3)",
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN reise_terskel_min INTEGER NOT NULL DEFAULT 30`,
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN reise_under_terskel_type TEXT NOT NULL DEFAULT 'arbeidstid'`,
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN reise_over_terskel_type TEXT NOT NULL DEFAULT 'reisetid'`,
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN reisetid_teller_overtid INTEGER NOT NULL DEFAULT 0`,
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN reise_lonnsart_id TEXT`,
      );
    }
    // Reise-terskel-km (2026-09-08) — enhet + km-terskel (meter). SEPARAT
    // idempotent sjekk (ikke inni reise_terskel_min-blokken over): firmaer som
    // alt har Fase 3-kolonnene ville ellers aldri fått disse. Default "minutter"
    // bevarer eksisterende klassifisering.
    if (!kolonner.find((k) => k.name === "reise_terskel_enhet")) {
      console.log(
        "[MIG] Legger til reise-terskel-enhet + km på organization_setting_local",
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN reise_terskel_enhet TEXT NOT NULL DEFAULT 'minutter'`,
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN reise_terskel_m INTEGER`,
      );
    }
    // Prosjektkort L2 (2026-11-05) — firmaets timeføringsmodus, cachet så
    // samlesiden velges offline. Default 'dagskort' = uendret visning til
    // første vellykkede henting.
    if (!kolonner.find((k) => k.name === "timer_registreringsmodus")) {
      console.log(
        "[MIG] Legger til timer_registreringsmodus på organization_setting_local",
      );
      db.execSync(
        `ALTER TABLE organization_setting_local ADD COLUMN timer_registreringsmodus TEXT NOT NULL DEFAULT 'dagskort'`,
      );
    }
  } catch (e) {
    console.warn(
      "[MIG] Kunne ikke utvide organization_setting_local:",
      e,
    );
  }

  // T.12 (2026-06-20) — beskrivelse (fritekst per rad) på sheet_timer_local.
  // Nullable, ingen backfill. Idempotent ALTER. Speil av server-skjema
  // (SheetTimer.beskrivelse).
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(sheet_timer_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "beskrivelse")) {
      console.log("[MIG] Legger til beskrivelse på sheet_timer_local (T.12)");
      db.execSync(`ALTER TABLE sheet_timer_local ADD COLUMN beskrivelse TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide sheet_timer_local med beskrivelse:", e);
  }

  // Slice 3 (2026-06-20) — auto_generert på dagsseddel_local. Nullable, KUN
  // lokal (synces aldri). Markerer auto-genererte drafts fra «Slutt dag» så
  // auto-fyll-banneret kan gates. Idempotent ALTER.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(dagsseddel_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "auto_generert")) {
      console.log("[MIG] Legger til auto_generert på dagsseddel_local (Slice 3)");
      db.execSync(`ALTER TABLE dagsseddel_local ADD COLUMN auto_generert INTEGER`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide dagsseddel_local med auto_generert:", e);
  }

  // Slice 4a (2026-06-20) — delt_ved_midnatt på dagsseddel_local. Nullable, KUN
  // lokal (synces aldri). Markerer sedler som er segmenter av et midnatt-splittet
  // skift, for «delt ved midnatt»-merking. Idempotent ALTER.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(dagsseddel_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "delt_ved_midnatt")) {
      console.log("[MIG] Legger til delt_ved_midnatt på dagsseddel_local (Slice 4a)");
      db.execSync(`ALTER TABLE dagsseddel_local ADD COLUMN delt_ved_midnatt INTEGER`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide dagsseddel_local med delt_ved_midnatt:", e);
  }

  // Slice 4b-2 (2026-06-21) — slutt_tid_kilde på dagsseddel_local. NOT NULL
  // DEFAULT 'bruker' (speiler server). Markerer system-bestemt slutt-tid for
  // kontroll-badge i attestering. Idempotent ALTER.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(dagsseddel_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "slutt_tid_kilde")) {
      console.log("[MIG] Legger til slutt_tid_kilde på dagsseddel_local (Slice 4b-2)");
      db.execSync(
        `ALTER TABLE dagsseddel_local ADD COLUMN slutt_tid_kilde TEXT NOT NULL DEFAULT 'bruker'`,
      );
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide dagsseddel_local med slutt_tid_kilde:", e);
  }

  // Funn #2 (2026-06-21) — kvittering-vedlegg på tillegg-rad. Ny lokal tabell
  // sheet_tillegg_vedlegg_local (idempotent CREATE) + opplastings_ko utvidet med
  // sheet_tillegg_id (idempotent ALTER, additivt — eksisterende køoppføringer
  // urørt). Speil av server SheetTilleggVedlegg + sheet_tillegg_id på kø-raden.
  try {
    db.execSync(`
      CREATE TABLE IF NOT EXISTS sheet_tillegg_vedlegg_local (
        id TEXT PRIMARY KEY NOT NULL,
        sheet_tillegg_id TEXT NOT NULL,
        lokal_sti TEXT,
        server_url TEXT,
        filnavn TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        filstorrelse INTEGER,
        sist_endret_lokalt INTEGER NOT NULL
      )
    `);
    db.execSync(`
      CREATE INDEX IF NOT EXISTS idx_sheet_tillegg_vedlegg_rad
        ON sheet_tillegg_vedlegg_local(sheet_tillegg_id)
    `);
  } catch (e) {
    console.warn("[MIG] Kunne ikke opprette sheet_tillegg_vedlegg_local:", e);
  }
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(opplastings_ko)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "sheet_tillegg_id")) {
      console.log("[MIG] Legger til sheet_tillegg_id på opplastings_ko (Funn #2)");
      db.execSync(`ALTER TABLE opplastings_ko ADD COLUMN sheet_tillegg_id TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide opplastings_ko med sheet_tillegg_id:", e);
  }

  // S-A (2026-07-13) — tombstones for lokalt slettede dagsseddel-rader.
  // Bærer slette-intensjon frem til server bekrefter synken (push→deleteMany,
  // pull-race-guard, rydding ved "ok"). rad_id er PK (globalt unik uuid).
  // KUN lokal — synkes aldri opp som egen tabell; brukes til å bygge
  // slettedeIder-feltet i syncBatch-pushen.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS slettede_rader_local (
      rad_id TEXT PRIMARY KEY NOT NULL,
      dagsseddel_id TEXT NOT NULL,
      rad_type TEXT NOT NULL,
      slettet_ved INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_slettede_rader_local_sheet
      ON slettede_rader_local(dagsseddel_id);
  `);

  // F3 (2026-07-14) — per-rad byggeplass på sheet_timer_local. Nullable, ingen
  // backfill (null = arv fra sedel-nivå; server propagerer sedel-verdien).
  // Idempotent ALTER. Speil av server sheet_timer.byggeplass_id (T.2).
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(sheet_timer_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "byggeplass_id")) {
      console.log("[MIG] Legger til byggeplass_id på sheet_timer_local (F3)");
      db.execSync(`ALTER TABLE sheet_timer_local ADD COLUMN byggeplass_id TEXT`);
    }
  } catch (e) {
    console.warn(
      "[MIG] Kunne ikke utvide sheet_timer_local med byggeplass_id:",
      e,
    );
  }

  // F5 (2026-07-14) — matpause-bærer på sheet_timer_local. Additiv NOT NULL
  // DEFAULT 0 (eksisterende rader → 0 = ingen pause på raden; sedelens pauseMin
  // bæres da av carve-baket total inntil brukeren markerer en bærer). Idempotent
  // ALTER. Speil av server sheet_timer.pause_min (F5). Ingen data-backfill —
  // dagsseddel_local.pauseMin er allerede kilden for maskin-kapasitetsregelen.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(sheet_timer_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "pause_min")) {
      console.log("[MIG] Legger til pause_min på sheet_timer_local (F5)");
      db.execSync(
        `ALTER TABLE sheet_timer_local ADD COLUMN pause_min INTEGER NOT NULL DEFAULT 0`,
      );
    }
  } catch (e) {
    console.warn(
      "[MIG] Kunne ikke utvide sheet_timer_local med pause_min:",
      e,
    );
  }

  // U4 (2026-08-11) — utlegg på mobil. Speiler tillegg-tabellene:
  //  - sheet_utlegg_local: utleggs-/fakturert-rader (bærer ordningVedFoering-
  //    stempel + foertVed = føringstidspunkt).
  //  - sheet_utlegg_vedlegg_local: kvittering (speil av tillegg-vedlegg).
  //  - expense_category_local + prosjekt_ordning_overstyring_local: offline-
  //    cache for on-device ordnings-utledning (utledOrdning).
  //  - opplastings_ko utvides med sheet_utlegg_id (idempotent ALTER).
  // Alt idempotent (CREATE IF NOT EXISTS / ALTER-vakt).
  try {
    db.execSync(`
      CREATE TABLE IF NOT EXISTS sheet_utlegg_local (
        id TEXT PRIMARY KEY NOT NULL,
        dagsseddel_id TEXT NOT NULL,
        project_id TEXT,
        expense_category_id TEXT NOT NULL,
        belop REAL,
        kommentar TEXT,
        ordning_ved_foering TEXT NOT NULL,
        foert_ved INTEGER NOT NULL,
        sist_endret_lokalt INTEGER NOT NULL
      )
    `);
    db.execSync(`
      CREATE INDEX IF NOT EXISTS idx_sheet_utlegg_local_sheet
        ON sheet_utlegg_local(dagsseddel_id)
    `);
    db.execSync(`
      CREATE TABLE IF NOT EXISTS sheet_utlegg_vedlegg_local (
        id TEXT PRIMARY KEY NOT NULL,
        sheet_utlegg_id TEXT NOT NULL,
        lokal_sti TEXT,
        server_url TEXT,
        filnavn TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        filstorrelse INTEGER,
        sist_endret_lokalt INTEGER NOT NULL
      )
    `);
    db.execSync(`
      CREATE INDEX IF NOT EXISTS idx_sheet_utlegg_vedlegg_rad
        ON sheet_utlegg_vedlegg_local(sheet_utlegg_id)
    `);
    db.execSync(`
      CREATE TABLE IF NOT EXISTS expense_category_local (
        id TEXT PRIMARY KEY NOT NULL,
        organization_id TEXT NOT NULL,
        navn TEXT NOT NULL,
        ordning TEXT NOT NULL,
        aktiv INTEGER NOT NULL DEFAULT 1,
        sist_oppdatert INTEGER NOT NULL
      )
    `);
    db.execSync(`
      CREATE INDEX IF NOT EXISTS idx_expense_category_local_org
        ON expense_category_local(organization_id, aktiv)
    `);
    db.execSync(`
      CREATE TABLE IF NOT EXISTS prosjekt_ordning_overstyring_local (
        prosjekt_id TEXT NOT NULL,
        expense_category_id TEXT NOT NULL,
        ordning TEXT NOT NULL,
        sist_oppdatert INTEGER NOT NULL,
        PRIMARY KEY (prosjekt_id, expense_category_id)
      )
    `);
  } catch (e) {
    console.warn("[MIG] Kunne ikke opprette U4 utlegg-tabeller:", e);
  }
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(opplastings_ko)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "sheet_utlegg_id")) {
      console.log("[MIG] Legger til sheet_utlegg_id på opplastings_ko (U4)");
      db.execSync(`ALTER TABLE opplastings_ko ADD COLUMN sheet_utlegg_id TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide opplastings_ko med sheet_utlegg_id:", e);
  }

  // Offline-sjekklister fase 1 (2026-09-11) — sjekkliste_local: offline-katalog
  // for sjekklistelista. Read-only mirror, full-overskrives per prosjekt via
  // sjekklisteKatalog.refreshSjekklisteKatalog. KUN lokal, synkes aldri opp.
  // Idempotent CREATE IF NOT EXISTS. Bærer kun det lista viser/filtrerer på.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS sjekkliste_local (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      number INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      subject TEXT,
      due_date TEXT,
      byggeplass_id TEXT,
      byggeplass_navn TEXT,
      template_name TEXT,
      template_prefix TEXT,
      utforer_faggruppe_navn TEXT,
      drawing_navn TEXT,
      dokumentflyt_navn TEXT,
      recipient_user_navn TEXT,
      recipient_group_navn TEXT,
      bestiller_navn TEXT,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sjekkliste_local_project
      ON sjekkliste_local(project_id);
  `);

  // TILLEGG-2 (2026-09-11) — reise_grensepunkt_local: offline-cache av firmaets
  // reise-grensepunkter (grenseM → lonnsartId, oppslag «største grenseM <=
  // avstandM»). Komposit-PK (organization_id, grense_m) speiler serverens
  // UNIQUE(organizationId, grenseM) → overlapp strukturelt umulig.
  // 🔴 STÅR TOM OG UBRUKT etter denne runden MED VILJE — refresh-tjeneste +
  // lesere bygges av feat/reise-avstandsband-oppfølgeren (redesign). Ikke rydd
  // bort som ubrukt (jf. group_faggrupper: tom i 22 prosjekter et halvt år).
  db.execSync(`
    CREATE TABLE IF NOT EXISTS reise_grensepunkt_local (
      organization_id TEXT NOT NULL,
      grense_m INTEGER NOT NULL,
      lonnsart_id TEXT,
      sist_oppdatert INTEGER NOT NULL,
      PRIMARY KEY (organization_id, grense_m)
    );

    CREATE INDEX IF NOT EXISTS idx_reise_grensepunkt_local_org
      ON reise_grensepunkt_local(organization_id);
  `);

  // Offline-liste fase 1 for oppgaver/HMS (2026-10-03) — oppgave_local + hms_local:
  // offline-kataloger for oppgavelista og HMS-lista, etter mønster fra sjekkliste_local.
  // Read-only mirrors, full-overskrives per prosjekt via oppgaveKatalog/hmsKatalog.
  // Bærer KUN visningsfelt — ALDRI `data`/signerte vedleggs-URL-er. byggeplass_id er
  // den UTLEDETE effektive byggeplassen (drawing.byggeplass.id for Task, byggeplassId
  // for Checklist); null = gjelder hele prosjektet. KUN lokal, synkes aldri opp.
  // Idempotent CREATE IF NOT EXISTS.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS oppgave_local (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      number INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      due_date TEXT,
      byggeplass_id TEXT,
      template_name TEXT,
      template_prefix TEXT,
      template_subdomain TEXT,
      utforer_faggruppe_navn TEXT,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_oppgave_local_project
      ON oppgave_local(project_id, user_id);

    CREATE TABLE IF NOT EXISTS hms_local (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      kategori TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      number INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      byggeplass_id TEXT,
      template_name TEXT,
      template_prefix TEXT,
      bestiller_faggruppe_navn TEXT,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_hms_local_project
      ON hms_local(project_id, user_id, kategori);
  `);

  // LAG 2 (L2-B, 2026-10-03) — reise-sporet på sheet_timer_local: feltene som
  // følger en reise-rad fra telefon til server (K5). Alle nullable/additive,
  // idempotent ALTER etter PRAGMA table_info-mønsteret. Ingen backfill: eldre
  // lokale rader står null (ærlig — som geofenceKilde='ukjent' i lag 1); server
  // backfiller sine egne rader i db-timer-migreringen.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(sheet_timer_local)",
    ) as Array<{ name: string }>;
    const leggTil: Array<[string, string]> = [
      ["er_reise", "INTEGER"],
      ["reise_retning", "TEXT"],
      ["reise_oppmotested_id", "TEXT"],
      ["reise_kjoretid_min", "INTEGER"],
      ["reise_avstand_m", "INTEGER"],
      ["reise_kilde", "TEXT"],
      ["reise_regel", "TEXT"],
      ["tid_kilde", "TEXT"],
      // Reise under terskel (Kenneth 2026-12-08): arbeidstid-reise merket «Reise».
      ["arbeid_reise_retning", "TEXT"],
    ];
    for (const [navn, type] of leggTil) {
      if (!kolonner.find((k) => k.name === navn)) {
        console.log(`[MIG] Legger til ${navn} på sheet_timer_local (L2-B)`);
        db.execSync(`ALTER TABLE sheet_timer_local ADD COLUMN ${navn} ${type}`);
      }
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide sheet_timer_local med reise-spor:", e);
  }

  // LAG 2 (L2-B, 2026-10-03) — norm_status + norm_snapshot på dagsseddel_local
  // (B5): lønnsnormens kilde + snapshot følger sedelen fra svar-cachen til
  // attestanten. Nullable/additive, idempotent ALTER.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(dagsseddel_local)",
    ) as Array<{ name: string }>;
    for (const navn of ["norm_status", "norm_snapshot"]) {
      if (!kolonner.find((k) => k.name === navn)) {
        console.log(`[MIG] Legger til ${navn} på dagsseddel_local (L2-B)`);
        db.execSync(`ALTER TABLE dagsseddel_local ADD COLUMN ${navn} TEXT`);
      }
    }
  } catch (e) {
    console.warn("[MIG] Kunne ikke utvide dagsseddel_local med norm-spor:", e);
  }

  // Offline-LESING fase 2 (2026-10-03) — dokument_speil: speil av HELE dokumentet
  // (hentMedId-JSON) pr. (dokumentType, id, userId) for lesing uten nett i tvungen
  // lesemodus. Komposit-PK = DB-garanti mot duplikat/klobbing på tvers av brukere
  // og dokumenttyper. Signerte vedleggs-URL-er strippes før lagring (tjenestelaget).
  // KUN lokal, synkes aldri opp. Idempotent CREATE IF NOT EXISTS.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS dokument_speil (
      id TEXT NOT NULL,
      dokument_type TEXT NOT NULL,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      json TEXT NOT NULL,
      hentet_at INTEGER NOT NULL,
      PRIMARY KEY (dokument_type, id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_dokument_speil_scope
      ON dokument_speil(project_id, user_id);
  `);

  // Lekkasjefiks (2026-10-03): sjekkliste_local manglet user_id (BACKLOG «SJEKKLISTE-
  // SPEILET LEKKER VED BRUKERBYTTE»). ALTER ADD COLUMN (nullable — eksisterende rader
  // kan ikke etterfylles med riktig eier). Lesefilteret (sjekklisteKatalog) krever
  // user_id-match, så NULL-rader (ukjent eier) er usynlige for alle til neste
  // per-prosjekt-refresh overskriver dem med riktig userId. Idempotent via PRAGMA.
  try {
    const kolonner = db.getAllSync("PRAGMA table_info(sjekkliste_local)") as Array<{
      name: string;
    }>;
    if (!kolonner.find((k) => k.name === "user_id")) {
      console.log("[MIG] Legger til user_id på sjekkliste_local (offline-lesing fase 2 lekkasjefiks)");
      db.execSync(`ALTER TABLE sjekkliste_local ADD COLUMN user_id TEXT`);
      db.execSync(
        `CREATE INDEX IF NOT EXISTS idx_sjekkliste_local_bruker ON sjekkliste_local(project_id, user_id)`,
      );
    }
  } catch (e) {
    console.warn("[MIG] user_id på sjekkliste_local feilet", e);
  }

  // V19-B (B-1b, 2026-10-05) — konflikt_aarsak på dagsseddel_local: serverens
  // `aarsak` lagres lokalt ved conflict ("overlapp"/"laast"/"nyere"/"dato_kollisjon")
  // og leses KUN av pull-vakten (V19.7b/B-3b) for å slippe en overlapp-konflikt når
  // valget er tatt på PC. Tilstand med én leser — ingen identitetskolonne, ingen
  // backfill (eksisterende conflict-sedler er server-wins "laast"-oppførsel, og null
  // leses konservativt som ikke-overlapp). NULLABLE. Idempotent via PRAGMA.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(dagsseddel_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "konflikt_aarsak")) {
      console.log("[MIG] Legger til konflikt_aarsak på dagsseddel_local (V19-B)");
      db.execSync(`ALTER TABLE dagsseddel_local ADD COLUMN konflikt_aarsak TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] konflikt_aarsak på dagsseddel_local feilet", e);
  }

  // V19.9-B (B'-1, 2026-10-06) — server_versjon på sheet_timer_local og
  // slettede_rader_local: radversjonen (`SheetTimer.updatedAt`, ISO-ms) telefonen
  // fikk ved pull/push-`ok`, sendt tilbake i syncBatch → versjonssjekk pr. rad.
  // NULLABLE, ingen backfill — stille tomhet er trygg ved konstruksjon (Kenneths
  // krav 6): første pull etter oppdateringen fyller alle synkede rader; pending
  // offline-rader beholder NULL til sin push → serveren bruker innholdsregelen
  // (aldri stille overskriving). Idempotent via PRAGMA.
  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(sheet_timer_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "server_versjon")) {
      console.log("[MIG] Legger til server_versjon på sheet_timer_local (V19.9-B)");
      db.execSync(`ALTER TABLE sheet_timer_local ADD COLUMN server_versjon TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] server_versjon på sheet_timer_local feilet", e);
  }

  try {
    const kolonner = db.getAllSync(
      "PRAGMA table_info(slettede_rader_local)",
    ) as Array<{ name: string }>;
    if (!kolonner.find((k) => k.name === "server_versjon")) {
      console.log("[MIG] Legger til server_versjon på slettede_rader_local (V19.9-B)");
      db.execSync(`ALTER TABLE slettede_rader_local ADD COLUMN server_versjon TEXT`);
    }
  } catch (e) {
    console.warn("[MIG] server_versjon på slettede_rader_local feilet", e);
  }

  // RETUR 2 (2026-10-14) — offline-navigasjon for tegninger. tegning_local: katalog
  // for tegningslista; byggeplass_nav_local: prosjekt-scopet byggeplass-liste for
  // velgeren (byggeplass_local er firma-scopet → tom for standalone). Begge er
  // read-only mirrors, full-overskrives per prosjekt, bærer userId-synlighetsvakt og
  // tømmes ved utlogging. Viewer-metadata (hentMedId + markører) bor i dokument_speil
  // med dokument_type="tegning". Idempotent CREATE IF NOT EXISTS — additiv, OTA-trygg
  // (eksisterende installasjoner får tabellene uten reinstall og uten tap av utkast/kø).
  db.execSync(`
    CREATE TABLE IF NOT EXISTS tegning_local (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      byggeplass_id TEXT,
      name TEXT NOT NULL,
      drawing_number TEXT,
      discipline TEXT,
      floor TEXT,
      file_type TEXT,
      file_url TEXT,
      mobil_file_url TEXT,
      revisjons_nokkel TEXT,
      antall_revisjoner INTEGER,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tegning_local_project
      ON tegning_local(project_id, user_id);

    CREATE TABLE IF NOT EXISTS byggeplass_nav_local (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      navn TEXT NOT NULL,
      number INTEGER,
      status TEXT,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_byggeplass_nav_local_project
      ON byggeplass_nav_local(project_id, user_id);
  `);

  // Filter-mobil D1 (2026-11-03) — tekstkolonner på oppgave_local så filterarket og
  // emnesøket virker offline: emne, opprettet av, mottaker (bruker/gruppe), tegning,
  // dokumentflyt og bestillerfaggruppe. Additiv ALTER ADD COLUMN (nullable, ingen
  // backfill: katalogen er en mirror som full-overskrives ved neste refresh). Ingen
  // data slettes. Idempotent via PRAGMA.
  try {
    const kolonner = db.getAllSync("PRAGMA table_info(oppgave_local)") as Array<{
      name: string;
    }>;
    for (const navn of [
      "subject",
      "bestiller_navn",
      "recipient_user_navn",
      "recipient_group_navn",
      "drawing_navn",
      "dokumentflyt_navn",
      "bestiller_faggruppe_navn",
    ]) {
      if (!kolonner.find((k) => k.name === navn)) {
        db.execSync(`ALTER TABLE oppgave_local ADD COLUMN ${navn} TEXT`);
      }
    }
  } catch (e) {
    console.warn("[MIG] filterkolonner på oppgave_local feilet", e);
  }

  // Filter-hms (2026-11-03) — samme grep på hms_local: filterarket, emnesøket og
  // radvisningen (emne, prioritet, frist) i HMS-lista virker offline. Additiv ALTER ADD
  // COLUMN (nullable, ingen backfill: full-overskrives ved neste refresh). Idempotent.
  try {
    const kolonner = db.getAllSync("PRAGMA table_info(hms_local)") as Array<{
      name: string;
    }>;
    for (const navn of HMS_LOCAL_FILTERKOLONNER) {
      if (!kolonner.find((k) => k.name === navn)) {
        db.execSync(`ALTER TABLE hms_local ADD COLUMN ${navn} TEXT`);
      }
    }
  } catch (e) {
    console.warn("[MIG] filterkolonner på hms_local feilet", e);
  }

  // Metadata S-pakke B-1 (2026-11-04) — områdenavn på sjekkliste_local og oppgave_local så
  // område-filteret virker offline. Additiv ALTER ADD COLUMN (nullable, ingen backfill:
  // katalogene full-overskrives ved neste refresh). Ingen data slettes. Idempotent via PRAGMA.
  for (const tabell of OMRADE_LOCAL_TABELLER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === "omrade_navn")) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN omrade_navn TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] omrade_navn på ${tabell} feilet`, e);
    }
  }

  // Metadata M-pakke B-2/B-4 (2026-11-04) — `statushendelser` og `utfylling` (JSON) på
  // sjekkliste_local og oppgave_local så person-/periodefilteret og «sendt»-sorteringen virker
  // offline. Additiv, nullable, ingen backfill (full-overskrives ved neste refresh). Idempotent.
  for (const tabell of OMRADE_LOCAL_TABELLER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      for (const kol of METADATA_LOCAL_KOLONNER) {
        if (!kolonner.find((k) => k.name === kol)) {
          db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} TEXT`);
        }
      }
    } catch (e) {
      console.warn(`[MIG] metadata-kolonner på ${tabell} feilet`, e);
    }
  }

  // Metadata S-pakke B-5 (2026-11-04) — revisjon, status og kildeformat på tegning_local så
  // tegningsraden viser det samme offline som online. Additiv, nullable, ingen backfill
  // (katalogen full-overskrives ved neste refresh). Idempotent via PRAGMA.
  try {
    const kolonner = db.getAllSync("PRAGMA table_info(tegning_local)") as Array<{ name: string }>;
    for (const kol of TEGNING_META_KOLONNER) {
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE tegning_local ADD COLUMN ${kol} TEXT`);
      }
    }
  } catch (e) {
    console.warn("[MIG] metadata-kolonner på tegning_local feilet", e);
  }

  // Prosjektkort L3 (2026-11-06) — vareforbruk fra kortet, offline. `vare_local` er
  // firmaets vare-katalog (speil av `vareforbruk.katalogForFirma`, full-overskrives
  // pr. firma ved refresh). `vareforbruk_local` er arbeiderens egne linjer ført på
  // telefonen: id = klient-uuid som sendes til `vareforbruk.opprett` (idempotent),
  // `sheet_id` følger sedelen (re-nøkles i forsonSedelIdentitet). Kun nye tabeller,
  // ingen eksisterende data røres. Idempotent via IF NOT EXISTS.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS vare_local (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      navn TEXT NOT NULL,
      enhet TEXT NOT NULL,
      varenummer TEXT,
      sist_oppdatert INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vare_local_org
      ON vare_local(organization_id);

    CREATE TABLE IF NOT EXISTS vareforbruk_local (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      organization_id TEXT NOT NULL,
      sheet_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      dato TEXT NOT NULL,
      vare_id TEXT NOT NULL,
      vare_navn TEXT NOT NULL,
      enhet TEXT NOT NULL,
      antall REAL NOT NULL,
      byggeplass_id TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending',
      feilmelding TEXT,
      sist_endret_lokalt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vareforbruk_local_sheet
      ON vareforbruk_local(sheet_id);
  `);

  // ORDRE 36b (2026-11-07) — prosjektkortet ER valget (prosjekt, byggeplass, underprosjekt).
  // Maskin bærer kortets byggeplass selv (speil av server sheet_machines.byggeplass_id),
  // vareforbruk bærer kortets underprosjekt (speil av vareforbruk.external_cost_object_id).
  // Additiv, nullable, INGEN backfill (Kenneth 2026-11-07: gamle rader arver sedelen ved
  // visning). Ingen data slettes. Idempotent via PRAGMA.
  // Radform (Kenneth 2026-11-12): varelinjen husker timerraden den er ført fra
  // (speil av server vareforbruk.sheet_timer_id). Samme regler: additiv, nullable,
  // ingen backfill — gamle linjer vises under «Uten rad».
  for (const [tabell, kol] of [...KORTVALG_LOCAL_KOLONNER, ...RADFORM_LOCAL_KOLONNER]) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }

  // Telefontest A funn 2 (2026-11-13): kvitteringsvedlegg husker når serveren bekreftet dem.
  // Additiv, nullable INTEGER, INGEN backfill — gamle vedlegg får tidspunktet ved neste pull
  // (serveren har dem) eller av redningen i timerSync. Idempotent via PRAGMA.
  for (const [tabell, kol] of VEDLEGG_REGISTRERT_KOLONNER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} INTEGER`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }

  // Plan A (2026-11-13): tillegg/utlegg/maskin husker om serveren har raden. Additiv, nullable
  // INTEGER, INGEN backfill — gamle rader får sann ved neste pull. Idempotent via PRAGMA.
  for (const [tabell, kol] of PAA_SERVER_KOLONNER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} INTEGER`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }

  // M2 (2026-12-02): linjas status og «Korrigert av» fra serveren. Additiv, nullable TEXT, INGEN
  // backfill — neste pull fyller dem (til da vises ingen merker). Idempotent via PRAGMA.
  for (const [tabell, kol] of RAD_STATUS_KOLONNER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }

  // Kort-id d2c-2 (spec § 12.2 R24): maskinens utleieenhet i den lokale maskinlista.
  // Additiv, nullable TEXT, INGEN backfill — `refreshMaskinKatalog` fyller den ved neste
  // henting (full overskriving). Til da er enheten ukjent og maskinen krever timerad
  // (H15 = A). Idempotent via PRAGMA.
  for (const [tabell, kol] of MASKIN_ENHET_LOCAL_KOLONNER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }

  // L4-A (2026-11-12, spec timer-gps-lag3-4 § 2.2): byggeplass-besøk gjennom dagen.
  // KUN lokal, synkes aldri, ingen lat/lng. Ny tabell — eksisterende installasjoner
  // får den uten å røre andre data. Idempotent via IF NOT EXISTS.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS arbeidsdag_besok_local (
      id TEXT PRIMARY KEY NOT NULL,
      arbeidsdag_id TEXT NOT NULL,
      rekkefolge INTEGER NOT NULL,
      byggeplass_id TEXT,
      byggeplass_navn TEXT,
      prosjekt_id TEXT,
      ankomst_at TEXT NOT NULL,
      avreise_at TEXT,
      kilde TEXT NOT NULL,
      bekreftet INTEGER NOT NULL,
      sist_endret_lokalt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_arbeidsdag_besok_local_dag
      ON arbeidsdag_besok_local(arbeidsdag_id);
  `);

  // Utkast for prosjektkort (2026-11-13): ikke bekreftet prosjektkort, KUN lokal.
  // Unik (bruker, firma, nøkkel) — all skriving er upsert, så to utkast for samme
  // dag kan ikke oppstå. Ny tabell, idempotent via IF NOT EXISTS.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS prosjektkort_utkast_local (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      organization_id TEXT NOT NULL,
      nokkel TEXT NOT NULL,
      dato TEXT NOT NULL,
      arbeidsdag_id TEXT,
      skjema_versjon INTEGER NOT NULL,
      data TEXT NOT NULL,
      kvitteringer TEXT NOT NULL DEFAULT '[]',
      opprettet TEXT NOT NULL,
      sist_endret TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_prosjektkort_utkast
      ON prosjektkort_utkast_local(user_id, organization_id, nokkel);
  `);

  // Oppmøtested med perioder (POST 2026-11-15 (12) D): brukerens egne perioder,
  // KUN lokal cache for den delte resolveren (offline etterregistrering). Ny
  // tabell, idempotent via IF NOT EXISTS.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS oppmote_periode_local (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      organization_id TEXT NOT NULL,
      type TEXT NOT NULL,
      fast INTEGER NOT NULL DEFAULT 0,
      oppmotested_id TEXT,
      project_id TEXT,
      fra_dato TEXT NOT NULL,
      til_dato TEXT,
      sist_oppdatert INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_oppmote_periode_local_bruker_org
      ON oppmote_periode_local(user_id, organization_id);
  `);

  // L2 (POST 2026-11-15 (13) 6b): kontor↔kontor-avstand for overføring
  // (første/siste dag i midlertidig periode). Speiler server
  // OppmotestedAvstand. Paret er normalisert (fra < til). KUN lokal.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS oppmotested_avstand_local (
      organization_id TEXT NOT NULL,
      fra_oppmotested_id TEXT NOT NULL,
      til_oppmotested_id TEXT NOT NULL,
      kjoretid_min INTEGER,
      avstand_m INTEGER,
      sist_oppdatert INTEGER NOT NULL,
      PRIMARY KEY (fra_oppmotested_id, til_oppmotested_id)
    );
    CREATE INDEX IF NOT EXISTS idx_oppmotested_avstand_local_org
      ON oppmotested_avstand_local(organization_id);
  `);

  // POST (13) del B: `kilde` på periode-cachen (additiv, nullable TEXT, ingen
  // backfill — neste refresh skriver verdien) + utgående overføringskø.
  for (const [tabell, kol] of OPPMOTE_KILDE_KOLONNER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }
  db.execSync(`
    CREATE TABLE IF NOT EXISTS ${OPPMOTE_OVERFORING_KO} (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      organization_id TEXT NOT NULL,
      handling TEXT NOT NULL,
      oppmotested_id TEXT,
      dato TEXT NOT NULL,
      opprettet INTEGER NOT NULL,
      forsok INTEGER NOT NULL DEFAULT 0,
      feilmelding TEXT
    );
  `);

  // Fraværskortet (prosjektkort-kortid-spec § 11.2, ordre c2): timerrad bevisst ført uten
  // prosjekt. Additiv, DEFAULT 0 = alle eksisterende rader er prosjektrader; ingen backfill,
  // ingen rad slettes. Før kort_id-backfillen, så den leser flagget. Idempotent via PRAGMA.
  for (const [tabell, kol] of UTEN_PROSJEKT_LOCAL_KOLONNER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} INTEGER NOT NULL DEFAULT 0`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }

  // Kort-id (prosjektkort-kortid-spec § 3.3, Kenneth 2026-11-16): `kort_id` på de fem lokale
  // radtabellene + lokal backfill i SAMME kjøring med shared `utledKortId` (samme id som
  // serverens backfill). Additiv, nullable; ingen rad slettes, ingen annen kolonne endres.
  // Idempotent: ALTER via PRAGMA, backfillen rører bare rader uten id.
  for (const [tabell, kol] of KORTID_LOCAL_KOLONNER) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }
  try {
    const antall = backfillLokalKortId(db as unknown as RaaSqlite);
    if (antall > 0) console.log(`[MIG] kort_id backfilt på ${antall} lokale rader`);
  } catch (e) {
    console.warn("[MIG] kort_id-backfill feilet", e);
  }

  // Slett bilde (RETUR 2 2026-12-05): kladdens vedlegg-basis. Additiv, nullable, ingen backfill —
  // NULL betyr kladd fra før kolonnen, og da brukes kladdens egne id-er (lib/vedleggBasis.ts).
  // Kladdene (`felt_verdier`) røres ikke. Idempotent via PRAGMA.
  // Rydd pil-kopi (2026-12-05): `opplastings_ko.forrige_url` på samme måte — ventende køer røres ikke.
  // Hjem offline (Kenneth 2026-12-06): `prosjekt_local.type` skiller «Internt arbeid» (timerkatalogen)
  // fra prosjektene Hjem viser. Additiv, nullable, ingen backfill — neste katalog-refresh skriver typen.
  for (const [tabell, kol] of [...KLADD_BASIS_KOLONNER, ...KO_FORRIGE_URL_KOLONNER, ...PROSJEKT_TYPE_KOLONNER]) {
    try {
      const kolonner = db.getAllSync(`PRAGMA table_info(${tabell})`) as Array<{ name: string }>;
      if (!kolonner.find((k) => k.name === kol)) {
        db.execSync(`ALTER TABLE ${tabell} ADD COLUMN ${kol} TEXT`);
      }
    } catch (e) {
      console.warn(`[MIG] ${kol} på ${tabell} feilet`, e);
    }
  }
}

/** Slett bilde: vedlegg-basis lagret sammen med skjemakladden (tabell, kolonne). */
export const KLADD_BASIS_KOLONNER = [
  ["sjekkliste_feltdata", "basis_vedlegg"],
  ["oppgave_feltdata", "basis_vedlegg"],
] as const;

/** Rydd pil-kopi på telefonen: køraden husker forrige utflatede kopi (tabell, kolonne). NULL = rad fra
 *  før kolonnen eller ingen forrige kopi — da ryddes ingenting. */
export const KO_FORRIGE_URL_KOLONNER = [["opplastings_ko", "forrige_url"]] as const;

/** Hjem offline: prosjekttypen i katalog-cachen (tabell, kolonne). NULL = vanlig prosjekt. */
export const PROSJEKT_TYPE_KOLONNER = [["prosjekt_local", "type"]] as const;

/** POST (13) del B: periode-cachens kilde-kolonne (tabell, kolonne). */
export const OPPMOTE_KILDE_KOLONNER = [["oppmote_periode_local", "kilde"]] as const;

/** POST (13) del B: utgående kø for `oppmotePeriode.overforing`. */
export const OPPMOTE_OVERFORING_KO = "oppmote_overforing_ko" as const;

/** Utkast for prosjektkort: lokal tabell + unik indeks. */
export const UTKAST_LOCAL_TABELL = "prosjektkort_utkast_local" as const;
export const UTKAST_LOCAL_UNIK_INDEKS = "ux_prosjektkort_utkast" as const;

/** ORDRE 36b: kortvalg-kolonner (tabell, kolonne) som legges til eksisterende tabeller. */
export const KORTVALG_LOCAL_KOLONNER = [
  ["sheet_machine_local", "byggeplass_id"],
  ["vareforbruk_local", "external_cost_object_id"],
  // Tillegg/utlegg på prosjektkortet (2026-11-13): NULL = arv, ingen backfill.
  ["sheet_tillegg_local", "byggeplass_id"],
  ["sheet_tillegg_local", "external_cost_object_id"],
  ["sheet_utlegg_local", "byggeplass_id"],
  ["sheet_utlegg_local", "external_cost_object_id"],
] as const;

/** Kort-id (prosjektkort-kortid-spec § 3.3): prosjektkortet raden hører til (tabell, kolonne). */
export const KORTID_LOCAL_KOLONNER = [
  ["sheet_timer_local", "kort_id"],
  ["sheet_machine_local", "kort_id"],
  ["sheet_tillegg_local", "kort_id"],
  ["sheet_utlegg_local", "kort_id"],
  ["vareforbruk_local", "kort_id"],
] as const;

/** Fraværskortet (spec § 11.2): timerrad ført uten prosjekt (tabell, kolonne). Bare timer (K8). */
export const UTEN_PROSJEKT_LOCAL_KOLONNER = [["sheet_timer_local", "uten_prosjekt"]] as const;

/** Radform: varelinjens timerrad (tabell, kolonne). */
export const RADFORM_LOCAL_KOLONNER = [
  ["vareforbruk_local", "sheet_timer_id"],
  // Runde 8 timer (Kenneth 2026-11-28 «A»): tillegg/utlegg husker timeraden de hører til (speil
  // av server sheet_tillegg/sheet_utlegg.sheet_timer_id), så «Del opp» kan flytte dem til en del.
  // Additiv, nullable, ingen backfill — neste pull fyller koblingen fra serveren.
  ["sheet_tillegg_local", "sheet_timer_id"],
  ["sheet_utlegg_local", "sheet_timer_id"],
] as const;

/** Telefontest A funn 2: serverens bekreftelse på kvitteringsvedlegg (tabell, kolonne). */
export const VEDLEGG_REGISTRERT_KOLONNER = [
  ["sheet_tillegg_vedlegg_local", "registrert"],
  ["sheet_utlegg_vedlegg_local", "registrert"],
] as const;

/** Plan A (konflikt løst på web): «raden finnes på serveren» (tabell, kolonne). */
export const PAA_SERVER_KOLONNER = [
  ["sheet_machine_local", "paa_server"],
  ["sheet_tillegg_local", "paa_server"],
  ["sheet_utlegg_local", "paa_server"],
] as const;

/** M2: linjas status og «Korrigert av» fra serveren (tabell, kolonne). */
export const RAD_STATUS_KOLONNER = [
  ["sheet_timer_local", "attestert_status"],
  ["sheet_timer_local", "korrigert_av"],
  ["sheet_machine_local", "attestert_status"],
  ["sheet_machine_local", "korrigert_av"],
  ["sheet_tillegg_local", "attestert_status"],
  ["sheet_tillegg_local", "korrigert_av"],
] as const;

/** Kort-id d2c-2 (R24): maskinens utleieenhet i den lokale maskinlista (tabell, kolonne). */
export const MASKIN_ENHET_LOCAL_KOLONNER = [["equipment_local", "utleie_enhet"]] as const;

/** Prosjektkort L3: lokale tabeller for vare-katalog og vareforbruk ført fra kortet. */
export const VAREFORBRUK_LOCAL_TABELLER = ["vare_local", "vareforbruk_local"] as const;

/** Metadata S-pakke B-5: kolonner som legges til `tegning_local`. */
export const TEGNING_META_KOLONNER = ["revision", "status", "kildeformat"] as const;

/** Metadata M-pakke B-2/B-4: JSON-kolonner på sjekkliste_local og oppgave_local. */
export const METADATA_LOCAL_KOLONNER = ["statushendelser", "utfylling"] as const;

/** Metadata S-pakke B-1: lokale katalogtabeller som får `omrade_navn` (og M-pakkens kolonner). */
export const OMRADE_LOCAL_TABELLER = ["sjekkliste_local", "oppgave_local"] as const;

/** Filter-hms (2026-11-03): tekstkolonnene hms_local får for filterarket offline. */
export const HMS_LOCAL_FILTERKOLONNER = [
  "subject",
  "priority",
  "due_date",
  "bestiller_navn",
  "recipient_user_navn",
  "recipient_group_navn",
  "drawing_navn",
  "dokumentflyt_navn",
  "utforer_faggruppe_navn",
] as const;
