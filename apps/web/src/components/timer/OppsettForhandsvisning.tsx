"use client";

import { useTranslation } from "react-i18next";
import { formaterTimer, type FakturaOppsett } from "@sitedoc/shared";

/**
 * Liten statisk forhåndsvisning av rapportens oppsett (runde 65, Kenneth 2026-12-13: «kategorien poster -> det er
 * ingen mennesker som forstår funksjonen …» · «1. ja» til nye navn med forhåndsvisning). Samme eksempeldag i alle
 * tre: Ola, Timelønn 7,5, Overtid 1,0, Diett 1 og Volvo 2,0. Viser formen, ikke data.
 *
 * Runde 66: ingen tabell — linjene er flex-rader som brytes, så forhåndsvisningen holder seg inne i kortet ved
 * rapportsidens bredde (`min-w-0` på roten og kortet). Ingen kantlinje inne i jobben (Kenneth 12.12: «vi kan ikke
 * benytte to skillelinjer»).
 */
export function OppsettForhandsvisning({ oppsett }: { oppsett: FakturaOppsett }) {
  const { t, i18n } = useTranslation();
  const e = (k: string) => t(`firma.timer.rapport.oppsett.eksempel.${k}`);
  const tt = (n: number) => formaterTimer(n, i18n.language);
  const dato = e("dato");
  const ola = e("ansatt");
  const rot = "min-w-0 max-w-full break-words text-[10px] leading-tight text-gray-600";
  const linje = "flex min-w-0 flex-wrap gap-x-1.5";

  if (oppsett === "poster") {
    // Alt på én linje, maskinen på en underlinje uten dato.
    return (
      <div className={rot} data-forhandsvisning="poster">
        <div className={linje} data-linje="">
          <span>{dato}</span>
          <span>{ola}</span>
          <span>{`${e("timelonn")} ${tt(7.5)}`}</span>
          <span>{`${e("overtid")} ${tt(1)}`}</span>
          <span>{`${e("diett")} 1`}</span>
        </div>
        <div className={`${linje} pl-3`} data-linje="">
          <span>{`${e("maskin")} ${tt(2)}`}</span>
        </div>
      </div>
    );
  }
  if (oppsett === "linjer") {
    // Hver registrering på egen linje; dato og arbeider bare på første.
    const linjer: Array<[string, string]> = [
      [e("timelonn"), tt(7.5)],
      [e("overtid"), tt(1)],
      [e("maskin"), tt(2)],
      [e("diett"), "1"],
    ];
    return (
      <div className={rot} data-forhandsvisning="linjer">
        {linjer.map(([navn, verdi], i) => (
          <div key={navn} className={linje} data-linje="">
            {i === 0 ? (
              <>
                <span>{dato}</span>
                <span>{ola}</span>
              </>
            ) : (
              <span className="pl-3" />
            )}
            <span>{navn}</span>
            <span className="ml-auto">{verdi}</span>
          </div>
        ))}
      </div>
    );
  }
  // Dagbilag: ett bilag pr. dag med dagens sum.
  return (
    <div className={rot} data-forhandsvisning="dagbilag">
      <div className="font-medium" data-linje="">{`${dato} · ${ola}`}</div>
      <div data-linje="">{`${e("timelonn")} ${tt(7.5)} · ${e("overtid")} ${tt(1)} · ${e("diett")} 1 · ${e("maskin")} ${tt(2)}`}</div>
    </div>
  );
}
