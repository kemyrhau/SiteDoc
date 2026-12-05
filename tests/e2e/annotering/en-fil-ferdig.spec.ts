import { test, expect, type Page } from "@playwright/test";
import { lagAnnoteringsHtml } from "../../../packages/shared/src/annotering/annoterings-html";

/**
 * A6 — én fil pr. annotert bilde (`docs/claude/annotering-ett-bilde-plan.md`): «Ferdig» lager ingen
 * JPEG. Den ekte delte HTML-en med Fabric: uten `medJpeg` går bare laget ut (ingen `dataUrl`, ingen
 * hvit bakgrunn lagt på lerretet); med `medJpeg` (innbrent bilde uten lag) en JPEG som før.
 */

const BRO_STUB = `<script>window.__meldinger = []; window.ReactNativeWebView = { postMessage: function (m) { window.__meldinger.push(m); } };</script>`;
const PATCH = `;(function(){var o=fabric.Canvas.prototype.initialize;fabric.Canvas.prototype.initialize=function(){var r=o.apply(this,arguments);window.__c=this;return r;};})();`;

interface Vindu {
  __meldinger: string[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  __c: any;
}

const send = (page: Page, melding: Record<string, unknown>) =>
  page.evaluate((m) => window.postMessage(JSON.stringify(m), "*"), melding);
const meldinger = (page: Page) =>
  page.evaluate(() => (window as unknown as Vindu).__meldinger.map((m) => JSON.parse(m) as Record<string, unknown>));

async function tegnOgFerdig(page: Page, lagre: Record<string, unknown>) {
  const html = lagAnnoteringsHtml({}).replace("<head>", `<head>${BRO_STUB}`);
  await page.route("**/fabric.min.js", async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, body: (await r.text()) + PATCH });
  });
  await page.route("http://annotering.local/", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.goto("http://annotering.local/");
  await page.waitForFunction(() => !!(window as unknown as Vindu).__c);
  const bilde = await page.evaluate(() => {
    const k = document.createElement("canvas");
    k.width = 800;
    k.height = 600;
    k.getContext("2d")!.fillRect(0, 0, 800, 600);
    return k.toDataURL("image/jpeg", 0.8);
  });
  await send(page, { type: "settBilde", bildeUrl: bilde, lag: null });
  await expect.poll(async () => (await meldinger(page)).some((m) => m.type === "bildeLastet"), { timeout: 5000 }).toBe(true);
  await send(page, { type: "velgVerktoy", verktoy: "circle" });
  const boks = (await page.locator("#c").boundingBox())!;
  await page.mouse.move(boks.x + 100, boks.y + 100);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(boks.x + 100 + i * 10, boks.y + 100 + i * 10);
  await page.mouse.up();
  await send(page, lagre);
  await expect.poll(async () => (await meldinger(page)).find((m) => m.type === "ferdig"), { timeout: 5000 }).toBeTruthy();
  const ferdig = (await meldinger(page)).find((m) => m.type === "ferdig")!;
  const bakgrunn = await page.evaluate(() => (window as unknown as Vindu).__c.backgroundColor ?? null);
  return { ferdig, bakgrunn };
}

test("🔴 A6: Ferdig uten medJpeg sender bare laget — ingen JPEG, ingen hvit bakgrunn", async ({ page }) => {
  const { ferdig, bakgrunn } = await tegnOgFerdig(page, { type: "lagre" });
  expect(Object.keys(ferdig).sort()).toEqual(["lag", "type"]);
  expect((ferdig.lag as { objekter: unknown[] }).objekter).toHaveLength(1);
  expect(bakgrunn).not.toBe("#ffffff");
});

test("medJpeg (innbrent bilde uten lag): JPEG + laget som før", async ({ page }) => {
  const { ferdig } = await tegnOgFerdig(page, { type: "lagre", medJpeg: true });
  expect(String(ferdig.dataUrl)).toMatch(/^data:image\/jpeg;base64,/);
  expect(ferdig.bytes as number).toBeGreaterThan(0);
  expect((ferdig.lag as { objekter: unknown[] }).objekter).toHaveLength(1);
});
