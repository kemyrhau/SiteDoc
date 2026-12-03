import { describe, it, expect } from "vitest";
import { feilmeldingTekst, kodSynkFeil, transientSynkFeil } from "./synkFeil";

/** w9m (plan § 5): synkfeil med i18n-nøkkel i eksisterende `feilmelding`-kolonne. */
const t = (k: string, p?: Record<string, unknown>) => `${k}|${JSON.stringify(p)}`;

describe("synkFeil — koding og visning", () => {
  it("🔴 nøkkel + parametre går gjennom lagring og vises på brukerens språk", () => {
    const lagret = kodSynkFeil(
      {
        feilmelding: "Maskin over arbeid",
        feilNokkel: "timer.maskin.overArbeidAvvist",
        feilParam: { jobb: "P1", maskin: "9", arbeid: "7,5" },
      },
      "Ukjent feil",
    );
    expect(lagret.startsWith("nokkel:")).toBe(true);
    expect(feilmeldingTekst(t, lagret)).toBe(
      `timer.maskin.overArbeidAvvist|${JSON.stringify({ jobb: "P1", maskin: "9", arbeid: "7,5", defaultValue: "Maskin over arbeid" })}`,
    );
  });
  it("ren tekst (eldre server, andre feil) lagres og vises som før", () => {
    expect(kodSynkFeil({ feilmelding: "Låst" }, "Ukjent feil")).toBe("Låst");
    expect(kodSynkFeil({}, "Ukjent feil")).toBe("Ukjent feil");
    expect(feilmeldingTekst(t, "Låst")).toBe("Låst");
    expect(feilmeldingTekst(t, null)).toBeNull();
  });
  it("ødelagt JSON eller manglende nøkkel faller tilbake på teksten", () => {
    expect(feilmeldingTekst(t, "nokkel:{ikke json")).toBe("nokkel:{ikke json");
    expect(feilmeldingTekst(t, 'nokkel:{"m":"Norsk tekst"}')).toBe("Norsk tekst");
  });
});

describe("transientSynkFeil — SVAR RETUR 3: nettfeil vises på brukerens språk", () => {
  const nb = (k: string, p?: Record<string, unknown>) =>
    k === "timer.sync.nettFeil" ? "ingen nettforbindelse" : String(p?.defaultValue ?? k);
  it("🔴 «Network request failed» (React Native fetch) → nøkkelen, ikke rå engelsk", () => {
    const lagret = transientSynkFeil(new Error("Network request failed"), "ingen nettforbindelse");
    expect(feilmeldingTekst(nb, lagret)).toBe("ingen nettforbindelse");
    expect(lagret).not.toContain("Network request failed");
  });
  it("feil uten tekst → nøkkelen; annen feiltekst lagres som før", () => {
    expect(feilmeldingTekst(nb, transientSynkFeil("x", "ingen nettforbindelse"))).toBe("ingen nettforbindelse");
    expect(transientSynkFeil(new Error("Internal server error"), "ingen nettforbindelse")).toBe("Internal server error");
  });
});
