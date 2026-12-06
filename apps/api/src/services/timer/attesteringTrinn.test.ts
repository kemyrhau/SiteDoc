import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lesAttesteringTrinn, sisteAttestering } from "./attesteringTrinn";

/**
 * B118 leveranse 2 (Kenneth 2026-12-06, S2 B «Rekkefølge for attestering»). Rene regler og
 * kildevakter; atferden mot ekte Postgres står i `b118-attestering-trinn.integration.test.ts`.
 */

describe("lesAttesteringTrinn — manglende rad eller ukjent verdi er ett trinn", () => {
  it.each([
    [undefined, "ett"],
    [null, "ett"],
    ["", "ett"],
    ["tre", "ett"],
    ["ett", "ett"],
    ["to", "to"],
  ] as const)("%s → %s", (verdi, forventet) => {
    expect(lesAttesteringTrinn(verdi)).toBe(forventet);
  });
});

describe("sisteAttestering — bytte til ett trinn: attestanten er den som attesterte siste linje", () => {
  const t = (iso: string) => new Date(iso);
  it("velger linja med seneste attestertVed på tvers av timer, tillegg og maskin", () => {
    expect(
      sisteAttestering([
        { attestertStatus: "attestert", attestertAvUserId: "per", attestertVed: t("2026-12-04T10:00:00Z") },
        { attestertStatus: "attestert", attestertAvUserId: "kari", attestertVed: t("2026-12-05T08:00:00Z") },
        { attestertStatus: "attestert", attestertAvUserId: "per", attestertVed: t("2026-12-04T11:00:00Z") },
      ]),
    ).toEqual({ userId: "kari", ved: t("2026-12-05T08:00:00Z") });
  });
  it("ser bort fra erstattede linjer og linjer uten attestant", () => {
    expect(
      sisteAttestering([
        { attestertStatus: "erstattet", attestertAvUserId: "ola", attestertVed: t("2026-12-06T08:00:00Z") },
        { attestertStatus: "attestert", attestertAvUserId: null, attestertVed: t("2026-12-06T09:00:00Z") },
        { attestertStatus: "attestert", attestertAvUserId: "per", attestertVed: t("2026-12-04T10:00:00Z") },
      ]),
    ).toEqual({ userId: "per", ved: t("2026-12-04T10:00:00Z") });
  });
  it("ingen attestert linje → null (dagen får ingen oppdiktet attestant)", () => {
    expect(sisteAttestering([])).toBeNull();
  });
});

const fjernKommentarer = (s: string) => s.replace(/\/\/[^\n]*/g, "");
const DAG = fjernKommentarer(readFileSync(join(__dirname, "../../routes/timer/dagsseddel.ts"), "utf8"));
const RAPPORT = fjernKommentarer(readFileSync(join(__dirname, "../../routes/timer/rapport.ts"), "utf8"));
const ORG = fjernKommentarer(readFileSync(join(__dirname, "../../routes/organisasjon.ts"), "utf8"));
const mellom = (k: string, fra: string, til: string) => {
  const a = k.indexOf(fra);
  const b = k.indexOf(til, a + fra.length);
  return a < 0 || b < 0 ? "" : k.slice(a, b);
};

describe("kildevakter — to trinn bruker samme vei og samme leser overalt", () => {
  it("«accepted» i utforAttesterRader spør trinnet og om kalleren er lønnsansvarlig", () => {
    const utfor = mellom(DAG, "async function utforAttesterRader(", "export const dagsseddelRouter");
    expect(utfor).toContain("await kanSetteDagenAttestert(");
  });
  it("trinn 2 går gjennom attesterDager (én vei), med samme vakter", () => {
    const dager = mellom(DAG, "  attesterDager: protectedProcedure", "  returnerRader: protectedProcedure");
    expect(dager).toContain("await attesterKlareDager(ctx,");
  });
  it("gjenaapneRader avviser prosjektleder på en attestert dag i to trinn", () => {
    const gjen = mellom(DAG, "  gjenaapneRader: protectedProcedure", "\n    }),\n");
    expect(gjen).toContain('"timer.feil.gjenaapneEtterTrinn2"');
  });
  it("lønnseksporten tar linjer først når dagen er attestert i et firma med to trinn", () => {
    expect(RAPPORT).toContain("hentAttesteringTrinn(ctx.prisma, orgId)");
    expect((RAPPORT.match(/linjeTilLonn\(/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(RAPPORT).toContain("sedelUtvalgLonn(");
  });
  it("bytte fra to til ett trinn setter «Klar for lønn»-dagene etter regelen for ett trinn", () => {
    const opp = mellom(ORG, "  oppdaterSetting: protectedProcedure", "\n    }),\n");
    expect(opp).toContain("await fullforKlareDagerEttTrinn(");
    expect(opp).not.toContain("attestertAvUserId: ctx.userId");
  });
});
