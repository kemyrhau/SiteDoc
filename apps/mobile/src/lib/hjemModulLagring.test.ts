import { beforeEach, describe, expect, it, vi } from "vitest";

const butikk = new Map<string, string>();

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async (k: string) => butikk.get(k) ?? null),
  setItemAsync: vi.fn(async (k: string, v: string) => {
    butikk.set(k, v);
  }),
}));

import { hentSisteKjenteModuler, lagreSisteKjenteModuler } from "./hjemModulLagring";

beforeEach(() => {
  butikk.clear();
});

// R33-H (M9): siste kjente modulstatus lagres pr. prosjekt — nøkkelen bærer projectId.
describe("hjemModulLagring", () => {
  it("ingen lagret verdi gir null (ukjent → vis)", async () => {
    expect(await hentSisteKjenteModuler("pA")).toBeNull();
  });

  it("lagrer og henter aktive moduler pr. prosjekt", async () => {
    await lagreSisteKjenteModuler("pA", [
      { moduleSlug: "psi", status: "aktiv" },
      { moduleSlug: "hms", status: "arkivert" },
    ]);
    expect(await hentSisteKjenteModuler("pA")).toEqual([{ moduleSlug: "psi", status: "aktiv" }]);
  });

  it("lagret status for prosjekt A gir null for prosjekt B — ingen kryss-lekkasje", async () => {
    await lagreSisteKjenteModuler("pA", [{ moduleSlug: "psi", status: "aktiv" }]);
    expect(await hentSisteKjenteModuler("pB")).toBeNull();
    expect(butikk.has("sitedoc_hjem_moduler_pA")).toBe(true);
  });
});
