-- ===========================================================================
-- KØ V5 (Kenneth 2026-11-30: «b»): et «Valgfritt»-tillegg (prosjektkrav `ingen`) som er koblet
-- til en reise, følger reisen til «Uten prosjekt» og beholder koblingen — samme mønster som utlegg
-- i RETUR 4 R9 (`20261129120000_utlegg_reise_uten_prosjekt`).
--
-- Additiv: CHECK `sheet_tillegg_uten_prosjekt_chk` slutter å kreve `sheet_timer_id IS NULL` når
-- tillegget står uten prosjekt. At timeraden er en reise uten prosjekt på samme sedel, håndheves
-- av serveren (`krevGyldigTilleggUtenProsjekt`, `sikreTimeradKoblingEtterSync`), som for utlegg.
-- Ingen data endres: CHECK-en blir svakere, så alle eksisterende rader oppfyller den.
-- ===========================================================================
ALTER TABLE "timer"."sheet_tillegg" DROP CONSTRAINT "sheet_tillegg_uten_prosjekt_chk";
ALTER TABLE "timer"."sheet_tillegg" ADD CONSTRAINT "sheet_tillegg_uten_prosjekt_chk" CHECK (
    ("uten_prosjekt" = false AND "project_id" IS NOT NULL)
    OR ("uten_prosjekt" = true AND "project_id" IS NULL AND "byggeplass_id" IS NULL
        AND "external_cost_object_id" IS NULL)
);
