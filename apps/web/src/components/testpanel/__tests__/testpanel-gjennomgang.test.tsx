// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { erGjennomgang, gjennomgangSti, rundeSchema, samletMerknad, type Runde } from "../schema";
import { FANE_NØKKEL, HØYDE_ÅPEN, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel } from "./panelOppsett";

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

  it("resymé er standard: alle steg og punkter, sort/blå/rød, testdata ved «Åpne siden», halv høyde, siden flyttes ikke", async () => {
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
    // Testdata står på linjen med lenken.
    const lenker = within(resyme).getAllByTestId("testpanel-gj-lenke");
    expect(lenker).toHaveLength(6);
    for (const l of lenker) expect(l.getAttribute("href")).toBe(STI);
    const td = within(resyme).getAllByTestId("testpanel-gj-testdata");
    expect(td).toHaveLength(6);
    expect(td[0]!.parentElement).toBe(lenker[0]!.parentElement);
    expect(td[0]!.textContent).toContain("Ingen data; åpne Eksporter");
    expect(td[0]!.className).not.toMatch(/text-xs/);
    expect(document.documentElement.style.getPropertyValue("--testpanel-h")).toBe(
      `${Math.max(HØYDE_ÅPEN, Math.round(window.innerHeight * 0.5))}px`,
    );
    expect(screen.queryByLabelText("Merknad")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(poster).toHaveLength(0);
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
