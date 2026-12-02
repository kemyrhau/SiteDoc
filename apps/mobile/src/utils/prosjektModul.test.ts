import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hjemModulFlagg, prosjektModulAktiv } from "./prosjektModul";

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
    expect(hjemModulFlagg([rad("psi", "aktiv"), rad("3d-visning", "arkivert")])).toEqual({ psi: true, tredje: false });
    expect(hjemModulFlagg([rad("psi", "arkivert"), rad("3d-visning", "aktiv")])).toEqual({ psi: false, tredje: true });
  });

  it("ingen data / ingen rad → av", () => {
    expect(hjemModulFlagg(undefined)).toEqual({ psi: false, tredje: false });
    expect(hjemModulFlagg([])).toEqual({ psi: false, tredje: false });
    expect(prosjektModulAktiv([rad("timer", "aktiv")], "psi")).toBe(false);
  });

  it("hjem.tsx bruker hjemModulFlagg og leser aldri `active` på modulradene", () => {
    const kilde = readFileSync(resolve(__dirname, "../../app/(tabs)/hjem.tsx"), "utf8");
    expect(kilde).toMatch(/hjemModulFlagg\(moduler\)/);
    expect(kilde).not.toMatch(/m\.active\b/);
    expect(kilde).not.toMatch(/active:\s*boolean/);
  });
});
