// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HjelpIkon } from "../HjelpIkon";

/**
 * RETUR 3 V2 (fix/helg-tekst): ?-ikonet ved «Prosjektleder kan attestere fravær» står inni en
 * <label> med avkrysningen. Et trykk for å lese hjelpen skal ikke endre valget. FEILER hvis
 * `preventDefault` på ikonet fjernes (mutant M5).
 *
 * Målt: jsdom krysser ikke av når målet har `tabIndex` (Tooltip setter det), så `checked` alene
 * skiller ikke mutanten fra koden i jsdom. `fireEvent.click` returnerer `false` når standard-
 * handlingen (labelens avkrysning) er stoppet — det er påstanden som feiler mot M5. Nettleseren
 * krysser av uten den.
 */
afterEach(cleanup);

const ETIKETT = "Prosjektleder kan attestere fravær";

function vis(startAvkrysset: boolean) {
  render(
    <label>
      <input type="checkbox" defaultChecked={startAvkrysset} />
      <span>{ETIKETT}</span>
      <HjelpIkon tekst="Gjelder fravær ført uten prosjekt." etikett="Hjelp" />
    </label>,
  );
  return screen.getByRole("checkbox") as HTMLInputElement;
}

describe("HjelpIkon inni en label", () => {
  it.each([false, true])("trykk på ikonet endrer ikke avkrysningen (start %s)", (start) => {
    const boks = vis(start);
    const ikkeStoppet = fireEvent.click(screen.getByRole("img", { name: "Hjelp" }));
    expect(ikkeStoppet).toBe(false); // standardhandlingen (avkrysning via label) er stoppet
    expect(boks.checked).toBe(start);
  });

  it("kontroll: trykk på teksten i samme label krysser fortsatt av", () => {
    const boks = vis(false);
    fireEvent.click(screen.getByText(ETIKETT));
    expect(boks.checked).toBe(true);
  });
});
