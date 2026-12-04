import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formaterBelop, formaterMengde, formaterTimer } from "./tallformat";

/**
 * F4 (ORDRE F1–F6 MOBIL, 2026-12-04): ett tallformat på telefonen — delt
 * `formaterTimer`/`formaterMengde`/`formaterBelop` (S0), som web.
 */
describe("F4 tallformat på telefonen", () => {
  it("timer to desimaler, mengde én (to ved hundredeler), beløp to — nb", () => {
    expect([5, 7.5, 2.25, 1 / 3, 0].map((n) => formaterTimer(n, "nb"))).toEqual(["5,00", "7,50", "2,25", "0,33", "0,00"]);
    expect([10, 2.3, 2.25].map((n) => formaterMengde(n, "nb"))).toEqual(["10,0", "2,3", "2,25"]);
    expect(formaterBelop(12.5, "nb")).toBe("12,50");
  });
  it("desimaltegn etter språket", () => {
    expect(formaterTimer(7.5, "en")).toBe("7.50");
  });

  const rot = join(__dirname, "..", "..");
  const les = (p: string) => readFileSync(join(rot, p), "utf8");
  const VISNING = [
    "src/components/DagstotalBanner.tsx",
    "src/components/UkeTotalBanner.tsx",
    "src/components/DagsseddelListe.tsx",
    "src/components/timer-detalj/ProsjektGruppe.tsx",
    "src/components/timer-detalj/SummeringsBanner.tsx",
    "src/components/timer-detalj/TimerSeksjon.tsx",
    "src/components/timer-detalj/MaskinSeksjon.tsx",
    "src/components/timer-detalj/TilleggSeksjon.tsx",
    "src/components/timer-detalj/UtleggSeksjon.tsx",
    "src/components/timer-detalj/BekreftDagLonnUtlegg.tsx",
    "src/components/timer-detalj/KortVareforbrukModal.tsx",
    "src/components/timer-detalj/VareforbrukLesListe.tsx",
    "src/components/timer-detalj/prosjektkort/ProsjektkortDagsoversikt.tsx",
    "src/components/timer-detalj/prosjektkort/ProsjektkortSamleside.tsx",
    "src/components/timer-detalj/prosjektkort/DagSeksjon.tsx",
    "app/timer/mine.tsx",
    "app/timer/[id].tsx",
    "app/timer/[id]/kort/[projectId].tsx",
    "app/timer/attestering/index.tsx",
    // RETUR F1–F6 pkt 3 (Kontrollørens merknad 3):
    "app/timer/[id]/prosjektkort.tsx",
    "src/components/HjemTimerChip.tsx",
    "src/components/timer-attestering/AttesteringDetaljMobil.tsx",
  ];
  /**
   * Visning formatert uten lib/tallformat: `.toFixed(n)` som i18n-verdi (`timer: x.toFixed(1),`), i JSX
   * (`{x.toFixed(2)}`) eller i mal (`${x.toFixed(2)}`), eller `String(<sum>)` (M24). Inndataverdier i
   * skjemafelt (punktum-desimal) er ikke visning og fanges ikke.
   */
  const egenFormatering = (s: string) =>
    /:\s*[\w.()]+\.toFixed\(\d\)\s*,/.test(s) ||
    /\{\s*[\w.()]+\.toFixed\(\d\)\s*\}/.test(s) ||
    /\$\{[^}]*\.toFixed\(\d\)\}/.test(s) ||
    /String\(\s*\w*[sS]um\w*\s*\)/.test(s);
  it.each(VISNING)("%s viser tall med lib/tallformat, ingen egen formatering", (p) => {
    const s = les(p);
    expect(s).toMatch(/from "[./]*(src\/)?lib\/tallformat"/);
    expect(s).not.toContain("formatKortTall");
    // Visning i JSX/tekst: ingen `.toFixed(2)}` eller `toFixed(2) }` igjen.
    expect(s).not.toMatch(/\.toFixed\(2\)\s*\}/);
    expect(s).not.toMatch(/: \w+(\.\w+)*\.toFixed\(2\),?\s*\n?\s*[})]/);
    expect(egenFormatering(s)).toBe(false);
  });
  it("negativkontroll: toFixed(1) i i18n-verdi og String(dagSum) i samlesiden fanges (M24)", () => {
    const samle = les("src/components/timer-detalj/prosjektkort/ProsjektkortSamleside.tsx");
    expect(egenFormatering(samle)).toBe(false);
    const mutert = samle.replace("timer: formaterTimer(dagSum),", "timer: String(dagSum),");
    expect(mutert).not.toBe(samle);
    expect(egenFormatering(mutert)).toBe(true);
    const id = les("app/timer/[id].tsx");
    const mutertId = id.replace("timer: formaterTimer(totaltimer),", "timer: totaltimer.toFixed(1),");
    expect(mutertId).not.toBe(id);
    expect(egenFormatering(mutertId)).toBe(true);
  });
  it("prosjektkortMobil har ikke lenger formatKortTall", () => {
    expect(les("src/lib/prosjektkortMobil.ts")).not.toContain("formatKortTall");
  });
});
