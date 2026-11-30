// @vitest-environment jsdom
/**
 * Modal-malen (Kenneth 2026-11-28 «6.ja. Ta utgangspunkt i en av kodens større modaler. Modalen må
 * ikke skjules under vinduet. Hvis noe informasjon i modalen er større enn vinduet i bredde eller
 * lengde, benytt scroll» · «nytt prosjekt. modalen er alt for liten. nedtreksmenyen viser noe
 * annet enn prosjekter»). Regel: `ui-standarder.md` § Modalstørrelse.
 *
 * jsdom har ingen layout: størrelse, vindusgrense og rulling vaktes på klassene som gir dem
 * (målt i Chromium, skjermbilder i leveransen), plasseringen av nedtrekk på den rene funksjonen.
 * Negativkontroll: mot `modal.tsx`/nedtrekkene på develop `1c288cbd` feiler disse.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Modal, MODAL_BREDDE } from "@sitedoc/ui";
import { beregnFlytendePlass, useFlytendeListe } from "@/hooks/useFlytendeListe";
import { SokbarNedtrekk } from "@/components/timer/SokbarNedtrekk";
import { ProsjektRadVelger, ordneForVelger } from "@/components/timer/ProsjektRadVelger";
import { NyProsjektDialog } from "@/components/timer/NyProsjektDialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));

beforeAll(() => {
  // <dialog>.showModal finnes ikke i jsdom.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

function vis(props: Partial<Parameters<typeof Modal>[0]> = {}) {
  render(
    <Modal open onClose={() => {}} title="Tittel" {...props}>
      <p>innhold</p>
    </Modal>,
  );
  const dialog = document.querySelector("dialog")!;
  return {
    dialog,
    klasser: dialog.className.split(/\s+/),
    tittel: dialog.querySelector("[data-modal-tittel]") as HTMLElement | null,
    innhold: dialog.querySelector("[data-modal-innhold]") as HTMLElement | null,
    bunn: dialog.querySelector("[data-modal-bunn]") as HTMLElement | null,
  };
}

describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 7 i testpanelet, runde 13) — Modal-malen — størrelse", () => {
  it("fire størrelser; standard er middels = max-w-lg (bredden før malen)", () => {
    expect(MODAL_BREDDE).toEqual({ liten: "max-w-md", middels: "max-w-lg", stor: "max-w-2xl", ekstraStor: "max-w-5xl" });
    expect(vis().klasser).toContain("max-w-lg");
  });
  it.each([
    ["liten", "max-w-md"],
    ["stor", "max-w-2xl"],
    ["ekstraStor", "max-w-5xl"],
  ] as const)("storrelse=%s gir %s", (storrelse, klasse) => {
    const { klasser } = vis({ storrelse });
    expect(klasser).toContain(klasse);
    expect(klasser).not.toContain("max-w-lg");
  });
  it("bakoverkompatibelt: className med max-w-* overstyrer malen", () => {
    const { klasser } = vis({ className: "max-w-6xl", storrelse: "stor" });
    expect(klasser).toContain("max-w-6xl");
    expect(klasser.filter((k) => k.startsWith("max-w-"))).toEqual(["max-w-6xl"]);
  });
});

describe("Modal-malen — vindusgrense", () => {
  it("bredde og høyde er begrenset til vinduet med marg (også mobil-web)", () => {
    const { klasser } = vis();
    expect(klasser).toContain("w-[calc(100vw-2rem)]");
    expect(klasser).toContain("max-h-[min(85vh,calc(100dvh-2rem))]");
    expect(klasser).not.toContain("w-full");
  });
  it("className med max-h-* overstyrer høyden (RedigerRadModal 90vh)", () => {
    const { klasser } = vis({ className: "max-h-[90vh] max-w-4xl" });
    expect(klasser.filter((k) => k.startsWith("max-h-"))).toEqual(["max-h-[90vh]"]);
  });
  it("en lukket dialog vises ikke: flex bare når åpen (open:flex), aldri fast display", () => {
    const { klasser } = vis();
    expect(klasser).toContain("open:flex");
    expect(klasser).not.toContain("flex");
    expect(klasser).toContain("overflow-hidden");
  });
});

describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 6 i testpanelet, runde 13) — Modal-malen — fast tittel og knapperad, midten ruller", () => {
  it("tittel og bunn står fast (shrink-0); midtfeltet ruller begge veier", () => {
    const { tittel, innhold, bunn } = vis({ bunn: <button>Lagre</button> });
    expect(tittel?.className).toMatch(/\bshrink-0\b/);
    expect(innhold?.className).toMatch(/\boverflow-auto\b/);
    expect(innhold?.className).toMatch(/\bmin-h-0\b/);
    expect(innhold?.className).toMatch(/\bflex-1\b/);
    expect(bunn?.className).toMatch(/\bshrink-0\b/);
    expect(bunn?.textContent).toBe("Lagre");
    expect(innhold?.contains(bunn!)).toBe(false);
  });
  it("uten bunn: ingen fast rad, innholdet som før", () => {
    const { bunn, innhold } = vis();
    expect(bunn).toBeNull();
    expect(innhold?.textContent).toBe("innhold");
  });
  it("tittel-avstand 16 px delt pb-2 + pt-2, så negativ toppmarg i innholdet ikke klippes", () => {
    const { tittel, innhold } = vis();
    expect(tittel?.className).toMatch(/\bpb-2\b/);
    expect(innhold?.className).toMatch(/\bpt-2\b/);
  });
});

describe("Nedtrekk i modal klippes ikke — position: fixed fra feltet", () => {
  const vindu = { bredde: 1280, hoyde: 800 };
  it("under feltet når det er plass; høyden kappes til plassen", () => {
    const s = beregnFlytendePlass({ top: 100, bottom: 136, left: 200, width: 300 }, vindu, 288);
    expect(s).toMatchObject({ position: "fixed", top: 140, left: 200, minWidth: 300, maxHeight: 288 });
    expect(s.bottom).toBeUndefined();
    // Ingen av sidene har 500 px: siden med mest plass (under, 452) velges og høyden kappes.
    const lav = beregnFlytendePlass({ top: 300, bottom: 336, left: 200, width: 300 }, vindu, 500);
    expect(lav.top).toBe(340);
    expect(lav.maxHeight).toBe(800 - 336 - 12);
  });
  it("over feltet når det er lite plass under og mer over", () => {
    const s = beregnFlytendePlass({ top: 700, bottom: 736, left: 200, width: 300 }, vindu, 288);
    expect(s.top).toBeUndefined();
    expect(s.bottom).toBe(800 - 700 + 4);
    expect(s.maxHeight).toBe(288);
  });
  it("aldri utenfor høyre kant eller bredere enn vinduet (mobil 375 px)", () => {
    const s = beregnFlytendePlass({ top: 100, bottom: 136, left: 300, width: 200 }, { bredde: 375, hoyde: 700 }, 288, 448);
    expect(s.left).toBe(375 - 8 - 200);
    expect((s.left as number) + (s.maxWidth as number)).toBeLessThanOrEqual(375 - 8);
  });

  it("SokbarNedtrekk: åpen liste er fixed, ikke absolute", () => {
    render(
      <SokbarNedtrekk aria-label="Art" value="" onChange={() => {}} className="w-full">
        <option value="">—</option>
        {["a", "b", "c", "d", "e", "f"].map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </SokbarNedtrekk>,
    );
    fireEvent.click(screen.getByRole("combobox"));
    const liste = document.querySelector("[data-flytende-liste]") as HTMLElement;
    expect(liste.className).toMatch(/\bfixed\b/);
    expect(liste.className).not.toMatch(/\babsolute\b/);
    expect(liste.style.position).toBe("fixed");
  });

  const PROSJEKTER = [
    { id: "i1", name: "Verksted/maskinvedlikehold", internalProjectNumber: null, type: "internt" },
    { id: "i2", name: "Internt arbeid", internalProjectNumber: null, type: "internt" },
    { id: "k1", name: "Sitedoc Boligfelt B12", internalProjectNumber: "12345", type: "kunde" },
    { id: "k2", name: "Test prosjekt Røstbakken", internalProjectNumber: null, type: "kunde" },
  ];
  it("ProsjektRadVelger: åpen liste er fixed; kundeprosjekter før de interne", () => {
    render(<ProsjektRadVelger valgtId={null} onVelg={() => {}} prosjekter={PROSJEKTER} />);
    fireEvent.click(screen.getByRole("button"));
    const liste = document.querySelector("[data-flytende-liste]") as HTMLElement;
    expect(liste.className).toMatch(/\bfixed\b/);
    expect(liste.className).not.toMatch(/\babsolute\b/);
    expect(liste.style.position).toBe("fixed");
    const tekst = Array.from(liste.querySelectorAll("li")).map((li) => li.textContent);
    expect(tekst).toEqual([
      "prosjektVelger.alleProsjekter",
      "Sitedoc Boligfelt B12" + "12345",
      "Test prosjekt Røstbakken",
      "timer.internt",
      "Verksted/maskinvedlikehold" + "timer.internt",
      "Internt arbeid" + "timer.internt",
    ]);
  });
  it("ordneForVelger: ingen prosjekter forsvinner, rekkefølgen i gruppa står", () => {
    const { prosjekter, interne } = ordneForVelger(PROSJEKTER);
    expect(prosjekter.map((p) => p.id)).toEqual(["k1", "k2"]);
    expect(interne.map((p) => p.id)).toEqual(["i1", "i2"]);
  });
});

// RETUR 3 modalmal (Kenneth runde 13 steg 5, 29.11 «modalen er for lav. den viser ikke
// prosjektlisten. scroll fungere heller ikke»): lista ligger ÅPEN i midtfeltet, ikke som nedtrekk.
// jsdom har ingen layout — høyde og rulling vaktes på klassene (målt i Chromium i leveransen).
describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 5 og 11 i testpanelet, runde 13) — «Legg til prosjekt» — åpen prosjektliste i høy modal (RETUR 3)", () => {
  const LEDIGE = [
    { id: "i1", name: "Verksted/maskinvedlikehold", internalProjectNumber: null, type: "internt" },
    { id: "k1", name: "Sitedoc Boligfelt B12", internalProjectNumber: "12345", type: "kunde" },
    { id: "i2", name: "Internt arbeid", internalProjectNumber: null, type: "internt" },
    { id: "k2", name: "Test prosjekt Røstbakken", internalProjectNumber: null, type: "kunde" },
  ];
  function visDialog(prosjekter = LEDIGE) {
    const onVelg = vi.fn();
    render(<NyProsjektDialog ledigeProsjekter={prosjekter} onVelg={onVelg} onLukk={() => {}} apenListe />);
    const dialog = document.querySelector("dialog") as HTMLDialogElement;
    const innhold = dialog.querySelector("[data-modal-innhold]") as HTMLElement;
    const bunn = dialog.querySelector("[data-modal-bunn]") as HTMLElement;
    return { onVelg, dialog, innhold, bunn };
  }
  const radIder = (el: HTMLElement) =>
    Array.from(el.querySelectorAll("[data-prosjekt-id]")).map((b) => b.getAttribute("data-prosjekt-id"));

  it("lista er synlig uten klikk, i midtfeltet; knappene i bunn", () => {
    const { innhold, bunn } = visDialog();
    expect(radIder(innhold)).toHaveLength(4);
    expect(innhold.querySelector("[data-prosjekt-liste]")).not.toBeNull();
    expect(bunn.textContent).toContain("handling.avbryt");
    expect(bunn.textContent).toContain("handling.leggTil");
    expect(innhold.textContent).not.toContain("handling.leggTil");
  });

  it("vakt mot den gamle feilen: ingen lukket nedtrekk eller flytende liste i modalen", () => {
    const { dialog } = visDialog();
    expect(dialog.querySelector("[data-flytende-liste]")).toBeNull();
    expect(dialog.querySelector("[aria-expanded]")).toBeNull();
    expect(dialog.querySelector("[data-prosjekt-liste]")?.closest(".fixed")).toBeNull();
    expect(screen.queryByText("prosjektVelger.velgProsjekt")).toBeNull();
  });

  it("søkefeltet står øverst i midtfeltet, også med 5 prosjekter eller færre", () => {
    const { innhold } = visDialog(LEDIGE.slice(0, 2));
    const sok = innhold.querySelector("[data-prosjekt-sok]") as HTMLElement;
    expect(sok).not.toBeNull();
    expect(innhold.firstElementChild).toBe(sok);
    expect(sok.className).toMatch(/\bsticky\b/);
    expect(sok.className).toMatch(/(^|\s)-top-2(\s|$)/);
  });

  it("søket filtrerer på navn og prosjektnummer", () => {
    const { innhold } = visDialog();
    const felt = screen.getByLabelText("prosjektVelger.sok");
    fireEvent.change(felt, { target: { value: "røst" } });
    expect(radIder(innhold)).toEqual(["k2"]);
    fireEvent.change(felt, { target: { value: "123" } });
    expect(radIder(innhold)).toEqual(["k1"]);
  });

  it("kundeprosjektene først, de interne under «Internt»", () => {
    const { innhold } = visDialog();
    const tekst = Array.from(innhold.querySelectorAll("[data-prosjekt-liste] > li")).map((li) =>
      li.hasAttribute("data-prosjekt-gruppe") ? `# ${li.textContent}` : li.querySelector("[data-prosjekt-id]")?.getAttribute("data-prosjekt-id"),
    );
    expect(tekst).toEqual(["# prosjektVelger.alleProsjekter", "k1", "k2", "# timer.internt", "i1", "i2"]);
  });

  it("med 20 prosjekter ruller midtfeltet og knappene står fast; modalen er høy", () => {
    const tjue = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `Prosjekt ${i}`, internalProjectNumber: null, type: "kunde" }));
    const { dialog, innhold, bunn } = visDialog(tjue);
    expect(radIder(innhold)).toHaveLength(20);
    expect(innhold.className).toMatch(/\boverflow-auto\b/);
    expect(innhold.className).toMatch(/\bflex-1\b/);
    expect(innhold.contains(bunn)).toBe(false);
    expect(bunn.className).toMatch(/\bshrink-0\b/);
    expect(dialog.className).toMatch(/\bh-\[70vh\]/);
    expect(dialog.className).toMatch(/max-h-\[min\(48rem,calc\(100dvh-2rem\)\)\]/);
    expect(dialog.className).toMatch(/max-w-2xl/);
  });

  // Tillegg (Kenneth 2026-11-29 «kjør den på en dag med mange kort -> det må virke da også»):
  // samme høyde og oppsett uansett antall ledige — vinduet krymper ikke når 1–2 er igjen.
  it("mange kort, bare 2 ledige: samme høyde og oppsett som med 20; lista synlig, knappene i bunn", () => {
    const tjue = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `Prosjekt ${i}`, internalProjectNumber: null, type: "kunde" }));
    const mange = visDialog(tjue);
    const klasserMange = { dialog: mange.dialog.className, innhold: mange.innhold.className, bunn: mange.bunn.className };
    cleanup();
    const { dialog, innhold, bunn } = visDialog(LEDIGE.slice(1, 2).concat(LEDIGE.slice(3, 4)));
    expect({ dialog: dialog.className, innhold: innhold.className, bunn: bunn.className }).toEqual(klasserMange);
    expect(dialog.className).toMatch(/\bh-\[70vh\]/);
    expect(radIder(innhold)).toEqual(["k1", "k2"]);
    expect(innhold.querySelector("[data-prosjekt-sok]")).not.toBeNull();
    expect(dialog.querySelector("[data-flytende-liste]")).toBeNull();
    expect(innhold.contains(bunn)).toBe(false);
    expect(bunn.textContent).toContain("handling.leggTil");
  });

  it("ett klikk velger og markerer; Legg til sender riktig projectId", () => {
    const { onVelg, bunn } = visDialog();
    // KnappMedForklaring bytter innpakning når sperringen opphører — hent knappen på nytt.
    const leggTilKnapp = () =>
      Array.from(bunn.querySelectorAll("button")).find((b) => b.textContent === "handling.leggTil") as HTMLButtonElement;
    expect(leggTilKnapp().disabled).toBe(true);
    const rad = document.querySelector('[data-prosjekt-id="k2"]') as HTMLButtonElement;
    fireEvent.click(rad);
    expect(onVelg).not.toHaveBeenCalled();
    expect(rad.getAttribute("aria-pressed")).toBe("true");
    expect(rad.className).toMatch(/bg-blue-50/);
    expect(leggTilKnapp().disabled).toBe(false);
    fireEvent.click(leggTilKnapp());
    expect(onVelg).toHaveBeenCalledWith("k2");
  });

  it("dobbeltklikk eller Enter på en rad legger til direkte", () => {
    const { onVelg } = visDialog();
    fireEvent.doubleClick(document.querySelector('[data-prosjekt-id="k1"]') as HTMLElement);
    expect(onVelg).toHaveBeenLastCalledWith("k1");
    fireEvent.keyDown(document.querySelector('[data-prosjekt-id="i2"]') as HTMLElement, { key: "Enter" });
    expect(onVelg).toHaveBeenLastCalledWith("i2");
  });

  it("ingen ledige prosjekter: tom-tekst i lista", () => {
    const { innhold } = visDialog([]);
    expect(innhold.querySelector("[data-prosjekt-tom]")?.textContent).toBe("prosjektVelger.ingen");
    expect(radIder(innhold)).toHaveLength(0);
  });

  // Orkestrator 2026-11-29 (Kenneth: «Ikke rør prosjektkort registreringen. den er jo veldig bra
  // som den er»): «Registrer timer» i prosjektkort-modus beholder nedtrekket fra `96cf003d`.
  it("vakt: «Registrer timer» (forJobb, uten apenListe) har nedtrekket som før — ingen åpen liste", () => {
    const kilde = readFileSync(resolve(__dirname, "../../app/dashbord/timer/[id]/page.tsx"), "utf-8");
    const forJobb = kilde.slice(kilde.indexOf("aktivModal.forJobb && ("), kilde.indexOf("!aktivModal.forJobb && ("));
    expect(forJobb).toMatch(/<NyProsjektDialog/);
    expect(forJobb).not.toMatch(/apenListe/);
    const onVelg = vi.fn();
    render(<NyProsjektDialog tittel="timer.registrerTimer" ledigeProsjekter={LEDIGE} onVelg={onVelg} onLukk={() => {}} />);
    const dialog = document.querySelector("dialog") as HTMLDialogElement;
    expect(dialog.querySelector("[data-prosjekt-liste]")).toBeNull();
    expect(dialog.querySelector("[data-prosjekt-sok]")).toBeNull();
    expect(dialog.querySelector("[data-prosjekt-id]")).toBeNull();
    expect(dialog.className).not.toMatch(/h-\[70vh\]/);
    expect(dialog.className).toMatch(/max-w-2xl/);
    const felt = screen.getByText("prosjektVelger.velgProsjekt").closest("button") as HTMLButtonElement;
    expect(dialog.querySelector("[data-flytende-liste]")).toBeNull();
    fireEvent.click(felt);
    expect(dialog.querySelector("[data-flytende-liste]")).not.toBeNull();
    fireEvent.click(screen.getByText("Sitedoc Boligfelt B12"));
    const bunn = dialog.querySelector("[data-modal-bunn]") as HTMLElement;
    fireEvent.click(Array.from(bunn.querySelectorAll("button")).find((b) => b.textContent === "handling.leggTil") as HTMLButtonElement);
    expect(onVelg).toHaveBeenCalledWith("k1");
  });

  it("dagsseddelen sender kun prosjekter uten kort (ledigeProsjekter) til «+ Legg til prosjekt»", () => {
    const kilde = readFileSync(resolve(__dirname, "../../app/dashbord/timer/[id]/page.tsx"), "utf-8");
    expect(kilde).toMatch(/!aktivModal\.forJobb && \(\s*<NyProsjektDialog\s+ledigeProsjekter=\{ledigeProsjekter\}\s+apenListe\s/);
    expect(kilde).toMatch(/import \{ NyProsjektDialog \} from "@\/components\/timer\/NyProsjektDialog"/);
    expect(kilde).not.toMatch(/function NyProsjektDialog\(/);
  });
});

// RETUR 1 modalmal (Kontrollør): lista følger feltet når midtfeltet ruller eller vinduet endres.
// Negativkontroll N14 (`addEventListener("scroll", mal)` uten capture — et scroll-event på et
// indre element bobler ikke til window) og N20 (resize-lytteren fjernet) gjør testene røde.
describe("useFlytendeListe — måler på nytt ved rulling i midtfeltet og ved resize", () => {
  afterEach(cleanup);

  function oppsett() {
    let rekt = { top: 100, bottom: 130, left: 40, width: 200 };
    const anker = document.createElement("button");
    anker.getBoundingClientRect = () =>
      ({ ...rekt, right: rekt.left + rekt.width, height: rekt.bottom - rekt.top, x: rekt.left, y: rekt.top, toJSON: () => ({}) }) as DOMRect;
    const midtfelt = document.createElement("div");
    midtfelt.appendChild(anker);
    document.body.appendChild(midtfelt);
    const ref = { current: anker };
    const hook = renderHook(() => useFlytendeListe(ref, true, 300));
    return { hook, midtfelt, flytt: (r: typeof rekt) => (rekt = r) };
  }

  it("scroll på et indre element (midtfeltet, ikke window): ny posisjon", () => {
    const { hook, midtfelt, flytt } = oppsett();
    expect(hook.result.current).toMatchObject({ top: 134, left: 40 });
    flytt({ top: 50, bottom: 80, left: 40, width: 200 });
    act(() => {
      midtfelt.dispatchEvent(new Event("scroll", { bubbles: false }));
    });
    expect(hook.result.current).toMatchObject({ top: 84, left: 40 });
    midtfelt.remove();
  });

  it("resize: ny posisjon", () => {
    const { hook, midtfelt, flytt } = oppsett();
    flytt({ top: 100, bottom: 130, left: 300, width: 200 });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(hook.result.current).toMatchObject({ top: 134, left: 300 });
    midtfelt.remove();
  });

  it("lukket: ingen stil", () => {
    const ref = { current: document.createElement("div") };
    const hook = renderHook(() => useFlytendeListe(ref, false, 300));
    expect(hook.result.current).toBeUndefined();
  });
});

// RETUR 2 modalmal (Kenneth 2026-11-29 «ved smale vinduer vises ikke alltid nødvendig
// informasjon»): plass under = vinduets høyde − feltets bunn − `--sitedoc-bunn-dekket`
// (testpanelet dekker bunnen). Målt i runde 13: vindu 1778×640, innvendig høyde 514.
describe("VAKTTEST 2026-11-29 (Kenneth: Godkjent steg 6 i testpanelet, runde 13) — useFlytendeListe — bunnDekket (testpanelet) og siden med mest plass", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.style.removeProperty("--sitedoc-bunn-dekket");
  });
  const VINDU = { bredde: 1778, hoyde: 514 };
  const FELT = { top: 170, bottom: 200, left: 40, width: 200 };
  /** Listas øvre og nedre kant i vinduet. */
  function kanter(s: React.CSSProperties) {
    const h = s.maxHeight as number;
    if (s.top !== undefined) return { topp: s.top as number, bunn: (s.top as number) + h };
    const bunn = VINDU.hoyde - (s.bottom as number);
    return { topp: bunn - h, bunn };
  }

  it("bunnDekket 260 med lite plass under: åpner oppover og er helt synlig over panelet", () => {
    const s = beregnFlytendePlass(FELT, VINDU, 300, Infinity, 260);
    expect(s.top).toBeUndefined();
    expect(s.bottom).toBe(514 - 170 + 4);
    const k = kanter(s);
    expect(k.topp).toBeGreaterThanOrEqual(8);
    expect(k.bunn).toBeLessThanOrEqual(170);
    expect(k.bunn).toBeLessThanOrEqual(514 - 260);
  });

  it("plass under (172) mindre enn lista (300) og mer over (288): oppover, ikke kappet under", () => {
    const s = beregnFlytendePlass({ top: 300, bottom: 330, left: 40, width: 200 }, VINDU, 300);
    expect(s.top).toBeUndefined();
    expect(s.maxHeight).toBe(300 - 12);
  });

  it("uten bunnDekket: åpner nedover som før (plass nok under)", () => {
    const s = beregnFlytendePlass(FELT, VINDU, 300);
    expect(s.top).toBe(204);
    expect(s.maxHeight).toBe(300);
  });

  it("ingen av sidene har plass: siden med mest plass, høyden kappes så hele lista er synlig", () => {
    const opp = beregnFlytendePlass(FELT, VINDU, 400, Infinity, 260);
    expect(opp.maxHeight).toBe(170 - 12);
    expect(kanter(opp).topp).toBeGreaterThanOrEqual(8);
    const ned = beregnFlytendePlass({ top: 100, bottom: 130, left: 40, width: 200 }, VINDU, 400, Infinity, 100);
    expect(ned.top).toBe(134);
    expect(ned.maxHeight).toBe(514 - 100 - 130 - 12);
    expect(kanter(ned).bunn).toBeLessThanOrEqual(514 - 100);
  });

  function hookMedFelt(rekt: typeof FELT) {
    const anker = document.createElement("button");
    anker.getBoundingClientRect = () =>
      ({ ...rekt, right: rekt.left + rekt.width, height: rekt.bottom - rekt.top, x: rekt.left, y: rekt.top, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(anker);
    const ref = { current: anker };
    const hook = renderHook(() => useFlytendeListe(ref, true, 300));
    anker.remove();
    return hook.result.current;
  }

  it("hooken leser --sitedoc-bunn-dekket fra documentElement (260px → oppover)", () => {
    const hoyde = window.innerHeight;
    document.documentElement.style.setProperty("--sitedoc-bunn-dekket", "260px");
    const felt = { top: hoyde - 398, bottom: hoyde - 368, left: 40, width: 200 };
    const s = hookMedFelt(felt);
    expect(s).toEqual(beregnFlytendePlass(felt, { bredde: window.innerWidth, hoyde }, 300, Infinity, 260));
    expect(s?.top).toBeUndefined();
  });

  it("variabelen mangler: samme resultat som uten panel (bunnDekket 0)", () => {
    const hoyde = window.innerHeight;
    const felt = { top: hoyde - 398, bottom: hoyde - 368, left: 40, width: 200 };
    const s = hookMedFelt(felt);
    expect(s).toEqual(beregnFlytendePlass(felt, { bredde: window.innerWidth, hoyde }, 300));
    expect(s?.top).toBe(hoyde - 368 + 4);
  });
});
