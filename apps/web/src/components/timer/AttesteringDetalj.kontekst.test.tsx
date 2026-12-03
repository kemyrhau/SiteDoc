// @vitest-environment jsdom
/**
 * RETUR 08d2aef9 (Kontrollør), runde 25 funn 1 (Kenneth 2026-12-02 «bestille 1»): koblingen
 * `AttesteringDetalj` → `AttesteringDetaljEdit` bærer `prosjektKontekst`. En prosjektattestant
 * som åpner «Rediger» fra detaljsiden får bare sine prosjekter (pluss radens eget) i velgeren —
 * ikke resten av firmalista. Firmaadmin (ingen kontekst) får hele firmalista med interne.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: data[navn], isLoading: false, error: null, refetch: () => {} });
        if (p === "useMutation") return () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false });
        if (p === "useUtils") return () => lag([]);
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  return { data, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));
vi.mock("@/components/attestering/AttesteringTabell", async (orig) => ({
  ...(await orig<typeof import("@/components/attestering/AttesteringTabell")>()),
  AttesteringTabell: () => null,
}));
vi.mock("@/components/attestering/useAttesteringModell", () => ({ useAttesteringModell: () => [] }));
vi.mock("@/components/timer/ForslagValgSeksjon", () => ({ ForslagValgSeksjon: () => null }));
vi.mock("@/components/timer/StatusBadge", () => ({ StatusBadge: () => null }));

import { AttesteringDetalj } from "@/components/timer/AttesteringDetalj";

const FIRMALISTE = [
  { id: "pA", name: "Skole", internalProjectNumber: "1001" },
  { id: "pB", name: "Hall", internalProjectNumber: "1002" },
  { id: "pI", name: "Internt arbeid", internalProjectNumber: null, type: "internt" },
];

const RAD = {
  id: "t1", lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: null, projectId: "pA", byggeplassId: null,
  fraTid: "07:00", tilTid: "15:00", timer: "8", attestertStatus: "pending",
};

function aapneRediger(prosjektKontekst?: ReadonlySet<string>) {
  h.data["prosjekt.hentForTimer"] = FIRMALISTE;
  h.data["timer.dagsseddel.hentForAttestering"] = {
    id: "s1", organizationId: "org1", userId: "u1", dato: "2026-12-01", status: "sent",
    timer: [RAD], tillegg: [], maskiner: [], varer: [], utlegg: [],
    ansatt: { id: "u1", name: "Kari Nordmann", email: "k@x" }, prosjekt: null,
    redigerTillatt: true, egneTimer: false, dagsnorm: 7.5, fravaerNormtakBrudd: null, ukeAvvikRadIder: [],
  };
  const { container } = render(<AttesteringDetalj sheetId="s1" prosjektKontekst={prosjektKontekst} tilbakeUrl="/dashbord/attestering" />);
  fireEvent.click(screen.getByRole("button", { name: /timer\.rediger\.knapp/ }));
  return Array.from(container.querySelectorAll("option")).map((o) => o.value).filter((v) => v.startsWith("p"));
}

describe("RETUR 08d2aef9 — detaljsiden sender prosjektKontekst videre til «Rediger»", () => {
  afterEach(cleanup);

  it("prosjektattestant (kontekst pA): bare pA i velgeren — ikke pB eller det interne", () => {
    const valg = aapneRediger(new Set(["pA"]));
    expect(valg).toContain("pA");
    expect(valg).not.toContain("pB");
    expect(valg).not.toContain("pI");
  });

  it("firmaadmin (ingen kontekst): hele firmalista med interne", () => {
    expect(aapneRediger()).toEqual(expect.arrayContaining(["pA", "pB", "pI"]));
  });
});

describe("R33-L — detaljsiden for en returnert dag sier ikke at noe venter på attestering", () => {
  // Testpanel runde 37 steg 3: «1 rader venter på attestering» på en returnert dag.
  afterEach(cleanup);
  function visDag(status: string) {
    h.data["prosjekt.hentForTimer"] = FIRMALISTE;
    h.data["timer.dagsseddel.hentForAttestering"] = {
      id: "s1", organizationId: "org1", userId: "u1", dato: "2026-12-03", status,
      timer: [RAD], tillegg: [], maskiner: [], varer: [], utlegg: [],
      ansatt: { id: "u1", name: "Kari Nordmann", email: "k@x" }, prosjekt: null,
      redigerTillatt: true, egneTimer: false, dagsnorm: 7.5, fravaerNormtakBrudd: null, ukeAvvikRadIder: [],
    };
    return render(<AttesteringDetalj sheetId="s1" tilbakeUrl="/dashbord/attestering" />);
  }

  it("returnert dag: «Til retting»-teksten, ikke «venter på attestering»", () => {
    const { container } = visDag("returned");
    expect(container.textContent).toContain("timer.attestering.container.tilRetting");
    expect(container.textContent).not.toContain("timer.attestering.container.pending");
  });

  it("negativkontroll: sendt dag sier fortsatt at radene venter", () => {
    const { container } = visDag("sent");
    expect(container.textContent).toContain("timer.attestering.container.pending");
    expect(container.textContent).not.toContain("timer.attestering.container.tilRetting");
  });
});
