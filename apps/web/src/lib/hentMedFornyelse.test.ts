import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { hentMedFornyelse } from "./hentMedFornyelse";

// Runde 39 funn C: annoteringen viste «Bildet kunne ikke åpnes» når signaturen var utløpt.
// Editoren skal hente fersk signatur, som `SignertBilde` gjør.

const NAA = 1_000_000_000;
const signert = (exp: number) => `/uploads/a.jpg?exp=${exp}&sig=x`;
const ok = () => new Response(new Blob(["bilde"]), { status: 200 });
const nekt = () => new Response(null, { status: 401 });

/** Server-modell: første URL er utløpt; `forny` gir en fersk. */
function oppsett(start: string) {
  let gjeldende = start;
  const hent = vi.fn(async (u: string) => (u === signert(NAA + 900) ? ok() : nekt()));
  const forny = vi.fn(async () => { gjeldende = signert(NAA + 900); });
  return { url: () => gjeldende, hent, forny, naa: () => NAA * 1 };
}

describe("hentMedFornyelse", () => {
  it("utløpt signatur ved åpning: fornyes før første henting", async () => {
    const o = oppsett(signert(NAA - 1));
    const blob = await hentMedFornyelse(o);
    expect(blob).not.toBeNull();
    expect(o.forny).toHaveBeenCalledTimes(1);
    expect(o.hent).toHaveBeenCalledTimes(1);
    expect(o.hent).toHaveBeenCalledWith(signert(NAA + 900));
  });

  it("rå URL som avvises: fornyes og prøves på nytt", async () => {
    const o = oppsett("/uploads/a.jpg");
    expect(await hentMedFornyelse(o)).not.toBeNull();
    expect(o.forny).toHaveBeenCalledTimes(1);
    expect(o.hent).toHaveBeenCalledTimes(2);
  });

  it("gyldig signatur som feiler (404): ingen fornyelse, null", async () => {
    const forny = vi.fn(async () => {});
    const hent = vi.fn(async () => new Response(null, { status: 404 }));
    const blob = await hentMedFornyelse({ url: () => signert(NAA + 60), hent, forny, naa: () => NAA });
    expect(blob).toBeNull();
    expect(forny).not.toHaveBeenCalled();
  });

  it("fornyelse som aldri hjelper: stopper etter maks forsøk", async () => {
    const forny = vi.fn(async () => {});
    const hent = vi.fn(async () => nekt());
    const blob = await hentMedFornyelse({ url: () => signert(NAA - 1), hent, forny, naa: () => NAA, maks: 3 });
    expect(blob).toBeNull();
    expect(forny).toHaveBeenCalledTimes(3);
  });
});

// Kildevakt: annoteringen henter bildet via fornyelsen, med nyeste URL og tRPC-invalidering.
const ANNOTERING = readFileSync(join(__dirname, "../components/rapportobjekter/BildeAnnotering.tsx"), "utf-8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const brukerFornyelse = (k: string) =>
  /hentMedFornyelse\(\{\s*url: \(\) => bildeUrlRef\.current,/.test(k) &&
  k.includes("await utils.invalidate();") &&
  !k.includes("fetch(byggBildeSrc(bildeUrl))");

describe("BildeAnnotering bruker fornyelsen", () => {
  it("henter via hentMedFornyelse", () => expect(brukerFornyelse(ANNOTERING)).toBe(true));
  it("negativkontroll: direkte fetch gir rødt", () => {
    const m = ANNOTERING.replace("fetch(byggBildeSrc(u))", "fetch(byggBildeSrc(bildeUrl))");
    expect(m).not.toBe(ANNOTERING);
    expect(brukerFornyelse(m)).toBe(false);
  });
});
