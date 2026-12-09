-- H1a (B79/B80, Kenneth 2026-11-24 «b79 ja», «b80 ja»; bestilt 2026-12-06): norm og tidsrom pr.
-- dagtype. REN ADDITIV: to nye tabeller, ingen eksisterende tabell får ny kolonne, ingen rad endres.
--
-- Ingen backfill (stille tomhet vurdert): en tom tabell ER standarden. Ingen rad i
-- dagtype_normer = norm 0 lørdag og søndag; ingen rad i overtid_tidsrom = forslaget som i dag.
-- Testen `dagNorm.test.ts` («firma uten rader får norm 0») feiler hvis tomheten leses annerledes.
-- Dagtypen er tekst validert med Zod, ikke en enum.

CREATE TABLE "timer"."dagtype_normer" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dagtype" TEXT NOT NULL,
    "norm" DECIMAL(4,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "dagtype_normer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_dagtype_norm_org_dagtype"
    ON "timer"."dagtype_normer" ("organization_id", "dagtype");

CREATE TABLE "timer"."overtid_tidsrom" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dagtype" TEXT NOT NULL,
    "fra_tid" VARCHAR(5) NOT NULL,
    "til_tid" VARCHAR(5) NOT NULL,
    "lonnsart_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "overtid_tidsrom_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_overtid_tidsrom_org_dagtype_fra"
    ON "timer"."overtid_tidsrom" ("organization_id", "dagtype", "fra_tid");

CREATE INDEX "overtid_tidsrom_lonnsart_id_idx"
    ON "timer"."overtid_tidsrom" ("lonnsart_id");

ALTER TABLE "timer"."overtid_tidsrom"
    ADD CONSTRAINT "overtid_tidsrom_lonnsart_id_fkey"
    FOREIGN KEY ("lonnsart_id") REFERENCES "timer"."lonnsarter" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
