---
status: aktiv
sist_verifisert_mot_kode: 2026-12-06 (develop @ `bba55895` + `feat/kvittering-pdf`, lest i docs og relay, ikke kjørt)
avhenger_av:
  - SAMARBEIDSREGLER.md
---

# Vedtak — bilder i rapporter og PDF

Kenneths vedtak om hvordan bilder tas, lagres og vises i rapporter og PDF, på tvers av moduler, med hans ord. Teknikken står i
[web.md § Bildekomprimering](web.md) og [mobil.md § Komprimering](mobil.md). Kvitteringer har egen vurdering:
[kvittering-skanning-vurdering.md](kvittering-skanning-vurdering.md).

Fila føres som [vedtak-timer-web.md](vedtak-timer-web.md):
- Bare orkestrator skriver eller endrer et vedtak, og bare med Kenneths ord.
- Et punkt som snus, byttes ut.
- Status: ✅ bygget · 🟡 vedtatt, ikke bygget eller ikke merget · 🔴 koden avviker.

## 5:4 er plassen, ikke beskjæringen

1. Bildeplassen i PDF-dokumentene er 5:4. Et bilde med en annen form, for eksempel et stående bilde eller en kvittering, vises helt i plassen, «zoomet ut». Det blir aldri beskåret og aldri forstørret.
    Kenneth 2026-12-05, ordrett: «jeg har ikke sakt at bildet nødvendigvis må beskjæres, jeg har sakt at plassen bildene i pdf dokumentene må være 5:4, men dersom bildet er høyere, så må vi heller zoome vinduet ut slik at hele kommer med., samme med bilder hentet fra bildearkiv. men bilder tatt med kamera i appen, tar bildet direkte i 5:4»
    Kenneth 2026-12-06: «ja, 5:4-plass i PDF-en». Det er svaret på Kontrollørens beslutningsfunn i Gate L om arkivmalen. Designlåsen fra 2026-08-22 i `docs/redesign/ordre-arkivmal-*` er rettet etter dette.
    🟡 `feat/kvittering-pdf` (o13), ikke merget: arkivmalens bilde står i en fast 5:4-plass på 75 × 60 mm med `contain` (`web.md` § Bildekomprimering).
2. Et bilde hentet fra bildearkivet eller fra en fil vises helt, på samme måte som i punkt 1.
    Kenneth 2026-12-05 (sitatet i punkt 1): «samme med bilder hentet fra bildearkiv».
    🟡 `feat/kvittering-pdf`, ikke merget:
    - Web beskjærer aldri (`komprimerBilde`).
    - Telefonens filvei (`KOMPRIMERING_FIL`) krymper hele bildet til pikselbudsjettet 1920 × 1536 og forstørrer det aldri.
3. Et bilde tatt med kameraet i appen tas direkte i 5:4.
    Kenneth 2026-12-05 (sitatet i punkt 1): «men bilder tatt med kamera i appen, tar bildet direkte i 5:4».
    ✅ Kameraveien beskjærer til 5:4 i dag. 🟡 `feat/kvittering-pdf`, ikke merget: bare kameraveien beskjærer, med `beskjaer` i `KOMPRIMERING_KAMERA`, og andre veier beskjærer ikke.
4. Kvitteringer blir ikke beskåret, heller ikke når de tas med kameraet.
    Kenneth 2026-12-05: «ja» til egen kvitteringskomprimering (`kvittering-skanning-vurdering.md` § 5, spørsmål 1).
    🟡 `feat/kvittering-pdf`, ikke merget: `KVITTERING_KOMPRIMERING` (`mobil.md` § Komprimering).
