import { Platform } from "react-native";
import { modulerFraLagring, modulerTilLagring, type ProsjektModulRad } from "../utils/prosjektModul";

// R33-H (Kenneth 2026-12-03: «kun skjul når en modul er avslått»): siste kjente modulstatus pr.
// prosjekt PÅ ENHETEN, så Hjem skjuler en avslått modul også uten nett. Samme lagring som
// `lagSynlighetLagring.ts` (SecureStore native / localStorage web) — AsyncStorage er ikke
// installert. Lagrer bare de aktive slugene (liten verdi).

function noekkel(projectId: string): string {
  return `sitedoc_hjem_moduler_${projectId}`;
}

export async function hentSisteKjenteModuler(projectId: string): Promise<ProsjektModulRad[] | null> {
  try {
    if (Platform.OS === "web") return modulerFraLagring(localStorage.getItem(noekkel(projectId)));
    const SecureStore = await import("expo-secure-store");
    return modulerFraLagring(await SecureStore.getItemAsync(noekkel(projectId)));
  } catch {
    return null;
  }
}

export async function lagreSisteKjenteModuler(
  projectId: string,
  moduler: ReadonlyArray<ProsjektModulRad>,
): Promise<void> {
  try {
    const verdi = modulerTilLagring(moduler);
    if (Platform.OS === "web") {
      localStorage.setItem(noekkel(projectId), verdi);
      return;
    }
    const SecureStore = await import("expo-secure-store");
    await SecureStore.setItemAsync(noekkel(projectId), verdi);
  } catch {
    // Lagring er best-effort: uten lagret status er modulen ukjent → vises.
  }
}
