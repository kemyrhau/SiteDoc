import { describe, it, expect } from "vitest";
import { medInterneProsjekter, timerFirmaIder, utenInterneProsjekter } from "./interneProsjekter";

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

describe("VAKTTEST 2026-12-06 (orkestrator-ordre: «telefonen skal vise det samme offline som på nett») — Hjem offline uten «Internt arbeid»", () => {
  const lokale = [
    { id: "p1", type: null },
    { id: "i1", type: "internt" },
    { id: "k2", type: "kunde" },
  ];
  it("Hjem-lista offline tar ut det interne prosjektet fra katalogen", () => {
    expect(utenInterneProsjekter(lokale).map((p) => p.id)).toEqual(["p1", "k2"]);
  });
  it("negativkontroll: rader fra før type-kolonnen (NULL) og vanlige prosjekter står", () => {
    expect(utenInterneProsjekter([{ id: "p1", type: null }, { id: "p2" }]).map((p) => p.id)).toEqual(["p1", "p2"]);
  });
});
