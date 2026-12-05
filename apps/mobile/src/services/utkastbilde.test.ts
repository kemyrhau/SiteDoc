import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// o13 vedtak A (Kenneth 2026-12-05): et bilde tatt/valgt i «nytt utlegg» går aldri tapt.
// Filsystemet er et minne-kart (samme mønster som offlineTegning.test.ts).
const fs = vi.hoisted(() => ({ store: new Map<string, string>() }));

vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///doc/",
  getInfoAsync: async (sti: string) => ({
    exists: fs.store.has(sti) || [...fs.store.keys()].some((k) => k.startsWith(sti.endsWith("/") ? sti : `${sti}/`)),
  }),
  makeDirectoryAsync: async () => undefined,
  copyAsync: async ({ from, to }: { from: string; to: string }) => {
    const v = fs.store.get(from);
    if (v == null) throw new Error("ENOENT");
    fs.store.set(to, v);
  },
  moveAsync: async ({ from, to }: { from: string; to: string }) => {
    const v = fs.store.get(from);
    if (v == null) throw new Error("ENOENT");
    fs.store.delete(from);
    fs.store.set(to, v);
  },
  deleteAsync: async (sti: string) => {
    fs.store.delete(sti);
  },
  readDirectoryAsync: async (mappe: string) =>
    [...fs.store.keys()].filter((k) => k.startsWith(mappe)).map((k) => k.slice(mappe.length)),
  readAsStringAsync: async (sti: string) => {
    const v = fs.store.get(sti);
    if (v == null) throw new Error("ENOENT");
    return v;
  },
  writeAsStringAsync: async (sti: string, data: string) => {
    fs.store.set(sti, data);
  },
}));

import {
  fjernUtkastbilde,
  hentUtkastbilde,
  lagreUtkastbilde,
  ryddUtkastbilder,
  taUtkastbildeTilRad,
  utkastbildeNokkel,
  UTKASTBILDE_MAKS_ALDER_MS,
} from "./utkastbilde";

const UTKAST = "file:///doc/sitedoc-utkastbilder/";
const BILDER = "file:///doc/sitedoc-bilder/";
const KORT = { byggeplassId: "bp1", externalCostObjectId: null, kortId: "k1" };

beforeEach(() => {
  fs.store.clear();
  fs.store.set("file:///tmp/valgt.jpg", "JPEG");
  fs.store.set("file:///tmp/valgt2.jpg", "JPEG2");
});

describe("utkastbilde — vedtak A", () => {
  it("🔴 bildet valgt i nytt utlegg står etter at vinduet lukkes, og vises igjen på samme kort", async () => {
    const n = utkastbildeNokkel("s1", KORT);
    await lagreUtkastbilde(n, "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-1.jpg", gpsLat: 69 });
    // Vinduet lukkes (X/sveip/avmontering): ingenting kalles. Neste åpning:
    const b = await hentUtkastbilde(n);
    expect(b).toMatchObject({ lokalSti: `${UTKAST}kv-1.jpg`, filnavn: "kv-1.jpg", gpsLat: 69 });
    expect(fs.store.get(`${UTKAST}kv-1.jpg`)).toBe("JPEG");
  });

  it("utkastet er pr. kort: et annet kort på samme dag ser det ikke", async () => {
    await lagreUtkastbilde(utkastbildeNokkel("s1", KORT), "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-1.jpg" });
    expect(await hentUtkastbilde(utkastbildeNokkel("s1", { ...KORT, kortId: "k2" }))).toBeNull();
    expect(await hentUtkastbilde(utkastbildeNokkel("s1"))).toBeNull();
  });

  it("nytt bilde på samme kort erstatter det gamle (gammel fil slettes)", async () => {
    const n = utkastbildeNokkel("s1", KORT);
    await lagreUtkastbilde(n, "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-1.jpg" });
    await lagreUtkastbilde(n, "s1", "file:///tmp/valgt2.jpg", { filnavn: "kv-2.jpg" });
    expect((await hentUtkastbilde(n))?.filnavn).toBe("kv-2.jpg");
    expect(fs.store.has(`${UTKAST}kv-1.jpg`)).toBe(false);
  });

  it("brukeren fjerner bildet: fil og utkast slettes", async () => {
    const n = utkastbildeNokkel("s1", KORT);
    await lagreUtkastbilde(n, "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-1.jpg" });
    await fjernUtkastbilde(n);
    expect(await hentUtkastbilde(n)).toBeNull();
    expect(fs.store.has(`${UTKAST}kv-1.jpg`)).toBe(false);
  });

  it("«Lagre»: bildet flyttes til bildemappa (raden eier det), utkastet slettes", async () => {
    const n = utkastbildeNokkel("s1", KORT);
    const b = await lagreUtkastbilde(n, "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-1.jpg" });
    const kv = await taUtkastbildeTilRad(n, b);
    expect(kv.lokalSti).toBe(`${BILDER}kv-1.jpg`);
    expect(fs.store.get(`${BILDER}kv-1.jpg`)).toBe("JPEG");
    expect(await hentUtkastbilde(n)).toBeNull();
  });

  it("mangler fila, ryddes oppføringen stille", async () => {
    const n = utkastbildeNokkel("s1", KORT);
    await lagreUtkastbilde(n, "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-1.jpg" });
    fs.store.delete(`${UTKAST}kv-1.jpg`);
    expect(await hentUtkastbilde(n)).toBeNull();
  });
});

describe("rydderegel 1 + 3 (orkestrator 2026-12-05)", () => {
  it("1: sedelen finnes ikke lenger lokalt → utkastet slettes", async () => {
    await lagreUtkastbilde(utkastbildeNokkel("borte", KORT), "borte", "file:///tmp/valgt.jpg", { filnavn: "kv-b.jpg" });
    await lagreUtkastbilde(utkastbildeNokkel("s1", KORT), "s1", "file:///tmp/valgt2.jpg", { filnavn: "kv-s.jpg" });
    expect(await ryddUtkastbilder((id) => id === "s1")).toBe(1);
    expect(fs.store.has(`${UTKAST}kv-b.jpg`)).toBe(false);
    expect(await hentUtkastbilde(utkastbildeNokkel("s1", KORT))).not.toBeNull();
  });

  it("3: eldre enn 30 dager → slettes; 29 dager → står", async () => {
    const naa = 100 * UTKASTBILDE_MAKS_ALDER_MS;
    await lagreUtkastbilde(utkastbildeNokkel("s1", KORT), "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-g.jpg" }, naa - UTKASTBILDE_MAKS_ALDER_MS - 1);
    await lagreUtkastbilde(utkastbildeNokkel("s2", KORT), "s2", "file:///tmp/valgt2.jpg", { filnavn: "kv-n.jpg" }, naa - 29 * 24 * 3600_000);
    expect(await ryddUtkastbilder(() => true, naa)).toBe(1);
    expect(fs.store.has(`${UTKAST}kv-g.jpg`)).toBe(false);
    expect(fs.store.has(`${UTKAST}kv-n.jpg`)).toBe(true);
  });

  it("vakt: sendt dag rydder IKKE (bildet overlever sending + Gjenåpne)", async () => {
    // Regelen ser bare på om sedelen finnes og alderen — status er ikke et kriterium.
    await lagreUtkastbilde(utkastbildeNokkel("sendt", KORT), "sendt", "file:///tmp/valgt.jpg", { filnavn: "kv-x.jpg" });
    expect(await ryddUtkastbilder(() => true)).toBe(0);
    expect(fs.store.has(`${UTKAST}kv-x.jpg`)).toBe(true);
  });

  it("fil i utkastmappa uten oppføring slettes; registeret står", async () => {
    await lagreUtkastbilde(utkastbildeNokkel("s1", KORT), "s1", "file:///tmp/valgt.jpg", { filnavn: "kv-1.jpg" });
    fs.store.set(`${UTKAST}foreldrelos.jpg`, "X");
    await ryddUtkastbilder(() => true);
    expect(fs.store.has(`${UTKAST}foreldrelos.jpg`)).toBe(false);
    expect(fs.store.has(`${UTKAST}register.json`)).toBe(true);
    expect(fs.store.has(`${UTKAST}kv-1.jpg`)).toBe(true);
  });
});

// Mobil har ikke komponent-tester: kildevakt på vinduet.
describe("UtleggRadModal bruker utkastet (kildevakt)", () => {
  const kilde = readFileSync(resolve(__dirname, "../components/timer-detalj/UtleggSeksjon.tsx"), "utf8");
  const lukk = kilde.slice(kilde.indexOf("async function lukkOgRyddPending"));
  const lukkKropp = lukk.slice(0, lukk.indexOf("\n  }\n"));

  it("X/sveip sletter ikke utkastbildet", () => {
    expect(lukkKropp).toMatch(/if \(!utkastNokkel && pendingFoto\?\.lokalSti\) await slettLokaltBilde/);
  });
  it("åpning henter utkastet, valg lagrer det, Lagre flytter det, rød X fjerner det", () => {
    expect(kilde).toContain("hentUtkastbilde(utkastNokkel)");
    expect(kilde).toContain("await lagreUtkastbilde(utkastNokkel, sheetId, res.uri");
    expect(kilde).toContain("await taUtkastbildeTilRad(utkastNokkel, pendingFoto)");
    expect(kilde).toContain("if (utkastNokkel) await fjernUtkastbilde(utkastNokkel)");
  });
  it("timersynken kjører rydderegelen", () => {
    const p = readFileSync(resolve(__dirname, "../providers/TimerSyncProvider.tsx"), "utf8");
    expect(p).toContain("await ryddUtkastbilderMotDb()");
  });
});
