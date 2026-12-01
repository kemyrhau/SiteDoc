import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * V20 — én kilde for pause (spec timer-pause-en-kilde-spec.md § 3/§ 5, GATET rev. 2).
 *
 * Del 1: enhetstest av PK4-kjernen `vurderRadTimer` (beslutningsmatrisen) — dekker
 * spec-test 3 (interaktiv avvis), 13 (synk skjult fradrag → bærer), 14 (per_km/reise
 * vurderes ikke), 16 (stemmer med ingen → telt), 17 (to bærere → kun-én).
 *
 * Del 2: integrasjonstest av `syncBatch` — Kenneths rad (07:00–16:00, 8,50, pauseMin=0)
 * synket → normaliseres til bærer (pauseMin=30), `timer` urørt, svar `ok`
 * (gate-kriterium 2). ALDRI avvist (eldre app må kunne synke).
 */

vi.mock("../../trpc/tilgangskontroll", () => ({
  // Runde 24 steg 8: medlemsregelen for arbeiderens egne timer måles i arbeider-prosjektvalg.integration.test.ts.
  verifiserArbeiderProsjekter: vi.fn().mockResolvedValue(undefined),
  verifiserProsjekterTilhørerFirma: vi.fn().mockResolvedValue(undefined),
  autoriserAdminForFirma: vi.fn().mockResolvedValue(undefined),
  verifiserProsjektmedlem: vi.fn().mockResolvedValue(undefined),
  hentBrukersOrg: vi.fn(),
  krevBrukersOrg: vi.fn().mockResolvedValue("11111111-1111-1111-1111-111111111111"),
  resolverOrgForEgenTimeføring: vi.fn().mockResolvedValue("11111111-1111-1111-1111-111111111111"),
  verifiserAnsattIFirma: vi.fn().mockResolvedValue(undefined),
  resolverOrgFraInput: vi.fn().mockResolvedValue("11111111-1111-1111-1111-111111111111"),
}));
vi.mock("../../services/timer", () => ({
  krevTimerAktivert: vi.fn().mockResolvedValue(undefined),
  hentEffektivArbeidstid: vi.fn().mockResolvedValue({
    startTid: "07:00",
    sluttTid: "15:00",
    pauseMin: 30,
    dagsnorm: 7.5,
    normKilde: "fast",
    pauseEtterTimer: 4,
    pauseReferanse: "ankomst",
  }),
}));
vi.mock("@sitedoc/db", () => ({
  prisma: {
    // w5 (B10): retting ved attestering krever attesteringsrett; sitedoc_admin har den overalt.
    user: { findUnique: vi.fn().mockResolvedValue({ role: "sitedoc_admin" }) },
    organizationSetting: { findUnique: vi.fn().mockResolvedValue({ reiseLonnsartId: null }) },
    organizationReiseGrense: { findMany: vi.fn().mockResolvedValue([]) },
    reisetidMatrise: { findMany: vi.fn().mockResolvedValue([]) },
    activity: { create: vi.fn().mockResolvedValue({}) },
  },
}));

import {
  dagsseddelRouter,
  vurderRadTimer,
  fordelPauseVedSplitt,
} from "./dagsseddel";

// Felles pausevindu i matrisen: 11:00–11:30 (07:00 start + 4 t, std 30 min).
const VINDU = "11:00";
const STD = 30;

describe("V20/PK4 — vurderRadTimer (beslutningsmatrise)", () => {
  it("test 13: synk, skjult fradrag (07:00–16:00, 8,50, pause 0) → bærer 30, timer urørt", () => {
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: null,
      fraTid: "07:00",
      tilTid: "16:00",
      timer: 8.5,
      pauseMinAngitt: 0,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 30, teller: "baerer", kast: false });
  });

  it("synk: oppgitt pause konsistent (07–15, 7,50, pause 30) → behold 30", () => {
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: "per_time",
      fraTid: "07:00",
      tilTid: "15:00",
      timer: 7.5,
      pauseMinAngitt: 30,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 30, teller: null, kast: false });
  });

  it("synk: ingen pause, ingen fradrag (07–11, 4,00) → pause 0", () => {
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: null,
      fraTid: "07:00",
      tilTid: "11:00",
      timer: 4,
      pauseMinAngitt: 0,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 0, teller: null, kast: false });
  });

  it("test 14: per_km-rad (timer=60) vurderes IKKE mot spennet → pause 0, ingen teller", () => {
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: "per_km",
      fraTid: "07:00",
      tilTid: "15:00",
      timer: 60,
      pauseMinAngitt: 0,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 0, teller: null, kast: false });
  });

  it("test 14b: reiserad (vindu = kjøretid, timer = fullt spenn, pause 0) → stemmer, ingen normalisering", () => {
    // Reise 05:00–06:00, timer 1,00 = fullt spenn (ingen pause). Krysser ikke 11:00-vinduet.
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: null,
      fraTid: "05:00",
      tilTid: "06:00",
      timer: 1,
      pauseMinAngitt: 0,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 0, teller: null, kast: false });
  });

  it("test 16: synk, stemmer med ingen (07–11, 3,25) → skrevet uendret, telt avvik", () => {
    // ORDRE 2026-11-13: 3,50 stemmer nå med pause 30 inne i raden (ny regel) —
    // 3,25 stemmer med verken gammel eller ny formel.
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: null,
      fraTid: "07:00",
      tilTid: "11:00",
      timer: 3.25,
      pauseMinAngitt: 0,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 0, teller: "avvik", kast: false });
  });

  it("test 17: synk, skjult fradrag MEN en annen rad bærer alt → skriv uendret (0), telt", () => {
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: null,
      fraTid: "07:00",
      tilTid: "16:00",
      timer: 8.5,
      pauseMinAngitt: 0,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: true,
    });
    expect(v).toEqual({ pauseMin: 0, teller: "to_baerere", kast: false });
  });

  it("test 3/15: interaktiv ny klient, oppgitt pause 30 men timer=8,00 (inkonsistent) → KAST", () => {
    const v = vurderRadTimer({
      modus: "interaktiv",
      satsEnhet: "per_time",
      fraTid: "07:00",
      tilTid: "15:00",
      timer: 8,
      pauseMinAngitt: 30,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v.kast).toBe(true);
  });

  it("interaktiv ny klient, konsistent (07–15, 7,50, pause 30) → behold, ikke kast", () => {
    const v = vurderRadTimer({
      modus: "interaktiv",
      satsEnhet: "per_time",
      fraTid: "07:00",
      tilTid: "15:00",
      timer: 7.5,
      pauseMinAngitt: 30,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 30, teller: null, kast: false });
  });

  it("interaktiv GAMMEL klient (pause ikke oppgitt), skjult fradrag → bærer, ALDRI kast", () => {
    const v = vurderRadTimer({
      modus: "interaktiv",
      satsEnhet: "per_time",
      fraTid: "07:00",
      tilTid: "15:00",
      timer: 7.5,
      pauseMinAngitt: undefined,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 30, teller: "baerer", kast: false });
  });
});

// ── Del 2: syncBatch-integrasjon (Kenneths rad) ────────────────────────────
const USER = "user-1";
const PROSJEKT = "33333333-3333-3333-3333-333333333333";
const AKTIVITET = "55555555-5555-5555-5555-555555555555";
const LONNSART = "44444444-4444-4444-4444-444444444444";
const RAD = "88888888-8888-8888-8888-888888888888";

let sisteCreateMany: Record<string, unknown>[] = [];
let sisteHodePause: number | null = null;

function lagSyncCtx() {
  const txMock = {
    dailySheet: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({
        id: "sedel-1",
        status: "draft",
        lederKommentar: null,
        attestertVed: null,
        updatedAt: new Date("2026-10-06T10:00:00Z"),
      }),
      update: vi.fn((args: { data: { pauseMin?: number } }) => {
        if (typeof args.data.pauseMin === "number") sisteHodePause = args.data.pauseMin;
        return Promise.resolve({});
      }),
    },
    sheetTimer: {
      aggregate: vi.fn(async () => ({
        _sum: {
          pauseMin: sisteCreateMany.reduce(
            (s, r) => s + ((r.pauseMin as number) ?? 0),
            0,
          ),
        },
      })),
      findMany: vi.fn(async () =>
        sisteCreateMany.map((r) => ({ id: r.id as string, updatedAt: new Date("2026-10-06T10:00:00Z") })),
      ),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn((args: { data: Record<string, unknown>[] }) => {
        sisteCreateMany = args.data;
        return Promise.resolve({ count: args.data.length });
      }),
    },
    sheetTillegg: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
    sheetMachine: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
    sheetUtlegg: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
  };
  const ctx = {
    userId: USER,
    req: { log: { info: vi.fn(), warn: vi.fn() } },
    prisma: { oppmotested: { findMany: vi.fn().mockResolvedValue([]) } },
    prismaTimer: {
      dailySheet: { findUnique: vi.fn().mockResolvedValue(null) },
      aktivitet: {
        findFirst: vi.fn().mockResolvedValue({ id: AKTIVITET }),
        findMany: vi.fn().mockResolvedValue([{ id: AKTIVITET }]),
      },
      lonnsart: {
        findMany: vi.fn().mockResolvedValue([{ id: LONNSART, navn: "Timelønn", satsEnhet: null }]),
      },
      tillegg: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn((arg: unknown) =>
        typeof arg === "function"
          ? (arg as (tx: unknown) => Promise<unknown>)(txMock)
          : Promise.all(arg as Promise<unknown>[]),
      ),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  return { ctx };
}

beforeEach(() => {
  sisteCreateMany = [];
  sisteHodePause = null;
});

describe("V20 syncBatch — Kenneths rad (gate-kriterium 2)", () => {
  it("07:00–16:00, 8,50, pauseMin 0 → skrevet som bærer (30), timer urørt, svar ok, hode = Σ", async () => {
    const { ctx } = lagSyncCtx();
    const caller = dagsseddelRouter.createCaller(ctx);
    const res = await caller.syncBatch({
      sedler: [
        {
          clientUuid: "77777777-7777-7777-7777-777777777777",
          projectId: PROSJEKT,
          aktivitetId: AKTIVITET,
          byggeplassId: null,
          dato: "2026-10-06",
          status: "draft",
          pauseMin: 30, // payload-hode — skal IGNORERES (hodet utledes)
          timer: [
            {
              id: RAD,
              lonnsartId: LONNSART,
              aktivitetId: AKTIVITET,
              timer: 8.5,
              fraTid: "07:00",
              tilTid: "16:00",
              pauseMin: 0,
            },
          ],
          tillegg: [],
        },
      ],
    });
    expect(res.resultater[0]!.resultat).toBe("ok");
    expect(sisteCreateMany).toHaveLength(1);
    const skrevet = sisteCreateMany[0]!;
    expect(skrevet.pauseMin).toBe(30); // normalisert til bærer
    expect(skrevet.timer).toBe(8.5); // ALDRI endret
    expect(sisteHodePause).toBe(30); // PK6: hode = Σ rad
  });
});

// ── Del 3: splitt av bæreren (RETUR 1) ─────────────────────────────────────
describe("V20/RETUR1 — fordelPauseVedSplitt", () => {
  it("bærer 07:00–16:00 splittet ved 12:00 → 07:00–12:00 får 30, 12:00–16:00 får 0", () => {
    const f = fordelPauseVedSplitt(
      [
        { fraTid: "07:00", tilTid: "12:00" },
        { fraTid: "12:00", tilTid: "16:00" },
      ],
      30,
      VINDU, // 11:00 → vinduet 11:00–11:30 ligger i første delrad
    );
    expect(f).toEqual([30, 0]);
  });

  it("original ikke bærer (pause 0) → alle delrader 0", () => {
    const f = fordelPauseVedSplitt(
      [
        { fraTid: "07:00", tilTid: "12:00" },
        { fraTid: "12:00", tilTid: "16:00" },
      ],
      0,
      VINDU,
    );
    expect(f).toEqual([0, 0]);
  });

  it("største overlapp vinner når flere krysser (uavgjort → første)", () => {
    // Vindu 11:00–11:30. Rad A 10:00–11:15 (overlapp 15), rad B 11:15–13:00 (overlapp 15).
    // Uavgjort → første (A).
    const f = fordelPauseVedSplitt(
      [
        { fraTid: "10:00", tilTid: "11:15" },
        { fraTid: "11:15", tilTid: "13:00" },
      ],
      30,
      VINDU,
    );
    expect(f).toEqual([30, 0]);
  });

  it("krysser ingen delrad → bæreren på første rad (invariant bevart)", () => {
    const f = fordelPauseVedSplitt(
      [
        { fraTid: "12:00", tilTid: "14:00" },
        { fraTid: "14:00", tilTid: "16:00" },
      ],
      30,
      VINDU,
    );
    expect(f).toEqual([30, 0]);
  });
});

const SHEET = "99999999-9999-9999-9999-999999999999";
const RAD_ORIG = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function lagSplittCtx(opts: { status: string; eier?: boolean }) {
  const opprettede: Record<string, unknown>[] = [];
  let hode: number | null = null;
  const original = {
    id: RAD_ORIG,
    sheetId: SHEET,
    lonnsartId: LONNSART,
    aktivitetId: AKTIVITET,
    projectId: PROSJEKT,
    externalCostObjectId: null,
    byggeplassId: null,
    fraTid: "07:00",
    tilTid: "16:00",
    timer: 8.5,
    pauseMin: 30, // bæreren
    vehicleId: null,
    attestertStatus: "pending",
    parentRadId: null,
    erReise: false,
    reiseRetning: null,
    reiseOppmotestedId: null,
    reiseKjoretidMin: null,
    reiseAvstandM: null,
    reiseKilde: null,
    reiseRegel: null,
    tidKilde: null,
    reiseAvvik: null,
  };
  const txMock = {
    sheetRadHistorikk: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    // Runde 8: tillegg og utlegg på timeraden følger delen (ingen her).
    sheetTillegg: { findMany: vi.fn().mockResolvedValue([]) },
    sheetUtlegg: { findMany: vi.fn().mockResolvedValue([]) },
    dailySheet: {
      update: vi.fn((args: { data: { pauseMin?: number } }) => {
        if (typeof args.data.pauseMin === "number") hode = args.data.pauseMin;
        return Promise.resolve({});
      }),
    },
    sheetTimer: {
      delete: vi.fn().mockResolvedValue({}),
      create: vi.fn((args: { data: Record<string, unknown> }) => {
        opprettede.push(args.data);
        return Promise.resolve(args.data);
      }),
      // Ordre d2a: første del skrives som oppdatering av originalen (samme id).
      update: vi.fn((args: { data: Record<string, unknown> }) => {
        opprettede.push(args.data);
        return Promise.resolve(args.data);
      }),
      aggregate: vi.fn(async () => ({
        _sum: {
          pauseMin: opprettede.reduce((s, r) => s + ((r.pauseMin as number) ?? 0), 0),
        },
      })),
    },
  };
  const ctx = {
    userId: USER,
    prisma: {
      organizationSetting: {
        findUnique: vi.fn().mockResolvedValue({ tillattRedigerVedAttestering: true }),
      },
    },
    // Runde 8: «Del opp» leser koblede rader på timeraden (ingen her).
    prismaVarelager: { vareforbruk: { findMany: vi.fn().mockResolvedValue([]) } },
    prismaTimer: {
      sheetMachine: { findMany: vi.fn().mockResolvedValue([]) },
      sheetTillegg: { findMany: vi.fn().mockResolvedValue([]) },
      sheetUtlegg: { findMany: vi.fn().mockResolvedValue([]) },
      // Post (7) punkt 1: katalog-firmavakten slår opp lønnsart/aktivitet.
      lonnsart: { findMany: vi.fn().mockResolvedValue([{ id: LONNSART }]) },
      aktivitet: { findMany: vi.fn().mockResolvedValue([{ id: AKTIVITET }]) },
      sheetTimer: {
        findUnique: vi.fn().mockResolvedValue(original),
        findMany: vi.fn().mockResolvedValue([]), // ingen andre rader på dagen
      },
      dailySheet: {
        findUnique: vi.fn().mockResolvedValue({
          id: SHEET,
          organizationId: ORG_SPLITT,
          status: opts.status,
          userId: opts.eier ? USER : "annen-bruker",
          pauseMin: 30,
          dato: new Date("2026-10-06T00:00:00Z"),
        }),
        // touchSedel (etter tx) bumper updatedAt på ctx.prismaTimer.
        update: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn((arg: unknown) =>
        typeof arg === "function"
          ? (arg as (tx: unknown) => Promise<unknown>)(txMock)
          : Promise.all(arg as Promise<unknown>[]),
      ),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  return { ctx, hentOpprettede: () => opprettede, hentHode: () => hode };
}

const ORG_SPLITT = "11111111-1111-1111-1111-111111111111";
const splittNyeRader = [
  { projectId: PROSJEKT, lonnsartId: LONNSART, aktivitetId: AKTIVITET, fraTid: "07:00", tilTid: "12:00", timer: 4.5 },
  { projectId: PROSJEKT, lonnsartId: LONNSART, aktivitetId: AKTIVITET, fraTid: "12:00", tilTid: "16:00", timer: 4 },
];

describe("V20/RETUR1 — splittRad flytter bæreren (RETUR punkt 4)", () => {
  it("leder splittRad: 07:00–12:00 bærer 30 (4,50 t), 12:00–16:00 pause 0, hode 30, én bærer", async () => {
    const { ctx, hentOpprettede, hentHode } = lagSplittCtx({ status: "sent" });
    const caller = dagsseddelRouter.createCaller(ctx);
    await caller.splittRad({ radType: "timer", radId: RAD_ORIG, nyeRader: splittNyeRader });
    const rader = hentOpprettede();
    expect(rader).toHaveLength(2);
    expect(rader[0]!.pauseMin).toBe(30);
    expect(rader[0]!.timer).toBe(4.5);
    expect(rader[1]!.pauseMin).toBe(0);
    expect(rader[1]!.timer).toBe(4);
    expect(rader.filter((r) => (r.pauseMin as number) > 0)).toHaveLength(1); // én bærer
    expect(hentHode()).toBe(30); // PK6
  });

  it("eier splittRadEier (returned): samme bærer-flytting", async () => {
    const { ctx, hentOpprettede, hentHode } = lagSplittCtx({ status: "returned", eier: true });
    const caller = dagsseddelRouter.createCaller(ctx);
    await caller.splittRadEier({ radType: "timer", radId: RAD_ORIG, nyeRader: splittNyeRader });
    const rader = hentOpprettede();
    expect(rader[0]!.pauseMin).toBe(30);
    expect(rader[1]!.pauseMin).toBe(0);
    expect(hentHode()).toBe(30);
  });
});

/**
 * ORDRE 2026-11-13 «pausen trekkes etter 4 ARBEIDStimer» — Kenneth: «Morgen
 * 07:00–10:00 og kveld 16:00–19:00 gir 0 pause og 3,0 t. -> dette kan ikke være
 * rett -> dette er totalt 6 timer arbeid -> her er det krav om 0,5 timer pause».
 * Fasit-radene fra klienten (pausen inne i bærer-raden) gir verken kast
 * (interaktiv) eller avvik (synk), og gamle rader (vindu-formelen) godtas fortsatt.
 */
describe("ORDRE 2026-11-13 — vurderRadTimer godtar ny pauseregel og gamle rader", () => {
  const fasit: Array<[string, string, number, number]> = [
    ["16:00", "19:00", 2.5, 30], // kveld etter morgen 3 t
    ["17:00", "19:00", 1.5, 30], // overtid-delen av samme kveld
    ["16:00", "17:00", 1, 0],
    ["16:45", "22:45", 6, 0], // morgen 07–15 bar pausen
    ["07:00", "13:15", 5.75, 30], // 07:00–13:10, pause kl. 11:00
    ["07:00", "10:30", 3, 30], // firmagrense 2 t → pause i morgenraden
    ["16:00", "18:00", 1.5, 30], // lagret morgen 5 t p0 + kveld 2 t
    ["16:00", "18:00", 2, 0], // 3 t + 2 t → ingen pause
  ];
  for (const [fra, til, timer, pm] of fasit) {
    it(`${fra}–${til} ${timer} t pause ${pm}: interaktiv uten kast, synk uten avvik`, () => {
      for (const modus of ["interaktiv", "sync"] as const) {
        const v = vurderRadTimer({
          modus,
          satsEnhet: null,
          fraTid: fra,
          tilTid: til,
          timer,
          pauseMinAngitt: pm,
          pauseVindu: VINDU,
          standardPauseMin: STD,
          finnesAlleredeBaerer: false,
        });
        expect(v).toEqual({ pauseMin: pm, teller: null, kast: false });
      }
    });
  }

  it("gammel rad med delvis overlapp mot vinduet (11:15–15:00, 3,50, pause 30) godtas fortsatt", () => {
    for (const modus of ["interaktiv", "sync"] as const) {
      const v = vurderRadTimer({
        modus,
        satsEnhet: null,
        fraTid: "11:15",
        tilTid: "15:00",
        timer: 3.5,
        pauseMinAngitt: 30,
        pauseVindu: VINDU,
        standardPauseMin: STD,
        finnesAlleredeBaerer: false,
      });
      expect(v).toEqual({ pauseMin: 30, teller: null, kast: false });
    }
  });

  it("synk uten oppgitt pause, 16:00–19:00 2,5 t (vinduet 11:00 utenfor) → bærer 30 etter ny regel", () => {
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: null,
      fraTid: "16:00",
      tilTid: "19:00",
      timer: 2.5,
      pauseMinAngitt: 0,
      pauseVindu: VINDU,
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 30, teller: "baerer", kast: false });
  });
});

describe("ORDRE 2026-11-14 — reise teller mot 5,5-grensen: serveren godtar dagen", () => {
  // Bekreft dag: 06:00–07:00 reise (1 t) + 07:00–12:00 arbeid (4,5 t, pause 30)
  // + 12:00–13:00 retur. Pausevinduet fra skiftstart 06:00 + 4 t = 10:00.
  it("arbeidsraden 07–12, 4,50, pause 30 (interaktiv) → ikke kast", () => {
    const v = vurderRadTimer({
      modus: "interaktiv",
      satsEnhet: "per_time",
      fraTid: "07:00",
      tilTid: "12:00",
      timer: 4.5,
      pauseMinAngitt: 30,
      pauseVindu: "10:00",
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 30, teller: null, kast: false });
  });

  it("reise-radene (1,00, pause 0) → ikke kast, ingen bærer", () => {
    for (const [fra, til] of [["06:00", "07:00"], ["12:00", "13:00"]] as const) {
      const v = vurderRadTimer({
        modus: "interaktiv",
        satsEnhet: "per_time",
        fraTid: fra,
        tilTid: til,
        timer: 1,
        pauseMinAngitt: 0,
        pauseVindu: "10:00",
        standardPauseMin: STD,
        finnesAlleredeBaerer: true,
      });
      expect(v).toEqual({ pauseMin: 0, teller: null, kast: false });
    }
  });

  it("gammel sedel (07–12, 5,00, pause 0, synk) → intet nytt avvik", () => {
    const v = vurderRadTimer({
      modus: "sync",
      satsEnhet: "per_time",
      fraTid: "07:00",
      tilTid: "12:00",
      timer: 5,
      pauseMinAngitt: 0,
      pauseVindu: "10:00",
      standardPauseMin: STD,
      finnesAlleredeBaerer: false,
    });
    expect(v).toEqual({ pauseMin: 0, teller: null, kast: false });
  });
});
