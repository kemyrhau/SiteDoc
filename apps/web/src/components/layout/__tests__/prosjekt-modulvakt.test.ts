import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hovedelementer, modulSynlig, elementForProsjektSti } from "../sidebar-elementer";
import { vaktUtfall } from "../ProsjektModulVakt";

/**
 * ORDRE modulsjekk på prosjektsider (Kenneth 01.12): «Sider som bare skal finnes når en modul er
 * på, skal selv sjekke modulen, ikke bare menyen. Dette er et hull, ikke en funksjonsendring.»
 */
const P = "11111111-1111-4111-8111-111111111111";
const IKKE_GJEST = { erGjest: false, firmaKoblet: false };
const aktiv = (...slugs: string[]) => slugs.map((moduleSlug) => ({ moduleSlug, status: "aktiv" }));
const ALLE = aktiv("hms-avvik", "kontrollplan", "okonomi", "psi", "timer", "varelager");
const utfall = (sti: string, aktiveModuler = ALLE, valgtGjest = IKKE_GJEST, modulerLaster = false) =>
  vaktUtfall(`/dashbord/${P}${sti}`, P, { aktiveModuler, valgtGjest, modulerLaster });

const MODULSIDER: { sti: string; slug: string }[] = [
  { sti: "/hms", slug: "hms-avvik" },
  { sti: "/kontrollplan", slug: "kontrollplan" },
  { sti: "/okonomi", slug: "okonomi" },
  { sti: "/psi", slug: "psi" },
  { sti: "/mannskap", slug: "psi" },
  { sti: "/timer", slug: "timer" },
  { sti: "/vareforbruk", slug: "varelager" },
];

describe("Sidevakt for modulskjulte prosjektsider", () => {
  for (const { sti, slug } of MODULSIDER) {
    it(`🔴 ${sti}: modulen «${slug}» av → «Modulen er ikke aktivert»`, () => {
      expect(utfall(sti, ALLE.filter((m) => m.moduleSlug !== slug))).toBe("ikkeAktivert");
    });
    it(`${sti}: negativkontroll — modulen på → sida vises som før`, () => {
      expect(utfall(sti)).toBe("side");
    });
  }

  it("undersider er dekket (f.eks. /timer/<id>, /okonomi/x)", () => {
    expect(utfall("/timer/abc", aktiv("okonomi"))).toBe("ikkeAktivert");
    expect(utfall("/okonomi/x/y", aktiv("timer"))).toBe("ikkeAktivert");
  });

  it("modulstatus som ikke er «aktiv» regnes som av (som menyen)", () => {
    expect(utfall("/kontrollplan", [{ moduleSlug: "kontrollplan", status: "inaktiv" }])).toBe("ikkeAktivert");
  });

  it("sider uten modulkrav vises uansett, også uten moduler og mens de laster", () => {
    for (const sti of ["", "/sjekklister", "/oppgaver", "/tegninger", "/3d-visning", "/dokumenter"]) {
      expect(utfall(sti, [])).toBe("side");
      expect(utfall(sti, undefined, IKKE_GJEST, true)).toBe("side");
    }
  });

  it("modulsider venter på modullista (spinner), aldri sida før svaret", () => {
    expect(utfall("/okonomi", undefined, IKKE_GJEST, true)).toBe("laster");
  });

  it("(15) gjest: Vareforbruk alltid sperret; Timer sperret uten firmakobling, åpen med", () => {
    expect(utfall("/vareforbruk", ALLE, { erGjest: true, firmaKoblet: true })).toBe("ikkeAktivert");
    expect(utfall("/timer", ALLE, { erGjest: true, firmaKoblet: false })).toBe("ikkeAktivert");
    expect(utfall("/timer", ALLE, { erGjest: true, firmaKoblet: true })).toBe("side");
  });
});

describe("VAKTTEST 2026-12-01 (Kenneth 01.12) — menyen og sidevakta bruker samme regel", () => {
  it("🔴 hvert modulkrevende menyelement under prosjektet: vakta svarer det samme som modulSynlig", () => {
    const kontekster = [
      { aktiveModuler: ALLE, valgtGjest: IKKE_GJEST },
      { aktiveModuler: [], valgtGjest: IKKE_GJEST },
      { aktiveModuler: ALLE, valgtGjest: { erGjest: true, firmaKoblet: false } },
      { aktiveModuler: ALLE, valgtGjest: { erGjest: true, firmaKoblet: true } },
    ];
    const gatet = hovedelementer.filter(
      (e) => (e.kreverModul || e.kreverFirmaModul) && elementForProsjektSti(`/dashbord/${P}/${e.id}`, P) === e,
    );
    // Godkjenning leveranse 1 (2026-12-19): nytt menyelement «Godkjenning», krever modulen «godkjenning».
    expect(gatet.map((e) => e.id).sort()).toEqual(["godkjenning", "hms", "kontrollplan", "mannskap", "okonomi", "psi", "timer", "vareforbruk"]);
    for (const e of gatet) {
      for (const k of kontekster) {
        const vakt = vaktUtfall(`/dashbord/${P}/${e.id}`, P, { ...k, modulerLaster: false });
        expect(vakt === "side", `${e.id}`).toBe(modulSynlig(e, k));
      }
    }
  });

  it("🔴 menyfilteret avgjør modul og gjest via modulSynlig — ingen egen kopi av regelen", () => {
    const kilde = readFileSync(join(__dirname, "../sidebar-elementer.tsx"), "utf-8");
    const filter = kilde.slice(kilde.indexOf("const filtrertHovedelementer"));
    expect(filter).toMatch(/modulSynlig\(element, \{ aktiveModuler, valgtGjest \}\)/);
    expect(filter.slice(0, filter.indexOf("});"))).not.toMatch(/kreverModul|kreverFirmaModul|skjulFirmaModulForGjest/);
  });

  it("🔴 prosjekt-layouten pakker sidene i ProsjektModulVakt", () => {
    const kilde = readFileSync(join(__dirname, "../../../app/dashbord/[prosjektId]/layout.tsx"), "utf-8");
    expect(kilde).toMatch(/<ProsjektModulVakt prosjektId=\{params\.prosjektId\}>\{children\}<\/ProsjektModulVakt>/);
  });
});
