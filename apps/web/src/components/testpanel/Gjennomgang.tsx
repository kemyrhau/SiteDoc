"use client";
/* eslint-disable i18next/no-literal-string -- utviklerverktøy som aldri bygges inn i prod; faste norske strenger etter ordre 2026-11-27 pkt 5 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { NyttMarkering } from "./Nytt";
import {
  forSti,
  gjennomgangSti,
  punktNavn,
  type GjennomgangPunkt,
  type ResultatLinje,
  type Steg,
} from "./schema";

/**
 * Gjennomgang (Kenneth 2026-12-13: «Er det en mulighet at agenten kjører gjennom testen selv. Og linker til
 * testsider kan åpnes av meg for kontroll etter testen. Jeg leser et resyme av testen, hver fortsett har en
 * link. Vis sort, blå og rød tekst slik testen i dag gjør. Det hadde vært fint å bare klikke gjennom etterpå å
 * verifisere mine eventuelle kommentarer, og da legge inn kommentar på rett side slik testen gjør i dag?»).
 * Resymé av alle steg og punkter, og punktvisningen der siden følger punktet. Tilstand og lagring eies av
 * Testpanel; her er bare visningen. Se docs/claude/lokal-dev.md § 7.
 */

export const ÅPNE_SIDEN = "Åpne siden ↗";
export const ÅPNE_FØR = "Åpne før ↗";

/** Plassen til et punkt i runden: steg-nr og indeks i stegets `gjennomgang[]`; `i: -1` = steg uten punkter. */
export type Markør = { nr: number; i: number };

function origin(): string {
  return typeof window === "undefined" ? "" : window.location.origin;
}

/** Liten seksjonsoverskrift i punktet («Hva agenten gjorde», «Forventet → Fikk»). */
function Del({ tittel }: { tittel: string }) {
  return <div className="mt-1 text-xs font-semibold uppercase text-gray-500">{tittel}</div>;
}

/**
 * Forventet/Fikk som tabell (ordre 2026-12-16, Kenneth: «jeg klarer ikke å lese lett forventet resultat»). Brukes
 * når minst én linje har ny form `{ forventet, fikk, ok }`. Vanlig, mørk tekst; ✗-rader røde. En linje i gammel
 * form i samme punkt fyller Forventet og Fikk som én celle, så rekkefølgen står.
 */
function ResultatTabell({ linjer, str }: { linjer: ResultatLinje[]; str: string }) {
  return (
    <table data-testid="testpanel-gj-tabell" className={`mt-0.5 w-full border-collapse text-left ${str}`}>
      <thead>
        <tr className="text-xs font-semibold uppercase text-gray-500">
          <th className="border-b border-gray-300 py-0.5 pr-3 font-semibold">Forventet</th>
          <th className="border-b border-gray-300 py-0.5 pr-3 font-semibold">Fikk</th>
          <th className="w-10 border-b border-gray-300 py-0.5 text-center font-semibold">✓/✗</th>
        </tr>
      </thead>
      <tbody>
        {linjer.map((l, i) => (
          <tr
            key={i}
            data-testid="testpanel-gj-tabell-rad"
            className={l.ok ? "text-gray-900" : "bg-red-50 font-semibold text-red-700"}
          >
            {"forventet" in l ? (
              <>
                <td className="break-words border-b border-gray-200 py-0.5 pr-3 align-top">{l.forventet}</td>
                <td className="break-words border-b border-gray-200 py-0.5 pr-3 align-top">{l.fikk}</td>
              </>
            ) : (
              <td colSpan={2} className="break-words border-b border-gray-200 py-0.5 pr-3 align-top">
                {l.tekst}
              </td>
            )}
            <td
              className={`border-b border-gray-200 py-0.5 text-center align-top font-semibold ${
                l.ok ? "text-green-600" : "text-red-600"
              }`}
              aria-label={l.ok ? "ok" : "avvik"}
            >
              {l.ok ? "✓" : "✗"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Ett punkt, likt i resymé og punktvisning (ordre 2026-12-13, Kenneth: «jeg ønsker testinformasjonen sammen
 * med lenken, slik at jeg kan lese hva agenten gjør og sjekke siden at den er visuelt bra»). Rekkefølge:
 * hensikt (sort) · «Før: … → Nå: …» (Kenneth 2026-12-13) · «Hva agenten gjorde» (nummerert) ·
 * «Forventet → Fikk» (ok blått med grønn ✓, avvik rødt med ✗, som «Sjekk nå») · testdata · «Åpne siden»
 * nederst, med «Åpne før ↗» (før-versjonen, ny fane) ved siden av når `forNaa.forUrl` finnes. «Åpne siden» er
 * grå mens agenten kjører i fanen, som «Åpne stegets startside». `stor` = punktvisningen
 * (samme størrelse som «Sjekk nå»), ellers resymé.
 */
function PunktInnhold({
  p,
  stor,
  agentKjører,
}: {
  p: GjennomgangPunkt;
  stor: boolean;
  agentKjører: boolean;
}) {
  const str = stor ? "text-base" : "text-sm";
  const gjort = (p.gjort ?? []).map((g) => g.trim()).filter((g) => g.length > 0);
  const sti = gjennomgangSti(p.url, origin());
  const før = forSti(p.forNaa?.forUrl, typeof window === "undefined" ? "" : window.location.hostname);
  return (
    <>
      <div
        data-testid="testpanel-gj-hensikt"
        className={`break-words font-semibold text-gray-900 ${str}`}
      >
        {p.hensikt}
      </div>
      {p.forNaa && (
        <div data-testid="testpanel-gj-for-naa" className={`break-words text-gray-800 ${str}`}>
          <span className="font-semibold">Før:</span> {p.forNaa.for} →{" "}
          <span className="font-semibold">Nå:</span> {p.forNaa.naa}
        </div>
      )}
      {gjort.length > 0 && (
        <div data-testid="testpanel-gj-gjort">
          <Del tittel="Hva agenten gjorde" />
          <ol className={`list-decimal pl-5 text-gray-800 ${str}`}>
            {gjort.map((g, i) => (
              <li key={`${i}-${g}`} className="break-words">
                {g}
              </li>
            ))}
          </ol>
        </div>
      )}
      {p.resultat.length > 0 && (
        <div data-testid="testpanel-gj-forventet">
          <Del tittel="Forventet → Fikk" />
          {p.resultat.some((r) => "forventet" in r) ? (
            <ResultatTabell linjer={p.resultat} str={str} />
          ) : (
          <ul
            data-testid="testpanel-gj-resultat"
            className={`flex flex-wrap gap-x-4 gap-y-0.5 font-semibold ${str}`}
          >
            {p.resultat.map((r, i) => "tekst" in r && (
              <li
                key={`${i}-${r.tekst}`}
                className={`break-words ${r.ok ? "text-blue-700" : "text-red-600"}`}
              >
                {r.tekst}{" "}
                <span
                  className={r.ok ? "text-green-600" : "text-red-600"}
                  aria-label={r.ok ? "ok" : "avvik"}
                >
                  {r.ok ? "✓" : "✗"}
                </span>
              </li>
            ))}
          </ul>
          )}
        </div>
      )}
      {p.testdata && (
        <div data-testid="testpanel-gj-testdata" className="mt-1 break-words text-sm text-gray-600">
          <span className="font-semibold">Testdata:</span> {p.testdata}
        </div>
      )}
      {(sti || før) && (
        <div className="mt-1 flex flex-wrap gap-2">
          {!sti ? null : agentKjører ? (
            <span className="inline-block rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-400">
              {ÅPNE_SIDEN}
            </span>
          ) : (
            <Link
              href={sti}
              data-testid="testpanel-gj-lenke"
              className="inline-block rounded border border-amber-600 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
            >
              {ÅPNE_SIDEN}
            </Link>
          )}
          {før && (
            // Egen fane: før-versjonen er en annen server (port 3101), og fanen med panelet skal stå.
            <a
              href={før}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="testpanel-gj-lenke-for"
              className="inline-block rounded border border-gray-500 px-2 py-0.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              {ÅPNE_FØR}
            </a>
          )}
        </div>
      )}
    </>
  );
}

/** Steget fra Kenneths side: hans svar når det er lagret, ellers agentens status. */
function StegStatus({ steg }: { steg: Steg }) {
  if (steg.kenneth) {
    const ok = steg.kenneth.vurdering === "godkjent";
    return (
      <span
        className={`rounded px-1.5 text-xs font-semibold ${ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}
      >
        Ditt svar: {ok ? "Godkjent" : "Avvik"}
      </span>
    );
  }
  if (steg.status === "klar")
    return <span className="text-xs italic text-gray-500">Ikke startet</span>;
  if (steg.status === "venter_agent")
    return <span className="text-xs italic text-gray-500">Agenten kjører steget …</span>;
  if (!steg.agentVurdering) return null;
  const ok = steg.agentVurdering === "godkjent";
  return (
    <span
      className={`rounded px-1.5 text-xs font-semibold ${ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}
    >
      Agent: {ok ? "godkjent" : "avvik"}
    </span>
  );
}

/** Kenneths kommentar til punktet: lagret svar, ellers kladden for det aktive steget. */
function kommentar(steg: Steg, i: number, kladd: Record<string, string> | null): string | null {
  const lagret = steg.kenneth?.punkter?.find((m) => m.punkt === i + 1)?.merknad;
  if (lagret) return lagret;
  const k = kladd?.[String(i + 1)]?.trim();
  return k ? k : null;
}

/**
 * Resymé: alle steg og punkter i rekkefølge. Klikk på et punkt åpner punktvisningen der.
 * `kladdNr` = steget kladden gjelder (det aktive), `kladd` = punktkommentarene som ikke er lagret.
 */
export function Resyme({
  steg,
  kladdNr,
  kladd,
  agentKjører,
  onVelg,
}: {
  steg: Steg[];
  kladdNr: number | null;
  kladd: Record<string, string>;
  agentKjører: boolean;
  onVelg: (m: Markør) => void;
}) {
  return (
    <div data-testid="testpanel-resyme" className="flex min-w-0 flex-1 flex-col gap-3">
      {steg.map((s) => {
        const punkter = s.gjennomgang ?? [];
        return (
          <section key={s.nr} data-testid={`testpanel-resyme-steg-${s.nr}`}>
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-900">
                Steg {s.nr} — {s.hvaTestes}
              </span>
              <StegStatus steg={s} />
            </div>
            {punkter.length === 0 ? (
              <div className="flex items-center gap-2 pl-5 text-sm">
                <span className="italic text-gray-500">Ingen punkter fra agenten.</span>
                <button
                  type="button"
                  onClick={() => onVelg({ nr: s.nr, i: -1 })}
                  className="rounded border border-amber-600 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
                >
                  Åpne steg {s.nr}
                </button>
              </div>
            ) : (
              <ol className="mt-1 flex flex-col gap-2 pl-5">
                {punkter.map((p, i) => {
                  const k = kommentar(s, i, s.nr === kladdNr ? kladd : null);
                  return (
                    <li key={`${i}-${String(p.punkt)}`} className="list-decimal">
                      <button
                        type="button"
                        onClick={() => onVelg({ nr: s.nr, i })}
                        className="text-left text-xs font-semibold uppercase text-gray-500 hover:text-amber-800 hover:underline"
                      >
                        {punktNavn(p, i)}
                      </button>
                      <PunktInnhold p={p} stor={false} agentKjører={agentKjører} />
                      {k && (
                        <div
                          data-testid="testpanel-gj-kommentar"
                          className="mt-0.5 text-sm italic text-gray-700"
                        >
                          Din kommentar: {k}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Ett punkt. Siden følger punktet (ordre 2026-12-13): når punktet vises, åpnes `url` i fanen — men ikke
 * mens agenten kjører i den samme fanen, så siden ikke flyttes under agenten.
 */
export function PunktVisning({
  steg,
  i,
  agentKjører,
  følg = true,
  målRef,
}: {
  steg: Steg;
  i: number;
  agentKjører: boolean;
  /** false = visningen er gjenopprettet etter omlasting: siden flyttes ikke før Kenneth klikker. */
  følg?: boolean;
  /** Testpanel måler punktets innhold og lar panelet vokse med det (opp til halve vinduet). */
  målRef?: (el: HTMLDivElement | null) => void;
}) {
  const p = steg.gjennomgang?.[i];
  const router = useRouter();
  const sti = p ? gjennomgangSti(p.url, origin()) : null;
  useEffect(() => {
    if (!sti || agentKjører || !følg) return;
    const her = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (her !== sti) router.push(sti);
  }, [sti, agentKjører, følg, router]);
  if (!p) return null;
  const antall = steg.gjennomgang?.length ?? 0;
  const svar = steg.kenneth?.punkter?.find((m) => m.punkt === i + 1)?.merknad;
  return (
    <div
      ref={målRef}
      data-testid="testpanel-punkt"
      className="flex min-w-0 flex-1 flex-col gap-1 self-start"
    >
      <div className="text-xs font-semibold uppercase text-gray-500">
        Steg {steg.nr} — {steg.hvaTestes} · punkt {i + 1} av {antall}: {punktNavn(p, i)}
      </div>
      {p.endringer && p.endringer.length > 0 && <NyttMarkering endringer={p.endringer} sti={sti} />}
      <PunktInnhold p={p} stor agentKjører={agentKjører} />
      {steg.kenneth && (
        <div data-testid="testpanel-gj-kommentar" className="text-sm italic text-gray-700">
          {svar ? `Din kommentar: ${svar}` : "Ingen kommentar på punktet."}
        </div>
      )}
    </div>
  );
}
