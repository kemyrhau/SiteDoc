"use client";

/**
 * Kenneth 2026-12-06: «dersom vi har begrensede valg på et timekort, da må vi forklare hva som
 * mangler i utfyllingen for ulike kombinasjoner.» Grunnen til en grå knapp, eller et valg som ikke
 * tilbys, står som synlig tekst ved knappen — ikke bare i tooltip. Grå, ikke rød (O22), som
 * reisevinduets `reise-lagre-sperre` (`ReiseKort.tsx`).
 */
export function SperreGrunn({
  grunn,
  testId,
  venstre,
  klasse = "",
}: {
  grunn: string | null;
  testId: string;
  venstre?: boolean;
  klasse?: string;
}) {
  if (!grunn) return null;
  // `data-sperre-grunn` lar markup-vaktene (dagskort/prosjektkort uendret) ta linja ut før de sammenligner.
  return (
    <p data-sperre-grunn="" data-testid={testId} className={`w-full text-xs text-gray-600 ${venstre ? "" : "text-right"} ${klasse}`.trim()}>
      {grunn}
    </p>
  );
}

/** «Mangler: lønnsart, aktivitet» — feltene i den rekkefølgen de står i vinduet. */
export function manglerTekst(t: (k: string, o?: Record<string, unknown>) => string, felt: ReadonlyArray<string | false>) {
  const liste = felt.filter((f): f is string => !!f);
  return liste.length > 0 ? t("timer.sperre.mangler", { felt: liste.join(", ") }) : null;
}

/** For markup-vaktene: fjerner `SperreGrunn`-linjene (Kenneth 2026-12-06) før sammenligningen. */
export function fjernSperreGrunn(html: string): string {
  return html.replace(/<(p|div) data-sperre-grunn=""[^>]*>[\s\S]*?<\/\1>/g, "");
}
