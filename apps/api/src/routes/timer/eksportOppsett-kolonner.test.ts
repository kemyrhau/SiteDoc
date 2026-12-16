import { describe, it, expect } from "vitest";
import { TIMER_KOL_KEYS } from "@sitedoc/shared";
import { configSchema } from "./eksportOppsett";

/**
 * RETUR 3 M16 fix/prosjektnr-uten-sd (Kenneth 2026-12-10: «kan vi gjøre det valgfritt å vise prosjektnummer,
 * eksternt/internt sd-»). Malens kolonnevalg må kunne lagre de tre nummerkolonnene, og en mal lagret før
 * dem må fortsatt leses.
 */
describe("eksportOppsett — malens kolonner (RETUR 2/3)", () => {
  const base = { radTyper: ["timer"], format: "xlsx" } as const;

  it("🔴 godtar de tre nummerkolonnene, hver for seg og sammen", () => {
    for (const k of ["prosjektnummer", "eksterntProsjektnr", "sitedocNr"]) {
      expect(configSchema.safeParse({ ...base, kolonner: ["dato", k, "timer"] }).success, k).toBe(true);
    }
    const r = configSchema.parse({ ...base, kolonner: ["sitedocNr", "prosjektnummer", "eksterntProsjektnr"] });
    expect(r.kolonner).toEqual(["sitedocNr", "prosjektnummer", "eksterntProsjektnr"]);
  });

  it("🔴 hver kolonne i den delte lista kan lagres i en mal", () => {
    expect(configSchema.safeParse({ ...base, kolonner: [...TIMER_KOL_KEYS] }).success).toBe(true);
  });

  it("en gammel mal uten nummerkolonnene (og uten kolonner) leses som før", () => {
    const gammel = { ...base, mottaker: "intern", gruppering: "prosjekt", kolonner: ["dato", "ansatt", "prosjekt", "timer", "status"] };
    expect(configSchema.parse(gammel).kolonner).toEqual(["dato", "ansatt", "prosjekt", "timer", "status"]);
    expect(configSchema.parse(base).kolonner).toBeUndefined();
  });

  it("negativkontroll: en ukjent nøkkel avvises", () => {
    expect(configSchema.safeParse({ ...base, kolonner: ["prosjektnr"] }).success).toBe(false);
  });
});

describe("B127/B128 — oppsett og ansattvisning i malen", () => {
  const gammel = { radTyper: ["timer"], format: "pdf", mottaker: "ekstern" };
  it("🔴 alle tre oppsett og begge ansattvisninger godtas", () => {
    for (const oppsett of ["poster", "dagbilag", "linjer"]) expect(configSchema.safeParse({ ...gammel, oppsett }).success).toBe(true);
    for (const ansattVisning of ["navn", "nummer"]) expect(configSchema.safeParse({ ...gammel, ansattVisning }).success).toBe(true);
    expect(configSchema.safeParse({ ...gammel, oppsett: "annet" }).success).toBe(false);
  });
  it("gammel mal uten feltene leses fortsatt (oppsett utelatt = poster i eksporten)", () => {
    const r = configSchema.safeParse(gammel);
    expect(r.success && r.data.oppsett).toBe(undefined);
  });
});

describe("RETUR 3 V2 — feltene beholdes etter parsing", () => {
  it("🔴 ansattVisning og oppsett står i resultatet", () => {
    const r = configSchema.parse({ radTyper: ["timer"], format: "pdf", mottaker: "ekstern", oppsett: "dagbilag", ansattVisning: "nummer" });
    expect(r.ansattVisning).toBe("nummer");
    expect(r.oppsett).toBe("dagbilag");
  });
});

describe("Dagssum i malen (Kenneth 2026-12-16)", () => {
  it("🔴 dagssum: false lagres og leses; utelatt er fortsatt gyldig", () => {
    const base = { radTyper: ["timer"], format: "pdf", oppsett: "linjer" };
    expect(configSchema.parse({ ...base, dagssum: false }).dagssum).toBe(false);
    expect(configSchema.parse(base).dagssum).toBeUndefined();
    expect(() => configSchema.parse({ ...base, dagssum: "nei" })).toThrow();
  });
});
