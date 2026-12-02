/**
 * VAKTTEST A/B-merke på delte kort når dagen er låst (Kenneth 2026-12-02: «Det er det riktig at de da
 * står som vanlige kort i tidsrekkefølge. Men jeg hadde foretrukket at de fikk et merke som kun er
 * synlig i UI når dagen åpnes, gjerne A og B.»). På sendt/returnert/attestert dag står kortene etter
 * hverandre; kort fra en deling får «Kort A»/«Kort B» (`LaastParMerke`, `data-laast-par`). Ingen side om
 * side, ingen knapper. Kort uten deling har ikke merke.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useParams: () => ({ id: "s1" }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashbord/timer/s1",
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: "nb" },
  }),
}));

vi.mock("@/kontekst/prosjekt-kontekst", () => ({
  useProsjekt: () => ({ prosjektId: null }),
}));

vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        if (navn === "useQuery") {
          const key = sti.join(".");
          return (_i: unknown, opt?: { enabled?: boolean }) => ({
            data: opt?.enabled === false ? undefined : h.data[key],
            isLoading: false,
            refetch: () => {},
          });
        }
        if (navn === "useMutation") {
          return () => ({ mutate: () => {}, mutateAsync: async () => {}, isPending: false });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import Side from "./page";
import { dag7Data, DAG7_SEDEL } from "./testdata-dag7";

/** Dagen etter en deling kl. 15:30: k1 07:00–15:00 (ikke delt), k2 15:00–15:30 (A), k3 15:30–16:00 (B). */
function rendre(modus: "prosjektkort" | "dagskort", status: string, par = true) {
  const [r1, r2] = DAG7_SEDEL.timer;
  h.data = {
    ...dag7Data(modus),
    "timer.dagsseddel.hentMedId": {
      ...DAG7_SEDEL,
      status,
      timer: [r1!, { ...r2!, tilTid: "15:30", timer: "0.5" }, { ...r2!, id: "r3", fraTid: "15:30", tilTid: "16:00", timer: "0.5", kortId: "k3", createdAt: "2026-11-20T15:30:00.000Z" }],
      tillegg: [{ ...DAG7_SEDEL.tillegg[0]!, kortId: "k2" }],
      angreDelOppKort: ["k3"],
      delOppPar: par ? [{ kortIdA: "k2", kortIdB: "k3" }] : [],
    },
  };
  return renderToStaticMarkup(<Side />);
}

const merker = (html: string) => [...html.matchAll(/data-laast-par="(a|b)"/g)].map((m) => m[1]);
/** Prosjektkortene i rekkefølge: hvert korts markup fra rammen til neste ramme. */
const kortene = (html: string) => html.split('<div class="rounded-lg border bg-white').slice(1);

describe("låst dag — delte kort får «Kort A»/«Kort B», kortene står etter hverandre", () => {
  // Låst = sendt og attestert. Returnert er redigerbar for arbeideren (`erRedigerbar`), der står paret som på utkastet.
  for (const status of ["sent", "accepted"]) {
    it(`prosjektkort ${status}: k2 har A, k3 har B, k1 ingen; ingen side om side, ingen «Angre del opp»`, () => {
      const html = rendre("prosjektkort", status);
      const k = kortene(html);
      const kort = (klokke: string) => k.find((x) => x.includes(`>${klokke}`))!;
      expect(kort("07:00–15:00")).not.toContain("data-laast-par");
      expect(kort("15:00–15:30")).toContain('data-laast-par="a"');
      expect(kort("15:30–16:00")).toContain('data-laast-par="b"');
      expect(merker(html)).toEqual(["a", "b"]);
      expect(html).toContain("timer.attestering.registrering.kortA");
      expect(html).not.toContain("data-kort-par");
      expect(html).not.toContain("data-par-rolle");
      expect(html).not.toContain("angreDelOpp");
    });

    it(`dagskort ${status}: A-bøtta før B-bøtta, ingen side om side`, () => {
      const html = rendre("dagskort", status);
      expect(merker(html)).toEqual(["a", "b"]);
      const iA = html.indexOf('data-laast-par="a"');
      const iB = html.indexOf('data-laast-par="b"');
      // B-bøtta har k3 (15:30–16:00); A-bøtta står før den.
      expect(html.indexOf("16:00", iB)).toBeGreaterThan(iB);
      expect(iA).toBeLessThan(iB);
      expect(html).not.toContain("data-kort-par");
      expect(html).not.toContain("angreDelOpp");
    });
  }

  it("negativkontroll: uten par fra serveren er det ingen merker", () => {
    expect(merker(rendre("prosjektkort", "sent", false))).toEqual([]);
    expect(merker(rendre("dagskort", "sent", false))).toEqual([]);
  });

  for (const status of ["draft", "returned"]) {
    it(`${status} er uendret: paret med «Kort A»/«Kort B» i kortet, ikke det låste merket`, () => {
      const html = rendre("prosjektkort", status);
      expect(merker(html)).toEqual([]);
      expect(html).toContain('data-par-rolle="a"');
      expect(html).toContain('data-par-rolle="b"');
    });
  }
});
