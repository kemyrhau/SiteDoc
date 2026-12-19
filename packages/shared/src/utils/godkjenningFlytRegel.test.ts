import { describe, it, expect } from "vitest";
import { godkjenningKoblingGrunn, godkjenningMalsettGrunn } from "./godkjenningFlytRegel";

// TILLEGG 2/3 (Kenneth 2026-12-19): én godkjenningsmal alene i flyten, og grunnen sies fra.
describe("godkjenningKoblingGrunn", () => {
  it("(1) godkjenningsmal → flyt som har andre maler", () => {
    expect(godkjenningKoblingGrunn(["oppgave"], "godkjenning")).toBe("flytHarAndreMaler");
    expect(godkjenningKoblingGrunn(["sjekkliste", "oppgave"], "godkjenning")).toBe("flytHarAndreMaler");
  });

  it("(2) oppgave-/sjekklistemal → flyt med godkjenningsmal", () => {
    expect(godkjenningKoblingGrunn(["godkjenning"], "oppgave")).toBe("godkjenningsflyt");
    expect(godkjenningKoblingGrunn(["godkjenning"], "sjekkliste")).toBe("godkjenningsflyt");
  });

  it("(3) andre godkjenningsmal → flyt med godkjenningsmal", () => {
    expect(godkjenningKoblingGrunn(["godkjenning"], "godkjenning")).toBe("harGodkjenningsmal");
  });

  it("ren godkjenningsflyt kan kobles", () => {
    expect(godkjenningKoblingGrunn([], "godkjenning")).toBeNull();
  });

  it("negativkontroll: flyter uten godkjenningsmal er uendret", () => {
    expect(godkjenningKoblingGrunn(["oppgave", "sjekkliste"], "oppgave")).toBeNull();
    expect(godkjenningKoblingGrunn([], "sjekkliste")).toBeNull();
  });
});

describe("godkjenningMalsettGrunn — rekkefølgen avgjør hvem som «kom etterpå»", () => {
  it("ny flyt med oppgave først, så godkjenningsmal → (1)", () => {
    expect(godkjenningMalsettGrunn([], ["oppgave", "godkjenning"])).toBe("flytHarAndreMaler");
  });
  it("godkjenningsflyt som får en oppgavemal → (2)", () => {
    expect(godkjenningMalsettGrunn(["godkjenning"], ["oppgave"])).toBe("godkjenningsflyt");
  });
  it("to godkjenningsmaler i en ny flyt → (3)", () => {
    expect(godkjenningMalsettGrunn([], ["godkjenning", "godkjenning"])).toBe("harGodkjenningsmal");
  });
  it("lovlige sett", () => {
    expect(godkjenningMalsettGrunn([], ["godkjenning"])).toBeNull();
    expect(godkjenningMalsettGrunn(["oppgave"], ["sjekkliste"])).toBeNull();
  });
});
