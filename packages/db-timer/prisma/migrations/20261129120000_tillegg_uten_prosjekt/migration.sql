-- Vedtak-timer-web.md § Dagskort-modus punkt 10, leveranse B «Ingen» (Kenneth 2026-11-28:
-- «Tillegg uten prosjekt kan være knyttet til en kostnad på reise uten prosjekt»; 2026-11-29:
-- «direkte valg, som for reise»). Ren additiv: ingen data endres, alle eksisterende rader
-- oppfyller første ledd i CHECK (uten_prosjekt = false, project_id satt).

-- 1) Tilleggstypen kan føres «Ingen» (uten prosjekt).
ALTER TABLE "timer"."tillegg" DROP CONSTRAINT "tillegg_prosjektkrav_chk";
ALTER TABLE "timer"."tillegg"
    ADD CONSTRAINT "tillegg_prosjektkrav_chk"
    CHECK ("prosjektkrav" IN ('prosjekt', 'prosjekt_og_timerad', 'ingen'));

-- 2) Tilleggsraden kan stå uten prosjekt, med eksplisitt markør (samme mønster som
--    sheet_timer § 11.2). Uten prosjekt har den verken byggeplass, underprosjekt eller timerad.
ALTER TABLE "timer"."sheet_tillegg" ALTER COLUMN "project_id" DROP NOT NULL;
ALTER TABLE "timer"."sheet_tillegg" ADD COLUMN "uten_prosjekt" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "timer"."sheet_tillegg" ADD CONSTRAINT "sheet_tillegg_uten_prosjekt_chk" CHECK (
    ("uten_prosjekt" = false AND "project_id" IS NOT NULL)
    OR ("uten_prosjekt" = true AND "project_id" IS NULL AND "byggeplass_id" IS NULL
        AND "external_cost_object_id" IS NULL AND "sheet_timer_id" IS NULL)
);
