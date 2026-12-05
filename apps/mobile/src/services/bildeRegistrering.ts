import { AUTH_CONFIG } from "../config/auth";
import { hentSessionToken } from "./auth";

/**
 * Telefontest A funn 2: utfallet av en registrering. Køen trenger det for kvitteringer —
 * en kvittering er ikke levert før serveren har bekreftet raden. `ikke_funnet` (404) betyr
 * typisk at tillegg-/utlegg-raden ikke er synket ennå → prøv igjen, ikke kast bildet.
 */
export type RegistreringsUtfall =
  | { ok: true }
  | { ok: false; grunn: "nett" | "ikke_funnet" | "hard" | "ingen_token"; status?: number };

/** 401/408/429/5xx og 404 er forbigående for køen; øvrige 4xx er harde (feil input). */
export function klassifiserStatus(status: number): RegistreringsUtfall {
  if (status === 404) return { ok: false, grunn: "ikke_funnet", status };
  if (status === 401 || status === 408 || status === 429 || status >= 500) {
    return { ok: false, grunn: "nett", status };
  }
  return { ok: false, grunn: "hard", status };
}

/**
 * Registrer et opplastet bilde i server-databasen (images-tabellen).
 * Kalles etter vellykket filopplasting til S3/R2.
 * Bruker direkte HTTP-kall til tRPC (ikke hooks) siden dette
 * kjøres fra OpplastingsKoProvider utenfor React-treet.
 */
export async function registrerBildeIDatabase(params: {
  sjekklisteId?: string | null;
  oppgaveId?: string | null;
  // Funn #2: kvittering-vedlegg på en tillegg-rad (timer-modul).
  sheetTilleggId?: string | null;
  // U4: kvittering-vedlegg på en utlegg-rad (timer-modul).
  sheetUtleggId?: string | null;
  // Klient-id (= lokal vedleggId) for id-konsistens mot mobil-cachen.
  vedleggId?: string | null;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  mimeType?: string;
  gpsLat?: number | null;
  gpsLng?: number | null;
  gpsAktivert?: boolean;
}): Promise<RegistreringsUtfall> {
  const token = await hentSessionToken();
  if (!token) {
    console.warn("[BILDE-REG] Ingen sesjonstoken — hopper over registrering");
    return { ok: false, grunn: "ingen_token" };
  }

  const baseUrl = AUTH_CONFIG.apiUrl;

  // Bygg tRPC mutation-kall avhengig av type
  let prosedyre: string;
  let input: Record<string, unknown>;

  if (params.sheetUtleggId) {
    // U4: utlegg-kvittering → timer-modulens utlegg-vedlegg-rute (db-timer).
    prosedyre = "timer.dagsseddel.tilfoyUtleggVedlegg";
    input = {
      id: params.vedleggId ?? undefined,
      sheetUtleggId: params.sheetUtleggId,
      fileUrl: params.fileUrl,
      fileName: params.fileName,
      mimeType: params.mimeType ?? "image/jpeg",
      fileSize: params.fileSize,
      gpsLat: params.gpsLat ?? undefined,
      gpsLng: params.gpsLng ?? undefined,
    };
  } else if (params.sheetTilleggId) {
    // Funn #2: tillegg-kvittering → timer-modulens vedlegg-rute (db-timer).
    prosedyre = "timer.dagsseddel.tilfoyTilleggVedlegg";
    input = {
      id: params.vedleggId ?? undefined,
      sheetTilleggId: params.sheetTilleggId,
      fileUrl: params.fileUrl,
      fileName: params.fileName,
      mimeType: params.mimeType ?? "image/jpeg",
      fileSize: params.fileSize,
      gpsLat: params.gpsLat ?? undefined,
      gpsLng: params.gpsLng ?? undefined,
    };
  } else if (params.oppgaveId) {
    prosedyre = "bilde.opprettForOppgave";
    input = {
      taskId: params.oppgaveId,
      // Idempotens-nøkkel: samme foto retriet av køen gir én rad, ikke to.
      vedleggId: params.vedleggId ?? undefined,
      fileUrl: params.fileUrl,
      fileName: params.fileName,
      fileSize: params.fileSize,
      gpsLat: params.gpsLat ?? undefined,
      gpsLng: params.gpsLng ?? undefined,
      gpsEnabled: params.gpsAktivert ?? true,
    };
  } else if (params.sjekklisteId) {
    prosedyre = "bilde.opprettForSjekkliste";
    input = {
      checklistId: params.sjekklisteId,
      // Idempotens-nøkkel: samme foto retriet av køen gir én rad, ikke to.
      vedleggId: params.vedleggId ?? undefined,
      fileUrl: params.fileUrl,
      fileName: params.fileName,
      fileSize: params.fileSize,
      gpsLat: params.gpsLat ?? undefined,
      gpsLng: params.gpsLng ?? undefined,
      gpsEnabled: params.gpsAktivert ?? true,
    };
  } else {
    console.warn("[BILDE-REG] Verken sjekklisteId eller oppgaveId — hopper over");
    return { ok: false, grunn: "hard" };
  }

  // Fjern undefined-verdier (tRPC godtar ikke explicit undefined)
  const rensetInput: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined) rensetInput[k] = v;
  }

  try {
    // tRPC mutation via HTTP: POST /trpc/{prosedyre} med JSON body
    const url = `${baseUrl}/trpc/${prosedyre}`;
    console.log("[BILDE-REG] URL:", url);
    console.log("[BILDE-REG] Input:", JSON.stringify(rensetInput));
    const respons = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(rensetInput),
    });

    if (!respons.ok) {
      const feilTekst = await respons.text().catch(() => "Ukjent feil");
      console.error("[BILDE-REG] Feilet:", respons.status, feilTekst);
      console.error("[BILDE-REG] URL var:", url);
      console.error("[BILDE-REG] Body var:", JSON.stringify(rensetInput));
      return klassifiserStatus(respons.status);
    }

    console.log("[BILDE-REG] Registrert:", params.fileName, "→", prosedyre);
    return { ok: true };
  } catch (feil) {
    // Bildet er allerede opplastet; registreringen kan prøves igjen.
    console.warn("[BILDE-REG] Nettverksfeil:", feil instanceof Error ? feil.message : feil);
    return { ok: false, grunn: "nett" };
  }
}

/**
 * Funn C: patch ÉN vedlegg-URL i dokumentets `data`-JSON på server etter vellykket
 * opplasting. Skrives selv når skjermen er demontert (køen kaller dette utenfor
 * React-treet), så server-JSON-en får den varige `/uploads/privat/…`-URL-en og
 * raden ikke blir tom ved reinstall.
 *
 * Én funksjon for begge dokumenttyper — `dokumentType` velger prosedyre
 * (`sjekkliste.settVedleggUrl` / `oppgave.settVedleggUrl`), som deler samme input
 * og serverlogikk. (Ingen `patchOppgaveVedleggUrl`-kopi ved siden av.)
 *
 * 🔴 Best-effort og reinstall-kritisk toleranse: PROD-API-et har ikke prosedyren
 * før vi deployer. Et manglende endepunkt (404) eller nettfeil skal returnere
 * `false` UTEN å kaste — kalleren gater sletting på (SQLite ELLER server), så
 * lokalfila slettes fortsatt når SQLite tok korreksjonen. Returnerer `true` kun
 * når serveren faktisk bekreftet skrivingen.
 */
export async function patchVedleggUrl(params: {
  dokumentType: "sjekkliste" | "oppgave";
  dokumentId: string;
  objektId: string;
  vedleggId: string;
  url: string;
  filnavn?: string;
  /** Rydd pil-kopi: forrige utflatede kopi — serveren rydder den når den fortsatt er vedleggets url.
   *  Eldre API ignorerer feltet (Zod stripper ukjente nøkler). */
  forrigeUrl?: string;
}): Promise<boolean> {
  const token = await hentSessionToken();
  if (!token) return false;
  const prosedyre =
    params.dokumentType === "oppgave"
      ? "oppgave.settVedleggUrl"
      : "sjekkliste.settVedleggUrl";
  try {
    const url = `${AUTH_CONFIG.apiUrl}/trpc/${prosedyre}`;
    const respons = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        id: params.dokumentId,
        objektId: params.objektId,
        vedleggId: params.vedleggId,
        url: params.url,
        ...(params.filnavn ? { filnavn: params.filnavn } : {}),
        ...(params.forrigeUrl ? { forrigeUrl: params.forrigeUrl } : {}),
      }),
    });
    if (!respons.ok) {
      // 404 = eldre prod-API uten prosedyren. Ikke en feil å rope om.
      console.warn("[BILDE-REG]", prosedyre, "svarte", respons.status);
      return false;
    }
    return true;
  } catch (feil) {
    console.warn(
      `[BILDE-REG] ${prosedyre} nettfeil:`,
      feil instanceof Error ? feil.message : feil,
    );
    return false;
  }
}

/**
 * Funn #2: slett et opplastet tillegg-vedlegg på server (best-effort, online).
 * Lokal sletting håndteres av kalleren; denne fjerner server-recorden.
 * Offline → server-raden blir kortvarig foreldreløs (akseptabel MVP-tradeoff).
 */
export async function fjernTilleggVedleggServer(id: string): Promise<void> {
  const token = await hentSessionToken();
  if (!token) return;
  try {
    const url = `${AUTH_CONFIG.apiUrl}/trpc/timer.dagsseddel.fjernTilleggVedlegg`;
    const respons = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ id }),
    });
    if (!respons.ok) {
      console.warn("[BILDE-REG] Server-sletting feilet:", respons.status);
    }
  } catch (feil) {
    console.warn("[BILDE-REG] Server-sletting nettverksfeil:", feil instanceof Error ? feil.message : feil);
  }
}

/**
 * U4: slett et opplastet utlegg-vedlegg på server (best-effort, online).
 * Speil av fjernTilleggVedleggServer for utlegg-kvitteringer.
 */
export async function fjernUtleggVedleggServer(id: string): Promise<void> {
  const token = await hentSessionToken();
  if (!token) return;
  try {
    const url = `${AUTH_CONFIG.apiUrl}/trpc/timer.dagsseddel.fjernUtleggVedlegg`;
    const respons = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ id }),
    });
    if (!respons.ok) {
      console.warn("[BILDE-REG] Server-sletting (utlegg) feilet:", respons.status);
    }
  } catch (feil) {
    console.warn("[BILDE-REG] Server-sletting (utlegg) nettverksfeil:", feil instanceof Error ? feil.message : feil);
  }
}
