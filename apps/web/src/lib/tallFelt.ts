// RETUR 4 runde 8 (Kenneth 2026-11-28): «når det er 0 i et kort og dette redigeres, da blir talet 03».
// Et tallfelt som står på 0 får «03» når man skriver 3 bak nullen. Bundet til et tall lar React
// feltet stå («03» == 3), så verdien renses her og skrives tilbake i feltet.

/** «03» → «3», «00» → «0»; desimaler («0.5», «0,5») og tomt felt står. */
export function utenLedendeNull(tekst: string): string {
  return tekst.replace(/^(-?)0+(?=\d)/, "$1");
}

/** Leser et tallfelt uten ledende null og retter feltet selv når det trengs. */
export function lesTallFelt(e: { target: HTMLInputElement }): string {
  const renset = utenLedendeNull(e.target.value);
  if (renset !== e.target.value) e.target.value = renset;
  return renset;
}
