import * as FileSystem from "expo-file-system/legacy";

/**
 * o13 vedtak A (Kenneth 2026-12-05): «Lagre» som i dag, men et bilde brukeren har tatt eller valgt i
 * «nytt utlegg», går aldri tapt. Det holdes som utkast pr. (sedel, kort) og vises igjen neste gang
 * vinduet åpnes på samme kort. Slettes bare når brukeren fjerner det, eller ved «Lagre» (flyttes da
 * til raden), eller av rydderegelen (1 + 3, orkestrator 2026-12-05): dagen finnes ikke lenger
 * lokalt, eller utkastet er eldre enn 30 dager. Sending sletter det IKKE (bildet overlever
 * sending + Gjenåpne).
 *
 * Dagen = (bruker, dato), ikke sedel-id (gate J-delta vilkår 1): synkens `forsonSedelIdentitet`
 * gir sedelen ny id (clientUuid), men bruker og dato står. Med sedel-id i nøkkelen ble utkastet
 * liggende på den gamle id-en og ryddet bort; nå følger det dagen uten egen flytting.
 *
 * Egen mappe: `ryddForeldreloseBilder` (db/opprydding.ts) sletter ved oppstart alle filer i
 * `sitedoc-bilder/` uten køoppføring — et utkastbilde der ville dødd ved omstart. Registeret er én
 * JSON-fil i samme mappe (ingen skjemaendring; utkastet synkes aldri).
 */

const MAPPE = `${FileSystem.documentDirectory}sitedoc-utkastbilder/`;
const REGISTER = `${MAPPE}register.json`;
const BILDE_MAPPE = `${FileSystem.documentDirectory}sitedoc-bilder/`;

export const UTKASTBILDE_MAKS_ALDER_MS = 30 * 24 * 60 * 60 * 1000;

export type Utkastbilde = {
  lokalSti: string;
  filnavn: string;
  filstorrelse?: number;
  gpsLat?: number;
  gpsLng?: number;
  /** kvittering-pdf: «application/pdf» for PDF-kvittering, ellers utelatt (bilde). */
  mimeType?: string;
};

type Oppforing = Utkastbilde & { userId: string; dato: string; lagret: number };

/** Dagen utkastet hører til. Én sedel pr. (bruker, dato); id-en kan byttes av synken. */
export type UtkastDag = { userId: string; dato: string };

const dagNokkel = (d: UtkastDag) => `${d.userId}::${d.dato}`;
type Register = Record<string, Oppforing>;

/** Kortet: `kortId`, ellers byggeplass + underprosjekt; dagskortet (uten kortFelt) = «dag». */
export function utkastbildeNokkel(
  dag: UtkastDag,
  kort?: { byggeplassId: string | null; externalCostObjectId: string | null; kortId?: string | null },
): string {
  const k = kort
    ? kort.kortId ?? `${kort.byggeplassId ?? ""}|${kort.externalCostObjectId ?? ""}`
    : "dag";
  return `${dagNokkel(dag)}::${k}`;
}

/**
 * Bryteren i `UtleggRadModal` (gate J-delta vilkår 2): nøkkel bare for NYTT utlegg på en dag som
 * finnes lokalt. Redigering og Bekreft dag (`onOpprett`, ingen sedel ennå) → null (ingen utkast).
 */
export function utkastNokkelForVindu(a: {
  erRedigering: boolean;
  bekreftDag: boolean;
  dag: UtkastDag | null;
  kort?: { byggeplassId: string | null; externalCostObjectId: string | null; kortId?: string | null };
}): string | null {
  if (a.erRedigering || a.bekreftDag || !a.dag) return null;
  return utkastbildeNokkel(a.dag, a.kort);
}

async function sikreMappe(): Promise<void> {
  const info = await FileSystem.getInfoAsync(MAPPE);
  if (!info.exists) await FileSystem.makeDirectoryAsync(MAPPE, { intermediates: true });
}

async function lesRegister(): Promise<Register> {
  try {
    const info = await FileSystem.getInfoAsync(REGISTER);
    if (!info.exists) return {};
    const r = JSON.parse(await FileSystem.readAsStringAsync(REGISTER)) as unknown;
    return r && typeof r === "object" ? (r as Register) : {};
  } catch {
    return {};
  }
}

async function skrivRegister(r: Register): Promise<void> {
  await sikreMappe();
  await FileSystem.writeAsStringAsync(REGISTER, JSON.stringify(r));
}

async function slettFil(sti: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(sti, { idempotent: true });
  } catch {
    // best-effort
  }
}

/** Kopier det valgte bildet inn i utkastmappa og registrer det (et eldre utkast på nøkkelen slettes). */
export async function lagreUtkastbilde(
  nokkel: string,
  dag: UtkastDag,
  kildeUri: string,
  meta: Omit<Utkastbilde, "lokalSti">,
  naa: number = Date.now(),
): Promise<Utkastbilde> {
  await sikreMappe();
  const lokalSti = `${MAPPE}${meta.filnavn}`;
  // Oppføringen før fila: en samtidig rydding ser aldri fila uten eier. Feiler kopien,
  // rydder `hentUtkastbilde` oppføringen (fila mangler).
  const r = await lesRegister();
  const gammel = r[nokkel];
  const bilde: Utkastbilde = { ...meta, lokalSti };
  r[nokkel] = { ...bilde, userId: dag.userId, dato: dag.dato, lagret: naa };
  await skrivRegister(r);
  if (gammel && gammel.lokalSti !== lokalSti) await slettFil(gammel.lokalSti);
  await FileSystem.copyAsync({ from: kildeUri, to: lokalSti });
  return bilde;
}

/** Utkastet på nøkkelen, eller null. Mangler fila, ryddes oppføringen stille. */
export async function hentUtkastbilde(nokkel: string): Promise<Utkastbilde | null> {
  const r = await lesRegister();
  const o = r[nokkel];
  if (!o) return null;
  const info = await FileSystem.getInfoAsync(o.lokalSti);
  if (!info.exists) {
    delete r[nokkel];
    await skrivRegister(r);
    return null;
  }
  const { userId: _u, dato: _d, lagret: _l, ...bilde } = o;
  return bilde;
}

/** Brukeren fjerner bildet: fil + utkast slettes. */
export async function fjernUtkastbilde(nokkel: string): Promise<void> {
  const r = await lesRegister();
  const o = r[nokkel];
  if (!o) return;
  await slettFil(o.lokalSti);
  delete r[nokkel];
  await skrivRegister(r);
}

/**
 * «Lagre»: bildet flyttes til den vanlige bildemappa (raden og opplastingskøen eier det derfra)
 * og utkastet slettes. Returnerer kvitteringen med ny sti.
 */
export async function taUtkastbildeTilRad(nokkel: string, bilde: Utkastbilde): Promise<Utkastbilde> {
  const info = await FileSystem.getInfoAsync(BILDE_MAPPE);
  if (!info.exists) await FileSystem.makeDirectoryAsync(BILDE_MAPPE, { intermediates: true });
  const ny = `${BILDE_MAPPE}${bilde.filnavn}`;
  await FileSystem.moveAsync({ from: bilde.lokalSti, to: ny });
  const r = await lesRegister();
  delete r[nokkel];
  await skrivRegister(r);
  return { ...bilde, lokalSti: ny };
}

/**
 * Rydderegel 1 + 3: slett utkast (fil + oppføring) når dagen ikke lenger finnes lokalt, eller
 * utkastet er eldre enn 30 dager. Filer i mappa uten oppføring slettes også. Returnerer antall
 * slettede utkast.
 */
export async function ryddUtkastbilder(
  dagFinnes: (dag: UtkastDag) => boolean,
  naa: number = Date.now(),
): Promise<number> {
  const info = await FileSystem.getInfoAsync(MAPPE);
  if (!info.exists) return 0;
  const r = await lesRegister();
  let slettet = 0;
  for (const [nokkel, o] of Object.entries(r)) {
    if (!dagFinnes({ userId: o.userId, dato: o.dato }) || naa - o.lagret > UTKASTBILDE_MAKS_ALDER_MS) {
      await slettFil(o.lokalSti);
      delete r[nokkel];
      slettet++;
    }
  }
  if (slettet > 0) await skrivRegister(r);
  const eide = new Set(Object.values(r).map((o) => o.lokalSti));
  for (const f of await FileSystem.readDirectoryAsync(MAPPE)) {
    const sti = `${MAPPE}${f}`;
    if (sti !== REGISTER && !eide.has(sti)) await slettFil(sti);
  }
  return slettet;
}
