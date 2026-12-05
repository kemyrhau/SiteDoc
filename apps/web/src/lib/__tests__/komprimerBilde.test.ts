// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { komprimerBilde, erKomprimerbartBilde } from "../komprimerBilde";

// jsdom har verken createImageBitmap eller canvas-koding: begge mockes. Koderen gir
// størrelse proporsjonal med kvaliteten (0,8 → 800 KB), så løkken må trinne ned.
let tegnet: number[] = [];
let lerret: { width: number; height: number } | null = null;
const bitmap = (w: number, h: number) => ({ width: w, height: h, close: vi.fn() });

beforeEach(() => {
  tegnet = [];
  lerret = null;
  vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap(4000, 3000)));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    lerret = this;
    return {
      fillStyle: "",
      fillRect: vi.fn(),
      drawImage: (...a: unknown[]) => { tegnet = a.slice(1) as number[]; },
    } as unknown as CanvasRenderingContext2D;
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb: BlobCallback, _t?: string, q?: number) => {
    cb(new Blob([new Uint8Array(Math.round((q ?? 1) * 1_000_000))], { type: "image/jpeg" }));
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const stortFoto = () => new File([new Uint8Array(3_400_000)], "IMG_1234.JPG", { type: "image/jpeg" });

describe("komprimerBilde (web) — samme resultat som telefonen", () => {
  it("bilde over grensen blir JPEG 300–400 KB, hele bildet krympet til pikselbudsjettet", async () => {
    const ut = await komprimerBilde(stortFoto());
    expect(ut.type).toBe("image/jpeg");
    expect(ut.name).toBe("IMG_1234.jpg");
    expect(ut.size).toBeLessThanOrEqual(400 * 1024);
    expect(ut.size).toBeGreaterThanOrEqual(300 * 1024);
    expect(lerret).toMatchObject({ width: 1982, height: 1487 });
    expect(tegnet).toEqual([0, 0, 4000, 3000, 0, 0, 1982, 1487]);
    expect(createImageBitmap).toHaveBeenCalledWith(expect.any(File), { imageOrientation: "from-image" });
  });

  it("kvittering 1:3 beholder hele høyden, krympes til budsjettet", async () => {
    vi.mocked(createImageBitmap).mockResolvedValueOnce(bitmap(1500, 4500) as unknown as ImageBitmap);
    const ut = await komprimerBilde(stortFoto());
    expect(ut.type).toBe("image/jpeg");
    expect(tegnet).toEqual([0, 0, 1500, 4500, 0, 0, 991, 2974]);
    expect(lerret).toMatchObject({ width: 991, height: 2974 });
  });

  // Kenneth 2026-12-05: web beskjærer aldri — 5:4 er plassen i rapporten, ikke bildet.
  it("🔴 stående bilde beholder forholdet (ingen 5:4-utsnitt)", async () => {
    vi.mocked(createImageBitmap).mockResolvedValueOnce(bitmap(3000, 4000) as unknown as ImageBitmap);
    await komprimerBilde(stortFoto());
    expect(tegnet).toEqual([0, 0, 3000, 4000, 0, 0, 1487, 1982]);
  });

  it("komprimerBilde tar ikke beskjæringsvalg (web bruker alltid fil-veien)", () => {
    expect(komprimerBilde.length).toBe(1);
  });

  it("PDF og Word går urørt (samme objekt, ingen dekoding)", async () => {
    for (const fil of [
      new File(["%PDF-1.7"], "tegning.pdf", { type: "application/pdf" }),
      new File(["x"], "notat.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
    ]) {
      expect(await komprimerBilde(fil)).toBe(fil);
    }
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("SVG og GIF regnes ikke som komprimerbare", () => {
    expect(erKomprimerbartBilde(new File([""], "a.svg", { type: "image/svg+xml" }))).toBe(false);
    expect(erKomprimerbartBilde(new File([""], "a.gif", { type: "image/gif" }))).toBe(false);
    expect(erKomprimerbartBilde(new File([""], "a.png", { type: "image/png" }))).toBe(true);
  });

  it("bilde nettleseren ikke kan dekode (HEIC) sendes som original", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new DOMException("ukjent format"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const heic = new File([new Uint8Array(10)], "IMG.HEIC", { type: "image/heic" });
    expect(await komprimerBilde(heic)).toBe(heic);
  });
});

// Kildevakter: hver bildeopplasting som telefonen komprimerer, komprimerer også på web.
describe("kallstedene komprimerer før opplasting", () => {
  const les = (rel: string) => readFileSync(resolve(__dirname, "../../", rel), "utf8");
  // Rå `append("file", fil)` som står igjen: bare annoteringen i FeltDokumentasjon, som
  // allerede er komprimert til ≤400 KB i annoterings-html.ts (eksport-løkken).
  it("FeltDokumentasjon: én komprimert opplasting, én rå (annoteringen)", () => {
    const kilde = les("components/rapportobjekter/FeltDokumentasjon.tsx");
    expect(kilde.match(/formData\.append\("file", await komprimerBilde\(fil\)\)/g)?.length ?? 0).toBe(1);
    expect(kilde.match(/formData\.append\("file", fil\)/g)?.length ?? 0).toBe(1);
  });

  it("timer-kvitteringer: sender den komprimerte filen og lagrer dens navn/type/størrelse", () => {
    const kilde = les("app/dashbord/timer/[id]/page.tsx");
    expect(kilde.match(/const sendt = erKvitteringPdf\(fil\.type\) \? fil : await komprimerBilde\(fil\);/g)?.length ?? 0).toBe(2);
    expect(kilde.match(/formData\.append\("file", sendt\)/g)?.length ?? 0).toBe(2);
    expect(kilde.match(/formData\.append\("file", fil\)/g)?.length ?? 0).toBe(0);
    // PNG → JPEG: vedlegget skal ikke beholde originalens navn/type (sidefunn i kvittering-skanning-vurdering.md).
    expect(kilde.match(/fileName: sendt\.name,/g)?.length ?? 0).toBe(2);
    expect(kilde.match(/mimeType: sendt\.type \|\| "application\/octet-stream",/g)?.length ?? 0).toBe(2);
    expect(kilde.match(/fileSize: data\.fileSize \?\? sendt\.size,/g)?.length ?? 0).toBe(2);
    expect(kilde).not.toMatch(/fileName: fil\.name,/);
  });

  it("ingen web-kallsted ber om beskjæring", () => {
    for (const f of ["components/rapportobjekter/FeltDokumentasjon.tsx", "app/dashbord/timer/[id]/page.tsx"]) {
      expect(les(f)).not.toMatch(/komprimerBilde\(fil, /);
    }
  });

  it("FeltDokumentasjon: lastOppFil komprimerer, annoteringen sender sin ferdige JPEG", () => {
    const kilde = les("components/rapportobjekter/FeltDokumentasjon.tsx");
    const lastOpp = kilde.slice(kilde.indexOf("const lastOppFil = useCallback"), kilde.indexOf("const håndterFilValg"));
    expect(lastOpp).toContain('formData.append("file", await komprimerBilde(fil))');
    const annotering = kilde.slice(kilde.indexOf("const håndterAnnoteringFerdig"), kilde.indexOf("const lastOppFil"));
    expect(annotering).toContain('formData.append("file", fil)');
  });
});
