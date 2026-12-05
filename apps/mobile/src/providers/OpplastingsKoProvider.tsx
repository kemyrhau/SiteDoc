import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { eq, or, and, lt, asc } from "drizzle-orm";
import { randomUUID } from "expo-crypto";
import { hentDatabase } from "../db/database";
import {
  opplastingsKo,
  sjekklisteFeltdata,
  oppgaveFeltdata,
  sheetTilleggVedleggLocal,
  sheetUtleggVedleggLocal,
  sheetTilleggLocal,
  sheetUtleggLocal,
  dagsseddelLocal,
} from "../db/schema";
import { lastOppFil, OpplastingFeil } from "../services/opplasting";
import { slettLokaltBilde } from "../services/lokalBilde";
import { registrerBildeIDatabase, patchVedleggUrl } from "../services/bildeRegistrering";
import { abonnerKoen } from "../lib/koTrigger";
import { fullforVedleggUrl } from "../lib/vedleggFullforing";
import { arvForrigeUrl, oppforingerAaKansellere, skalSkriveVedleggUrl, type KoOppforingRef } from "../utils/koDedup";
import {
  anvendOpplasting,
  erLevendeOppforing,
  flatUtForeldreloseOriginaler,
  kanSletteForeldetFil,
  type FullfortOpplasting,
  type SqliteUtfall,
} from "../lib/originalOpplasting";
import { kjentVedleggIKladd } from "../lib/vedleggBasis";
import { useNettverk } from "./NettverkProvider";
import { AUTH_CONFIG } from "../config/auth";

export interface NyKoOppforing {
  sjekklisteId?: string;
  oppgaveId?: string;
  // Funn #2: kvittering-vedlegg på tillegg-rad. Additivt — eksisterende kallere
  // (sjekkliste/oppgave) lar feltet stå undefined.
  sheetTilleggId?: string;
  // U4: kvittering-vedlegg på utlegg-rad. Speiler sheetTilleggId.
  sheetUtleggId?: string;
  objektId: string;
  vedleggId: string;
  lokalSti: string;
  filnavn: string;
  mimeType: string;
  filstorrelse?: number;
  gpsLat?: number;
  gpsLng?: number;
  gpsAktivert?: boolean;
  /** Redigerbar annotering (2026-10-28): lokalstien til originalen laget er tegnet på. Den
   *  oppføringen kanselleres ikke av denne — originalen må opp og blir `originalUrl`. */
  beholdLokalSti?: string;
  /** Rydd pil-kopi (2026-12-05): forrige utflatede kopi annoteringen erstatter (rå `/uploads/`).
   *  Lagres på køraden (`forrige_url`) og sendes med `settVedleggUrl`. */
  forrigeUrl?: string;
}

type OpplastingFullfortCallback = (
  dokumentId: string,
  dokumentType: "sjekkliste" | "oppgave",
  objektId: string,
  vedleggId: string,
  serverUrl: string,
  opplasting?: FullfortOpplasting,
  // Returnerer true når skjermen tok hendelsen (vedlegget fantes i dens tilstand). Køen sletter
  // ikke en originals lokalfil før SQLite eller en montert skjerm har tatt server-URL-en.
) => boolean | void;

// Funn #2: dedikert callback for tillegg-vedlegg (separat fra den typede
// sjekkliste/oppgave-callbacken over) — så UI kan oppdatere «venter på
// opplasting» → opplastet live, uten å røre eksisterende callback-kontrakt.
type TilleggVedleggFullfortCallback = (
  vedleggId: string,
  serverUrl: string,
) => void;

// U4: samme kontrakt for utlegg-vedlegg (egen kanal, samme signatur).
type UtleggVedleggFullfortCallback = (
  vedleggId: string,
  serverUrl: string,
) => void;

interface OpplastingsKoKontekst {
  leggIKo: (oppforing: NyKoOppforing) => Promise<void>;
  ventende: number;
  totalt: number;
  erAktiv: boolean;
  // D: vedleggId-er som har feilet gjentatte ganger — UI viser «prøver fortsatt».
  feilendeVedleggIder: Set<string>;
  // D: antall ikke-fullførte vedlegg pr. dokument (sjekklisteId/oppgaveId).
  ventendePerDokument: Map<string, number>;
  registrerCallback: (cb: OpplastingFullfortCallback) => () => void;
  registrerTilleggVedleggCallback: (
    cb: TilleggVedleggFullfortCallback,
  ) => () => void;
  registrerUtleggVedleggCallback: (
    cb: UtleggVedleggFullfortCallback,
  ) => () => void;
}

const OpplastingsKoContext = createContext<OpplastingsKoKontekst>({
  leggIKo: async () => {},
  ventende: 0,
  totalt: 0,
  erAktiv: false,
  feilendeVedleggIder: new Set(),
  ventendePerDokument: new Map(),
  registrerCallback: () => () => {},
  registrerTilleggVedleggCallback: () => () => {},
  registrerUtleggVedleggCallback: () => () => {},
});

export function useOpplastingsKo() {
  return useContext(OpplastingsKoContext);
}

const MAKS_FORSOK = 5;

/**
 * V1 (gate 2026-11-13): finnes utlegg-/tillegg-raden kvitteringen hører til, og sedelen dens,
 * fortsatt lokalt? Pull erstatter radene til en sedel med serverens, så en rad som er slettet
 * på web forsvinner også her. Uten id-er kan vi ikke si noe → regnes som at den finnes
 * (prøv igjen, aldri kast et bilde på tynt grunnlag).
 */
function kvitteringsForelderFinnes(
  db: NonNullable<ReturnType<typeof hentDatabase>>,
  oppforing: { sheetUtleggId: string | null; sheetTilleggId: string | null },
): boolean {
  let dagsseddelId: string | undefined;
  if (oppforing.sheetUtleggId) {
    dagsseddelId = db
      .select()
      .from(sheetUtleggLocal)
      .where(eq(sheetUtleggLocal.id, oppforing.sheetUtleggId))
      .all()[0]?.dagsseddelId;
  } else if (oppforing.sheetTilleggId) {
    dagsseddelId = db
      .select()
      .from(sheetTilleggLocal)
      .where(eq(sheetTilleggLocal.id, oppforing.sheetTilleggId))
      .all()[0]?.dagsseddelId;
  } else {
    return true;
  }
  if (!dagsseddelId) return false;
  return (
    db
      .select()
      .from(dagsseddelLocal)
      .where(eq(dagsseddelLocal.id, dagsseddelId))
      .all().length > 0
  );
}
// Antall forsøk før et vedlegg regnes som «vedvarende feilende» og blir synlig i UI.
const FEIL_TERSKEL = 3;

export function OpplastingsKoProvider({ children }: { children: ReactNode }) {
  const { erPaaNettet } = useNettverk();
  const [ventende, settVentende] = useState(0);
  const [totalt, settTotalt] = useState(0);
  const [erAktiv, settErAktiv] = useState(false);
  // vedleggId-er som har feilet gjentatte ganger (D — «prøver fortsatt»).
  const [feilendeVedlegg, settFeilendeVedlegg] = useState<Set<string>>(new Set());
  // Ikke-fullførte vedlegg pr. dokument (D — banner + PDF/Send-advarsel).
  const [ventendePerDokument, settVentendePerDokument] = useState<Map<string, number>>(new Map());
  const prosessererRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Head-of-line-fri backoff: oppføring-id → tidspunkt (ms) den tidligst kan
  // forsøkes igjen. En feilende oppføring hoppes over til ventetiden er ute, så
  // de andre i køen slipper fram. In-memory (nullstilles ved reload — greit,
  // reload re-forsøker uansett). Skiller nett-feil (retry uten tak) fra harde.
  const nesteForsokRef = useRef<Map<string, number>>(new Map());
  const callbacksRef = useRef<Set<OpplastingFullfortCallback>>(new Set());
  // Funn #2: dedikert callback-sett for tillegg-vedlegg.
  const tilleggCallbacksRef = useRef<Set<TilleggVedleggFullfortCallback>>(
    new Set(),
  );
  // U4: dedikert callback-sett for utlegg-vedlegg.
  const utleggCallbacksRef = useRef<Set<UtleggVedleggFullfortCallback>>(
    new Set(),
  );

  const oppdaterTellere = useCallback(() => {
    const db = hentDatabase();
    if (!db) return;
    const ventendeRader = db
      .select()
      .from(opplastingsKo)
      .where(
        or(
          eq(opplastingsKo.status, "venter"),
          eq(opplastingsKo.status, "laster_opp"),
          and(
            eq(opplastingsKo.status, "feilet"),
            lt(opplastingsKo.forsok, MAKS_FORSOK),
          ),
        ),
      )
      .all();
    const totaltRader = db.select().from(opplastingsKo).all();
    settVentende(ventendeRader.length);
    settTotalt(totaltRader.length);
    // D (sentinel b): vedlegg som har feilet gjentatte ganger (nett eller hardt)
    // skal bli SYNLIG — «prøver fortsatt», ikke telle i stillhet. Terskel = 3
    // forsøk. Ikke-fullførte rader (venter/laster_opp/feilet) over terskelen.
    const feilende = new Set<string>();
    const perDokument = new Map<string, number>();
    for (const r of ventendeRader) {
      if ((r.forsok ?? 0) >= FEIL_TERSKEL && r.vedleggId) feilende.add(r.vedleggId);
      // Per-dokument-teller (D): brukes til banner + PDF/Send-advarsel på
      // dokumentnivå. Nøkkel = sjekklisteId ELLER oppgaveId.
      const dokId = r.sjekklisteId ?? r.oppgaveId;
      if (dokId) perDokument.set(dokId, (perDokument.get(dokId) ?? 0) + 1);
    }
    settFeilendeVedlegg(feilende);
    settVentendePerDokument(perDokument);
  }, []);

  // Initialiser tellere ved mount
  useEffect(() => {
    oppdaterTellere();
  }, [oppdaterTellere]);

  const registrerCallback = useCallback((cb: OpplastingFullfortCallback) => {
    callbacksRef.current.add(cb);
    return () => {
      callbacksRef.current.delete(cb);
    };
  }, []);

  const publiserFullfort = useCallback(
    (
      dokumentId: string,
      dokumentType: "sjekkliste" | "oppgave",
      objektId: string,
      vedleggId: string,
      serverUrl: string,
      opplasting?: FullfortOpplasting,
    ): boolean => {
      let tatt = false;
      for (const cb of callbacksRef.current) {
        if (cb(dokumentId, dokumentType, objektId, vedleggId, serverUrl, opplasting) === true) tatt = true;
      }
      return tatt;
    },
    [],
  );

  // Funn #2: registrer/avregistrer tillegg-vedlegg-callback (live UI-oppdatering).
  const registrerTilleggVedleggCallback = useCallback(
    (cb: TilleggVedleggFullfortCallback) => {
      tilleggCallbacksRef.current.add(cb);
      return () => {
        tilleggCallbacksRef.current.delete(cb);
      };
    },
    [],
  );

  // Funn #2: skriv server-URL til lokal vedlegg-rad (vedleggId = lokal rad-id)
  // + publiser til aktive tillegg-callbacks.
  const fullforTilleggVedlegg = useCallback(
    (vedleggId: string, serverUrl: string) => {
      const db = hentDatabase();
      if (db) {
        // Telefontest A funn 2: kalles kun etter serverens bekreftelse → lokalfila slettes
        // straks, så `lokalSti` nulles og `registrert` stemples.
        const naa = Date.now();
        db.update(sheetTilleggVedleggLocal)
          .set({ serverUrl, registrert: naa, lokalSti: null, sistEndretLokalt: naa })
          .where(eq(sheetTilleggVedleggLocal.id, vedleggId))
          .run();
      }
      for (const cb of tilleggCallbacksRef.current) {
        cb(vedleggId, serverUrl);
      }
    },
    [],
  );

  // U4: registrer/avregistrer utlegg-vedlegg-callback (live UI-oppdatering).
  const registrerUtleggVedleggCallback = useCallback(
    (cb: UtleggVedleggFullfortCallback) => {
      utleggCallbacksRef.current.add(cb);
      return () => {
        utleggCallbacksRef.current.delete(cb);
      };
    },
    [],
  );

  // U4: skriv server-URL til lokal utlegg-vedlegg-rad + publiser til callbacks.
  const fullforUtleggVedlegg = useCallback(
    (vedleggId: string, serverUrl: string) => {
      const db = hentDatabase();
      if (db) {
        // Telefontest A funn 2: kalles kun etter serverens bekreftelse → lokalfila slettes
        // straks, så `lokalSti` nulles og `registrert` stemples.
        const naa = Date.now();
        db.update(sheetUtleggVedleggLocal)
          .set({ serverUrl, registrert: naa, lokalSti: null, sistEndretLokalt: naa })
          .where(eq(sheetUtleggVedleggLocal.id, vedleggId))
          .run();
      }
      for (const cb of utleggCallbacksRef.current) {
        cb(vedleggId, serverUrl);
      }
    },
    [],
  );

  // Returnerer `true` hvis server-URL-en faktisk ble skrevet inn i SQLite-blobben
  // for dette vedlegget. Kalleren gater sletting av lokalfila på dette (SQLite
  // overlever ikke reinstall, men er den kilden visningen leser samme-install, og
  // et `false` betyr at korreksjonen ikke landet noe sted lokalt).
  const oppdaterFeltdataVedlegg = useCallback(
    (
      dokumentId: string,
      dokumentType: "sjekkliste" | "oppgave",
      vedleggId: string,
      serverUrl: string,
      opplasting?: FullfortOpplasting,
    ): SqliteUtfall => {
      const db = hentDatabase();
      if (!db) return "ukjent";

      // Hent riktig tabell basert på dokumenttype
      const rader = dokumentType === "sjekkliste"
        ? db.select().from(sjekklisteFeltdata).where(eq(sjekklisteFeltdata.sjekklisteId, dokumentId)).all()
        : db.select().from(oppgaveFeltdata).where(eq(oppgaveFeltdata.oppgaveId, dokumentId)).all();

      if (rader.length === 0) return "ukjent";

      const rad = rader[0]!;
      try {
        const feltVerdier = JSON.parse(rad.feltVerdier) as Record<string, unknown>;
        // Kanonisk traversering (topp-nivå + repeater-rader, begge radformer) — samme funksjoner
        // som skjema-hookene. Returnerer samme referanse når ingenting er endret.
        const ny = anvendOpplasting(feltVerdier, vedleggId, serverUrl, opplasting);
        const endret = ny !== feltVerdier;
        // Bildet ligger nå på serveren: kjent i kladdens basis (skjermen kan være lukket), så en
        // sletting før feltet ble sendt når serveren (runde 40 RETUR 2, lib/vedleggBasis.ts).
        const nyBasis = opplasting?.hendelse === "originalTapt" ? null : kjentVedleggIKladd(rad.basisVedlegg, ny, vedleggId);

        if (endret || nyBasis) {
          const sett = {
            ...(endret ? { feltVerdier: JSON.stringify(ny), erSynkronisert: false } : {}),
            ...(nyBasis ? { basisVedlegg: nyBasis } : {}),
          };
          if (dokumentType === "sjekkliste") {
            db.update(sjekklisteFeltdata).set(sett).where(eq(sjekklisteFeltdata.id, rad.id)).run();
          } else {
            db.update(oppgaveFeltdata).set(sett).where(eq(oppgaveFeltdata.id, rad.id)).run();
          }
        }
        return endret ? "endret" : "uendret";
      } catch (feil) {
        console.warn("Kunne ikke oppdatere feltdata-vedlegg:", feil);
        return "ukjent";
      }
    },
    [],
  );

  // RETUR M1: en LOKAL `originalUrl` uten levende køoppføring (fil manglet, opplasting gitt opp,
  // oppføring borte) flates ut i SQLite og på en montert skjerm — ellers holdes hele feltet unna
  // serveren for alltid. Kjøres ved oppstart og når en oppføring forkastes eller gir opp.
  const ryddForeldreloseOriginaler = useCallback(() => {
    const db = hentDatabase();
    if (!db) return;
    try {
      const levende = new Set(
        db
          .select({ lokalSti: opplastingsKo.lokalSti, status: opplastingsKo.status, forsok: opplastingsKo.forsok })
          .from(opplastingsKo)
          .all()
          .filter((r) => erLevendeOppforing(r.status, r.forsok ?? 0, MAKS_FORSOK))
          .map((r) => r.lokalSti),
      );
      const kilder = [
        { type: "sjekkliste" as const, rader: db.select().from(sjekklisteFeltdata).all().map((r) => ({ id: r.id, dokId: r.sjekklisteId, felt: r.feltVerdier })) },
        { type: "oppgave" as const, rader: db.select().from(oppgaveFeltdata).all().map((r) => ({ id: r.id, dokId: r.oppgaveId, felt: r.feltVerdier })) },
      ];
      for (const { type, rader } of kilder) {
        for (const rad of rader) {
          if (!rad.felt.includes("originalUrl")) continue;
          const { feltVerdier, tapte } = flatUtForeldreloseOriginaler(
            JSON.parse(rad.felt) as Record<string, unknown>,
            levende,
          );
          if (tapte.length === 0) continue;
          const tabell = type === "sjekkliste" ? sjekklisteFeltdata : oppgaveFeltdata;
          db.update(tabell)
            .set({ feltVerdier: JSON.stringify(feltVerdier), erSynkronisert: false })
            .where(eq(tabell.id, rad.id))
            .run();
          console.warn("[KØ] Original kom aldri opp — annotert bilde flates ut så feltet når serveren:", tapte.length);
          for (const lokalSti of tapte) {
            publiserFullfort(rad.dokId, type, "", "", "", { lokalSti, hendelse: "originalTapt" });
          }
        }
      }
    } catch (f) {
      console.warn("[KØ] Opprydding av originaler feilet (ikke-kritisk):", f);
    }
  }, [publiserFullfort]);

  useEffect(() => {
    ryddForeldreloseOriginaler();
  }, [ryddForeldreloseOriginaler]);

  const prosesserNeste = useCallback(async () => {
    console.log("[KØ] prosesserNeste kalt, erPaaNettet:", erPaaNettet, "prosesserer:", prosessererRef.current);
    if (prosessererRef.current || !erPaaNettet) return;
    prosessererRef.current = true;

    // Krav 2 (2026-09-18, kø-frys-runden): flagget nullstilles ÉN gang — i
    // `finally` — så invarianten «flagget er false når prosessering er ferdig»
    // er strukturell, ikke avhengig av at åtte spredte tilordninger alle er
    // korrekte neste gang noen rører fila. Fella: rekursjonen MÅ kalles ETTER at
    // flagget er false, ellers returnerer det rekursive kallet umiddelbart på
    // guarden over. Løsning: veiene som før kalte `prosesserNeste()` inline
    // setter i stedet `skalFortsetteMedNeste = true`, og selve rekursjonen
    // flyttes UT av try-blokken til ETTER finally. Siden en `return` inne i try
    // kjører finally og deretter hopper over koden etter blokken, bruker de
    // rekurserende veiene if/else (ikke tidlig `return`) så kontrollen når
    // finally + rekursjonen. De ikke-rekurserende veiene (ingen DB · alt i
    // backoff/tom kø · total feil i ytre catch) beholder `return`/fall-through
    // og lar flagget stå false uten å rekursere — akkurat som før.
    let skalFortsetteMedNeste = false;

    try {
      settErAktiv(true);

      const db = hentDatabase();
      if (!db) {
        console.log("[KØ] Database ikke tilgjengelig");
        settErAktiv(false);
        return;
      }

      // Kandidater: 'venter' (inkl. nett-feilede, som settes tilbake til venter)
      // ELLER 'feilet' under taket (harde feil). Sortert på forsøk stigende, så
      // ferske oppføringer går FØRST og en gjentatt-feilende sakker bakover
      // (head-of-line-fri). Hent flere så vi kan hoppe over dem i backoff.
      const kandidater = db
        .select()
        .from(opplastingsKo)
        .where(
          or(
            eq(opplastingsKo.status, "venter"),
            and(
              eq(opplastingsKo.status, "feilet"),
              lt(opplastingsKo.forsok, MAKS_FORSOK),
            ),
          ),
        )
        .orderBy(asc(opplastingsKo.forsok))
        .limit(25)
        .all();

      const naa = Date.now();
      const oppforing = kandidater.find(
        (k) => (nesteForsokRef.current.get(k.id) ?? 0) <= naa,
      );

      if (!oppforing) {
        // Ingen klar akkurat nå: enten tom kø, eller alle i backoff. Flagget
        // nullstilles i finally; re-trigger går via setTimeout, ikke rekursjon.
        settErAktiv(kandidater.length > 0);
        if (kandidater.length > 0) {
          const tidligste = Math.min(
            ...kandidater.map((k) => nesteForsokRef.current.get(k.id) ?? 0),
          );
          const ventetid = Math.max(500, tidligste - naa);
          console.log(`[KØ] Alle ${kandidater.length} i backoff — planlegger om ${ventetid}ms`);
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            prosesserNeste().catch((f) => console.error("[KØ] Backoff-retrigger feilet:", f));
          }, ventetid);
        } else {
          console.log("[KØ] Ingen oppføringer i kø");
          settErAktiv(false);
        }
        return;
      }
      // Rydd backoff-markøren — den settes på nytt bare hvis dette forsøket feiler.
      nesteForsokRef.current.delete(oppforing.id);
      console.log("[KØ] Prosesserer:", oppforing.filnavn, "status:", oppforing.status, "forsøk:", oppforing.forsok, "sti:", oppforing.lokalSti.slice(-50));

      // Telefontest A funn 2: en kvittering er ikke levert før serveren har bekreftet raden.
      // Er fila alt lastet opp (serverUrl på køraden) men registreringen ikke bekreftet,
      // prøves bare registreringen igjen — ingen ny opplasting, ingen fil-sjekk.
      const erKvittering = Boolean(oppforing.sheetUtleggId || oppforing.sheetTilleggId);
      const alleredeOpplastet = erKvittering && !!oppforing.serverUrl;

      // Sjekk om lokal fil finnes — ellers slett oppføringen (gammel container/avinstallert)
      const { getInfoAsync } = await import("expo-file-system/legacy");
      const filInfo = alleredeOpplastet
        ? { exists: true }
        : await getInfoAsync(oppforing.lokalSti);
      console.log("[KØ] Fil finnes:", filInfo.exists, oppforing.lokalSti.slice(-50));
      if (!filInfo.exists) {
        // 🔴 Aldri stille: en forkastet oppføring skal si fra (før var dette en
        // console.log — en batch kunne forsvinne uten spor). Fila finnes ikke,
        // så bildet er uansett tapt for denne oppføringen; vi rydder den bort.
        console.warn(
          "[KØ] Forkaster oppføring — lokalfil mangler:",
          oppforing.filnavn,
          oppforing.lokalSti.slice(-50),
        );
        db.delete(opplastingsKo)
          .where(eq(opplastingsKo.id, oppforing.id))
          .run();
        nesteForsokRef.current.delete(oppforing.id);
        oppdaterTellere();
        ryddForeldreloseOriginaler();
        // Fila mangler → hopp til neste (rekursjon etter finally, når flagget er false).
        skalFortsetteMedNeste = true;
      } else {
        // Marker som pågående
        db.update(opplastingsKo)
          .set({ status: "laster_opp" })
          .where(eq(opplastingsKo.id, oppforing.id))
          .run();
        console.log("[KØ] Starter opplasting til:", `${AUTH_CONFIG.apiUrl}/upload`);

        try {
          const resultat = alleredeOpplastet && oppforing.serverUrl
            ? {
                fileUrl: oppforing.serverUrl,
                fileName: oppforing.filnavn,
                fileSize: oppforing.filstorrelse ?? 0,
                fileType: oppforing.mimeType,
              }
            : await lastOppFil(
            oppforing.lokalSti,
            oppforing.filnavn,
            oppforing.mimeType,
            // S1 Fase 1b: bilder (sjekkliste/oppgave) OG timer-kvitteringer → privat/
            // (signatur-KUN). Alle køoppføringer bærer én av disse id-ene.
            Boolean(
              oppforing.sheetTilleggId ||
                oppforing.sheetUtleggId ||
                oppforing.sjekklisteId ||
                oppforing.oppgaveId,
            ),
          );

          console.log("[KØ] Opplasting vellykket:", resultat.fileUrl);

          if (erKvittering) {
            // Telefontest A funn 2: husk server-URL-en på køraden, men marker den IKKE
            // fullført før serveren har bekreftet raden. Feiler registreringen (404 = raden
            // er ikke synket ennå, nett), kastes en OpplastingFeil → catch under setter
            // køraden tilbake til «venter» med serverUrl, og neste forsøk registrerer bare.
            // Lokalfila og den lokale vedleggsraden røres ikke før bekreftelsen.
            if (!alleredeOpplastet) {
              db.update(opplastingsKo)
                .set({ serverUrl: resultat.fileUrl })
                .where(eq(opplastingsKo.id, oppforing.id))
                .run();
            }
            const utfall = await registrerBildeIDatabase({
              sheetUtleggId: oppforing.sheetUtleggId,
              sheetTilleggId: oppforing.sheetUtleggId ? null : oppforing.sheetTilleggId,
              vedleggId: oppforing.vedleggId,
              fileUrl: resultat.fileUrl,
              fileName: resultat.fileName,
              fileSize: resultat.fileSize,
              mimeType: oppforing.mimeType,
              gpsLat: oppforing.gpsLat,
              gpsLng: oppforing.gpsLng,
            });
            // V1 (gate 2026-11-13): 404 er forbigående bare så lenge raden finnes lokalt og
            // venter på push. Er utlegget/tillegget (eller sedelen) slettet — typisk på web,
            // så pull har fjernet raden — blir 404 permanent. Da ryddes køraden og lokalfila
            // som i «lokalfil mangler»-grenen, ellers prøves kvitteringen for alltid.
            if (
              !utfall.ok &&
              utfall.grunn === "ikke_funnet" &&
              !kvitteringsForelderFinnes(db, oppforing)
            ) {
              console.warn(
                "[KØ] Forkaster kvittering — raden finnes ikke lenger lokalt:",
                oppforing.filnavn,
                oppforing.sheetUtleggId ?? oppforing.sheetTilleggId,
              );
              db.delete(opplastingsKo)
                .where(eq(opplastingsKo.id, oppforing.id))
                .run();
              nesteForsokRef.current.delete(oppforing.id);
              await slettLokaltBilde(oppforing.lokalSti);
              oppdaterTellere();
            } else {
            if (!utfall.ok) {
              throw new OpplastingFeil(
                `Kvittering ikke registrert (${utfall.grunn}${utfall.status ? ` ${utfall.status}` : ""})`,
                utfall.grunn === "hard" ? "hard" : "nett",
              );
            }
            db.update(opplastingsKo)
              .set({ status: "fullfort", serverUrl: resultat.fileUrl })
              .where(eq(opplastingsKo.id, oppforing.id))
              .run();
            if (oppforing.sheetUtleggId) {
              fullforUtleggVedlegg(oppforing.vedleggId, resultat.fileUrl);
            } else {
              fullforTilleggVedlegg(oppforing.vedleggId, resultat.fileUrl);
            }
            await slettLokaltBilde(oppforing.lokalSti);
            oppdaterTellere();
            }
          } else {
          // Suksess — oppdater SQLite
          db.update(opplastingsKo)
            .set({
              status: "fullfort",
              serverUrl: resultat.fileUrl,
            })
            .where(eq(opplastingsKo.id, oppforing.id))
            .run();

            // Kappløp-vern (2026-10-22): er dette en FORELDET oppføring — finnes en NYERE
            // oppføring for samme vedlegg (en annotering lagt til etterpå)? Da skal URL-en
            // IKKE skrives; den nyeste vinner. Rydd bort den overflødige lokalfila og la
            // annoteringen skrive når den fullfører. (Dekker vinduet der originalen alt var
            // «laster_opp» da annoteringen kom og derfor ikke ble kansellert ved innlegging.)
            const alleForVedlegg: KoOppforingRef[] = db
              .select({
                id: opplastingsKo.id,
                vedleggId: opplastingsKo.vedleggId,
                status: opplastingsKo.status,
                opprettet: opplastingsKo.opprettet,
              })
              .from(opplastingsKo)
              .where(eq(opplastingsKo.vedleggId, oppforing.vedleggId))
              .all()
              .map((r) => ({ id: r.id, vedleggId: r.vedleggId ?? "", status: r.status ?? "", opprettet: r.opprettet ?? 0 }));
            const egen: KoOppforingRef = {
              id: oppforing.id,
              vedleggId: oppforing.vedleggId,
              status: "fullfort",
              opprettet: oppforing.opprettet ?? 0,
            };
            if (!skalSkriveVedleggUrl(egen, alleForVedlegg)) {
              console.log("[KØ] Kappløp-vern: hopper over URL-skriving for foreldet oppføring (nyere annotering finnes):", oppforing.filnavn);
              // Redigerbar annotering (2026-10-28): var dette originalen et lag er tegnet på, peker
              // vedleggets `originalUrl` på lokalfila — bytt den til server-URL-en (aldri `url`).
              // Server-JSON-en får den med neste lagring av feltet; settVedleggUrl kan bare `url`.
              const dokType = oppforing.oppgaveId ? "oppgave" as const : "sjekkliste" as const;
              const dokId = oppforing.oppgaveId ?? oppforing.sjekklisteId ?? "";
              const original: FullfortOpplasting = { lokalSti: oppforing.lokalSti, hendelse: "original" };
              const iSqlite: SqliteUtfall = dokId
                ? oppdaterFeltdataVedlegg(dokId, dokType, oppforing.vedleggId, resultat.fileUrl, original)
                : "ukjent";
              const skjermTok = dokId
                ? publiserFullfort(dokId, dokType, oppforing.objektId, oppforing.vedleggId, resultat.fileUrl, original)
                : false;
              // M1: lokalfila slettes ikke før SQLite eller en montert skjerm har tatt server-URL-en.
              // Vet vi ikke (ingen SQLite-rad, skjermen lukket), beholdes fila; oppryddingen flater
              // da ut vedlegget i stedet for å la det peke på en død sti.
              if (kanSletteForeldetFil(iSqlite, skjermTok)) {
                await slettLokaltBilde(oppforing.lokalSti);
              } else {
                console.warn("[KØ] Original lastet opp, men ingen tok URL-en — beholder lokalfil:", oppforing.filnavn);
              }
              oppdaterTellere();
            } else {
            // Registrer bildet i server-databasen (images-tabellen)
            registrerBildeIDatabase({
              sjekklisteId: oppforing.sjekklisteId,
              oppgaveId: oppforing.oppgaveId,
              // Idempotens: køen kan retrie samme foto → send vedlegg-id så serveren
              // upserter på den i stedet for å lage en ny rad per forsøk.
              vedleggId: oppforing.vedleggId,
              fileUrl: resultat.fileUrl,
              fileName: resultat.fileName,
              fileSize: resultat.fileSize,
              gpsLat: oppforing.gpsLat,
              gpsLng: oppforing.gpsLng,
              gpsAktivert: oppforing.gpsAktivert ?? true,
            }).catch((f) => console.warn("[KØ] Bilderegistrering feilet (ikke-kritisk):", f));

            // Utled dokumenttype og -ID
            const dokumentType = oppforing.oppgaveId ? "oppgave" as const : "sjekkliste" as const;
            const dokumentId = oppforing.oppgaveId ?? oppforing.sjekklisteId ?? "";

            // Byttes også en lokal originalUrl som peker på samme fil (annotert før originalen
            // rakk å bli vurdert som foreldet — vinduet mellom Ferdig og innleggingen i køen).
            const opplastet: FullfortOpplasting = { lokalSti: oppforing.lokalSti, hendelse: "fullfort" };
            // SQLite (samme-install) → server-JSON (Funn C: også når skjermen er demontert, da
            // når publiserFullfort aldri hooken) → publiser → slett lokalfil. Rekkefølgen bor i
            // fullforVedleggUrl (testet): publiser først ETTER server-patchen, ellers kan en
            // annotering åpnet i vinduet refetche før serveren har stien (oppfølger RETUR svart
            // gjenåpning). Gjelder BEGGE dokumenttyper — samme delte patch, prosedyre velges på type.
            await fullforVedleggUrl({
              harDokument: !!dokumentId,
              oppdaterSqlite: () =>
                oppdaterFeltdataVedlegg(dokumentId, dokumentType, oppforing.vedleggId, resultat.fileUrl, opplastet) === "endret",
              patchServer: () =>
                patchVedleggUrl({
                  dokumentType,
                  dokumentId,
                  objektId: oppforing.objektId,
                  vedleggId: oppforing.vedleggId,
                  url: resultat.fileUrl,
                  filnavn: resultat.fileName,
                  forrigeUrl: oppforing.forrigeUrl ?? undefined,
                }),
              publiser: () => {
                publiserFullfort(dokumentId, dokumentType, oppforing.objektId, oppforing.vedleggId, resultat.fileUrl, opplastet);
              },
              slettLokal: () => slettLokaltBilde(oppforing.lokalSti),
              // Feiler begge — behold fila, så raden fortsatt viser det lokale bildet.
              beholdLokal: () =>
                console.warn("[KØ] URL ikke persistert (SQLite+server feilet) — beholder lokalfil:", oppforing.filnavn),
            });

            oppdaterTellere();
            } // slutt kappløp-vern: skalSkriveVedleggUrl-gren
          } // slutt ikke-kvittering

          // Uansett suksess-gren: prosesser neste (etter finally, når flagget er false).
          skalFortsetteMedNeste = true;
        } catch (feil) {
          // Klassifiser: nett/timeout/5xx = forbigående (retry UTEN tak, tregt
          // byggeplass-nett er normalen); hard 4xx = ugyldig fil/permission (teller
          // mot taket). Ukjent → nett (tryggest: retry, ikke tap).
          const kategori = feil instanceof OpplastingFeil ? feil.kategori : "nett";
          const forsok = (oppforing.forsok ?? 0) + 1;
          const melding = feil instanceof Error ? feil.message : "Ukjent feil";

          // Backoff per oppføring (in-memory) — den feilede hoppes over til
          // ventetiden er ute, køen går videre til andre imens (head-of-line-fri).
          const ventetid = Math.min(Math.pow(2, forsok) * 1000, 30000);
          nesteForsokRef.current.set(oppforing.id, Date.now() + ventetid);

          if (kategori === "hard") {
            console.error("[KØ] Opplasting feilet (hard):", melding, "forsøk:", forsok, "/", MAKS_FORSOK);
            db.update(opplastingsKo)
              .set({ status: "feilet", forsok, feilmelding: melding })
              .where(eq(opplastingsKo.id, oppforing.id))
              .run();
            // Gitt opp: var dette en original et lag er tegnet på, flates vedlegget ut (M1).
            if (forsok >= MAKS_FORSOK) ryddForeldreloseOriginaler();
          } else {
            // Nett: tilbake til 'venter' (alltid re-spørrbar, aldri permanent).
            // `forsok` vokser kun for backoff + synliggjøring av vedvarende feil (D).
            console.warn("[KØ] Opplasting nett-feil (retry uten tak):", melding, "forsøk:", forsok);
            db.update(opplastingsKo)
              .set({ status: "venter", forsok, feilmelding: melding })
              .where(eq(opplastingsKo.id, oppforing.id))
              .run();
          }

          oppdaterTellere();
          // Gå til NESTE klare oppføring (etter finally); den feilede er i backoff.
          skalFortsetteMedNeste = true;
        }
      }
    } catch (feil) {
      console.error("[KØ] Køprosessering feilet helt:", feil);
      settErAktiv(false);
      // Total feil → ingen rekursjon (skalFortsetteMedNeste forblir false),
      // akkurat som før. Sikkerhetsnettet (15s) re-trigger ved behov.
    } finally {
      // ÉN nullstilling, ALLTID — uansett hvilken vei vi forlot blokken.
      prosessererRef.current = false;
    }

    // Rekursjonen kjøres ETTER finally, dvs. etter at flagget er false — ellers
    // ville det rekursive kallet returnert umiddelbart på guarden. Kun veiene
    // som faktisk håndterte en oppføring (fil mangler · suksess · feil) fortsetter.
    if (skalFortsetteMedNeste) {
      prosesserNeste().catch((f) => console.error("[KØ] Neste etter håndtert oppføring feilet:", f));
    }
  }, [erPaaNettet, oppdaterTellere, oppdaterFeltdataVedlegg, publiserFullfort, fullforTilleggVedlegg, fullforUtleggVedlegg, ryddForeldreloseOriginaler]);

  // Start/stopp prosessering basert på nettverkstilstand
  useEffect(() => {
    if (erPaaNettet && ventende > 0) {
      prosesserNeste().catch((f) => console.error("[KØ] prosesserNeste feilet i useEffect:", f));
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [erPaaNettet, ventende, prosesserNeste]);

  // Sikkerhetsnett: periodisk re-trigger hvis køen henger
  useEffect(() => {
    if (!erPaaNettet) return;
    const intervall = setInterval(() => {
      if (ventende > 0 && !prosessererRef.current) {
        console.log("[KØ] Sikkerhetsnett: re-trigger prosessering, ventende:", ventende);
        prosesserNeste().catch((f) => console.error("[KØ] Sikkerhetsnett feilet:", f));
      }
    }, 15000);
    return () => clearInterval(intervall);
  }, [erPaaNettet, ventende, prosesserNeste]);

  // Telefontest A funn 2: synken vekker køen når den har pushet rader — en kvittering som
  // ventet på at raden skulle finnes på serveren, prøves straks i stedet for etter backoff.
  useEffect(
    () =>
      abonnerKoen(() => {
        nesteForsokRef.current.clear();
        if (!prosessererRef.current) {
          prosesserNeste().catch((f) => console.error("[KØ] prosesserNeste feilet fra køtrigger:", f));
        }
      }),
    [prosesserNeste],
  );

  const leggIKo = useCallback(
    async (oppforing: NyKoOppforing) => {
      const db = hentDatabase();
      if (!db) {
        console.error("[KØ] Database ikke tilgjengelig i leggIKo");
        return;
      }

      console.log("[KØ] Legger i kø:", oppforing.filnavn, "sjekkliste:", oppforing.sjekklisteId, "oppgave:", oppforing.oppgaveId, "sti:", oppforing.lokalSti.slice(-50));

      let forrigeUrl = oppforing.forrigeUrl;
      // Kappløp-vern (2026-10-22): annoterer brukeren et kamerabilde før originalen er
      // lastet opp, deler de to oppføringene vedleggId. Kanseller ikke-fullførte,
      // ikke-pågående oppføringer for samme vedlegg FØR den nye settes inn, så den nyeste
      // (annoteringen) vinner. Pågående håndteres av skrive-vakten ved fullføring.
      try {
        const eksisterende: KoOppforingRef[] = db
          .select({
            id: opplastingsKo.id,
            vedleggId: opplastingsKo.vedleggId,
            status: opplastingsKo.status,
            opprettet: opplastingsKo.opprettet,
            lokalSti: opplastingsKo.lokalSti,
            forrigeUrl: opplastingsKo.forrigeUrl,
          })
          .from(opplastingsKo)
          .where(eq(opplastingsKo.vedleggId, oppforing.vedleggId))
          .all()
          .map((r) => ({
            id: r.id,
            vedleggId: r.vedleggId ?? "",
            status: r.status ?? "",
            opprettet: r.opprettet ?? 0,
            lokalSti: r.lokalSti,
            forrigeUrl: r.forrigeUrl,
          }));
        // Rydd pil-kopi: arv forrige kopi fra en eldre oppføring som kanselleres eller blir foreldet.
        forrigeUrl = arvForrigeUrl(oppforing.vedleggId, oppforing.forrigeUrl, eksisterende);
        const kanseller = oppforingerAaKansellere(oppforing.vedleggId, eksisterende, oppforing.beholdLokalSti);
        for (const id of kanseller) {
          db.delete(opplastingsKo).where(eq(opplastingsKo.id, id)).run();
        }
        if (kanseller.length) {
          console.log(`[KØ] Kappløp-vern: kansellerte ${kanseller.length} eldre oppføring(er) for vedlegg ${oppforing.vedleggId}`);
        }
      } catch (f) {
        console.warn("[KØ] Kappløp-dedup feilet (ikke-kritisk):", f);
      }

      try {
        db.insert(opplastingsKo)
          .values({
            id: randomUUID(),
            sjekklisteId: oppforing.sjekklisteId ?? null,
            oppgaveId: oppforing.oppgaveId ?? null,
            sheetTilleggId: oppforing.sheetTilleggId ?? null,
            sheetUtleggId: oppforing.sheetUtleggId ?? null,
            objektId: oppforing.objektId,
            vedleggId: oppforing.vedleggId,
            lokalSti: oppforing.lokalSti,
            filnavn: oppforing.filnavn,
            mimeType: oppforing.mimeType,
            filstorrelse: oppforing.filstorrelse ?? null,
            gpsLat: oppforing.gpsLat ?? null,
            gpsLng: oppforing.gpsLng ?? null,
            gpsAktivert: oppforing.gpsAktivert ?? false,
            forrigeUrl: forrigeUrl ?? null,
            status: "venter",
            forsok: 0,
            opprettet: Date.now(),
          })
          .run();
        console.log("[KØ] Insert OK for", oppforing.filnavn);
      } catch (feil) {
        console.error("[KØ] SQLite INSERT feilet:", feil, "sjekklisteId:", oppforing.sjekklisteId, "oppgaveId:", oppforing.oppgaveId);
        return;
      }

      oppdaterTellere();

      // Start prosessering hvis online
      if (erPaaNettet && !prosessererRef.current) {
        console.log("[KØ] Starter prosessering direkte fra leggIKo");
        prosesserNeste().catch((f) => console.error("[KØ] prosesserNeste feilet fra leggIKo:", f));
      } else {
        console.log("[KØ] Prosessering ikke startet — erPaaNettet:", erPaaNettet, "prosesserer:", prosessererRef.current);
      }
    },
    [erPaaNettet, oppdaterTellere, prosesserNeste],
  );

  return (
    <OpplastingsKoContext.Provider
      value={{
        leggIKo,
        ventende,
        totalt,
        erAktiv,
        feilendeVedleggIder: feilendeVedlegg,
        ventendePerDokument,
        registrerCallback,
        registrerTilleggVedleggCallback,
        registrerUtleggVedleggCallback,
      }}
    >
      {children}
    </OpplastingsKoContext.Provider>
  );
}
