import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B118 (Kenneth 2026-12-06 «vi må attestere pr dag»; spec `timer-attestering-pr-dag-spec.md`,
 * S1–S4 «Som anbefalt»). Kildevakter for serveren; atferden mot ekte Postgres står i
 * `b118-attestering-pr-dag.integration.test.ts` (kjøres av Kontrollør).
 *
 * Rød først: mot origin/develop bba55895 feiler alle 🔴 (ingen `attesterDager`, ingen dagsvakt,
 * «accepted» telte erstattede linjer som uferdige).
 */

const KILDE = readFileSync(join(__dirname, "dagsseddel.ts"), "utf8").replace(/\/\/[^\n]*/g, "");
const mellom = (fra: string, til: string) => {
  const a = KILDE.indexOf(fra);
  const b = KILDE.indexOf(til, a + fra.length);
  return a < 0 || b < 0 ? "" : KILDE.slice(a, b);
};
const UTFOR = mellom("async function utforAttesterRader(", "export const dagsseddelRouter");
const VENTENDE = mellom("async function ventendeMedRett(", "async function utforAttesterRader(");
const ATTESTER_RADER = mellom("  attesterRader: protectedProcedure", "  attesterDager: protectedProcedure");
const ATTESTER_DAGER = mellom("  attesterDager: protectedProcedure", "  returnerRader: protectedProcedure");

describe("B118 — attesterDager: én vei for å attestere hele dager", () => {
  it("🔴 prosedyren finnes og tar bare sedel-id-er", () => {
    expect(ATTESTER_DAGER).toMatch(/\.input\(z\.object\(\{ sheetIds: z\.array\(z\.string\(\)\.uuid\(\)\)\.min\(1\)/);
  });
  it("🔴 linjene utledes på serveren: kallerens ventende linjer med rett, så samme vakter som attesterRader", () => {
    expect(ATTESTER_DAGER).toContain("await ventendeMedRett(ctx.prismaTimer, ctx.userId, sheetIds)");
    expect(ATTESTER_DAGER).toContain("await utforAttesterRader(ctx, radIder, false)");
  });
  it("🔴 dag uten egne linjer hoppes over; ingen dag med linjer gir nøkkelfeil", () => {
    expect(ATTESTER_DAGER).toContain("hoppetOver.push(id)");
    expect(ATTESTER_DAGER).toContain('"timer.feil.ingenLinjerAaAttestere"');
  });
  it("🔴 rettigheten pr. linje er den samme regelen som attesteringen bruker (aldri en egen kopi)", () => {
    expect(VENTENDE).toContain("await krevAttesteringsrettForRader(prismaTimer, userId, [r]);");
    expect(VENTENDE).toContain('attestertStatus: "pending"');
    // Bare FORBIDDEN betyr «ikke din linje»; andre feil bobler opp.
    expect(VENTENDE).toMatch(/e\.code !== "FORBIDDEN"\) throw e;/);
  });
});

describe("B118 — dagsvakten i attesterRader (SVAR punkt 1)", () => {
  it("🔴 attesterRader går gjennom den felles kroppen med dagsvakt på", () => {
    expect(ATTESTER_RADER).toContain("utforAttesterRader(ctx, input.radIder, true)");
  });
  it("🔴 et utvalg som etterlater egne ventende linjer på dagen avvises med «Attester hele dagen» (i18n)", () => {
    const vakt = UTFOR.slice(UTFOR.indexOf("if (dagsvakt)"), UTFOR.indexOf("const naa = new Date();"));
    expect(vakt).toContain("await ventendeMedRett(ctx.prismaTimer, ctx.userId,");
    expect(vakt).toContain('nokkelFeil("PRECONDITION_FAILED", "Attester hele dagen.", "timer.feil.attesterHeleDagen")');
  });
  it("🔴 GATE R (R4/R7): alle tre artene — utvalget tar tillegg og maskin, og vakten sammenligner alle", () => {
    // Integrasjon D7a/D7b måler atferden; denne vakten feiler lokalt med de samme mutantene.
    expect(VENTENDE).toContain("ut.get(r.sheetId)!.timerIder.push(r.id)");
    expect(VENTENDE).toContain("ut.get(r.sheetId)!.tilleggIder.push(r.id)");
    expect(VENTENDE).toContain("ut.get(r.sheetId)!.maskinIder.push(r.id)");
    const vakt = UTFOR.slice(UTFOR.indexOf("if (dagsvakt)"), UTFOR.indexOf("const naa = new Date();"));
    expect(vakt).toContain("new Set([...timerIder, ...tilleggIder, ...maskinIder])");
    expect(vakt).toContain("[...d.timerIder, ...d.tilleggIder, ...d.maskinIder]");
  });
  it("🔴 dagsvakten kommer etter rettighets-, egen-sedel- og dag-hos-attestant-vaktene", () => {
    const rett = UTFOR.indexOf("await krevAttesteringsrettForRader(ctx.prismaTimer, ctx.userId, alle);");
    const egen = UTFOR.indexOf("await krevIkkeEgenSedelPaaId(");
    const hos = UTFOR.indexOf("await krevDagHosAttestant(");
    const vakt = UTFOR.indexOf("if (dagsvakt)");
    expect(rett).toBeGreaterThan(0);
    expect(rett).toBeLessThan(egen);
    expect(egen).toBeLessThan(hos);
    expect(hos).toBeLessThan(vakt);
  });
});

describe("B118 — dagen blir «accepted» når to ledere i rekke har attestert sine linjer", () => {
  it("🔴 bare ventende og returnerte linjer holder dagen åpen — en erstattet linje gjør det ikke", () => {
    expect(KILDE).toContain('const IKKE_FERDIG = ["pending", "returnert"] as const;');
    const ferdig = UTFOR;
    expect(ferdig.match(/attestertStatus: \{ in: \[\.\.\.IKKE_FERDIG\] \}/g)).toHaveLength(3);
    expect(ferdig).not.toMatch(/attestertStatus: \{ not: "attestert" \}/);
  });
});

describe("B118 leveranse 2 — vaktene i trinn 2 og eldre app (GATE S S9/S11/S12)", () => {
  // Atferden står i integrasjon S9/S11/S12 (`b118-attestering-trinn.integration.test.ts`); disse
  // feiler lokalt med de samme mutantene.
  const KLARE = mellom("async function attesterKlareDager(", "async function utforAttesterRader(");
  it("🔴 S11/S12: trinn 2 kjører egen-dag- og normtak-vakten på de klare dagene før de skrives", () => {
    const egen = KLARE.indexOf("await krevIkkeEgenSedelPaaId(ctx.prismaTimer, ctx.userId, ider);");
    const normtak = KLARE.indexOf("await krevIngenNormtakBrudd(");
    const skriv = KLARE.indexOf('status: "accepted"');
    expect(egen).toBeGreaterThan(0);
    expect(normtak).toBeGreaterThan(0);
    expect(egen).toBeLessThan(skriv);
    expect(normtak).toBeLessThan(skriv);
  });
  it("🔴 S9: attester({id}) setter dagen «accepted» bare når kalleren kan ta trinn 2", () => {
    const ATTESTER = mellom("  attester: protectedProcedure", "\n  }),");
    expect(ATTESTER).toContain("const settAttestert = await kanSetteDagenAttestert(ctx, sheet.organizationId, new Map());");
    expect(ATTESTER).toMatch(/settAttestert\s*\?\s*ctx\.prismaTimer\.dailySheet\.update\(\{\s*where: \{ id: input\.id \},\s*data: \{\s*status: "accepted"/);
  });
});
