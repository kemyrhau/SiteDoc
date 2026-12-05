"use client";

import { forwardRef, useMemo, type CSSProperties } from "react";
import { lagTilSvgDataUri, type AnnoteringsLag } from "@sitedoc/shared";
import { SignertBilde, type SignertBildeProps } from "@/components/SignertBilde";

/**
 * Et bilde med annoteringslaget tegnet oppå som SVG (én fil pr. annotert bilde, A2 i
 * `docs/claude/annotering-ett-bilde-plan.md`). Kalleren avgjør laget med `visningsBilde(v)` fra
 * `@sitedoc/shared`: bare ny modell (url = original) får lag. Uten lag rendres `SignertBilde`
 * uendret (samme DOM som før).
 *
 * Med lag legges SVG-en som et `<img>` (skript i SVG kjøres aldri i `<img>`) over fotoet, i en ramme
 * med samme størrelse. Overlegget bruker samme `object-fit` som fotoet (`object-cover` i
 * klassene → cover, ellers contain). Laget har fotoets sideforhold, så cover/contain beskjærer
 * og plasserer de to likt.
 */
export type AnnotertBildeProps = SignertBildeProps & {
  lag?: AnnoteringsLag;
  /** Rammens klasser når laget vises — rammen tar fotoets plass (f.eks. `block h-full w-full`). */
  rammeKlasse?: string;
  rammeStil?: CSSProperties;
};

export const AnnotertBilde = forwardRef<HTMLImageElement, AnnotertBildeProps>(function AnnotertBilde(
  { lag, rammeKlasse = "inline-block", rammeStil, className, ...rest },
  ref,
) {
  const overlegg = useMemo(() => (lag ? lagTilSvgDataUri(lag) : null), [lag]);
  if (!overlegg || !rest.url) return <SignertBilde ref={ref} className={className} {...rest} />;
  const tilpasning = /(^|\s)object-cover(\s|$)/.test(className ?? "") ? "cover" : "contain";
  return (
    <span data-annotert className={`relative ${rammeKlasse}`} style={rammeStil}>
      {/* `block`: et inline-bilde får en grunnlinje-luke under seg, og rammen ble høyere enn fotoet. */}
      <SignertBilde ref={ref} className={`block ${className ?? ""}`} {...rest} />
      <img
        src={overlegg}
        alt=""
        aria-hidden
        draggable={false}
        data-annoteringslag
        className="pointer-events-none absolute inset-0 h-full w-full select-none"
        style={{ objectFit: tilpasning }}
      />
    </span>
  );
});
