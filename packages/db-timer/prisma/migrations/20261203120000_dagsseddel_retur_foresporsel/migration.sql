-- R33-B: arbeideren ber om retur på attestert/godkjent dag. Additivt, nullable.
ALTER TABLE "timer"."daily_sheets" ADD COLUMN "retur_forespurt_ved" TIMESTAMPTZ;
ALTER TABLE "timer"."daily_sheets" ADD COLUMN "retur_forespurt_av_user_id" TEXT;
ALTER TABLE "timer"."daily_sheets" ADD COLUMN "retur_forespurt_kommentar" TEXT;

CREATE INDEX "daily_sheets_organization_id_retur_forespurt_ved_idx" ON "timer"."daily_sheets"("organization_id", "retur_forespurt_ved");
