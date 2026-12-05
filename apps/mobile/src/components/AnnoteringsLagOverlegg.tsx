import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { parse, SvgAst } from "react-native-svg";
import { lagTilSvg, type AnnoteringsLag } from "@sitedoc/shared";
import { dekodTekstIAst } from "../lib/svgTekst";

/**
 * Annoteringslaget tegnet som SVG oppå et foto (én fil pr. annotert bilde, A4 i
 * `docs/claude/annotering-ett-bilde-plan.md`). Legges som søsken ETTER fotoet i en ramme med fast
 * størrelse; fyller rammen (`absoluteFill`) og tar aldri trykk. Kalleren avgjør laget med
 * `visningsBilde(v)` fra `@sitedoc/shared`: bare ny modell (url = original) får lag.
 *
 * `tilpasning` må være fotoets `resizeMode`: laget har fotoets sideforhold, så `slice` (cover) og
 * `meet` (contain) beskjærer og plasserer de to likt. `innrykk`: rammens kantlinje (et valgt
 * miniatyrbilde har 2 px kant, og fotoet tegnes innenfor den).
 *
 * `parse` + `SvgAst` i stedet for `SvgXml`: parseren i react-native-svg dekoder ikke XML-entiteter
 * i tekst, så `dekodTekstIAst` gjør det som middleware (`lib/svgTekst.ts`).
 */
export function AnnoteringsLagOverlegg({
  lag,
  tilpasning,
  innrykk = 0,
  hjorneRadius = 0,
}: {
  lag: AnnoteringsLag;
  tilpasning: "cover" | "contain";
  innrykk?: number;
  hjorneRadius?: number;
}) {
  const ast = useMemo(() => {
    try {
      return parse(lagTilSvg(lag), dekodTekstIAst);
    } catch {
      return null; // Et lag som ikke lar seg tegne skal aldri ta med seg fotoet.
    }
  }, [lag]);
  if (!ast) return null;
  return (
    <View
      pointerEvents="none"
      testID="annoteringslag"
      style={[StyleSheet.absoluteFill, { margin: innrykk, borderRadius: hjorneRadius, overflow: "hidden" }]}
    >
      <SvgAst
        ast={ast}
        override={{
          width: "100%",
          height: "100%",
          preserveAspectRatio: tilpasning === "cover" ? "xMidYMid slice" : "xMidYMid meet",
        }}
      />
    </View>
  );
}
