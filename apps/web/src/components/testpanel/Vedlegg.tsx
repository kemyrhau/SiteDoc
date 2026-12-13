"use client";
/* eslint-disable i18next/no-literal-string -- utviklerverktøy som aldri bygges inn i prod; faste norske strenger etter ordre 2026-11-27 pkt 5 */

import { useState } from "react";

/**
 * Mottaket for testagentens skjermbilder (Kenneth 2026-12-13: «dette bare for å se -> hva skjedde her» ·
 * «kun skjermvisning»). Agenten tar skjermbilde i Testfanen og laster det opp hit med `upload_image`
 * (ref = dette feltet). Panelet komprimerer, sender til `/api/testpanel/vedlegg` og skriver navnet serveren
 * ga i `data-siste`; agenten fører `{ fil, tekst }` i punktets `bilder`. `data-status`: `klar` / `laster` /
 * `ok` / `feil: …`. Visuelt skjult, men i tilgjengelighetstreet så agentens `find` finner det.
 *
 * Steget og punktet bildet hører til (RETUR hull 2026-12-13, målt i runde 67: i gjennomgang kjører agenten
 * steg 2 og 3 mens steg 1 fortsatt er aktivt, og alle bildene ble `steg1-*`): agenten setter `data-steg` og
 * `data-punkt` på feltet før hver opplasting. Uten `data-steg` brukes aktivt steg (`data-nr`). Begge
 * attributtene fjernes etter hver opplasting, så et gammelt nummer aldri følger med neste bilde.
 */

/** Største bredde etter komprimering. */
export const MAKS_BREDDE = 1600;
export const JPEG_KVALITET = 0.8;

/** JPEG, maks `MAKS_BREDDE` px bred. Uten canvas-støtte (eller ved feil) sendes originalen; serveren har grensen. */
export async function komprimer(fil: Blob): Promise<Blob> {
  if (typeof createImageBitmap === "undefined" || typeof document === "undefined") return fil;
  try {
    const bilde = await createImageBitmap(fil);
    const skala = Math.min(1, MAKS_BREDDE / bilde.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bilde.width * skala);
    canvas.height = Math.round(bilde.height * skala);
    const ctx = canvas.getContext("2d");
    if (!ctx) return fil;
    ctx.drawImage(bilde, 0, 0, canvas.width, canvas.height);
    bilde.close();
    const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", JPEG_KVALITET));
    return jpeg ?? fil;
  } catch {
    return fil;
  }
}

export function VedleggMottak({ nr }: { nr: number | null }) {
  const [siste, setSiste] = useState("");
  const [status, setStatus] = useState("klar");

  async function lastOpp(fil: File, felt: HTMLInputElement) {
    const steg = felt.dataset.steg;
    const punkt = felt.dataset.punkt;
    felt.removeAttribute("data-steg");
    felt.removeAttribute("data-punkt");
    const mål = steg ? Number(steg) : nr;
    if (!mål || !Number.isInteger(mål) || mål <= 0) {
      setSiste("");
      setStatus(steg ? `feil: ugyldig data-steg «${steg}»` : "feil: ingen aktivt steg");
      return;
    }
    if (punkt && !(Number.isInteger(Number(punkt)) && Number(punkt) > 0)) {
      setSiste("");
      setStatus(`feil: ugyldig data-punkt «${punkt}»`);
      return;
    }
    setSiste("");
    setStatus("laster");
    try {
      const form = new FormData();
      form.append("nr", String(mål));
      if (punkt) form.append("punkt", punkt);
      form.append("fil", await komprimer(fil), "skjermbilde");
      const res = await fetch("/api/testpanel/vedlegg", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { fil?: string; feil?: string };
      if (!res.ok || !data.fil) {
        setStatus(`feil: ${data.feil ?? `HTTP ${res.status}`}`);
        return;
      }
      setSiste(data.fil);
      setStatus("ok");
    } catch (e) {
      setStatus(`feil: ${String(e)}`);
    }
  }

  return (
    <input
      type="file"
      accept="image/png,image/jpeg,image/webp"
      aria-label="Testpanel: mottak for skjermbilder"
      data-testid="testpanel-vedlegg-inn"
      data-nr={nr ?? ""}
      data-siste={siste}
      data-status={status}
      tabIndex={-1}
      className="sr-only"
      onChange={(e) => {
        const fil = e.target.files?.[0];
        e.target.value = "";
        if (fil) void lastOpp(fil, e.target);
      }}
    />
  );
}
