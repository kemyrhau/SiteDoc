/**
 * Nedlasting for timerapportens PDF-eksport (ordre (34)).
 *
 * Ren hjelper utenfor siden, så den testes uten den (`__tests__/pdf-eksport-nedlasting.test.ts`).
 * Bekreftelsen med filnavn og meldingen om tomt utvalg vises av `rapport/page.tsx`.
 */

/** Hvor lenge blob-URL-en lever etter klikket. Nettleseren må rekke å starte
 *  nedlastingen; å trekke URL-en tilbake i samme tikk kan avbryte den (Safari/WebKit). */
const BLOB_LEVETID_MS = 30_000;

/** Blob-URL-en i fanen frigjøres etter denne tiden. Målt i Chrome (Kontrollør 2026-12-12): `load` kommer
 *  ikke på vinduet `window.open` returnerte, så det er denne reserven som frigjør URL-en der. */
export const FANE_LEVETID_MS = 60_000;

function base64TilBlob(base64: string, mime: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Last ned base64-PDF fra pdfEksport-prosedyren. */
export function lastNedBase64(base64: string, filnavn: string, mime: string): void {
  const url = URL.createObjectURL(base64TilBlob(base64, mime));
  const a = document.createElement("a");
  a.href = url;
  a.download = filnavn;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), BLOB_LEVETID_MS);
}

/**
 * Ordre 2026-12-12 (Kenneth: «ja, PDF i ny fane»): PDF-en åpnes også i en ny fane.
 * Fanen må åpnes SYNKRONT i klikket (før første `await`), ellers stopper popup-sperren den.
 * `noopener` brukes ikke — da gir `window.open` `null` og vi mister fanen; opener kuttes i stedet.
 * `null` = nettleseren blokkerte fanen; da lastes fila bare ned.
 */
export function apnePdfFane(): Window | null {
  let fane: Window | null = null;
  try {
    fane = window.open("", "_blank");
  } catch {
    return null;
  }
  if (fane) {
    try {
      fane.opener = null;
    } catch {
      /* noen nettlesere tillater ikke å sette opener — fanen virker likevel */
    }
  }
  return fane;
}

/** Vis PDF-en i fanen fra `apnePdfFane`. Blob-URL-en frigjøres etter `FANE_LEVETID_MS` (60 s) — i Chrome
 *  kommer `load` ikke på vinduet `window.open` returnerte (målt). `load`-lytteren er bare en sikring for
 *  nettlesere der den fyrer; da frigjøres URL-en tidligere. */
export function visPdfIFane(fane: Window, base64: string): void {
  const url = URL.createObjectURL(base64TilBlob(base64, "application/pdf"));
  let frigjort = false;
  const frigjor = () => {
    if (frigjort) return;
    frigjort = true;
    URL.revokeObjectURL(url);
  };
  fane.addEventListener("load", frigjor, { once: true });
  setTimeout(frigjor, FANE_LEVETID_MS);
  fane.location.href = url;
}

/** Ingen fil (sperre eller feil): den tomme fanen lukkes. */
export function lukkPdfFane(fane: Window | null): void {
  if (fane && !fane.closed) fane.close();
}
