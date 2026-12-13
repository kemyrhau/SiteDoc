import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BILDE_MAKS, bildeType, rundeSchema, vedleggUrl } from "../schema";

/**
 * VAKTTEST 2026-12-13 — skjermbilder pr. gjennomgangspunkt, ruten. Kenneth: «det beste er at jeg kan gå
 * gjennom testen punkt for punkt, evt sjekke i et av punktene uavhengig av andre punkter. dette bare for å
 * se -> hva skjedde her» · «jeg har ikke behov for en excelrapport som senere kan åpnes -> kun skjermvisning».
 * Bare bilder, bare fra aktiv runde, bare i lokaltest.
 */

const RÅ = readFileSync(path.join(__dirname, "runde-66-gjennomgang.json"), "utf8");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 7]);
// RIFF-beholder som ikke er WebP (lyd): skal avvises selv om de fire første bytene er like.
const WAVE = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 7]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

describe("VAKTTEST 2026-12-13 vedlegg — ruten", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "testpanel-vedlegg-"));
    await writeFile(path.join(dir, "r66.json"), RÅ);
    await writeFile(path.join(dir, "aktiv.json"), JSON.stringify({ fil: "r66.json" }));
    vi.stubEnv("SITEDOC_TESTPANEL_DIR", dir);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITEDOC_TESTPANEL", "1");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  const rute = () => import("@/app/api/testpanel/vedlegg/route");
  const send = async (nr: string | null, data: Uint8Array | null, punkt?: string) => {
    const form = new FormData();
    if (nr !== null) form.append("nr", nr);
    if (punkt !== undefined) form.append("punkt", punkt);
    if (data) form.append("fil", new Blob([new Uint8Array(data)]), "skjermbilde.png");
    const { POST } = await rute();
    return POST(new Request("http://x/api/testpanel/vedlegg", { method: "POST", body: form }));
  };
  const hent = async (fil: string) => {
    const { GET } = await rute();
    return GET(new Request(`http://x/api/testpanel/vedlegg?fil=${fil}`));
  };
  const mappe = () => path.join(dir, "vedlegg", "r66");

  it("lagrer i den aktive rundens mappe med navn fra serveren, type etter innhold, løpenummer pr. steg", async () => {
    const svar = [await send("1", PNG), await send("1", JPG), await send("2", WEBP), await send("1", PNG)];
    expect(svar.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const navn = await Promise.all(svar.map(async (r) => ((await r.json()) as { fil: string }).fil));
    expect(navn).toEqual(["steg1-1.png", "steg1-2.jpg", "steg2-1.webp", "steg1-3.png"]);
    expect((await readdir(mappe())).sort()).toEqual(["steg1-1.png", "steg1-2.jpg", "steg1-3.png", "steg2-1.webp"]);
    expect(new Uint8Array(await readFile(path.join(mappe(), "steg1-2.jpg")))).toEqual(JPG);
    // Runde-fila røres ikke: agenten fører bildene selv.
    expect(await readFile(path.join(dir, "r66.json"), "utf8")).toBe(RÅ);
  });

  it("punkt oppgitt: navnet bærer steg og punkt, eget løpenummer pr. punkt; ugyldig punkt gir 400", async () => {
    const navn = async (r: Response) => ((await r.json()) as { fil: string }).fil;
    expect(await navn(await send("2", PNG, "3"))).toBe("steg2-p3-1.png");
    expect(await navn(await send("2", JPG, "3"))).toBe("steg2-p3-2.jpg");
    expect(await navn(await send("2", PNG, "1"))).toBe("steg2-p1-1.png");
    expect(await navn(await send("2", PNG))).toBe("steg2-1.png");
    for (const p of ["0", "x", "1.5", "-1"]) expect((await send("2", PNG, p)).status, p).toBe(400);
    expect((await readdir(mappe())).sort()).toEqual(["steg2-1.png", "steg2-p1-1.png", "steg2-p3-1.png", "steg2-p3-2.jpg"]);
    expect((await hent("steg2-p3-2.jpg")).status).toBe(200);
  });

  it("avviser alt som ikke er PNG/JPEG/WebP (svg med script, tekst), for stort, ukjent steg og feil skjema — og skriver ingenting", async () => {
    expect((await send("1", SVG)).status).toBe(415);
    expect((await send("1", new TextEncoder().encode("hei"))).status).toBe(415);
    expect((await send("1", WAVE)).status).toBe(415);
    const stor = new Uint8Array(BILDE_MAKS + 1);
    stor.set(PNG);
    expect((await send("1", stor)).status).toBe(413);
    expect((await send("99", PNG)).status).toBe(404);
    expect((await send("x", PNG)).status).toBe(400);
    expect((await send("0", PNG)).status).toBe(400);
    expect((await send("1", null)).status).toBe(400);
    expect(existsSync(mappe()) ? await readdir(mappe()) : []).toEqual([]);
  });

  it("GET viser bildet inline med nosniff og CSP sandbox", async () => {
    await send("1", PNG);
    const r = await hent("steg1-1.png");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/png");
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(r.headers.get("Content-Security-Policy")).toBe("sandbox");
    expect(r.headers.get("Content-Disposition")).toBe("inline");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
  });

  it("GET slipper aldri ut av mappa og bare gyldige bildenavn", async () => {
    await send("1", PNG);
    await writeFile(path.join(dir, "vedlegg", "hemmelig.png"), PNG);
    for (const navn of ["../r66.json", "..%2Fhemmelig.png", "..%2F..%2Fr66.json", "a%2Fsteg1-1.png", "x.svg", "x.html", "STEG1-1.PNG", "", "%2Fetc%2Fpasswd"]) {
      expect((await hent(navn)).status, navn).toBe(400);
    }
    expect((await hent("steg1-9.png")).status).toBe(404);
  });

  it("GET serverer bare fra den aktive runden", async () => {
    await mkdir(path.join(dir, "vedlegg", "annen"), { recursive: true });
    await writeFile(path.join(dir, "vedlegg", "annen", "steg1-1.png"), PNG);
    await writeFile(path.join(dir, "annen.json"), RÅ);
    expect((await hent("steg1-1.png")).status).toBe(404);
    await writeFile(path.join(dir, "aktiv.json"), JSON.stringify({ fil: "annen.json" }));
    expect((await hent("steg1-1.png")).status).toBe(200);
  });

  it("utenfor lokaltest: 404 på GET og POST, ingen fil skrives", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await send("1", PNG)).status).toBe(404);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITEDOC_TESTPANEL", "0");
    expect((await send("1", PNG)).status).toBe(404);
    expect(existsSync(path.join(dir, "vedlegg"))).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SITEDOC_TESTPANEL", "1");
    await send("1", PNG);
    vi.stubEnv("NEXT_PUBLIC_SITEDOC_TESTPANEL", "0");
    expect((await hent("steg1-1.png")).status).toBe(404);
  });

  it("schema: `bilder` leses løst (ugyldig navn gjør ikke runden ugyldig); vedleggUrl og bildeType", () => {
    const r = JSON.parse(RÅ) as { steg: { gjennomgang: Record<string, unknown>[] }[] };
    r.steg[0]!.gjennomgang[0]!.bilder = [
      { fil: "steg1-1.jpg", tekst: "Klikket Eksporter" },
      { fil: "../ond.svg", tekst: "ugyldig" },
    ];
    expect(rundeSchema.parse(r).steg[0]!.gjennomgang![0]!.bilder).toHaveLength(2);
    expect(vedleggUrl("steg1-1.jpg")).toBe("/api/testpanel/vedlegg?fil=steg1-1.jpg");
    for (const n of ["../ond.svg", "x.svg", "a/b.png", "steg1-1.JPG", "steg 1.png"]) expect(vedleggUrl(n), n).toBeNull();
    expect([bildeType(PNG), bildeType(JPG), bildeType(WEBP), bildeType(SVG), bildeType(WAVE), bildeType(new Uint8Array())]).toEqual([
      "png",
      "jpg",
      "webp",
      null,
      null,
      null,
    ]);
  });
});
