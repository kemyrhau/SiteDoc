import { describe, it, expect } from "vitest";
import { medInterneProsjekter, timerFirmaIder } from "./interneProsjekter";

describe("VAKTTEST 2026-12-06 (Kenneth: «Internt arbeid kan være så mye … arbeid med å rydde på et verksted») — telefonens katalog har «Internt arbeid» for alle ansatte", () => {
  const mine = [{ id: "p1", type: "kunde" }];
  const timerListe = [
    { id: "p1", type: "kunde" },
    { id: "i1", type: "internt" },
    { id: "v1", type: "internt" },
    { id: "k9", type: "kunde" }, // firmaadmin får hele firmaet fra hentForTimer — ikke med her
  ];

  it("legger til firmaets interne prosjekter uten medlemskap, uten duplikater", () => {
    expect(medInterneProsjekter(mine, timerListe).map((p) => p.id)).toEqual(["p1", "i1", "v1"]);
  });

  it("negativkontroll: kundeprosjekter utenfor medlemskapet kommer ikke med", () => {
    expect(medInterneProsjekter(mine, timerListe).some((p) => p.id === "k9")).toBe(false);
  });

  it("henter bare firma der brukeren er ansatt og Timer er aktiv", () => {
    expect(
      timerFirmaIder([
        { id: "a", erAnsatt: true, aktiveFirmamoduler: ["timer"] },
        { id: "b", erAnsatt: false, aktiveFirmamoduler: ["timer"] },
        { id: "c", erAnsatt: true, aktiveFirmamoduler: ["maskin"] },
      ]),
    ).toEqual(["a"]);
  });
});
