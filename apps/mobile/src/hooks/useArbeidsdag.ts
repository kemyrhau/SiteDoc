import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import { randomUUID } from "expo-crypto";
import * as Location from "expo-location";
import { eq, and, desc } from "drizzle-orm";
import { hentDatabase } from "../db/database";
import { arbeidsdagLocal } from "../db/schema";
import { useAuth } from "../providers/AuthProvider";
import { useFirma } from "../kontekst/FirmaKontekst";
import { gjenkjennSted, tilGeofencer } from "@sitedoc/shared";
import { hentOppmotederLokalt } from "../services/oppmotestedKatalog";
import { identifiserByggeplass } from "../services/byggeplassKatalog";
import { hentOgCacheArbeidstidSvar } from "../services/arbeidstidSvarKatalog";
import {
  opprettArbeidsdagMedBesok,
  ryddGamleArbeidsdager,
} from "../services/arbeidsdagBesok";
import { trpc } from "../lib/trpc";
import { sjekkAnsattForNyRegistrering } from "../utils/ansattSjekk";
import { finnSendtSedel, settSedelKladdLokalt, sjekkSendtDatoVedStart } from "../utils/sendtDag";

/**
 * Delt arbeidsdag-tilstand for BÅDE «Start dag»-kortet (StartSluttDagKort, på
 * timer-flaten) og hjem-chippen (HjemTimerChip). GPS-fangst + arbeidsdagLocal-
 * insert/les bor her ÉN gang slik at «Start dag/Start GPS» og «Pågår»-tilstanden
 * er konsistente mellom kortet og chippen. Kortet beholder sin egen «Slutt dag»/
 * genererForslag/glemt-dag-logikk; kun start + aktivDag-lesingen deles.
 *
 * Merk: hver konsument får sin egen hook-instans (egen React-state). Konsistens
 * på tvers av chip (hjem) og kort (timer) sikres via DB + `useFocusEffect`-re-les,
 * ikke via delt state.
 */

export type AktivDag = {
  id: string;
  startAt: string;
  startLat: number | null;
  startLng: number | null;
  oppmotestedId: string | null;
  oppmotestedNavn: string | null;
  byggeplassId: string | null;
  byggeplassNavn: string | null;
};

export function formatIsoDato(d: Date): string {
  const aar = d.getFullYear();
  const maaned = String(d.getMonth() + 1).padStart(2, "0");
  const dag = String(d.getDate()).padStart(2, "0");
  return `${aar}-${maaned}-${dag}`;
}

export function tilHHMM(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export async function fangGps(): Promise<{
  lat: number | null;
  lng: number | null;
}> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") return { lat: null, lng: null };
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return { lat: null, lng: null };
  }
}

/**
 * Fase 1: identifiser hvilket oppmøtested arbeider startet på via GPS.
 * Nærmeste oppmøtested innenfor sin geofence-radius. Returnerer null hvis
 * ingen treff (da brukes prosjekt-deteksjon / manuell flyt som før).
 * GPS gir FORSLAG til sted, prosjekt og reise. Forslaget blir lønnsgrunnlag
 * først når arbeideren bekrefter i `/timer/bekreft-dag` (helhetsplan § 3 G1,
 * Kenneth 2026-11-06). Arbeider-valget i skjermen er autoritativt.
 *
 * Tynn kaller av A2 (`gjenkjennSted`, LAG 1-A): kalleren filtrerer bort
 * kandidater uten komplett geofence; funksjonen gir nærmeste innenfor radius.
 */
function identifiserOppmotested(
  lat: number | null,
  lng: number | null,
  orgId: string,
): { id: string; navn: string } | null {
  if (lat == null || lng == null || !orgId) return null;
  // V17-A: oppmøtested forblir SIRKEL (spec C-2) — bygges via tilGeofencer med
  // `soner: []`, så det får Sirkel-formen men aldri soner. Radius-null-filteret
  // er borte. Treffet mappes tilbake til raden for navnet.
  const rader = hentOppmotederLokalt(orgId);
  const kandidater = rader.flatMap((s) =>
    tilGeofencer({ id: s.id, lat: s.lat, lng: s.lng, radiusM: s.radiusM, soner: [] }),
  );
  const treff = gjenkjennSted({ lat, lng }, kandidater);
  if (!treff) return null;
  const rad = rader.find((s) => s.id === treff.sted.id);
  return { id: treff.sted.id, navn: rad?.navn ?? "" };
}

/** L4-A: ryddingen (§ 2.2) kjøres én gang pr. app-prosess, ikke pr. fokus. */
let ryddetDenneProsessen = false;

export function useArbeidsdag() {
  const { bruker } = useAuth();
  const { valgtFirmaId, valgtFirma, erAnsattIValgtFirma } = useFirma();
  const { t } = useTranslation();
  const utils = trpc.useUtils();

  const [aktivDag, setAktivDag] = useState<AktivDag | null>(null);
  const [behandler, setBehandler] = useState(false);

  // Les pågående arbeidsdag (status="paagaar") for innlogget bruker.
  const lesAktivDag = useCallback((): AktivDag | null => {
    if (!bruker?.id) return null;
    const db = hentDatabase();
    if (!db) return null;
    const rad = db
      .select()
      .from(arbeidsdagLocal)
      .where(
        and(
          eq(arbeidsdagLocal.userId, bruker.id),
          eq(arbeidsdagLocal.status, "paagaar"),
        ),
      )
      .orderBy(desc(arbeidsdagLocal.startAt))
      .all()[0];
    return rad
      ? {
          id: rad.id,
          startAt: rad.startAt,
          startLat: rad.startLat,
          startLng: rad.startLng,
          oppmotestedId: rad.oppmotestedId ?? null,
          oppmotestedNavn: rad.oppmotestedNavn ?? null,
          byggeplassId: rad.byggeplassId ?? null,
          byggeplassNavn: rad.byggeplassNavn ?? null,
        }
      : null;
  }, [bruker?.id]);

  const refresh = useCallback(() => {
    if (!ryddetDenneProsessen) {
      const db = hentDatabase();
      if (db) {
        ryddetDenneProsessen = true;
        try {
          ryddGamleArbeidsdager(db, Date.now());
        } catch (e) {
          console.warn("[L4-A] Rydding av gamle arbeidsdager feilet:", e);
        }
      }
    }
    setAktivDag(lesAktivDag());
  }, [lesAktivDag]);

  // Re-les ved fokus: chip (hjem) + kort (timer) speiler DB når skjermen vises,
  // så en GPS-økt startet fra ett sted reflekteres begge steder.
  useFocusEffect(refresh);

  const startDag = useCallback(async () => {
    if (!bruker?.id || behandler) return;
    // POST (14) punkt 2: ikke ansatt i valgt firma → ingen arbeidsdag (samme
    // sperre som «+» og Bekreft dag), før GPS fanges.
    const ansatt = await sjekkAnsattForNyRegistrering({
      erAnsattIValgtFirma,
      orgId: valgtFirmaId ?? null,
      firmaNavn: valgtFirma?.name ?? "",
      t,
    });
    if (!ansatt) return;
    // R33-P (a): dagens dato er alt sendt → spør før dagen startes (gjenåpne,
    // start likevel eller avbryt), så timene ikke havner på en låst dato.
    const dbSjekk = hentDatabase();
    const sendtSedel = dbSjekk ? finnSendtSedel(dbSjekk, bruker.id, formatIsoDato(new Date())) : null;
    const start = await sjekkSendtDatoVedStart({
      sedel: sendtSedel,
      gjenaapne: (id) => utils.client.timer.dagsseddel.gjenaapneDagsseddel.mutate({ id }),
      settKladdLokalt: (id) => {
        if (dbSjekk) settSedelKladdLokalt(dbSjekk, id);
      },
      t,
    });
    if (!start) return;
    setBehandler(true);
    try {
      const { lat, lng } = await fangGps();
      const db = hentDatabase();
      if (!db) return;
      // GPS-identifiser oppmøtested + byggeplass. L1: byggeplass speiler
      // oppmøtested-mønsteret. GPS gir FORSLAG til sted, prosjekt og reise.
      // Forslaget blir lønnsgrunnlag først når arbeideren bekrefter i
      // `/timer/bekreft-dag` (helhetsplan § 3 G1, Kenneth 2026-11-06).
      // Arbeider-valget i skjermen er autoritativt.
      const oppm = identifiserOppmotested(lat, lng, valgtFirmaId ?? "");
      const bygg = identifiserByggeplass(lat, lng, valgtFirmaId ?? "");
      const naaIso = new Date().toISOString();
      const id = randomUUID();
      // L4-A (§ 2.2): arbeidsdag-raden + besøk 1 (dagens startsted) skrives sammen.
      opprettArbeidsdagMedBesok(db, {
        id,
        besokId: randomUUID(),
        userId: bruker.id,
        dato: formatIsoDato(new Date()),
        naaIso,
        naaMs: Date.now(),
        lat,
        lng,
        oppmotested: oppm,
        bygg,
      });
      setAktivDag({
        id,
        startAt: naaIso,
        startLat: lat,
        startLng: lng,
        oppmotestedId: oppm?.id ?? null,
        oppmotestedNavn: oppm?.navn ?? null,
        byggeplassId: bygg?.id ?? null,
        byggeplassNavn: bygg?.navn ?? null,
      });
      // B6 v3: forhåndshent dagens norm-svar mens nett sannsynligvis finnes
      // (arbeider starter typisk på/ved oppmøtested). Da har «Slutt dag» svaret
      // i cache selv om nettet er borte da. Best-effort.
      if (valgtFirmaId) {
        void hentOgCacheArbeidstidSvar(
          utils.client,
          valgtFirmaId,
          formatIsoDato(new Date()),
        );
      }
    } finally {
      setBehandler(false);
    }
  }, [bruker?.id, behandler, valgtFirmaId, valgtFirma?.name, erAnsattIValgtFirma, t, utils]);

  return { aktivDag, startDag, behandler, setBehandler, refresh };
}
