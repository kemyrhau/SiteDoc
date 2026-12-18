"use client";

import { HelpCircle } from "lucide-react";
import { Tooltip } from "@sitedoc/ui";

/** ?-ikon med hjelpetekst: Tooltip (300 ms, tastatur, tap) i stedet for nativ `title=`, som ikke vises på touch. */
export function HjelpIkon({ tekst, etikett }: { tekst: string; etikett: string }) {
  return (
    <Tooltip tekst={tekst} side="top">
      {/* preventDefault: ikonet står inni en <label> (fravær hos prosjektleder); et trykk for å lese hjelpen skal ikke krysse av. */}
      <span role="img" aria-label={etikett} onClick={(e) => e.preventDefault()} className="inline-flex cursor-help rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sitedoc-primary">
        <HelpCircle className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
      </span>
    </Tooltip>
  );
}
