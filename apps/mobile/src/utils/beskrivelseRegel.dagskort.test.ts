import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { dagskortRaderUtenTekst, kreverBeskrivelse } from "./beskrivelseRegel";

/**
 * Dagskort på telefonen (Kenneth 2026-12-06: «Web og server krever ikke beskrivelse i dagskort-modus,
 * mens telefonen gjør det. -> krev beskrivelse»). Svar 1: send-sperren gjelder alle arbeidsrader og
 * åpner raden. Svar 3: timerad med vare slettes ikke («Flytt varen først»).
 */
const rad = (id: string, o: Partial<Parameters<typeof dagskortRaderUtenTekst>[0][number]> = {}) => ({
  id,
  projectId: "p1",
  byggeplassId: null,
  externalCostObjectId: null,
  fraTid: "07:00",
  beskrivelse: null,
  erReise: false,
  attestertStatus: null,
  ...o,
});

describe("dagskortRaderUtenTekst — send-sperren", () => {
  it("arbeidsrad uten tekst sperrer; med tekst i kombinasjonen sperrer ingenting", () => {
    expect(dagskortRaderUtenTekst([rad("a")], "p1").map((r) => r.id)).toEqual(["a"]);
    expect(dagskortRaderUtenTekst([rad("a"), rad("b", { fraTid: "09:00", beskrivelse: "Støp" })], "p1")).toEqual([]);
  });

  it("én rad pr. kombinasjon — første etter fra-tid", () => {
    const ut = dagskortRaderUtenTekst(
      [rad("sen", { fraTid: "10:00" }), rad("tidlig", { fraTid: "07:00" }), rad("eco", { externalCostObjectId: "e1" })],
      "p1",
    );
    expect(ut.map((r) => r.id).sort()).toEqual(["eco", "tidlig"]);
  });

  it("rad uten eget prosjekt hører til sedelens", () => {
    expect(dagskortRaderUtenTekst([rad("a", { projectId: null })], "p1").map((r) => r.id)).toEqual(["a"]);
    expect(
      dagskortRaderUtenTekst([rad("a", { projectId: null }), rad("b", { beskrivelse: "Graving" })], "p1"),
    ).toEqual([]);
  });

  it("negativkontroll: reise, fravær og erstattet sperrer ikke", () => {
    expect(
      dagskortRaderUtenTekst(
        [
          rad("reise", { erReise: true }),
          rad("fravaer", { projectId: null, utenProsjekt: true }),
          rad("gammel", { attestertStatus: "erstattet" }),
        ],
        "p1",
      ),
    ).toEqual([]);
  });

  it("sedelens byggeplass er samme kombinasjon som rad uten egen byggeplass", () => {
    const bp = { id: "b1", projectId: "p1" };
    expect(
      dagskortRaderUtenTekst([rad("a", { byggeplassId: "b1" }), rad("b", { beskrivelse: "Støp" })], "p1", bp),
    ).toEqual([]);
    expect(dagskortRaderUtenTekst([rad("a", { byggeplassId: "b1" }), rad("b", { beskrivelse: "Støp" })], "p1")).toHaveLength(1);
  });
});

describe("kreverBeskrivelse — åpnet av send-sperren", () => {
  it("lagret rad, bare tiden endret: kreves når vinduet er åpnet av sperren (nyRad-flagget)", () => {
    const grunn = { tekst: "", erReise: false, forende: null, kombinasjonEndret: false };
    expect(kreverBeskrivelse({ ...grunn, nyRad: false })).toBe(false);
    expect(kreverBeskrivelse({ ...grunn, nyRad: true })).toBe(true);
  });
});

describe("kildevakt — telefonens dagskort", () => {
  const les = (sti: string) => readFileSync(resolve(__dirname, sti), "utf8");
  const side = les("../../app/timer/[id].tsx");
  const seksjon = les("../components/timer-detalj/TimerSeksjon.tsx");
  const gruppe = les("../components/timer-detalj/ProsjektGruppe.tsx");

  it("«Send» i dagskortet kjører sperren før forsokInnsending og åpner raden", () => {
    const send = side.slice(side.indexOf("function sendTilAttestering()"), side.indexOf("function svarPauseSporsmaal"));
    expect(send).toMatch(/if \(!kortModus\) \{[\s\S]*dagskortRaderUtenTekst\([\s\S]*setAapneRad\([\s\S]*return;[\s\S]*forsokInnsending\(/);
    expect(side).toMatch(/aapneRad=\{aapneRad\}/);
  });

  it("åpnet av sperren gjør feltet påkrevd (nyRad || kreverTekst)", () => {
    expect(seksjon).toMatch(/nyRad: !eksisterendeRad \|\| kreverTekst,/);
    expect(seksjon).toMatch(/kreverTekst=\{redigerRadId != null && kreverTekstRadId === redigerRadId\}/);
  });

  it("svar 3: fjern sjekker varer før slettingen", () => {
    const fjern = seksjon.slice(seksjon.indexOf("const fjern = useCallback("));
    const sperre = fjern.indexOf("radHarVare?.(radId)");
    const slett = fjern.indexOf("tx.delete(sheetTimerLocal)");
    expect(sperre).toBeGreaterThan(-1);
    expect(sperre).toBeLessThan(slett);
    expect(fjern.slice(sperre, slett)).toMatch(/timer\.feil\.timeradHarVare[\s\S]*return;/);
  });

  it("bare dagskortet (som sender `varer`) får slettesperren; prosjektkortet er uendret", () => {
    expect(gruppe).toMatch(/radHarVare = useMemo\(\s*\(\) => \(varer \? \(radId: string\) =>/);
  });
});
