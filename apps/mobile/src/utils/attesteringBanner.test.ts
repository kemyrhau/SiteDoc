import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { attesteringBanner, kanAttestereDagen } from "./attesteringBanner";

/**
 * R33-L (Kenneth 2026-12-03 «… da er timeraden kun tilgjengelig for arbeideren for redigering på
 * web og telefon»): attestantens detalj på telefonen sa «1 rader venter på attestering» på en
 * returnert dag. Samme tekst som web: `timer.attestering.container.tilRetting`.
 */
const tall = { pending: 1, attestert: 0, returnert: 0, total: 1 };

describe("R33-L — mobilens attesteringsbanner på en returnert dag", () => {
  it("returnert dag: «til retting», ikke «venter på attestering»", () => {
    expect(attesteringBanner("returned", tall)).toEqual({ nokkel: "timer.attestering.container.tilRetting", verdier: {}, tone: "graa" });
    // Også når en eldre returnert dag har attesterte linjer.
    expect(attesteringBanner("returned", { pending: 1, attestert: 1, returnert: 0, total: 2 }).nokkel).toBe("timer.attestering.container.tilRetting");
  });

  it("negativkontroll: sendt dag sier fortsatt at radene venter", () => {
    expect(attesteringBanner("sent", tall)).toEqual({ nokkel: "timer.attestering.container.pending", verdier: { total: 1 }, tone: "graa" });
  });

  it("uendret for sendt dag: delvis og alle behandlet", () => {
    expect(attesteringBanner("sent", { pending: 1, attestert: 1, returnert: 0, total: 2 })).toMatchObject({ nokkel: "timer.attestering.container.delvis", tone: "gul" });
    expect(attesteringBanner("accepted", { pending: 0, attestert: 2, returnert: 0, total: 2 })).toMatchObject({ nokkel: "timer.attestering.container.alleBehandlet", tone: "gronn" });
  });

  it("detaljskjermen bruker funksjonen med dagens status", () => {
    const kilde = readFileSync(join(__dirname, "../components/timer-attestering/AttesteringDetaljMobil.tsx"), "utf8");
    expect(kilde).toContain("attesteringBanner(sheet?.status, counters)");
    expect(kilde).toContain("t(banner.nokkel, banner.verdier)");
    expect(kilde).not.toContain('t("timer.attestering.container.pending"');
  });
});

/**
 * B118 leveranse 2 (S2 B, to trinn): en sendt dag der alle linjer er attestert, står «Klar for
 * lønn». Lønnsansvarlig attesterer dagen med samme «Attester dagen» (`attesterDager`).
 */
describe("B118 leveranse 2 — «Klar for lønn» på telefonen", () => {
  const klar = { pending: 0, attestert: 2, returnert: 0, total: 2 };
  it("sendt dag med alle linjer attestert: banneret «Klar for lønn»", () => {
    expect(attesteringBanner("sent", klar)).toEqual({ nokkel: "timer.attestering.container.klarForLonn", verdier: {}, tone: "gronn" });
  });
  it("negativkontroll: attestert dag og dag med returnert linje er ikke «klar»", () => {
    expect(attesteringBanner("accepted", klar).nokkel).toBe("timer.attestering.container.alleBehandlet");
    expect(attesteringBanner("sent", { pending: 0, attestert: 1, returnert: 1, total: 2 }).nokkel).toBe("timer.attestering.container.alleBehandlet");
  });
  it("«Attester dagen»: ventende linjer, eller lønnsansvarlig på en «Klar for lønn»-dag", () => {
    const ingen = { egneTimer: false, lonnsansvarlig: false };
    expect(kanAttestereDagen("sent", { pending: 1, attestert: 1, returnert: 0, total: 2 }, ingen)).toBe(true);
    expect(kanAttestereDagen("sent", klar, ingen)).toBe(false);
    expect(kanAttestereDagen("sent", klar, { egneTimer: false, lonnsansvarlig: true })).toBe(true);
    expect(kanAttestereDagen("sent", klar, { egneTimer: true, lonnsansvarlig: true })).toBe(false);
    expect(kanAttestereDagen("accepted", klar, { egneTimer: false, lonnsansvarlig: true })).toBe(false);
  });
  it("detaljskjermen bruker regelen med serverens «lonnsansvarlig»", () => {
    const kilde = readFileSync(join(__dirname, "../components/timer-attestering/AttesteringDetaljMobil.tsx"), "utf8");
    expect(kilde).toContain("kanAttestereDagen(sheet?.status, counters,");
    expect(kilde).toContain("sheet?.lonnsansvarlig === true");
  });
});
