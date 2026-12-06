// @vitest-environment jsdom
/**
 * VAKTTEST 2026-12-06 (Kenneth: «dersom vi har begrensede valg på et timekort, da må vi forklare hva
 * som mangler i utfyllingen for ulike kombinasjoner»): hver grå (eller ikke tilbudt) knapp på web-
 * timeføringen har grunnen som synlig tekst ved knappen (`SperreGrunn`, `data-sperre-grunn`), ikke
 * bare i en tooltip. Én vakt pr. sperre, med negativkontroll: når sperren er borte, er teksten borte.
 * Dag #7 (`testdata-dag7.ts`): p1 «Skole», kort k1 (07–15) og k2 (TILL-001, 15–16).
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAG7_SEDEL, dag7Data } from "./testdata-dag7";

const LASTER = "__laster__";
const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
}));

vi.mock("@/kontekst/firma-kontekst", () => ({ useFirma: () => ({ velgFirma: () => {} }) }));
vi.mock("@/kontekst/prosjekt-kontekst", () => ({ useProsjekt: () => ({ prosjektId: null }) }));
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
vi.mock("@sitedoc/ui", async (importActual) => {
  const { useEffect, useRef } = await import("react");
  // Retur runde 45 (2): som `dialog.showModal()` i nettleseren — når vinduet åpnes, får første
  // fokuserbare element (lukkeknappen) fokus, etter barnas `autoFocus`.
  function Modal({ open, title, children, bunn }: { open: boolean; title: string; children: ReactNode; bunn?: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
      if (open) ref.current?.querySelector<HTMLElement>("button, input, textarea, select, a[href]")?.focus();
    }, [open]);
    return open ? (
      <div role="dialog" aria-label={title} ref={ref}>
        <button type="button" aria-label="lukk" />
        {children}
        {bunn}
      </div>
    ) : null;
  }
  return { ...(await importActual<Record<string, unknown>>()), Modal };
});
vi.mock("@/kontekst/byggeplass-kontekst", async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  useByggeplass: () => ({ aktivByggeplass: null, standardTegning: null }),
}));
vi.mock("@/lib/trpc", () => {
  const lag = (sti: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_m, navn: string) => {
        const key = sti.join(".");
        if (navn === "useQuery") {
          return (_i: unknown, opt?: { enabled?: boolean }) => {
            // En funksjon som verdi svarer pr. input (to oppslag på samme prosedyre, f.eks. `rolle: "navn"`).
            const v = opt?.enabled === false
              ? undefined
              : typeof h.data[key] === "function"
                ? (h.data[key] as (i: unknown) => unknown)(_i)
                : h.data[key];
            // `LASTER`: spørringen er i gang (data mangler, isLoading).
            const laster = v === LASTER;
            return {
            data: laster ? undefined : v,
            error: null,
            isLoading: laster,
            refetch: () => {},
            };
          };
        }
        if (navn === "useMutation") {
          return () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false });
        }
        if (navn === "useUtils") return () => lag([]);
        return lag([...sti, navn]);
      },
      apply: () => undefined,
    });
  return { trpc: lag([]) };
});

import Side from "./page";

type Rad = Record<string, unknown>;

function rendre(o: { modus?: string; sedel?: Rad; data?: Record<string, unknown> } = {}) {
  cleanup();
  h.data = {
    ...dag7Data(o.modus ?? "dagskort"),
    "timer.dagsseddel.hentMedId": { ...DAG7_SEDEL, ...(o.sedel ?? {}) },
    "bygning.hentForFirma": [{ id: "b1", name: "Hus A", projectId: "p1" }],
    ...(o.data ?? {}),
  };
  return render(<Side />);
}

const grunn = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;
const alleGrunner = () => Array.from(document.querySelectorAll("[data-sperre-grunn]"));
const dialog = () => screen.getByRole("dialog");
const kortKnapp = (navn: string) =>
  screen.getAllByRole("button").find((b) => b.getAttribute("aria-expanded") !== null && b.textContent?.includes(navn))!;
const knappMedTekst = (tekst: string) =>
  Array.from(document.querySelectorAll("button")).find((b) => b.textContent === tekst) as HTMLButtonElement | undefined;

afterEach(cleanup);

describe("VAKTTEST 2026-12-06 — SperreGrunn er synlig tekst, merket for markup-vaktene", () => {
  it("grunnen står i et eget <p data-sperre-grunn> (markup-vaktene tar den ut før sammenligning)", () => {
    rendre({ sedel: { timer: [] } });
    const p = document.querySelector('[data-testid="send-sperre"]')!;
    expect(p.tagName).toBe("P");
    expect(p.hasAttribute("data-sperre-grunn")).toBe(true);
  });
});

describe("VAKTTEST 2026-12-06 — dagskort", () => {
  it("«Send»: ingen timerad → «sperret.minstEnRad» står ved knappen", () => {
    rendre({ sedel: { timer: [] } });
    expect(grunn("send-sperre")).toBe("sperret.minstEnRad");
  });
  // TILLEGG runde 45 steg 2: dag #7 r2 mangler «Hva gjorde du?» og gir nå lenke — negativkontrollen
  // bruker en dag der alle rader har tekst.
  const alleMedTekst = () => DAG7_SEDEL.timer.map((r) => ({ ...r, beskrivelse: r.beskrivelse ?? "Graving" }));
  it("negativkontroll: dagen har timerader → ingen grunn ved «Send»", () => {
    rendre({ sedel: { timer: alleMedTekst() } });
    expect(grunn("send-sperre")).toBeNull();
  });

  it("runde 45 steg 2: rad uten «Hva gjorde du?» → «Send til leder» dempet før trykk, lenke pr. rad med prosjektnavn, lenken gir fokus i feltet", async () => {
    rendre();
    const send = knappMedTekst("timer.detalj.sendTilLeder")!;
    expect(send.className).toMatch(/(^|\s)opacity-50(\s|$)/);
    const lenker = Array.from(document.querySelectorAll('[data-testid="send-sperre"] [data-testid="fyll-inn-beskrivelse"]'));
    expect(lenker).toHaveLength(1);
    expect(lenker[0]!.textContent).toBe('timer.sperre.fyllInnBeskrivelse{"prosjekt":"2041 — Skole"}');
    fireEvent.click(lenker[0]!);
    const felt = within(dialog()).getByPlaceholderText("timer.radBeskrivelsePlaceholder");
    // Retur (2): fokus står i feltet også etter vinduets førstefokus (mocken gjør som `showModal`).
    await waitFor(() => expect(document.activeElement).toBe(felt));
  });
  it("retur «Ukjent prosjekt»: prosjekt som bare står i firmalista (`rolle: \"navn\"`), ikke i arbeiderlista → lenken viser prosjektnavnet", () => {
    const p9 = { id: "p9", name: "Agent-testprosjekt", internalProjectNumber: null };
    const rad = { ...DAG7_SEDEL.timer[0]!, id: "r9", projectId: "p9", kortId: null, beskrivelse: null, fraTid: "16:00", tilTid: "17:00" };
    const arbeiderliste = dag7Data("dagskort")["prosjekt.hentForTimer"] as unknown[];
    rendre({
      sedel: { timer: [...alleMedTekst(), rad] },
      data: {
        "prosjekt.hentForTimer": (i: unknown) =>
          (i as { rolle?: string } | undefined)?.rolle === "navn" ? [...arbeiderliste, p9] : arbeiderliste,
      },
    });
    const lenker = Array.from(document.querySelectorAll('[data-testid="fyll-inn-beskrivelse"]')).map((a) => a.textContent);
    expect(lenker).toEqual(['timer.sperre.fyllInnBeskrivelse{"prosjekt":"Agent-testprosjekt"}']);
  });
  it("retur «Ukjent prosjekt»: mens navnene lastes står en nøytral strek i lenken og overskriften, ikke «Ukjent prosjekt»", () => {
    rendre({ data: { "prosjekt.hentForTimer": LASTER } });
    const lenker = Array.from(document.querySelectorAll('[data-testid="fyll-inn-beskrivelse"]')).map((a) => a.textContent);
    expect(lenker).toEqual(['timer.sperre.fyllInnBeskrivelse{"prosjekt":"—"}']);
    const overskrifter = Array.from(document.querySelectorAll("h2")).map((e) => e.textContent ?? "");
    expect(overskrifter.some((x) => x.startsWith("—"))).toBe(true);
    expect(document.body.textContent).not.toContain("timer.detalj.ukjentProsjekt");
  });
  it("retur O4-delta 2 (U2): bare firmalista (`rolle: \"navn\"`) laster, arbeiderlista er lastet → prosjekt bare i firmalista gir «—», ikke «Ukjent prosjekt»", () => {
    const rad = { ...DAG7_SEDEL.timer[0]!, id: "r9", projectId: "p9", kortId: null, beskrivelse: null, fraTid: "16:00", tilTid: "17:00" };
    const arbeiderliste = dag7Data("dagskort")["prosjekt.hentForTimer"] as unknown[];
    rendre({
      sedel: { timer: [...alleMedTekst(), rad] },
      data: {
        "prosjekt.hentForTimer": (i: unknown) => ((i as { rolle?: string } | undefined)?.rolle === "navn" ? LASTER : arbeiderliste),
      },
    });
    const lenker = Array.from(document.querySelectorAll('[data-testid="fyll-inn-beskrivelse"]')).map((a) => a.textContent);
    expect(lenker).toEqual(['timer.sperre.fyllInnBeskrivelse{"prosjekt":"—"}']);
  });
  it("negativkontroll: navnene er lastet og prosjektet finnes ikke → «Ukjent prosjekt»", () => {
    rendre({ data: { "prosjekt.hentForTimer": [] } });
    const lenker = Array.from(document.querySelectorAll('[data-testid="fyll-inn-beskrivelse"]')).map((a) => a.textContent);
    expect(lenker).toEqual(['timer.sperre.fyllInnBeskrivelse{"prosjekt":"timer.detalj.ukjentProsjekt"}']);
  });
  it("runde 45 steg 2: to rader uten tekst → to lenker", () => {
    rendre({ sedel: { timer: DAG7_SEDEL.timer.map((r) => ({ ...r, beskrivelse: null })) } });
    expect(document.querySelectorAll('[data-testid="send-sperre"] [data-testid="fyll-inn-beskrivelse"]')).toHaveLength(2);
  });
  it("negativkontroll: alle rader har tekst → knappen er ikke dempet og ingen lenke", () => {
    rendre({ sedel: { timer: alleMedTekst() } });
    expect(knappMedTekst("timer.detalj.sendTilLeder")!.className).not.toMatch(/(^|\s)opacity-50(\s|$)/);
    expect(document.querySelector('[data-testid="fyll-inn-beskrivelse"]')).toBeNull();
  });

  it("«Legg til» tilbys ikke i «Uten prosjekt» uten reise → grunnen står i gruppen", () => {
    const fravaer = { ...DAG7_SEDEL.timer[0]!, id: "fr1", projectId: null, utenProsjekt: true, fraTid: null, tilTid: null, timer: "2", pauseMin: 0, kortId: null, beskrivelse: null };
    rendre({ sedel: { timer: [...DAG7_SEDEL.timer, fravaer] } });
    expect(grunn("legg-til-sperre")).toBe("timer.sperre.leggTilUtenProsjekt");
  });
  it("negativkontroll: med kursreise i «Uten prosjekt» tilbys «Legg til» og grunnen er borte", () => {
    const reise = { ...DAG7_SEDEL.timer[0]!, id: "ru1", projectId: null, utenProsjekt: true, erReise: true, reiseKilde: "manuell", fraTid: "06:00", tilTid: "06:30", timer: "0.5", pauseMin: 0, kortId: null, beskrivelse: "Kurs" };
    rendre({ sedel: { timer: [...DAG7_SEDEL.timer, reise] } });
    expect(grunn("legg-til-sperre")).toBeNull();
  });

  it("«+ Reise» skjult (firmaet har ingen reise-lønnsart) → grunnen står over «+ Legg til prosjekt»", () => {
    rendre();
    expect(grunn("reise-skjult")).toBe("timer.sperre.reiseSkjult");
  });
  it("negativkontroll: firmaet har én reise-lønnsart → «+ Reise» tilbys, ingen grunn", () => {
    rendre({
      data: {
        "timer.lonnsart.list": [
          { id: "l1", navn: "Timelønn", type: "ordinaer", aktiv: true, satsEnhet: "time" },
          { id: "lr", navn: "Reisetid", type: "ordinaer", aktiv: true, satsEnhet: "time" },
        ],
      },
    });
    expect(grunn("reise-skjult")).toBeNull();
  });

  it("«+ Vare» tilbys ikke når prosjektet mangler timerad → «timer.vare.forTimerForst» står i gruppen", () => {
    rendre({ sedel: { timer: [], maskiner: [] } });
    expect(grunn("vare-sperre")).toBe("timer.vare.forTimerForst");
  });
  it("negativkontroll: prosjektet har timerad → ingen vare-grunn", () => {
    rendre();
    expect(grunn("vare-sperre")).toBeNull();
  });

  it("tilleggsvinduet: uten valgt timerad står grunnen ved Lagre; med prosjekt og timerad er den borte", () => {
    rendre({ data: { "timer.tillegg.list": [{ id: "ti1", navn: "Smusstillegg", aktiv: true, enhet: "stk", type: "avhuking", prosjektkrav: "ingen" }] } });
    fireEvent.click(screen.queryAllByRole("button", { name: /timer.detalj.leggTil/ })[0]!);
    fireEvent.click(within(dialog()).getByText("Smusstillegg"));
    const lagre = within(dialog()).getByRole("button", { name: "handling.lagre" }) as HTMLButtonElement;
    expect(lagre.disabled).toBe(true);
    expect(grunn("tillegg-lagre-sperre")).not.toBeNull();
    const prosjekt = within(dialog()).getByTestId("tillegg-prosjekt") as HTMLSelectElement;
    fireEvent.change(prosjekt, { target: { value: "p1" } });
    const v = within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement;
    fireEvent.change(v, { target: { value: v.options[1]!.value } });
    // Knappen bytter element når sperren slippes (`KnappMedForklaring`) — hent den på nytt.
    expect((within(dialog()).getByRole("button", { name: "handling.lagre" }) as HTMLButtonElement).disabled).toBe(false);
    expect(grunn("tillegg-lagre-sperre")).toBeNull();
  });

  it("utleggsvinduet: «Uten prosjekt» uten valgt kursreise → grunnen står ved Lagre; med reisen er den borte", () => {
    const reise = { ...DAG7_SEDEL.timer[0]!, id: "ru1", projectId: null, utenProsjekt: true, erReise: true, reiseKilde: "manuell", fraTid: "06:00", tilTid: "06:30", timer: "0.5", pauseMin: 0, kortId: null, beskrivelse: "Kurs" };
    rendre({ sedel: { timer: [...DAG7_SEDEL.timer, reise] } });
    const knapper = screen.queryAllByRole("button", { name: /timer.detalj.leggTil/ });
    fireEvent.click(knapper[knapper.length - 1]!);
    fireEvent.click(within(dialog()).getByText("Parkering"));
    const v = within(dialog()).getByTestId("timerad-velger") as HTMLSelectElement;
    fireEvent.change(v, { target: { value: "" } });
    expect(grunn("utlegg-lagre-sperre")).toBe("timer.utlegg.utenProsjektKreverReise");
    fireEvent.change(v, { target: { value: "ru1" } });
    expect(grunn("utlegg-lagre-sperre")).toBeNull();
  });
});

describe("VAKTTEST 2026-12-06 — prosjektkort", () => {
  it("«Send dagen»: ingen timerad → «sperret.minstEnRad» står synlig", () => {
    rendre({ modus: "prosjektkort", sedel: { timer: [] } });
    expect(grunn("send-dagen-sperre")).toBe("sperret.minstEnRad");
  });
  it("negativkontroll: dagen har timerader → ikke «minstEnRad»", () => {
    rendre({ modus: "prosjektkort" });
    expect(grunn("send-dagen-sperre")).not.toBe("sperret.minstEnRad");
  });

  // Kenneth 2026-12-06 («en blokerer -> internt arbeid» · «beskrivelse skal fylles ut»): den grå
  // «Send dagen» sier hva som mangler og hvor, og et klikk tar brukeren til feltet.
  it("«Send dagen»: jobb uten «Hva gjorde du?» → lenke med prosjektet; klikk åpner kortet og fokuserer feltet", async () => {
    rendre({ modus: "prosjektkort" });
    const lenker = screen.getAllByTestId("fyll-inn-beskrivelse");
    expect(lenker).toHaveLength(1);
    expect(lenker[0]!.textContent).toBe('timer.sperre.fyllInnBeskrivelse{"prosjekt":"2041 — Skole"}');
    expect(lenker[0]!.closest("[data-sperre-grunn]")?.getAttribute("data-testid")).toBe("send-dagen-sperre");
    fireEvent.click(lenker[0]!);
    await new Promise((r) => setTimeout(r, 0));
    const aktiv = document.activeElement as HTMLTextAreaElement | null;
    expect(aktiv?.tagName).toBe("TEXTAREA");
    expect(aktiv?.getAttribute("aria-label")).toBe("timer.jobbSkjema.hvaGjorde");
    expect(aktiv?.value).toBe("");
    expect(kortKnapp("TILL-001").getAttribute("aria-expanded")).toBe("true");
  });
  // Runde 45 (målt på lokaltest: «Internt arbeid» med bare en «Annet sted»-reise): kortet har ikke
  // kortets felt — lenken åpner reisens vindu med markøren i «Hva gjorde du?», merket påkrevd.
  const bareReise = (beskrivelse: string | null) => ({
    ...DAG7_SEDEL.timer[0]!,
    id: "rr1",
    kortId: "k3",
    erReise: true,
    reiseKilde: "manuell",
    reiseRetning: "ut",
    reiseRegel: { kategori: "reisetid", annetSted: { sted: "Bergen" } },
    fraTid: "16:00",
    tilTid: "17:00",
    timer: "1",
    pauseMin: 0,
    beskrivelse,
  });
  const medTekstK2 = () => DAG7_SEDEL.timer.map((r) => (r.kortId === "k2" ? { ...r, beskrivelse: "Graving" } : r));
  it("kort med bare reise: lenken åpner reisens vindu, markøren i «Hva gjorde du?», feltet er påkrevd", async () => {
    rendre({ modus: "prosjektkort", sedel: { timer: [...medTekstK2(), bareReise(null)] } });
    const lenker = screen.getAllByTestId("fyll-inn-beskrivelse");
    expect(lenker).toHaveLength(1);
    fireEvent.click(lenker[0]!);
    // Retur (2): fokus står i feltet også etter vinduets førstefokus (mocken gjør som `showModal`).
    await waitFor(() => expect((document.activeElement as HTMLElement | null)?.id).toBe("reise-beskrivelse"));
    const aktiv = document.activeElement as HTMLTextAreaElement | null;
    expect(aktiv?.required).toBe(true);
    const etikett = document.querySelector('label[for="reise-beskrivelse"]')!.textContent ?? "";
    expect(etikett).toContain("*");
    expect(etikett).not.toContain("label.valgfritt");
  });
  it("negativkontroll: reisen har tekst → ingen lenke", () => {
    rendre({ modus: "prosjektkort", sedel: { timer: [...medTekstK2(), bareReise("Kjørte til verkstedet")] } });
    expect(screen.queryAllByTestId("fyll-inn-beskrivelse")).toHaveLength(0);
  });
  it("negativkontroll: kort med arbeid → lenken går til kortets felt, ikke til reisen", async () => {
    rendre({ modus: "prosjektkort", sedel: { timer: [...DAG7_SEDEL.timer, { ...bareReise(null), kortId: "k2" }] } });
    fireEvent.click(screen.getAllByTestId("fyll-inn-beskrivelse")[0]!);
    await new Promise((r) => setTimeout(r, 0));
    expect((document.activeElement as HTMLElement | null)?.getAttribute("aria-label")).toBe("timer.jobbSkjema.hvaGjorde");
    expect(document.getElementById("reise-beskrivelse")).toBeNull();
  });
  it("negativkontroll: alle jobber har «Hva gjorde du?» → ingen lenke", () => {
    const timer = DAG7_SEDEL.timer.map((r) => (r.kortId === "k2" ? { ...r, beskrivelse: "Graving" } : r));
    rendre({ modus: "prosjektkort", sedel: { timer } });
    expect(screen.queryAllByTestId("fyll-inn-beskrivelse")).toHaveLength(0);
  });

  it("«+ Registrer timer» uten prosjekter å velge → grunnen står der knappen ville stått", () => {
    rendre({ modus: "prosjektkort", data: { "prosjekt.hentForTimer": [] } });
    expect(grunn("registrer-timer-sperre")).toBe("timer.sperre.ingenProsjekter");
  });
  it("negativkontroll: prosjekter finnes → knappen tilbys, ingen grunn", () => {
    rendre({ modus: "prosjektkort" });
    expect(grunn("registrer-timer-sperre")).toBeNull();
  });

  it("attestert kort: knappene som ikke tilbys forklares i kortet", () => {
    const timer = DAG7_SEDEL.timer.map((r) => (r.kortId === "k2" ? { ...r, attestertStatus: "attestert" } : r));
    rendre({ modus: "prosjektkort", sedel: { timer } });
    fireEvent.click(kortKnapp("TILL-001"));
    expect(grunn("kort-attestert")).toBe("timer.sperre.attestertKort");
  });
  it("negativkontroll: kort uten attestert linje → ingen attestert-grunn", () => {
    rendre({ modus: "prosjektkort" });
    fireEvent.click(kortKnapp("TILL-001"));
    expect(grunn("kort-attestert")).toBeNull();
  });

  it("timeradvinduet (dagskort): ny rad uten lønnsart → «Mangler: lønnsart …» ved Lagre", () => {
    rendre();
    fireEvent.click(Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("timer.detalj.tilfoyTimer"))!);
    const tekst = grunn("timerrad-lagre-sperre") ?? "";
    expect(tekst).toContain("timer.sperre.mangler");
    expect(tekst).toContain("timer.sperre.felt.lonnsart");
  });
  it("negativkontroll: lønnsart valgt → lønnsart står ikke lenger i grunnen", () => {
    rendre();
    fireEvent.click(Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("timer.detalj.tilfoyTimer"))!);
    const sel = within(dialog()).getAllByRole("combobox").find((x) =>
      Array.from((x as HTMLSelectElement).options).some((o) => o.value === "l1"),
    )!;
    fireEvent.change(sel, { target: { value: "l1" } });
    const tekst = grunn("timerrad-lagre-sperre") ?? "";
    expect(tekst).not.toContain("timer.sperre.felt.lonnsart");
    expect(tekst).not.toContain("timer.sperre.felt.aktivitet");
  });

  it("maskinvinduet: uten valgt maskin og timer → «Mangler: maskin, timer» ved Lagre", () => {
    rendre({ modus: "prosjektkort" });
    fireEvent.click(kortKnapp("07:00"));
    fireEvent.click(knappMedTekst("timer.prosjektkort.nyMaskin")!);
    const tekst = grunn("maskin-lagre-sperre") ?? "";
    expect(tekst).toContain("timer.sperre.mangler");
    expect(tekst).toContain("timer.sperre.felt.maskin");
  });

  it("varevinduet: uten valgt vare → «Mangler: vare …» ved Lagre", () => {
    rendre({ modus: "prosjektkort" });
    fireEvent.click(kortKnapp("07:00"));
    fireEvent.click(knappMedTekst("timer.prosjektkort.nyVareKort")!);
    const tekst = grunn("vare-lagre-sperre") ?? "";
    expect(tekst).toContain("timer.sperre.mangler");
    expect(tekst).toContain("timer.sperre.felt.vare");
  });

  it("alle grunnlinjer er tekst, aldri tomme", () => {
    rendre({ modus: "prosjektkort", sedel: { timer: [] } });
    for (const p of alleGrunner()) expect((p.textContent ?? "").length).toBeGreaterThan(0);
  });
});

describe("VAKTTEST 2026-12-06 — resten av sperrene (ORDRE «ta resten av sperrene»)", () => {
  it("«+ Legg til prosjekt» skjult: alle prosjektene står alt på dagen → grunnen står der knappen ville stått", () => {
    rendre();
    expect(grunn("legg-til-prosjekt-sperre")).toBe("timer.sperre.alleProsjekterPaaDagen");
    expect(knappMedTekst("timer.leggTilProsjekt")).toBeUndefined();
  });
  it("negativkontroll: et ledig prosjekt finnes → knappen tilbys, ingen grunn", () => {
    rendre({ data: { "prosjekt.hentForTimer": [{ id: "p1", name: "Skole", internalProjectNumber: "2041" }, { id: "p2", name: "Hall", internalProjectNumber: "2050" }] } });
    expect(grunn("legg-til-prosjekt-sperre")).toBeNull();
  });

  it("prosjektkort: kort med bare reise → «+ Maskin»/«+ Vare» forklares", () => {
    const timer = DAG7_SEDEL.timer.map((r) => (r.kortId === "k2" ? { ...r, erReise: true, reiseKilde: "manuell" } : r));
    rendre({ modus: "prosjektkort", sedel: { timer } });
    fireEvent.click(kortKnapp("TILL-001"));
    expect(grunn("maskin-vare-sperre")).toBe("timer.sperre.maskinVareKreverTimer");
  });
  it("negativkontroll: kortet har timerad → «+ Maskin» tilbys, ingen grunn", () => {
    rendre({ modus: "prosjektkort" });
    fireEvent.click(kortKnapp("TILL-001"));
    expect(grunn("maskin-vare-sperre")).toBeNull();
    expect(knappMedTekst("timer.prosjektkort.nyMaskin")).toBeDefined();
  });

  it("timeradvinduet: en annen rad bærer matpausen → grunnen står synlig ved den grå avkrysningen", () => {
    rendre();
    fireEvent.click(Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("timer.detalj.tilfoyTimer"))!);
    const [fra, til] = Array.from(dialog().querySelectorAll('input[type="time"]'));
    fireEvent.change(fra!, { target: { value: "11:00" } });
    fireEvent.change(til!, { target: { value: "13:00" } });
    expect(grunn("matpause-sperre")).toBe("timer.sperre.matpauseAnnenRad");
  });
  it("negativkontroll: ingen annen rad bærer pausen → ingen matpause-grunn", () => {
    rendre({ sedel: { timer: DAG7_SEDEL.timer.map((r) => ({ ...r, pauseMin: 0 })) } });
    fireEvent.click(Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("timer.detalj.tilfoyTimer"))!);
    const [fra, til] = Array.from(dialog().querySelectorAll('input[type="time"]'));
    fireEvent.change(fra!, { target: { value: "11:00" } });
    fireEvent.change(til!, { target: { value: "13:00" } });
    expect(grunn("matpause-sperre")).toBeNull();
  });
});
