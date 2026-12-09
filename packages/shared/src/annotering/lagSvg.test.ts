import { describe, it, expect } from "vitest";
import { lagTilSvg, lagTilSvgDataUri } from "./lagSvg";
import type { AnnoteringsLag } from "./lag";

// Geometrien mot Fabric er pikseltestet i `tests/e2e/annotering/lag-svg-piksel.spec.ts` (11 ekte
// lag). Her: én form pr. test, tallene regnet for hånd etter Fabric 5, og sikkerheten.

const lag = (...objekter: Record<string, unknown>[]): AnnoteringsLag => ({ fabricVersion: "5.3.0", bredde: 400, hoyde: 300, objekter });
const RØD = "#ef4444";

describe("lagTilSvg — formene", () => {
  it("hode: viewBox = lagets flate, størrelse kan overstyres (sharp-composite)", () => {
    expect(lagTilSvg(lag())).toBe('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300" preserveAspectRatio="none"></svg>');
    expect(lagTilSvg(lag(), { bredde: 1600, hoyde: 1200 })).toContain('width="1600" height="1200" viewBox="0 0 400 300"');
  });

  it("firkant, origo venstre/topp: senter = left + (w + strek)/2", () => {
    const svg = lagTilSvg(lag({ type: "rect", left: 10, top: 20, width: 100, height: 50, strokeWidth: 4, stroke: RØD, fill: "transparent" }));
    expect(svg).toContain('<rect transform="translate(62 47)" x="-50" y="-25" width="100" height="50" fill="transparent" stroke="#ef4444" stroke-width="4"');
  });

  it("sirkel, origo senter: senter = left/top, radius beholdes", () => {
    const svg = lagTilSvg(lag({ type: "circle", left: 100, top: 80, radius: 30, originX: "center", originY: "center", stroke: RØD, strokeWidth: 3, fill: "" }));
    expect(svg).toContain('<circle transform="translate(100 80)" cx="0" cy="0" r="30" fill="none" stroke="#ef4444" stroke-width="3"');
  });

  it("strokeUniform: streken deles på skalaen, så den blir like tykk", () => {
    const svg = lagTilSvg(lag({ type: "circle", left: 0, top: 0, radius: 10, scaleX: 2, scaleY: 2, strokeUniform: true, stroke: RØD, strokeWidth: 4 }));
    expect(svg).toContain("scale(2 2)");
    expect(svg).toContain('stroke-width="2"');
    // dim = w·skala + strek = 20·2 + 4 → senter 22
    expect(svg).toContain("translate(22 22)");
  });

  it("rotasjon om ankeret (origo venstre/topp): senteret roteres rundt left/top, som i Fabric", () => {
    const svg = lagTilSvg(lag({ type: "rect", left: 0, top: 0, width: 10, height: 20, angle: 90, strokeWidth: 0 }));
    expect(svg).toContain('transform="translate(-10 5) rotate(90)"');
  });

  it("linje: punktene fra x1..y2 om senteret, retningen bevares", () => {
    const svg = lagTilSvg(lag({ type: "line", x1: 0, y1: 40, x2: 60, y2: 0, left: 0, top: 0, width: 60, height: 40, strokeWidth: 0, stroke: RØD }));
    expect(svg).toContain('<line transform="translate(30 20)" x1="-30" y1="20" x2="30" y2="-20" fill="none" stroke="#ef4444"');
  });

  it("trekant: spiss øverst", () => {
    const svg = lagTilSvg(lag({ type: "triangle", left: 0, top: 0, width: 20, height: 10, strokeWidth: 0, fill: RØD }));
    expect(svg).toContain('points="-10,5 0,-5 10,5" fill="#ef4444"');
  });

  it("gruppe (pil): barn tegnes relativt til gruppens senter, med rotasjon", () => {
    const svg = lagTilSvg(
      lag({
        type: "group", left: 50, top: 50, width: 100, height: 20, angle: 90, originX: "center", originY: "center", strokeWidth: 0,
        objects: [{ type: "triangle", left: 40, top: -10, width: 20, height: 20, strokeWidth: 0, fill: RØD }],
      }),
    );
    expect(svg).toMatch(/^.*<g transform="translate\(50 50\) rotate\(90\)"><polygon transform="translate\(50 0\)"/);
  });

  it("frihånd: stien flyttes til omslutningsboksens senter", () => {
    const svg = lagTilSvg(lag({ type: "path", left: 0, top: 0, width: 100, height: 50, strokeWidth: 0, stroke: RØD, fill: null, path: [["M", 0, 0], ["Q", 50, 0, 100, 50], ["L", 100, 50]] }));
    expect(svg).toContain('d="M-50 -25Q0 -25 50 25L50 25"');
  });

  it("tekstboks: lagrede linjer, hvit kant under rødt fyll (uten paint-order)", () => {
    const svg = lagTilSvg(
      lag({ type: "textbox", left: 0, top: 0, width: 200, height: 50, text: "a b", textLines: ["a", "b"], fontSize: 20, lineHeight: 1.16, fontFamily: "Arial", fontWeight: "bold", fill: RØD, stroke: "#ffffff", strokeWidth: 3, paintFirst: "stroke" }),
    );
    const kant = svg.indexOf('stroke="#ffffff"');
    const fyll = svg.indexOf('fill="#ef4444"');
    expect(kant).toBeGreaterThan(0);
    expect(fyll).toBeGreaterThan(kant);
    expect((svg.match(/<tspan/g) ?? []).length).toBe(4); // 2 linjer × (kant + fyll)
    expect(svg).toContain('font-weight="bold"');
  });

  it("eldre i-text uten textLines: deles på linjeskift", () => {
    const svg = lagTilSvg(lag({ type: "i-text", left: 0, top: 0, width: 100, height: 40, text: "én\nto", fontSize: 16, fill: RØD, strokeWidth: 0 }));
    expect(svg).toContain(">én</tspan>");
    expect(svg).toContain(">to</tspan>");
  });

  it("gammel tekstboks uten textLines: brytes på anslått bredde", () => {
    const svg = lagTilSvg(lag({ type: "textbox", left: 0, top: 0, width: 60, height: 40, text: "aaaa bbbb cccc", fontSize: 20, fill: RØD, strokeWidth: 0 }));
    expect((svg.match(/<tspan/g) ?? []).length).toBe(3);
  });

  it("ukjent type og usynlig objekt hoppes over", () => {
    expect(lagTilSvg(lag({ type: "image", src: "x" }, { type: "rect", visible: false, width: 1, height: 1 }))).not.toMatch(/<(image|rect)/);
  });

  it("negativkontroll: flyttet objekt gir annen SVG", () => {
    const a = lagTilSvg(lag({ type: "rect", left: 0, top: 0, width: 10, height: 10, strokeWidth: 0 }));
    const b = lagTilSvg(lag({ type: "rect", left: 5, top: 0, width: 10, height: 10, strokeWidth: 0 }));
    expect(a).not.toBe(b);
  });
});

describe("lagTilSvg — sikkerhet (SVG fra klienten kjøres aldri)", () => {
  it("tekst XML-escapes", () => {
    const svg = lagTilSvg(lag({ type: "textbox", left: 0, top: 0, width: 100, height: 30, text: '<script>alert("x")</script>&', fill: RØD, strokeWidth: 0 }));
    expect(svg).not.toContain("<script");
    expect(svg).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;");
  });

  it("farger utenfor hvitelisten blir none", () => {
    const svg = lagTilSvg(lag({ type: "rect", left: 0, top: 0, width: 1, height: 1, fill: 'red" onload="alert(1)', stroke: "url(javascript:alert(1))", strokeWidth: 1 }));
    expect(svg).not.toContain("onload");
    expect(svg).not.toContain("javascript");
    expect(svg).toContain('fill="none"');
  });

  it("ugyldige tall blir 0, ugyldig sti og font forkastes", () => {
    const svg = lagTilSvg(
      lag(
        { type: "rect", left: "1e999); x(", top: Number.NaN, width: 10, height: 10, strokeWidth: 0 },
        { type: "path", path: [["M", 0, 0], ["L", "1\" onload=\"x", 2]], strokeWidth: 0 },
        { type: "path", path: [["m", 0, 0]], strokeWidth: 0 },
        { type: "textbox", left: 0, top: 0, width: 10, height: 10, text: "t", fontFamily: 'A"><script>', strokeWidth: 0 },
      ),
    );
    expect(svg).toContain('<rect transform="translate(5 5)"');
    expect(svg).not.toContain("<path");
    expect(svg).not.toContain("<script");
    expect(svg).toContain('font-family="Arial"');
  });

  it("data-URI kan brukes i <img>", () => {
    expect(lagTilSvgDataUri(lag())).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  });
});
