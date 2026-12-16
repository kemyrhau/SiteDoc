// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { erGjennomgang, forSti, gjennomgangSti, rundeSchema, samletMerknad, type Runde } from "../schema";
import { FANE_NØKKEL, HØYDE_ÅPEN, panelTak, Testpanel } from "../Testpanel";
import { påPunktetsSide } from "../Nytt";
import { minneLagring, renderPanel, HØYT_VINDU, settVindushøyde } from "./panelOppsett";

// Vekst under taket måles i et høyt vindu (panelOppsett: settVindushøyde).
let tilbakeVindu: () => void = () => {};
beforeEach(() => {
  tilbakeVindu = settVindushøyde(HØYT_VINDU);
});
afterEach(() => tilbakeVindu());

/**
 * VAKTTEST 2026-12-13 — gjennomgang. Kenneth: «Er det en mulighet at agenten kjører gjennom testen selv. Og
 * linker til testsider kan åpnes av meg for kontroll etter testen. Jeg leser et resyme av testen, hver
 * fortsett har en link. Vis sort, blå og rød tekst slik testen i dag gjør. Det hadde vært fint å bare klikke
 * gjennom etterpå å verifisere mine eventuelle kommentarer, og da legge inn kommentar på rett side slik
 * testen gjør i dag?»
 *
 * Testdata: ekte runde 66-fil (relay/testrunder, kopiert 2026-12-13) — agenten skrev `punkt` som navn og
 * `url` som full adresse `http://localhost:3100/…`.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

const RÅ = readFileSync(path.join(__dirname, "runde-66-gjennomgang.json"), "utf8");
const STI = "/dashbord/firma/timer/rapport";

/** Runde 66 som rå JSON. `origin`: lenkenes vert byttes til testmiljøets (jsdom kjører ikke på :3100). */
function runde66(origin?: string): Record<string, unknown> & { steg: Record<string, unknown>[] } {
  const tekst = origin ? RÅ.split("http://localhost:3100").join(origin) : RÅ;
  return JSON.parse(tekst) as Record<string, unknown> & { steg: Record<string, unknown>[] };
}

describe("VAKTTEST 2026-12-13 gjennomgang — schema og lagring", () => {
  let dir: string;
  let fil: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "testpanel-gj-"));
    fil = path.join(dir, "r66.json");
    await writeFile(path.join(dir, "aktiv.json"), JSON.stringify({ fil: "r66.json" }));
    vi.stubEnv("SITEDOC_TESTPANEL_DIR", dir);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITEDOC_TESTPANEL", "1");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  const post = async (body: unknown) => {
    const { POST } = await import("@/app/api/testpanel/route");
    return POST(
      new Request("http://x/api/testpanel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  };
  const les = async () => JSON.parse(await readFile(fil, "utf8")) as Record<string, unknown> & { steg: Record<string, unknown>[] };

  it("ekte runde 66-fil godtas, og gjennomgangen står (3 + 3 punkter)", () => {
    const r = rundeSchema.parse(runde66());
    expect(r.steg.map((s) => s.gjennomgang?.length)).toEqual([3, 3]);
    expect(r.steg[0]!.gjennomgang![0]!.punkt).toBe("Navn og ledetekst");
    expect(erGjennomgang(r)).toBe(true);
    expect(erGjennomgang({ steg: r.steg.map((s) => ({ ...s, gjennomgang: undefined })) })).toBe(false);
    expect(erGjennomgang({ steg: r.steg.map((s) => ({ ...s, gjennomgang: [] })) })).toBe(false);
  });

  it("lenken: sti i appen, eller full adresse på samme vert — aldri en annen vert", () => {
    const o = "http://localhost:3100";
    expect(gjennomgangSti(`${o}${STI}`, o)).toBe(STI);
    expect(gjennomgangSti(`${o}${STI}?a=1#b`, o)).toBe(`${STI}?a=1#b`);
    expect(gjennomgangSti(STI, o)).toBe(STI);
    // RETUR 1 V2: full adresse på samme vert med `//` eller `/\` i stien ville åpnet en annen vert.
    for (const feil of [`http://localhost:3000${STI}`, `${o}//ond.no/x`, `${o}/\\ond.no`, "https://ond.no/x", "//ond.no/x", "/\\ond.no", "javascript:alert(1)", "rapport", ""]) {
      expect(gjennomgangSti(feil, o), feil).toBeNull();
    }
    expect(gjennomgangSti(undefined, o)).toBeNull();
    // En url som ikke kan brukes, avviser ikke rundefila: punktet vises uten lenke.
    const r = runde66();
    (r.steg[0]!.gjennomgang as Record<string, unknown>[])[0]!.url = "ikke en adresse";
    expect(rundeSchema.safeParse(r).success).toBe(true);
  });

  it("svar med punkter: `kenneth.punkter` + samme linjer i `merknad`; agentens felt står", async () => {
    const rå = runde66();
    await writeFile(fil, JSON.stringify(rå));
    const merknad = "Punkt 2 (Forhåndsvisning pr. valg): kortet er for smalt";
    const svar = await post({ type: "svar", nr: 1, vurdering: "avvik", merknad, forbedring: "", punkter: [{ punkt: 2, merknad: " kortet er for smalt " }] });
    expect(svar.status).toBe(200);
    const etter = await les();
    const s1 = etter.steg[0]!;
    expect(s1.status).toBe("ferdig");
    expect(s1.kenneth).toMatchObject({ vurdering: "avvik", merknad, punkter: [{ punkt: 2, merknad: "kortet er for smalt" }] });
    expect(s1.gjennomgang).toEqual(rå.steg[0]!.gjennomgang);
    expect(s1.fasit).toEqual(rå.steg[0]!.fasit);
    expect(etter.steg[1]).toEqual(rå.steg[1]);
  });

  it("svar uten punkter skriver ingen `punkter` (som før)", async () => {
    await writeFile(fil, JSON.stringify(runde66()));
    expect((await post({ type: "svar", nr: 1, vurdering: "godkjent", merknad: "", forbedring: "" })).status).toBe(200);
    expect((await les()).steg[0]!.kenneth).not.toHaveProperty("punkter");
  });

  it("samlet merknad: én linje pr. punkt i rekkefølge, med punktets navn", () => {
    const g = rundeSchema.parse(runde66()).steg[0]!.gjennomgang!;
    expect(
      samletMerknad(
        [
          { punkt: 3, merknad: "c" },
          { punkt: 1, merknad: " a " },
        ],
        g,
      ),
    ).toBe("Punkt 1 (Navn og ledetekst): a\nPunkt 3 (Arknavn og kolonnen «Jobb» i Excel): c");
  });
});

describe("VAKTTEST 2026-12-13 gjennomgang — panelet", () => {
  let runde: Runde;
  let fetchMock: ReturnType<typeof vi.fn>;
  let poster: Record<string, unknown>[];

  const lagRunde = (endre?: (r: ReturnType<typeof runde66>) => void): Runde => {
    const r = runde66(window.location.origin);
    endre?.(r);
    return rundeSchema.parse(r);
  };

  beforeEach(() => {
    push.mockClear();
    poster = [];
    runde = lagRunde();
    fetchMock = vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        poster.push(body);
        if (body.type === "svar") {
          runde = {
            ...runde,
            steg: runde.steg.map((s) =>
              s.nr === body.nr
                ? {
                    ...s,
                    status: "ferdig" as const,
                    kenneth: {
                      vurdering: body.vurdering as "godkjent" | "avvik",
                      merknad: String(body.merknad),
                      forbedring: String(body.forbedring),
                      tid: "2026-12-13T12:00:00.000Z",
                      punkter: body.punkter as { punkt: number; merknad: string }[],
                    },
                  }
                : s,
            ),
          };
        }
      }
      return new Response(JSON.stringify({ runde }));
    });
    vi.stubGlobal("localStorage", minneLagring());
    // Runde 66 har `fane`: testen står i agentens fane (Testfanen).
    const økt = minneLagring();
    økt.setItem(FANE_NØKKEL, String(runde66().fane));
    vi.stubGlobal("sessionStorage", økt);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-testpanel");
    document.documentElement.style.removeProperty("--testpanel-h");
  });

  const vis = async () => {
    await renderPanel(<Testpanel />);
    await screen.findByTestId("testpanel-resyme");
  };
  const klikk = async (navn: string | RegExp) => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: navn }));
      await new Promise((ok) => setTimeout(ok, 20));
    });
  };
  const nesteKnapp = () => screen.getByRole("button", { name: /^(Neste punkt|Til resymé|Lagre steg \d og gå videre)$/ });

  it("resymé er standard: alle steg og punkter, sort/blå/rød, testdata over «Åpne siden», halv høyde, siden flyttes ikke", async () => {
    runde = lagRunde((r) => {
      const g = r.steg[1]!.gjennomgang as { resultat: { ok: boolean }[] }[];
      g[1]!.resultat[0]!.ok = false;
    });
    await vis();
    const resyme = screen.getByTestId("testpanel-resyme");
    expect(within(screen.getByTestId("testpanel-resyme-steg-1")).getByText(/Steg 1 — Oppsettvalget kan forstås/)).toBeTruthy();
    expect(within(screen.getByTestId("testpanel-resyme-steg-2")).getByText(/Steg 2 — Reise av/)).toBeTruthy();
    const hensikter = within(resyme).getAllByTestId("testpanel-gj-hensikt");
    expect(hensikter).toHaveLength(6);
    for (const h of hensikter) expect(h.className).toContain("text-gray-900");
    const linjer = within(resyme).getAllByTestId("testpanel-gj-resultat").flatMap((ul) => Array.from(ul.querySelectorAll("li")));
    expect(linjer).toHaveLength(16);
    const røde = linjer.filter((li) => li.className.includes("text-red-600"));
    expect(røde).toHaveLength(1);
    expect(røde[0]!.textContent).toContain("03.12 Tilgangstest 1");
    expect(røde[0]!.textContent).toContain("✗");
    expect(linjer.filter((li) => li.className.includes("text-blue-700"))).toHaveLength(15);
    // Testdata står på egen linje rett over lenken (ordre 2026-12-13: «Åpne siden» nederst).
    const lenker = within(resyme).getAllByTestId("testpanel-gj-lenke");
    expect(lenker).toHaveLength(6);
    for (const l of lenker) expect(l.getAttribute("href")).toBe(STI);
    const td = within(resyme).getAllByTestId("testpanel-gj-testdata");
    expect(td).toHaveLength(6);
    expect(td[0]!.nextElementSibling).toBe(lenker[0]!.parentElement);
    expect(td[0]!.textContent).toContain("Ingen data; åpne Eksporter");
    expect(td[0]!.className).not.toMatch(/text-xs/);
    expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe(
      `${panelTak(window.innerHeight)}px`,
    );
    expect(screen.queryByLabelText("Merknad")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(poster).toHaveLength(0);
  });

  it("ORDRE 2026-12-14: knappekolonnen blir stående øverst når innholdet rulles (resymé og punkt)", async () => {
    await vis();
    const sticky = () => {
      const k = screen.getAllByTestId("testpanel-knapper");
      expect(k).toHaveLength(1);
      expect(k[0]!.className.split(" ")).toEqual(expect.arrayContaining(["sticky", "top-0", "self-start"]));
      return k[0]!;
    };
    expect(within(sticky()).getByRole("button", { name: "Gå gjennom" })).toBeTruthy();
    await klikk("Gå gjennom");
    const k = sticky();
    for (const navn of ["Godkjent", "Avvik"]) expect(within(k).getByRole("button", { name: navn })).toBeTruthy();
  });

  // POST 2026-12-16 (2), Kenneth: «jeg ser først #1, etterpå går jeg til vis før #2, gikk tilbake til #3(1) -> da var
  // N1 endret til visning #3 uten at jeg ville det». Målt: lokaltest fikk ny testpanel-kode og lastet fanen helt
  // på nytt (`client-full-reload`); punktet lå bare i React-tilstand. Avmontering + ny montering = omlasting.
  it("etter omlasting står panelet på samme punkt, og siden flyttes ikke før Kenneth klikker", async () => {
    await vis();
    await klikk("Gå gjennom");
    await klikk("Neste punkt");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 2 av 3");
    // Omlasting mens Kenneth står på en annen side i fanen.
    cleanup();
    push.mockClear();
    window.history.pushState({}, "", "/dashbord/annet");
    try {
      await renderPanel(<Testpanel />);
      await screen.findByTestId("testpanel-punkt");
      expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 2 av 3");
      expect(screen.queryByTestId("testpanel-resyme")).toBeNull();
      expect(push).not.toHaveBeenCalled();
      // Første klikk etter omlastingen: siden følger punktet igjen.
      await klikk("Neste punkt");
      expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 3 av 3");
      expect(push).toHaveBeenCalledWith(STI);
    } finally {
      window.history.pushState({}, "", "/");
    }
  });

  it("visningen er pr. runde: ny runde (annen hash) starter på resymeet", async () => {
    await vis();
    await klikk("Gå gjennom");
    cleanup();
    runde = { ...runde, hash: "ffffffff" };
    await vis();
    expect(screen.getByTestId("testpanel-resyme")).toBeTruthy();
  });

  it("klikk gjennom: siden følger punktet, kommentar på punktet, Lagre steg sender punkter og går til neste steg", async () => {
    await vis();
    await klikk("Gå gjennom");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 1 av 3");
    expect(within(screen.getByTestId("testpanel-punkt")).getByText(/Ledeteksten er «Hvordan skal timene stå i rapporten\?»/)).toBeTruthy();
    expect(push).toHaveBeenLastCalledWith(STI);
    expect(nesteKnapp().textContent).toBe("Neste punkt");

    await klikk("Neste punkt");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 2 av 3");
    const merknad = screen.getByLabelText("Merknad") as HTMLTextAreaElement;
    expect(merknad.placeholder).toBe("Merknad til punkt 2");
    fireEvent.change(merknad, { target: { value: "kortet er for smalt" } });

    await klikk("Neste punkt");
    // Punkt 3: feltet hører til punktet, så det er tomt.
    expect((screen.getByLabelText("Merknad") as HTMLTextAreaElement).value).toBe("");
    expect(nesteKnapp().textContent).toBe("Lagre steg 1 og gå videre");
    expect((nesteKnapp() as HTMLButtonElement).disabled).toBe(true);
    await klikk("Forrige punkt");
    expect((screen.getByLabelText("Merknad") as HTMLTextAreaElement).value).toBe("kortet er for smalt");
    await klikk("Bla til neste punkt");
    await klikk("Avvik");
    expect((nesteKnapp() as HTMLButtonElement).disabled).toBe(false);
    expect(poster).toHaveLength(0);

    await klikk("Lagre steg 1 og gå videre");
    expect(poster).toEqual([
      {
        type: "svar",
        nr: 1,
        vurdering: "avvik",
        merknad: "Punkt 2 (Forhåndsvisning pr. valg): kortet er for smalt",
        forbedring: "",
        punkter: [{ punkt: 2, merknad: "kortet er for smalt" }],
      },
    ]);
    await screen.findByText("steg 2 · punkt 1 av 3");

    // Tilbake i det lagrede steget: kommentaren står på punkt 2, ingenting kan endres.
    await klikk("Forrige punkt");
    await klikk("Forrige punkt");
    expect(screen.getByTestId("testpanel-gj-kommentar").textContent).toBe("Din kommentar: kortet er for smalt");
    expect(screen.getByTestId("testpanel-gj-stegstatus").textContent).toBe("Steg 1 er lagret: Avvik.");
    expect(screen.queryByLabelText("Merknad")).toBeNull();

    // Resymé viser kommentaren under punktet.
    await klikk("Resymé");
    expect(within(screen.getByTestId("testpanel-resyme-steg-1")).getByTestId("testpanel-gj-kommentar").textContent).toBe(
      "Din kommentar: kortet er for smalt",
    );
  });

  it("avvik uten kommentar på noe punkt kan ikke lagres; godkjent kan", async () => {
    await vis();
    await klikk("Gå gjennom");
    await klikk("Bla til neste punkt");
    await klikk("Bla til neste punkt");
    await klikk("Avvik");
    expect((nesteKnapp() as HTMLButtonElement).disabled).toBe(true);
    await klikk("Godkjent");
    expect((nesteKnapp() as HTMLButtonElement).disabled).toBe(false);
  });

  it("‹ fra første punkt går til resymé; et senere steg kan leses, men lagres etter det aktive", async () => {
    await vis();
    await klikk("Gå gjennom");
    await klikk("Forrige punkt");
    expect(screen.getByTestId("testpanel-resyme")).toBeTruthy();
    // Klikk på punktnavnet i steg 2 åpner det punktet.
    fireEvent.click(within(screen.getByTestId("testpanel-resyme-steg-2")).getByRole("button", { name: "Reise over terskel står som egen linje" }));
    expect(await screen.findByText("steg 2 · punkt 2 av 3")).toBeTruthy();
    expect(screen.getByTestId("testpanel-gj-stegstatus").textContent).toBe("Lagres etter steg 1.");
    expect(screen.queryByRole("button", { name: "Godkjent" })).toBeNull();
  });

  it("mens agenten kjører i fanen: siden flyttes ikke og «Åpne siden» er ingen lenke", async () => {
    runde = lagRunde((r) => {
      r.steg[1]!.status = "venter_agent";
    });
    await vis();
    expect(screen.queryAllByTestId("testpanel-gj-lenke")).toHaveLength(0);
    expect(screen.getAllByText("Åpne siden ↗")[0]!.tagName).toBe("SPAN");
    await klikk("Gå gjennom");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 1 av 3");
    expect(push).not.toHaveBeenCalled();
  });

  /** Elementene i ett punkt i dokumentrekkefølge: true når hver står etter den forrige. */
  const iRekkefølge = (els: Element[]) =>
    els.every((e, i) => i === 0 || !!(els[i - 1]!.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
  const medGjort = () =>
    lagRunde((r) => {
      const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
      g[0]!.gjort = ["Åpnet rapportsiden", "  ", "Trykket Eksporter → Ny utskriftsmal"];
    });

  it("ORDRE 2026-12-13 «Hva agenten gjorde»: overskrift → gjort (nummerert) → Forventet → Fikk → testdata → «Åpne siden» nederst, i resymé og punktvisning", async () => {
    runde = medGjort();
    await vis();
    const del = (rot: HTMLElement) => [
      within(rot).getByTestId("testpanel-gj-hensikt"),
      within(rot).getByTestId("testpanel-gj-gjort"),
      within(rot).getByTestId("testpanel-gj-forventet"),
      within(rot).getByTestId("testpanel-gj-testdata"),
      within(rot).getByTestId("testpanel-gj-lenke"),
    ];
    const resyme = screen.getByTestId("testpanel-resyme-steg-1");
    const punkt1 = within(resyme).getAllByRole("listitem").find((li) => li.className.includes("list-decimal") && li.querySelector("[data-testid=testpanel-gj-gjort]"))!;
    const r = del(punkt1);
    expect(iRekkefølge(r)).toBe(true);
    // «Åpne siden» er siste element i punktets innhold (kommentaren til Kenneth kan stå under).
    expect(r[4]!.parentElement!.nextElementSibling).toBeNull();
    const gjort = r[1]!;
    expect(gjort.textContent).toContain("Hva agenten gjorde");
    const ol = gjort.querySelector("ol")!;
    expect(ol.className).toContain("list-decimal");
    expect(Array.from(ol.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
      "Åpnet rapportsiden",
      "Trykket Eksporter → Ny utskriftsmal",
    ]);
    expect(r[2]!.textContent).toContain("Forventet → Fikk");
    // Punkt uten `gjort` (gamle runder): ingen seksjon, resten som før.
    expect(within(resyme).getAllByTestId("testpanel-gj-gjort")).toHaveLength(1);
    expect(within(resyme).getAllByTestId("testpanel-gj-forventet")).toHaveLength(3);

    await klikk("Gå gjennom");
    const pv = screen.getByTestId("testpanel-punkt");
    const p = del(pv);
    expect(iRekkefølge(p)).toBe(true);
    expect(p[4]!.parentElement!.nextElementSibling).toBeNull();
    expect(within(p[1]!).getAllByRole("listitem")).toHaveLength(2);
  });

  it("ORDRE 2026-12-13: `gjort` med feil type tømmer ikke panelet; mens agenten kjører er «Åpne siden» grå, fortsatt nederst", async () => {
    const r = runde66(window.location.origin);
    const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
    g[0]!.gjort = "Trykket Lagre";
    g[1]!.gjort = [1, 2];
    const tolket = rundeSchema.parse(r);
    expect(tolket.steg[0]!.gjennomgang![0]!.gjort).toBeUndefined();
    expect(tolket.steg[0]!.gjennomgang![1]!.gjort).toBeUndefined();
    runde = medGjort();
    runde = { ...runde, steg: runde.steg.map((s) => (s.nr === 1 ? { ...s, status: "venter_agent" as const } : s)) };
    await vis();
    const punkt1 = screen.getByTestId("testpanel-gj-gjort").parentElement!;
    const grå = within(punkt1).getByText("Åpne siden ↗");
    expect(grå.tagName).toBe("SPAN");
    expect(iRekkefølge([within(punkt1).getByTestId("testpanel-gj-testdata"), grå])).toBe(true);
    runde = rundeSchema.parse(r);
    cleanup();
    await vis();
    expect(screen.getAllByTestId("testpanel-gj-hensikt")).toHaveLength(6);
    expect(screen.queryAllByTestId("testpanel-gj-gjort")).toHaveLength(0);
  });

  it("POST 2026-12-13 «Før → Nå»: linjen står under hensikt og over «Hva agenten gjorde», i resymé og punktvisning; mangler feltet, vises ingenting", async () => {
    runde = lagRunde((r) => {
      const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
      g[0]!.gjort = ["Åpnet rapportsiden"];
      g[0]!.forNaa = { for: "Ledeteksten var «Format»", naa: "Ledeteksten er «Hvordan skal timene stå i rapporten?»" };
    });
    await vis();
    const resyme = screen.getByTestId("testpanel-resyme");
    const linjer = within(resyme).getAllByTestId("testpanel-gj-for-naa");
    // Negativkontroll: bare punktet med feltet har linjen (de 5 andre i runde 66 mangler det).
    expect(linjer).toHaveLength(1);
    const fn = linjer[0]!;
    expect(fn.textContent).toBe("Før: Ledeteksten var «Format» → Nå: Ledeteksten er «Hvordan skal timene stå i rapporten?»");
    expect(Array.from(fn.querySelectorAll("span.font-semibold")).map((e) => e.textContent)).toEqual(["Før:", "Nå:"]);
    const punkt1 = fn.parentElement!;
    expect(
      iRekkefølge([
        within(punkt1).getByTestId("testpanel-gj-hensikt"),
        fn,
        within(punkt1).getByTestId("testpanel-gj-gjort"),
      ]),
    ).toBe(true);
    expect(fn.previousElementSibling).toBe(within(punkt1).getByTestId("testpanel-gj-hensikt"));

    await klikk("Gå gjennom");
    const pv = screen.getByTestId("testpanel-punkt");
    const fnPv = within(pv).getByTestId("testpanel-gj-for-naa");
    expect(fnPv.textContent).toContain("Før: Ledeteksten var «Format»");
    expect(fnPv.previousElementSibling).toBe(within(pv).getByTestId("testpanel-gj-hensikt"));
    expect(fnPv.nextElementSibling).toBe(within(pv).getByTestId("testpanel-gj-gjort"));

    // Neste punkt har ikke feltet: ingen linje.
    await klikk("Neste punkt");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 2 av 3");
    expect(within(screen.getByTestId("testpanel-punkt")).queryByTestId("testpanel-gj-for-naa")).toBeNull();
  });

  it("POST 2026-12-13 «Før → Nå»: feil form tømmer ikke panelet; gammel runde uten feltet har ingen linje", async () => {
    const r = runde66(window.location.origin);
    const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
    g[0]!.forNaa = "før og nå";
    g[1]!.forNaa = { for: "", naa: "noe" };
    g[2]!.forNaa = { for: "noe" };
    const tolket = rundeSchema.parse(r);
    expect(tolket.steg[0]!.gjennomgang!.map((p) => p.forNaa)).toEqual([undefined, undefined, undefined]);
    runde = tolket;
    await vis();
    expect(screen.getAllByTestId("testpanel-gj-hensikt")).toHaveLength(6);
    expect(screen.queryAllByTestId("testpanel-gj-for-naa")).toHaveLength(0);
    cleanup();
    runde = lagRunde();
    await vis();
    expect(screen.queryAllByTestId("testpanel-gj-for-naa")).toHaveLength(0);
  });

  it("POST 2026-12-14 «Åpne før»: ved siden av «Åpne siden», egen fane, riktig adresse; uten `forUrl` ingen lenke", async () => {
    const FØR = "http://localhost:3101/dashbord/firma/timer/rapport?fra=2026-11-30&til=2026-12-06&uattesterte=1";
    runde = lagRunde((r) => {
      const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
      g[0]!.forNaa = { for: "Én linje pr. dag", naa: "Én linje pr. jobb", forUrl: FØR };
      g[1]!.forNaa = { for: "fantes ikke", naa: "forhåndsvisning" };
    });
    await vis();
    const resyme = screen.getByTestId("testpanel-resyme");
    const før = within(resyme).getAllByTestId("testpanel-gj-lenke-for");
    // Negativkontroll: punkt 2 har `forNaa` uten `forUrl`, de andre ingen `forNaa` — bare én lenke.
    expect(før).toHaveLength(1);
    const a = før[0]!;
    expect(a.tagName).toBe("A");
    expect(a.textContent).toBe("Åpne før ↗");
    expect(a.getAttribute("href")).toBe(FØR);
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    // Ved siden av «Åpne siden», i samme rad nederst i punktet.
    const siden = within(a.parentElement!).getByTestId("testpanel-gj-lenke");
    expect(siden.nextElementSibling).toBe(a);
    expect(a.parentElement!.nextElementSibling).toBeNull();

    await klikk("Gå gjennom");
    const pv = screen.getByTestId("testpanel-punkt");
    expect(within(pv).getByTestId("testpanel-gj-lenke-for").getAttribute("href")).toBe(FØR);
    await klikk("Neste punkt");
    expect(within(screen.getByTestId("testpanel-punkt")).queryByTestId("testpanel-gj-lenke-for")).toBeNull();
    expect(within(screen.getByTestId("testpanel-punkt")).getByTestId("testpanel-gj-for-naa")).toBeTruthy();
  });

  it("POST 2026-12-14 «Åpne før»: står også når punktet ikke har `url` (før-versjonen alene)", async () => {
    const FØR = "http://localhost:3101/dashbord/firma/timer/rapport";
    runde = lagRunde((r) => {
      const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
      delete g[0]!.url;
      g[0]!.forNaa = { for: "a", naa: "b", forUrl: FØR };
    });
    await vis();
    const a = screen.getByTestId("testpanel-gj-lenke-for");
    expect(a.getAttribute("href")).toBe(FØR);
    expect(within(a.parentElement!).queryByTestId("testpanel-gj-lenke")).toBeNull();
    expect(within(a.parentElement!).queryByText("Åpne siden ↗")).toBeNull();
  });

  it("POST 2026-12-14 «Åpne før»: feil form eller annen vert gir ingen lenke, «Før → Nå» og alle punkter står", async () => {
    const r = runde66(window.location.origin);
    const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
    g[0]!.forNaa = { for: "a", naa: "b", forUrl: 3101 };
    g[1]!.forNaa = { for: "a", naa: "b", forUrl: "https://example.com/dashbord" };
    g[2]!.forNaa = { for: "a", naa: "b", forUrl: "javascript:alert(1)" };
    const tolket = rundeSchema.parse(r);
    expect(tolket.steg[0]!.gjennomgang![0]!.forNaa).toEqual({ for: "a", naa: "b", forUrl: undefined });
    runde = tolket;
    await vis();
    expect(screen.getAllByTestId("testpanel-gj-hensikt")).toHaveLength(6);
    expect(screen.getAllByTestId("testpanel-gj-for-naa")).toHaveLength(3);
    expect(screen.queryAllByTestId("testpanel-gj-lenke-for")).toHaveLength(0);
    expect(screen.getAllByTestId("testpanel-gj-lenke")).toHaveLength(6);
  });

  // ORDRE 2026-12-16 A — Kenneth: «det jeg savner er at testen klarer å fremheve endringene i nå, det som er
  // annerledes enn i før». jsdom har ikke layout: sidens elementer får et fast rektangel (data-rekt).
  describe("ORDRE 2026-12-16 «Nytt»-markering", () => {
    let rektFør: PropertyDescriptor | undefined;
    const SIDE = `<main id="side"><table><thead><tr><th data-ny="kolonne" data-rekt="100,40,120,20">Dato</th><th>Ansatt</th></tr></thead></table><p data-rekt="300,40,80,18"><span>Sum uke</span></p></main>`;
    beforeEach(() => {
      rektFør = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
      Object.defineProperty(Element.prototype, "getBoundingClientRect", {
        configurable: true,
        value(this: Element) {
          const el = this.closest("[data-rekt]");
          const [top, left, width, height] = (el?.getAttribute("data-rekt") ?? "0,0,0,0").split(",").map(Number);
          return { top, left, width, height, right: left! + width!, bottom: top! + height!, x: left, y: top, toJSON() {} };
        },
      });
      window.history.pushState({}, "", STI);
    });
    afterEach(() => {
      if (rektFør) Object.defineProperty(Element.prototype, "getBoundingClientRect", rektFør);
      window.history.pushState({}, "", "/");
    });
    const medEndringer = (endringer: unknown) =>
      lagRunde((r) => {
        const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
        g[0]!.endringer = endringer;
      });
    const visPunkt = async () => {
      document.body.insertAdjacentHTML("afterbegin", SIDE);
      await vis();
      await klikk("Gå gjennom");
    };
    const rammer = () => screen.queryAllByTestId("testpanel-nytt-ramme");

    it("tegner en ramme med «Nytt: <etikett>» rundt hvert treff (selektor og tekst), egen farge, siden endres ikke", async () => {
      runde = medEndringer([
        { selektor: "[data-ny=kolonne]", etikett: "kolonnen Dato" },
        { tekst: "Sum uke", etikett: "ukesum" },
      ]);
      await visPunkt();
      const side = document.getElementById("side")!.outerHTML;
      const r = rammer();
      expect(r.map((e) => e.getAttribute("data-etikett"))).toEqual(["kolonnen Dato", "ukesum"]);
      expect(screen.getAllByTestId("testpanel-nytt-lapp").map((e) => e.textContent)).toEqual([
        "Nytt: kolonnen Dato",
        "Nytt: ukesum",
      ]);
      expect(r[0]!.style.top).toBe("96px");
      expect(r[0]!.style.left).toBe("36px");
      expect(r[0]!.style.width).toBe("128px");
      expect(r[0]!.style.pointerEvents).toBe("none");
      // absolute i klipperuten: fixed bruker viewporten og klippes ikke av overflow (Kontrollør RETUR 2).
      expect(r[0]!.style.position).toBe("absolute");
      // Fiolett, ikke klikk-markeringens amber (#f59e0b).
      expect(r[0]!.style.border).toContain("rgb(124, 58, 237)");
      expect(r[0]!.style.border).not.toContain("245, 158, 11");
      expect(screen.queryByTestId("testpanel-gj-nytt-mangler")).toBeNull();
      expect(document.getElementById("side")!.outerHTML).toBe(side);
    });

    it("følger siden: posisjonen oppdateres når elementet flytter seg (scroll/resize)", async () => {
      runde = medEndringer([{ selektor: "[data-ny=kolonne]", etikett: "kolonnen Dato" }]);
      await visPunkt();
      expect(rammer()[0]!.style.top).toBe("96px");
      document.querySelector("[data-ny=kolonne]")!.setAttribute("data-rekt", "20,40,120,20");
      await act(async () => {
        await new Promise((ok) => setTimeout(ok, 300));
      });
      expect(rammer()[0]!.style.top).toBe("16px");
    });

    it("treffer en endring ingenting, står «Nytt: <etikett> — ikke funnet på siden» i panelet (også ugyldig selektor)", async () => {
      runde = medEndringer([
        { selektor: "[data-ny=kolonne]", etikett: "kolonnen Dato" },
        { selektor: "#finnes-ikke", etikett: "kolonnen Prosjekt" },
        { selektor: "[[ugyldig", etikett: "ugyldig" },
        { tekst: "Finnes ikke", etikett: "tekst borte" },
      ]);
      await visPunkt();
      expect(rammer()).toHaveLength(1);
      const punkt = screen.getByTestId("testpanel-punkt");
      expect(within(punkt).getAllByTestId("testpanel-gj-nytt-mangler").map((e) => e.textContent)).toEqual([
        "Nytt: kolonnen Prosjekt — ikke funnet på siden",
        "Nytt: ugyldig — ikke funnet på siden",
        "Nytt: tekst borte — ikke funnet på siden",
      ]);
    });

    it("på en annen side enn punktets: ingen rammer, og panelet sier hvor de vises; ikke i resymeet", async () => {
      runde = medEndringer([{ selektor: "[data-ny=kolonne]", etikett: "kolonnen Dato" }]);
      document.body.insertAdjacentHTML("afterbegin", SIDE);
      await vis();
      expect(rammer()).toHaveLength(0);
      window.history.pushState({}, "", "/dashbord/annet");
      await klikk("Gå gjennom");
      expect(rammer()).toHaveLength(0);
      expect(screen.getByTestId("testpanel-gj-nytt-venter")).toBeTruthy();
      expect(screen.queryByTestId("testpanel-gj-nytt-mangler")).toBeNull();
    });

    it("POST 2026-12-16 (3): siden har fjernet en parameter fra adressen — rammene tegnes likevel", async () => {
      // Rapportsiden fjerner ?oppsett= etter lasting; punktets url har den, adressen ikke.
      runde = lagRunde((r) => {
        const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
        g[0]!.url = `${window.location.origin}${STI}?oppsett=linjer`;
        g[0]!.endringer = [{ selektor: "[data-ny=kolonne]", etikett: "kolonnen Dato" }];
      });
      await visPunkt();
      expect(window.location.search).toBe("");
      expect(rammer().map((e) => e.getAttribute("data-etikett"))).toEqual(["kolonnen Dato"]);
      expect(screen.queryByTestId("testpanel-gj-nytt-venter")).toBeNull();
    });

    it("POST 2026-12-16 (3): påPunktetsSide — fjernet parameter teller ikke; annen sti, annen verdi eller ukjent parameter er en annen side", () => {
      const her = (adresse: string) => new URL(adresse, "http://localhost:3100") as unknown as Location;
      const url = `${STI}?oppsett=linjer&uke=50`;
      expect(påPunktetsSide(url, her(STI))).toBe(true);
      expect(påPunktetsSide(url, her(`${STI}?uke=50`))).toBe(true);
      expect(påPunktetsSide(url, her(`${STI}?oppsett=linjer&uke=50#topp`))).toBe(true);
      expect(påPunktetsSide(url, her(`${STI}?oppsett=tabell`))).toBe(false);
      expect(påPunktetsSide(url, her(`${STI}?ansatt=1`))).toBe(false);
      expect(påPunktetsSide(url, her("/dashbord/annet"))).toBe(false);
      expect(påPunktetsSide(STI, her(`${STI}?oppsett=linjer`))).toBe(false);
    });

    it("RETUR 1: rammene klippes til området over panelet — et element bak panelet dekker ikke panelet og er ikke «ikke funnet»", async () => {
      // Elementet ligger nederst i vinduet, bak panelet (vinduet er 2000 px, panelet nederst).
      const bak = `<p data-ny="bak" data-rekt="1900,40,200,20">Sum pr. kategori</p>`;
      document.body.insertAdjacentHTML("afterbegin", bak);
      runde = medEndringer([
        { selektor: "[data-ny=kolonne]", etikett: "kolonnen Dato" },
        { selektor: "[data-ny=bak]", etikett: "Sum pr. kategori" },
      ]);
      await visPunkt();
      const klipp = screen.getByTestId("testpanel-over-panel");
      expect(klipp.style.position).toBe("fixed");
      expect(klipp.style.top).toBe("0px");
      expect(klipp.style.bottom).toBe("var(--testpanel-h, 0px)");
      expect(klipp.style.overflow).toBe("hidden");
      expect(klipp.style.pointerEvents).toBe("none");
      const r = rammer();
      expect(r).toHaveLength(2);
      for (const ramme of r) expect(klipp.contains(ramme)).toBe(true);
      expect(screen.queryByTestId("testpanel-gj-nytt-mangler")).toBeNull();
      expect(document.documentElement.style.getPropertyValue("--testpanel-h")).not.toBe("");
    });

    it("panelets egen tekst rammes ikke inn (bare siden under test)", async () => {
      // «Neste punkt» og punktets hensikt står bare i panelet.
      const hensikt = runde.steg[0]!.gjennomgang![0]!.hensikt;
      runde = medEndringer([
        { tekst: "Neste punkt", etikett: "panelknapp" },
        { tekst: hensikt, etikett: "hensikt" },
        { selektor: "[data-testid=testpanel-punkt]", etikett: "punktet" },
      ]);
      await visPunkt();
      // Panelets elementer får et synlig rektangel, så bare `utenfor`-filteret kan holde dem ute.
      screen.getByTestId("testpanel").setAttribute("data-rekt", "600,0,1440,300");
      await act(async () => {
        await new Promise((ok) => setTimeout(ok, 300));
      });
      expect(screen.getByText(hensikt)).toBeTruthy();
      expect(rammer()).toHaveLength(0);
      expect(screen.getAllByTestId("testpanel-gj-nytt-mangler").map((e) => e.textContent)).toEqual([
        "Nytt: panelknapp — ikke funnet på siden",
        "Nytt: hensikt — ikke funnet på siden",
        "Nytt: punktet — ikke funnet på siden",
      ]);
    });

    it("feil form på `endringer` gir ingen rammer, men punktet står", async () => {
      runde = medEndringer([{ etikett: "uten markering" }]);
      await visPunkt();
      expect(rammer()).toHaveLength(0);
      expect(screen.getByTestId("testpanel-punkt")).toBeTruthy();
    });
  });

  // ORDRE 2026-12-16 B — Kenneth: «jeg klarer ikke å lese lett forventet resultat».
  it("ny form {forventet, fikk, ok} vises som tabell Forventet | Fikk | ✓/✗, mørk tekst, ✗-rader røde", async () => {
    runde = lagRunde((r) => {
      const g = r.steg[0]!.gjennomgang as Record<string, unknown>[];
      g[0]!.resultat = [
        { forventet: "Kolonnen Dato først", fikk: "Dato står først", ok: true },
        { forventet: "Sum 7,5 t", fikk: "Sum 8,0 t", ok: false },
        { tekst: "Gammel linje i samme punkt", ok: true },
      ];
    });
    await vis();
    const resyme = screen.getByTestId("testpanel-resyme-steg-1");
    const tabell = within(resyme).getByTestId("testpanel-gj-tabell");
    expect(Array.from(tabell.querySelectorAll("th")).map((t) => t.textContent)).toEqual(["Forventet", "Fikk", "✓/✗"]);
    const rader = within(tabell).getAllByTestId("testpanel-gj-tabell-rad");
    expect(rader.map((r) => Array.from(r.querySelectorAll("td")).map((c) => c.textContent))).toEqual([
      ["Kolonnen Dato først", "Dato står først", "✓"],
      ["Sum 7,5 t", "Sum 8,0 t", "✗"],
      ["Gammel linje i samme punkt", "✓"],
    ]);
    expect(rader[0]!.className).toContain("text-gray-900");
    expect(rader[0]!.className).not.toMatch(/blue|red/);
    expect(rader[1]!.className.split(" ")).toEqual(expect.arrayContaining(["bg-red-50", "text-red-700"]));
    expect(rader[2]!.querySelector("td")!.getAttribute("colspan")).toBe("2");
    // Punktet uten ny form står som før (liste), og runden ellers er urørt.
    expect(within(resyme).getAllByTestId("testpanel-gj-tabell")).toHaveLength(1);
    expect(within(resyme).getAllByTestId("testpanel-gj-resultat").length).toBeGreaterThan(0);
    await klikk("Gå gjennom");
    expect(within(screen.getByTestId("testpanel-punkt")).getByTestId("testpanel-gj-tabell")).toBeTruthy();
  });

  it("gammel form {tekst, ok} vises som før (liste, blått/rødt), ingen tabell", async () => {
    await vis();
    expect(screen.queryAllByTestId("testpanel-gj-tabell")).toHaveLength(0);
    expect(screen.getAllByTestId("testpanel-gj-resultat")).toHaveLength(6);
  });

  it("resultat med verken tekst eller forventet/fikk avvises (ikke stille tom linje)", () => {
    const r = runde66();
    (r.steg[0]!.gjennomgang as Record<string, unknown>[])[0]!.resultat = [{ forventet: "a", ok: true }];
    expect(rundeSchema.safeParse(r).success).toBe(false);
  });

  it("forSti: bare http(s) på samme vertsnavn, annen port godtas", () => {
    expect(forSti("http://localhost:3101/a?b=1", "localhost")).toBe("http://localhost:3101/a?b=1");
    expect(forSti("https://localhost:3101/a", "localhost")).toBe("https://localhost:3101/a");
    expect(forSti("http://127.0.0.1:3101/a", "localhost")).toBeNull();
    expect(forSti("http://evil.localhost.com:3101/a", "localhost")).toBeNull();
    expect(forSti("javascript:alert(1)", "localhost")).toBeNull();
    expect(forSti("file://localhost/etc/passwd", "localhost")).toBeNull();
    expect(forSti("ftp://localhost:3101/a", "localhost")).toBeNull();
    expect(forSti("/dashbord", "localhost")).toBeNull();
    expect(forSti(undefined, "localhost")).toBeNull();
    expect(forSti("http://localhost:3101/a", "")).toBeNull();
  });

  it("ORDRE 2026-12-13 høyde: punktvisningen vokser med innholdet opp til taket (1/3 av vinduet, ordre 2026-12-14), over det ruller den", async () => {
    const mål = { punkt: 0, beholder: 150 };
    const off = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    const cli = Object.getOwnPropertyDescriptor(Element.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.testid === "testpanel-punkt" ? mål.punkt : 0;
      },
    });
    Object.defineProperty(Element.prototype, "clientHeight", {
      configurable: true,
      get(this: Element) {
        return this.querySelector(":scope > [data-testid=testpanel-punkt]") ? mål.beholder : 0;
      },
    });
    const høyde = async (punkt: number) => {
      mål.punkt = punkt;
      cleanup();
      // Hver måling starter fra resymeet (visningen lagres pr. fane og ville ellers gjenopprettes).
      const nøkler = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i));
      for (const k of nøkler) if (k?.startsWith("sitedoc-testpanel-visning:")) sessionStorage.removeItem(k);
      await vis();
      await klikk("Gå gjennom");
      return Number(document.documentElement.style.getPropertyValue("--testpanel-h").replace("px", ""));
    };
    try {
      const grunn = await høyde(100); // får plass: 150 − 24 luft = 126
      expect(await høyde(126)).toBe(grunn);
      expect(await høyde(226)).toBe(grunn + 100);
      expect(await høyde(5000)).toBe(panelTak(window.innerHeight));

      // Kontrollør RETUR 1 (J10): ny måling etter at panelet har vokst — beholderen har da fått tillegget,
      // og høyden skal stå (ellers krymper panelet når man blar fra ett langt punkt til et annet).
      const kall: (() => void)[] = [];
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(cb: () => void) {
            kall.push(cb);
          }
          observe() {}
          disconnect() {}
        },
      );
      expect(await høyde(226)).toBe(grunn + 100);
      expect(kall.length).toBeGreaterThan(0);
      mål.beholder = 150 + 100;
      await act(async () => {
        for (const cb of kall) cb();
      });
      expect(Number(document.documentElement.style.getPropertyValue("--testpanel-h").replace("px", ""))).toBe(grunn + 100);
    } finally {
      if (off) Object.defineProperty(HTMLElement.prototype, "offsetHeight", off);
      if (cli) Object.defineProperty(Element.prototype, "clientHeight", cli);
    }
  });

  it("RETUR 1 V1: aktivt steg uten punkter vises som vanlig steg, kan lagres, og runden går videre til steg 2", async () => {
    runde = lagRunde((r) => {
      delete r.steg[0]!.gjennomgang;
    });
    await vis();
    const s1 = screen.getByTestId("testpanel-resyme-steg-1");
    expect(within(s1).getByText("Ingen punkter fra agenten.")).toBeTruthy();
    await klikk("Gå gjennom");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · uten punkter");
    expect(screen.queryByTestId("testpanel-resyme")).toBeNull();
    expect(screen.getByText("Oppsettvalget kan forstås")).toBeTruthy();
    // Vanlig steghøyde, ikke resymé.
    expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe(`${HØYDE_ÅPEN + 20}px`);
    fireEvent.change(screen.getByLabelText("Merknad"), { target: { value: "ledeteksten er lang" } });
    await klikk("Avvik");
    await klikk("Neste");
    expect(poster).toEqual([{ type: "svar", nr: 1, vurdering: "avvik", merknad: "ledeteksten er lang", forbedring: "" }]);
    expect(await screen.findByText("steg 2 · punkt 1 av 3")).toBeTruthy();
    // Tilbake til steg 1: lagret, kun lesing.
    await klikk("Forrige punkt");
    expect(screen.getByTestId("testpanel-bla")).toBeTruthy();
    expect(screen.getByTestId("testpanel-bla-svar").textContent).toContain("Avvik");
    // Fra resymé kan steget åpnes direkte.
    await klikk("Til resymé");
    fireEvent.click(within(screen.getByTestId("testpanel-resyme-steg-1")).getByRole("button", { name: "Åpne steg 1" }));
    expect(await screen.findByText("steg 1 · uten punkter")).toBeTruthy();
  });

  it("runde uten `gjennomgang` er vanlig modus (ingen resymé, vanlig Neste)", async () => {
    runde = lagRunde((r) => {
      for (const s of r.steg) delete s.gjennomgang;
    });
    await renderPanel(<Testpanel />);
    await screen.findByText("Oppsettvalget kan forstås");
    expect(screen.queryByTestId("testpanel-resyme")).toBeNull();
    expect(screen.getByRole("button", { name: "Neste" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Forrige steg" })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
