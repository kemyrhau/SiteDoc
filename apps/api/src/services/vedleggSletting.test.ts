import { mkdtempSync, writeFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import type { Prisma, PrismaClient } from "@sitedoc/db";
import {
  beregnVedleggSletting,
  etterkommerePrFelt,
  beregnKopiRydding,
  beregnUrlPatchRydding,
  slettBilderader,
  slettKopiBilderader,
  slettVedleggFiler,
  byggReferansesjekk,
  diskSti,
  finnUploadsRot,
} from "./vedleggSletting";
import { kollisjonsmerge } from "./kollisjonsmerge";
import { settUrlPaaVedlegg } from "./vedleggUrl";
import { vedleggIder } from "@sitedoc/shared";

// FASIT (Kenneth 2026-12-05): «jeg sletter bildet -> da skal alle tilhørende bilder slettes fra
// server» og «denne skal virke for alle typer dokumenter». Funn BLD21: slett i tabellrad lot en
// topp-nivå-kopi (fra settVedleggUrl), Image-raden og fila stå.

const V = { id: "v1", type: "bilde", url: "/uploads/privat/a.jpg", originalUrl: "/uploads/privat/o.jpg", filnavn: "a.jpg" };
const W = { id: "v2", type: "bilde", url: "/uploads/privat/b.jpg", filnavn: "b.jpg" };
const rad = (vedlegg: unknown[]) => ({ _radId: "r1", felter: { barn: { verdi: "x", kommentar: "", vedlegg } } });
const ider = (d: unknown) => JSON.stringify(d).match(/"id":"v\d"/g) ?? [];

const alleKjent = (data: Record<string, unknown>, felt: string[]) =>
  Object.fromEntries(felt.map((f) => [f, vedleggIder(data[f])]));

describe("beregnVedleggSletting", () => {
  it("tabellrad: bildet slettes, også topp-nivå-kopien under barnefeltet (BLD21)", () => {
    const eksisterende = { barn: { vedlegg: [V] }, rep: { verdi: [rad([V])] } };
    const merget = { ...eksisterende, rep: { verdi: [rad([])] } };
    const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["rep"], baseVedlegg: { rep: ["v1"] } });
    expect(r.slettede).toEqual([{ id: "v1", stier: ["/uploads/privat/a.jpg", "/uploads/privat/o.jpg"] }]);
    expect(ider(r.data)).toEqual([]);
  });

  it("utenfor tabell: viste bilde og original hører med", () => {
    const eksisterende = { f: { vedlegg: [V, W] } };
    const merget = { f: { vedlegg: [W] } };
    const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["f"], baseVedlegg: { f: ["v1", "v2"] } });
    expect(r.slettede.map((s) => s.id)).toEqual(["v1"]);
    expect(r.slettede[0]?.stier).toContain("/uploads/privat/o.jpg");
    expect(ider(r.data)).toEqual(['"id":"v2"']);
  });

  it("slett rad: bildene i raden slettes", () => {
    const eksisterende = { rep: { verdi: [rad([V])] } };
    const r = beregnVedleggSletting({ eksisterende, merget: { rep: { verdi: [] } }, sendteFelt: ["rep"], baseVedlegg: { rep: ["v1"] } });
    expect(r.slettede.map((s) => s.id)).toEqual(["v1"]);
  });

  it("signert URL i lagret data kanoniseres til rå sti", () => {
    const eksisterende = { f: { vedlegg: [{ ...W, url: "/uploads/privat/b.jpg?exp=1&sig=x" }] } };
    const r = beregnVedleggSletting({ eksisterende, merget: { f: { vedlegg: [] } }, sendteFelt: ["f"], baseVedlegg: { f: ["v2"] } });
    expect(r.slettede[0]?.stier).toEqual(["/uploads/privat/b.jpg"]);
  });

  it("annotering (samme id, ny url) sletter verken bildet eller originalen", () => {
    const eksisterende = { f: { vedlegg: [V] } };
    const merget = { f: { vedlegg: [{ ...V, url: "/uploads/privat/annotert.jpg" }] } };
    const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["f"], baseVedlegg: { f: ["v1"] } });
    expect(r.slettede).toEqual([]);
    expect(JSON.stringify(r.data)).toContain("/uploads/privat/o.jpg");
  });

  describe("negativkontroll vilkår 1 — bare sendte felt, etter mergen", () => {
    it("holdt-tilbake felt (ikke sendt) sletter ingenting", () => {
      const eksisterende = { rep: { verdi: [rad([V])] }, annet: { verdi: "a" } };
      const merget = { ...eksisterende, annet: { verdi: "b" } };
      const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["annet"], baseVedlegg: { annet: [], rep: ["v1"] } });
      expect(r.slettede).toEqual([]);
      expect(r.data).toBe(merget);
    });

    it("bildet mergen bevarte (serverens rad) slettes ikke", () => {
      const eksisterende = { rep: { verdi: [rad([V])] } };
      const r = beregnVedleggSletting({ eksisterende, merget: eksisterende, sendteFelt: ["rep"], baseVedlegg: { rep: ["v1"] } });
      expect(r.slettede).toEqual([]);
    });

    it("bilde flyttet mellom to sendte felt slettes ikke", () => {
      const eksisterende = { a: { vedlegg: [V] }, b: { vedlegg: [] } };
      const merget = { a: { vedlegg: [] }, b: { vedlegg: [V] } };
      const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["a", "b"], baseVedlegg: { a: ["v1"], b: [] } });
      expect(r.slettede).toEqual([]);
    });
  });
});

/**
 * Kontrollør-RETUR (2026-12-05): en stale klient — offline, eller som aldri så bildet en annen la
 * til — sletter ingenting. Ekte `kollisjonsmerge` (som lar innkommende `vedlegg` vinne blindt) +
 * `beregnVedleggSletting` + `slettVedleggFiler`.
 */
describe("spøkelsesplassen: radbilde lagt på toppnivå av settVedleggUrl (runde 40 RETUR 2)", () => {
  // Telefonen holdt tabellfeltet tilbake (lokal url i raden); køens settVedleggUrl fant ikke
  // vedlegget og la det under barnefeltets id på toppnivå. Raden nådde aldri serveren med bildet.
  const eksisterende = { barn: { vedlegg: [V] }, rep: { verdi: [rad([])] } };
  const merget = { ...eksisterende, rep: { verdi: [rad([])] } };
  const etterkommere = { rep: ["barn"] };

  it("🔴 id-en klienten oppga for tabellfeltet slettes også fra spøkelsesplassen", () => {
    const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["rep"], baseVedlegg: { rep: ["v1"] }, etterkommere });
    expect(r.slettede).toEqual([{ id: "v1", stier: ["/uploads/privat/a.jpg", "/uploads/privat/o.jpg"] }]);
    expect(ider(r.data)).toEqual([]);
  });
  it("negativ: stale klient som ikke oppga id-en sletter ikke spøkelseskopien", () => {
    const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["rep"], baseVedlegg: { rep: [] }, etterkommere });
    expect(r.slettede).toEqual([]);
    expect(ider(r.data)).toEqual(['"id":"v1"']);
  });
  it("negativ: bare det sendte feltets egne etterkommere — et annet tabellfelts barn røres ikke", () => {
    const e = { annetBarn: { vedlegg: [V] }, rep: { verdi: [] } };
    const r = beregnVedleggSletting({ eksisterende: e, merget: e, sendteFelt: ["rep"], baseVedlegg: { rep: ["v1"] }, etterkommere: { rep: ["barn"], annen: ["annetBarn"] } });
    expect(r.slettede).toEqual([]);
  });
  it("negativ: uten etterkommere-kartet (som før) står spøkelset", () => {
    const r = beregnVedleggSletting({ eksisterende, merget, sendteFelt: ["rep"], baseVedlegg: { rep: ["v1"] } });
    expect(r.slettede).toEqual([]);
  });
});

describe("etterkommerePrFelt", () => {
  it("barn og barnebarn pr. felt fra parentId", () => {
    expect(etterkommerePrFelt([{ id: "rep" }, { id: "b1", parentId: "rep" }, { id: "b2", parentId: "b1" }, { id: "løs", parentId: null }])).toEqual({ rep: ["b1", "b2"], b1: ["b2"] });
  });
});

describe("stale klient sletter ingenting (RETUR)", () => {
  const P = { id: "p", type: "bilde", url: "/uploads/privat/p.jpg", originalUrl: "/uploads/privat/po.jpg" };
  const R = { id: "r", type: "bilde", url: "/uploads/privat/r.jpg" };
  const kjor = async (args: {
    eksisterende: Record<string, unknown>;
    innData: Record<string, unknown>;
    base: Record<string, unknown> | undefined;
    baseVedlegg: Record<string, string[]> | undefined;
  }) => {
    const merget = args.base
      ? kollisjonsmerge({ eksisterende: args.eksisterende, innData: args.innData, base: args.base, brukerNavn: "B", brukerId: "b", naa: "t", appendOnly: false }).merget
      : { ...args.eksisterende, ...args.innData };
    const r = beregnVedleggSletting({ eksisterende: args.eksisterende, merget, sendteFelt: Object.keys(args.innData), baseVedlegg: args.baseVedlegg });
    const slett = vi.fn(async () => {});
    await slettVedleggFiler({ dokumentId: "d", slettede: r.slettede, erReferert: async () => false, slett, rot: "/rot/uploads" });
    return { slettede: r.slettede, slett };
  };

  it("(a) stale felt med base: A la til P, B (offline, vedlegg []) endrer kommentaren", async () => {
    const { slettede, slett } = await kjor({
      eksisterende: { f: { verdi: "x", kommentar: "", vedlegg: [P] } },
      innData: { f: { verdi: "x", kommentar: "ny", vedlegg: [] } },
      base: { f: "x" },
      baseVedlegg: { f: [] },
    });
    expect(slettede).toEqual([]);
    expect(slett).not.toHaveBeenCalled();
  });

  it("(b) stale felt uten base (eldre app, ingen baseVedlegg)", async () => {
    const { slettede, slett } = await kjor({
      eksisterende: { f: { verdi: "x", kommentar: "", vedlegg: [P] } },
      innData: { f: { verdi: "x", kommentar: "ny", vedlegg: [] } },
      base: undefined,
      baseVedlegg: undefined,
    });
    expect(slettede).toEqual([]);
    expect(slett).not.toHaveBeenCalled();
  });

  it("(c) stale tabellcelle: A la R i raden, B endrer cellen fra et stale bilde", async () => {
    const radMed = (verdi: string, vedlegg: unknown[]) => ({ _radId: "r1", felter: { c: { verdi, kommentar: "", vedlegg } } });
    const { slettede, slett } = await kjor({
      eksisterende: { rep: { verdi: [radMed("x", [R])] } },
      innData: { rep: { verdi: [radMed("y", [])] } },
      base: { rep: [radMed("x", [])] },
      baseVedlegg: { rep: [] },
    });
    expect(slettede).toEqual([]);
    expect(slett).not.toHaveBeenCalled();
  });

  it("negativkontroll: B kjente P og slettet det → P, original og filer slettes", async () => {
    const { slettede, slett } = await kjor({
      eksisterende: { f: { verdi: "x", kommentar: "", vedlegg: [P] } },
      innData: { f: { verdi: "x", kommentar: "", vedlegg: [] } },
      base: { f: "x" },
      baseVedlegg: { f: ["p"] },
    });
    expect(slettede).toEqual([{ id: "p", stier: ["/uploads/privat/p.jpg", "/uploads/privat/po.jpg"] }]);
    expect(slett).toHaveBeenCalledTimes(2);
  });

  it("negativkontroll: stale celle der B kjente R og slettet det → slettes", async () => {
    const radMed = (vedlegg: unknown[]) => ({ _radId: "r1", felter: { c: { verdi: "x", kommentar: "", vedlegg } } });
    const eksisterende = { rep: { verdi: [radMed([R])] } };
    const { slettede } = await kjor({
      eksisterende,
      innData: { rep: { verdi: [radMed([])] } },
      base: { rep: [radMed([R])] },
      baseVedlegg: alleKjent(eksisterende, ["rep"]),
    });
    expect(slettede.map((s) => s.id)).toEqual(["r"]);
  });
});

describe("slettBilderader", () => {
  it("sletter radene for vedlegg-id og stier — bare i dette dokumentet", async () => {
    const deleteMany = vi.fn(async () => ({ count: 2 }));
    const tx = { image: { deleteMany } } as unknown as Prisma.TransactionClient;
    await slettBilderader(tx, { checklistId: "c1" }, [{ id: "v1", stier: ["/uploads/privat/a.jpg", "/uploads/privat/o.jpg"] }]);
    expect(deleteMany).toHaveBeenCalledWith({
      where: {
        checklistId: "c1",
        OR: [{ vedleggId: { in: ["v1"] } }, { fileUrl: { in: ["/uploads/privat/a.jpg", "/uploads/privat/o.jpg"] } }],
      },
    });
  });

  it("ingenting slettet → ingen spørring", async () => {
    const deleteMany = vi.fn();
    await slettBilderader({ image: { deleteMany } } as unknown as Prisma.TransactionClient, { taskId: "t" }, []);
    expect(deleteMany).not.toHaveBeenCalled();
  });
});

describe("slettVedleggFiler (etter commit)", () => {
  const oppsett = () => {
    const rot = realpathSync(mkdtempSync(join(tmpdir(), "vedleggslett-")));
    mkdirSync(join(rot, "privat"));
    for (const f of ["a.jpg", "o.jpg"]) writeFileSync(join(rot, "privat", f), "x");
    return rot;
  };
  const slettet = [{ id: "v1", stier: ["/uploads/privat/a.jpg", "/uploads/privat/o.jpg"] }];

  it("sletter viste bilde og original fra disk og logger dokument, vedlegg og rå sti", async () => {
    const rot = oppsett();
    const logg = vi.spyOn(console, "info").mockImplementation(() => {});
    const ut = await slettVedleggFiler({ dokumentId: "c1", slettede: slettet, erReferert: async () => false, rot });
    expect(ut).toEqual(slettet[0]?.stier);
    expect(existsSync(join(rot, "privat", "a.jpg"))).toBe(false);
    expect(existsSync(join(rot, "privat", "o.jpg"))).toBe(false);
    expect(logg).toHaveBeenCalledWith("[VEDLEGG-SLETT] dokument=c1 vedlegg=v1 sti=/uploads/privat/a.jpg");
    expect(JSON.stringify(logg.mock.calls)).not.toContain("sig=");
    logg.mockRestore();
  });

  it("negativkontroll vilkår 2: fil som fortsatt er referert, slettes ikke", async () => {
    const rot = oppsett();
    const ut = await slettVedleggFiler({
      dokumentId: "c1",
      slettede: slettet,
      erReferert: async (s) => s.endsWith("o.jpg"),
      rot,
    });
    expect(ut).toEqual(["/uploads/privat/a.jpg"]);
    expect(existsSync(join(rot, "privat", "o.jpg"))).toBe(true);
    expect(readFileSync(join(rot, "privat", "o.jpg"), "utf-8")).toBe("x");
  });

  it("sti ut av uploads-roten slettes aldri; manglende fil velter ikke", async () => {
    const slett = vi.fn(async () => {
      throw Object.assign(new Error("borte"), { code: "ENOENT" });
    });
    const ut = await slettVedleggFiler({
      dokumentId: "c1",
      slettede: [{ id: "v1", stier: ["/uploads/../hemmelig", "/uploads/privat/borte.jpg"] }],
      erReferert: async () => false,
      slett,
      rot: "/rot/uploads",
    });
    expect(ut).toEqual([]);
    expect(slett).toHaveBeenCalledTimes(1);
    expect(diskSti("/uploads/../hemmelig", "/rot/uploads")).toBeNull();
    expect(diskSti("/uploads/privat/a.jpg", "/rot/uploads")).toBe("/rot/uploads/privat/a.jpg");
  });
});

describe("byggReferansesjekk", () => {
  const prisma = (antall: number, rader: unknown[]) => {
    const $queryRaw = vi.fn(async (..._a: unknown[]) => rader);
    return { p: { image: { count: vi.fn(async () => antall) }, $queryRaw } as unknown as PrismaClient, $queryRaw };
  };

  it("Image-rad refererer → referert", async () => {
    expect(await byggReferansesjekk(prisma(1, []).p)("/uploads/privat/a.jpg")).toBe(true);
  });
  it("data i en sjekkliste/oppgave refererer → referert; mønsteret escaper _ og %", async () => {
    const { p, $queryRaw } = prisma(0, [{}]);
    expect(await byggReferansesjekk(p)("/uploads/privat/a_b%.jpg")).toBe(true);
    expect($queryRaw.mock.calls[0]?.slice(1)).toEqual(["%/uploads/privat/a\\_b\\%.jpg%", "%/uploads/privat/a\\_b\\%.jpg%"]);
  });
  it("ingen referanse → ikke referert", async () => {
    expect(await byggReferansesjekk(prisma(0, []).p)("/uploads/privat/a.jpg")).toBe(false);
  });
});

/**
 * Rydd pil-kopi (Kenneth 2026-12-05: «ikke ønskelig å lagre to bilder for hver gang»): ny annotering
 * beholder id-en og får ny utflatet `url`; forrige utflatede kopi (U1) ryddes — Image-rad og fil —
 * når klienten kjente den. Originalen (O) røres aldri; første annotering rydder ingenting.
 */
describe("rydd pil-kopi ved ny annotering", () => {
  const O = "/uploads/privat/o.jpg";
  const U1 = "/uploads/privat/u1.jpg";
  const U2 = "/uploads/privat/u2.jpg";
  const U3 = "/uploads/privat/u3.jpg";
  const A = (url: string, originalUrl?: string) => ({ id: "a", type: "bilde", url, ...(originalUrl ? { originalUrl } : {}), filnavn: "a.jpg" });
  const kjor = (args: {
    eksisterende: Record<string, unknown>;
    innData: Record<string, unknown>;
    base?: Record<string, unknown>;
    baseVedlegg?: Record<string, string[]>;
    baseVedleggUrl?: Record<string, string>;
  }) => {
    const merget = args.base
      ? kollisjonsmerge({ eksisterende: args.eksisterende, innData: args.innData, base: args.base, brukerNavn: "B", brukerId: "b", naa: "t", appendOnly: false }).merget
      : { ...args.eksisterende, ...args.innData };
    return beregnKopiRydding({
      eksisterende: args.eksisterende,
      merget,
      sendteFelt: Object.keys(args.innData),
      baseVedlegg: args.baseVedlegg,
      baseVedleggUrl: args.baseVedleggUrl,
    });
  };
  const andre = (url: string) => ({
    eksisterende: { f: { verdi: null, vedlegg: [A(U1, O)] } },
    innData: { f: { verdi: null, vedlegg: [A(url, O)] } },
    base: { f: null },
    baseVedlegg: { f: ["a"] },
  });

  it("ny annotering rydder forrige kopi (gjennom ekte kollisjonsmerge)", () => {
    expect(kjor({ ...andre(U2), baseVedleggUrl: { a: U1 } })).toMatchObject([{ id: "a", stier: [U1] }]);
  });
  it("negativkontroll: samme url som før (ingen ny annotering) rydder ingenting", () => {
    expect(kjor({ ...andre(U1), baseVedleggUrl: { a: U1 } })).toEqual([]);
  });

  it("første annotering rydder ingenting — forrige url er originalen", () => {
    const r = kjor({
      eksisterende: { f: { vedlegg: [A(O)] } },
      innData: { f: { vedlegg: [A(U1, O)] } },
      baseVedlegg: { f: ["a"] },
      baseVedleggUrl: { a: O },
    });
    expect(r).toEqual([]);
  });
  it("negativkontroll: andre annotering med samme form rydder", () => {
    const r = kjor({
      eksisterende: { f: { vedlegg: [A(U1, O)] } },
      innData: { f: { vedlegg: [A(U2, O)] } },
      baseVedlegg: { f: ["a"] },
      baseVedleggUrl: { a: U1 },
    });
    expect(r).toMatchObject([{ id: "a", stier: [U1] }]);
  });

  it("originalen står: en kjent url lik originalen ryddes aldri, heller ikke ved byttet original", () => {
    expect(kjor({ ...andre(U2), baseVedleggUrl: { a: O } })).toEqual([]);
    // Ny original (nytt bilde, ikke annotering) → ikke vår sak.
    const r = kjor({
      eksisterende: { f: { vedlegg: [A(U1, O)] } },
      innData: { f: { vedlegg: [A(U2, "/uploads/privat/ny-o.jpg")] } },
      baseVedlegg: { f: ["a"] },
      baseVedleggUrl: { a: U1 },
    });
    expect(r).toEqual([]);
  });
  it("negativkontroll: samme original og kjent kopi ≠ original → kopien ryddes, aldri O", () => {
    const r = kjor({ ...andre(U2), baseVedleggUrl: { a: U1 } });
    expect(r.flatMap((x) => x.stier)).not.toContain(O);
    expect(r.flatMap((x) => x.stier)).toContain(U1);
  });

  it("stale klient rydder ingenting: uten url-basis (eldre app), og uten id i baseVedlegg", () => {
    expect(kjor({ ...andre(U2) })).toEqual([]);
    expect(kjor({ ...andre(U2), baseVedlegg: undefined, baseVedleggUrl: { a: U1 } })).toEqual([]);
    expect(kjor({ ...andre(U2), baseVedlegg: { f: [] }, baseVedleggUrl: { a: U1 } })).toEqual([]);
  });
  it("stale klient: A annoterte til U2 mens B (som kjente U1) annoterte til U3 — A sin U2 ryddes aldri", () => {
    const eksisterende = { f: { verdi: null, vedlegg: [A(U2, O)] } };
    const r = kjor({ eksisterende, innData: { f: { verdi: null, vedlegg: [A(U3, O)] } }, base: { f: null }, baseVedlegg: { f: ["a"] }, baseVedleggUrl: { a: U1 } });
    expect(r.flatMap((x) => x.stier)).not.toContain(U2);
    // B sender uendret bilde (U1) uten å vite om U2: ingenting ryddes.
    const r2 = kjor({ eksisterende, innData: { f: { verdi: "ny", vedlegg: [A(U1, O)] } }, base: { f: null }, baseVedlegg: { f: ["a"] }, baseVedleggUrl: { a: U1 } });
    expect(r2).toEqual([]);
  });
  it("negativkontroll: url-basis tatt fra serveren (U2) ville ryddet en annens kopi", () => {
    const eksisterende = { f: { verdi: null, vedlegg: [A(U2, O)] } };
    const r = kjor({ eksisterende, innData: { f: { verdi: null, vedlegg: [A(U3, O)] } }, base: { f: null }, baseVedlegg: { f: ["a"] }, baseVedleggUrl: { a: U2 } });
    expect(r).toMatchObject([{ id: "a", stier: [U2] }]);
  });

  it("referert fil: står den forrige url-en fortsatt i dokumentet (kopi i annet felt), ryddes den ikke", () => {
    const r = kjor({
      eksisterende: { f: { vedlegg: [A(U1, O)] }, kopi: { vedlegg: [A(U1, O)] } },
      innData: { f: { vedlegg: [A(U2, O)] } },
      baseVedlegg: { f: ["a"] },
      baseVedleggUrl: { a: U1 },
    });
    expect(r).toEqual([]);
  });
  it("referert fil: referert et annet sted i databasen → fila står; negativkontroll: ikke referert → slettes", async () => {
    const rot = realpathSync(mkdtempSync(join(tmpdir(), "piltkopi-")));
    mkdirSync(join(rot, "privat"));
    for (const f of ["o.jpg", "u1.jpg", "u2.jpg"]) writeFileSync(join(rot, "privat", f), "x");
    const ryddet = kjor({ ...andre(U2), baseVedleggUrl: { a: U1 } });
    const logg = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await slettVedleggFiler({ dokumentId: "c1", slettede: ryddet, erReferert: async () => true, rot })).toEqual([]);
    expect(existsSync(join(rot, "privat", "u1.jpg"))).toBe(true);
    expect(await slettVedleggFiler({ dokumentId: "c1", slettede: ryddet, erReferert: async () => false, rot })).toEqual([U1]);
    expect(existsSync(join(rot, "privat", "u1.jpg"))).toBe(false);
    expect(existsSync(join(rot, "privat", "o.jpg"))).toBe(true);
    expect(existsSync(join(rot, "privat", "u2.jpg"))).toBe(true);
    expect(logg).toHaveBeenCalledWith(`[VEDLEGG-SLETT] dokument=c1 vedlegg=a sti=${U1}`);
    logg.mockRestore();
  });

  it("signert url i klientens basis kanoniseres til rå sti", () => {
    expect(kjor({ ...andre(U2), baseVedleggUrl: { a: `${U1}?exp=1&sig=abc` } })).toMatchObject([{ id: "a", stier: [U1] }]);
  });

  it("tabellcelle: forrige kopi i en rad ryddes", () => {
    const r = kjor({
      eksisterende: { rep: { verdi: [rad([A(U1, O)])] } },
      innData: { rep: { verdi: [rad([A(U2, O)])] } },
      baseVedlegg: { rep: ["a"] },
      baseVedleggUrl: { a: U1 },
    });
    expect(r).toMatchObject([{ id: "a", stier: [U1] }]);
  });
});

describe("rydd pil-kopi på telefonen (settVedleggUrl)", () => {
  // Telefonen synker ikke feltet med lokal url; den nye annoteringen når serveren via køens
  // settVedleggUrl. Køraden husker forrige kopi (forrigeUrl).
  const O = "/uploads/privat/o.jpg";
  const U1 = "/uploads/privat/u1.jpg";
  const U2 = "/uploads/privat/u2.jpg";
  const A = (url: string, originalUrl?: string) => ({ id: "a", type: "bilde", url, ...(originalUrl ? { originalUrl } : {}), filnavn: "a.jpg" });
  const patch = (foer: Record<string, unknown>, forrigeUrl: string | undefined, nyUrl = U2) => {
    const etter = JSON.parse(JSON.stringify(foer)) as Record<string, unknown>;
    settUrlPaaVedlegg(etter, "a", nyUrl, "a.jpg");
    return beregnUrlPatchRydding({ foer, etter, vedleggId: "a", forrigeUrl, nyUrl });
  };
  const foer = { f: { verdi: null, vedlegg: [A(U1, O)] } };

  it("ny annotering rydder forrige kopi", () => {
    expect(patch(foer, U1)).toMatchObject([{ id: "a", stier: [U1] }]);
  });
  it("signert forrigeUrl kanoniseres", () => {
    expect(patch(foer, `${U1}?exp=1&sig=x`)).toMatchObject([{ id: "a", stier: [U1] }]);
  });
  it("uten forrigeUrl (eldre app, første annotering) ryddes ingenting", () => {
    expect(patch(foer, undefined)).toEqual([]);
  });
  it("stale kø-rad: serveren har en annen url nå (en annen annoterte) → ingenting", () => {
    expect(patch({ f: { verdi: null, vedlegg: [A("/uploads/privat/annen.jpg", O)] } }, U1)).toEqual([]);
  });
  it("forrigeUrl er originalen → ingenting (originalen røres aldri)", () => {
    expect(patch({ f: { verdi: null, vedlegg: [A(O, O)] } }, O)).toEqual([]);
  });
  it("uten originalUrl på serveren → ingenting (ikke en redigerbar annotering)", () => {
    expect(patch({ f: { verdi: null, vedlegg: [A(U1)] } }, U1)).toEqual([]);
  });
  it("samme url som den nye → ingenting", () => {
    expect(patch(foer, U1, U1)).toEqual([]);
  });
  it("kopien er fortsatt referert et annet sted i dokumentet → ingenting", () => {
    const delt = { f: { verdi: null, vedlegg: [A(U1, O)] }, g: { verdi: null, vedlegg: [{ id: "b", type: "bilde", url: U1 }] } };
    expect(patch(delt, U1)).toEqual([]);
  });
  it("vedlegget finnes ikke på serveren → ingenting", () => {
    expect(patch({ f: { verdi: null, vedlegg: [] } }, U1)).toEqual([]);
  });
  it("ikke-rå forrigeUrl (lokal fil) → ingenting", () => {
    expect(patch(foer, "file:///lokal.jpg")).toEqual([]);
  });
});

describe("slettKopiBilderader", () => {
  it("🔴 vedleggets egen rad på kopien FLYTTES til ny url (A6: bildet blir i Bilder-modulen), resten slettes", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const deleteMany = vi.fn(async () => ({ count: 0 }));
    const tx = { image: { updateMany, deleteMany } } as unknown as Prisma.TransactionClient;
    const ryddet = [{ id: "a", stier: ["/uploads/privat/u1.jpg"], nyUrl: "/uploads/privat/o.jpg" }];
    expect(await slettKopiBilderader(tx, { taskId: "t1" }, ryddet)).toBe(0);
    expect(updateMany).toHaveBeenCalledWith({
      where: { taskId: "t1", vedleggId: "a", fileUrl: { in: ["/uploads/privat/u1.jpg"] } },
      data: { fileUrl: "/uploads/privat/o.jpg" },
    });
    expect(updateMany.mock.invocationCallOrder[0]).toBeLessThan(deleteMany.mock.invocationCallOrder[0]!);
  });
  it("beregnKopiRydding gir vedleggets nye url (gammel modell → ny: url tilbake til originalen)", () => {
    const vedlegg = (url: string) => [{ id: "x", url, originalUrl: "/uploads/privat/o.jpg", annotering: {} }];
    const ryddet = beregnKopiRydding({
      eksisterende: { f: { vedlegg: vedlegg("/uploads/privat/u0.jpg") } },
      merget: { f: { vedlegg: vedlegg("/uploads/privat/o.jpg?exp=1&sig=s") } },
      sendteFelt: ["f"],
      baseVedlegg: { f: ["x"] },
      baseVedleggUrl: { x: "/uploads/privat/u0.jpg" },
    });
    expect(ryddet).toEqual([{ id: "x", stier: ["/uploads/privat/u0.jpg"], nyUrl: "/uploads/privat/o.jpg" }]);
  });
  it("sletter bare på fileUrl i dette dokumentet — aldri på vedleggId (gjeldende rad)", async () => {
    const deleteMany = vi.fn(async () => ({ count: 1 }));
    const tx = { image: { deleteMany } } as unknown as Prisma.TransactionClient;
    expect(await slettKopiBilderader(tx, { taskId: "t1" }, [{ id: "a", stier: ["/uploads/privat/u1.jpg"] }])).toBe(1);
    expect(deleteMany).toHaveBeenCalledWith({ where: { taskId: "t1", fileUrl: { in: ["/uploads/privat/u1.jpg"] } } });
    expect(JSON.stringify(deleteMany.mock.calls)).not.toContain("vedleggId");
  });
  it("ingenting ryddet → ingen spørring", async () => {
    const deleteMany = vi.fn();
    const tx = { image: { deleteMany } } as unknown as Prisma.TransactionClient;
    expect(await slettKopiBilderader(tx, { checklistId: "c" }, [])).toBe(0);
    expect(deleteMany).not.toHaveBeenCalled();
  });
});

// Kildevakt: begge lagringsveiene bruker slettingen — etter mergen, i transaksjonen, filer etter commit.
const utenKommentarer = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const RUTER = {
  sjekkliste: utenKommentarer(readFileSync(join(__dirname, "../routes/sjekkliste.ts"), "utf-8")),
  oppgave: utenKommentarer(readFileSync(join(__dirname, "../routes/oppgave.ts"), "utf-8")),
};
const DOK = { sjekkliste: ["checklist", "checklistId"], oppgave: ["task", "taskId"] } as const;
const brukerSletting = (k: string, [tabell, dok]: readonly [string, string]) =>
  new RegExp(
    String.raw`const \{ svar, slettede \} = await ctx\.prisma\.\$transaction\([\s\S]*?kollisjonsmerge\(` +
      String.raw`[\s\S]*?merget = \{ \.\.\.eksisterende, \.\.\.innData \};\s*\}\s*` +
      String.raw`const sletting = beregnVedleggSletting\(\{ eksisterende, merget, sendteFelt: Object\.keys\(innData\), baseVedlegg: input\.baseVedlegg, etterkommere: etterkommerePrFelt\(${tabell === "task" ? String.raw`oppgave\.template\?\.objects \?\? \[\]` : String.raw`sjekkliste\.template\.objects`}\) \}\);\s*` +
      String.raw`merget = sletting\.data;\s*await slettBilderader\(tx, \{ ${dok}: input\.id \}, sletting\.slettede\);\s*` +
      String.raw`const ryddet = beregnKopiRydding\(\{ eksisterende, merget, sendteFelt: Object\.keys\(innData\), baseVedlegg: input\.baseVedlegg, baseVedleggUrl: input\.baseVedleggUrl \}\);\s*` +
      String.raw`await slettKopiBilderader\(tx, \{ ${dok}: input\.id \}, ryddet\);` +
      String.raw`[\s\S]*?tx\.${tabell}\.update\(\{\s*where: \{ id: input\.id \},\s*data: \{\s*data: merget as Prisma\.InputJsonValue` +
      String.raw`[\s\S]*?slettede: \[\.\.\.sletting\.slettede, \.\.\.ryddet\],\s*\};\s*\}\);\s*` +
      String.raw`await slettVedleggFiler\(\{ dokumentId: input\.id, slettede, erReferert: byggReferansesjekk\(ctx\.prisma\) \}\);\s*return svar;`,
  ).test(k);

describe("sjekkliste og oppgave sletter via lagringen", () => {
  for (const navn of ["sjekkliste", "oppgave"] as const) {
    it(navn, () => expect(brukerSletting(RUTER[navn], DOK[navn])).toBe(true));
    it(`${navn}: malobjektene hentes med parentId (spøkelsesplassen)`, () => {
      const valg = "objects: { select: { id: true, label: true, type: true, config: true, parentId: true } }";
      const k = RUTER[navn];
      expect(k.slice(0, k.indexOf("const sletting = beregnVedleggSletting"))).toContain(valg);
    });
    it(`${navn}: negativkontroll`, () => {
      const k = RUTER[navn];
      const mutanter = [
        k.replace("merget = sletting.data;", ""),
        k.replace("sendteFelt: Object.keys(innData)", "sendteFelt: Object.keys(eksisterende)"),
        k.replace(/, etterkommere: etterkommerePrFelt\([^)]*\)/, ""),
        k.replace("baseVedlegg: input.baseVedlegg, etterkommere", "baseVedlegg: Object.fromEntries(Object.keys(innData).map((f) => [f, Object.keys(eksisterende)])), etterkommere"),
        k.replace(/await slettBilderader\([^;]*;/, ""),
        k.replace(/await slettVedleggFiler\([^;]*;/, ""),
        k.replace(/await slettKopiBilderader\([^;]*;/, ""),
        k.replace("baseVedleggUrl: input.baseVedleggUrl })", "baseVedleggUrl: undefined })"),
        k.replace("[...sletting.slettede, ...ryddet]", "sletting.slettede"),
      ];
      for (const m of mutanter) {
        expect(m).not.toBe(k);
        expect(brukerSletting(m, DOK[navn])).toBe(false);
      }
    });
  }
});

// Kildevakt: settVedleggUrl rydder i transaksjonen (Image-rader på fileUrl) og filer etter commit.
const ryddVedPatch = (k: string, [tabell, dok]: readonly [string, string]) =>
  new RegExp(
    String.raw`settVedleggUrl: protectedProcedure[\s\S]*?forrigeUrl: z\.string\(\)\.min\(1\)\.max\(2000\)\.optional\(\),` +
      String.raw`[\s\S]*?const \{ erstattet, ryddet \} = await ctx\.prisma\.\$transaction\(` +
      String.raw`[\s\S]*?const erstattet = settUrlPaaVedlegg\(` +
      String.raw`[\s\S]*?const ryddet = beregnUrlPatchRydding\(\{\s*foer: \(fersk\.data \?\? \{\}\) as Record<string, unknown>,\s*etter: data,\s*vedleggId: input\.vedleggId,\s*forrigeUrl: input\.forrigeUrl,\s*nyUrl: input\.url,\s*\}\);` +
      String.raw`\s*await tx\.${tabell}\.update\(\{\s*where: \{ id: input\.id \},\s*data: \{ data: data as Prisma\.InputJsonValue \},\s*\}\);` +
      String.raw`\s*await slettKopiBilderader\(tx, \{ ${dok}: input\.id \}, ryddet\);\s*return \{ erstattet, ryddet \};\s*\}\);` +
      String.raw`\s*await slettVedleggFiler\(\{ dokumentId: input\.id, slettede: ryddet, erReferert: byggReferansesjekk\(ctx\.prisma\) \}\);` +
      String.raw`\s*return \{ ok: true, erstattet \};`,
  ).test(k);

describe("sjekkliste og oppgave rydder pil-kopi i settVedleggUrl", () => {
  for (const navn of ["sjekkliste", "oppgave"] as const) {
    it(navn, () => expect(ryddVedPatch(RUTER[navn], DOK[navn])).toBe(true));
    it(`${navn}: negativkontroll`, () => {
      const k = RUTER[navn];
      const i = k.indexOf("settVedleggUrl: protectedProcedure");
      const fra = (a: string | RegExp, b: string) => k.slice(0, i) + k.slice(i).replace(a, b);
      const mutanter = [
        fra("forrigeUrl: input.forrigeUrl,", "forrigeUrl: undefined,"),
        fra(/await slettKopiBilderader\([^;]*;/, ""),
        fra(/await slettVedleggFiler\([^;]*;/, ""),
        fra("etter: data,", "etter: {},"),
        fra("forrigeUrl: z.string().min(1).max(2000).optional(),", ""),
      ];
      for (const m of mutanter) {
        expect(m).not.toBe(k);
        expect(ryddVedPatch(m, DOK[navn])).toBe(false);
      }
    });
  }
});

describe("finnUploadsRot — web-prosessen finner API-ets filer (runde 40 steg 6/7/11)", () => {
  it("🔴 cwd apps/web uten egen uploads → apps/api/uploads", () => {
    const rot = realpathSync(mkdtempSync(join(tmpdir(), "uploadsrot-")));
    mkdirSync(join(rot, "apps", "web"), { recursive: true });
    mkdirSync(join(rot, "apps", "api", "uploads"), { recursive: true });
    expect(finnUploadsRot(join(rot, "apps", "web"))).toBe(join(rot, "apps", "api", "uploads"));
  });
  it("egen uploads (Docker-volum, API-prosessen) vinner", () => {
    const rot = realpathSync(mkdtempSync(join(tmpdir(), "uploadsrot-")));
    mkdirSync(join(rot, "apps", "web", "uploads"), { recursive: true });
    mkdirSync(join(rot, "apps", "api", "uploads"), { recursive: true });
    expect(finnUploadsRot(join(rot, "apps", "web"))).toBe(join(rot, "apps", "web", "uploads"));
    expect(finnUploadsRot(join(rot, "apps", "api"))).toBe(join(rot, "apps", "api", "uploads"));
  });
});
