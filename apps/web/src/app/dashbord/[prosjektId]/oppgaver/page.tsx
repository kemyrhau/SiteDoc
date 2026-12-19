"use client";

import { OppgaveListe } from "./OppgaveListe";

/** Oppgaver: oppgavelista uten HMS- og godkjenningssaker (de har egne sider). */
export default function OppgaverSide() {
  return <OppgaveListe dokumenttype="oppgave" />;
}
