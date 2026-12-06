import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * M2 + M1 (Kenneth 2026-12-02: «Nå er timer "nesten" perfekt. Vi mangler dette på telefon»; B90 ja,
 * alle fem regler; B93 ja). Kildevakt på serveren — rød mot 30025a60: ingen av reglene sto i
 * `syncBatch`, og pull-svaret bar verken linjas status eller «Korrigert av».
 * Atferden måles mot ekte Postgres i `m1-synk-regler.integration.test.ts`.
 */
const KILDE = readFileSync(join(__dirname, "dagsseddel.ts"), "utf8").replace(/\/\/[^\n]*/g, "");
const blokk = (start: string, slutt: string) => {
  const i = KILDE.indexOf(start);
  expect(i, start).toBeGreaterThan(0);
  return KILDE.slice(i, KILDE.indexOf(slutt, i + start.length));
};
const SYNK = blokk("  syncBatch: protectedProcedure", "\n  hentDagstotal: protectedProcedure");
const PULL = blokk("  hentEndringerSiden: protectedProcedure", "  syncBatch: protectedProcedure");
const SEND = blokk("  send: protectedProcedure", "\n  }),\n");
const GJEN = blokk("  gjenaapneDagsseddel: protectedProcedure", "\n    }),\n");

describe("M1 — de fem reglene i syncBatch", () => {
  it("statustabellen: samme funksjon i send, synken og gjenåpning", () => {
    expect(SYNK).toContain('if (!erGyldigDagsseddelOvergang(statusFoer, innkommendeStatus, "arbeider")');
    expect(SYNK).toContain('"timer.feil.ugyldigStatusovergang"');
    expect(SEND).toContain('if (!erGyldigDagsseddelOvergang(sheet.status, "sent", "arbeider")');
    expect(GJEN).toContain('if (!erGyldigDagsseddelOvergang(sheet.status, "draft", "arbeider")');
  });
  it("regel 1: dagen eldre enn firmaets grense avvises (samme sjekk som PC)", () => {
    expect(SYNK).toContain("await sjekkAldersgrense(orgId, statusFoer, dato)");
  });
  it("regel 2: sending uten arbeidslinje eller beskrivelse — samme kontroll som send", () => {
    expect(SYNK).toContain("await kontrollerSending(tx, { id: sedel.id, organizationId: orgId })");
    expect(SEND).toContain("await kontrollerSending(ctx.prismaTimer, sheet)");
  });
  it("regel 3: fravær over dagsnormen avvises i synken (før og etter)", () => {
    expect(SYNK).toContain("lastNormtakRader(tx, eksisterendeITx.id, orgId)");
    expect(SYNK).toContain("await krevSynkFravaerInnenforTak(tx,");
  });
  it("regel 4: attestert tillegg og maskin meldes tilbake (hoppetOverRader)", () => {
    expect(SYNK).toContain("const hoppetOverRader = { tillegg: [...laastTillegg], maskin: [...laastMaskin] }");
    expect(SYNK.match(/hoppetOverRader: txResultat\.hoppetOverRader/g)?.length).toBe(2);
  });
  it("regel 5: ny sending etter retur nullstiller returnerte linjer, som send", () => {
    expect(SYNK).toContain('if (statusFoerITx === "returned") await nullstillReturnerte(tx, sedel.id)');
    expect(SEND).toContain("nullstillReturnerte(tx, sheet.id)");
  });
  it("avvist bærer serverens status, så telefonen ikke står med «sendt»", () => {
    expect(SYNK.match(/serverStatus: serverStatusFoer/g)?.length).toBe(2);
  });
  it("reglene kaster nokkelFeil med i18n-nøkkel", () => {
    for (const n of ["timer.feil.eldreEnnGrense", "timer.feil.manglerBeskrivelseSend", "timer.feil.fravaerOverNorm", "timer.feil.minstEnTimerRad"]) {
      expect(KILDE).toContain(`"${n}"`);
    }
  });
});

describe("M2 — pull-svaret bærer linjas status og «Korrigert av»", () => {
  it("batchet korrigeringsleser, bare egne sedler", () => {
    expect(PULL).toContain("await hentKorrigeringerForSedler(");
    expect(PULL).toContain("userId: ctx.userId");
  });
  it.each([
    ["timer", "t"],
    ["tillegg", "tl"],
    ["maskin", "m"],
  ])("%s: attestertStatus og korrigertAv på linja", (type, v) => {
    expect(PULL).toContain(`attestertStatus: ${v}.attestertStatus,`);
    expect(PULL).toContain(`korrigertAv: korrigertAv(s.id, "${type}", ${v}.id),`);
  });
});

describe("M2 RETUR vilkår 3 — synken legger ingen ny linje på et stengt kort (B118)", () => {
  const VAKT = blokk("export async function nyeLinjerPaaStengtKort(", "\n}\n");
  it("samme kort-regel som web: hentKortInnhold(...).attestert, bare nye id-er", () => {
    expect(VAKT).toContain("(await hentKortInnhold(tx, sheet.id, kortId)).attestert");
    expect(VAKT).toContain(".filter((n) => !finnes.has(n.id) && n.kort)");
  });
  it("syncBatch kaller vakten og melder linjene — timer i hoppetOver, tillegg og maskin i hoppetOverRader", () => {
    expect(SYNK).toContain("await nyeLinjerPaaStengtKort(tx, eksisterendeITx ?? null, lokal)");
    expect(SYNK).toContain("hoppetOverIder = [...new Set([...hoppetOverIder, ...paaStengtKort.timer])]");
    expect(SYNK).toContain("for (const id of paaStengtKort.tillegg) laastTillegg.add(id)");
    expect(SYNK).toContain("for (const id of paaStengtKort.maskin) laastMaskin.add(id)");
  });
});

describe("M2 + M1 RETUR 3 — ny vare fra telefonens kø på stengt kort (kilde; atferd: m2-synk.integration S3)", () => {
  const VARE = readFileSync(join(__dirname, "..", "vareforbruk.ts"), "utf8").replace(/\/\/[^\n]*/g, "");
  const OPPRETT = VARE.slice(VARE.indexOf("  opprett: protectedProcedure"), VARE.indexOf("let opprettet;", VARE.indexOf("  opprett: protectedProcedure")));
  it("eierens vare (også uten krevTimerad) sjekkes mot kortet varen havner i, før raden skrives", () => {
    expect(OPPRETT).toContain('if (lagtTilSedel && lagtTilSedel.userId === userId && lagtTilSedel.status !== "draft") {');
    expect(OPPRETT).toMatch(/kortId \?\?\s+\(await nyVareKortId\(ctx\.prismaTimer, lagtTilSedel\.id, \{/);
    expect(OPPRETT).toContain("await krevNyLinjeKortAapen(ctx.prismaTimer, userId, lagtTilSedel, [vareKort]);");
  });
});

describe("M2 SVAR RETUR 3 — delvis attestering bumper sedelen (kilde; atferd: m2-synk.integration A1)", () => {
  // B118: kroppen bor i `utforAttesterRader` (felles for attesterRader og attesterDager).
  const ATTESTER = KILDE.slice(KILDE.indexOf("async function utforAttesterRader("), KILDE.indexOf("export const dagsseddelRouter"));
  it("sedelens updatedAt settes i samme transaksjon som linjene, uansett om dagen blir ferdig", () => {
    const ops = ATTESTER.slice(ATTESTER.indexOf("const operations = ["), ATTESTER.indexOf("await ctx.prismaTimer.$transaction(operations);"));
    expect(ops).toMatch(/ctx\.prismaTimer\.dailySheet\.updateMany\(\{\s+where: \{ id: \{ in: uniqueSheetIds \} \},\s+data: \{ updatedAt: naa \},\s+\}\)/);
  });
});
