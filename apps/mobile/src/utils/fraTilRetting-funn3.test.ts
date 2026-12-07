/**
 * Funn 3 (Kenneth 2026-12-07, telefon, 07.12): arbeidsraden viste «Fra kl. 07:00», «Til kl. 07:00»
 * mens linja under sa «07:00–15:00 · 7,5 t». Årsak: manuell reise under terskel (`erReise: false`,
 * `kjedeNokkel: manuell-0`) står bakerst i `dag.rader` og ble lest som siste arbeidsrad.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { arbeidFraTil } from "./fraTilRetting";
import type { DagsforslagDag, DagsforslagRad } from "./dagsforslag";

const rad = (r: Partial<DagsforslagRad>): DagsforslagRad =>
  ({ fraTid: null, tilTid: null, pauseMin: 0, erReise: false, timer: 0, ...r }) as DagsforslagRad;

const dag = (rader: DagsforslagRad[]): Pick<DagsforslagDag, "rader" | "segmentStartIso" | "segmentSluttIso"> => ({
  rader,
  segmentStartIso: "2026-12-07T07:00:00",
  segmentSluttIso: "2026-12-07T15:00:00",
});

describe("Funn 3 — Fra/Til i Bekreft dag hopper over reiser i kjeden", () => {
  it("🔴 manuell reise under terskel (arbeidstid) bakerst: Til er arbeidets slutt, ikke reisens", () => {
    const d = dag([
      rad({ fraTid: "07:00", tilTid: "15:00", linje: "normal", timer: 7.5 }),
      rad({ fraTid: "06:56", tilTid: "07:00", kjedeNokkel: "manuell-0", kjedeSide: "ut", timer: 0.07 }),
    ]);
    expect(arbeidFraTil(d)).toEqual({ fra: "07:00", til: "15:00" });
  });

  it("flere arbeidsrader i vilkårlig rekkefølge: tidligste Fra, seneste Til", () => {
    const d = dag([
      rad({ fraTid: "15:00", tilTid: "17:00", linje: "overtid" }),
      rad({ fraTid: "07:00", tilTid: "15:00", linje: "normal" }),
      rad({ fraTid: "17:00", tilTid: "17:20", kjedeNokkel: "manuell-0", kjedeSide: "retur" }),
    ]);
    expect(arbeidFraTil(d)).toEqual({ fra: "07:00", til: "17:00" });
  });

  it("negativkontroll: uten kjedereisen er svaret det samme som før", () => {
    const d = dag([rad({ fraTid: "07:00", tilTid: "15:00", linje: "normal" })]);
    expect(arbeidFraTil(d)).toEqual({ fra: "07:00", til: "15:00" });
  });

  it("datokortet bruker samme regel (kildevakt)", () => {
    const s = fs.readFileSync(path.join(__dirname, "../../app/timer/bekreft-dag.tsx"), "utf8");
    expect(s).toContain("const { fra, til } = arbeidFraTil(dag);");
    expect(s).not.toContain("arbeid[arbeid.length - 1]?.tilTid");
  });
});
