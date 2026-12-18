// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { aktivtKontrollpunkt, rundeSchema, sjekkNå, type Runde } from "../schema";
import { FELT_GRUNN, FELT_MAKS, HØYDE_FELT, HØYDE_SJEKK, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel, HØYT_VINDU, settVindushøyde } from "./panelOppsett";

// Vekst under taket måles i et høyt vindu (panelOppsett: settVindushøyde).
let tilbakeVindu: () => void = () => {};
beforeEach(() => {
  tilbakeVindu = settVindushøyde(HØYT_VINDU);
  // Visningen lagres pr. fane (sessionStorage); fersk fane pr. test.
  vi.stubGlobal("sessionStorage", minneLagring());
});
afterEach(() => tilbakeVindu());

/**
 * ORDRE 2026-12-10 «testpanelet: tydelig «Sjekk nå» ved kontrollpunkt». FASIT (Kenneth): «be agenten
 * stoppe opp og be meg sjekke der det skal kontrolleres og hva som kontrolleres … la meg klikke
 * fortsett når jeg fikk se og analysert det jeg trenger å se».
 * 1 — pause + «SJEKK: …» gir en stor boks med teksten og «Fortsett» inne i boksen.
 * 2 — `kontrollpunkter[]` vises som nummerert liste, det aktive uthevet.
 * 3 — minimert panel: toppstripa viser «Sjekk nå: …» og «Fortsett».
 * 4 — uten «SJEKK:» oppfører panelet seg som før.
 */

vi.mock("next/navigation", () => ({ usePathname: () => "/dashbord/timer/mine" }));

const TID = "2026-12-10T10:00:00.000Z";
const lagRunde = (o: { pause?: boolean; agentNaa?: string | null; logg?: string[]; punkter?: boolean } = {}): Runde => ({
  runde: "r40",
  hash: "be6160d1",
  pause: o.pause ?? false,
  agentNaa: o.agentNaa ?? null,
  steg: [
    {
      nr: 1,
      hvaTestes: "Steg 1",
      handling: "Åpne attesteringen",
      forventet: "Normen vises",
      agentSa: null,
      agentVurdering: null,
      status: "venter_agent",
      kenneth: null,
      agentLogg: (o.logg ?? []).map((tekst) => ({ tekst, tid: TID })),
      ...(o.punkter === false
        ? {}
        : {
            kontrollpunkter: [
              { hva: "Normen for lørdag", side: "Timer → Attestering" },
              { hva: "Overtid i uka", side: "Timer → Attestering" },
            ],
          }),
    },
  ],
});

let fetchMock: ReturnType<typeof vi.fn>;
async function vis(runde: Runde, minimert = false) {
  const lagring = minneLagring();
  if (minimert) lagring.setItem("sitedoc-testpanel-minimert", "1");
  vi.stubGlobal("localStorage", lagring);
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ runde })));
  vi.stubGlobal("fetch", fetchMock);
  const r = await renderPanel(<Testpanel />);
  await screen.findByText(/r40/);
  return r;
}
const poster = () =>
  fetchMock.mock.calls
    .map((k) => k[1] as RequestInit | undefined)
    .filter((i) => i?.method === "POST")
    .map((i) => JSON.parse(String(i?.body)) as unknown);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-testpanel");
});

describe("1 — «Sjekk nå»-boks ved kontrollpunkt", () => {
  it("viser teksten etter «SJEKK:» i boksen, med «Fortsett» inne i boksen og ikke i toppstripa", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag er 7,50 t" }));
    const boks = screen.getByTestId("testpanel-sjekk");
    expect(within(boks).getByText("Sjekk nå")).toBeTruthy();
    expect(within(boks).getByText("Normen for lørdag er 7,50 t")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Fortsett" })).toHaveLength(1);
    fireEvent.click(within(boks).getByRole("button", { name: "Fortsett" }));
    await vi.waitFor(() => expect(poster()).toEqual([{ type: "pause", pause: false }]));
    // Den lille «Pause — agenten venter»-linjen og «Agenten: SJEKK: …» gjentas ikke.
    expect(screen.queryByText("Pause — agenten venter")).toBeNull();
    expect(screen.queryByText(/Agenten: SJEKK/)).toBeNull();
  });

  it("«SJEKK:» uten pause gir ingen boks (agenten har ikke stoppet)", async () => {
    await vis(lagRunde({ pause: false, agentNaa: "SJEKK: Normen for lørdag" }));
    expect(screen.queryByTestId("testpanel-sjekk")).toBeNull();
  });
});

describe("2 — kontrollpunkter som nummerert liste, det aktive uthevet", () => {
  it("aktivt = siste «SJEKK:» som samsvarer med et punkt", async () => {
    await vis(
      lagRunde({
        pause: true,
        agentNaa: "SJEKK: Overtid i uka — 2,50 t",
        logg: ["går til Attestering", "SJEKK: Normen for lørdag", "SJEKK: Overtid i uka — 2,50 t"],
      }),
    );
    const liste = screen.getByTestId("testpanel-kontrollpunkter");
    expect(liste.tagName).toBe("OL");
    const punkter = within(liste).getAllByRole("listitem");
    expect(punkter.map((p) => p.textContent)).toEqual([
      "Normen for lørdag · Timer → Attestering",
      "Overtid i uka · Timer → Attestering",
    ]);
    expect(punkter[0]!.getAttribute("aria-current")).toBeNull();
    expect(punkter[1]!.getAttribute("aria-current")).toBe("step");
  });

  it("aktivt punkt står etter «Fortsett» (leses fra agentLogg)", () => {
    const steg = lagRunde({ logg: ["SJEKK: normen  FOR lørdag", "Fortsetter"] }).steg[0]!;
    expect(aktivtKontrollpunkt(steg, "Fortsetter")).toBe(0);
  });

  it("ingen treff gir ingen uthevet linje", () => {
    const steg = lagRunde({ logg: ["SJEKK: noe annet"] }).steg[0]!;
    expect(aktivtKontrollpunkt(steg, null)).toBeNull();
  });

  it("schemaet godtar kontrollpunkter og avviser tomt «hva»", () => {
    expect(rundeSchema.safeParse(lagRunde()).success).toBe(true);
    const feil = lagRunde();
    feil.steg[0]!.kontrollpunkter = [{ hva: "", side: "x" }];
    expect(rundeSchema.safeParse(feil).success).toBe(false);
  });
});

describe("3 — minimert panel", () => {
  it("toppstripa viser «Sjekk nå: …» og «Fortsett»", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag" }), true);
    expect(screen.queryByTestId("testpanel-sjekk")).toBeNull();
    expect(screen.getByTestId("testpanel-sjekk-stripe").textContent).toBe("Sjekk nå: Normen for lørdag");
    fireEvent.click(screen.getByRole("button", { name: "Fortsett" }));
    await vi.waitFor(() => expect(poster()).toEqual([{ type: "pause", pause: false }]));
  });
});

describe("4 — uten «SJEKK:» som før", () => {
  it("vanlig pause: «Fortsett» i toppstripa, liten pauselinje, «Agenten: …»", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "går til Attestering", punkter: false }));
    expect(screen.queryByTestId("testpanel-sjekk")).toBeNull();
    expect(screen.queryByTestId("testpanel-kontrollpunkter")).toBeNull();
    expect(screen.getByText("Pause — agenten venter")).toBeTruthy();
    expect(screen.getByText("Agenten: går til Attestering")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Fortsett" })).toHaveLength(1);
  });

  it("minimert uten SJEKK: ingen «Sjekk nå» i stripa", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "går til Attestering" }), true);
    expect(screen.queryByTestId("testpanel-sjekk-stripe")).toBeNull();
    expect(screen.getByRole("button", { name: "Fortsett" })).toBeTruthy();
  });

  it("sjekkNå: kun med pause og prefiks", () => {
    expect(sjekkNå({ pause: true, agentNaa: "SJEKK: a" })?.tekst).toBe("a");
    expect(sjekkNå({ pause: true, agentNaa: "  SJEKK:a  " })?.tekst).toBe("a");
    expect(sjekkNå({ pause: true, agentNaa: "SJEKK:" })).toBeNull();
    expect(sjekkNå({ pause: false, agentNaa: "SJEKK: a" })).toBeNull();
    expect(sjekkNå({ pause: true, agentNaa: "sjekk dette" })).toBeNull();
    expect(sjekkNå(null)).toBeNull();
  });
});

describe("RETUR 1 2026-12-10 — V1–V3 og `side` valgfri", () => {
  it("V1 (K1): åpent panel har ingen «Sjekk nå» i toppstripa — teksten står bare i boksen", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag" }));
    expect(screen.getByTestId("testpanel-sjekk")).toBeTruthy();
    expect(screen.queryByTestId("testpanel-sjekk-stripe")).toBeNull();
  });

  it("V2 (K2): bla tilbake til et ferdig steg med kontrollpunkter — listen vises", async () => {
    const r = lagRunde({ logg: ["SJEKK: Overtid i uka"] });
    const ferdig = { ...r.steg[0]!, status: "ferdig" as const, kenneth: { vurdering: "godkjent" as const, merknad: "", forbedring: "", tid: TID } };
    const runde: Runde = {
      ...r,
      steg: [ferdig, { ...r.steg[0]!, nr: 2, hvaTestes: "Steg 2", kontrollpunkter: undefined, agentLogg: [] }],
    };
    await vis(runde);
    expect(screen.queryByTestId("testpanel-kontrollpunkter")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Forrige steg" }));
    expect(screen.getByTestId("testpanel-bla")).toBeTruthy();
    const punkter = within(screen.getByTestId("testpanel-kontrollpunkter")).getAllByRole("listitem");
    expect(punkter).toHaveLength(2);
    expect(punkter[1]!.getAttribute("aria-current")).toBe("step");
  });

  it("V3 (K9): «SJEKK: <hva>» bare i agentNaa, tom agentLogg — punktet er uthevet", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "SJEKK: Overtid i uka", logg: [] }));
    const punkter = within(screen.getByTestId("testpanel-kontrollpunkter")).getAllByRole("listitem");
    expect(punkter[0]!.getAttribute("aria-current")).toBeNull();
    expect(punkter[1]!.getAttribute("aria-current")).toBe("step");
  });

  it("runde med kontrollpunkter uten `side` kan leses, og vises uten «·»", async () => {
    const r = lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag" });
    r.steg[0]!.kontrollpunkter = [{ hva: "Normen for lørdag" }];
    expect(rundeSchema.safeParse(r).success).toBe(true);
    await vis(r);
    const punkter = within(screen.getByTestId("testpanel-kontrollpunkter")).getAllByRole("listitem");
    expect(punkter.map((p) => p.textContent)).toEqual(["Normen for lørdag"]);
    expect(punkter[0]!.getAttribute("aria-current")).toBe("step");
  });
});

describe("VAKTTEST 2026-12-11 — feltene bredere framfor høyere (runde 58; Kenneth: «radene er minimert slik at jeg ikke kan klikke inn i tekstboks når agenten melder Sjekk nå», «vinduet er så smalt at jeg ikke ser hva jeg skriver», «jeg kunne skrive, men feltene ble veldig smale», «kanskje det er en fordel om feltene blir bredere istedenfor høyere»)", () => {
  // Målt i lokaltest før: Merknad og Forbedring i høyrekolonnen (w-80, 320 px), 41 px høye når steget
  // er klart, 10 px ved «Sjekk nå». Krav: like brede som panelets innhold, to linjer, vokser med teksten,
  // panelet ikke høyere enn nødvendig.
  const felt = (navn: string) => screen.getByLabelText(navn) as HTMLTextAreaElement;
  const klarForKenneth = (): Runde => {
    const r = lagRunde({ agentNaa: "Steg 1 ferdig. Velg Godkjent eller Avvik og trykk Neste." });
    r.steg[0] = { ...r.steg[0]!, status: "venter_kenneth", agentSa: "Normen vises", agentVurdering: "godkjent" };
    return r;
  };
  const sjekkTilstand = () => lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag" });

  it.each([
    ["steg klart for Kenneth", klarForKenneth, 260 + HØYDE_FELT],
    ["«Sjekk nå»", sjekkTilstand, 260 + HØYDE_SJEKK + HØYDE_FELT],
  ])("%s: Merknad og Forbedring like brede som panelets innhold, to linjer, kan skrives i", async (_navn, lag, høyde) => {
    await vis(lag());
    const panel = screen.getByTestId("testpanel");
    const rad = screen.getByTestId("testpanel-felt");
    // jsdom har ingen layout: bredden låses ved at raden ligger rett i panelets rulleområde (full bredde,
    // bare px-3 som resten av innholdet) og feltene fyller raden — ikke i høyrekolonnen på 320 px.
    expect(rad.parentElement).toBe(screen.getByTestId("testpanel-innhold"));
    expect(rad.parentElement?.parentElement).toBe(panel);
    expect(rad.className.split(" ")).toEqual(expect.arrayContaining(["px-3", "flex-col"]));
    expect(panel.style.height).toBe(`${høyde}px`);
    expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe(`${høyde}px`);
    for (const navn of ["Merknad", "Forbedring"]) {
      const f = felt(navn);
      expect(f.parentElement).toBe(rad);
      expect(f.className.split(" ")).toEqual(expect.arrayContaining(["block", "w-full", "shrink-0"]));
      expect(f.closest(".w-80")).toBeNull();
      expect(f.rows).toBe(2);
      expect(f.disabled).toBe(false);
      fireEvent.change(f, { target: { value: `${navn}: summen mangler` } });
      expect(f.value).toBe(`${navn}: summen mangler`);
    }
  });

  it("feltene vokser med teksten til FELT_MAKS, og panelet vokser like mye", async () => {
    // jsdom har ingen layout: scrollHeight følger antall linjer (20 px pr. linje + 8 px luft).
    Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
      configurable: true,
      get(this: HTMLTextAreaElement) {
        return Math.max(2, this.value.split("\n").length) * 20 + 8;
      },
    });
    try {
      await vis(klarForKenneth());
      const panel = screen.getByTestId("testpanel");
      expect(felt("Merknad").style.height).toBe(`${FELT_GRUNN}px`);
      expect(panel.style.height).toBe(`${260 + HØYDE_FELT}px`);
      fireEvent.change(felt("Merknad"), { target: { value: "1\n2\n3\n4" } });
      expect(felt("Merknad").style.height).toBe("90px");
      expect(panel.style.height).toBe(`${260 + HØYDE_FELT + 40}px`);
      fireEvent.change(felt("Forbedring"), { target: { value: Array.from({ length: 20 }, (_, i) => i).join("\n") } });
      expect(felt("Forbedring").style.height).toBe(`${FELT_MAKS}px`);
      expect(felt("Forbedring").style.maxHeight).toBe(`${FELT_MAKS}px`);
      expect(panel.style.height).toBe(`${260 + HØYDE_FELT + 40 + (FELT_MAKS - FELT_GRUNN)}px`);
    } finally {
      delete (HTMLTextAreaElement.prototype as unknown as Record<string, unknown>).scrollHeight;
    }
  });

  it("ved bla til et annet steg vises ingen feltrad, og panelet er 260 px", async () => {
    const r = klarForKenneth();
    const ferdig = { ...r.steg[0]!, nr: 1, status: "ferdig" as const, kenneth: { vurdering: "godkjent" as const, merknad: "", forbedring: "", tid: TID } };
    await vis({ ...r, steg: [ferdig, { ...r.steg[0]!, nr: 2, hvaTestes: "Steg 2" }] });
    expect(screen.getByTestId("testpanel-felt")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Forrige steg" }));
    expect(screen.queryByTestId("testpanel-felt")).toBeNull();
    expect(screen.getByTestId("testpanel").style.height).toBe("260px");
  });
});

describe("VAKTTEST 2026-12-12 — «Sjekk nå» viser linjene (Kenneth: «jeg klarer ikke å tolke om handlingen ble som forventet eller om det er avvik»)", () => {
  // Vedtak: én linje pr. forventning, Forventet → Fikk → ✓/✗ (lokal-dev.md § 7). Målt før: teksten sto i
  // en div uten whitespace-pre-line (linjeskift ble mellomrom), og boksen hadde fast høyde (68 px).
  const fem = [
    "Normen for lørdag: forventet 0 t → fikk 0 t ✓",
    "Overtid lørdag: forventet 7,5 t → fikk 7,5 t ✓",
    "Lønnsart: forventet 50 % → fikk 50 % ✓",
    "Sum uke: forventet 45 t → fikk 37,5 t ✗",
    "Merknad vist: forventet ja → fikk ja ✓",
  ].join("\n");
  const femLinjer = () => lagRunde({ pause: true, agentNaa: `SJEKK: ${fem}` });

  it("linjeskiftene vises: teksten beholder \\n og boksen bryter linjer", async () => {
    await vis(femLinjer());
    const tekst = screen.getByTestId("testpanel-sjekk-tekst");
    expect(tekst.textContent).toBe(fem);
    expect(tekst.className.split(" ")).toEqual(expect.arrayContaining(["whitespace-pre-line", "break-words"]));
  });

  it("boksen vokser med linjene og panelet like mye; Merknad, Forbedring og Fortsett står", async () => {
    // jsdom har ingen layout: «Sjekk nå»-boksen er 36 px + 24 px pr. linje, alt annet 0.
    const før = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        if (this.dataset.testid !== "testpanel-sjekk") return 0;
        const t = this.querySelector('[data-testid="testpanel-sjekk-tekst"]')?.textContent ?? "";
        return 36 + t.split("\n").length * 24;
      },
    });
    try {
      await vis(femLinjer());
      const panel = screen.getByTestId("testpanel");
      // 5 linjer: boks 156 px + 8 px luft.
      expect(panel.style.height).toBe(`${260 + 164 + HØYDE_FELT}px`);
      expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe(`${260 + 164 + HØYDE_FELT}px`);
      const boks = screen.getByTestId("testpanel-sjekk");
      expect(within(boks).getByRole("button", { name: "Fortsett" })).toBeTruthy();
      for (const navn of ["Merknad", "Forbedring"]) {
        const f = screen.getByLabelText(navn) as HTMLTextAreaElement;
        expect(f.parentElement).toBe(screen.getByTestId("testpanel-felt"));
        expect(f.rows).toBe(2);
        expect(f.disabled).toBe(false);
      }
    } finally {
      if (før) Object.defineProperty(HTMLElement.prototype, "offsetHeight", før);
    }
  });

  it("én linje: panelet som før (HØYDE_SJEKK)", async () => {
    const før = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.testid === "testpanel-sjekk" ? 60 : 0;
      },
    });
    try {
      await vis(lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag" }));
      expect(screen.getByTestId("testpanel").style.height).toBe(`${260 + HØYDE_SJEKK + HØYDE_FELT}px`);
    } finally {
      if (før) Object.defineProperty(HTMLElement.prototype, "offsetHeight", før);
    }
  });
});

describe("VAKTTEST 2026-12-12 — «Sjekk nå» delt i hensikt (sort) og resultat (blått ok / rødt feilet) (Kenneth: «resultat kortest mulig og isolert til kun den delen som ble utført nå», «med så mye tekst som dette -> drukner jeg»)", () => {
  const strukturert = (o: { testdata?: string; punkt?: number; agentNaa?: string } = {}): Runde => ({
    ...lagRunde({ pause: true, agentNaa: o.agentNaa ?? "Gjort: eksporterte PDF" }),
    sjekk: {
      hensikt: "Intern, 30.11–06.12 → Eksporter → Fakturagrunnlag (.pdf)",
      resultat: [
        { tekst: "PDF 126 KB", ok: true },
        { tekst: "meny lukket", ok: true },
        { tekst: "malens oppsett", ok: true },
        { tekst: "sum 37,5 t", ok: false },
      ],
      ...(o.testdata ? { testdata: o.testdata } : {}),
      ...(o.punkt ? { punkt: o.punkt } : {}),
    },
  });

  it("hensikt sort; ok-del blå med ✓ grønn, feilet del rød i sin helhet; Fortsett i boksen (RETTING: «blå skrift med hva som ble oppnådd og er ok, dersom noe feiler rød tekst»)", async () => {
    const r = strukturert();
    expect(rundeSchema.safeParse(r).success).toBe(true);
    await vis(r);
    const boks = screen.getByTestId("testpanel-sjekk");
    const hensikt = within(boks).getByTestId("testpanel-sjekk-hensikt");
    expect(hensikt.textContent).toBe("Intern, 30.11–06.12 → Eksporter → Fakturagrunnlag (.pdf)");
    expect(hensikt.className.split(" ")).toContain("text-gray-900");
    const resultat = within(boks).getByTestId("testpanel-sjekk-resultat");
    expect(resultat.className.split(" ")).not.toContain("text-blue-700");
    const deler = within(resultat).getAllByRole("listitem");
    expect(deler.map((d) => d.textContent)).toEqual(["PDF 126 KB ✓", "meny lukket ✓", "malens oppsett ✓", "sum 37,5 t ✗"]);
    for (const d of deler.slice(0, 3)) {
      expect(d.className.split(" ")).toContain("text-blue-700");
      expect(d.className.split(" ")).not.toContain("text-red-600");
    }
    expect(deler[3]!.className.split(" ")).toContain("text-red-600");
    expect(deler[3]!.className.split(" ")).not.toContain("text-blue-700");
    // Samme gule boks: ingen egne bokser, brikker eller bakgrunner inni.
    expect(within(boks).getByTestId("testpanel-sjekk-resultat").parentElement!.querySelectorAll('[class*="bg-"]').length).toBe(0);
    expect(within(deler[0]!).getByText("✓").className).toContain("text-green-600");
    expect(within(deler[3]!).getByText("✗").className).toContain("text-red-600");
    expect(within(boks).queryByTestId("testpanel-sjekk-testdata")).toBeNull();
    expect(within(boks).queryByTestId("testpanel-sjekk-tekst")).toBeNull();
    expect(within(boks).getByRole("button", { name: "Fortsett" })).toBeTruthy();
    expect(screen.getByLabelText("Merknad")).toBeTruthy();
    expect(screen.getByLabelText("Forbedring")).toBeTruthy();
  });

  it("testdata vises liten og grå bare når feltet finnes", async () => {
    await vis(strukturert({ testdata: "Ola Testesen, uke 49" }));
    const td = screen.getByTestId("testpanel-sjekk-testdata");
    expect(td.textContent).toBe("Ola Testesen, uke 49");
    expect(td.className.split(" ")).toEqual(expect.arrayContaining(["text-xs", "text-gray-500"]));
  });

  it("minimert: stripa viser hensikten", async () => {
    await vis(strukturert(), true);
    expect(screen.getByTestId("testpanel-sjekk-stripe").textContent).toBe(
      "Sjekk nå: Intern, 30.11–06.12 → Eksporter → Fakturagrunnlag (.pdf)",
    );
  });

  it("uthevingen følger sjekk.punkt, ikke tekstmatch («Gjort: …» traff ikke, målt av Fabel)", async () => {
    await vis(strukturert({ punkt: 2 }));
    const punkter = within(screen.getByTestId("testpanel-kontrollpunkter")).getAllByRole("listitem");
    expect(punkter[0]!.getAttribute("aria-current")).toBeNull();
    expect(punkter[1]!.getAttribute("aria-current")).toBe("step");
  });

  it("aktivtKontrollpunkt: punkt slår tekst; utenfor listen faller til tekstmatch", () => {
    const steg = lagRunde({ logg: ["SJEKK: Normen for lørdag"] }).steg[0]!;
    expect(aktivtKontrollpunkt(steg, "Gjort: noe", 2)).toBe(1);
    expect(aktivtKontrollpunkt(steg, "Gjort: noe", 9)).toBe(0);
    expect(aktivtKontrollpunkt(steg, "Gjort: noe", null)).toBe(0);
  });

  it("uten pause vises ingen boks; uten sjekk faller den til agentNaa", async () => {
    expect(sjekkNå({ ...strukturert(), pause: false })).toBeNull();
    expect(sjekkNå({ pause: true, agentNaa: "SJEKK: a\nb", sjekk: null })).toEqual({ tekst: "a\nb", strukturert: null });
  });

  it("schemaet avviser tom hensikt og tomt resultat-tekst", () => {
    const r = strukturert();
    expect(rundeSchema.safeParse({ ...r, sjekk: { ...r.sjekk!, hensikt: "" } }).success).toBe(false);
    expect(rundeSchema.safeParse({ ...r, sjekk: { ...r.sjekk!, resultat: [{ tekst: "", ok: true }] } }).success).toBe(false);
  });
});

describe("RETUR 1 2026-12-12 (Kontrollør) — vilkår V1 og V2", () => {
  const strukturert = (): Runde => ({
    ...lagRunde({ pause: true, agentNaa: "Gjort: eksporterte PDF" }),
    sjekk: {
      hensikt: "Intern, 30.11–06.12 → Eksporter → Fakturagrunnlag (.pdf)",
      resultat: [
        { tekst: "PDF 126 KB", ok: true },
        { tekst: "sum 37,5 t", ok: false },
      ],
    },
  });

  it("V1: boksen måles på nytt når ResizeObserver melder ny høyde (bredden endret, linjene brutt om), og panelet vokser", async () => {
    // Ordren: «hele teksten alltid synlig». Smalere vindu bryter linjene om; boksen må måles igjen.
    const observerte: Element[] = [];
    let tilbakekall: (() => void) | null = null;
    class FalskRO {
      constructor(cb: () => void) {
        tilbakekall = cb;
      }
      observe(el: Element) {
        observerte.push(el);
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FalskRO);
    let målt = 60;
    const før = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.testid === "testpanel-sjekk" ? målt : 0;
      },
    });
    try {
      await vis(strukturert());
      const boks = screen.getByTestId("testpanel-sjekk");
      const panel = screen.getByTestId("testpanel");
      expect(observerte).toContain(boks);
      expect(panel.style.height).toBe(`${260 + HØYDE_SJEKK + HØYDE_FELT}px`);
      // Smalere vindu: boksen er nå 140 px høy. Uten ny måling står panelet på 68 px tillegg.
      målt = 140;
      await act(async () => {
        tilbakekall?.();
      });
      expect(panel.style.height).toBe(`${260 + 148 + HØYDE_FELT}px`);
      expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe(`${260 + 148 + HØYDE_FELT}px`);
    } finally {
      if (før) Object.defineProperty(HTMLElement.prototype, "offsetHeight", før);
    }
  });

  it("V2: resultatlista og linjene har ingen bakgrunn, ramme eller avrunding (presisering: «Ingen egne bokser, brikker eller bakgrunner»)", async () => {
    await vis(strukturert());
    const resultat = screen.getByTestId("testpanel-sjekk-resultat");
    const elementer = [resultat, ...within(resultat).getAllByRole("listitem"), ...Array.from(resultat.querySelectorAll<HTMLElement>("li *"))];
    expect(elementer.length).toBeGreaterThan(2);
    for (const el of elementer) {
      const forbudt = el.className
        .toString()
        .split(/\s+/)
        .filter((k) => /^(bg-|border|rounded)/.test(k));
      expect(forbudt).toEqual([]);
    }
    for (const id of ["testpanel-sjekk-hensikt"]) {
      expect(screen.getByTestId(id).className.split(/\s+/).filter((k: string) => /^(bg-|border|rounded)/.test(k))).toEqual([]);
    }
  });
});
