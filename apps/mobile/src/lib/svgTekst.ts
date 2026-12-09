// XML-entiteter i tekst for react-native-svg (A4, 2026-12-05).
//
// `lagTilSvg` (`@sitedoc/shared`) XML-escaper teksten i annoteringslaget (& < > " '). Nettleseren og
// sharp dekoder det, men parseren i react-native-svg (`parse`) gjør ikke: telefonen viste
// «Ja -&gt; det ser bra ut» der web og PDF viste «Ja -> det ser bra ut» (målt i simulator). Laget
// dekodes derfor i parserens middleware, før tekstnodene blir React-barn.

const ENTITET: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

/** Dekoder nøyaktig entitetene `escapeXml` i `lagSvg.ts` lager — i ett pass, så `&amp;lt;` blir `&lt;`. */
export function dekodXmlEntiteter(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|#39);/g, (_, navn: string) => ENTITET[navn]!);
}

interface Node {
  children: unknown[];
}

/** Middleware til `parse` fra react-native-svg: dekoder alle tekstbarn, rekursivt. Muterer og returnerer roten. */
export function dekodTekstIAst<T extends Node>(rot: T): T {
  const gaa = (n: Node) => {
    n.children = n.children.map((barn) => {
      if (typeof barn === "string") return dekodXmlEntiteter(barn);
      if (barn && typeof barn === "object" && Array.isArray((barn as Node).children)) gaa(barn as Node);
      return barn;
    });
  };
  gaa(rot);
  return rot;
}
