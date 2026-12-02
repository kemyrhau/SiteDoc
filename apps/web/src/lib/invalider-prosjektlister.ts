import type { trpc } from "@/lib/trpc";

type Utils = ReturnType<typeof trpc.useUtils>;

/**
 * Runde 26 funn 2: et nytt prosjekt skal stå i toppbaren og venstre prosjektliste straks.
 * Prosjektkonteksten leser `prosjekt.hentAlle` og `prosjekt.hentMine`; toppbarens chip leser
 * `prosjekt.hentSistBrukte`; Firma → Prosjekter leser `organisasjon.hentProsjekter`.
 */
export function invaliderProsjektlister(utils: Utils): void {
  void utils.prosjekt.hentAlle.invalidate();
  void utils.prosjekt.hentMine.invalidate();
  void utils.prosjekt.hentSistBrukte.invalidate();
  void utils.organisasjon.hentProsjekter.invalidate();
}
