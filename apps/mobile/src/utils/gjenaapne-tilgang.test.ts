import { describe, it, expect } from "vitest";
import { kanGjenaapneDagsseddel } from "./gjenaapne-tilgang";

/**
 * Ordre timersync-conflict-vakt, gate-krav 2 (aktiv utløser) + krav 5 (regresjon).
 *
 * «Gjenåpne» må deaktiveres når `syncStatus === "conflict"` — ellers bumper
 * gjenåpningen server-`updatedAt` og neste pull sletter arbeiderens lokale
 * timerader (han mister timene ved å prøve å redde dem). Men handlingen skal
 * bestå UENDRET på en sedel som ikke er i conflict (krav 5 — vi fjerner en
 * handling i ett tilfelle, ikke i alle).
 */
describe("kanGjenaapneDagsseddel", () => {
  it("🔴 aktiv utløser: BLOKKERT når en sendt sedel står i conflict", () => {
    // Rød først (uten vakten): en conflict-sedel er fortsatt trykkbar → gjenåpne
    // → neste pull sletter de lokale radene.
    expect(kanGjenaapneDagsseddel("sent", "conflict")).toBe(false);
  });

  it("krav 5 (regresjon): gjenåpne virker fortsatt på en sendt, synced sedel", () => {
    expect(kanGjenaapneDagsseddel("sent", "synced")).toBe(true);
  });

  it("krav 5 (regresjon): gjenåpne virker fortsatt på en sendt, pending sedel", () => {
    expect(kanGjenaapneDagsseddel("sent", "pending")).toBe(true);
  });

  it("uendret: ikke tilgjengelig på draft/returned/accepted (knappen er kun på sendt)", () => {
    expect(kanGjenaapneDagsseddel("draft", "synced")).toBe(false);
    expect(kanGjenaapneDagsseddel("returned", "synced")).toBe(false);
    expect(kanGjenaapneDagsseddel("accepted", "synced")).toBe(false);
  });
});

// F3 (ORDRE F1–F6 MOBIL): gjenåpne grået ut på forhånd ved attestert rad, som web.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { harAttestertRad } from "./gjenaapne-tilgang";

describe("F3 harAttestertRad", () => {
  it("én attestert rad i hvilken som helst liste sperrer", () => {
    expect(harAttestertRad([{ attestertStatus: "pending" }], [], [{ attestertStatus: "attestert" }])).toBe(true);
    expect(harAttestertRad([], [{ attestertStatus: "attestert" }], [])).toBe(true);
  });
  it("negativkontroll: pending/returnert/null sperrer ikke", () => {
    expect(
      harAttestertRad(
        [{ attestertStatus: "pending" }, { attestertStatus: null }],
        [{ attestertStatus: "returnert" }],
        [{}],
      ),
    ).toBe(false);
  });
});

describe("F3 én knapp (kildevakt)", () => {
  const rot = join(__dirname, "..", "..");
  const les = (p: string) => readFileSync(join(rot, p), "utf8");
  it("knappen sperrer på attestert rad med webens tekst", () => {
    const k = les("src/components/timer-detalj/GjenaapneKnapp.tsx");
    expect(k).toContain("!harAttestertRad && kanGjenaapneDagsseddel(status, syncStatus)");
    expect(k).toContain("timer.gjenaapne.laastAttestert");
  });
  it.each(["app/timer/[id].tsx", "app/timer/[id]/prosjektkort.tsx", "app/timer/[id]/kort/[projectId].tsx"])(
    "%s bruker GjenaapneKnapp med harAttestertRad, ingen egen kopi",
    (p) => {
      const s = les(p);
      expect(s).toContain("<GjenaapneKnapp");
      expect(s).toMatch(/harAttestertRad=\{harAttestertRad\(/);
      expect(s).not.toContain("timer.gjenaapne.sperretKonflikt");
    },
  );
});
