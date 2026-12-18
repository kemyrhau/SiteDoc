import { describe, it, expect, vi } from "vitest";
import sharp from "sharp";
import { bildeNokkel, brennInnLag, inlineBilder, komprimerBilde } from "./bilde-inliner";

/** Lager et ekte PNG med alfakanal (transparent marg) — simulerer annotert bilde. */
async function lagAnnotertPng(): Promise<Buffer> {
  return sharp({
    create: { width: 20, height: 20, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0.4 } },
  })
    .png()
    .toBuffer();
}

/**
 * L7-regresjon: en DWG-SVG med ett mega-path `d`-attributt over libxml2-grensa
 * (`XML_MAX_TEXT_LENGTH` ≈ 10 MB). Uten `{ unlimited: true }` kaster librsvg
 * «Resource limit exceeded … try XML_PARSE_HUGE» → arkiv-PDF med DWG feiler.
 */
function lagMegaPathSvg(dMb: number): Buffer {
  let d = "M 0 0";
  while (d.length < dMb * 1024 * 1024) d += " l 3.5 2.1";
  return Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 1500" width="2000" height="1500">' +
      '<rect width="2000" height="1500" fill="#ffffff"/>' +
      `<path d="${d}" fill="none" stroke="#000" stroke-width="1.5"/></svg>`,
  );
}

describe("komprimerBilde", () => {
  it("flater alfa mot hvit + gir JPEG (ingen alfakanal igjen)", async () => {
    const jpg = await komprimerBilde(await lagAnnotertPng());
    const meta = await sharp(jpg).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.hasAlpha).toBe(false);
  });

  // Egen tidsgrense (ordre 2026-12-11): testen bygger og rendrer en SVG på 11 MB to ganger og bruker
  // ~0,9 s på en ledig maskin. I full `turbo test` med load average ~40 gikk den to ganger over
  // standardgrensa på 5 s (5015 ms) og ble rød uten feil i koden. 30 s gir rom for ~30× treghet.
  it("L7: stor DWG-SVG (mega-path > 10 MB) komprimeres (librsvg-grensa løftet)", { timeout: 30_000 }, async () => {
    const svg = lagMegaPathSvg(11);
    // Negativkontroll: samme buffer UTEN unlimited skal faktisk feile — ellers måler
    // ikke testen noe (grensa må være reell for at fiksen skal bevises).
    await expect(sharp(svg).jpeg().toBuffer()).rejects.toThrow();
    // Fiksen: komprimerBilde åpner SVG med unlimited → lykkes.
    const jpg = await komprimerBilde(svg);
    expect((await sharp(jpg).metadata()).format).toBe("jpeg");
  });
});

describe("inlineBilder", () => {
  it("komprimerer + inliner som data:image/jpeg", async () => {
    const png = await lagAnnotertPng();
    const hent = vi.fn().mockResolvedValue(png);
    const r = await inlineBilder(hent, ["/uploads/a.png"]);
    expect(r.dataUrl.get("/uploads/a.png")).toMatch(/^data:image\/jpeg;base64,/);
    expect(r.manglende).toEqual([]);
  });

  it("henting feiler (null) → filnavn i manglende, aldri stille hull", async () => {
    const r = await inlineBilder(async () => null, ["/uploads/borte.png"]);
    expect(r.dataUrl.size).toBe(0);
    expect(r.manglende).toEqual(["/uploads/borte.png"]);
  });

  it("henting kaster → manglende", async () => {
    const r = await inlineBilder(async () => { throw new Error("404"); }, ["/uploads/x.png"]);
    expect(r.manglende).toEqual(["/uploads/x.png"]);
  });

  it("dedup: samme url flere ganger → hentes én gang", async () => {
    const png = await lagAnnotertPng();
    const hent = vi.fn().mockResolvedValue(png);
    await inlineBilder(hent, ["/uploads/a.png", "/uploads/a.png"]);
    expect(hent).toHaveBeenCalledTimes(1);
  });

  it("ugyldig bilde-bytes → manglende (komprimering kaster)", async () => {
    const r = await inlineBilder(async () => Buffer.from("ikke et bilde"), ["/uploads/rar.png"]);
    expect(r.manglende).toEqual(["/uploads/rar.png"]);
  });
});

describe("A3: laget brennes inn i PDF-kopien (én fil pr. annotert bilde)", () => {
  const grå = () =>
    sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 128, g: 128, b: 128 } } }).jpeg().toBuffer();
  // Rød firkant midt i et lag tegnet på en mindre flate (200×150) — skaleres til bildet.
  const LAG = {
    fabricVersion: "5.3.1",
    bredde: 200,
    hoyde: 150,
    objekter: [{ type: "rect", left: 75, top: 50, width: 50, height: 50, fill: "#ef4444", strokeWidth: 0 }],
  };
  const piksel = async (jpg: Buffer, x: number, y: number) => {
    const { data, info } = await sharp(jpg).raw().toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * info.channels;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  };
  const erRød = ([r, g, b]: number[]) => r! > 180 && g! < 110 && b! < 110;

  it("med lag: rødt der laget er (skalert til bildet), grått utenfor", async () => {
    const jpg = await komprimerBilde(await grå(), LAG);
    expect(erRød(await piksel(jpg, 200, 150))).toBe(true);
    expect(erRød(await piksel(jpg, 20, 20))).toBe(false);
    const meta = await sharp(jpg).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 400, 300]);
  });

  it("negativkontroll: uten lag er midten grå", async () => {
    expect(erRød(await piksel(await komprimerBilde(await grå()), 200, 150))).toBe(false);
  });

  it("stort bilde: nedskaleres til 1600 og laget følger (ingen composite-feil på størrelse)", async () => {
    const stort = await sharp({ create: { width: 3200, height: 2400, channels: 3, background: { r: 128, g: 128, b: 128 } } }).jpeg().toBuffer();
    const jpg = await komprimerBilde(stort, LAG);
    const meta = await sharp(jpg).metadata();
    expect([meta.width, meta.height]).toEqual([1600, 1200]);
    expect(erRød(await piksel(jpg, 800, 600))).toBe(true);
  });

  it("nøkkel = url uten lag, url + lag-hash med lag; ulike lag → ulike nøkler", () => {
    expect(bildeNokkel({ url: "/u/o.jpg" })).toBe("/u/o.jpg");
    const a = bildeNokkel({ url: "/u/o.jpg", lag: LAG });
    const b = bildeNokkel({ url: "/u/o.jpg", lag: { ...LAG, objekter: [] } });
    expect(a).toMatch(/^\/u\/o\.jpg#lag:[0-9a-f]{16}$/);
    expect(a).not.toBe(b);
  });

  it("inlineBilder: samme original med og uten lag → to bilder; samme url+lag dedupliseres", async () => {
    const bytes = await grå();
    const hent = vi.fn().mockResolvedValue(bytes);
    const r = await inlineBilder(hent, ["/u/o.jpg", { url: "/u/o.jpg", lag: LAG }, { url: "/u/o.jpg", lag: LAG }]);
    expect(r.dataUrl.size).toBe(2);
    expect(hent).toHaveBeenCalledTimes(2);
    expect(r.dataUrl.get("/u/o.jpg")).not.toBe(r.dataUrl.get(bildeNokkel({ url: "/u/o.jpg", lag: LAG })));
  });

  it("manglende original med flere lag → url én gang i manglende", async () => {
    const r = await inlineBilder(async () => null, [{ url: "/u/x.jpg", lag: LAG }, { url: "/u/x.jpg" }]);
    expect(r.manglende).toEqual(["/u/x.jpg"]);
  });
});

describe("A5: brennInnLag — zip-kopien i full oppløsning", () => {
  const LAG = {
    fabricVersion: "5.3.1",
    bredde: 200,
    hoyde: 150,
    objekter: [{ type: "rect", left: 75, top: 50, width: 50, height: 50, fill: "#ef4444", strokeWidth: 0 }],
  };
  const lagBilde = (format: "jpeg" | "png") =>
    sharp({ create: { width: 3200, height: 2400, channels: 3, background: { r: 128, g: 128, b: 128 } } })[format]().toBuffer();
  const piksel = async (b: Buffer, x: number, y: number) => {
    const { data, info } = await sharp(b).raw().toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * info.channels;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  };
  const erRød = ([r, g, b]: number[]) => r! > 180 && g! < 110 && b! < 110;

  it("JPEG: full oppløsning beholdes (ingen nedskalering), rødt der laget er, grått utenfor", async () => {
    const { data, format } = await brennInnLag(await lagBilde("jpeg"), LAG);
    const meta = await sharp(data).metadata();
    expect([format, meta.format, meta.width, meta.height]).toEqual(["jpeg", "jpeg", 3200, 2400]);
    expect(erRød(await piksel(data, 1600, 1200))).toBe(true);
    expect(erRød(await piksel(data, 100, 100))).toBe(false);
  });

  it("PNG forblir PNG", async () => {
    const { data, format } = await brennInnLag(await lagBilde("png"), LAG);
    expect([format, (await sharp(data).metadata()).format]).toEqual(["png", "png"]);
    expect(erRød(await piksel(data, 1600, 1200))).toBe(true);
  });
});

describe("EXIF-orientering (gate C 2026-12-05): fotoet rettes før laget brennes inn", () => {
  // 400×300 lagret liggende med EXIF 6 (vis 90° med klokka) → vises 300×400. Laget er tegnet på det
  // RETTEDE fotoet: rød firkant øverst til venstre i 300×400-flaten.
  const LAG = {
    fabricVersion: "5.3.1",
    bredde: 300,
    hoyde: 400,
    objekter: [{ type: "rect", left: 0, top: 0, width: 100, height: 100, fill: "#ef4444", strokeWidth: 0 }],
  };
  const exif6 = () =>
    sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 128, g: 128, b: 128 } } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
  const piksel = async (b: Buffer, x: number, y: number) => {
    const { data, info } = await sharp(b).raw().toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * info.channels;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  };
  const erRød = ([r, g, b]: number[]) => r! > 180 && g! < 110 && b! < 110;

  it("negativkontroll: testbildet bærer faktisk EXIF 6 og er lagret liggende", async () => {
    const meta = await sharp(await exif6()).metadata();
    expect([meta.orientation, meta.width, meta.height]).toEqual([6, 400, 300]);
  });

  it("komprimerBilde (PDF): 300×400, laget øverst til venstre, ikke nederst til høyre", async () => {
    const jpg = await komprimerBilde(await exif6(), LAG);
    const meta = await sharp(jpg).metadata();
    expect([meta.width, meta.height]).toEqual([300, 400]);
    expect(erRød(await piksel(jpg, 50, 50))).toBe(true);
    expect(erRød(await piksel(jpg, 250, 350))).toBe(false);
  });

  it("brennInnLag (zip): 300×400, laget øverst til venstre", async () => {
    const { data } = await brennInnLag(await exif6(), LAG);
    const meta = await sharp(data).metadata();
    expect([meta.width, meta.height]).toEqual([300, 400]);
    expect(erRød(await piksel(data, 50, 50))).toBe(true);
    expect(erRød(await piksel(data, 250, 350))).toBe(false);
  });
});
