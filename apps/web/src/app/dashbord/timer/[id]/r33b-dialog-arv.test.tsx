// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * R33-B (Kenneth 2026-12-03 «Ja, web skal lagre teksten»): i prosjektkort-modus lagres en ny
 * arbeidsrad uten egen tekst med kombinasjonens førende tekst (prosjekt + byggeplass +
 * underprosjekt) fra timerad-vinduet. Annen kombinasjon uten tekst: lagres ikke (påkrevd, sperret).
 * Samme oppsett som `web-timer-l2-ikke-ferdig.test.tsx`.
 */

const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const kall: { sti: string; input: Record<string, unknown> }[] = [];
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get(_m, p: string | symbol) {
        if (typeof p !== "string" || p === "then") return undefined;
        const navn = sti.join(".");
        if (p === "useQuery") return () => ({ data: data[navn], isLoading: false });
        if (p === "useMutation")
          return () => ({
            mutate: (input: Record<string, unknown>) => kall.push({ sti: navn, input }),
            mutateAsync: async (input: Record<string, unknown>) => {
              kall.push({ sti: navn, input });
              return { id: "ny" };
            },
            isPending: false,
          });
        if (p === "useUtils") return () => lag([]);
        if (p === "invalidate") return () => Promise.resolve();
        return lag([...sti, p]);
      },
    });
  return { data, kall, trpc: lag([]) };
});

vi.mock("@/lib/trpc", () => ({ trpc: h.trpc }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  useParams: () => ({ id: "s1" }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashbord/timer/s1",
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { name: "Ola" } } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: "nb" } }),
}));
vi.mock("@/components/timer/MaskinVelger", () => ({ MaskinVelger: () => null }));
vi.mock("@/kontekst/prosjekt-kontekst", () => ({ useProsjekt: () => ({ prosjektId: null }) }));
vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ firmaId: "o1", firma: null }) }));
vi.mock("@/kontekst/byggeplass-kontekst", async (orig) => ({
  ...(await orig<object>()),
  useByggeplass: () => ({ aktivByggeplass: null }),
}));

const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
proto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
proto.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

import DagsseddelDetaljSide from "@/app/dashbord/timer/[id]/page";

afterEach(() => {
  cleanup();
  h.kall.length = 0;
});

const DATO = "2026-11-21T00:00:00.000Z";
const rad = (id: string, projectId: string, kortId: string, beskrivelse: string | null, fra: string, til: string) => ({
  id, projectId, lonnsartId: "l1", aktivitetId: "a1", externalCostObjectId: null, vehicleId: null, byggeplassId: null,
  fraTid: fra, tilTid: til, timer: "2", pauseMin: 0, beskrivelse, attestertStatus: null, erReise: false, kortId, createdAt: DATO,
});

/** To jobber: k1 (Boligfelt, med beskrivelse), k2 (Skole, uten). 2 + 2 t — ingen pausespørsmål. */
function vis(o: {
  modus: "prosjektkort" | "dagskort";
  status?: string;
  k2Beskrivelse?: string | null;
  /** k1: arbeidsraden uten tekst; beskrivelsen står bare på en `erstattet` rad i samme jobb. */
  k1KunErstattetTekst?: boolean;
  /** R33-B N3: en reise (uten tekst) i k1 — samme kombinasjon som «Graving». */
  medReise?: boolean;
}) {
  h.data["timer.dagsseddel.hentMedId"] = {
    id: "s1", userId: "u1", organizationId: "o1", dato: DATO, status: o.status ?? "draft",
    startAt: null, endAt: null, pauseMin: 0, beskrivelse: null, aktivitetId: null, aktivitet: null,
    attestertVed: null, lederKommentar: null, manglerMaskinforerbevis: false,
    timer: [
      rad("t1", "p1", "k1", o.k1KunErstattetTekst ? null : "Graving", "07:00", "09:00"),
      ...(o.k1KunErstattetTekst
        ? [{ ...rad("t3", "p1", "k1", "Gammel tekst", "07:00", "09:00"), attestertStatus: "erstattet" }]
        : []),
      rad("t2", "p2", "k2", o.k2Beskrivelse === undefined ? null : o.k2Beskrivelse, "09:00", "11:00"),
      ...(o.medReise ? [{ ...rad("t4", "p1", "k1", null, "11:00", "12:00"), lonnsartId: "lr", erReise: true }] : []),
    ],
    maskiner: [], tillegg: [], utlegg: [],
  };
  h.data["organisasjon.hentArbeidstidDefaults"] = {
    timerRegistreringsmodus: o.modus, standardStartTid: "07:00", standardPauseMin: 30, standardPauseEtterTimer: 5.5,
  };
  h.data["prosjekt.hentForTimer"] = [
    { id: "p1", name: "Boligfelt", internalProjectNumber: "1050" },
    { id: "p2", name: "Skole", internalProjectNumber: "1060" },
  ];
  h.data["timer.lonnsart.list"] = [
    { id: "l1", navn: "Timelønn", type: "ordinaer", aktiv: true },
    ...(o.medReise ? [{ id: "lr", navn: "Reisetid", type: "reise", aktiv: true }] : []),
  ];
  h.data["timer.aktivitet.list"] = [{ id: "a1", navn: "Anleggsarbeid", aktiv: true }];
  return render(<DagsseddelDetaljSide />);
}

const merker = () => document.querySelectorAll("[data-testid=mangler-beskrivelse]");
const kortKnapp = (navn: string) =>
  screen.getAllByRole("button").find((b) => b.getAttribute("aria-expanded") !== null && b.textContent?.includes(navn))!;
const sendKnapp = () =>
  screen.getAllByRole("button").find((b) => /timer\.(prosjektkort\.sendDagen|detalj\.sendTilLeder)/.test(b.textContent ?? ""))!;


const tilfoyd = () =>
  h.kall.filter((k) => k.sti === "timer.dagsseddel.tilfoyTimerRad").map((k) => k.input);

const aapneNyTimer = (kort: string) => {
  fireEvent.click(kortKnapp(kort));
  fireEvent.click(screen.getByText("timer.prosjektkort.nyTimer"));
  const d = document.querySelector("dialog[open]") as HTMLDialogElement;
  const sel = d.querySelectorAll("select");
  fireEvent.change(sel[0]!, { target: { value: "l1" } });
  fireEvent.change(sel[1]!, { target: { value: "a1" } });
  return d;
};
const lagreKnapp = (d: HTMLDialogElement) =>
  Array.from(d.querySelectorAll("button")).find((b) => b.textContent === "handling.lagre")!;
const lagre = async (d: HTMLDialogElement) => {
  fireEvent.click(lagreKnapp(d));
  await new Promise((r) => setTimeout(r, 0));
};

describe("R33-B — timerad-vinduet lagrer den arvede teksten (prosjektkort-modus)", () => {
  it("ny arbeidsrad uten egen tekst i en kombinasjon med førende tekst lagres med den", async () => {
    vis({ modus: "prosjektkort" });
    const d = aapneNyTimer("Boligfelt");
    await lagre(d);
    expect(tilfoyd()).toHaveLength(1);
    expect(tilfoyd()[0]).toMatchObject({ projectId: "p1", beskrivelse: "Graving" });
  });

  it("egen tekst står — arvet tekst overskrives", async () => {
    vis({ modus: "prosjektkort" });
    const d = aapneNyTimer("Boligfelt");
    fireEvent.change(d.querySelector("textarea")!, { target: { value: "Rør" } });
    await lagre(d);
    expect(tilfoyd()[0]).toMatchObject({ beskrivelse: "Rør" });
  });

  it("negativkontroll: annen kombinasjon uten tekst → ingen arv, Lagre sperret", async () => {
    vis({ modus: "prosjektkort" });
    const d = aapneNyTimer("Skole");
    expect(lagreKnapp(d).disabled).toBe(true);
    await lagre(d);
    expect(tilfoyd()).toEqual([]);
  });

});

describe("R33-B N3 — reise får aldri arv (prosjektkort-modus)", () => {
  // Reisens penn i prosjektkortet åpner «Reise»-vinduet (`ReiseKort`), ikke `TimerRadDialog` — så
  // vinduets reisevakt (`!erReiseValgt && rad?.erReise !== true`) nås ikke herfra. Den vaktes i
  // kilden under; adferdstesten viser at reisen lagres uten arv der brukeren faktisk retter den.
  it("kildevakt: TimerRadDialog gir bare arbeid arv — aldri reise", () => {
    const side = readFileSync(resolve(__dirname, "page.tsx"), "utf8");
    expect(side).toMatch(
      /const arvetTekst =\s*kortModus && !erReiseValgt && rad\?\.erReise !== true\s*\? forendeBeskrivelse\(/,
    );
  });

  it("«Reise»-vinduet: reise i en kombinasjon med førende tekst lagres uten arvet tekst", async () => {
    vis({ modus: "prosjektkort", medReise: true });
    fireEvent.click(kortKnapp("Boligfelt"));
    // Reisens penn åpner «Reise»-vinduet (TimerRadDialog i kort-modus, `reiseRediger`).
    fireEvent.click(screen.getAllByRole("button").find((b) => (b.textContent ?? "").includes("timer.prosjektkort.reiseMerke"))!);
    const d = document.querySelector("dialog[open]") as HTMLDialogElement;
    expect(d.textContent).toContain("timer.reiseKort.tittel");
    expect(d.querySelector("textarea")!.value).toBe("");
    await lagre(d);
    const lagret = h.kall.filter((k) => /timer\.dagsseddel\.(oppdaterTimerRad|tilfoyTimerRad)$/.test(k.sti));
    expect(lagret.length).toBeGreaterThan(0);
    for (const k of lagret) expect(k.input.beskrivelse ?? null).toBeNull();
  });
});
