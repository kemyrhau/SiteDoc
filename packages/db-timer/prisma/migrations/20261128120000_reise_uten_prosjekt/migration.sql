-- ===========================================================================
-- Reise uten prosjekt (vedtak-timer-web.md § Dagskort-modus punkt 4, Kenneth 2026-11-28:
-- «nei, reise kan starte dersom man skal på kurs eller møte. Da er ikke prosjekt opprettet.»
-- og «3. dine anbefalinger»: mekanisme A).
--
-- Additiv: CHECK-en får en tredje lovlig form — en reise (`er_reise = true`) med
-- `uten_prosjekt = true` og uten prosjekt, byggeplass, underprosjekt og maskin.
-- De to eksisterende formene (prosjektrad; fravær uten prosjekt med `er_reise = false`)
-- står ordrett som før. Ingen data endres: hver eksisterende rad oppfyller en av de to
-- gamle formene og dermed den nye CHECK-en. `sheet_timer_forslag` røres ikke (ingen
-- forslagsvei lager reise uten prosjekt).
-- ===========================================================================
ALTER TABLE "timer"."sheet_timer" DROP CONSTRAINT "sheet_timer_uten_prosjekt_chk";
ALTER TABLE "timer"."sheet_timer" ADD CONSTRAINT "sheet_timer_uten_prosjekt_chk" CHECK (
  ("uten_prosjekt" = false AND "project_id" IS NOT NULL)
  OR ("uten_prosjekt" = true AND "project_id" IS NULL AND "byggeplass_id" IS NULL
      AND "external_cost_object_id" IS NULL AND "vehicle_id" IS NULL AND "er_reise" = false)
  OR ("uten_prosjekt" = true AND "project_id" IS NULL AND "byggeplass_id" IS NULL
      AND "external_cost_object_id" IS NULL AND "vehicle_id" IS NULL AND "er_reise" = true)
);
