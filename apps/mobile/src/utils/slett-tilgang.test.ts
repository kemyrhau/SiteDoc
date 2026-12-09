import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { kanSletteDagsseddel } from "./slett-tilgang";

/** F2 (mobil-timer-status.md § 3, rad 34): «Slett» bare på utkast, som web og serveren. */
describe("F2 — kanSletteDagsseddel", () => {
  it("🔴 bare utkast; returnert, sendt og godkjent kan ikke slettes", () => {
    expect(kanSletteDagsseddel("draft")).toBe(true);
    expect(kanSletteDagsseddel("returned")).toBe(false);
    expect(kanSletteDagsseddel("sent")).toBe(false);
    expect(kanSletteDagsseddel("accepted")).toBe(false);
  });

  it("🔴 kobling: begge skjermene viser «Slett» etter regelen", () => {
    const her = dirname(fileURLToPath(import.meta.url));
    for (const fil of [["[id].tsx"], ["[id]", "prosjektkort.tsx"]]) {
      const kilde = readFileSync(join(her, "..", "..", "app", "timer", ...fil), "utf-8");
      expect(kilde).toContain("{kanSletteDagsseddel(sedel.status) && (");
      expect(kilde).not.toContain('(sedel.status === "draft" || sedel.status === "returned") && (');
    }
  });
});
