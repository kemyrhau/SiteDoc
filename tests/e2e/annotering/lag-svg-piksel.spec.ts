import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FABRIC_CDN_STI, type AnnoteringsLag } from "../../../packages/shared/src/annotering/lag";
import { lagTilSvg } from "../../../packages/shared/src/annotering/lagSvg";
import { lagAnnoteringsHtml } from "../../../packages/shared/src/annotering/annoterings-html";

/**
 * Én fil pr. annotert bilde (A1, plan `annotering-ett-bilde-plan.md`): laget vises som VÅR SVG,
 * ikke Fabric. Denne testen tegner hvert ekte lag (11 lag fra lokaltest, alle formtyper tegnemotoren
 * lager) med Fabric 5.3.1 og med `lagTilSvg`, og sammenlikner pikslene. Avviket måles som andel av
 * de tegnede pikslene der den ene har strek og den andre ikke (alfa-maske).
 *
 * Tekst: Fabric bryter tekstbokser selv; nye lag får linjene med (`textLines`, A1). Testen kjøres
 * både med linjene (ny modell) og uten (gamle lag → anslått ombryting).
 */

const PROVER = JSON.parse(readFileSync(join(__dirname, "fixtures/lag-prover.json"), "utf8")) as AnnoteringsLag[];
const FABRIC = `https://cdnjs.cloudflare.com/ajax/libs/fabric.js/${FABRIC_CDN_STI}/fabric.min.js`;

async function åpne(page: Page) {
  await page.route("http://piksel.local/", (r) =>
    r.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><script src="${FABRIC}"></script></head><body></body></html>` }),
  );
  await page.goto("http://piksel.local/");
  await page.waitForFunction(() => typeof (window as unknown as { fabric?: unknown }).fabric !== "undefined");
}

/** Fabric-tegning av laget → alfa-maske + tekstlinjene Fabric selv brøt til. */
function fabricTegn(page: Page, lag: AnnoteringsLag) {
  return page.evaluate(async (l) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fabric = (window as any).fabric;
    const el = document.createElement("canvas");
    const c = new fabric.StaticCanvas(el, { width: l.bredde, height: l.hoyde, enableRetinaScaling: false });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const objekter: any[] = await new Promise((res) => fabric.util.enlivenObjects(l.objekter, res));
    objekter.forEach((o) => c.add(o));
    c.renderAll();
    const data = el.getContext("2d")!.getImageData(0, 0, l.bredde, l.hoyde).data;
    const maske: number[] = [];
    for (let i = 3; i < data.length; i += 4) maske.push(data[i]! > 96 ? 1 : 0);
    const linjer = objekter.map((o) => (Array.isArray(o.textLines) ? o.textLines.map((t: unknown) => String(t)) : null));
    return { maske, linjer };
  }, lag);
}

function svgTegn(page: Page, svg: string, bredde: number, hoyde: number) {
  return page.evaluate(
    async ({ svg, bredde, hoyde }) => {
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      const el = document.createElement("canvas");
      el.width = bredde;
      el.height = hoyde;
      const g = el.getContext("2d")!;
      g.drawImage(img, 0, 0, bredde, hoyde);
      const data = g.getImageData(0, 0, bredde, hoyde).data;
      const maske: number[] = [];
      for (let i = 3; i < data.length; i += 4) maske.push(data[i]! > 96 ? 1 : 0);
      return maske;
    },
    { svg, bredde, hoyde },
  );
}

/** Andel av de røde pikslene i `a` uten rødt i `b` innen `r` piksler. */
function bomMed(a: number[], b: number[], w: number, r: number): number {
  const h = a.length / w;
  let røde = 0;
  let bom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!a[y * w + x]) continue;
      røde++;
      let treff = false;
      for (let dy = -r; dy <= r && !treff; dy++) {
        for (let dx = -r; dx <= r && !treff; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < h && xx >= 0 && xx < w && b[yy * w + xx]) treff = true;
        }
      }
      if (!treff) bom++;
    }
  }
  return røde ? bom / røde : 0;
}

/** Andel av tegnede piksler (union) der maskene er ulike. */
function avvik(a: number[], b: number[]): number {
  let ulik = 0;
  let union = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] || b[i]) union++;
    if (a[i] !== b[i]) ulik++;
  }
  return union ? ulik / union : 0;
}

test.describe("lagTilSvg tegner som Fabric (piksel)", () => {
  test.beforeEach(async ({ page }) => åpne(page));

  for (const [i, lag] of PROVER.entries()) {
    const typer = lag.objekter.map((o) => o.type).join(",");
    test(`lag ${i + 1} (${typer})`, async ({ page }) => {
      const fasit = await fabricTegn(page, lag);
      expect(fasit.maske.some(Boolean)).toBe(true);

      const medLinjer: AnnoteringsLag = {
        ...lag,
        objekter: lag.objekter.map((o, j) => (fasit.linjer[j] ? { ...o, textLines: fasit.linjer[j] } : o)),
      };
      const nyModell = avvik(fasit.maske, await svgTegn(page, lagTilSvg(medLinjer), lag.bredde, lag.hoyde));
      const gammeltLag = avvik(fasit.maske, await svgTegn(page, lagTilSvg(lag), lag.bredde, lag.hoyde));
      console.log(`lag ${i + 1}: avvik ny modell ${(nyModell * 100).toFixed(1)} %, gammelt lag ${(gammeltLag * 100).toFixed(1)} %`);
      expect(nyModell).toBeLessThan(0.08);
      expect(gammeltLag).toBeLessThan(0.15);
    });
  }

  test("negativkontroll: et forskjøvet lag gir stort avvik", async ({ page }) => {
    const lag = PROVER[0]!;
    const fasit = await fabricTegn(page, lag);
    const flyttet: AnnoteringsLag = {
      ...lag,
      objekter: lag.objekter.map((o) => ({ ...o, left: (o.left as number) + 30, top: (o.top as number) + 30 })),
    };
    expect(avvik(fasit.maske, await svgTegn(page, lagTilSvg(flyttet), lag.bredde, lag.hoyde))).toBeGreaterThan(0.5);
  });
});

test("Ferdig i den ekte tegnemotoren lagrer tekstlinjene (textLines)", async ({ page }) => {
  const stub = `<script>window.__m = []; window.ReactNativeWebView = { postMessage: function (m) { window.__m.push(JSON.parse(m)); } };</script>`;
  const html = lagAnnoteringsHtml({}).replace("<head>", `<head>${stub}`);
  await page.route("http://annotering.local/", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.goto("http://annotering.local/");
  await page.waitForFunction(() => typeof (window as unknown as { fabric?: unknown }).fabric !== "undefined");
  const lag = PROVER.find((l) => l.objekter.some((o) => o.type === "i-text" && String(o.text).includes("\n")))!;
  const meldinger = () => page.evaluate(() => (window as unknown as { __m: Array<Record<string, unknown>> }).__m);
  const bilde = await page.evaluate(() => {
    const k = document.createElement("canvas");
    k.width = 1200;
    k.height = 960;
    return k.toDataURL("image/jpeg", 0.8);
  });
  await page.evaluate((m) => window.postMessage(JSON.stringify(m), "*"), { type: "settBilde", bildeUrl: bilde, lag });
  await expect.poll(async () => (await meldinger()).some((m) => m.type === "bildeLastet"), { timeout: 10000 }).toBe(true);
  await page.evaluate(() => window.postMessage(JSON.stringify({ type: "lagre" }), "*"));
  await expect.poll(async () => (await meldinger()).some((m) => m.type === "ferdig"), { timeout: 10000 }).toBe(true);
  const ferdig = (await meldinger()).find((m) => m.type === "ferdig")!.lag as AnnoteringsLag;
  const tekster = ferdig.objekter.filter((o) => o.type === "i-text");
  expect(tekster.length).toBeGreaterThan(0);
  const flerlinje = tekster.find((o) => String(o.text).includes("\n"))!;
  expect(flerlinje.textLines).toEqual(String(flerlinje.text).split("\n"));
  // Ikke-tekst får ikke feltet.
  expect(ferdig.objekter.filter((o) => o.type === "group").every((o) => !("textLines" in o))).toBe(true);
});

/**
 * A2: web legger SVG-en som `<img>` over fotoet med samme `object-fit`. Sammenlikner skjermbildet
 * av «foto + overlegg» med det utflatede bildet (Fabric brenner inn laget) i samme boks: miniatyr
 * (cover 72×72) og fullskjerm (contain 800×500).
 */
test.describe("overlegg med object-fit treffer som det utflatede bildet", () => {
  for (const [navn, tilpasning, b, h] of [
    ["miniatyr cover 72×72", "cover", 72, 72],
    ["fullskjerm contain 800×500", "contain", 800, 500],
  ] as const) {
    test(navn, async ({ page }) => {
      await åpne(page);
      const lag = PROVER[0]!;
      const { grå, utflatet } = await page.evaluate(async (l) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const fabric = (window as any).fabric;
        const el = document.createElement("canvas");
        const c = new fabric.StaticCanvas(el, { width: l.bredde, height: l.hoyde, enableRetinaScaling: false, backgroundColor: "#888888" });
        c.renderAll();
        const grå = el.toDataURL("image/png");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const objekter: any[] = await new Promise((res) => fabric.util.enlivenObjects(l.objekter, res));
        objekter.forEach((o) => c.add(o));
        c.renderAll();
        return { grå, utflatet: el.toDataURL("image/png") };
      }, lag);
      const svg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(lagTilSvg(lag))}`;
      const boks = `position:relative;width:${b}px;height:${h}px;background:#000`;
      const fyll = `display:block;width:100%;height:100%;object-fit:${tilpasning}`;
      await page.setContent(
        `<body style="margin:0;background:#000">
          <div id="a" style="${boks}"><img src="${utflatet}" style="${fyll}"></div>
          <div id="b" style="${boks}"><img src="${grå}" style="${fyll}"><img src="${svg}" style="position:absolute;inset:0;${fyll}"></div>
        </body>`,
      );
      await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0));
      const piksler = async (id: string) => {
        const png = (await page.locator(`#${id}`).screenshot()).toString("base64");
        return page.evaluate(async (d) => {
          const img = new Image();
          img.src = `data:image/png;base64,${d}`;
          await img.decode();
          const k = document.createElement("canvas");
          k.width = img.width;
          k.height = img.height;
          const g = k.getContext("2d")!;
          g.drawImage(img, 0, 0);
          const p = g.getImageData(0, 0, k.width, k.height).data;
          // Maske: rødlig (pilene, også nedskalert og blandet med gråbunnen) — grått/svart teller ikke.
          const m: number[] = [];
          for (let i = 0; i < p.length; i += 4) m.push(p[i]! - p[i + 1]! > 40 ? 1 : 0);
          return { m, w: k.width };
        }, png);
      };
      const a = await piksler("a");
      const bb = await piksler("b");
      expect(a.m.some(Boolean)).toBe(true);
      // Plassering, ikke kantutjevning: en rød piksel i den ene treffer om den andre har rødt
      // innen 2 px (bitmap nedskalert ≠ vektor tegnet i målstørrelsen).
      const bom = Math.max(bomMed(a.m, bb.m, a.w, 2), bomMed(bb.m, a.m, a.w, 2));
      console.log(`${navn}: bom ${(bom * 100).toFixed(1)} %`);
      expect(bom).toBeLessThan(0.05);
    });
  }
});
