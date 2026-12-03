import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  hjemModulFlagg,
  lagretForProsjekt,
  modulerFraLagring,
  modulerTilLagring,
  prosjektModulAktiv,
  velgHjemModuler,
} from "./prosjektModul";

/**
 * VAKTTEST P0 (mobil-timeforing-plan § 6, hull): Hjem leste `m.active`, men `modul.hentForProsjekt`
 * sender `ProjectModule`-rader med `status`. PSI-kortet, innsjekken og 3D-lenkene var derfor alltid av.
 * Radene under har formen serveren sender (Prisma `ProjectModule`, ingen `active`).
 */
const rad = (moduleSlug: string, status: string) => ({
  id: `id-${moduleSlug}`,
  projectId: "p1",
  moduleSlug,
  organizationId: null,
  status,
  config: null,
  createdAt: new Date("2026-12-01T08:00:00Z"),
});

describe("Hjem-flaggene leser `status` slik serveren sender den", () => {
  it("PSI aktiv → PSI-kort og innsjekk på", () => {
    expect(hjemModulFlagg([rad("psi", "aktiv")]).psi).toBe(true);
  });

  it("PSI arkivert/slettet → av", () => {
    expect(hjemModulFlagg([rad("psi", "arkivert")]).psi).toBe(false);
    expect(hjemModulFlagg([rad("psi", "slettet")]).psi).toBe(false);
  });

  it("3D aktiv → på; deaktivert → av", () => {
    expect(hjemModulFlagg([rad("3d-visning", "aktiv")]).tredje).toBe(true);
    expect(hjemModulFlagg([rad("3d-visning", "arkivert")]).tredje).toBe(false);
  });

  it("flaggene er uavhengige av hverandre", () => {
    expect(hjemModulFlagg([rad("psi", "aktiv"), rad("3d-visning", "arkivert")])).toMatchObject({ psi: true, tredje: false });
    expect(hjemModulFlagg([rad("psi", "arkivert"), rad("3d-visning", "aktiv")])).toMatchObject({ psi: false, tredje: true });
  });

  it("kjent liste uten raden → av", () => {
    expect(hjemModulFlagg([])).toEqual({ psi: false, tredje: false, kontrollplan: false, hms: false });
    expect(prosjektModulAktiv([rad("timer", "aktiv")], "psi")).toBe(false);
  });

  it("hjem.tsx bruker hjemModulFlagg og leser aldri `active` på modulradene", () => {
    const kilde = readFileSync(resolve(__dirname, "../../app/(tabs)/hjem.tsx"), "utf8");
    expect(kilde).toMatch(/hjemModulFlagg\(moduler\)/);
    expect(kilde).not.toMatch(/m\.active\b/);
    expect(kilde).not.toMatch(/active:\s*boolean/);
  });
});

/**
 * VAKTTEST R33-H (Kenneth 2026-12-03: «Alle fire» — Hjem viser bare modulene som er slått på;
 * «kun skjul når en modul er avslått»). Kontrollplaner (`kontrollplan`) og HMS (`hms-avvik`)
 * ble alltid vist. Ukjent modulstatus (aldri hentet, ingen lagret) → alt vises.
 */
describe("R33-H — Hjem skjuler bare avslåtte moduler", () => {
  it("kontrollplan og hms-avvik aktiv → på", () => {
    expect(hjemModulFlagg([rad("kontrollplan", "aktiv"), rad("hms-avvik", "aktiv")])).toMatchObject({
      kontrollplan: true,
      hms: true,
    });
  });

  it("arkivert → av (Tilgangstest 1: Kontrollplan arkivert)", () => {
    expect(hjemModulFlagg([rad("kontrollplan", "arkivert"), rad("hms-avvik", "aktiv")])).toMatchObject({
      kontrollplan: false,
      hms: true,
    });
  });

  it("mangler → av (Agent-testprosjektet uten hms-avvik)", () => {
    expect(hjemModulFlagg([rad("kontrollplan", "aktiv")])).toMatchObject({ kontrollplan: true, hms: false });
  });

  it("ukjent status → alt vises, også PSI og 3D", () => {
    const alle = { psi: true, tredje: true, kontrollplan: true, hms: true };
    expect(hjemModulFlagg(undefined)).toEqual(alle);
    expect(hjemModulFlagg(null)).toEqual(alle);
  });

  it("serverens svar går foran lagret; uten svar brukes lagret; ingen av delene → ukjent", () => {
    const server = [rad("kontrollplan", "aktiv")];
    const lagret = [{ moduleSlug: "hms-avvik", status: "aktiv" }];
    expect(velgHjemModuler(server, lagret)).toBe(server);
    expect(velgHjemModuler(undefined, lagret)).toBe(lagret);
    expect(velgHjemModuler(undefined, null)).toBeUndefined();
  });

  it("uten nett med lagret status: avslått modul skjules fortsatt", () => {
    const lagret = modulerFraLagring(modulerTilLagring([rad("kontrollplan", "arkivert"), rad("psi", "aktiv")]));
    expect(hjemModulFlagg(velgHjemModuler(undefined, lagret))).toEqual({
      psi: true,
      tredje: false,
      kontrollplan: false,
      hms: false,
    });
  });

  it("lagringen tåler tom og ødelagt verdi (→ ukjent)", () => {
    expect(modulerFraLagring(null)).toBeNull();
    expect(modulerFraLagring("ikke json")).toBeNull();
    expect(modulerFraLagring("{}")).toBeNull();
    expect(modulerFraLagring("[]")).toEqual([]);
  });

  it("lagretForProsjekt: lagret status for prosjekt A brukes aldri på prosjekt B (M10)", () => {
    const lagretA = { projectId: "pA", moduler: [{ moduleSlug: "psi", status: "aktiv" }] };
    expect(lagretForProsjekt(lagretA, "pA")).toEqual(lagretA.moduler);
    expect(lagretForProsjekt(lagretA, "pB")).toBeNull();
    expect(lagretForProsjekt(lagretA, null)).toBeNull();
    expect(lagretForProsjekt(null, "pA")).toBeNull();
    // Prosjektbytte før lesingen er ferdig: B uten server-svar → ukjent → alt vises.
    expect(hjemModulFlagg(velgHjemModuler(undefined, lagretForProsjekt(lagretA, "pB")))).toEqual({
      psi: true,
      tredje: true,
      kontrollplan: true,
      hms: true,
    });
  });

  it("hjem.tsx viser Kontrollplaner og HMS etter flaggene og leser lagret status", () => {
    const kilde = readFileSync(resolve(__dirname, "../../app/(tabs)/hjem.tsx"), "utf8");
    expect(kilde).toMatch(/\{erKontrollplanAktiv && \(\s*<Pressable\s+onPress=\{\(\) => router\.push\("\/kontrollplan"\)\}/);
    expect(kilde).toMatch(/\{erHmsAktiv && \(\s*<Pressable\s+onPress=\{\(\) => router\.push\("\/hms"\)\}/);
    expect(kilde).toMatch(/velgHjemModuler\(serverModuler, lagretForProsjekt\(lagretModuler, valgtProsjektId\)\)/);
    expect(kilde).toMatch(/lagreSisteKjenteModuler\(/);
  });
});
