/**
 * R33-P (Kenneth 2026-12-03: «1, b og a for dagen som ikke kan avsluttes»):
 * én vei ut når datoen til en pågående GPS-dag alt er sendt.
 *
 * - (b) Bekreft dag, sendt-grenen: [Gjenåpne og lagre timene] gjenåpner sedelen
 *   og lar arbeideren bekrefte som vanlig. Nekter serveren, får arbeideren
 *   [Vent på retur] eller [Avslutt uten timer] — aldri et stille tap.
 * - (a) Start dag på en sendt dato: dialog med [Gjenåpne sedelen],
 *   [Start likevel] og [Avbryt] (`sjekkSendtDatoVedStart`).
 *
 * Begge bruker `gjenaapneSendtSedel`, så kallet og feiltekstene er de samme
 * som gjenåpne-knappen i prosjektkort-modus (`gjenaapneFeilmelding`).
 */
import { Alert } from "react-native";
import type { TFunction } from "i18next";
import { and, eq } from "drizzle-orm";
import { dagsseddelLocal } from "../db/schema";
import { gjenaapneFeilmelding } from "../components/timer-detalj/prosjektkort/gjenaapne";
import type { hentDatabase } from "../db/database";

type Db = NonNullable<ReturnType<typeof hentDatabase>>;
type Oversett = (nokkel: string) => string;

export interface SendtSedel {
  id: string;
  dato: string;
  status: string;
  syncStatus: string;
}

/** Samme regel som `blokkert` i dagsforslaget: alt annet enn kladd og retur er sendt. */
export function erSendtStatus(status: string): boolean {
  return status !== "draft" && status !== "returned";
}

/** Brukerens sedel på datoen når den er sendt/godkjent, ellers null. */
export function finnSendtSedel(db: Db, userId: string, dato: string): SendtSedel | null {
  const rad = db
    .select({
      id: dagsseddelLocal.id,
      dato: dagsseddelLocal.dato,
      status: dagsseddelLocal.status,
      syncStatus: dagsseddelLocal.syncStatus,
    })
    .from(dagsseddelLocal)
    .where(and(eq(dagsseddelLocal.userId, userId), eq(dagsseddelLocal.dato, dato)))
    .all()[0];
  if (!rad || !erSendtStatus(rad.status)) return null;
  return { id: rad.id, dato: rad.dato, status: rad.status, syncStatus: rad.syncStatus ?? "" };
}

export type GjenaapneUtfall = { ok: true } | { ok: false; melding: string };

/**
 * Gjenåpner sedelen på serveren og setter den lokale kopien til kladd.
 * Konflikt gjenåpnes aldri herfra (se `kanGjenaapneDagsseddel`): de lokale
 * radene ville gått tapt ved neste pull.
 */
export async function gjenaapneSendtSedel(p: {
  sedel: SendtSedel;
  gjenaapne: (id: string) => Promise<unknown>;
  settKladdLokalt: (id: string) => void;
  t: Oversett;
}): Promise<GjenaapneUtfall> {
  if (p.sedel.syncStatus === "conflict") {
    return { ok: false, melding: p.t("timer.gjenaapne.sperretKonflikt") };
  }
  try {
    await p.gjenaapne(p.sedel.id);
  } catch (e) {
    return { ok: false, melding: gjenaapneFeilmelding(e, p.t) };
  }
  p.settKladdLokalt(p.sedel.id);
  return { ok: true };
}

/**
 * Lokal kopi → kladd etter vellykket gjenåpning. ÉN vei for alle Gjenåpne-stedene: dagskortet
 * (`app/timer/[id].tsx`), prosjektkortet (`useGjenaapneDagsseddel`), Bekreft dag og start av dag.
 *
 * o13 (Kenneth 2026-12-05, «Hele utlegget og tillegget ble borte»): `syncStatus` røres ikke.
 * Før skrev Gjenåpne «synced» over «pending». En sendt dag med linjer som ikke var sendt ennå
 * (tillegg, utlegg, timer), ble da en synket dag, og neste pull erstattet linjene med serverens
 * (uten dem). Står sedelen pending, blir den pending; neste push sender linjene til kladden.
 *
 * Sendt dag sperret (Kenneth 2026-12-06): serveren avviser en ny eller endret linje på en sendt
 * dag (`sendtDagLaast`), og dagen står «avvist» med linja lokalt. Gjenåpning løfter «avvist» til
 * «pending» (og fjerner meldingen), så linja sendes til kladden. «synced» skrives aldri her.
 */
export function settSedelKladdLokalt(db: Db, id: string): void {
  const syncStatus = db
    .select({ syncStatus: dagsseddelLocal.syncStatus })
    .from(dagsseddelLocal)
    .where(eq(dagsseddelLocal.id, id))
    .all()[0]?.syncStatus;
  db.update(dagsseddelLocal)
    .set({
      status: "draft",
      sistEndretLokalt: Date.now(),
      ...(syncStatus === "avvist" ? { syncStatus: "pending", feilmelding: null } : {}),
    })
    .where(eq(dagsseddelLocal.id, id))
    .run();
}

export type SendtGrenHandling = "gjenaapne" | "lukk" | "ventRetur" | "avsluttUtenTimer";

/**
 * Knappene i sendt-grenen. Før forsøket: gjenåpne er hovedknappen, [Lukk] ved
 * siden. Etter en nektelse: [Vent på retur] (dagen står åpen) eller
 * [Avslutt uten timer] (bare med en pågående GPS-dag) — arbeideren velger selv.
 */
export function sendtGrenHandlinger(nektet: boolean, harArbeidsdag: boolean): SendtGrenHandling[] {
  if (!nektet) return ["gjenaapne", "lukk"];
  // Manuell dag: ingen pågående økt å avslutte.
  return harArbeidsdag ? ["ventRetur", "avsluttUtenTimer"] : ["ventRetur"];
}

/** «2026-12-03» → «03.12». */
export function ddmm(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}.${m}`;
}

/**
 * (a) Start dag: er dagens dato alt sendt, spør før dagen startes. Rekkefølgen er
 * [Gjenåpne sedelen] først (bevarer timene), så [Start likevel] og [Avbryt].
 * true = start dagen; false = ikke start.
 */
export function sjekkSendtDatoVedStart(p: {
  sedel: SendtSedel | null;
  gjenaapne: (id: string) => Promise<unknown>;
  settKladdLokalt: (id: string) => void;
  t: TFunction;
}): Promise<boolean> {
  const sedel = p.sedel;
  if (!sedel) return Promise.resolve(true);
  const t = p.t as unknown as Oversett;
  return new Promise((ferdig) => {
    Alert.alert(
      p.t("timer.sendtDag.startTittel"),
      p.t("timer.sendtDag.startTekst", { dato: ddmm(sedel.dato) }),
      [
        {
          text: p.t("timer.sendtDag.gjenaapneSedel"),
          onPress: () => {
            void gjenaapneSendtSedel({ sedel, gjenaapne: p.gjenaapne, settKladdLokalt: p.settKladdLokalt, t })
              .then((utfall) => {
                if (utfall.ok) return ferdig(true);
                Alert.alert(p.t("timer.sendtDag.ikkeGjenaapnet"), utfall.melding);
                ferdig(false);
              });
          },
        },
        { text: p.t("timer.sendtDag.startLikevel"), onPress: () => ferdig(true) },
        { text: p.t("handling.avbryt"), style: "cancel", onPress: () => ferdig(false) },
      ],
      { cancelable: true, onDismiss: () => ferdig(false) },
    );
  });
}
