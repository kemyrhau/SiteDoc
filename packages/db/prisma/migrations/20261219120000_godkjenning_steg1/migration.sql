-- Godkjenning leveranse 1 — migrering steg 1 (godkjenning-modul-utredning.md § 6.1 og § 6.3).
-- Bare tillegg: ingen kolonne eller rad slettes. Steg 2 (§ 6.2) fjerner de doble kolonnene i neste release.
-- Kjøres av Kenneth (aldri av agenten). Målt 2026-12-19: godkjenninger = 0 rader på test og prod.

-- Stopp-vakt (§ 6.1): finnes det rader i godkjenninger før steget, har de ingen oppgave å knyttes til.
DO $$
BEGIN
  IF (SELECT count(*) FROM "godkjenninger") > 0 THEN
    RAISE EXCEPTION 'godkjenninger har % rader uten oppgave — migreringen stopper (godkjenning-modul-utredning.md § 6.1)',
      (SELECT count(*) FROM "godkjenninger");
  END IF;
END $$;

-- DropIndex
DROP INDEX "godkjenninger_external_cost_object_id_idx";

-- AlterTable
ALTER TABLE "organization_settings" ADD COLUMN     "admin_ser_alle_godkjenninger" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "underprosjekt_kilde" TEXT NOT NULL DEFAULT 'sitedoc';

-- AlterTable
ALTER TABLE "godkjenninger" ADD COLUMN     "sak_type" TEXT,
ADD COLUMN     "task_id" TEXT,
ADD COLUMN     "utfall" TEXT,
ALTER COLUMN "bestiller_user_id" DROP NOT NULL,
ALTER COLUMN "bestiller_faggruppe_id" DROP NOT NULL,
ALTER COLUMN "utforer_faggruppe_id" DROP NOT NULL,
ALTER COLUMN "kort_navn" DROP NOT NULL;

-- AlterTable
ALTER TABLE "external_cost_objects" ADD COLUMN     "kode" TEXT,
ALTER COLUMN "proadm_id" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "godkjenninger_task_id_key" ON "godkjenninger"("task_id");

-- CreateIndex
CREATE UNIQUE INDEX "godkjenninger_external_cost_object_id_key" ON "godkjenninger"("external_cost_object_id");

-- CreateIndex
CREATE UNIQUE INDEX "external_cost_objects_organization_id_project_id_kode_key" ON "external_cost_objects"("organization_id", "project_id", "kode");

-- AddForeignKey
ALTER TABLE "godkjenninger" ADD CONSTRAINT "godkjenninger_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill (§ 6.1): hvert underprosjekt har kode. Diskriminerende WHERE: bare rader uten kode.
UPDATE "external_cost_objects" SET "kode" = "proadm_id" WHERE "kode" IS NULL AND "proadm_id" IS NOT NULL;

-- § 6.3 (Kenneth S1 ja, 2026-12-19): GM-malen og Kontraktssak-malene blir godkjenningsmaler.
-- GM kjennes bare på prefiks + kategori + domene + uten subdomene (ingen modul-kobling i DB).
UPDATE "report_templates"
SET "category" = 'godkjenning', "domain" = 'godkjenning', "subdomain" = NULL
WHERE "category" = 'oppgave' AND "domain" = 'bygg'
  AND (("prefix" = 'GM' AND "subdomain" IS NULL) OR "subdomain" = 'kontrakt');

-- Sakstabellen (§ 2.2/§ 6.3): hver oppgave med godkjenningsmal får sin rad.
INSERT INTO "godkjenninger" ("id", "task_id", "project_id", "template_id", "created_at", "updated_at")
SELECT gen_random_uuid()::text, t."id", m."project_id", m."id", now(), now()
FROM "tasks" t
JOIN "report_templates" m ON m."id" = t."template_id"
WHERE m."domain" = 'godkjenning'
  AND NOT EXISTS (SELECT 1 FROM "godkjenninger" g WHERE g."task_id" = t."id");

-- TILLEGG 2 (Kenneth 2026-12-19): «det kan kun opprettes en godkjenningsmal pr dokumentflyt. ingen
-- oppgaver eller sjekklister kan kobles inn i denne flyten» · om eksisterende blandede flyter:
-- «dersom vi må slette alle eksisterende, så gjør vi det. det er kun testdata».
-- Blandet flyt = har både godkjenningsmal og minst én annen mal. Bare godkjenningsmalens kobling
-- (dokumentflyt_maler-raden) fjernes; andre malers koblinger og alle dokumenter står urørt.
-- Godkjenningssaker i en slik flyt blir liggende i flyten uten malkobling.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT f."id", f."name", f."project_id", count(g."id") AS saker
    FROM "dokumentflyter" f
    LEFT JOIN "tasks" g ON g."dokumentflyt_id" = f."id"
      AND g."template_id" IN (SELECT "id" FROM "report_templates" WHERE "category" = 'godkjenning')
    WHERE EXISTS (SELECT 1 FROM "dokumentflyt_maler" k JOIN "report_templates" m ON m."id" = k."template_id"
                  WHERE k."dokumentflyt_id" = f."id" AND m."category" = 'godkjenning')
      AND EXISTS (SELECT 1 FROM "dokumentflyt_maler" k JOIN "report_templates" m ON m."id" = k."template_id"
                  WHERE k."dokumentflyt_id" = f."id" AND m."category" <> 'godkjenning')
    GROUP BY f."id", f."name", f."project_id"
  LOOP
    RAISE NOTICE 'Godkjenningsmal fjernet fra blandet flyt «%» (id %, prosjekt %), godkjenningssaker i flyten: %',
      r."name", r."id", r."project_id", r.saker;
  END LOOP;
END $$;

DELETE FROM "dokumentflyt_maler" k
USING "report_templates" m
WHERE m."id" = k."template_id"
  AND m."category" = 'godkjenning'
  AND EXISTS (SELECT 1 FROM "dokumentflyt_maler" a JOIN "report_templates" am ON am."id" = a."template_id"
              WHERE a."dokumentflyt_id" = k."dokumentflyt_id" AND am."category" <> 'godkjenning');
