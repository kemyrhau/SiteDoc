import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";
import { trpc } from "../lib/trpc";
import { useAuth } from "./AuthProvider";
import { useNettverk } from "./NettverkProvider";
import {
  syncTimer,
  pushEnSedel,
  tellPending,
  tellConflict,
  tellAvvist,
} from "../services/timerSync";
import { refreshKatalog } from "../services/timerKatalog";
import { refreshMaskinKatalog } from "../services/maskinKatalog";
import {
  refreshProsjektKatalog,
  hentUnikeFirmaIderLokalt,
  hentAktiveProsjektIderLokalt,
} from "../services/prosjektKatalog";
import { refreshSjekklisteKatalog } from "../services/sjekklisteKatalog";
import { refreshOppgaveKatalog } from "../services/oppgaveKatalog";
import { refreshHmsKatalog } from "../services/hmsKatalog";
import { refreshKalenderKatalog } from "../services/kalenderKatalog";
import { refreshOrganizationSettingKatalog } from "../services/organizationSettingKatalog";
import { refreshOppmotestedKatalog } from "../services/oppmotestedKatalog";
import { refreshOppmotePeriodeKatalog } from "../services/oppmotePeriodeKatalog";
import { refreshByggeplassKatalog } from "../services/byggeplassKatalog";
import { refreshReisetidMatriseKatalog } from "../services/reisetidMatriseKatalog";
import { refreshOppmotestedAvstandKatalog } from "../services/oppmotestedAvstandKatalog";
import { refreshReiseGrensepunktKatalog } from "../services/reiseGrensepunktKatalog";
import { refreshVareKatalog } from "../services/vareKatalog";
import { syncVareforbruk } from "../services/vareforbrukSync";
import { sendOverforingKo } from "../services/oppmoteOverforing";
import { hentLagretFirmaId } from "../kontekst/FirmaKontekst";
import { ryddUtkastbilderMotDb } from "../services/utkastbildeRydd";

interface TimerSyncKontekst {
  pendingAntall: number;
  conflictAntall: number;
  avvistAntall: number;
  sistSynkronisert: number | null; // Unix ms, null hvis aldri
  syncerNa: boolean;
  sisteFeil: string | null;
  katalogLastet: boolean;
  /** Manuell trigger — pull-to-refresh, etter lokal endring, etc. */
  triggerSync: () => Promise<void>;
  /**
   * 36c-kort-3: push én sedel NÅ og si om den ble synket. Venter på en
   * pågående sync (i motsetning til `triggerSync`, som hopper over). Offline → false.
   */
  pushSedel: (sheetId: string) => Promise<boolean>;
  /** Last ned katalog (lønnsarter/aktiviteter/tillegg) fra server. */
  triggerKatalogRefresh: () => Promise<void>;
  /** Refresh tellere fra DB uten å kjøre sync (etter lokal opprett/slett). */
  oppdaterTellere: () => void;
}

const TimerSyncContext = createContext<TimerSyncKontekst>({
  pendingAntall: 0,
  conflictAntall: 0,
  avvistAntall: 0,
  sistSynkronisert: null,
  syncerNa: false,
  sisteFeil: null,
  katalogLastet: false,
  triggerSync: async () => {},
  pushSedel: async () => false,
  triggerKatalogRefresh: async () => {},
  oppdaterTellere: () => {},
});

export function useTimerSync() {
  return useContext(TimerSyncContext);
}

const SYNC_INTERVAL_MS = 30 * 1000; // 30s aktiv-app-interval per timer.md

export function TimerSyncProvider({ children }: { children: ReactNode }) {
  const { bruker } = useAuth();
  const { erPaaNettet } = useNettverk();
  const utils = trpc.useUtils();

  const [pendingAntall, setPendingAntall] = useState(0);
  const [conflictAntall, setConflictAntall] = useState(0);
  const [avvistAntall, setAvvistAntall] = useState(0);
  const [sistSynkronisert, setSistSynkronisert] = useState<number | null>(null);
  const [syncerNa, setSyncerNa] = useState(false);
  const [sisteFeil, setSisteFeil] = useState<string | null>(null);
  const [katalogLastet, setKatalogLastet] = useState(false);

  const syncerRef = useRef(false);
  // 36c-kort-3: løses når pågående sync er ferdig — `pushSedel` venter på den.
  const syncFerdigRef = useRef<Promise<void> | null>(null);
  const katalogRefreshRef = useRef(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const oppdaterTellere = useCallback(() => {
    if (!bruker?.id) {
      setPendingAntall(0);
      setConflictAntall(0);
      setAvvistAntall(0);
      return;
    }
    setPendingAntall(tellPending(bruker.id));
    setConflictAntall(tellConflict(bruker.id));
    setAvvistAntall(tellAvvist(bruker.id));
  }, [bruker?.id]);

  const triggerKatalogRefresh = useCallback(async () => {
    if (!bruker?.id || !erPaaNettet) return;
    if (katalogRefreshRef.current) return;
    katalogRefreshRef.current = true;
    try {
      // Steg 1 — parallelle base-pulls. Prosjekt-katalog må kjøres i dette
      // steget fordi de firma-spesifikke pullene (kalender + setting) leser
      // unike org-IDer fra prosjekt_local-cachen.
      await Promise.all([
        refreshKatalog(utils.client),
        refreshMaskinKatalog(utils.client),
        refreshProsjektKatalog(utils.client),
      ]);

      // Steg 2 — firma-spesifikke pulls (T4-d). Utled brukerens unike org-
      // IDer fra prosjekt-cachen og hent kalender + setting for hver.
      // Brukere er typisk medlem av ett firma, men løsningen støtter flere.
      const orgIds = hentUnikeFirmaIderLokalt();
      if (orgIds.length > 0) {
        await Promise.all(
          orgIds.flatMap((orgId) => [
            refreshKalenderKatalog(utils.client, orgId),
            refreshOrganizationSettingKatalog(utils.client, orgId),
            refreshOppmotestedKatalog(utils.client, orgId),
            // Oppmøtested-perioder (POST (12)): egen catch — ikke-medlem i et firma
            // (FORBIDDEN) skal aldri velte de andre katalogene; cachen beholdes.
            refreshOppmotePeriodeKatalog(utils.client, bruker.id, orgId).catch((e) =>
              console.warn("[OPPMOTE-PERIODE] Refresh feilet for firma", orgId, e),
            ),
            refreshByggeplassKatalog(utils.client, orgId),
            refreshReisetidMatriseKatalog(utils.client, orgId),
            // L2 overføring: egen catch — eldre server uten endepunktet skal ikke velte resten.
            refreshOppmotestedAvstandKatalog(utils.client, orgId).catch((e) =>
              console.warn("[KONTOR-AVSTAND] Refresh feilet for firma", orgId, e),
            ),
            refreshReiseGrensepunktKatalog(utils.client, orgId),
            // Prosjektkort L3: egen catch — vare-katalogen skal aldri velte timer-katalogene.
            refreshVareKatalog(utils.client, orgId).catch((e) =>
              console.warn("[VARE-KATALOG] Refresh feilet for firma", orgId, e),
            ),
          ]),
        );
      }

      // Steg 3 — dokumentliste-kataloger (Offline-liste fase 1: sjekkliste
      // 2026-09-11, oppgave + HMS 2026-10-03). Best-effort pre-caching av offline
      // lister. EGEN try/catch: en feilende dokument-fei skal ALDRI velte de 13
      // timer-katalogene (alt hentet i steg 1–2). SEKVENSIELT + try/catch PER
      // (prosjekt, liste): ett dødt prosjekt eller én død liste stopper ikke
      // resten, og vi fyrer ikke N samtidige kall på anleggsnett. Scope er alle
      // AKTIVE prosjekter i prosjekt_local (populert i steg 1). Standalone-
      // prosjekter dekkes av «Forbered offline» + list-skjermen — TimerSyncProvider
      // ligger over ProsjektProvider og kjenner ikke valgt prosjekt (vei A).
      try {
        const prosjektIder = hentAktiveProsjektIderLokalt();
        const uid = bruker.id;
        const katalogPulls: Array<[string, (pid: string) => Promise<unknown>]> = [
          ["SJEKKLISTE-KATALOG", (pid) => refreshSjekklisteKatalog(utils.client, pid, uid)],
          ["OPPGAVE-KATALOG", (pid) => refreshOppgaveKatalog(utils.client, pid, uid)],
          ["HMS-KATALOG", (pid) => refreshHmsKatalog(utils.client, pid, uid)],
        ];
        for (const pid of prosjektIder) {
          for (const [tag, pull] of katalogPulls) {
            try {
              await pull(pid);
            } catch (e) {
              console.warn(`[${tag}] Refresh feilet for prosjekt`, pid, e);
            }
          }
        }
      } catch (e) {
        console.warn("[DOKUMENT-KATALOG] Dokumentliste-fei feilet:", e);
      }

      setKatalogLastet(true);
    } catch (e) {
      // Katalog-feil er ikke kritisk — UI faller tilbake til eksisterende cache
      console.warn("[TIMER-SYNC] Katalog-refresh feilet:", e);
    } finally {
      katalogRefreshRef.current = false;
    }
  }, [bruker?.id, erPaaNettet, utils.client]);

  const triggerSync = useCallback(async () => {
    if (!bruker?.id) return;
    if (!erPaaNettet) return;
    if (syncerRef.current) return; // unngå overlappende kall
    syncerRef.current = true;
    let ferdig = () => {};
    syncFerdigRef.current = new Promise<void>((r) => (ferdig = r));
    setSyncerNa(true);
    try {
      // Kenneth-vedtak 2026-10-09: synk følger «Mitt firma». TimerSyncProvider ligger
      // utenfor FirmaProvider (kan ikke bruke useFirma) → les det persisterte valget
      // direkte. null → serveren faller tilbake til medlemskapet (bakoverkompat).
      const firmaId = (await hentLagretFirmaId()) ?? undefined;
      const resultat = await syncTimer(utils.client, bruker.id, undefined, firmaId);
      // Prosjektkort L3: varelinjer fra kortet etter sedlene (koblingen krever
      // synket sedel). Egen catch — skal aldri velte timer-synken.
      await syncVareforbruk(utils.client, bruker.id).catch((e) =>
        console.warn("[VAREFORBRUK-SYNC] feilet:", e),
      );
      // o13 rydderegel 1 + 3: utkastbilder fra «nytt utlegg» på slettede dager / eldre enn 30 dager.
      await ryddUtkastbilderMotDb().catch((e) => console.warn("[UTKASTBILDE-RYDD] feilet:", e));
      // POST (13) del B: overføring fra reise-kortet. Etter sedlene; egen catch.
      await sendOverforingKo(utils.client, bruker.id).catch((e) =>
        console.warn("[OPPMOTE-OVERFORING] feilet:", e),
      );
      setSistSynkronisert(Date.now());
      setSisteFeil(resultat.feil ?? null);
      // Refresh tellere fra DB etter sync
      setPendingAntall(tellPending(bruker.id));
      setConflictAntall(tellConflict(bruker.id));
      setAvvistAntall(tellAvvist(bruker.id));
    } catch (e) {
      setSisteFeil(e instanceof Error ? e.message : "Sync feilet");
    } finally {
      syncerRef.current = false;
      setSyncerNa(false);
      ferdig();
    }
  }, [bruker?.id, erPaaNettet, utils.client]);

  const pushSedel = useCallback(
    async (sheetId: string): Promise<boolean> => {
      if (!bruker?.id || !erPaaNettet) return false;
      while (syncerRef.current) await syncFerdigRef.current;
      syncerRef.current = true;
      let ferdig = () => {};
      syncFerdigRef.current = new Promise<void>((r) => (ferdig = r));
      try {
        const firmaId = (await hentLagretFirmaId()) ?? undefined;
        return await pushEnSedel(utils.client, bruker.id, sheetId, firmaId);
      } catch {
        return false;
      } finally {
        syncerRef.current = false;
        setPendingAntall(tellPending(bruker.id));
        ferdig();
      }
    },
    [bruker?.id, erPaaNettet, utils.client],
  );

  // Initial-sync ved innlogging + endret nettverk
  useEffect(() => {
    oppdaterTellere();
    if (bruker?.id && erPaaNettet) {
      void triggerKatalogRefresh();
      void triggerSync();
    }
  }, [bruker?.id, erPaaNettet, oppdaterTellere, triggerSync, triggerKatalogRefresh]);

  // Periodisk sync hver 30s mens app er aktiv + online + innlogget
  useEffect(() => {
    if (!bruker?.id || !erPaaNettet) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    intervalRef.current = setInterval(() => {
      if (AppState.currentState === "active") {
        void triggerSync();
      }
    }, SYNC_INTERVAL_MS);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [bruker?.id, erPaaNettet, triggerSync]);

  // FUNN 2026-10-05: synk ved RETUR til appen. 30s-intervallet fyrer bare mens appen
  // alt er aktiv — kommer brukeren tilbake fra bakgrunn med en ventende endring, måtte
  // de før vente opp til 30s. Her trigges en synk straks appen blir `active`.
  // triggerSync vokter selv på nett + reentrancy, så kallet er trygt uansett tilstand.
  //
  // Synk-ordre (c) 2026-12-06: firmainnstillingen (registreringsmodus m.m.) fornyes også her.
  // Før ble den bare hentet ved innlogging/nettskifte, så en telefon som sto åpen viste gammel
  // firmamodus etter at firmaet byttet. Bare ved retur til appen — 30s-intervallet over kaller
  // aldri API-et for innstillingen.
  const fornyFirmainnstilling = useCallback(() => {
    if (!erPaaNettet) return;
    for (const orgId of hentUnikeFirmaIderLokalt()) {
      void refreshOrganizationSettingKatalog(utils.client, orgId).catch((e) =>
        console.warn("[ORG-SETTING-KATALOG] Fornying ved aktiv feilet for firma", orgId, e),
      );
    }
  }, [erPaaNettet, utils.client]);

  useEffect(() => {
    if (!bruker?.id) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        fornyFirmainnstilling();
        void triggerSync();
      }
    });
    return () => sub.remove();
  }, [bruker?.id, triggerSync, fornyFirmainnstilling]);

  return (
    <TimerSyncContext.Provider
      value={{
        pendingAntall,
        conflictAntall,
        avvistAntall,
        sistSynkronisert,
        syncerNa,
        sisteFeil,
        katalogLastet,
        triggerSync,
        pushSedel,
        triggerKatalogRefresh,
        oppdaterTellere,
      }}
    >
      {children}
    </TimerSyncContext.Provider>
  );
}
