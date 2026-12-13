// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rundeSchema, type Runde } from "../schema";
import { FANE_NØKKEL, HØYDE_ÅPEN, Testpanel } from "../Testpanel";
import { minneLagring, renderPanel } from "./panelOppsett";

/**
 * VAKTTEST 2026-12-13 — skjermbilder pr. gjennomgangspunkt, panelet. Kenneth: «det beste er at jeg kan gå
 * gjennom testen punkt for punkt, evt sjekke i et av punktene uavhengig av andre punkter. dette bare for å
 * se -> hva skjedde her» · «kun skjermvisning». Testdata: ekte runde 66-fil med `bilder` lagt på.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} onClick={(e) => e.preventDefault()} {...rest}>
      {children}
    </a>
  ),
}));

const RÅ = readFileSync(path.join(__dirname, "runde-66-gjennomgang.json"), "utf8");
type Rå = Record<string, unknown> & { steg: (Record<string, unknown> & { gjennomgang: Record<string, unknown>[] })[] };

const BILDER = [
  { fil: "steg1-1.jpg", tekst: "Klikket Eksporter" },
  { fil: "steg1-2.jpg", tekst: "Ny utskriftsmal åpnet" },
  { fil: "steg1-3.jpg", tekst: "Valgene, markert" },
];

describe("VAKTTEST 2026-12-13 vedlegg — panelet", () => {
  let runde: Runde;
  let opplast: { url: string; nr: unknown; punkt: unknown; fil: unknown }[];
  let opplastSvar: () => Response;

  const lagRunde = (endre?: (r: Rå) => void): Runde => {
    const r = JSON.parse(RÅ.split("http://localhost:3100").join(window.location.origin)) as Rå;
    r.steg[0]!.gjennomgang[1]!.bilder = BILDER;
    endre?.(r);
    return rundeSchema.parse(r);
  };

  beforeEach(() => {
    push.mockClear();
    opplast = [];
    runde = lagRunde();
    opplastSvar = () => new Response(JSON.stringify({ fil: "steg1-4.jpg" }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/testpanel/vedlegg") {
          const f = init?.body as FormData;
          opplast.push({ url, nr: f.get("nr"), punkt: f.get("punkt"), fil: f.get("fil") });
          return opplastSvar();
        }
        return new Response(JSON.stringify({ runde }));
      }),
    );
    vi.stubGlobal("localStorage", minneLagring());
    const økt = minneLagring();
    økt.setItem(FANE_NØKKEL, "testfane-44");
    vi.stubGlobal("sessionStorage", økt);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-testpanel");
    document.documentElement.style.removeProperty("--testpanel-h");
  });

  const vent = () => act(async () => void (await new Promise((ok) => setTimeout(ok, 20))));
  const klikk = async (navn: string | RegExp) => {
    fireEvent.click(screen.getByRole("button", { name: navn }));
    await vent();
  };
  const høyde = () => document.documentElement.style.getPropertyValue("--testpanel-h");
  const lastOpp = async (fil: File) => {
    const inn = screen.getByLabelText("Testpanel: mottak for skjermbilder");
    fireEvent.change(inn, { target: { files: [fil] } });
    await vent();
    return inn;
  };

  it("mottaket: finnes for agenten, sender bildet med aktivt steg (her steg 2) og skriver navnet serveren ga i data-siste", async () => {
    // Steg 1 er lagret, så aktivt steg er 2 — bildet skal til steg 2, ikke til første steg.
    runde = lagRunde((r) => {
      r.steg[0]!.status = "ferdig";
      r.steg[0]!.kenneth = { vurdering: "godkjent", merknad: "", forbedring: "", tid: "2026-12-13T12:00:00.000Z" };
    });
    await renderPanel(<Testpanel />);
    const inn = screen.getByLabelText("Testpanel: mottak for skjermbilder");
    expect(inn.getAttribute("data-testid")).toBe("testpanel-vedlegg-inn");
    expect(inn.getAttribute("type")).toBe("file");
    expect(inn.getAttribute("data-nr")).toBe("2");
    expect(inn.getAttribute("data-status")).toBe("klar");
    const bilde = new File([new Uint8Array([0x89, 0x50])], "image.png", { type: "image/png" });
    await lastOpp(bilde);
    expect(opplast).toHaveLength(1);
    expect(opplast[0]!.nr).toBe("2");
    expect(opplast[0]!.fil).toBeInstanceOf(Blob);
    expect(inn.getAttribute("data-siste")).toBe("steg1-4.jpg");
    expect(inn.getAttribute("data-status")).toBe("ok");
  });

  it("mottaket: agenten oppgir steg og punkt (data-steg/data-punkt) — brukes framfor aktivt steg og fjernes etter opplasting", async () => {
    // Runde 67: steg 1 aktivt, agenten kjører steg 3 → bildet skal til steg 3 punkt 2, ikke steg 1.
    await renderPanel(<Testpanel />);
    const inn = screen.getByLabelText("Testpanel: mottak for skjermbilder");
    expect(inn.getAttribute("data-nr")).toBe("1");
    inn.setAttribute("data-steg", "3");
    inn.setAttribute("data-punkt", "2");
    await lastOpp(new File([new Uint8Array([1])], "image.png"));
    expect(opplast.map((o) => [o.nr, o.punkt])).toEqual([["3", "2"]]);
    expect(inn.hasAttribute("data-steg")).toBe(false);
    expect(inn.hasAttribute("data-punkt")).toBe(false);
    expect(inn.getAttribute("data-status")).toBe("ok");
    // Uten attributtene: aktivt steg, uten punkt — et gammelt nummer følger aldri med.
    await lastOpp(new File([new Uint8Array([1])], "image.png"));
    expect(opplast.map((o) => [o.nr, o.punkt])).toEqual([
      ["3", "2"],
      ["1", null],
    ]);
    // Bare steg oppgitt.
    inn.setAttribute("data-steg", "2");
    await lastOpp(new File([new Uint8Array([1])], "image.png"));
    expect(opplast[2]!.nr).toBe("2");
    expect(opplast[2]!.punkt).toBeNull();
  });

  it("mottaket: ugyldig data-steg eller data-punkt gir feil i data-status og ingen opplasting", async () => {
    await renderPanel(<Testpanel />);
    const inn = screen.getByLabelText("Testpanel: mottak for skjermbilder");
    inn.setAttribute("data-steg", "to");
    await lastOpp(new File([new Uint8Array([1])], "image.png"));
    expect(inn.getAttribute("data-status")).toBe("feil: ugyldig data-steg «to»");
    inn.setAttribute("data-steg", "2");
    inn.setAttribute("data-punkt", "0");
    await lastOpp(new File([new Uint8Array([1])], "image.png"));
    expect(inn.getAttribute("data-status")).toBe("feil: ugyldig data-punkt «0»");
    expect(inn.getAttribute("data-siste")).toBe("");
    expect(opplast).toHaveLength(0);
  });

  it("mottaket: feil fra serveren står i data-status, og data-siste er tom", async () => {
    opplastSvar = () => new Response(JSON.stringify({ feil: "Bildet er større enn 1 MB" }), { status: 413 });
    await renderPanel(<Testpanel />);
    const inn = await lastOpp(new File([new Uint8Array([1])], "image.png"));
    expect(inn.getAttribute("data-status")).toBe("feil: Bildet er større enn 1 MB");
    expect(inn.getAttribute("data-siste")).toBe("");
  });

  it("punktet viser bildene i rekkefølge med tekst; resyméet teller dem; høyden er halve vinduet i punkt med bilder", async () => {
    await renderPanel(<Testpanel />);
    await screen.findByTestId("testpanel-resyme");
    const antall = screen.getAllByTestId("testpanel-gj-antall-bilder");
    expect(antall.map((a) => a.textContent)).toEqual(["3 bilder"]);
    await klikk("Gå gjennom");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 1 av 3");
    expect(screen.queryByTestId("testpanel-gj-bilder")).toBeNull();
    const utenBilder = Number.parseInt(høyde(), 10);
    await klikk("Bla til neste punkt");
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 2 av 3");
    const liste = screen.getByTestId("testpanel-gj-bilder");
    const img = Array.from(liste.querySelectorAll("img"));
    expect(img.map((i) => i.getAttribute("src"))).toEqual(BILDER.map((b) => `/api/testpanel/vedlegg?fil=${b.fil}`));
    expect(img.map((i) => i.getAttribute("alt"))).toEqual(BILDER.map((b) => b.tekst));
    expect(Array.from(liste.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
      "1. Klikket Eksporter",
      "2. Ny utskriftsmal åpnet",
      "3. Valgene, markert",
    ]);
    const halv = Math.max(HØYDE_ÅPEN, Math.round(window.innerHeight * 0.5));
    expect(Number.parseInt(høyde(), 10)).toBe(utenBilder + (halv - HØYDE_ÅPEN));
    expect(halv).toBeGreaterThan(HØYDE_ÅPEN);
  });

  it("full størrelse: klikk åpner, ‹ › og piltaster blar, Esc og «Lukk» lukker", async () => {
    await renderPanel(<Testpanel />);
    await screen.findByTestId("testpanel-resyme");
    // Punkt 2 åpnes rett fra resyméet, uavhengig av de andre punktene.
    const navn = String((JSON.parse(RÅ) as Rå).steg[0]!.gjennomgang[1]!.punkt);
    fireEvent.click(within(screen.getByTestId("testpanel-resyme-steg-1")).getByRole("button", { name: navn }));
    await vent();
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 2 av 3");
    await klikk("Vis bilde 2 i full størrelse");
    const tekst = () => screen.getByTestId("testpanel-gj-fullbilde-tekst").textContent;
    expect(tekst()).toBe("2 av 3: Ny utskriftsmal åpnet");
    expect(screen.getByTestId("testpanel-gj-fullbilde").querySelector("img")!.getAttribute("src")).toBe(
      "/api/testpanel/vedlegg?fil=steg1-2.jpg",
    );
    await klikk("Neste bilde");
    expect(tekst()).toBe("3 av 3: Valgene, markert");
    expect((screen.getByRole("button", { name: "Neste bilde" }) as HTMLButtonElement).disabled).toBe(true);
    // Pil høyre på siste bilde: blir stående på siste bilde, fullskjermen er fortsatt åpen.
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await vent();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await vent();
    expect(screen.getByTestId("testpanel-gj-fullbilde")).toBeTruthy();
    expect(tekst()).toBe("3 av 3: Valgene, markert");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await vent();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await vent();
    expect(tekst()).toBe("1 av 3: Klikket Eksporter");
    expect((screen.getByRole("button", { name: "Forrige bilde" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    await vent();
    expect(screen.queryByTestId("testpanel-gj-fullbilde")).toBeNull();
    await klikk("Vis bilde 1 i full størrelse");
    await klikk("Lukk");
    expect(screen.queryByTestId("testpanel-gj-fullbilde")).toBeNull();
    // Panelet står fortsatt på samme punkt.
    expect(screen.getByTestId("testpanel-gj-plass").textContent).toBe("steg 1 · punkt 2 av 3");
  });

  it("ugyldig navn og bilde som ikke finnes vises som «Bildet finnes ikke», resten av punktet står", async () => {
    runde = lagRunde((r) => {
      r.steg[0]!.gjennomgang[1]!.bilder = [
        { fil: "../hemmelig.svg", tekst: "ugyldig" },
        { fil: "steg1-9.jpg", tekst: "borte" },
      ];
    });
    await renderPanel(<Testpanel />);
    await screen.findByTestId("testpanel-resyme");
    await klikk("Gå gjennom");
    await klikk("Bla til neste punkt");
    const liste = screen.getByTestId("testpanel-gj-bilder");
    expect(within(liste).getAllByTestId("testpanel-gj-bilde-mangler")).toHaveLength(1);
    const img = liste.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/api/testpanel/vedlegg?fil=steg1-9.jpg");
    fireEvent.error(img);
    await vent();
    expect(within(liste).getAllByTestId("testpanel-gj-bilde-mangler")).toHaveLength(2);
    expect(liste.querySelector("img")).toBeNull();
    expect(screen.getAllByTestId("testpanel-gj-hensikt")).toHaveLength(1);
  });
});
