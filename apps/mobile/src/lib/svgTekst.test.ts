import { describe, it, expect } from "vitest";
import { lagTilSvg, type AnnoteringsLag } from "@sitedoc/shared";
import { dekodTekstIAst, dekodXmlEntiteter } from "./svgTekst";

// Målt i simulator 2026-12-05: react-native-svg viste «Ja -&gt; det ser bra ut». Web og PDF dekoder.

describe("dekodXmlEntiteter", () => {
  it("dekoder entitetene escapeXml lager", () => {
    expect(dekodXmlEntiteter("Ja -&gt; det &lt;ok&gt; &amp; &quot;fint&quot; &#39;x&#39;")).toBe(
      "Ja -> det <ok> & \"fint\" 'x'",
    );
  });

  it("ett pass: escapet tekst som ser ut som en entitet blir stående som den ble skrevet", () => {
    expect(dekodXmlEntiteter("&amp;lt;")).toBe("&lt;");
    expect(dekodXmlEntiteter("&amp;amp;")).toBe("&amp;");
  });

  it("rundtur: teksten i laget kommer ut likt etter lagTilSvg + dekoding", () => {
    const tekst = "Ja -> det <ok> & \"fint\" 'x' &lt;";
    const lag = {
      fabricVersion: "5.3.0",
      bredde: 400,
      hoyde: 300,
      objekter: [{ type: "i-text", left: 10, top: 10, text: tekst, fontSize: 20, fill: "rgb(255,0,0)" }],
    } as unknown as AnnoteringsLag;
    const tspan = lagTilSvg(lag).match(/<tspan[^>]*>([^<]*)<\/tspan>/);
    expect(tspan).not.toBeNull();
    expect(dekodXmlEntiteter(tspan![1]!)).toBe(tekst);
  });
});

describe("dekodTekstIAst", () => {
  it("dekoder tekstbarn på alle nivåer og lar elementer stå", () => {
    const rot = {
      children: ["a &amp; b", { tag: "text", children: [{ tag: "tspan", children: ["-&gt;"] }] }],
    };
    const ut = dekodTekstIAst(rot);
    expect(ut.children[0]).toBe("a & b");
    expect((ut.children[1] as { children: { children: string[] }[] }).children[0]!.children[0]).toBe("->");
  });
});
