import { describe, expect, it } from "vitest";
import * as utils from "./index";

/**
 * M1 (Kenneth 2026-12-02 «Vi mangler dette på telefon»; B90 ja): én felles statustabell for `send`,
 * synken og gjenåpning. Rød mot 30025a60: eksportene fantes ikke.
 */
const { erGyldigDagsseddelOvergang, erLaastRadStatus, DAGSSEDDEL_STATUSER } = utils as unknown as {
  erGyldigDagsseddelOvergang: (fra: string, til: string, rolle: "arbeider" | "attestant") => boolean;
  erLaastRadStatus: (s: string | null | undefined) => boolean;
  DAGSSEDDEL_STATUSER: readonly string[];
};

describe("M1 — statustabellen", () => {
  it("eksporteres fra @sitedoc/shared", () => {
    expect(typeof erGyldigDagsseddelOvergang).toBe("function");
    expect(DAGSSEDDEL_STATUSER).toEqual(["draft", "sent", "returned", "accepted"]);
  });

  it("arbeideren sender fra kladd og returnert, aldri fra attestert", () => {
    expect(erGyldigDagsseddelOvergang("draft", "sent", "arbeider")).toBe(true);
    expect(erGyldigDagsseddelOvergang("returned", "sent", "arbeider")).toBe(true);
    expect(erGyldigDagsseddelOvergang("accepted", "sent", "arbeider")).toBe(false);
  });

  it("arbeideren gjenåpner bare sendt dag; returnert blir aldri kladd", () => {
    expect(erGyldigDagsseddelOvergang("sent", "draft", "arbeider")).toBe(true);
    expect(erGyldigDagsseddelOvergang("returned", "draft", "arbeider")).toBe(false);
    expect(erGyldigDagsseddelOvergang("accepted", "draft", "arbeider")).toBe(false);
  });

  it("arbeideren kan aldri sette returnert eller attestert", () => {
    for (const fra of DAGSSEDDEL_STATUSER) {
      expect(erGyldigDagsseddelOvergang(fra, "accepted", "arbeider")).toBe(false);
      if (fra !== "returned") expect(erGyldigDagsseddelOvergang(fra, "returned", "arbeider")).toBe(false);
    }
  });

  it("ukjent status er aldri gyldig", () => {
    expect(erGyldigDagsseddelOvergang("tull", "sent", "arbeider")).toBe(false);
    expect(erGyldigDagsseddelOvergang("draft", "tull", "arbeider")).toBe(false);
  });

  it("attestert og erstattet linje er låst; venter og returnert er ikke", () => {
    expect(erLaastRadStatus("attestert")).toBe(true);
    expect(erLaastRadStatus("erstattet")).toBe(true);
    expect(erLaastRadStatus("pending")).toBe(false);
    expect(erLaastRadStatus("returnert")).toBe(false);
    expect(erLaastRadStatus(null)).toBe(false);
  });
});
