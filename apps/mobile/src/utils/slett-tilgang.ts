/**
 * F2 (mobil-timer-status.md § 3 F2, rad 34; grunnregel 5): «Slett» bare på
 * utkast, som web og serveren. Serveren avviser alt annet enn `draft`
 * (`SLETT_BARE_UTKAST` / `SLETT_LAAST` i `apps/api/src/routes/timer/dagsseddel.ts`),
 * så knappen på en returnert dag feilet alltid. En returnert dag rettes og
 * sendes på nytt.
 *
 * Ren funksjon — brukes av `app/timer/[id].tsx` og `app/timer/[id]/prosjektkort.tsx`.
 */
export function kanSletteDagsseddel(status: string): boolean {
  return status === "draft";
}
