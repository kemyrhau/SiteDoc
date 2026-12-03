import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { attesteringBanner } from "./attesteringBanner";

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
