"use client";
/* eslint-disable i18next/no-literal-string -- utviklerverktøy som aldri bygges inn i prod; faste norske strenger etter ordre 2026-11-27 pkt 5 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { gjennomgangSti, punktNavn, vedleggUrl, type GjennomgangPunkt, type Steg } from "./schema";

/**
 * Gjennomgang (Kenneth 2026-12-13: «Er det en mulighet at agenten kjører gjennom testen selv. Og linker til
 * testsider kan åpnes av meg for kontroll etter testen. Jeg leser et resyme av testen, hver fortsett har en
 * link. Vis sort, blå og rød tekst slik testen i dag gjør. Det hadde vært fint å bare klikke gjennom etterpå å
 * verifisere mine eventuelle kommentarer, og da legge inn kommentar på rett side slik testen gjør i dag?»).
 * Resymé av alle steg og punkter, og punktvisningen der siden følger punktet. Tilstand og lagring eies av
 * Testpanel; her er bare visningen. Se docs/claude/lokal-dev.md § 7.
 */

export const ÅPNE_SIDEN = "Åpne siden ↗";

/** Plassen til et punkt i runden: steg-nr og indeks i stegets `gjennomgang[]`; `i: -1` = steg uten punkter. */
export type Markør = { nr: number; i: number };

function origin(): string {
  return typeof window === "undefined" ? "" : window.location.origin;
}

/**
 * Punktets tekst med samme farger som «Sjekk nå»: hensikt sort, resultat som er ok blått med grønn ✓,
 * resultat som feilet rødt med ✗. `stor` = punktvisningen (samme størrelse som «Sjekk nå»), ellers resymé.
 */
function PunktTekst({ p, stor }: { p: GjennomgangPunkt; stor: boolean }) {
  const str = stor ? "text-base" : "text-sm";
  return (
    <>
      <div
        data-testid="testpanel-gj-hensikt"
        className={`break-words font-semibold text-gray-900 ${str}`}
      >
        {p.hensikt}
      </div>
      {p.resultat.length > 0 && (
        <ul
          data-testid="testpanel-gj-resultat"
          className={`mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 font-semibold ${str}`}
        >
          {p.resultat.map((r, i) => (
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
    </>
  );
}

/**
 * «Åpne siden» og testdata på samme linje (orkestrator 2026-12-13: rapportsiden leser ikke URL-parametere, så
 * testdata sier hva som må velges — den skal stå godt synlig ved lenken). Grå lenke mens agenten kjører i
 * fanen, som «Åpne stegets startside».
 */
function LenkeOgTestdata({ p, agentKjører }: { p: GjennomgangPunkt; agentKjører: boolean }) {
  const sti = gjennomgangSti(p.url, origin());
  if (!sti && !p.testdata) return null;
  return (
    <div className="mt-1 flex items-start gap-2 text-sm">
      {sti &&
        (agentKjører ? (
          <span className="shrink-0 rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-400">
            {ÅPNE_SIDEN}
          </span>
        ) : (
          <Link
            href={sti}
            data-testid="testpanel-gj-lenke"
            className="shrink-0 rounded border border-amber-600 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
          >
            {ÅPNE_SIDEN}
          </Link>
        ))}
      {p.testdata && (
        <span data-testid="testpanel-gj-testdata" className="min-w-0 break-words text-gray-600">
          <span className="font-semibold">Testdata:</span> {p.testdata}
        </span>
      )}
    </div>
  );
}

type Bilde = NonNullable<GjennomgangPunkt["bilder"]>[number];

/** «1 bilde» / «3 bilder». */
export function antallBilder(n: number): string {
  return n === 1 ? "1 bilde" : `${n} bilder`;
}

/** Ett bilde; ugyldig navn eller bilde som ikke finnes (ny runde aktiv, slettet) blir en grå boks. */
function BildeFlate({ b, stor }: { b: Bilde; stor: boolean }) {
  const url = vedleggUrl(b.fil);
  const [feil, setFeil] = useState(false);
  if (!url || feil) {
    return (
      <div
        data-testid="testpanel-gj-bilde-mangler"
        className={`flex items-center justify-center bg-gray-100 px-2 text-xs italic text-gray-500 ${stor ? "h-40 w-64" : "h-24 w-32"}`}
      >
        Bildet finnes ikke
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- dev-verktøy, bildet kommer fra en lokal API-rute
    <img
      src={url}
      alt={b.tekst}
      onError={() => setFeil(true)}
      className={stor ? "max-h-[80vh] max-w-[90vw] object-contain" : "h-24 w-auto border border-gray-300"}
    />
  );
}

/**
 * Skjermbildene til punktet i rekkefølge, med agentens tekst under. Klikk = full størrelse over hele siden,
 * med ‹ › (og piltaster), Esc og «Lukk».
 */
function Bilder({ bilder }: { bilder: Bilde[] }) {
  const [åpen, setÅpen] = useState<number | null>(null);
  useEffect(() => {
    if (åpen === null) return;
    const tast = (e: KeyboardEvent) => {
      if (e.key === "Escape") setÅpen(null);
      else if (e.key === "ArrowLeft") setÅpen((i) => (i !== null && i > 0 ? i - 1 : i));
      else if (e.key === "ArrowRight") setÅpen((i) => (i !== null && i < bilder.length - 1 ? i + 1 : i));
    };
    window.addEventListener("keydown", tast);
    return () => window.removeEventListener("keydown", tast);
  }, [åpen, bilder.length]);
  const vist = åpen !== null ? bilder[åpen] : undefined;
  return (
    <>
      <ol data-testid="testpanel-gj-bilder" className="mt-1 flex gap-3 overflow-x-auto pb-1">
        {bilder.map((b, i) => (
          <li key={`${i}-${b.fil}`} className="flex w-40 shrink-0 flex-col gap-0.5">
            <button
              type="button"
              aria-label={`Vis bilde ${i + 1} i full størrelse`}
              onClick={() => setÅpen(i)}
              className="self-start hover:opacity-80"
            >
              <BildeFlate b={b} stor={false} />
            </button>
            <span className="break-words text-xs text-gray-700">
              {i + 1}. {b.tekst}
            </span>
          </li>
        ))}
      </ol>
      {vist && åpen !== null && (
        <div
          data-testid="testpanel-gj-fullbilde"
          role="dialog"
          aria-label={`Bilde ${åpen + 1} av ${bilder.length}`}
          className="fixed inset-0 z-[10000] flex flex-col items-center justify-center gap-2 bg-black/80 p-4"
          onClick={() => setÅpen(null)}
        >
          <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label="Forrige bilde"
              disabled={åpen === 0}
              onClick={() => setÅpen(åpen - 1)}
              className="rounded bg-white px-3 py-1 text-lg disabled:opacity-30"
            >
              ‹
            </button>
            <BildeFlate key={vist.fil} b={vist} stor />
            <button
              type="button"
              aria-label="Neste bilde"
              disabled={åpen === bilder.length - 1}
              onClick={() => setÅpen(åpen + 1)}
              className="rounded bg-white px-3 py-1 text-lg disabled:opacity-30"
            >
              ›
            </button>
          </div>
          <div className="flex items-center gap-3 text-base text-white" onClick={(e) => e.stopPropagation()}>
            <span data-testid="testpanel-gj-fullbilde-tekst">
              {åpen + 1} av {bilder.length}: {vist.tekst}
            </span>
            <button
              type="button"
              onClick={() => setÅpen(null)}
              className="rounded bg-white px-2 py-0.5 text-sm text-gray-900"
            >
              Lukk
            </button>
          </div>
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
                      <PunktTekst p={p} stor={false} />
                      <LenkeOgTestdata p={p} agentKjører={agentKjører} />
                      {(p.bilder?.length ?? 0) > 0 && (
                        <div data-testid="testpanel-gj-antall-bilder" className="mt-0.5 text-xs text-gray-500">
                          {antallBilder(p.bilder!.length)}
                        </div>
                      )}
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
}: {
  steg: Steg;
  i: number;
  agentKjører: boolean;
}) {
  const p = steg.gjennomgang?.[i];
  const router = useRouter();
  const sti = p ? gjennomgangSti(p.url, origin()) : null;
  useEffect(() => {
    if (!sti || agentKjører) return;
    const her = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (her !== sti) router.push(sti);
  }, [sti, agentKjører, router]);
  if (!p) return null;
  const antall = steg.gjennomgang?.length ?? 0;
  const svar = steg.kenneth?.punkter?.find((m) => m.punkt === i + 1)?.merknad;
  return (
    <div data-testid="testpanel-punkt" className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="text-xs font-semibold uppercase text-gray-500">
        Steg {steg.nr} — {steg.hvaTestes} · punkt {i + 1} av {antall}: {punktNavn(p, i)}
      </div>
      {/* Lenke og testdata først: står synlig selv når teksten under ruller. */}
      <LenkeOgTestdata p={p} agentKjører={agentKjører} />
      <PunktTekst p={p} stor />
      {p.bilder && p.bilder.length > 0 && <Bilder bilder={p.bilder} />}
      {steg.kenneth && (
        <div data-testid="testpanel-gj-kommentar" className="text-sm italic text-gray-700">
          {svar ? `Din kommentar: ${svar}` : "Ingen kommentar på punktet."}
        </div>
      )}
    </div>
  );
}
