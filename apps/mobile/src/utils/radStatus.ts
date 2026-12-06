import { erLaastRadStatus } from "@sitedoc/shared";

/**
 * M2 (Kenneth 2026-12-02 «Vi mangler dette på telefon»): linjas status og «Korrigert av» slik
 * serveren sender dem i pull-svaret, lagret lokalt så telefonen viser dem uten nett.
 */
export interface KorrigertAv {
  /** Navnet til den som korrigerte sist; null = ukjent (slettet bruker). Aldri e-post. */
  navn: string | null;
  /** ISO-tidspunkt. */
  ved: string;
}

/** Kolonneverdiene for en linje fra pull. Eldre server uten feltene → null (ingen merker). */
export function radStatusFraServer(r: unknown): { attestertStatus: string | null; korrigertAv: string | null } {
  const rad = (r ?? {}) as { attestertStatus?: unknown; korrigertAv?: unknown };
  const status = typeof rad.attestertStatus === "string" ? rad.attestertStatus : null;
  const k = rad.korrigertAv as { navn?: unknown; ved?: unknown } | null | undefined;
  const korrigertAv =
    k && typeof k.ved === "string"
      ? JSON.stringify({ navn: typeof k.navn === "string" ? k.navn : null, ved: k.ved })
      : null;
  return { attestertStatus: status, korrigertAv };
}

/** Lokal kolonne → objekt. Ødelagt eller tom JSON → null. */
export function lesKorrigertAv(json: string | null | undefined): KorrigertAv | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as { navn?: unknown; ved?: unknown };
    if (typeof v.ved !== "string") return null;
    return { navn: typeof v.navn === "string" ? v.navn : null, ved: v.ved };
  } catch {
    return null;
  }
}

/**
 * Er linja stengt for arbeideren? Attestert (eller erstattet) linje kan ikke endres eller
 * slettes fra PC eller telefon (B93 ja, regel 4) — telefonen åpner den som lesevindu (B120 A).
 */
export function erLinjeStengt(status: string | null | undefined): boolean {
  return erLaastRadStatus(status);
}

/**
 * M1: status dagen settes til lokalt når serveren avviste en SENDING. `undefined` serverStatus =
 * eldre server → null (status urørt). Ny dag (null) → kladd. Lokal sendt + server sendt → urørt;
 * lokal kladd/retur + server sendt → sendt (RETUR c61e07d7).
 */
export function statusEtterAvvistSending(
  lokalStatus: string | null | undefined,
  serverStatus: string | null | undefined,
): "draft" | "returned" | "sent" | null {
  // RETUR c61e07d7: dagen ble sendt fra web mens telefonen hadde kladd (avvist sendtDagLaast) →
  // telefonen viser den sendt, så Gjenåpne finnes (bare uten attestering, serverens vakt).
  if ((lokalStatus === "draft" || lokalStatus === "returned") && serverStatus === "sent") return "sent";
  if (lokalStatus !== "sent" || serverStatus === undefined) return null;
  if (serverStatus === null || serverStatus === "draft") return "draft";
  if (serverStatus === "returned") return "returned";
  return null;
}

/**
 * M2 / B120 A: hva et trykk på en eksisterende linje åpner. Attestert eller erstattet linje → lesevindu,
 * også på en sendt dag (K5). Ellers redigering på redigerbar dag, og ingenting på låst dag.
 */
export function linjeTrykk(redigerbar: boolean, status: string | null | undefined): "les" | "rediger" | null {
  if (erLinjeStengt(status)) return "les";
  return redigerbar ? "rediger" : null;
}

/** M2 (MP18): merket linja får — «Returnert» (K16), «Attestert» eller ingen. */
export function linjeMerkeNokkel(
  status: string | null | undefined,
): "timer.prosjektkort.status.returnert" | "timer.prosjektkort.status.attestert" | null {
  if (status === "returnert") return "timer.prosjektkort.status.returnert";
  if (erLinjeStengt(status)) return "timer.prosjektkort.status.attestert";
  return null;
}

/**
 * M2 RETUR vilkår 3 (B118, S2): kortet er stengt når én av linjene er attestert — timer, maskin,
 * tillegg eller vare, de samme fire typene som serverens `hentKortInnhold` og web. Varen er attestert
 * når serveren har snapshot (`attestert`). Kortoversikten og kortskjermen bruker begge denne.
 */
export function kortHarLaastLinje(linjer: {
  timer: readonly { attestertStatus?: string | null }[];
  maskin: readonly { attestertStatus?: string | null }[];
  tillegg: readonly { attestertStatus?: string | null }[];
  varer: readonly { attestert?: boolean }[];
}): boolean {
  return (
    [...linjer.timer, ...linjer.maskin, ...linjer.tillegg].some((r) => erLinjeStengt(r.attestertStatus)) ||
    linjer.varer.some((v) => v.attestert === true)
  );
}

type KortLinjer = Parameters<typeof kortHarLaastLinje>[0];

/**
 * R33-F (Kenneth 2026-12-03): forklaringslinja på et stengt kort. Er dagen sendt tilbake
 * (`returned`), er «Be attestanten sende dagen tilbake» feil. Da sier linja hva arbeideren kan:
 * - kortet har linjer som ikke er attestert → rett dem, men ingen nye linjer (`kortStengtRett`);
 * - alle linjene på kortet er attestert → rett de andre kortene (`kortStengtReturnert`).
 * R33-L del B: en retur åpner alle linjene på dagen (attesterte blir `pending`), så et stengt
 * kort på en returnert dag finnes bare på dager returnert før del B (da ble attesterte linjer stående).
 * Andre statuser enn `returned` → teksten fra før.
 */
export function kortStengtNokkel(
  sedelStatus: string | null | undefined,
  linjer: KortLinjer,
):
  | "timer.prosjektkort.kortStengt"
  | "timer.prosjektkort.kortStengtReturnert"
  | "timer.prosjektkort.kortStengtRett" {
  if (sedelStatus !== "returned") return "timer.prosjektkort.kortStengt";
  const harAapen =
    [...linjer.timer, ...linjer.maskin, ...linjer.tillegg].some((r) => !erLinjeStengt(r.attestertStatus)) ||
    linjer.varer.some((v) => v.attestert !== true);
  return harAapen ? "timer.prosjektkort.kortStengtRett" : "timer.prosjektkort.kortStengtReturnert";
}
