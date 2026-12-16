"use client";

import { useTranslation } from "react-i18next";
import { formaterTimer, type FakturaOppsett } from "@sitedoc/shared";

/**
 * Liten statisk forhåndsvisning av rapportens oppsett (runde 65, Kenneth 2026-12-13: «kategorien poster -> det er
 * ingen mennesker som forstår funksjonen …» · «1. ja» til nye navn med forhåndsvisning). Samme eksempeldag i alle
 * tre: Ola har to registreringer på samme jobb (Timelønn 4,00 + Overtid 1,00, og Timelønn 3,50 + Volvo 2,00 +
 * Diett 1). Kenneth 2026-12-14: «eksemplet vist i bildet sier ikke dette. Det viser ingen forskjeller.» —
 * «Én linje pr. jobb» og «Ett bilag pr. dag» viser summen (Timelønn 7,50), «Hver registrering for seg» viser de
 * to registreringene hver for seg. Viser formen, ikke data.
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
    // Hver registrering for seg: dato og arbeider på registreringens første linje, resten innrykket under.
    const registreringer: Array<Array<[string, string]>> = [
      [
        [e("timelonn"), tt(4)],
        [e("overtid"), tt(1)],
      ],
      [
        [e("timelonn"), tt(3.5)],
        [e("maskin"), tt(2)],
        [e("diett"), "1"],
      ],
    ];
    const linjer = registreringer.flatMap((reg, r) => reg.map(([navn, verdi], i) => ({ navn, verdi, forste: i === 0, key: `${r}-${i}` })));
    return (
      <div className={rot} data-forhandsvisning="linjer">
        {linjer.map(({ navn, verdi, forste, key }) => (
          <div key={key} className={linje} data-linje="">
            {forste ? (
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
