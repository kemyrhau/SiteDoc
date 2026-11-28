// @vitest-environment jsdom
/**
 * Runde 9 (Kenneth 2026-11-28): nedtrekk med flere enn 5 valg har søk (`SokbarNedtrekk`).
 * Lukket ser den ut som nedtrekket; høyst 5 valg er vanlig `<select>`.
 * Pluss kildetekst-vakter for «Lagre over testpanelet» — layout kan ikke måles i jsdom (målt i Chromium).
 *
 * Negativkontroll mot develop `c37a2790`: komponenten fantes ikke, `ProsjektRadVelger` søkte først
 * over 7, «Rediger timer-rad» hadde ingen fast knapperad og `RedigerRadModal` hadde `overflow-hidden`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SOK_TERSKEL, SokbarNedtrekk } from "./SokbarNedtrekk";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "nb" } }),
}));

afterEach(cleanup);

const ARTER = ["Timelønn", "Overtid 50 %", "Overtid 100 %", "Reisetid", "Kjøring", "Helligdag"];

function vis(antall: number, value = "", onChange = vi.fn(), onBlur = vi.fn()) {
  render(
    <SokbarNedtrekk aria-label="Lønnsart" value={value} onChange={onChange} onBlur={onBlur} className="w-full rounded border px-3 py-2 text-sm">
      <option value="">— Velg —</option>
      {ARTER.slice(0, antall).map((a, i) => (
        <option key={a} value={`l${i}`}>
          {a}
        </option>
      ))}
    </SokbarNedtrekk>,
  );
  return { onChange, onBlur };
}

/**
 * Runde 10 (Kenneth 2026-11-28: «jeg må velge lønnsart og klikke i kanten for at lagre skal vises
 * igjen»): åpen liste lå over Lagre (målt i Chromium, høyde 800 + testpanel). Lista åpnes mot
 * plassen og begrenses til den, regnet innenfor dialogen minus `data-fast-bunn`/`data-fast-topp`.
 * jsdom har ingen layout — rektanglene settes her. Negativkontroll: develop `d2856748` → rød.
 */
describe("Runde 10 — lista dekker aldri Lagre", () => {
  type Rekt = { top: number; bottom: number };
  function medRekt(knapp: Rekt, fastBunn: Rekt | null, fastTopp: Rekt | null = null) {
    const ekte = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const r = (x: Rekt) =>
        ({ ...x, left: 0, right: 400, width: 400, height: x.bottom - x.top, x: 0, y: x.top, toJSON: () => x }) as DOMRect;
      if (this.getAttribute("role") === "combobox") return r(knapp);
      if (this.tagName === "DIALOG") return r({ top: 20, bottom: 540 });
      if (this.hasAttribute("data-fast-bunn") && fastBunn) return r(fastBunn);
      if (this.hasAttribute("data-fast-topp") && fastTopp) return r(fastTopp);
      return ekte.call(this);
    });
    render(
      <dialog open>
        {fastTopp && <div data-fast-topp="">Lagre</div>}
        <SokbarNedtrekk aria-label="Lønnsart" value="" onChange={vi.fn()}>
          {ARTER.map((a, i) => (
            <option key={a} value={`l${i}`}>
              {a}
            </option>
          ))}
        </SokbarNedtrekk>
        {fastBunn && <div data-fast-bunn="">Lagre</div>}
      </dialog>,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Lønnsart" }));
    const liste = screen.getByRole("listbox", { hidden: true });
    return { boks: liste.parentElement!, liste };
  }
  afterEach(() => vi.restoreAllMocks());

  it("lite plass over Lagre-raden i bunn: åpnes oppover, høyden begrenses til plassen over", () => {
    const { boks, liste } = medRekt({ top: 400, bottom: 436 }, { top: 480, bottom: 540 });
    expect(boks.getAttribute("data-retning")).toBe("opp");
    expect(boks.className).toContain("bottom-full");
    // over = 400 − 20 (dialogtopp) − 8 = 372; minus søkefeltet 52 = 320.
    expect(liste.style.maxHeight).toBe("320px");
  });

  it("plass nok under: nedover som før, ingen høydegrense", () => {
    const { boks, liste } = medRekt({ top: 60, bottom: 96 }, { top: 480, bottom: 540 });
    expect(boks.getAttribute("data-retning")).toBe("ned");
    expect(liste.style.maxHeight).toBe("");
  });

  it("fast topp-rad (RedigerRadModal) og lite plass: mot største plass, begrenset til den", () => {
    const { boks, liste } = medRekt({ top: 120, bottom: 156 }, { top: 380, bottom: 440 }, { top: 20, bottom: 90 });
    // under = 380 − 156 − 8 = 216; over = 120 − 90 − 8 = 22 → ned, 216 − 52 = 164.
    expect(boks.getAttribute("data-retning")).toBe("ned");
    expect(liste.style.maxHeight).toBe("164px");
  });

  // RETUR 1 (Kontrollør VILKÅR 1): knapperaden ligger OVER dialogkanten — bare `data-fast-bunn`
  // avgjør. Uten den: under = 540 − 236 − 8 = 296 > over 172 → ned over Lagre.
  it("knapperaden i bunn avgjør alene: lista åpnes oppover, ikke over Lagre", () => {
    const { boks, liste } = medRekt({ top: 200, bottom: 236 }, { top: 400, bottom: 540 });
    // under = 400 − 236 − 8 = 156; over = 200 − 20 − 8 = 172 → opp, 172 − 52 = 120.
    expect(boks.getAttribute("data-retning")).toBe("opp");
    expect(liste.style.maxHeight).toBe("120px");
  });

  // RETUR 1 (Kontrollør VILKÅR 2): bare den faste headeren (Lagre i «Rediger arbeid») avgjør.
  // Uten den: over = 300 − 20 − 8 = 272 > under 196 → opp over headeren.
  it("fast header øverst avgjør alene: lista åpnes nedover, ikke over headeren", () => {
    const { boks, liste } = medRekt({ top: 300, bottom: 336 }, null, { top: 20, bottom: 200 });
    // under = 540 − 336 − 8 = 196; over = 300 − 200 − 8 = 92 → ned, 196 − 52 = 144.
    expect(boks.getAttribute("data-retning")).toBe("ned");
    expect(liste.style.maxHeight).toBe("144px");
  });

  // RETUR 1 (Kontrollør-funn T5): uten fast innhold avgjør dialogens bunn, ikke viewporten (768).
  it("uten fast innhold: dialogens bunn avgjør", () => {
    const { boks, liste } = medRekt({ top: 400, bottom: 436 }, null);
    // under = 540 − 436 − 8 = 96; over = 400 − 20 − 8 = 372 → opp, 320.
    expect(boks.getAttribute("data-retning")).toBe("opp");
    expect(liste.style.maxHeight).toBe("320px");
  });

  it("knapperadene er merket som fast innhold", () => {
    const les = (sti: string) => readFileSync(resolve(__dirname, sti), "utf8");
    expect(les("../../app/dashbord/timer/[id]/page.tsx")).toMatch(/data-testid="timerrad-knapper"[^>]*data-fast-bunn=""/);
    expect(les("../attestering/RedigerRadModal.tsx")).toMatch(/data-fast-topp="" className="sticky top-0/);
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 1–5 i testpanelet, runde 9) — SokbarNedtrekk", () => {
  it("terskelen er 5", () => {
    expect(SOK_TERSKEL).toBe(5);
  });

  it("høyst 5 valg: vanlig <select>, tomt «velg»-valg teller ikke", () => {
    const { onChange } = vis(5, "l0");
    const s = screen.getByRole("combobox", { name: "Lønnsart" });
    expect(s.tagName).toBe("SELECT");
    fireEvent.change(s, { target: { value: "l2" } });
    expect(onChange).toHaveBeenCalledWith({ target: { value: "l2" } });
  });

  it("6 valg: lukket viser valgt tekst; åpnet har søk som filtrerer", () => {
    const { onChange } = vis(6, "l0");
    const knapp = screen.getByRole("combobox", { name: "Lønnsart" });
    expect(knapp.tagName).toBe("BUTTON");
    expect(knapp.textContent).toBe("Timelønn");
    expect(knapp.className).toContain("w-full rounded border px-3 py-2 text-sm");
    fireEvent.click(knapp);
    fireEvent.change(screen.getByRole("textbox", { name: "handling.sok" }), { target: { value: "over" } });
    const valg = screen.getAllByRole("option").map((o) => o.textContent);
    // Det valgte står alltid i lista, også når det ikke treffer søket.
    expect(valg).toEqual(["Timelønn", "Overtid 50 %", "Overtid 100 %"]);
    fireEvent.click(screen.getByRole("option", { name: "Overtid 100 %" }));
    expect(onChange).toHaveBeenCalledWith({ target: { value: "l2" } });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("tastatur: pil ned og Enter velger, Esc lukker uten valg", () => {
    const { onChange } = vis(6, "l0");
    fireEvent.click(screen.getByRole("combobox", { name: "Lønnsart" }));
    const sok = screen.getByRole("textbox", { name: "handling.sok" });
    fireEvent.change(sok, { target: { value: "reise" } });
    fireEvent.keyDown(sok, { key: "ArrowDown" });
    fireEvent.keyDown(sok, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith({ target: { value: "l3" } });

    fireEvent.click(screen.getByRole("combobox", { name: "Lønnsart" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "handling.sok" }), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("ingen treff: tekst i lista; deaktivert valg kan ikke velges", () => {
    const onChange = vi.fn();
    render(
      <SokbarNedtrekk aria-label="Prosjekt" value="" onChange={onChange}>
        {["A", "B", "C", "D", "E"].map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
        <option value="F" disabled>
          F lukket
        </option>
      </SokbarNedtrekk>,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Prosjekt" }));
    fireEvent.click(screen.getByRole("option", { name: "F lukket" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "handling.sok" }), { target: { value: "zzz" } });
    expect(screen.getByText("sokbarNedtrekk.ingenTreff")).toBeTruthy();
  });
});

describe("VAKTTEST 2026-11-28 (Kenneth: Godkjent steg 1–5 i testpanelet, runde 9) — Runde 9 — vakter i kildeteksten", () => {
  const les = (sti: string) => readFileSync(resolve(__dirname, sti), "utf8");

  it("ProsjektRadVelger søker over samme terskel", () => {
    expect(les("./ProsjektRadVelger.tsx")).toMatch(/prosjekter\.length > SOK_TERSKEL &&/);
  });

  it("«Rediger timer-rad»: knapperaden står fast nederst i vinduet", () => {
    expect(les("../../app/dashbord/timer/[id]/page.tsx")).toMatch(
      /data-testid="timerrad-knapper" className="sticky bottom-0[^"]*bg-white/,
    );
  });

  it("RedigerRadModal: dialogen ruller selv — ingen overflow-hidden eller indre høydetak", () => {
    const kilde = les("../attestering/RedigerRadModal.tsx");
    expect(kilde).toMatch(/className="max-h-\[90vh\] max-w-4xl"\n/);
    expect(kilde).not.toMatch(/max-h-\[calc\(90vh-7rem\)\]/);
    expect(kilde).toMatch(/sticky top-0 z-10[^"]*bg-white/);
  });
});
