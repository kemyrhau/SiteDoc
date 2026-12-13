// @vitest-environment jsdom
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rundeSchema, startUrlSchema, type Runde } from "../schema";
import { Testpanel } from "../Testpanel";
import { minneLagring, renderPanel } from "./panelOppsett";

/**
 * Kenneth 2026-11-28 (testpanelets forbedringer, godkjent av orkestrator):
 * R8 steg 5: «jeg kunne tenke meg å styre stegene i mitt tempo» → status `klar` + «Start steg».
 *   Erstattet 2026-12-13 (Kenneth: «testagent må starte testen»): agenten starter steget, panelet har
 *   ingen startknapp. POST `start` (`lagreStart`) står fortsatt i API-et.
 * R9 steg 2: «en knapp som sier -> gå til start test … da kan jeg selv prøve» → `startUrl` + `startMarkering`.
 */

vi.mock("next/link", () => ({
  default: ({ href, onClick, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

type Status = Runde["steg"][number]["status"];

function lagRunde(s1: Status = "klar", s2: Status = "klar"): Runde {
  const steg = (nr: number, status: Status): Runde["steg"][number] => ({
    nr,
    hvaTestes: `Steg ${nr}`,
    handling: `Handling ${nr}`,
    forventet: `Forventet ${nr}`,
    agentSa: status === "venter_kenneth" ? "Så det" : null,
    agentVurdering: status === "venter_kenneth" ? "godkjent" : null,
    status,
    kenneth: null,
    startUrl: "/dashbord/timer/abc",
    startMarkering: { tekst: "Søppelbøtte" },
  });
  return { runde: "start", hash: "7b278946", steg: [steg(1, s1), steg(2, s2)] };
}

describe("VAKTTEST 2026-11-28 (Kenneth: «styre stegene i mitt tempo», «gå til start test») — schema og API", () => {
  let dir: string;
  let fil: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "testpanel-start-"));
    fil = path.join(dir, "start.json");
    await writeFile(path.join(dir, "aktiv.json"), JSON.stringify({ fil: "start.json" }));
    vi.stubEnv("SITEDOC_TESTPANEL_DIR", dir);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITEDOC_TESTPANEL", "1");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  const start = async (nr: number) => {
    const { POST } = await import("@/app/api/testpanel/route");
    return POST(
      new Request("http://x/api/testpanel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "start", nr }),
      }),
    );
  };
  const les = async () => JSON.parse(await readFile(fil, "utf8")) as Record<string, unknown> & { steg: Record<string, unknown>[] };

  it("startUrl godtar bare en sti i appen", () => {
    expect(startUrlSchema.safeParse("/dashbord/timer/abc?dato=2026-11-28").success).toBe(true);
    for (const feil of ["//ond.no", "/\\ond.no", "https://ond.no", "dashbord", "/a b", ""]) {
      expect(startUrlSchema.safeParse(feil).success, feil).toBe(false);
    }
  });

  it("«Start steg»: klar → venter_agent, ingenting annet endres", async () => {
    const rå = { ...lagRunde(), agentEget: "bevares" };
    await writeFile(fil, JSON.stringify(rå));
    const svar = await start(1);
    expect(svar.status).toBe(200);
    const etter = await les();
    expect(etter.steg[0]!.status).toBe("venter_agent");
    expect(etter.steg[1]!.status).toBe("klar");
    expect(etter.agentEget).toBe("bevares");
    expect({ ...etter.steg[0], status: "klar" }).toEqual(rå.steg[0]);
  });

  it("409 når steget ikke er klar, eller ikke er neste steg", async () => {
    await writeFile(fil, JSON.stringify(lagRunde("venter_kenneth", "klar")));
    expect((await start(1)).status).toBe(409);
    expect((await start(2)).status).toBe(409);
    expect(rundeSchema.parse(await les()).steg.map((s) => s.status)).toEqual(["venter_kenneth", "klar"]);
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: «styre stegene i mitt tempo», «gå til start test») — panelet", () => {
  let runde: Runde;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    runde = lagRunde();
    fetchMock = vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === "POST") runde = lagRunde("venter_agent");
      return new Response(JSON.stringify({ runde }));
    });
    vi.stubGlobal("localStorage", minneLagring());
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-testpanel");
  });

  const vis = async () => {
    await renderPanel(<Testpanel />);
    await screen.findByText("Steg 1");
  };

  it("VAKTTEST 2026-12-13 (Kenneth: «testagent må starte testen») — klar: ingen «Start steg», «Agenten starter steget …», vurdering og Neste låst, ingen POST", async () => {
    await vis();
    expect(screen.queryByRole("button", { name: "Start steg" })).toBeNull();
    expect(screen.queryByText(/Start steg/)).toBeNull();
    expect(screen.queryByText(/venter på deg/)).toBeNull();
    expect(screen.getByText("Agenten starter steget …")).toBeTruthy();
    expect(screen.getByText(/· agenten starter steget/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Godkjent" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Avvik" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Neste" }) as HTMLButtonElement).disabled).toBe(true);
    // Kenneth 2026-11-29: «merknadvinduet er ikke aktivt. jeg kan ikke skrive der» — merknaden er åpen.
    expect((screen.getByLabelText("Merknad") as HTMLTextAreaElement).disabled).toBe(false);
    expect((screen.getByLabelText("Forbedring") as HTMLTextAreaElement).disabled).toBe(false);
    expect(fetchMock.mock.calls.some((k) => (k[1] as RequestInit | undefined)?.method === "POST")).toBe(false);
  });

  it("agenten starter: klar → venter_agent i fila viser «Agenten kjører steget …» uten trykk", async () => {
    await vis();
    runde = lagRunde("venter_agent");
    await screen.findByText("Agenten kjører steget …", undefined, { timeout: 2000 });
    expect(fetchMock.mock.calls.some((k) => (k[1] as RequestInit | undefined)?.method === "POST")).toBe(false);
  });

  it("«Åpne stegets startside» lenker til startUrl og rammer inn startMarkering; panelet klikker ikke", async () => {
    const mål = document.createElement("button");
    mål.textContent = "Søppelbøtte";
    const klikk = vi.fn();
    mål.addEventListener("click", klikk);
    document.body.append(mål);
    await vis();
    expect(screen.queryByTestId("testpanel-markering")).toBeNull();
    const lenke = screen.getByTestId("testpanel-ga-til-start");
    expect(lenke.getAttribute("href")).toBe("/dashbord/timer/abc");
    fireEvent.click(lenke);
    expect(await screen.findByTestId("testpanel-markering")).toBeTruthy();
    expect(klikk).not.toHaveBeenCalled();
  });

  it("mens agenten kjører er «Åpne stegets startside» ingen lenke", async () => {
    runde = lagRunde("venter_agent");
    await vis();
    expect(screen.queryByTestId("testpanel-ga-til-start")).toBeNull();
    expect(screen.getByText("Åpne stegets startside").tagName).toBe("SPAN");
  });

  // Kenneth 2026-11-29 runde 14 steg 3: «Gå til start -> gå til start -> betyr det steg 1? eller
  // start dette steget på nytt?». Lenken sier hva den gjør, og forveksles ikke med «Start steg» / steg 1.
  it("lenken heter «Åpne stegets startside» — ikke «Gå til start», ikke «Start steg» eller steg 1", async () => {
    await vis();
    const lenke = screen.getByTestId("testpanel-ga-til-start");
    expect(lenke.textContent).toBe("Åpne stegets startside");
    expect(screen.queryByText("Gå til start")).toBeNull();
    expect(lenke.textContent).not.toMatch(/start steg|steg 1|gå til start/i);
  });
});
