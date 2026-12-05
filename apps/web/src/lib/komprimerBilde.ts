import { planleggBildeKomprimering, velgKomprimering, KOMPRIMERING_FIL } from "@sitedoc/shared";

/**
 * Komprimerer et bilde på klienten før opplasting, med samme parametere som
 * telefonens `komprimer()` (`@sitedoc/shared` `bilde/komprimering`): hele bildet krympet
 * til pikselbudsjettet (aldri oppskalering), JPEG, kvalitet trinnvis ned til ≤400 KB.
 * CLAUDE.md: «Bilder komprimeres til 300–400 KB før opplasting.»
 *
 * Web beskjærer aldri (`KOMPRIMERING_FIL`, Kenneth 2026-12-05): 5:4 er plassen i
 * rapporten, ikke bildet. Bare appens kamera tar bildet i 5:4.
 *
 * Ikke-bilder (PDF, Word …), SVG og GIF går urørt. Kan nettleseren ikke dekode
 * bildet (f.eks. HEIC i Chrome), sendes originalen — en opplasting skal aldri
 * stoppe fordi komprimeringen feilet.
 *
 * EXIF: `createImageBitmap(..., { imageOrientation: "from-image" })` følger
 * EXIF-rotasjonen; resten av EXIF strippes (som på telefonen). Web leser ikke
 * EXIF-tid eller -posisjon i dag, så ingenting web bruker går tapt.
 */
export function erKomprimerbartBilde(fil: File): boolean {
  const type = fil.type.toLowerCase();
  return type.startsWith("image/") && type !== "image/svg+xml" && type !== "image/gif";
}

export async function komprimerBilde(fil: File): Promise<File> {
  if (!erKomprimerbartBilde(fil)) return fil;
  let bilde: ImageBitmap;
  try {
    bilde = await createImageBitmap(fil, { imageOrientation: "from-image" });
  } catch (feil) {
    console.warn("Bildekomprimering: kunne ikke dekode, sender originalen:", fil.type, feil);
    return fil;
  }
  try {
    const { utsnitt, mal } = planleggBildeKomprimering(bilde.width, bilde.height, KOMPRIMERING_FIL);
    const canvas = document.createElement("canvas");
    canvas.width = mal.bredde;
    canvas.height = mal.hoyde;
    const ctx = canvas.getContext("2d");
    if (!ctx) return fil;
    // JPEG har ikke alfa: hvit bunn så gjennomsiktige PNG-er ikke blir svarte.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, mal.bredde, mal.hoyde);
    ctx.drawImage(bilde, utsnitt.x, utsnitt.y, utsnitt.bredde, utsnitt.hoyde, 0, 0, mal.bredde, mal.hoyde);

    const { resultat } = await velgKomprimering(async (kvalitet) => {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", kvalitet));
      if (!blob) throw new Error("toBlob ga ingen blob");
      return { bytes: blob.size, resultat: blob };
    });
    const navn = fil.name.replace(/\.[^./\\]+$/, "") + ".jpg";
    return new File([resultat], navn, { type: "image/jpeg", lastModified: fil.lastModified });
  } catch (feil) {
    console.warn("Bildekomprimering feilet, sender originalen:", feil);
    return fil;
  } finally {
    bilde.close();
  }
}
