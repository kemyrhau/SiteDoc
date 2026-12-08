import { Alert } from "react-native";
import { eq } from "drizzle-orm";
import type { TFunction } from "i18next";
import { hentDatabase } from "../../db/database";
import { sheetTilleggLocal, sheetTimerLocal, slettedeRaderLocal, tilleggLocal } from "../../db/schema";
import type { TilleggRad } from "../../types/timer-detalj";
import { ryddVedleggOgKo } from "../../services/slettLinjeLokalt";
import { slettLokaltBilde } from "../../services/lokalBilde";

/**
 * Kenneth 2026-12-06 («Et tillegg som hører til et prosjekt, kan ikke stå uten jobb. Sletter du
 * jobben, spør modalen om tillegget skal slettes eller flyttes, som for vare. … Telefonen får samme
 * regel.»). Dagskortets slett-spørsmål for en timerad med tillegg:
 *  - «Nei»: ingenting skjer.
 *  - «Flytt tillegget først»: åpner det første tillegget i tilleggsvinduet (velg en annen timerad).
 *  - «Ja, slett»: timeraden og tilleggene slettes lokalt med tombstone i SAMME transaksjon, så
 *    neste synk bærer begge (serveren sperrer ellers slettingen: `krevIngenTilleggPaaTimerad`).
 */
export function sporSlettTimeradMedTillegg(args: {
  t: TFunction;
  sheetId: string;
  radId: string;
  tillegg: TilleggRad[];
  onFlyttTillegg?: (tilleggRadId: string) => void;
  onEndret: () => void;
}): void {
  const { t, sheetId, radId, tillegg, onFlyttTillegg, onEndret } = args;
  const db = hentDatabase();
  if (!db) return;
  const navn = tillegg
    .map(
      (x) =>
        db.select({ navn: tilleggLocal.navn }).from(tilleggLocal).where(eq(tilleggLocal.id, x.tilleggId)).all()[0]
          ?.navn ?? "—",
    )
    .join(", ");
  Alert.alert(t("timer.fjernTimerRad.tittel"), `${t("timer.fjernTimerRad.tillegg")} ${navn}`, [
    { text: t("nei"), style: "cancel" },
    ...(onFlyttTillegg
      ? [{ text: t("timer.fjernTimerRad.flyttTillegg"), onPress: () => onFlyttTillegg(tillegg[0]!.id) }]
      : []),
    {
      text: t("timer.fjernTimerRad.jaSlett"),
      style: "destructive" as const,
      onPress: () => {
        const filer = slettTimeradMedTillegg(sheetId, radId, tillegg.map((x) => x.id));
        onEndret();
        for (const f of filer) void slettLokaltBilde(f);
      },
    },
  ]);
}

/**
 * Timeraden + tilleggene, med tombstones, i én transaksjon (samme mønster som seksjonenes `fjern`).
 * ORDRE 2026-12-08: tilleggenes vedlegg og køoppføringer går med (`ryddVedleggOgKo`); filstiene
 * returneres så kalleren sletter filene.
 */
export function slettTimeradMedTillegg(sheetId: string, radId: string, tilleggIder: readonly string[]): string[] {
  const db = hentDatabase();
  if (!db) return [];
  const serverVersjon =
    db
      .select({ serverVersjon: sheetTimerLocal.serverVersjon })
      .from(sheetTimerLocal)
      .where(eq(sheetTimerLocal.id, radId))
      .all()[0]?.serverVersjon ?? null;
  const naa = Date.now();
  let filer: string[] = [];
  db.transaction((tx) => {
    tx.delete(sheetTimerLocal).where(eq(sheetTimerLocal.id, radId)).run();
    tx.insert(slettedeRaderLocal)
      .values({ radId, dagsseddelId: sheetId, radType: "timer", serverVersjon, slettetVed: naa })
      .onConflictDoNothing()
      .run();
    for (const id of tilleggIder) {
      tx.delete(sheetTilleggLocal).where(eq(sheetTilleggLocal.id, id)).run();
      tx.insert(slettedeRaderLocal)
        .values({ radId: id, dagsseddelId: sheetId, radType: "tillegg", slettetVed: naa })
        .onConflictDoNothing()
        .run();
    }
    filer = ryddVedleggOgKo(tx, "tillegg", tilleggIder);
  });
  return filer;
}
