import { mkdtempSync, writeFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import type { Prisma, PrismaClient } from "@sitedoc/db";
import {
  beregnVedleggSletting,
  slettBilderader,
  slettVedleggFiler,
  byggReferansesjekk,
  diskSti,
} from "./vedleggSletting";
import { kollisjonsmerge } from "./kollisjonsmerge";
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
      String.raw`const sletting = beregnVedleggSletting\(\{ eksisterende, merget, sendteFelt: Object\.keys\(innData\), baseVedlegg: input\.baseVedlegg \}\);\s*` +
      String.raw`merget = sletting\.data;\s*await slettBilderader\(tx, \{ ${dok}: input\.id \}, sletting\.slettede\);` +
      String.raw`[\s\S]*?tx\.${tabell}\.update\(\{\s*where: \{ id: input\.id \},\s*data: \{\s*data: merget as Prisma\.InputJsonValue` +
      String.raw`[\s\S]*?slettede: sletting\.slettede,\s*\};\s*\}\);\s*` +
      String.raw`await slettVedleggFiler\(\{ dokumentId: input\.id, slettede, erReferert: byggReferansesjekk\(ctx\.prisma\) \}\);\s*return svar;`,
  ).test(k);

describe("sjekkliste og oppgave sletter via lagringen", () => {
  for (const navn of ["sjekkliste", "oppgave"] as const) {
    it(navn, () => expect(brukerSletting(RUTER[navn], DOK[navn])).toBe(true));
    it(`${navn}: negativkontroll`, () => {
      const k = RUTER[navn];
      const mutanter = [
        k.replace("merget = sletting.data;", ""),
        k.replace("sendteFelt: Object.keys(innData)", "sendteFelt: Object.keys(eksisterende)"),
        k.replace("baseVedlegg: input.baseVedlegg })", "baseVedlegg: Object.fromEntries(Object.keys(innData).map((f) => [f, Object.keys(eksisterende)])) })"),
        k.replace(/await slettBilderader\([^;]*;/, ""),
        k.replace(/await slettVedleggFiler\([^;]*;/, ""),
      ];
      for (const m of mutanter) {
        expect(m).not.toBe(k);
        expect(brukerSletting(m, DOK[navn])).toBe(false);
      }
    });
  }
});
