-- ===========================================================================
-- Utlegg på reise uten prosjekt (RETUR 4 R9, Kenneth 2026-11-29: «Ja, alle tre» — M1: utlegg på
-- reise uten prosjekt tillates, vare fortsatt sperret; testrunde 15 steg 10: «hvis jeg har en
-- reise til et møte eller kurs og har kostnader, da må jeg kunne føre utlegg.»).
--
-- Additiv: `project_id` får være tom. Et utlegg uten prosjekt har verken byggeplass eller
-- underprosjekt (CHECK). At det står på en reise uten prosjekt, håndheves av serveren
-- (tilfoyUtleggRad/oppdaterUtleggRad). Ingen data endres: alle eksisterende rader har prosjekt
-- og oppfyller CHECK-en.
-- ===========================================================================
ALTER TABLE "timer"."sheet_utlegg" ALTER COLUMN "project_id" DROP NOT NULL;
ALTER TABLE "timer"."sheet_utlegg" ADD CONSTRAINT "sheet_utlegg_uten_prosjekt_chk" CHECK (
  "project_id" IS NOT NULL
  OR ("byggeplass_id" IS NULL AND "external_cost_object_id" IS NULL)
);
