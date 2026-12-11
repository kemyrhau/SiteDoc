// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aktivtKontrollpunkt, rundeSchema, sjekkNå, type Runde } from "../schema";
import { HØYDE_MERKNAD, HØYDE_SJEKK, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel } from "./panelOppsett";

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
    expect(sjekkNå({ pause: true, agentNaa: "SJEKK: a" })).toBe("a");
    expect(sjekkNå({ pause: true, agentNaa: "  SJEKK:a  " })).toBe("a");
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

describe("RETUR 2 2026-12-11 (runde 58, Kenneth: «radene er minimert slik at jeg ikke kan klikke inn i tekstboks når agenten melder Sjekk nå»)", () => {
  // Målt i lokaltest før rettingen: panel 260 px, boks 60 px, Merknad og Forbedring 10 px høye.
  // jsdom har ingen layout; testen låser det som gir høyden: panelet vokser med boksen, og feltene
  // har tre linjer og krymper ikke (rull heller).
  const felt = (navn: string) => screen.getByLabelText(navn) as HTMLTextAreaElement;

  it("ved «Sjekk nå»: panelet vokser med boksen, feltene har tre linjer og klemmes ikke", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag" }));
    const h = `${260 + HØYDE_SJEKK + HØYDE_MERKNAD}px`;
    expect(screen.getByTestId("testpanel").style.height).toBe(h);
    expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe(h);
    expect(felt("Forbedring").rows).toBe(3);
    expect(felt("Forbedring").className.split(" ")).toContain("shrink-0");
    expect(felt("Merknad").rows).toBe(3);
    expect(felt("Merknad").parentElement!.className.split(" ")).toContain("shrink-0");
    for (const navn of ["Merknad", "Forbedring"]) expect(felt(navn).disabled).toBe(false);
    fireEvent.change(felt("Merknad"), { target: { value: "ser riktig ut" } });
    expect(felt("Merknad").value).toBe("ser riktig ut");
  });

  it("uten «SJEKK:» er boks-tillegget og Forbedring som før", async () => {
    await vis(lagRunde({ pause: true, agentNaa: "går til Attestering" }));
    expect(screen.getByTestId("testpanel").style.height).toBe(`${260 + HØYDE_MERKNAD}px`);
    expect(felt("Forbedring").rows).toBe(2);
    expect(felt("Forbedring").className.split(" ")).not.toContain("shrink-0");
  });
});

describe("TILLEGG til RETUR 2 2026-12-11 (Kenneth: «når testagenten har gjort klart et steg for meg å teste, da kan jeg ikke fylle inn avvik. vinduet er så smalt at jeg ikke ser hva jeg skriver»)", () => {
  // Målt i lokaltest før: Merknad 320 px bred (høyrekolonnen w-80), 41 px høy; 10 px ved «Sjekk nå».
  // Krav: full panelbredde, minst tre synlige linjer, vokser med teksten — i begge tilstandene.
  const merknad = () => screen.getByLabelText("Merknad") as HTMLTextAreaElement;
  const klarForKenneth = (): Runde => {
    const r = lagRunde({ agentNaa: "Steg 1 ferdig. Velg Godkjent eller Avvik og trykk Neste." });
    r.steg[0] = { ...r.steg[0]!, status: "venter_kenneth", agentSa: "Normen vises", agentVurdering: "godkjent" };
    return r;
  };

  it.each([
    ["steg klart for Kenneth", klarForKenneth],
    ["«Sjekk nå»", () => lagRunde({ pause: true, agentNaa: "SJEKK: Normen for lørdag" })],
  ])("%s: merknad i egen rad med full panelbredde, tre linjer, kan skrives i", async (_navn, lag) => {
    await vis(lag());
    const panel = screen.getByTestId("testpanel");
    const rad = merknad().parentElement!;
    // Egen rad rett under panelet (ikke i høyrekolonnen på 320 px), feltet fyller raden.
    expect(rad.parentElement).toBe(panel);
    expect(merknad().className.split(" ")).toEqual(expect.arrayContaining(["block", "w-full"]));
    expect(merknad().closest(".w-80")).toBeNull();
    expect(merknad().rows).toBe(3);
    expect(merknad().disabled).toBe(false);
    fireEvent.change(merknad(), { target: { value: "Avvik: summen mangler" } });
    expect(merknad().value).toBe("Avvik: summen mangler");
  });

  it("vokser med teksten, opp til 180 px (deretter ruller feltet)", async () => {
    // jsdom har ingen layout: scrollHeight følger antall linjer (20 px pr. linje + 8 px luft).
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
      configurable: true,
      get(this: HTMLTextAreaElement) {
        return Math.max(3, this.value.split("\n").length) * 20 + 8;
      },
    });
    try {
      await vis(klarForKenneth());
      expect(merknad().style.height).toBe("70px");
      fireEvent.change(merknad(), { target: { value: "1\n2\n3\n4\n5" } });
      expect(merknad().style.height).toBe("110px");
      fireEvent.change(merknad(), { target: { value: Array.from({ length: 20 }, (_, i) => i).join("\n") } });
      expect(merknad().style.height).toBe("180px");
      expect(merknad().style.maxHeight).toBe("180px");
    } finally {
      delete (HTMLTextAreaElement.prototype as unknown as Record<string, unknown>).scrollHeight;
      if (original) Object.defineProperty(HTMLElement.prototype, "scrollHeight", original);
    }
  });

  it("ved bla til et annet steg vises ingen merknadsrad, og panelet er 260 px", async () => {
    const r = klarForKenneth();
    const ferdig = { ...r.steg[0]!, nr: 1, status: "ferdig" as const, kenneth: { vurdering: "godkjent" as const, merknad: "", forbedring: "", tid: TID } };
    await vis({ ...r, steg: [ferdig, { ...r.steg[0]!, nr: 2, hvaTestes: "Steg 2" }] });
    expect(screen.getByLabelText("Merknad")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Forrige steg" }));
    expect(screen.queryByLabelText("Merknad")).toBeNull();
    expect(screen.getByTestId("testpanel").style.height).toBe("260px");
  });
});
