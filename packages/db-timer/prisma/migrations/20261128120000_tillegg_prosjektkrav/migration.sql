-- Kenneth 2026-11-28 (vedtak-timer-web.md § Dagskort-modus punkt 10): tilleggsoppsettet
-- bestemmer pr. tilleggstype hva tillegget føres mot. Leveranse A: «prosjekt» (dagens
-- oppførsel: prosjekt påkrevd, timerad valgfri) og «prosjekt_og_timerad» (timerad påkrevd
-- når tillegget føres fra dagskortets vindu på web). «Ingen» kommer i leveranse B.
--
-- REN ADDITIV: ny kolonne med forvalg, så hver eksisterende type får dagens oppførsel.
-- Ingen backfill trengs (forvalget ER dagens oppførsel). CHECK holder verdiene lukket.

ALTER TABLE "timer"."tillegg"
    ADD COLUMN "prosjektkrav" TEXT NOT NULL DEFAULT 'prosjekt';

ALTER TABLE "timer"."tillegg"
    ADD CONSTRAINT "tillegg_prosjektkrav_chk"
    CHECK ("prosjektkrav" IN ('prosjekt', 'prosjekt_og_timerad'));
