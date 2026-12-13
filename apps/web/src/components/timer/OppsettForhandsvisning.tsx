"use client";

import { useTranslation } from "react-i18next";
import { formaterTimer, type FakturaOppsett } from "@sitedoc/shared";

/**
 * Liten statisk forhåndsvisning av rapportens oppsett (runde 65, Kenneth 2026-12-13: «kategorien poster -> det er
 * ingen mennesker som forstår funksjonen …» · «1. ja» til nye navn med forhåndsvisning). Samme eksempeldag i alle
 * tre: Ola, Timelønn 7,5, Overtid 1,0, Diett 1 og Volvo 2,0. Viser formen, ikke data.
 */
export function OppsettForhandsvisning({ oppsett }: { oppsett: FakturaOppsett }) {
  const { t, i18n } = useTranslation();
  const e = (k: string) => t(`firma.timer.rapport.oppsett.eksempel.${k}`);
  const tt = (n: number) => formaterTimer(n, i18n.language);
  const dato = e("dato");
  const ola = e("ansatt");

  if (oppsett === "poster") {
    // Alt på én linje, maskinen på en underlinje uten dato.
    return (
      <table className="w-full text-[10px] leading-tight text-gray-600" data-forhandsvisning="poster">
        <tbody>
          <tr>
            <td className="pr-1">{dato}</td>
            <td className="pr-1">{ola}</td>
            <td className="pr-1">{`${e("timelonn")} ${tt(7.5)}`}</td>
            <td className="pr-1">{`${e("overtid")} ${tt(1)}`}</td>
            <td>{`${e("diett")} 1`}</td>
          </tr>
          <tr className="border-t border-gray-200">
            <td />
            <td />
            <td className="pl-2" colSpan={3}>{`${e("maskin")} ${tt(2)}`}</td>
          </tr>
        </tbody>
      </table>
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
      <table className="w-full text-[10px] leading-tight text-gray-600" data-forhandsvisning="linjer">
        <tbody>
          {linjer.map(([navn, verdi], i) => (
            <tr key={navn}>
              <td className="pr-1">{i === 0 ? dato : ""}</td>
              <td className="pr-1">{i === 0 ? ola : ""}</td>
              <td className="pr-1">{navn}</td>
              <td className="text-right">{verdi}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  // Dagbilag: ett bilag pr. dag med dagens sum.
  return (
    <div className="text-[10px] leading-tight text-gray-600" data-forhandsvisning="dagbilag">
      <div className="font-medium">{`${dato} · ${ola}`}</div>
      <div>{`${e("timelonn")} ${tt(7.5)} · ${e("overtid")} ${tt(1)} · ${e("diett")} 1 · ${e("maskin")} ${tt(2)}`}</div>
    </div>
  );
}
