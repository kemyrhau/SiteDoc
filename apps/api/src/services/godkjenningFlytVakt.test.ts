import { describe, it, expect } from "vitest";
import { validerFlytMalsett, validerMalIFlyter } from "./godkjenningFlytVakt";

// TILLEGG 2/3 (Kenneth 2026-12-19): «si fra ved oppretting hvorfor noe avvises, endten det er andre maler
// fra før inne eller at noen legger til maler etterpå». Serveren gir samme nøkkel som web viser.
const kategori: Record<string, string> = { gm: "godkjenning", teo: "godkjenning", av: "oppgave", sj: "sjekkliste" };
const koblinger: Array<{ dokumentflytId: string; templateId: string }> = [
  { dokumentflytId: "fGodkjenning", templateId: "gm" },
  { dokumentflytId: "fOppgave", templateId: "av" },
];

const db = {
  reportTemplate: {
    findMany: ({ where }: { where: { id: { in: string[] } } }) =>
      Promise.resolve(where.id.in.map((id) => ({ id, category: kategori[id]! }))),
    findUnique: ({ where }: { where: { id: string } }) => Promise.resolve({ category: kategori[where.id]! }),
  },
  dokumentflytMal: {
    findMany: ({ where }: { where: { dokumentflytId: string; templateId?: { not: string } } }) =>
      Promise.resolve(
        koblinger
          .filter((k) => k.dokumentflytId === where.dokumentflytId && k.templateId !== where.templateId?.not)
          .map((k) => ({ templateId: k.templateId, template: { category: kategori[k.templateId]! } })),
      ),
  },
} as unknown as Parameters<typeof validerFlytMalsett>[0];

async function nokkel(p: Promise<void>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as { cause?: { feilNokkel?: string } }).cause?.feilNokkel ?? "ukjent";
  }
}

describe("godkjenningFlytVakt", () => {
  it("(1) godkjenningsmal legges til flyt med andre maler", async () => {
    expect(await nokkel(validerFlytMalsett(db, ["av", "gm"], "fOppgave"))).toBe("dokumentflyt.feil.flytHarAndreMaler");
    expect(await nokkel(validerMalIFlyter(db, "teo", ["fOppgave"]))).toBe("dokumentflyt.feil.flytHarAndreMaler");
  });

  it("(2) oppgave-/sjekklistemal legges til godkjenningsflyt", async () => {
    expect(await nokkel(validerFlytMalsett(db, ["gm", "sj"], "fGodkjenning"))).toBe("dokumentflyt.feil.godkjenningsflyt");
    expect(await nokkel(validerMalIFlyter(db, "av", ["fGodkjenning"]))).toBe("dokumentflyt.feil.godkjenningsflyt");
  });

  it("(3) andre godkjenningsmal", async () => {
    expect(await nokkel(validerFlytMalsett(db, ["gm", "teo"], "fGodkjenning"))).toBe("dokumentflyt.feil.harGodkjenningsmal");
    expect(await nokkel(validerMalIFlyter(db, "teo", ["fGodkjenning"]))).toBe("dokumentflyt.feil.harGodkjenningsmal");
  });

  it("ny flyt (uten id): rekkefølgen i malsettet avgjør", async () => {
    expect(await nokkel(validerFlytMalsett(db, ["av", "gm"]))).toBe("dokumentflyt.feil.flytHarAndreMaler");
    expect(await nokkel(validerFlytMalsett(db, ["gm", "av"]))).toBe("dokumentflyt.feil.godkjenningsflyt");
  });

  it("lovlig: ren godkjenningsflyt, uendret godkjenningsflyt, vanlig flyt", async () => {
    expect(await nokkel(validerFlytMalsett(db, ["teo"]))).toBeNull();
    expect(await nokkel(validerFlytMalsett(db, ["gm"], "fGodkjenning"))).toBeNull();
    expect(await nokkel(validerFlytMalsett(db, ["av", "sj"], "fOppgave"))).toBeNull();
    expect(await nokkel(validerMalIFlyter(db, "gm", ["fGodkjenning"]))).toBeNull(); // malen selv står der
  });
});
