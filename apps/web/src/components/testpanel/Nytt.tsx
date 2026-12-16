"use client";
/* eslint-disable i18next/no-literal-string -- utviklerverktøy som aldri bygges inn i prod (ordre 2026-11-27 pkt 5) */

import { useEffect, useState } from "react";
import { OverPanel } from "./Markering";
import type { Endring } from "./schema";

/**
 * «Nytt»-markering (ordre 2026-12-16, Kenneth: «det jeg savner er at testen klarer å fremheve endringene i nå,
 * det som er annerledes enn i før»). Når et gjennomgang-punkt er aktivt og siden i fanen er punktets side,
 * tegnes en fiolett ramme med lappen «Nytt: <etikett>» rundt hvert treff av punktets `endringer[]`. Som
 * klikk-markeringen (Markering.tsx) er rammen et eget overlegg (`position: fixed`, `pointer-events: none`) —
 * siden under test endres ikke, verken stil eller klikk — og posisjonen oppdateres hvert 250 ms, så rammene
 * følger scroll og resize. Treffer en endring ingenting, står «Nytt: <etikett> — ikke funnet på siden» i
 * panelet; den skjules aldri stille.
 */

const OPPDATER_MS = 250;
/** Fiolett: skiller seg fra klikk-markeringen (amber) og resultatfargene (blå/rød/grønn). */
export const NYTT_FARGE = "#7c3aed";
/** Øvre grense pr. endring, så en vid selektor ikke tegner hele siden. */
const MAKS_TREFF = 50;

function synligTekst(el: Element): string {
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
}

const utenfor = (el: Element) => !el.closest('[data-testid="testpanel"], [hidden], [aria-hidden="true"]');

/**
 * Alle treff for en endring. Selektor: alle elementer som passer. Tekst: de innerste elementene med nøyaktig
 * den synlige teksten (eller `aria-label`) — ikke bare knapper og lenker som klikk-markeringen, siden det nye
 * kan være en kolonneoverskrift eller en celle.
 */
export function finnEndring(e: Endring, rot: ParentNode = document): Element[] {
  let liste: Element[];
  if ("selektor" in e) {
    try {
      liste = Array.from(rot.querySelectorAll(e.selektor));
    } catch {
      return []; // ugyldig selektor
    }
  } else {
    const mål = e.tekst.replace(/\s+/g, " ").trim();
    liste = Array.from(rot.querySelectorAll("body *")).filter((el) => {
      if (el.getAttribute("aria-label")?.trim() === mål) return true;
      if (synligTekst(el) !== mål) return false;
      return !Array.from(el.children).some((b) => synligTekst(b) === mål);
    });
  }
  return liste.filter(utenfor).slice(0, MAKS_TREFF);
}

interface Rekt {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface Treff {
  etikett: string;
  rekter: Rekt[];
}

/**
 * Står fanen på punktets side? Samme `pathname`, og hver parameter som står i adressen nå har samme verdi i
 * punktets `url`. En parameter siden har fjernet etter lasting (rapportsiden fjerner `?oppsett=`), teller ikke.
 * En parameter som ikke er i `url`, eller har en annen verdi, er en annen side. Ankeret (#) teller ikke.
 * (POST 2026-12-16 (3): eksakt sammenligning tegnet aldri rammer på rapportsiden.)
 */
export function påPunktetsSide(sti: string, nå: Location = window.location): boolean {
  const mål = new URL(sti, nå.origin);
  if (mål.pathname !== nå.pathname) return false;
  const nåParametre = new URLSearchParams(nå.search);
  for (const navn of new Set(nåParametre.keys())) {
    const a = nåParametre.getAll(navn);
    const b = mål.searchParams.getAll(navn);
    if (a.length !== b.length || a.some((v, i) => v !== b[i])) return false;
  }
  return true;
}

/**
 * Rammene (fixed overlegg) og, i panelet, linjene for endringer uten treff. `sti` = punktets side (null =
 * punktet har ingen side; da gjelder siden som står). Mens fanen står på en annen side, tegnes ingen rammer,
 * og panelet sier at rammene vises på punktets side.
 */
export function NyttMarkering({ endringer, sti }: { endringer: Endring[]; sti: string | null }) {
  const nøkkel = JSON.stringify(endringer);
  const [påSiden, setPåSiden] = useState(true);
  const [treff, setTreff] = useState<Treff[]>([]);

  useEffect(() => {
    if (endringer.length === 0) {
      setTreff([]);
      return;
    }
    const oppdater = () => {
      const på = !sti || påPunktetsSide(sti);
      setPåSiden(på);
      setTreff(
        på
          ? endringer.map((e) => ({
              etikett: e.etikett,
              rekter: finnEndring(e)
                .map((el) => el.getBoundingClientRect())
                .filter((r) => r.width > 0 || r.height > 0)
                .map((r) => ({ top: r.top, left: r.left, width: r.width, height: r.height })),
            }))
          : [],
      );
    };
    oppdater();
    const id = window.setInterval(oppdater, OPPDATER_MS);
    return () => window.clearInterval(id);
    // nøkkel dekker innholdet i endringer; arrayen selv er ny for hver polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nøkkel, sti]);

  if (endringer.length === 0) return null;
  const luft = 4;
  const mangler = treff.filter((t) => t.rekter.length === 0);
  return (
    <>
      {!påSiden && (
        <div data-testid="testpanel-gj-nytt-venter" className="text-sm italic text-gray-600">
          «Nytt»-rammene vises når punktets side er åpen.
        </div>
      )}
      {mangler.map((t, i) => (
        <div
          key={`${i}-${t.etikett}`}
          data-testid="testpanel-gj-nytt-mangler"
          className="break-words text-sm font-semibold text-red-600"
        >
          Nytt: {t.etikett} — ikke funnet på siden
        </div>
      ))}
      <OverPanel>
      {treff.flatMap((t, ti) =>
        t.rekter.map((r, ri) => (
          <div
            key={`${ti}-${ri}`}
            data-testid="testpanel-nytt-ramme"
            data-etikett={t.etikett}
            aria-hidden="true"
            style={{
              position: "absolute", // i OverPanel: et fixed-element klippes ikke av overflow (RETUR 2)
              top: r.top - luft,
              left: r.left - luft,
              width: r.width + luft * 2,
              height: r.height + luft * 2,
              border: `3px solid ${NYTT_FARGE}`,
              borderRadius: 6,
              pointerEvents: "none",
              zIndex: 9997,
            }}
          >
            {ri === 0 && (
              <span
                data-testid="testpanel-nytt-lapp"
                style={{
                  position: "absolute",
                  bottom: "100%",
                  left: -3,
                  marginBottom: 2,
                  background: NYTT_FARGE,
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  lineHeight: "16px",
                  padding: "1px 6px",
                  borderRadius: 4,
                  whiteSpace: "nowrap",
                }}
              >
                Nytt: {t.etikett}
              </span>
            )}
          </div>
        )),
      )}
      </OverPanel>
    </>
  );
}
